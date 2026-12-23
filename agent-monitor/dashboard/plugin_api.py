"""Hermes Dashboard API for Agent Telemetry Monitor & Cost Ledger.

Runs fully self-contained using the embedded SQLite (WAL) Python core so users
can install the plugin via Git and open the panel immediately with zero external
services. Optionally proxies to an external Agent Monitor HTTP endpoint if
``AGENT_MONITOR_URL`` or ``config.json -> endpoint`` is explicitly configured.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Callable, Optional

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

_DASHBOARD_DIR = Path(__file__).resolve().parent
_PLUGIN_DIR = _DASHBOARD_DIR.parent
_CONFIG_PATH = _PLUGIN_DIR / "config.json"

if str(_PLUGIN_DIR) not in sys.path:
    sys.path.insert(0, str(_PLUGIN_DIR))

from agent_monitor_core import (  # noqa: E402
    TelemetryStore,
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
_SYNC_MIN_INTERVAL_SEC = 30.0

_ollama_last_check = 0.0
_OLLAMA_INTERVAL_SEC = 30.0


def _load_plugin_config() -> dict[str, Any]:
    try:
        if _CONFIG_PATH.is_file():
            data = json.loads(_CONFIG_PATH.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
    except (OSError, ValueError):
        pass
    return {}


def _get_external_endpoint() -> str:
    """Return an explicit external HTTP endpoint if configured, else '' (embedded mode)."""
    env_url = os.getenv("AGENT_MONITOR_URL", "").strip()
    if env_url:
        if env_url.lower() == "embedded":
            return ""
        if env_url.startswith(("http://", "https://")):
            return env_url.rstrip("/")

    cfg = _load_plugin_config()
    ep = str(cfg.get("endpoint") or "").strip()
    if ep and ep.lower() != "embedded" and ep.startswith(("http://", "https://")):
        return ep.rstrip("/")
    return ""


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


def _run_sync_now(store: TelemetryStore) -> dict[str, Any]:
    global _last_fingerprint, _initial_sync_done, _last_sync_check
    root = resolve_hermes_root()
    fp = compute_source_fingerprint(root)
    result = sync_all_hermes_data(store, hermes_home=root)
    with _sync_lock:
        _last_fingerprint = fp
        _initial_sync_done = True
        _last_sync_check = time.monotonic()
    return result


def _ensure_synced(store: TelemetryStore, *, block_if_empty: bool = True) -> None:
    """Keep embedded telemetry DB synchronized with Hermes state.db & Kanban boards."""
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
            sync_all_hermes_data(store, hermes_home=root)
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


def _maybe_probe_ollama(store: TelemetryStore) -> None:
    global _ollama_last_check
    now = time.monotonic()
    if (now - _ollama_last_check) < _OLLAMA_INTERVAL_SEC:
        return
    _ollama_last_check = now

    def _probe() -> None:
        base = (os.getenv("UPSTREAM_OLLAMA_URL") or "http://127.0.0.1:11434").rstrip("/")
        parsed = urllib.parse.urlsplit(base)
        if parsed.hostname not in ("127.0.0.1", "localhost", "::1"):
            return
        try:
            with urllib.request.urlopen(f"{base}/api/tags", timeout=0.6) as resp:
                if resp.status == 200:
                    tags = json.loads(resp.read().decode("utf-8", errors="replace"))
                    running: list[str] = []
                    try:
                        with urllib.request.urlopen(f"{base}/api/ps", timeout=0.6) as ps_resp:
                            if ps_resp.status == 200:
                                ps = json.loads(ps_resp.read().decode("utf-8", errors="replace"))
                                running = [m.get("name", "") for m in (ps.get("models") or []) if m.get("name")][:6]
                    except Exception:
                        pass
                    store.set_ollama_status(
                        {
                            "reachable": True,
                            "models": [m.get("name", "") for m in (tags.get("models") or []) if m.get("name")][:8],
                            "running": running,
                        }
                    )
                    return
        except Exception:
            pass
        store.set_ollama_status({"reachable": False, "models": [], "running": []})

    threading.Thread(target=_probe, name="agent-monitor-ollama", daemon=True).start()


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


def _forward_sync(
    base: str,
    method: str,
    api_path: str,
    query_string: str = "",
    body_bytes: Optional[bytes] = None,
    timeout: float = 25.0,
) -> tuple[int, Any]:
    qs = f"?{query_string}" if query_string else ""
    url = f"{base}{api_path}{qs}"
    headers = {"Accept": "application/json"}
    if body_bytes is not None:
        headers["Content-Type"] = "application/json"

    req = urllib.request.Request(
        url,
        data=body_bytes if method in ("POST", "PUT", "PATCH") else None,
        method=method,
        headers=headers,
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return resp.status, json.loads(raw) if raw else {"ok": True}
    except urllib.error.HTTPError as err:
        raw = err.read().decode("utf-8", errors="replace")
        try:
            payload = json.loads(raw)
        except ValueError:
            payload = {"ok": False, "error": raw or str(err)}
        return err.code, payload
    except (OSError, urllib.error.URLError) as err:
        return 503, {
            "ok": False,
            "offline": True,
            "endpoint": base,
            "error": f"Agent Monitor external backend unreachable at {base}: {err}",
        }


async def _proxy_or_run(
    request: Request,
    api_path: str,
    embedded_fn: Callable[[], tuple[int, Any]],
    *,
    timeout: float = 25.0,
) -> JSONResponse:
    external = _get_external_endpoint()
    if external:
        method = request.method.upper()
        body = await request.body() if method in ("POST", "PUT", "PATCH") else None
        qs = request.url.query
        status, payload = await asyncio.to_thread(_forward_sync, external, method, api_path, qs, body, timeout)
        return JSONResponse(content=payload, status_code=status)

    try:
        status, payload = await asyncio.to_thread(embedded_fn)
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
async def get_health(request: Request) -> JSONResponse:
    def _run() -> tuple[int, Any]:
        store = _get_store()
        return 200, {
            "ok": True,
            "mode": "embedded",
            "uptimeSec": int((time.time() * 1000 - store.started_at) / 1000),
            "clients": 0,
            "dbPath": str(store.db_path),
        }

    return await _proxy_or_run(request, "/api/health", _run, timeout=4.0)


@router.get("/dev/desktop-plugin")
async def get_dev_desktop_plugin(request: Request) -> JSONResponse:
    def _run() -> tuple[int, Any]:
        return 200, {"ok": True, "changed": False, "mode": "embedded"}

    return await _proxy_or_run(request, "/api/dev/desktop-plugin", _run, timeout=6.0)


@router.get("/query")
async def get_query(request: Request) -> JSONResponse:
    filters = _extract_filters(request)

    def _run() -> tuple[int, Any]:
        store = _get_store()
        _ensure_synced(store, block_if_empty=True)
        _maybe_probe_ollama(store)
        return 200, store.query(filters)

    return await _proxy_or_run(request, "/api/query", _run)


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

    return await _proxy_or_run(request, "/api/facets", _run)


@router.get("/sessions/{session_id:path}")
async def get_session(session_id: str, request: Request) -> JSONResponse:
    encoded = urllib.parse.quote(session_id, safe="")

    def _run() -> tuple[int, Any]:
        store = _get_store()
        detail = store.get_session_detail(session_id)
        if detail is None:
            return 404, {"ok": False, "error": "Session not found"}
        return 200, detail

    return await _proxy_or_run(request, f"/api/sessions/{encoded}", _run)


@router.get("/costs/summary")
async def get_costs_summary(request: Request) -> JSONResponse:
    filters = _extract_filters(request)

    def _run() -> tuple[int, Any]:
        store = _get_store()
        _ensure_synced(store, block_if_empty=True)
        return 200, store.get_cost_summary(filters)

    return await _proxy_or_run(request, "/api/costs/summary", _run)


@router.get("/costs/projects")
async def get_costs_projects(request: Request) -> JSONResponse:
    filters = _extract_filters(request)

    def _run() -> tuple[int, Any]:
        store = _get_store()
        _ensure_synced(store, block_if_empty=True)
        return 200, store.get_project_costs(filters)

    return await _proxy_or_run(request, "/api/costs/projects", _run)


@router.get("/costs/profiles")
async def get_costs_profiles(request: Request) -> JSONResponse:
    filters = _extract_filters(request)

    def _run() -> tuple[int, Any]:
        store = _get_store()
        _ensure_synced(store, block_if_empty=True)
        return 200, store.get_profile_costs(filters)

    return await _proxy_or_run(request, "/api/costs/profiles", _run)


@router.get("/costs/kanban")
async def get_costs_kanban(request: Request) -> JSONResponse:
    filters = _extract_filters(request)

    def _run() -> tuple[int, Any]:
        store = _get_store()
        _ensure_synced(store, block_if_empty=True)
        return 200, store.get_kanban_chain_costs(filters)

    return await _proxy_or_run(request, "/api/costs/kanban", _run)


@router.get("/costs/sessions")
async def get_costs_sessions(request: Request) -> JSONResponse:
    filters = _extract_filters(request)

    def _run() -> tuple[int, Any]:
        store = _get_store()
        _ensure_synced(store, block_if_empty=True)
        return 200, store.get_session_costs(filters)

    return await _proxy_or_run(request, "/api/costs/sessions", _run)


@router.get("/pricing")
async def get_pricing(request: Request) -> JSONResponse:
    def _run() -> tuple[int, Any]:
        store = _get_store()
        return 200, store.pricing.get_config()

    return await _proxy_or_run(request, "/api/pricing", _run)


@router.put("/pricing")
async def put_pricing(request: Request) -> JSONResponse:
    external = _get_external_endpoint()
    if external:
        body = await request.body()
        status, payload = await asyncio.to_thread(
            _forward_sync, external, "PUT", "/api/pricing", request.url.query, body, 40.0
        )
        return JSONResponse(content=payload, status_code=status)

    try:
        patch = await _read_json_body(request)
    except ValueError as exc:
        return JSONResponse(content={"ok": False, "error": f"Invalid JSON: {exc}"}, status_code=400)

    def _run() -> tuple[int, Any]:
        store = _get_store()
        updated = store.pricing.update_config(patch)
        recalc = store.recalculate_all_costs()
        return 200, {"ok": True, "config": updated, "recalc": recalc}

    return await _proxy_or_run(request, "/api/pricing", _run, timeout=40.0)


@router.post("/approvals/{task_id:path}/decision")
async def post_approval(task_id: str, request: Request) -> JSONResponse:
    encoded = urllib.parse.quote(task_id, safe="")
    external = _get_external_endpoint()
    if external:
        body = await request.body()
        status, payload = await asyncio.to_thread(
            _forward_sync, external, "POST", f"/api/approvals/{encoded}/decision", request.url.query, body, 25.0
        )
        return JSONResponse(content=payload, status_code=status)

    try:
        body_obj = await _read_json_body(request)
    except ValueError as exc:
        return JSONResponse(content={"ok": False, "error": f"Invalid JSON: {exc}"}, status_code=400)

    def _run() -> tuple[int, Any]:
        store = _get_store()
        updated = store.decide_approval(
            task_id,
            str(body_obj.get("decision") or "approve"),
            str(body_obj.get("note") or ""),
        )
        if updated is None:
            return 404, {"ok": False, "error": f"Task {task_id} not found"}
        return 200, {"ok": True, "task": updated}

    return await _proxy_or_run(request, f"/api/approvals/{encoded}/decision", _run)


@router.post("/admin/import/hermes")
async def post_import_hermes(request: Request) -> JSONResponse:
    def _run() -> tuple[int, Any]:
        store = _get_store()
        result = _run_sync_now(store)
        return 200, result

    return await _proxy_or_run(request, "/api/admin/import/hermes", _run, timeout=60.0)


@router.post("/admin/recalculate-costs")
async def post_recalculate_costs(request: Request) -> JSONResponse:
    def _run() -> tuple[int, Any]:
        store = _get_store()
        return 200, store.recalculate_all_costs()

    return await _proxy_or_run(request, "/api/admin/recalculate-costs", _run, timeout=40.0)


@router.post("/admin/simulate/start")
async def post_sim_start(request: Request) -> JSONResponse:
    def _run() -> tuple[int, Any]:
        return 200, {"ok": True, "simulationActive": False, "mode": "embedded"}

    return await _proxy_or_run(request, "/api/admin/simulate/start", _run)


@router.post("/admin/simulate/stop")
async def post_sim_stop(request: Request) -> JSONResponse:
    def _run() -> tuple[int, Any]:
        return 200, {"ok": True, "simulationActive": False, "mode": "embedded"}

    return await _proxy_or_run(request, "/api/admin/simulate/stop", _run)


@router.post("/admin/reset")
async def post_reset(request: Request) -> JSONResponse:
    external = _get_external_endpoint()
    if external:
        body = await request.body()
        status, payload = await asyncio.to_thread(
            _forward_sync, external, "POST", "/api/admin/reset", request.url.query, body, 25.0
        )
        return JSONResponse(content=payload, status_code=status)

    try:
        body_obj = await _read_json_body(request)
    except ValueError:
        body_obj = {}

    def _run() -> tuple[int, Any]:
        store = _get_store()
        store.reset(keep_history=bool(body_obj.get("keepHistory")))
        return 200, {"ok": True}

    return await _proxy_or_run(request, "/api/admin/reset", _run)
