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

import ast
import asyncio
import hashlib
import importlib
import importlib.util
import json
import logging
import os
import sys
import threading
import time
from pathlib import Path
from typing import Any, Callable, Optional

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

_DASHBOARD_DIR = Path(__file__).resolve().parent
_PLUGIN_DIR = _DASHBOARD_DIR.parent


def _load_dashboard_subpackage(suffix: str, init_path: Path, search_dir: Optional[Path] = None) -> Any:
    """Load a sibling module/package inside ``dashboard/`` under Hermes's remount-managed prefix.

    Hermes's ``web_server_plugin_remount.api_module_names`` automatically tracks, stages, swaps,
    and rolls back ``<__name__>_*`` modules whose ``__file__`` lies inside ``dashboard/``.
    """
    mod_name = f"{__name__}_{suffix}"
    existing = sys.modules.get(mod_name)
    if existing is not None:
        origin = getattr(existing, "__file__", None)
        try:
            if origin and Path(str(origin)).resolve() == init_path.resolve():
                return existing
        except OSError:
            pass
    importlib.invalidate_caches()
    kwargs: dict[str, Any] = {}
    if search_dir is not None:
        kwargs["submodule_search_locations"] = [str(search_dir)]
    spec = importlib.util.spec_from_file_location(mod_name, init_path, **kwargs)
    if spec is None or spec.loader is None:
        raise ImportError(f"Cannot load dashboard module {mod_name} from {init_path}")
    module = importlib.util.module_from_spec(spec)
    sys.modules[mod_name] = module
    try:
        spec.loader.exec_module(module)
    except BaseException:
        prefix = f"{mod_name}."
        for k in list(sys.modules):
            if k == mod_name or k.startswith(prefix):
                sys.modules.pop(k, None)
        raise
    return module


_core = _load_dashboard_subpackage(
    "core",
    _DASHBOARD_DIR / "agent_monitor_core" / "__init__.py",
    search_dir=_DASHBOARD_DIR / "agent_monitor_core",
)

try:
    API_VERSION = _core.API_VERSION
    DEFAULT_HIGH_RISK_PATTERNS = _core.DEFAULT_HIGH_RISK_PATTERNS
    DEFAULT_PLUGIN_CONFIG = _core.DEFAULT_PLUGIN_CONFIG
    PLUGIN_VERSION = _core.PLUGIN_VERSION
    SyncValidationError = _core.SyncValidationError
    TelemetryStore = _core.TelemetryStore
    UpstreamFetchError = _core.UpstreamFetchError
    VALID_CATALOG_SOURCES = _core.VALID_CATALOG_SOURCES
    compute_catalog_diff = _core.compute_catalog_diff
    emit_plugin_event = _core.emit_plugin_event
    fetch_catalog_source = _core.fetch_catalog_source
    fetch_live_fx = _core.fetch_live_fx
    get_env_overrides = _core.get_env_overrides
    get_local_cache_info = _core.get_local_cache_info
    load_effective_config = _core.load_effective_config
    lookup_local_cache_suggestions = _core.lookup_local_cache_suggestions
    resolve_active_profile_home = _core.resolve_active_profile_home
    resolve_data_dir = _core.resolve_data_dir
    resolve_hermes_root = _core.resolve_hermes_root
    save_user_settings = _core.save_user_settings
except BaseException:
    _core_mod_name = getattr(_core, "__name__", f"{__name__}_core")
    _core_prefix = f"{_core_mod_name}."
    for _k in list(sys.modules):
        if _k == _core_mod_name or _k.startswith(_core_prefix):
            sys.modules.pop(_k, None)
    raise


