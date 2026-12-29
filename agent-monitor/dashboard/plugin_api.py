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
import inspect
import json
import logging
import os
import sys
import threading
import time
import unicodedata
from collections import OrderedDict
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
    VALID_SESSION_HINTS = _core.VALID_SESSION_HINTS
    VALID_WORKFLOW_SORTS = _core.VALID_WORKFLOW_SORTS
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

_MAX_PROFILE_CACHES = 32

_store_lock = threading.Lock()
_stores: OrderedDict[tuple[Path, Path], TelemetryStore] = OrderedDict()
_store_instance: Optional[TelemetryStore] = None

_prune_lock = threading.Lock()
_last_prune_by_dir: dict[Path, float] = {}
_prune_running_dirs: set[Path] = set()
_PRUNE_INTERVAL_SEC = 6 * 3600.0

_cfg_cache_lock = threading.Lock()
_cfg_caches: OrderedDict[str, tuple[tuple[Any, ...], Path, tuple[int, int], dict[str, Any]]] = OrderedDict()
_cfg_cache_val: Optional[dict[str, Any]] = None


def _file_stat_sig(path: Path) -> tuple[int, int]:
    try:
        st = path.stat()
        return (int(st.st_mtime_ns), int(st.st_size))
    except OSError:
        return (-1, -1)


def _compute_config_cache_key(profile_home: Path) -> tuple[Any, ...]:
    env_data_dir = os.getenv("AGENT_MONITOR_DATA_DIR", "").strip()
    env_mode = os.getenv("AGENT_MONITOR_APPROVAL_MODE", "").strip().lower()
    config_yaml = profile_home / "config.yaml"
    active_dir = resolve_data_dir(hermes_home=profile_home)
    settings_json = active_dir / "settings.json"
    return (
        str(profile_home),
        env_data_dir,
        env_mode,
        _file_stat_sig(config_yaml),
        str(settings_json),
        _file_stat_sig(settings_json),
    )


def _invalidate_config_cache(profile_home: Optional[Path] = None) -> None:
    global _cfg_cache_val
    with _cfg_cache_lock:
        if profile_home is None:
            _cfg_caches.clear()
            _cfg_cache_val = None
        else:
            _cfg_caches.pop(str(profile_home), None)
            if not _cfg_caches:
                _cfg_cache_val = None


def _load_plugin_config(hermes_home: Optional[str | Path] = None) -> dict[str, Any]:
    global _cfg_cache_val
    profile_home = resolve_active_profile_home(hermes_home)
    cache_id = str(profile_home)
    key = _compute_config_cache_key(profile_home)
    with _cfg_cache_lock:
        cached = _cfg_caches.get(cache_id)
        if cached is not None:
            c_key, c_dir, c_sig, c_val = cached
            if c_key == key and _file_stat_sig(c_dir / "settings.json") == c_sig:
                _cfg_caches.move_to_end(cache_id)
                _cfg_cache_val = c_val
                return c_val
    cfg = load_effective_config(hermes_home=profile_home)
    resolved_dir = resolve_data_dir(cfg.get("data_dir"), hermes_home=profile_home)
    resolved_sig = _file_stat_sig(resolved_dir / "settings.json")
    with _cfg_cache_lock:
        _cfg_caches[cache_id] = (key, resolved_dir, resolved_sig, cfg)
        _cfg_caches.move_to_end(cache_id)
        while len(_cfg_caches) > _MAX_PROFILE_CACHES:
            _cfg_caches.popitem(last=False)
        _cfg_cache_val = cfg
    return cfg


