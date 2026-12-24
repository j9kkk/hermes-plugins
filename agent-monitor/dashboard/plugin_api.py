"""Hermes Dashboard API for Agent Telemetry Monitor, Cost Ledger & Plugin Settings.

Runs 100% self-contained with ZERO duplicate historical telemetry DB:
  - Reads Hermes's native ``state.db``, ``projects.db``, and ``kanban.db``
    strictly in read-only mode with per-file stat caching.
  - Uses a tiny ``runtime.db`` control plane ONLY for cross-process ``gate``
    approvals, live Decision Traces, Command Guard audit logs, and real
    observed latencies.
  - Exposes ``GET/PUT /settings`` and ``GET/PUT /pricing`` for the dedicated
    Plugin Settings page.
"""
from __future__ import annotations

import asyncio
import json
import logging
import sys
import threading
import time
from pathlib import Path
from typing import Any, Callable, Optional

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

_DASHBOARD_DIR = Path(__file__).resolve().parent
_PLUGIN_DIR = _DASHBOARD_DIR.parent

if str(_PLUGIN_DIR) not in sys.path:
    sys.path.insert(0, str(_PLUGIN_DIR))

from agent_monitor_core import (  # noqa: E402
    API_VERSION,
    DEFAULT_HIGH_RISK_PATTERNS,
    DEFAULT_PLUGIN_CONFIG,
    PLUGIN_VERSION,
    TelemetryStore,
    emit_plugin_event,
    get_env_overrides,
    load_effective_config,
    resolve_data_dir,
    resolve_hermes_root,
    save_user_settings,
)

log = logging.getLogger(__name__)
router = APIRouter()

_store_lock = threading.Lock()
_store_instance: Optional[TelemetryStore] = None
_store_data_dir: Optional[Path] = None
_store_hermes_root: Optional[Path] = None

_prune_lock = threading.Lock()
_last_prune_at = 0.0
_PRUNE_INTERVAL_SEC = 6 * 3600.0


def _load_plugin_config() -> dict[str, Any]:
    return load_effective_config()


def _get_store() -> tuple[TelemetryStore, dict[str, Any]]:
    global _store_instance, _store_data_dir, _store_hermes_root
    cfg = _load_plugin_config()
    target_dir = resolve_data_dir(cfg.get("data_dir"))
    hermes_root = resolve_hermes_root()
    with _store_lock:
        if (
            _store_instance is not None
            and _store_data_dir == target_dir
            and _store_hermes_root == hermes_root
        ):
            return _store_instance, cfg
        if _store_instance is not None:
            _store_instance.close()
        _store_instance = TelemetryStore(target_dir, hermes_home=hermes_root)
        _store_data_dir = target_dir
        _store_hermes_root = hermes_root
        return _store_instance, cfg


def _maybe_prune(store: TelemetryStore, cfg: dict[str, Any]) -> None:
    global _last_prune_at
    retention_days = max(0, int(cfg.get("retention_days") or 0))
    now = time.monotonic()
    with _prune_lock:
        if (now - _last_prune_at) < _PRUNE_INTERVAL_SEC:
            return
        _last_prune_at = now
    try:
        # Even when retention_days == 0 (no age pruning), enforce ring-buffer caps in runtime.db
        store.prune_old_records(retention_days)
    except Exception as exc:
        log.debug("Agent Monitor runtime log pruning skipped: %s", exc)


def _extract_filters(request: Request) -> dict[str, Any]:
    qp = request.query_params
    return {
        "range": qp.get("range") or "",
        "from": qp.get("from") or "",
        "to": qp.get("to") or "",
        "workspace": qp.get("workspace") or "",
        "agent": qp.get("agent") or "",
        "provider": qp.get("provider") or "",
        "model": qp.get("model") or "",
        "status": qp.get("status") or "",
        "q": qp.get("q") or "",
        "limit": qp.get("limit") or "",
        "offset": qp.get("offset") or "",
    }


async def _run_embedded(api_path: str, fn: Callable[[], tuple[int, Any]]) -> JSONResponse:
    try:
        status, payload = await asyncio.to_thread(fn)
        return JSONResponse(content=payload, status_code=status)
    except Exception as exc:
        log.exception("Agent Monitor embedded API error on %s", api_path)
        return JSONResponse(content={"ok": False, "error": str(exc)}, status_code=500)


async def _read_json_body(request: Request) -> dict[str, Any]:
    raw = await request.body()
    if not raw:
        return {}
    parsed = json.loads(raw.decode("utf-8"))
    if not isinstance(parsed, dict):
        raise ValueError("JSON body must be an object")
    return parsed


@router.get("/health")
async def get_health() -> JSONResponse:
    def _run() -> tuple[int, Any]:
        store, _ = _get_store()
        return 200, {
            "ok": True,
            "pluginVersion": PLUGIN_VERSION,
            "apiVersion": API_VERSION,
            "mode": "direct-raw-readonly",
            "uptimeSec": int((time.time() * 1000 - store.started_at) / 1000),
            "dbPath": str(store.db_path),
            "hermesHome": str(store.hermes_home),
        }

    return await _run_embedded("/health", _run)