def _load_build_meta() -> tuple[str, str, str, str]:
    """Read ``_build_meta.py`` directly from source via AST to bypass ``.pyc`` mtime/size caching."""
    meta_file = _DASHBOARD_DIR / "_build_meta.py"
    if not meta_file.is_file():
        return str(PLUGIN_VERSION), "", "", ""
    try:
        tree = ast.parse(meta_file.read_text(encoding="utf-8"), filename=str(meta_file))
        values: dict[str, str] = {}
        target_keys = ("PLUGIN_VERSION", "SERVER_UI_BUILD", "SERVER_DESKTOP_UI_BUILD", "SERVER_WEB_UI_BUILD")
        for node in tree.body:
            if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
                key = node.targets[0].id
                if key in target_keys:
                    val = ast.literal_eval(node.value)
                    if isinstance(val, str):
                        values[key] = val
        ver = values.get("PLUGIN_VERSION") or str(PLUGIN_VERSION)
        compat_build = values.get("SERVER_UI_BUILD") or ""
        desktop_build = values.get("SERVER_DESKTOP_UI_BUILD") or compat_build
        web_build = values.get("SERVER_WEB_UI_BUILD") or compat_build
        if not compat_build:
            compat_build = desktop_build or web_build
        return ver, compat_build, desktop_build, web_build
    except Exception:
        return str(PLUGIN_VERSION), "", "", ""


def _compute_backend_build(plugin_version: str) -> str:
    """Compute a deterministic 12-char LF-normalized SHA-256 fingerprint of backend Python sources."""
    hasher = hashlib.sha256()
    hasher.update(f"version:{plugin_version}\0".encode("utf-8"))
    candidates: list[tuple[str, Path]] = []

    root_init = _PLUGIN_DIR / "__init__.py"
    if root_init.is_file():
        candidates.append(("__init__.py", root_init))

    for dirpath, dirnames, filenames in os.walk(_DASHBOARD_DIR):
        dirnames[:] = sorted(d for d in dirnames if d != "__pycache__" and not d.startswith("."))
        for fname in sorted(filenames):
            if not fname.endswith(".py") or fname == "_build_meta.py":
                continue
            fpath = Path(dirpath) / fname
            rel = f"dashboard/{fpath.relative_to(_DASHBOARD_DIR).as_posix()}"
            candidates.append((rel, fpath))

    candidates.sort(key=lambda item: item[0])
    for rel, fpath in candidates:
        try:
            raw = fpath.read_bytes().replace(b"\r\n", b"\n").replace(b"\r", b"\n")
        except OSError:
            continue
        hasher.update(rel.encode("utf-8"))
        hasher.update(b"\0")
        hasher.update(raw)
        hasher.update(b"\0")
    return hasher.hexdigest()[:12]


_EFFECTIVE_PLUGIN_VERSION, SERVER_UI_BUILD, SERVER_DESKTOP_UI_BUILD, SERVER_WEB_UI_BUILD = _load_build_meta()
BACKEND_BUILD = _compute_backend_build(_EFFECTIVE_PLUGIN_VERSION)
LOADED_AT_MS = int(time.time() * 1000)


def _runtime_meta() -> dict[str, Any]:
    return {
        "pluginVersion": _EFFECTIVE_PLUGIN_VERSION,
        "apiVersion": API_VERSION,
        "backendBuild": BACKEND_BUILD,
        "serverUiBuild": SERVER_UI_BUILD,
        "serverDesktopUiBuild": SERVER_DESKTOP_UI_BUILD,
        "serverWebUiBuild": SERVER_WEB_UI_BUILD,
        "loadedAt": LOADED_AT_MS,
    }

log = logging.getLogger(__name__)
router = APIRouter()

_store_lock = threading.Lock()
_store_instance: Optional[TelemetryStore] = None
_store_data_dir: Optional[Path] = None
_store_hermes_root: Optional[Path] = None

_prune_lock = threading.Lock()
_last_prune_at: Optional[float] = None
_prune_running = False
_PRUNE_INTERVAL_SEC = 6 * 3600.0

_cfg_cache_lock = threading.Lock()
_cfg_cache_key: Optional[tuple[Any, ...]] = None
_cfg_cache_resolved_dir: Optional[Path] = None
_cfg_cache_resolved_sig: Optional[tuple[int, int]] = None
_cfg_cache_val: Optional[dict[str, Any]] = None


def _file_stat_sig(path: Path) -> tuple[int, int]:
    try:
        st = path.stat()
        return (int(st.st_mtime_ns), int(st.st_size))
    except OSError:
        return (-1, -1)