def _get_store(hermes_home: Optional[str | Path] = None) -> tuple[TelemetryStore, dict[str, Any]]:
    """Resolve the active request's profile via ``get_hermes_home()`` and return its isolated store."""
    global _store_instance
    profile_home = resolve_active_profile_home(hermes_home)
    cfg = _load_plugin_config(hermes_home=profile_home)
    target_dir = resolve_data_dir(cfg.get("data_dir"), hermes_home=profile_home)
    include_all = bool(cfg.get("include_all_profiles", False))
    store_key = (target_dir, profile_home)
    with _store_lock:
        existing = _stores.get(store_key)
        if existing is not None:
            existing.include_all_profiles = include_all
            _stores.move_to_end(store_key)
            _store_instance = existing
            return existing, cfg
    new_store = TelemetryStore(
        target_dir,
        hermes_home=profile_home,
        include_all_profiles=include_all,
    )
    with _store_lock:
        existing = _stores.get(store_key)
        if existing is not None:
            new_store.close()
            existing.include_all_profiles = include_all
            _stores.move_to_end(store_key)
            _store_instance = existing
            return existing, cfg
        _stores[store_key] = new_store
        _stores.move_to_end(store_key)
        _store_instance = new_store
        while len(_stores) > _MAX_PROFILE_CACHES:
            # Evict oldest store without forcibly closing while in-flight calls may finish;
            # weakref finalizer closes runtime.db once references drop.
            _stores.popitem(last=False)
        return new_store, cfg


def close_store() -> None:
    """Explicitly close all cached per-profile TelemetryStores & clear config caches."""
    global _store_instance
    old_stores: list[TelemetryStore] = []
    with _store_lock:
        old_stores = list(_stores.values())
        _stores.clear()
        _store_instance = None
    _invalidate_config_cache(None)
    with _prune_lock:
        _last_prune_by_dir.clear()
        _prune_running_dirs.clear()
    for old_store in old_stores:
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
    """Schedule non-blocking per-profile background pruning of runtime.db when due."""
    retention_days = max(0, int(cfg.get("retention_days") or 0))
    target_dir = store.data_dir
    now = time.monotonic()
    with _prune_lock:
        if target_dir in _prune_running_dirs:
            return
        last_at = _last_prune_by_dir.get(target_dir)
        if last_at is not None and (now - last_at) < _PRUNE_INTERVAL_SEC:
            return
        _prune_running_dirs.add(target_dir)

    def _bg_prune() -> None:
        try:
            # Even when retention_days == 0 (no age pruning), enforce ring-buffer caps in runtime.db
            store.prune_old_records(retention_days)
            with _prune_lock:
                _last_prune_by_dir[target_dir] = time.monotonic()
        except Exception as exc:
            log.debug("Agent Monitor runtime log pruning skipped: %s", exc)
        finally:
            with _prune_lock:
                _prune_running_dirs.discard(target_dir)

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
    raw = str(val or "")
    if any(unicodedata.category(ch) == "Cc" for ch in raw):
        return f"{field} contains forbidden control characters"
    if len(raw) > max_len:
        return f"{field} exceeds maximum length ({max_len})"
    s = raw.strip()
    if not s:
        return f"{field} must not be empty"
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


def _store_kwargs(cfg: dict[str, Any]) -> dict[str, Any]:
    return {
        "project_aliases": cfg.get("project_aliases"),
        "ignored_workspaces": cfg.get("ignored_workspaces"),
        "include_all_profiles": bool(cfg.get("include_all_profiles", False)),
    }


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
        skw = _store_kwargs(cfg)
        sig = inspect.signature(store.get_live_pulse)
        params = sig.parameters
        has_var_kw = any(p.kind == inspect.Parameter.VAR_KEYWORD for p in params.values())
        call_kwargs: dict[str, Any] = {
            "session_id": session_id,
            "project_aliases": skw["project_aliases"],
            "ignored_workspaces": skw["ignored_workspaces"],
            "include_all_profiles": skw["include_all_profiles"],
        }
        if has_var_kw or "tz_offset_min" in params:
            call_kwargs["tz_offset_min"] = tz_offset_min
        payload = store.get_live_pulse(**call_kwargs)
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
        return 200, store.get_kanban_card_badges(**_store_kwargs(cfg))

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
        return 200, store.get_session_row_badges(limit=limit, **_store_kwargs(cfg))

    return await _run_embedded("/badges/sessions", _run)