@router.get("/live-pulse")
async def get_live_pulse(request: Request) -> JSONResponse:
    session_id = request.query_params.get("sessionId") or ""

    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        _maybe_prune(store, cfg)
        payload = store.get_live_pulse(
            session_id=session_id,
            project_aliases=cfg.get("project_aliases"),
            ignored_workspaces=cfg.get("ignored_workspaces"),
        )
        payload["uiPrefs"] = {
            "showStatusbarChip": bool(cfg.get("show_statusbar_chip", True)),
            "showKanbanBadges": bool(cfg.get("show_kanban_badges", True)),
            "showSessionBadges": bool(cfg.get("show_session_badges", True)),
            "approvalMode": str(cfg.get("approval_mode") or "observe"),
        }
        return 200, payload

    return await _run_embedded("/live-pulse", _run)


@router.get("/badges/kanban")
async def get_badges_kanban() -> JSONResponse:
    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        return 200, store.get_kanban_card_badges(
            project_aliases=cfg.get("project_aliases"),
            ignored_workspaces=cfg.get("ignored_workspaces"),
        )

    return await _run_embedded("/badges/kanban", _run)


@router.get("/badges/sessions")
async def get_badges_sessions(request: Request) -> JSONResponse:
    raw_limit = request.query_params.get("limit") or "200"
    try:
        limit = int(raw_limit)
    except ValueError:
        limit = 200

    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        return 200, store.get_session_row_badges(
            limit=limit,
            project_aliases=cfg.get("project_aliases"),
            ignored_workspaces=cfg.get("ignored_workspaces"),
        )

    return await _run_embedded("/badges/sessions", _run)


@router.get("/query")
async def get_query(request: Request) -> JSONResponse:
    filters = _extract_filters(request)

    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        _maybe_prune(store, cfg)
        payload = store.query(
            filters,
            project_aliases=cfg.get("project_aliases"),
            ignored_workspaces=cfg.get("ignored_workspaces"),
        )
        payload["approvalMode"] = str(cfg.get("approval_mode") or "observe")
        return 200, payload

    return await _run_embedded("/query", _run)


@router.get("/facets")
async def get_facets(request: Request) -> JSONResponse:
    qp = request.query_params
    params = {
        "range": qp.get("range") or "all",
        "from": qp.get("from") or "",
        "to": qp.get("to") or "",
    }

    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        return 200, store.get_facets(
            params,
            project_aliases=cfg.get("project_aliases"),
            ignored_workspaces=cfg.get("ignored_workspaces"),
        )

    return await _run_embedded("/facets", _run)


@router.get("/sessions/{session_id:path}")
async def get_session(session_id: str) -> JSONResponse:
    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        detail = store.get_session_detail(
            session_id,
            project_aliases=cfg.get("project_aliases"),
            ignored_workspaces=cfg.get("ignored_workspaces"),
        )
        if detail is None:
            return 404, {"ok": False, "error": "Session not found"}
        return 200, detail

    return await _run_embedded(f"/sessions/{session_id}", _run)


@router.get("/costs/summary")
async def get_costs_summary(request: Request) -> JSONResponse:
    filters = _extract_filters(request)

    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        return 200, store.get_cost_summary(
            filters,
            project_aliases=cfg.get("project_aliases"),
            ignored_workspaces=cfg.get("ignored_workspaces"),
        )

    return await _run_embedded("/costs/summary", _run)


@router.get("/costs/projects")
async def get_costs_projects(request: Request) -> JSONResponse:
    filters = _extract_filters(request)

    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        return 200, store.get_project_costs(
            filters,
            project_aliases=cfg.get("project_aliases"),
            ignored_workspaces=cfg.get("ignored_workspaces"),
        )

    return await _run_embedded("/costs/projects", _run)


@router.get("/costs/profiles")
async def get_costs_profiles(request: Request) -> JSONResponse:
    filters = _extract_filters(request)

    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        return 200, store.get_profile_costs(
            filters,
            project_aliases=cfg.get("project_aliases"),
            ignored_workspaces=cfg.get("ignored_workspaces"),
        )

    return await _run_embedded("/costs/profiles", _run)


@router.get("/costs/kanban")
async def get_costs_kanban(request: Request) -> JSONResponse:
    filters = _extract_filters(request)

    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        return 200, store.get_kanban_chain_costs(
            filters,
            project_aliases=cfg.get("project_aliases"),
            ignored_workspaces=cfg.get("ignored_workspaces"),
        )

    return await _run_embedded("/costs/kanban", _run)