def _compute_config_cache_key() -> tuple[Any, ...]:
    hermes_home_env = os.getenv("HERMES_HOME", "").strip()
    env_data_dir = os.getenv("AGENT_MONITOR_DATA_DIR", "").strip()
    env_mode = os.getenv("AGENT_MONITOR_APPROVAL_MODE", "").strip().lower()
    profile_home = resolve_active_profile_home()
    config_yaml = profile_home / "config.yaml"
    active_dir = resolve_data_dir()
    settings_json = active_dir / "settings.json"
    return (
        hermes_home_env,
        env_data_dir,
        env_mode,
        str(profile_home),
        _file_stat_sig(config_yaml),
        str(settings_json),
        _file_stat_sig(settings_json),
    )


def _invalidate_config_cache() -> None:
    global _cfg_cache_key, _cfg_cache_resolved_dir, _cfg_cache_resolved_sig, _cfg_cache_val
    with _cfg_cache_lock:
        _cfg_cache_key = None
        _cfg_cache_resolved_dir = None
        _cfg_cache_resolved_sig = None
        _cfg_cache_val = None


def _load_plugin_config() -> dict[str, Any]:
    global _cfg_cache_key, _cfg_cache_resolved_dir, _cfg_cache_resolved_sig, _cfg_cache_val
    key = _compute_config_cache_key()
    with _cfg_cache_lock:
        if _cfg_cache_key == key and _cfg_cache_val is not None:
            if _cfg_cache_resolved_dir is None or _file_stat_sig(_cfg_cache_resolved_dir / "settings.json") == _cfg_cache_resolved_sig:
                return _cfg_cache_val
    cfg = load_effective_config()
    resolved_dir = resolve_data_dir(cfg.get("data_dir"))
    resolved_sig = _file_stat_sig(resolved_dir / "settings.json")
    with _cfg_cache_lock:
        _cfg_cache_key = key
        _cfg_cache_resolved_dir = resolved_dir
        _cfg_cache_resolved_sig = resolved_sig
        _cfg_cache_val = cfg
    return cfg


def _get_store() -> tuple[TelemetryStore, dict[str, Any]]:
    global _store_instance, _store_data_dir, _store_hermes_root
    cfg = _load_plugin_config()
    target_dir = resolve_data_dir(cfg.get("data_dir"))
    profile_home = resolve_active_profile_home()
    include_all = bool(cfg.get("include_all_profiles", False))
    with _store_lock:
        if (
            _store_instance is not None
            and _store_data_dir == target_dir
            and _store_hermes_root == profile_home
        ):
            _store_instance.include_all_profiles = include_all
            return _store_instance, cfg
    new_store = TelemetryStore(
        target_dir,
        hermes_home=profile_home,
        include_all_profiles=include_all,
    )
    with _store_lock:
        if (
            _store_instance is not None
            and _store_data_dir == target_dir
            and _store_hermes_root == profile_home
        ):
            new_store.close()
            _store_instance.include_all_profiles = include_all
            return _store_instance, cfg
        # Replace without forcibly closing the previous store so any in-flight
        # asyncio.to_thread callers finish cleanly; TelemetryStore's weakref
        # finalizer closes runtime.db once all references drop.
        _store_instance = new_store
        _store_data_dir = target_dir
        _store_hermes_root = profile_home
        return _store_instance, cfg


def close_store() -> None:
    """Explicitly close the cached TelemetryStore & clear config caches (safe for Hermes remount/unload)."""
    global _store_instance, _store_data_dir, _store_hermes_root
    old_store: Optional[TelemetryStore] = None
    with _store_lock:
        old_store = _store_instance
        _store_instance = None
        _store_data_dir = None
        _store_hermes_root = None
    _invalidate_config_cache()
    if old_store is not None:
        try:
            old_store.clear_cache()
        except Exception as exc:
            log.debug("Agent Monitor store clear_cache error on shutdown: %s", exc)
        try:
            old_store.close()
        except Exception as exc:
            log.debug("Agent Monitor store close error on shutdown: %s", exc)


def shutdown() -> None:
    """Lifecycle teardown hook for Hermes dashboard remount/shutdown."""
    close_store()


