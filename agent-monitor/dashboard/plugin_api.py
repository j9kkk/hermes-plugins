"""Hermes Dashboard API for Agent Telemetry Monitor & Cost Ledger.

Runs 100% self-contained on the embedded Python stdlib SQLite (WAL) store and
reads Hermes's own ``state.db``, ``projects.db``, and ``kanban.db`` strictly in
read-only mode with incremental watermark synchronization. Zero external
servers, zero third-party network calls.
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
    TelemetryStore,
    emit_plugin_event,
    load_effective_config,
    resolve_data_dir,
    resolve_hermes_root,
    sync_all_hermes_data,
)
from agent_monitor_core.importers import compute_source_fingerprint  # noqa: E402

log = logging.getLogger(__name__)
router = APIRouter()

_store_lock = threading.Lock()
_store_instance: Optional[TelemetryStore] = None
_store_data_dir: Optional[Path] = None

_sync_lock = threading.Lock()
_sync_in_progress = False
_sync_done_event = threading.Event()
_sync_done_event.set()
_last_sync_check = 0.0
_last_fingerprint = ""
_initial_sync_done = False
_SYNC_MIN_INTERVAL_SEC = 15.0

_last_prune_at = 0.0
_PRUNE_INTERVAL_SEC = 6 * 3600.0


def _load_plugin_config() -> dict[str, Any]:
    return load_effective_config(_PLUGIN_DIR)


def _get_store() -> TelemetryStore:
    global _store_instance, _store_data_dir, _initial_sync_done, _last_fingerprint
    cfg = _load_plugin_config()
    target_dir = resolve_data_dir(cfg.get("data_dir"))
    with _store_lock:
        if _store_instance is not None and _store_data_dir == target_dir:
            return _store_instance
        if _store_instance is not None:
            _store_instance.close()
        _store_instance = TelemetryStore(target_dir)
        _store_data_dir = target_dir
        _initial_sync_done = False
        _last_fingerprint = ""
        return _store_instance


def _maybe_prune(store: TelemetryStore, cfg: dict[str, Any]) -> None:
    global _last_prune_at
    retention_days = int(cfg.get("retention_days") or 0)
    if retention_days <= 0:
        return
    now = time.monotonic()
    if (now - _last_prune_at) < _PRUNE_INTERVAL_SEC:
        return
    _last_prune_at = now
    try:
        store.prune_old_records(retention_days)
    except Exception as exc:
        log.debug("Agent Monitor housekeeping skipped: %s", exc)


def _run_sync_now(store: TelemetryStore, *, force_full: bool = True) -> dict[str, Any]:
    global _last_fingerprint, _initial_sync_done, _last_sync_check
    root = resolve_hermes_root()
    cfg = _load_plugin_config()
    fp = compute_source_fingerprint(root)
    result = sync_all_hermes_data(
        store,
        hermes_home=root,
        project_aliases=cfg.get("project_aliases"),
        ignored_workspaces=cfg.get("ignored_workspaces"),
        force_full=force_full,
    )
    _maybe_prune(store, cfg)
    with _sync_lock:
        _last_fingerprint = fp
        _initial_sync_done = True
        _last_sync_check = time.monotonic()
    return result


def _ensure_synced(store: TelemetryStore, *, block_if_empty: bool = True) -> None:
    """Keep embedded telemetry DB incrementally synchronized with Hermes state.db & Kanban boards."""
    global _sync_in_progress, _last_sync_check, _initial_sync_done, _last_fingerprint
    now = time.monotonic()
    with _sync_lock:
        if _sync_in_progress:
            wait_for_initial = block_if_empty and not _initial_sync_done
        elif _initial_sync_done and (now - _last_sync_check) < _SYNC_MIN_INTERVAL_SEC:
            return
        else:
            wait_for_initial = False

    if wait_for_initial:
        _sync_done_event.wait(timeout=20.0)
        return

    root = resolve_hermes_root()
    fp = compute_source_fingerprint(root)
    with _sync_lock:
        _last_sync_check = now
        if _initial_sync_done and fp == _last_fingerprint:
            return
        if _sync_in_progress:
            wait_again = block_if_empty and not _initial_sync_done
        else:
            wait_again = False
            _sync_in_progress = True
            _sync_done_event.clear()

    if wait_again:
        _sync_done_event.wait(timeout=20.0)
        return

    def _do_sync() -> None:
        global _sync_in_progress, _last_fingerprint, _initial_sync_done
        try:
            cfg = _load_plugin_config()
            sync_all_hermes_data(
                store,
                hermes_home=root,
                project_aliases=cfg.get("project_aliases"),
                ignored_workspaces=cfg.get("ignored_workspaces"),
                force_full=False,
            )
            _maybe_prune(store, cfg)
            with _sync_lock:
                _last_fingerprint = fp
                _initial_sync_done = True
        except Exception as exc:
            log.warning("Agent Monitor background sync failed: %s", exc)
        finally:
            with _sync_lock:
                _sync_in_progress = False
                _sync_done_event.set()

    # On very first open with an empty DB, sync synchronously so the user sees data immediately.
    should_block = False
    if block_if_empty and not _initial_sync_done:
        try:
            with store._lock:
                row = store.conn.execute("SELECT COUNT(*) AS c FROM tasks").fetchone()
                should_block = (int(row["c"]) if row else 0) == 0
        except Exception:
            should_block = False

    if should_block:
        _do_sync()
    else:
        t = threading.Thread(target=_do_sync, name="agent-monitor-sync", daemon=True)
        t.start()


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
    return parsed if isinstance(parsed, dict) else {}


@router.get("/health")
async def get_health() -> JSONResponse:
    def _run() -> tuple[int, Any]:
        store = _get_store()
        return 200, {
            "ok": True,
            "mode": "embedded",
            "uptimeSec": int((time.time() * 1000 - store.started_at) / 1000),
            "dbPath": str(store.db_path),
        }

    return await _run_embedded("/health", _run)


@router.get("/live-pulse")
async def get_live_pulse(request: Request) -> JSONResponse:
    session_id = request.query_params.get("sessionId") or ""

    def _run() -> tuple[int, Any]:
        store = _get_store()
        _ensure_synced(store, block_if_empty=True)
        cfg = _load_plugin_config()
        payload = store.get_live_pulse(session_id=session_id)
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
        store = _get_store()
        _ensure_synced(store, block_if_empty=True)
        return 200, store.get_kanban_card_badges()

    return await _run_embedded("/badges/kanban", _run)


@router.get("/badges/sessions")
async def get_badges_sessions(request: Request) -> JSONResponse:
    raw_limit = request.query_params.get("limit") or "200"
    try:
        limit = int(raw_limit)
    except ValueError:
        limit = 200

    def _run() -> tuple[int, Any]:
        store = _get_store()
        _ensure_synced(store, block_if_empty=True)
        return 200, store.get_session_row_badges(limit=limit)

    return await _run_embedded("/badges/sessions", _run)


@router.get("/query")
async def get_query(request: Request) -> JSONResponse:
    filters = _extract_filters(request)

    def _run() -> tuple[int, Any]:
        store = _get_store()
        _ensure_synced(store, block_if_empty=True)
        return 200, store.query(filters)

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
        store = _get_store()
        _ensure_synced(store, block_if_empty=True)
        return 200, store.get_facets(params)

    return await _run_embedded("/facets", _run)


@router.get("/sessions/{session_id:path}")
async def get_session(session_id: str) -> JSONResponse:
    def _run() -> tuple[int, Any]:
        store = _get_store()
        detail = store.get_session_detail(session_id)
        if detail is None:
            return 404, {"ok": False, "error": "Session not found"}
        return 200, detail

    return await _run_embedded(f"/sessions/{session_id}", _run)


@router.get("/costs/summary")
async def get_costs_summary(request: Request) -> JSONResponse:
    filters = _extract_filters(request)

    def _run() -> tuple[int, Any]:
        store = _get_store()
        _ensure_synced(store, block_if_empty=True)
        return 200, store.get_cost_summary(filters)

    return await _run_embedded("/costs/summary", _run)


@router.get("/costs/projects")
async def get_costs_projects(request: Request) -> JSONResponse:
    filters = _extract_filters(request)

    def _run() -> tuple[int, Any]:
        store = _get_store()
        _ensure_synced(store, block_if_empty=True)
        return 200, store.get_project_costs(filters)

    return await _run_embedded("/costs/projects", _run)


@router.get("/costs/profiles")
async def get_costs_profiles(request: Request) -> JSONResponse:
    filters = _extract_filters(request)

    def _run() -> tuple[int, Any]:
        store = _get_store()
        _ensure_synced(store, block_if_empty=True)
        return 200, store.get_profile_costs(filters)

    return await _run_embedded("/costs/profiles", _run)


@router.get("/costs/kanban")
async def get_costs_kanban(request: Request) -> JSONResponse:
    filters = _extract_filters(request)

    def _run() -> tuple[int, Any]:
        store = _get_store()
        _ensure_synced(store, block_if_empty=True)
        return 200, store.get_kanban_chain_costs(filters)

    return await _run_embedded("/costs/kanban", _run)


@router.get("/costs/sessions")
async def get_costs_sessions(request: Request) -> JSONResponse:
    filters = _extract_filters(request)

    def _run() -> tuple[int, Any]:
        store = _get_store()
        _ensure_synced(store, block_if_empty=True)
        return 200, store.get_session_costs(filters)

    return await _run_embedded("/costs/sessions", _run)


@router.get("/pricing")
async def get_pricing() -> JSONResponse:
    def _run() -> tuple[int, Any]:
        store = _get_store()
        return 200, store.pricing.get_config()

    return await _run_embedded("/pricing", _run)


@router.put("/pricing")
async def put_pricing(request: Request) -> JSONResponse:
    try:
        patch = await _read_json_body(request)
    except ValueError as exc:
        return JSONResponse(content={"ok": False, "error": f"Invalid JSON: {exc}"}, status_code=400)

    def _run() -> tuple[int, Any]:
        store = _get_store()
        updated = store.pricing.update_config(patch)
        recalc = store.recalculate_all_costs()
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
        store = _get_store()
        decision_val = str(body_obj.get("decision") or "approve")
        updated = store.decide_approval(
            task_id,
            decision_val,
            str(body_obj.get("note") or ""),
        )
        if updated is None:
            return 404, {"ok": False, "error": f"Task {task_id} not found"}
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
        store = _get_store()
        result = _run_sync_now(store, force_full=True)
        emit_plugin_event(
            "telemetry.updated",
            {"reason": "hermes_sync", "importedApiCalls": result.get("importedApiCalls", 0)},
            force=True,
        )
        return 200, result

    return await _run_embedded("/admin/import/hermes", _run)