@router.get("/query")
async def get_query(request: Request) -> JSONResponse:
    filters = _extract_filters(request)

    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        _maybe_prune(store, cfg)
        payload = store.query(filters, **_store_kwargs(cfg))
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
        return 200, store.get_facets(params, **_store_kwargs(cfg))

    return await _run_embedded("/facets", _run)


@router.get("/sessions/{session_id:path}")
async def get_session(session_id: str, request: Request) -> JSONResponse:
    id_err = _validate_path_id(session_id, "session_id")
    if id_err:
        return JSONResponse(content={"ok": False, "error": id_err}, status_code=400)
    has_profile_param = "profile" in request.query_params
    profile_arg: Optional[str] = None
    if has_profile_param:
        raw_profile = str(request.query_params.get("profile") or "")
        prof_err = _validate_path_id(raw_profile, "profile", max_len=64)
        if prof_err:
            return JSONResponse(content={"ok": False, "error": prof_err}, status_code=400)
        if raw_profile.lower().startswith("hermes:") and not raw_profile[7:].strip():
            return JSONResponse(content={"ok": False, "error": "profile must not be empty"}, status_code=400)
        profile_arg = raw_profile

    qp = request.query_params
    has_filter_params = any(
        (qp.get(k) or "").strip()
        for k in ("range", "from", "to", "workspace", "agent", "provider", "model", "status", "q")
    )
    raw_filters = _extract_filters(request) if has_filter_params else None

    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        detail = store.get_session_detail(
            session_id,
            profile=profile_arg,
            raw_filters=raw_filters,
            **_store_kwargs(cfg),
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
        return 200, store.get_cost_summary(filters, **_store_kwargs(cfg))

    return await _run_embedded("/costs/summary", _run)


@router.get("/costs/projects")
async def get_costs_projects(request: Request) -> JSONResponse:
    filters = _extract_filters(request)

    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        return 200, store.get_project_costs(filters, **_store_kwargs(cfg))

    return await _run_embedded("/costs/projects", _run)


@router.get("/costs/profiles")
async def get_costs_profiles(request: Request) -> JSONResponse:
    filters = _extract_filters(request)

    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        return 200, store.get_profile_costs(filters, **_store_kwargs(cfg))

    return await _run_embedded("/costs/profiles", _run)


@router.get("/costs/kanban")
async def get_costs_kanban(request: Request) -> JSONResponse:
    filters = _extract_filters(request)

    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        return 200, store.get_kanban_chain_costs(filters, **_store_kwargs(cfg))

    return await _run_embedded("/costs/kanban", _run)


def _parse_query_bool(raw: Optional[str], field: str, default: bool = False) -> bool:
    if raw is None:
        return default
    v = str(raw).strip().lower()
    if v in ("1", "true", "yes"):
        return True
    if v in ("0", "false", "no"):
        return False
    raise ValueError(f"{field} must be a boolean ('true' or 'false')")


@router.get("/costs/sessions")
async def get_costs_sessions(request: Request) -> JSONResponse:
    filters = _extract_filters(request)
    raw_hint_param = request.query_params.get("hint")
    if raw_hint_param is None:
        raw_hint = ""
    else:
        raw_hint = raw_hint_param.strip()
        if not raw_hint or raw_hint not in VALID_SESSION_HINTS:
            return JSONResponse(
                content={"ok": False, "error": f"Invalid hint '{raw_hint_param}'"},
                status_code=400,
            )
    try:
        exclude_cron = _parse_query_bool(request.query_params.get("excludeCron"), "excludeCron", default=False)
    except ValueError as exc:
        return JSONResponse(content={"ok": False, "error": str(exc)}, status_code=400)

    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        return 200, store.get_session_costs(
            filters,
            hint=raw_hint,
            exclude_cron=exclude_cron,
            **_store_kwargs(cfg),
        )

    return await _run_embedded("/costs/sessions", _run)


@router.get("/costs/diagnostics")
async def get_costs_diagnostics(request: Request) -> JSONResponse:
    filters = _extract_filters(request)
    try:
        exclude_cron = _parse_query_bool(request.query_params.get("excludeCron"), "excludeCron", default=False)
    except ValueError as exc:
        return JSONResponse(content={"ok": False, "error": str(exc)}, status_code=400)

    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        payload = store.get_cost_diagnostics(
            filters,
            exclude_cron=exclude_cron,
            **_store_kwargs(cfg),
        )
        return 200, {**payload, "apiVersion": API_VERSION}

    return await _run_embedded("/costs/diagnostics", _run)


@router.get("/workflows")
async def get_workflows_route(request: Request) -> JSONResponse:
    filters = _extract_filters(request)
    raw_sort_param = request.query_params.get("sort")
    if raw_sort_param is None:
        raw_sort = "rework"
    else:
        raw_sort = raw_sort_param.strip().lower()
        if not raw_sort or raw_sort not in VALID_WORKFLOW_SORTS:
            return JSONResponse(
                content={"ok": False, "error": f"Invalid sort '{raw_sort_param}'"},
                status_code=400,
            )

    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        payload = store.get_workflows(
            filters,
            sort=raw_sort,
            **_store_kwargs(cfg),
        )
        return 200, {**payload, "apiVersion": API_VERSION}

    return await _run_embedded("/workflows", _run)


@router.get("/workflows/detail")
async def get_workflow_detail_route(request: Request) -> JSONResponse:
    qp = request.query_params
    raw_task_id = qp.get("taskId")
    raw_source_key = qp.get("sourceKey")
    raw_board = qp.get("board")

    tid_err = _validate_path_id(raw_task_id or "", "taskId")
    if tid_err:
        return JSONResponse(content={"ok": False, "error": tid_err}, status_code=400)
    if raw_source_key is not None and raw_source_key != "":
        sk_err = _validate_path_id(raw_source_key, "sourceKey")
        if sk_err:
            return JSONResponse(content={"ok": False, "error": sk_err}, status_code=400)
    if raw_board is not None and raw_board != "":
        b_err = _validate_path_id(raw_board, "board")
        if b_err:
            return JSONResponse(content={"ok": False, "error": b_err}, status_code=400)

    task_id = str(raw_task_id or "").strip()
    source_key = str(raw_source_key or "").strip()
    board = str(raw_board or "").strip()

    if not source_key and not board:
        return JSONResponse(
            content={"ok": False, "error": "sourceKey or board is required"},
            status_code=400,
        )

    filters = _extract_filters(request)

    def _run() -> tuple[int, Any]:
        store, cfg = _get_store()
        detail = store.get_workflow_detail(
            source_key=source_key,
            board=board,
            task_id=task_id,
            raw_filters=filters,
            **_store_kwargs(cfg),
        )
        if detail is None:
            return 404, {"ok": False, "error": "Workflow not found"}
        return 200, {**detail, "apiVersion": API_VERSION}

    return await _run_embedded("/workflows/detail", _run)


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
            "diagnostics": store.get_diagnostics(**_store_kwargs(cfg)),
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
            updated = save_user_settings(patch, data_dir=store.data_dir, hermes_home=store.hermes_home)
        except ValueError as exc:
            return 400, {"ok": False, "error": str(exc)}
        _invalidate_config_cache(store.hermes_home)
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
    usage_stats = store.get_pricing_usage_stats(**_store_kwargs(cfg))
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
        recalc = store.recalculate_all_costs(**_store_kwargs(cfg))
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
        recalc = store.recalculate_all_costs(**_store_kwargs(cfg))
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

        usage_stats = store.get_pricing_usage_stats(**_store_kwargs(cfg))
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

        recalc = store.recalculate_all_costs(**_store_kwargs(cfg))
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
            **_store_kwargs(cfg),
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