def _maybe_prune(store: TelemetryStore, cfg: dict[str, Any]) -> None:
    """Schedule non-blocking background pruning of runtime.db when due."""
    global _prune_running
    retention_days = max(0, int(cfg.get("retention_days") or 0))
    now = time.monotonic()
    with _prune_lock:
        if _prune_running:
            return
        if _last_prune_at is not None and (now - _last_prune_at) < _PRUNE_INTERVAL_SEC:
            return
        _prune_running = True

    def _bg_prune() -> None:
        global _last_prune_at, _prune_running
        try:
            # Even when retention_days == 0 (no age pruning), enforce ring-buffer caps in runtime.db
            store.prune_old_records(retention_days)
            with _prune_lock:
                _last_prune_at = time.monotonic()
        except Exception as exc:
            log.debug("Agent Monitor runtime log pruning skipped: %s", exc)
        finally:
            with _prune_lock:
                _prune_running = False

    threading.Thread(target=_bg_prune, name="agent-monitor-prune", daemon=True).start()


def _extract_filters(request: Request) -> dict[str, Any]:
    qp = request.query_params
    raw_limit = (qp.get("limit") or "").strip()
    raw_offset = (qp.get("offset") or "").strip()
    clean_limit: Any = ""
    if raw_limit:
        try:
            clean_limit = max(1, min(200, int(raw_limit)))
        except ValueError:
            clean_limit = ""
    clean_offset: Any = ""
    if raw_offset:
        try:
            clean_offset = max(0, int(raw_offset))
        except ValueError:
            clean_offset = ""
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
        "limit": clean_limit,
        "offset": clean_offset,
    }


_MAX_JSON_BODY_BYTES = 2 * 1024 * 1024
_MAX_PATH_ID_LEN = 256
_MAX_NOTE_LEN = 500


class _UnsupportedMediaTypeError(Exception):
    pass


class _PayloadTooLargeError(Exception):
    pass


async def _run_embedded(api_path: str, fn: Callable[[], tuple[int, Any]]) -> JSONResponse:
    try:
        status, payload = await asyncio.to_thread(fn)
        return JSONResponse(content=payload, status_code=status)
    except Exception:
        log.exception("Agent Monitor embedded API error on %s", api_path)
        return JSONResponse(content={"ok": False, "error": "Internal server error"}, status_code=500)


def _require_json_content_type(request: Request) -> None:
    ct = (request.headers.get("content-type") or "").split(";", 1)[0].strip().lower()
    if ct != "application/json":
        raise _UnsupportedMediaTypeError("Content-Type must be application/json")


async def _read_json_body(request: Request) -> dict[str, Any]:
    _require_json_content_type(request)
    raw_len = request.headers.get("content-length")
    if raw_len is not None:
        try:
            if int(raw_len) > _MAX_JSON_BODY_BYTES:
                raise _PayloadTooLargeError(f"Request body exceeds {_MAX_JSON_BODY_BYTES // (1024 * 1024)} MiB limit")
        except ValueError:
            pass
    chunks: list[bytes] = []
    total = 0
    async for chunk in request.stream():
        if not chunk:
            continue
        total += len(chunk)
        if total > _MAX_JSON_BODY_BYTES:
            raise _PayloadTooLargeError(f"Request body exceeds {_MAX_JSON_BODY_BYTES // (1024 * 1024)} MiB limit")
        chunks.append(chunk)
    raw = b"".join(chunks)
    if not raw:
        return {}
    try:
        parsed = json.loads(raw.decode("utf-8"))
    except UnicodeDecodeError as exc:
        raise ValueError(f"Invalid UTF-8 body: {exc}") from exc
    if not isinstance(parsed, dict):
        raise ValueError("JSON body must be an object")
    return parsed


def _body_error_response(exc: Exception) -> JSONResponse:
    if isinstance(exc, _UnsupportedMediaTypeError):
        return JSONResponse(content={"ok": False, "error": str(exc)}, status_code=415)
    if isinstance(exc, _PayloadTooLargeError):
        return JSONResponse(content={"ok": False, "error": str(exc)}, status_code=413)
    return JSONResponse(content={"ok": False, "error": f"Invalid JSON: {exc}"}, status_code=400)


def _parse_strict_bool(val: Any, field: str, default: bool = False) -> bool:
    if val is None:
        return default
    if isinstance(val, bool):
        return val
    raise ValueError(f"{field} must be a boolean")


def _validate_path_id(val: str, field: str, max_len: int = _MAX_PATH_ID_LEN) -> Optional[str]:
    s = str(val or "").strip()
    if not s:
        return f"{field} must not be empty"
    if len(s) > max_len:
        return f"{field} exceeds maximum length ({max_len})"
    if any(ord(ch) < 32 or ord(ch) == 127 for ch in s):
        return f"{field} contains forbidden control characters"
    return None