@router.get("/costs/sessions")
async def get_costs_sessions(request: Request) -> JSONResponse:
    filters = _extract_filters(request)

    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        return 200, store.get_session_costs(
            filters,
            project_aliases=cfg.get("project_aliases"),
            ignored_workspaces=cfg.get("ignored_workspaces"),
        )

    return await _run_embedded("/costs/sessions", _run)


@router.get("/settings")
async def get_settings() -> JSONResponse:
    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        return 200, {
            "ok": True,
            "pluginVersion": PLUGIN_VERSION,
            "apiVersion": API_VERSION,
            "config": cfg,
            "defaults": {
                **DEFAULT_PLUGIN_CONFIG,
                "high_risk_patterns": list(DEFAULT_HIGH_RISK_PATTERNS),
            },
            "envOverrides": get_env_overrides(),
            "settingsPath": str(store.data_dir / "settings.json"),
            "diagnostics": store.get_diagnostics(
                project_aliases=cfg.get("project_aliases"),
                ignored_workspaces=cfg.get("ignored_workspaces"),
            ),
        }

    return await _run_embedded("/settings", _run)


@router.put("/settings")
async def put_settings(request: Request) -> JSONResponse:
    try:
        patch = await _read_json_body(request)
    except ValueError as exc:
        return JSONResponse(content={"ok": False, "error": f"Invalid JSON: {exc}"}, status_code=400)

    def _run() -> tuple[int, Any]:
        store, _ = _get_store()
        try:
            updated = save_user_settings(patch, data_dir=store.data_dir)
        except ValueError as exc:
            return 400, {"ok": False, "error": str(exc)}
        store.clear_cache()
        emit_plugin_event(
            "settings.changed",
            {"approvalMode": updated.get("approval_mode")},
            force=True,
        )
        return 200, {
            "ok": True,
            "pluginVersion": PLUGIN_VERSION,
            "apiVersion": API_VERSION,
            "config": updated,
            "envOverrides": get_env_overrides(),
            "diagnostics": store.get_diagnostics(
                project_aliases=updated.get("project_aliases"),
                ignored_workspaces=updated.get("ignored_workspaces"),
            ),
        }

    return await _run_embedded("/settings", _run)


@router.get("/pricing")
async def get_pricing() -> JSONResponse:
    def _run() -> tuple[int, Any]:
        store, _ = _get_store()
        return 200, store.pricing.get_config()

    return await _run_embedded("/pricing", _run)


@router.put("/pricing")
async def put_pricing(request: Request) -> JSONResponse:
    try:
        patch = await _read_json_body(request)
    except ValueError as exc:
        return JSONResponse(content={"ok": False, "error": f"Invalid JSON: {exc}"}, status_code=400)

    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        try:
            updated = store.pricing.update_config(patch)
        except ValueError as exc:
            return 400, {"ok": False, "error": str(exc)}
        recalc = store.recalculate_all_costs(
            project_aliases=cfg.get("project_aliases"),
            ignored_workspaces=cfg.get("ignored_workspaces"),
        )
        emit_plugin_event(
            "telemetry.updated",
            {"reason": "pricing_updated", "updated": recalc.get("updated", 0)},
            force=True,
        )
        return 200, {"ok": True, "config": updated, "recalc": recalc}

    return await _run_embedded("/pricing", _run)


@router.post("/approvals/{task_id:path}/decision")
async def post_approval(task_id: str, request: Request) -> JSONResponse:
    try:
        body_obj = await _read_json_body(request)
    except ValueError as exc:
        return JSONResponse(content={"ok": False, "error": f"Invalid JSON: {exc}"}, status_code=400)

    def _run() -> tuple[int, Any]:
        store, _ = _get_store()
        raw_decision = body_obj.get("decision")
        decision_val = str(raw_decision or "").strip().lower()
        if decision_val not in ("approve", "deny"):
            return 400, {"ok": False, "error": "decision must be 'approve' or 'deny'"}
        try:
            updated = store.decide_approval(
                task_id,
                decision_val,
                str(body_obj.get("note") or ""),
            )
        except ValueError as exc:
            return 400, {"ok": False, "error": str(exc)}
        if updated is None:
            return 404, {"ok": False, "error": f"Approval {task_id} not found"}
        emit_plugin_event(
            "approval.decided",
            {"taskId": task_id, "decision": decision_val, "status": updated.get("status")},
            force=True,
        )
        return 200, {"ok": True, "task": updated}

    return await _run_embedded(f"/approvals/{task_id}/decision", _run)


@router.post("/admin/import/hermes")
async def post_import_hermes() -> JSONResponse:
    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        result = store.refresh_sources(
            project_aliases=cfg.get("project_aliases"),
            ignored_workspaces=cfg.get("ignored_workspaces"),
            force_full=True,
        )
        _maybe_prune(store, cfg)
        emit_plugin_event(
            "telemetry.updated",
            {"reason": "hermes_refresh", "importedApiCalls": result.get("importedApiCalls", 0)},
            force=True,
        )
        return 200, result

    return await _run_embedded("/admin/import/hermes", _run)