@router.get("/health")
async def get_health() -> JSONResponse:
    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        return 200, {
            "ok": True,
            **_runtime_meta(),
            "mode": "direct-raw-readonly",
            "activeProfile": store.active_profile,
            "includeAllProfiles": bool(cfg.get("include_all_profiles", False)),
            "uptimeSec": int((time.time() * 1000 - store.started_at) / 1000),
            "dbPath": str(store.db_path),
            "hermesHome": str(store.hermes_home),
        }

    return await _run_embedded("/health", _run)


@router.get("/live-pulse")
async def get_live_pulse(request: Request) -> JSONResponse:
    session_id = request.query_params.get("sessionId") or ""
    raw_tz = (request.query_params.get("tzOffsetMin") or "").strip()
    tz_offset_min: Optional[int] = None
    if raw_tz:
        try:
            tz_offset_min = max(-840, min(840, int(raw_tz)))
        except ValueError:
            tz_offset_min = None

    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        _maybe_prune(store, cfg)
        try:
            payload = store.get_live_pulse(
                session_id=session_id,
                project_aliases=cfg.get("project_aliases"),
                ignored_workspaces=cfg.get("ignored_workspaces"),
                tz_offset_min=tz_offset_min,
            )
        except TypeError:
            payload = store.get_live_pulse(
                session_id=session_id,
                project_aliases=cfg.get("project_aliases"),
                ignored_workspaces=cfg.get("ignored_workspaces"),
            )
        response = {
            **payload,
            **_runtime_meta(),
            "uiPrefs": {
                "showStatusbarChip": bool(cfg.get("show_statusbar_chip", True)),
                "showKanbanBadges": bool(cfg.get("show_kanban_badges", True)),
                "showSessionBadges": bool(cfg.get("show_session_badges", True)),
                "approvalMode": str(cfg.get("approval_mode") or "observe"),
            },
        }
        return 200, response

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
        response = {
            **payload,
            **_runtime_meta(),
            "approvalMode": str(cfg.get("approval_mode") or "observe"),
        }
        return 200, response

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
    id_err = _validate_path_id(session_id, "session_id")
    if id_err:
        return JSONResponse(content={"ok": False, "error": id_err}, status_code=400)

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
            **_runtime_meta(),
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
    except (_UnsupportedMediaTypeError, _PayloadTooLargeError, ValueError) as exc:
        return _body_error_response(exc)

    def _run() -> tuple[int, Any]:
        store, _ = _get_store()
        try:
            updated = save_user_settings(patch, data_dir=store.data_dir)
        except ValueError as exc:
            return 400, {"ok": False, "error": str(exc)}
        _invalidate_config_cache()
        with _store_lock:
            store.include_all_profiles = bool(updated.get("include_all_profiles", False))
        store.clear_cache()
        emit_plugin_event(
            "settings.changed",
            {
                "approvalMode": updated.get("approval_mode"),
                "includeAllProfiles": bool(updated.get("include_all_profiles", False)),
            },
            force=True,
        )
        return 200, {
            "ok": True,
            **_runtime_meta(),
            "config": updated,
            "envOverrides": get_env_overrides(),
            "settingsPath": str(store.data_dir / "settings.json"),
            "diagnostics": store.get_diagnostics(
                project_aliases=updated.get("project_aliases"),
                ignored_workspaces=updated.get("ignored_workspaces"),
                include_all_profiles=bool(updated.get("include_all_profiles", False)),
            ),
        }

    return await _run_embedded("/settings", _run)


def _build_pricing_response(store: TelemetryStore, cfg: dict[str, Any]) -> dict[str, Any]:
    pricing_cfg = store.pricing.get_config()
    usage_stats = store.get_pricing_usage_stats(
        project_aliases=cfg.get("project_aliases"),
        ignored_workspaces=cfg.get("ignored_workspaces"),
    )
    unmatched = usage_stats.get("unmatchedModels") or []
    if unmatched:
        suggestions = lookup_local_cache_suggestions(
            store.hermes_home,
            [u["canonicalModel"] for u in unmatched],
        )
        for u in unmatched:
            sug = suggestions.get(u["canonicalModel"])
            if sug is not None:
                u["suggestedRate"] = sug

    pricing_cfg["usageStats"] = usage_stats
    pricing_cfg["localCache"] = get_local_cache_info(store.hermes_home)
    pricing_cfg["syncSources"] = sorted(VALID_CATALOG_SOURCES)
    return pricing_cfg


@router.get("/pricing")
async def get_pricing() -> JSONResponse:
    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        return 200, _build_pricing_response(store, cfg)

    return await _run_embedded("/pricing", _run)


@router.get("/pricing/export")
async def get_pricing_export() -> JSONResponse:
    def _run() -> tuple[int, Any]:
        store, _ = _get_store()
        return 200, store.pricing.get_persisted_state()

    return await _run_embedded("/pricing/export", _run)


@router.put("/pricing")
async def put_pricing(request: Request) -> JSONResponse:
    try:
        patch = await _read_json_body(request)
    except (_UnsupportedMediaTypeError, _PayloadTooLargeError, ValueError) as exc:
        return _body_error_response(exc)

    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        try:
            store.pricing.update_config(patch)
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
        return 200, {
            "ok": True,
            "config": _build_pricing_response(store, cfg),
            "recalc": recalc,
        }

    return await _run_embedded("/pricing", _run)


@router.post("/pricing/sync/fx")
async def post_pricing_sync_fx(request: Request) -> JSONResponse:
    try:
        body = await _read_json_body(request)
        apply_flag = _parse_strict_bool(body.get("apply"), "apply", default=False)
    except (_UnsupportedMediaTypeError, _PayloadTooLargeError, ValueError) as exc:
        return _body_error_response(exc)

    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        fx_res = fetch_live_fx()
        if not fx_res.get("ok"):
            return 502, fx_res
        if not apply_flag:
            return 200, {**fx_res, "dryRun": True}
        try:
            store.pricing.update_config(
                {
                    "usdToCny": fx_res["usdToCny"],
                    "fxMeta": {
                        "source": fx_res["source"],
                        "updatedAt": fx_res["updatedAt"],
                        "manual": False,
                    },
                }
            )
        except ValueError as exc:
            return 400, {"ok": False, "error": str(exc)}
        recalc = store.recalculate_all_costs(
            project_aliases=cfg.get("project_aliases"),
            ignored_workspaces=cfg.get("ignored_workspaces"),
        )
        emit_plugin_event(
            "telemetry.updated",
            {"reason": "fx_synced", "usdToCny": fx_res["usdToCny"]},
            force=True,
        )
        return 200, {
            **fx_res,
            "dryRun": False,
            "config": _build_pricing_response(store, cfg),
            "recalc": recalc,
        }

    return await _run_embedded("/pricing/sync/fx", _run)


@router.post("/pricing/sync/catalog")
async def post_pricing_sync_catalog(request: Request) -> JSONResponse:
    try:
        body = await _read_json_body(request)
        apply_flag = _parse_strict_bool(body.get("apply"), "apply", default=False)
        overwrite_locked = _parse_strict_bool(body.get("overwriteLocked"), "overwriteLocked", default=False)
    except (_UnsupportedMediaTypeError, _PayloadTooLargeError, ValueError) as exc:
        return _body_error_response(exc)

    source = str(body.get("source") or "hermes_cache").strip().lower()
    raw_custom_url = body.get("customUrl")
    custom_url = str(raw_custom_url) if raw_custom_url is not None else ""
    raw_selected = body.get("selectedKeys")

    if source not in VALID_CATALOG_SOURCES:
        return JSONResponse(
            content={"ok": False, "error": f"Unsupported source '{source}'"},
            status_code=400,
        )
    if raw_selected is not None and not isinstance(raw_selected, list):
        return JSONResponse(
            content={"ok": False, "error": "selectedKeys must be a list of model keys"},
            status_code=400,
        )

    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        try:
            fetched_models, updated_at = fetch_catalog_source(
                source,
                hermes_home=store.hermes_home,
                custom_url=custom_url,
                use_cache=apply_flag,
            )
        except FileNotFoundError:
            return 404, {"ok": False, "error": "Local model metadata cache not found"}
        except SyncValidationError as exc:
            return 400, {"ok": False, "error": str(exc)}
        except UpstreamFetchError as exc:
            return 502, {"ok": False, "error": str(exc)}
        except Exception:
            log.exception("Failed to fetch catalog from %s", source)
            return 502, {"ok": False, "error": f"Failed to fetch catalog from {source}"}

        usage_stats = store.get_pricing_usage_stats(
            project_aliases=cfg.get("project_aliases"),
            ignored_workspaces=cfg.get("ignored_workspaces"),
        )
        used_keys = set((usage_stats.get("byModel") or {}).keys())
        unmatched_keys = {u["canonicalModel"] for u in (usage_stats.get("unmatchedModels") or [])}

        diff = compute_catalog_diff(
            store.pricing,
            fetched_models,
            used_keys=used_keys,
            unmatched_keys=unmatched_keys,
        )

        if not apply_flag:
            return 200, {
                "ok": True,
                "dryRun": True,
                "source": source,
                "updatedAt": updated_at,
                "diff": diff,
            }

        if raw_selected is not None:
            keys_to_apply = [str(k or "").strip().lower() for k in raw_selected if str(k or "").strip()]
        else:
            keys_to_apply = [item["key"] for item in diff["updated"]] + [
                item["key"] for item in diff["lockedByUser"]
            ]

        selected_map = {k: fetched_models[k] for k in keys_to_apply if k in fetched_models}
        try:
            res = store.pricing.apply_synced_catalog(
                source=source,
                updated_at=updated_at,
                models=selected_map,
                overwrite_locked=overwrite_locked,
            )
        except ValueError as exc:
            return 400, {"ok": False, "error": str(exc)}

        recalc = store.recalculate_all_costs(
            project_aliases=cfg.get("project_aliases"),
            ignored_workspaces=cfg.get("ignored_workspaces"),
        )
        emit_plugin_event(
            "telemetry.updated",
            {"reason": "catalog_synced", "source": source, "applied": res["applied"]},
            force=True,
        )
        return 200, {
            "ok": True,
            "dryRun": False,
            "source": source,
            "updatedAt": updated_at,
            "applied": res["applied"],
            "skippedLocked": res["skippedLocked"],
            "config": _build_pricing_response(store, cfg),
            "recalc": recalc,
        }

    return await _run_embedded("/pricing/sync/catalog", _run)


@router.post("/approvals/{task_id:path}/decision")
async def post_approval(task_id: str, request: Request) -> JSONResponse:
    id_err = _validate_path_id(task_id, "task_id")
    if id_err:
        return JSONResponse(content={"ok": False, "error": id_err}, status_code=400)
    try:
        body_obj = await _read_json_body(request)
    except (_UnsupportedMediaTypeError, _PayloadTooLargeError, ValueError) as exc:
        return _body_error_response(exc)

    raw_note = body_obj.get("note")
    note_str = str(raw_note) if raw_note is not None else ""
    if len(note_str) > _MAX_NOTE_LEN or any(ord(ch) < 32 or ord(ch) == 127 for ch in note_str):
        return JSONResponse(
            content={"ok": False, "error": f"note must be <= {_MAX_NOTE_LEN} printable characters"},
            status_code=400,
        )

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
                note_str,
            )
        except ValueError as exc:
            return 400, {"ok": False, "error": str(exc)}
        if updated is None:
            return 404, {"ok": False, "error": f"Approval {task_id} not found"}
        if updated.get("readOnlyMirror"):
            return 400, {
                "ok": False,
                "readOnlyMirror": True,
                "error": "Native approval mirrors are notification-only; respond in Hermes's native approval prompt.",
            }
        if updated.get("alreadyResolved"):
            clean_task = {k: v for k, v in updated.items() if k != "alreadyResolved"}
            return 409, {
                "ok": False,
                "error": "Approval already resolved",
                "alreadyResolved": True,
                "task": clean_task,
            }
        emit_plugin_event(
            "approval.decided",
            {"taskId": task_id, "decision": decision_val, "status": updated.get("status")},
            force=True,
        )
        return 200, {"ok": True, "task": updated}

    return await _run_embedded(f"/approvals/{task_id}/decision", _run)


@router.post("/admin/import/hermes")
async def post_import_hermes(request: Request) -> JSONResponse:
    try:
        await _read_json_body(request)
    except (_UnsupportedMediaTypeError, _PayloadTooLargeError, ValueError) as exc:
        return _body_error_response(exc)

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
