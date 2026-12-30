"""Hermes Agent Monitor lifecycle hook plugin.

Strictly respects Hermes's own ``state.db`` as the single source of truth for
tokens, costs, models, and sessions (never duplicating historical ledger rows).
Hooks write ONLY ephemeral runtime/control-plane events into ``runtime.db``:
  - Cross-process ``gate`` high-risk command approvals
  - Command Guard sandbox verdicts (``OK`` / ``SBOX`` / ``BLOCKED``)
  - Live Decision Trace events
  - Real observed LLM / tool latencies (never fabricated)
  - Real-time ``broadcast_plugin_event`` notifications for instant UI refresh
"""
from __future__ import annotations

import hashlib
import importlib
import importlib.util
import logging
import math
import os
import queue
import re
import shlex
import sys
import threading
import time
from collections import OrderedDict
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator, Optional

log = logging.getLogger("hermes.plugins.agent_monitor")

PLUGIN_DIR = os.path.dirname(os.path.abspath(__file__))

if __package__ and getattr(sys.modules.get(__package__), "__path__", None):
    from .dashboard.agent_monitor_core.config import DEFAULT_PLUGIN_CONFIG, load_effective_config
    from .dashboard.agent_monitor_core.events import emit_plugin_event
    from .dashboard.agent_monitor_core.paths import (
        detect_active_profile_name,
        resolve_active_profile_home,
        resolve_data_dir,
        safe_float,
        safe_int,
    )
    from .dashboard.agent_monitor_core.pricing import resolve_vendor
    from .dashboard.agent_monitor_core.projects import extract_project_from_git_root, extract_project_from_path
    from .dashboard.agent_monitor_core.runtime_state import RuntimeStateStore, classify_connector
else:
    def _load_standalone_core() -> Any:
        core_dir = Path(PLUGIN_DIR) / "dashboard" / "agent_monitor_core"
        core_init = core_dir / "__init__.py"
        pkg_name = f"{__name__}_core"
        existing = sys.modules.get(pkg_name)
        if existing is not None:
            origin = getattr(existing, "__file__", None)
            try:
                if origin and Path(str(origin)).resolve() == core_init.resolve():
                    return existing
            except OSError:
                pass
        importlib.invalidate_caches()
        spec = importlib.util.spec_from_file_location(
            pkg_name,
            core_init,
            submodule_search_locations=[str(core_dir)],
        )
        if spec is None or spec.loader is None:
            raise ImportError(f"Cannot load agent_monitor_core from {core_init}")
        mod = importlib.util.module_from_spec(spec)
        sys.modules[pkg_name] = mod
        try:
            spec.loader.exec_module(mod)
        except BaseException:
            prefix = f"{pkg_name}."
            for k in list(sys.modules):
                if k == pkg_name or k.startswith(prefix):
                    sys.modules.pop(k, None)
            raise
        return mod

    _standalone_core = _load_standalone_core()
    DEFAULT_PLUGIN_CONFIG = _standalone_core.DEFAULT_PLUGIN_CONFIG
    load_effective_config = _standalone_core.load_effective_config
    emit_plugin_event = _standalone_core.emit_plugin_event
    detect_active_profile_name = _standalone_core.detect_active_profile_name
    resolve_active_profile_home = _standalone_core.resolve_active_profile_home
    resolve_data_dir = _standalone_core.resolve_data_dir
    safe_float = _standalone_core.safe_float
    safe_int = _standalone_core.safe_int
    resolve_vendor = _standalone_core.resolve_vendor
    extract_project_from_git_root = _standalone_core.extract_project_from_git_root
    extract_project_from_path = _standalone_core.extract_project_from_path
    RuntimeStateStore = _standalone_core.RuntimeStateStore
    classify_connector = _standalone_core.classify_connector

SHELL_TOOLS = {"terminal", "bash", "execute_code", "shell", "run_command", "process", "process_manage"}
_SHELL_COMMAND_KEYS = ("command", "cmd", "code", "script", "argv", "args")
_NON_COMMAND_SHELL_TOOLS = {"process", "process_manage"}
_READ_TOOL_HINTS = ("read", "search", "list", "view", "glob", "grep", "find", "stat", "cat", "get_", "fetch", "inspect")
_MAX_SESSION_META = 500
_MAX_APPROVAL_MAP = 200
_MAX_CMD_SCAN_LEN = 32768
_MAX_EXACT_APPROVAL_CMD_LEN = 16384
# Reject NUL/C0 controls (except \t and \n), DEL/C1 controls (e.g. 8-bit CSI \x9b),
# carriage return (\r line-overwrite spoofing), and Unicode bidi/zero-width/line-separator chars.
_UNSAFE_DISPLAY_CTRL_RE = re.compile(
    r"[\x00-\x08\x0b-\x1f\x7f-\x9f\u061c\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]"
)
_STOP_SENTINEL = object()

_APPROVAL_DENY_RE = re.compile(
    r"(?<![a-z0-9])(?:deny|denied|disallow|disallowed|reject|rejected|block|blocked|cancel|cancelled|canceled|no|false|unapproved|refuse|refused|abort|aborted)(?![a-z0-9])",
    re.IGNORECASE,
)
_APPROVAL_ALLOW_RE = re.compile(
    r"(?<![a-z0-9])(?:allow|allowed|approve|approved|yes|true|once|always|session)(?![a-z0-9])",
    re.IGNORECASE,
)


class _RuntimeStoreHolder:
    """Reference-counted wrapper around ``RuntimeStateStore`` so unload never closes an in-flight DB."""

    __slots__ = ("store", "data_dir", "refcount", "retired", "closed")

    def __init__(self, store: RuntimeStateStore, data_dir: str) -> None:
        self.store = store
        self.data_dir = data_dir
        self.refcount = 0
        self.retired = False
        self.closed = False


_state_lock = threading.Lock()
_session_meta: OrderedDict[str, dict[str, Any]] = OrderedDict()
_approval_task_ids: OrderedDict[str, str] = OrderedDict()
_plugin_ctx: Any = None
_plugin_ctx_home: Optional[Path] = None

_worker_lock = threading.Lock()
_worker_queue: Optional[queue.Queue[Any]] = None
_worker_thread: Optional[threading.Thread] = None
_worker_stop_event: Optional[threading.Event] = None
_accepting_events = True
_unloaded = False

_MAX_PROFILE_CACHES = 32
_config_lock = threading.Lock()
_config_caches: OrderedDict[str, tuple[float, tuple[Any, ...], Path, dict[str, Any]]] = OrderedDict()

_runtime_lock = threading.Lock()
_runtime_holders: OrderedDict[str, _RuntimeStoreHolder] = OrderedDict()
_runtime_holder: Optional[_RuntimeStoreHolder] = None

_WRITER_PRUNE_INTERVAL_SEC = 6 * 3600.0
_WRITER_PRUNE_WRITE_THRESHOLD = 2000


def _settings_file_sig(path: Path) -> tuple[int, int]:
    try:
        st = path.stat()
        return (int(st.st_mtime_ns), int(st.st_size))
    except OSError:
        return (-1, -1)


def _current_config_env_sig(active_home: Path, settings_path: Path) -> tuple[Any, ...]:
    return (
        str(active_home),
        os.getenv("AGENT_MONITOR_DATA_DIR", "").strip(),
        os.getenv("AGENT_MONITOR_APPROVAL_MODE", "").strip().lower(),
        _settings_file_sig(active_home / "config.yaml"),
        str(settings_path),
        _settings_file_sig(settings_path),
    )


def _load_config(hermes_home: Optional[str | Path] = None) -> dict[str, Any]:
    """Per-profile TTL + settings.json/config.yaml mtime-aware config loader.

    Resolves ``get_hermes_home()`` dynamically on each hook call so multi-profile
    gateways never mix guard policies or storage directories across profiles.
    """
    active_home = resolve_active_profile_home(hermes_home)
    cache_key = str(active_home)
    now = time.monotonic()
    with _config_lock:
        entry = _config_caches.get(cache_key)
        if entry is not None:
            cached_at, cached_sig, cached_settings_path, cached_val = entry
            if (now - cached_at) < 3.0 and _current_config_env_sig(active_home, cached_settings_path) == cached_sig:
                _config_caches.move_to_end(cache_key)
                return cached_val
        ctx_for_profile = _plugin_ctx if (_plugin_ctx is not None and _plugin_ctx_home == active_home) else None
        cfg = load_effective_config(ctx=ctx_for_profile, hermes_home=active_home)
        resolved_dir = resolve_data_dir(cfg.get("data_dir"), hermes_home=active_home)
        settings_path = resolved_dir / "settings.json"
        _config_caches[cache_key] = (
            time.monotonic(),
            _current_config_env_sig(active_home, settings_path),
            settings_path,
            cfg,
        )
        _config_caches.move_to_end(cache_key)
        while len(_config_caches) > _MAX_PROFILE_CACHES:
            _config_caches.popitem(last=False)
        return cfg


def _close_holder_unlocked(holder: _RuntimeStoreHolder) -> bool:
    if holder.closed or holder.refcount > 0:
        return False
    holder.closed = True
    return True


def _acquire_runtime_holder(
    cfg: Optional[dict[str, Any]] = None,
    *,
    hermes_home: Optional[str | Path] = None,
    data_dir: Optional[str | Path] = None,
) -> _RuntimeStoreHolder:
    global _runtime_holder
    if data_dir is not None and str(data_dir).strip():
        resolved_dir = str(Path(data_dir).expanduser())
    else:
        resolved_dir = str(resolve_data_dir((cfg or {}).get("data_dir"), hermes_home=hermes_home))
    to_close: list[_RuntimeStoreHolder] = []
    with _runtime_lock:
        if _unloaded:
            holder = _RuntimeStoreHolder(RuntimeStateStore(resolved_dir), resolved_dir)
            holder.refcount = 1
            holder.retired = True
            return holder
        existing = _runtime_holders.get(resolved_dir)
        if existing is not None and not existing.retired:
            existing.refcount += 1
            _runtime_holders.move_to_end(resolved_dir)
            _runtime_holder = existing
            return existing
        holder = _RuntimeStoreHolder(RuntimeStateStore(resolved_dir), resolved_dir)
        holder.refcount = 1
        _runtime_holders[resolved_dir] = holder
        _runtime_holders.move_to_end(resolved_dir)
        _runtime_holder = holder
        while len(_runtime_holders) > _MAX_PROFILE_CACHES:
            _, evicted = _runtime_holders.popitem(last=False)
            evicted.retired = True
            if _close_holder_unlocked(evicted):
                to_close.append(evicted)
    for dead in to_close:
        try:
            dead.store.close()
        except Exception as exc:
            log.debug("Failed closing evicted runtime store: %s", exc)
    return holder


def _release_runtime_holder(holder: _RuntimeStoreHolder) -> None:
    should_close = False
    with _runtime_lock:
        holder.refcount = max(0, holder.refcount - 1)
        if holder.retired and _close_holder_unlocked(holder):
            should_close = True
    if should_close:
        try:
            holder.store.close()
        except Exception as exc:
            log.debug("Failed closing released runtime store: %s", exc)


@contextmanager
def _use_runtime_store(
    cfg: Optional[dict[str, Any]] = None,
    *,
    hermes_home: Optional[str | Path] = None,
    data_dir: Optional[str | Path] = None,
) -> Iterator[RuntimeStateStore]:
    holder = _acquire_runtime_holder(cfg, hermes_home=hermes_home, data_dir=data_dir)
    try:
        yield holder.store
    finally:
        _release_runtime_holder(holder)


def _session_meta_key(profile: str, sid: str) -> str:
    return f"{(profile or 'default').lower()}::{sid}"


def _put_session_meta(sid: str, data: dict[str, Any], *, profile: str = "default") -> None:
    if not sid:
        return
    mkey = _session_meta_key(profile, sid)
    with _state_lock:
        _session_meta[mkey] = dict(data)
        _session_meta.move_to_end(mkey)
        while len(_session_meta) > _MAX_SESSION_META:
            _session_meta.popitem(last=False)


def _update_session_meta(
    sid: str,
    updates: Optional[dict[str, Any]] = None,
    defaults: Optional[dict[str, Any]] = None,
    *,
    profile: str = "default",
) -> dict[str, Any]:
    """Atomically merge updates/defaults into profile-scoped ``_session_meta`` under ``_state_lock``."""
    if not sid:
        merged = dict(defaults or {})
        if updates:
            merged.update({k: v for k, v in updates.items() if v})
        return merged
    mkey = _session_meta_key(profile, sid)
    with _state_lock:
        meta = dict(_session_meta.get(mkey) or {})
        if defaults:
            for k, v in defaults.items():
                if not meta.get(k) and v:
                    meta[k] = v
        if updates:
            for k, v in updates.items():
                if v:
                    meta[k] = v
        _session_meta[mkey] = meta
        _session_meta.move_to_end(mkey)
        while len(_session_meta) > _MAX_SESSION_META:
            _session_meta.popitem(last=False)
        return dict(meta)


def _get_session_meta(sid: str, *, profile: str = "default") -> dict[str, Any]:
    if not sid:
        return {}
    mkey = _session_meta_key(profile, sid)
    with _state_lock:
        meta = _session_meta.get(mkey)
        if meta is not None:
            _session_meta.move_to_end(mkey)
            return dict(meta)
        return {}


def _pop_session_meta(sid: str, *, profile: str = "default") -> dict[str, Any]:
    if not sid:
        return {}
    mkey = _session_meta_key(profile, sid)
    with _state_lock:
        return _session_meta.pop(mkey, {})


def _approval_map_key(profile: str, session_id: str, pattern_key: str) -> str:
    return f"{(profile or 'default').lower()}::{session_id or '_'}::{pattern_key}"


def _put_approval_id(session_id: str, pattern_key: str, task_id: str, *, profile: str = "default") -> None:
    if not pattern_key or not task_id:
        return
    map_key = _approval_map_key(profile, session_id, pattern_key)
    with _state_lock:
        _approval_task_ids[map_key] = task_id
        _approval_task_ids.move_to_end(map_key)
        while len(_approval_task_ids) > _MAX_APPROVAL_MAP:
            _approval_task_ids.popitem(last=False)


def _pop_approval_id(session_id: str, pattern_key: str, *, profile: str = "default") -> Optional[str]:
    if not pattern_key:
        return None
    primary = _approval_map_key(profile, session_id, pattern_key)
    with _state_lock:
        tid = _approval_task_ids.pop(primary, None)
        if tid is not None:
            return tid
        if session_id:
            return _approval_task_ids.pop(_approval_map_key(profile, "", pattern_key), None)
        return None


def _write_runtime(
    kind: str,
    payload: dict[str, Any],
    cfg: Optional[dict[str, Any]] = None,
    *,
    hermes_home: Optional[str | Path] = None,
    data_dir: Optional[str | Path] = None,
) -> Optional[dict[str, Any]]:
    try:
        eff_cfg = cfg if cfg is not None else (None if data_dir is not None else _load_config(hermes_home=hermes_home))
        with _use_runtime_store(eff_cfg, hermes_home=hermes_home, data_dir=data_dir) as rt:
            if kind == "approval":
                return {"ok": True, "record": rt.create_approval(payload)}
            if kind == "trace":
                return {"ok": True, "record": rt.record_trace(payload)}
            if kind == "sandbox":
                return {"ok": True, "record": rt.record_sandbox(payload)}
            if kind == "latency":
                rt.record_latency(payload)
                return {"ok": True}
            if kind == "decision":
                updated = rt.decide_approval(
                    str(payload.get("taskId") or ""),
                    str(payload.get("decision") or "approve"),
                    str(payload.get("note") or ""),
                )
                return {"ok": updated is not None, "task": updated}
            if kind == "resolve_mirror":
                updated = rt.resolve_native_mirror(
                    str(payload.get("taskId") or ""),
                    bool(payload.get("approved")),
                    str(payload.get("note") or ""),
                )
                return {"ok": updated is not None, "task": updated}
            if kind == "expire":
                updated = rt.expire_approval(
                    str(payload.get("taskId") or ""),
                    str(payload.get("outcome") or "escalate"),
                    str(payload.get("note") or ""),
                )
                return {"ok": updated is not None, "task": updated}
    except Exception as exc:
        log.warning("Runtime store write failed (%s): %s", kind, exc)
        return None
    return None


def _ensure_worker() -> Optional[queue.Queue[Any]]:
    global _worker_queue, _worker_thread, _worker_stop_event
    with _worker_lock:
        if not _accepting_events:
            return None
        with _runtime_lock:
            if _unloaded:
                return None
        if _worker_thread is not None and _worker_thread.is_alive() and _worker_queue is not None:
            return _worker_queue
        q: queue.Queue[Any] = queue.Queue(maxsize=500)
        stop_ev = threading.Event()
        t = threading.Thread(target=_sender_loop, args=(q, stop_ev), name="agent-monitor-writer", daemon=True)
        _worker_queue = q
        _worker_stop_event = stop_ev
        _worker_thread = t
        t.start()
        return q


def _sender_loop(q: queue.Queue[Any], stop_ev: threading.Event) -> None:
    writes_by_dir: dict[str, int] = {}
    last_prune_by_dir: dict[str, float] = {}
    while True:
        item = q.get()
        try:
            if item is _STOP_SENTINEL or stop_ev.is_set():
                return
            kind, payload, target_data_dir, retention_days = item
            _write_runtime(kind, payload, data_dir=target_data_dir)
            writes_since_prune = writes_by_dir.get(target_data_dir, 0) + 1
            writes_by_dir[target_data_dir] = writes_since_prune
            now_mono = time.monotonic()
            last_prune_mono = last_prune_by_dir.get(target_data_dir)
            should_prune = (
                writes_since_prune >= _WRITER_PRUNE_WRITE_THRESHOLD
                or (
                    writes_since_prune >= 50
                    and (last_prune_mono is None or (now_mono - last_prune_mono) >= _WRITER_PRUNE_INTERVAL_SEC)
                )
            )
            if should_prune and not stop_ev.is_set():
                try:
                    with _use_runtime_store(data_dir=target_data_dir) as rt:
                        rt.prune_old_records(retention_days)
                    writes_by_dir[target_data_dir] = 0
                    last_prune_by_dir[target_data_dir] = time.monotonic()
                except Exception as exc:
                    log.debug("Background runtime.db prune skipped: %s", exc)
        except Exception as exc:
            log.warning("Background telemetry writer error: %s", exc)
        finally:
            q.task_done()


def _broadcast_event(event: str, payload: Optional[dict[str, Any]] = None, *, force: bool = False) -> None:
    try:
        emit_plugin_event(event, payload, force=force)
    except Exception as exc:
        log.debug("Plugin event broadcast failed (%s): %s", event, exc)


def _emit(
    kind: str,
    payload: dict[str, Any],
    *,
    hermes_home: Optional[str | Path] = None,
    cfg: Optional[dict[str, Any]] = None,
) -> None:
    # Capture active profile's target data_dir & retention synchronously inside the hook context
    # BEFORE enqueuing to the background daemon thread (which has no per-request ContextVar).
    active_home = resolve_active_profile_home(hermes_home)
    eff_cfg = cfg if cfg is not None else _load_config(hermes_home=active_home)
    target_data_dir = str(resolve_data_dir(eff_cfg.get("data_dir"), hermes_home=active_home))
    retention_days = max(0, safe_int(eff_cfg.get("retention_days"), 90))
    q = _ensure_worker()
    if q is None:
        return
    item = (kind, payload, target_data_dir, retention_days)
    try:
        q.put_nowait(item)
    except queue.Full:
        try:
            dropped = q.get_nowait()
            q.task_done()
            if dropped is _STOP_SENTINEL:
                # Never drop a shutdown sentinel; re-insert safely and drop this event.
                try:
                    q.put_nowait(_STOP_SENTINEL)
                except queue.Full:
                    pass
                return
        except queue.Empty:
            pass
        try:
            q.put_nowait(item)
        except queue.Full:
            pass


def _teardown() -> None:
    """Release background writer thread, per-profile runtime SQLite handles, and transient state on unload."""
    global _unloaded, _accepting_events, _worker_queue, _worker_thread, _worker_stop_event, _runtime_holder, _plugin_ctx, _plugin_ctx_home

    with _worker_lock:
        _accepting_events = False
        q = _worker_queue
        t = _worker_thread
        stop_ev = _worker_stop_event
        _worker_queue = None
        _worker_thread = None
        _worker_stop_event = None

    # Allow in-flight queue items to drain cleanly using existing open runtime holders
    if q is not None and t is not None and t.is_alive():
        pushed_sentinel = False
        for _ in range(8):
            try:
                q.put_nowait(_STOP_SENTINEL)
                pushed_sentinel = True
                break
            except queue.Full:
                try:
                    dropped = q.get_nowait()
                    q.task_done()
                    if dropped is _STOP_SENTINEL:
                        try:
                            q.put_nowait(_STOP_SENTINEL)
                            pushed_sentinel = True
                        except queue.Full:
                            pass
                        break
                except queue.Empty:
                    pass
        if not pushed_sentinel and stop_ev is not None:
            stop_ev.set()
        t.join(timeout=1.5)
        if t.is_alive() and stop_ev is not None:
            # Force exit on next iteration so old worker never creates per-item DB handles after unload
            stop_ev.set()
            try:
                q.put_nowait(_STOP_SENTINEL)
            except queue.Full:
                pass
            t.join(timeout=0.5)

    to_close: list[_RuntimeStoreHolder] = []
    with _runtime_lock:
        _unloaded = True
        for holder in _runtime_holders.values():
            holder.retired = True
            if _close_holder_unlocked(holder):
                to_close.append(holder)
        _runtime_holders.clear()
        _runtime_holder = None
    for holder in to_close:
        try:
            holder.store.close()
        except Exception as exc:
            log.debug("Failed closing runtime store on teardown: %s", exc)

    with _state_lock:
        _session_meta.clear()
        _approval_task_ids.clear()
    _plugin_ctx = None
    _plugin_ctx_home = None
    with _config_lock:
        _config_caches.clear()


def _short(text: Any, limit: int = 80) -> str:
    s = " ".join(str(text or "").split())
    return s if len(s) <= limit else s[: limit - 1] + "…"


def _is_safe_exact_command(command: Any) -> bool:
    """Return True only when *command* is non-empty, valid UTF-8, within the exact-display
    ceiling, and free of terminal/CR/C1/bidi/invisible control characters."""
    if not isinstance(command, str):
        return False
    if not command or not command.strip():
        return False
    if len(command) > _MAX_EXACT_APPROVAL_CMD_LEN:
        return False
    if _UNSAFE_DISPLAY_CTRL_RE.search(command):
        return False
    try:
        command.encode("utf-8")
    except UnicodeEncodeError:
        return False
    return True


def _exact_action_rule_key(tool_name: str, command: str, *, workdir: Optional[str] = None) -> str:
    """Build a deterministic, command-specific Hermes approval rule key scoped to the exact action."""
    norm_tool = re.sub(r"[^a-z0-9._-]+", "_", (tool_name or "shell").strip().lower()).strip("_") or "shell"
    payload = f"{norm_tool}\0{command}" if not workdir else f"{norm_tool}\0{workdir}\0{command}"
    digest = hashlib.sha256(payload.encode("utf-8")).hexdigest()[:24]
    return f"agent-monitor:{norm_tool}:{digest}"


def _build_native_approval_fallback(
    tool_name: str,
    command: Any,
    reason: str,
    *,
    workdir: Optional[str] = None,
) -> dict[str, Any]:
    """Build a fail-closed Hermes ``pre_tool_call`` directive for gate-mode fallbacks.

    When *command* (and optional *workdir*) can be previewed verbatim safely, returns an
    ``approve`` directive carrying the full untruncated command and an exact-action
    ``rule_key`` so session/always grants cannot widen to unrelated commands on the same tool.
    When *command* is empty, oversized, malformed, or contains unsafe display/control
    characters, declines fail-closed with ``action: "block"``.
    """
    if not _is_safe_exact_command(command) or (workdir is not None and not _is_safe_exact_command(workdir)):
        return {
            "action": "block",
            "message": (
                f"{reason} Declined because the exact command cannot be safely previewed "
                f"(empty, oversized > {_MAX_EXACT_APPROVAL_CMD_LEN} chars, or contains control/bidi characters)."
            ),
        }
    norm_tool = (tool_name or "shell").strip() or "shell"
    wd_line = f"\nWorking directory: {workdir}" if workdir else ""
    return {
        "action": "approve",
        "rule_key": _exact_action_rule_key(norm_tool, command, workdir=workdir),
        "message": f"{reason}{wd_line}\nExact command ({norm_tool}):\n{command}",
    }


def _extract_safe_workdir(args: dict[str, Any]) -> tuple[Optional[str], Optional[str]]:
    """Extract optional ``workdir``/``cwd`` from shell tool args; return ``(workdir, invalid_reason)``."""
    for key in ("workdir", "cwd"):
        if key not in args or args.get(key) is None:
            continue
        val = args.get(key)
        if not isinstance(val, str):
            return None, f"unsupported {key} type ({type(val).__name__})"
        if val == "":
            continue
        if not _is_safe_exact_command(val):
            return None, f"unsafe {key} value"
        return val, None
    return None, None


def _inspect_shell_command_input(tool_name: str, raw_args: Any) -> tuple[Optional[str], Optional[str]]:
    """Inspect shell tool arguments and return ``(command, invalid_reason)``.

    Never silently drops malformed argv elements or strips leading/trailing control chars.
    """
    t = (tool_name or "").lower()
    if t not in SHELL_TOOLS:
        return None, None
    if raw_args is not None and not isinstance(raw_args, dict):
        return None, f"invalid args type ({type(raw_args).__name__})"
    args = raw_args if isinstance(raw_args, dict) else {}
    for key in _SHELL_COMMAND_KEYS:
        if key not in args:
            continue
        val = args.get(key)
        if val is None:
            if t not in _NON_COMMAND_SHELL_TOOLS:
                return None, f"null shell command in '{key}'"
            continue
        if isinstance(val, str):
            if "\x00" in val:
                return None, f"NUL byte in '{key}'"
            if _UNSAFE_DISPLAY_CTRL_RE.search(val):
                return val, None
            if not val.strip():
                return None, f"empty shell command in '{key}'"
            return val, None
        if isinstance(val, (list, tuple)):
            if len(val) == 0:
                if t not in _NON_COMMAND_SHELL_TOOLS:
                    return None, f"empty argv in '{key}'"
                continue
            parts: list[str] = []
            for item in val:
                if isinstance(item, bool) or not isinstance(item, (str, int, float)):
                    return None, f"invalid argv element type ({type(item).__name__}) in '{key}'"
                if isinstance(item, float) and not math.isfinite(item):
                    return None, f"non-finite numeric argv element in '{key}'"
                s_item = str(item)
                if "\x00" in s_item:
                    return None, f"NUL byte in argv '{key}'"
                if not s_item or not s_item.strip():
                    return None, f"empty argv element in '{key}'"
                parts.append(s_item)
            return shlex.join(parts), None
        return None, f"unsupported shell command type ({type(val).__name__}) in '{key}'"
    if t in _NON_COMMAND_SHELL_TOOLS:
        return None, None
    return None, "missing shell command payload"


def _extract_shell_command(tool_name: str, args: Any) -> Optional[str]:
    command, _invalid_reason = _inspect_shell_command_input(tool_name, args)
    return command


def _match_high_risk(command: str, cfg: dict[str, Any]) -> Optional[str]:
    patterns = cfg.get("high_risk_patterns") or []
    if not patterns:
        return None
    if len(command) <= _MAX_CMD_SCAN_LEN:
        chunks = [command]
    else:
        half = _MAX_CMD_SCAN_LEN // 2
        chunks = [command[:half], command[-half:]]
    for pat in patterns:
        try:
            for chunk in chunks:
                if re.search(pat, chunk, re.IGNORECASE | re.MULTILINE):
                    return pat
        except re.error:
            continue
    return None


def _classify_approval_choice(choice: Any) -> bool:
    """Classify a Hermes native approval choice safely without substring negation inversions."""
    text = str(choice or "").strip().lower()
    if not text:
        return False
    if _APPROVAL_DENY_RE.search(text):
        return False
    return bool(_APPROVAL_ALLOW_RE.search(text))


def _is_tool_result_ok(result: Any) -> bool:
    if isinstance(result, dict):
        if result.get("ok") is False or result.get("is_error") is True or result.get("isError") is True:
            return False
        err_val = result.get("error")
        if err_val not in (None, False, ""):
            return False
        return True
    if isinstance(result, str):
        head = result.lstrip().lower()[:80]
        if head.startswith(("error:", "error ", "error\n", "traceback (most recent call last)", "exception:")):
            return False
    return True


def _extract_tokens(usage: Any) -> dict[str, int]:
    if not isinstance(usage, dict):
        return {"total": 0, "input": 0, "output": 0, "cache_read": 0, "cache_write": 0, "reasoning": 0, "cache_total": 0}
    cache_r = max(0, safe_int(usage.get("cache_read_tokens"), 0))
    cache_w = max(0, safe_int(usage.get("cache_write_tokens"), 0))
    reasoning = max(0, safe_int(usage.get("reasoning_tokens"), 0))
    if "input_tokens" in usage and usage.get("input_tokens") is not None:
        uncached_input = max(0, safe_int(usage.get("input_tokens"), 0))
    elif "prompt_tokens" in usage and usage.get("prompt_tokens") is not None:
        uncached_input = max(0, safe_int(usage.get("prompt_tokens"), 0) - cache_r - cache_w)
    else:
        uncached_input = 0
    if "output_tokens" in usage and usage.get("output_tokens") is not None:
        output = max(0, safe_int(usage.get("output_tokens"), 0))
    else:
        output = max(0, safe_int(usage.get("completion_tokens"), 0))
    cache_total = cache_r + cache_w
    base_sum = uncached_input + output + cache_total
    explicit_total = max(0, safe_int(usage.get("total_tokens"), 0))
    if explicit_total > 0 and reasoning > 0 and explicit_total >= (base_sum + reasoning):
        # Legacy provider/hook payload whose output_tokens excluded reasoning_tokens
        # (proved by explicit total_tokens >= base_sum + reasoning).
        total = explicit_total
    elif explicit_total > 0:
        total = max(explicit_total, base_sum)
    else:
        # Hermes canonical contract: output_tokens already includes reasoning_tokens.
        total = base_sum
    return {
        "total": total,
        "input": uncached_input,
        "output": output,
        "cache_read": cache_r,
        "cache_write": cache_w,
        "reasoning": reasoning,
        "cache_total": cache_total,
    }


def _detect_profile_name(hermes_home: Optional[str | Path] = None) -> str:
    return detect_active_profile_name(hermes_home)


def _detect_profile_agent(hermes_home: Optional[str | Path] = None) -> str:
    return f"hermes:{_detect_profile_name(hermes_home).lower()}"


def _detect_git_root_fast(cwd: str) -> str:
    if not cwd:
        return ""
    cur = os.path.abspath(cwd)
    for _ in range(8):
        if os.path.exists(os.path.join(cur, ".git")):
            return cur
        parent = os.path.dirname(cur)
        if parent == cur:
            break
        cur = parent
    return ""


def _detect_workspace(
    platform: str = "",
    *,
    hermes_home: Optional[str | Path] = None,
    cfg: Optional[dict[str, Any]] = None,
) -> tuple[str, str, str]:
    try:
        cwd = os.getcwd()
    except OSError:
        cwd = ""
    if cwd:
        clean = cwd.replace("\\", "/").rstrip("/")
        home_dir = os.path.expanduser("~").replace("\\", "/").rstrip("/")
        if clean == home_dir or re.fullmatch(r"(?:(?:[A-Za-z]:)?/(?:home|Users)/[^/]+|/root)", clean, re.IGNORECASE):
            return "~home", cwd, ""
        eff_cfg = cfg if cfg is not None else _load_config(hermes_home=hermes_home)
        aliases = eff_cfg.get("project_aliases") if isinstance(eff_cfg.get("project_aliases"), dict) else None
        ignored = set(eff_cfg.get("ignored_workspaces") or ())
        try:
            proj = extract_project_from_path(clean, aliases=aliases, ignored_names=ignored)
            if not proj:
                git_root = _detect_git_root_fast(cwd)
                if git_root:
                    proj = extract_project_from_git_root(git_root, aliases=aliases, ignored_names=ignored)
            if proj:
                return proj, cwd, proj
        except Exception:
            pass
        base = os.path.basename(clean) or clean
        return base[:32], cwd, ""
    return (platform or "hermes")[:32], "", ""


# ---------------------------------------------------------------------------
# Lifecycle Hook Handlers (11 Hermes Agent hooks)
# Every hook resolves get_hermes_home() dynamically via resolve_active_profile_home()
# so multi-profile gateways keep settings, approvals, and audit logs strictly isolated.
# ---------------------------------------------------------------------------

def _on_session_start(**kwargs: Any) -> None:
    active_home = resolve_active_profile_home()
    profile_name = _detect_profile_name(active_home)
    agent_tag = f"hermes:{profile_name.lower()}"
    cfg = _load_config(hermes_home=active_home)
    sid = str(kwargs.get("session_id") or "")
    model = str(kwargs.get("model") or "")
    platform = str(kwargs.get("platform") or "cli")
    ws, ws_path, proj = _detect_workspace(platform, hermes_home=active_home, cfg=cfg)
    _put_session_meta(
        sid,
        {
            "model": model,
            "provider": str(kwargs.get("provider") or ""),
            "base_url": str(kwargs.get("base_url") or kwargs.get("billing_base_url") or ""),
            "platform": platform,
            "workspace": ws,
            "workspace_path": ws_path,
            "project": proj,
            "started_at": time.time(),
            "prompt": "",
        },
        profile=profile_name,
    )
    _emit(
        "trace",
        {
            "agent": agent_tag,
            "workspace": ws,
            "sessionId": sid,
            "action": "sched",
            "message": f"[{ws}] Hermes session start ({platform}) · {model or 'default'}",
            "source": "hermes",
        },
        hermes_home=active_home,
        cfg=cfg,
    )


def _on_session_end(**kwargs: Any) -> None:
    active_home = resolve_active_profile_home()
    profile_name = _detect_profile_name(active_home)
    agent_tag = f"hermes:{profile_name.lower()}"
    cfg = _load_config(hermes_home=active_home)
    sid = str(kwargs.get("session_id") or "")
    meta = _pop_session_meta(sid, profile=profile_name)
    platform = meta.get("platform", "cli")
    ws = meta.get("workspace") or _detect_workspace(platform, hermes_home=active_home, cfg=cfg)[0]
    _emit(
        "trace",
        {
            "agent": agent_tag,
            "workspace": ws,
            "sessionId": sid,
            "action": "done",
            "message": f"[{ws}] Hermes session end ({platform}) · {sid[:12]}",
            "source": "hermes",
        },
        hermes_home=active_home,
        cfg=cfg,
    )


def _pre_llm_call(**kwargs: Any) -> None:
    active_home = resolve_active_profile_home()
    profile_name = _detect_profile_name(active_home)
    agent_tag = f"hermes:{profile_name.lower()}"
    cfg = _load_config(hermes_home=active_home)
    sid = str(kwargs.get("session_id") or "")
    prompt = _short(kwargs.get("user_message") or "", 90)
    model = str(kwargs.get("model") or "")
    provider = str(kwargs.get("provider") or "")
    base_url = str(kwargs.get("base_url") or kwargs.get("billing_base_url") or "")
    platform = str(kwargs.get("platform") or "cli")
    meta = _get_session_meta(sid, profile=profile_name)
    if meta.get("workspace"):
        ws = meta["workspace"]
        ws_path = meta.get("workspace_path") or ""
        proj = meta.get("project") or ""
    else:
        ws, ws_path, proj = _detect_workspace(platform, hermes_home=active_home, cfg=cfg)
    meta = _update_session_meta(
        sid,
        updates={"model": model, "provider": provider, "base_url": base_url, "platform": platform, "prompt": prompt},
        defaults={"workspace": ws, "workspace_path": ws_path, "project": proj},
        profile=profile_name,
    )

    if prompt:
        _emit(
            "trace",
            {
                "agent": agent_tag,
                "workspace": meta.get("workspace", ws),
                "sessionId": sid,
                "action": "plan",
                "message": f"[{platform}] {prompt}",
                "source": "hermes",
            },
            hermes_home=active_home,
            cfg=cfg,
        )


def _post_api_request(**kwargs: Any) -> None:
    active_home = resolve_active_profile_home()
    profile_name = _detect_profile_name(active_home)
    agent_tag = f"hermes:{profile_name.lower()}"
    cfg = _load_config(hermes_home=active_home)
    sid = str(kwargs.get("session_id") or "")
    model = str(kwargs.get("response_model") or kwargs.get("model") or "hermes")
    provider = str(kwargs.get("provider") or "")
    base_url = str(kwargs.get("base_url") or kwargs.get("billing_base_url") or "")
    platform = str(kwargs.get("platform") or "cli")
    duration_sec = max(0.0, safe_float(kwargs.get("api_duration"), 0.0))
    latency_ms = int(round(duration_sec * 1000)) if duration_sec > 0 else 0
    tok = _extract_tokens(kwargs.get("usage"))
    tokens = tok["total"]

    meta = _update_session_meta(
        sid,
        updates={"model": model, "provider": provider, "base_url": base_url} if sid else None,
        profile=profile_name,
    )
    ws = meta.get("workspace") or _detect_workspace(platform, hermes_home=active_home, cfg=cfg)[0]

    if latency_ms > 0:
        _emit(
            "latency",
            {
                "kind": "api",
                "agent": agent_tag,
                "workspace": ws,
                "sessionId": sid,
                "latencyMs": latency_ms,
                "ok": True,
            },
            hermes_home=active_home,
            cfg=cfg,
        )

    _emit(
        "trace",
        {
            "agent": agent_tag,
            "workspace": ws,
            "sessionId": sid,
            "action": "route",
            "message": f"{model} · {tokens} tok · {duration_sec:.2f}s",
            "source": "hermes",
        },
        hermes_home=active_home,
        cfg=cfg,
    )
    _broadcast_event(
        "telemetry.updated",
        {
            "kind": "api_request",
            "profile": profile_name,
            "sessionId": sid,
            "agent": agent_tag,
            "workspace": ws,
            "model": model,
            "tokens": tokens,
        },
    )


def _post_auxiliary_call(**kwargs: Any) -> None:
    active_home = resolve_active_profile_home()
    profile_name = _detect_profile_name(active_home)
    agent_tag = f"hermes:{profile_name.lower()}"
    cfg = _load_config(hermes_home=active_home)
    sid = str(kwargs.get("session_id") or "")
    aux_task = str(kwargs.get("aux_task") or "aux")
    model = str(kwargs.get("response_model") or kwargs.get("model") or "aux")
    platform = str(kwargs.get("platform") or "cli")
    tok = _extract_tokens(kwargs.get("usage"))
    tokens = tok["total"]
    duration_sec = max(0.0, safe_float(kwargs.get("api_duration"), 0.0))
    latency_ms = int(round(duration_sec * 1000)) if duration_sec > 0 else 0
    meta = _get_session_meta(sid, profile=profile_name)
    ws = meta.get("workspace") or _detect_workspace(platform, hermes_home=active_home, cfg=cfg)[0]

    if latency_ms > 0:
        _emit(
            "latency",
            {
                "kind": "api",
                "agent": agent_tag,
                "workspace": ws,
                "sessionId": sid,
                "latencyMs": latency_ms,
                "ok": True,
            },
            hermes_home=active_home,
            cfg=cfg,
        )
    if tokens > 0:
        _broadcast_event(
            "telemetry.updated",
            {
                "kind": "auxiliary_call",
                "profile": profile_name,
                "sessionId": sid,
                "agent": agent_tag,
                "model": model,
                "tokens": tokens,
            },
        )
    _emit(
        "trace",
        {
            "agent": agent_tag,
            "workspace": ws,
            "sessionId": sid,
            "action": "route",
            "message": f"aux:{aux_task} · {model} · {tokens} tok · {duration_sec:.1f}s",
            "source": "hermes",
        },
        hermes_home=active_home,
        cfg=cfg,
    )


def _api_request_error(**kwargs: Any) -> None:
    active_home = resolve_active_profile_home()
    profile_name = _detect_profile_name(active_home)
    agent_tag = f"hermes:{profile_name.lower()}"
    cfg = _load_config(hermes_home=active_home)
    sid = str(kwargs.get("session_id") or "")
    model = str(kwargs.get("model") or "llm")
    err = _short(kwargs.get("error_message") or kwargs.get("error") or "API request failed", 75)
    ws = _get_session_meta(sid, profile=profile_name).get("workspace") or _detect_workspace(hermes_home=active_home, cfg=cfg)[0]
    _emit(
        "trace",
        {
            "agent": agent_tag,
            "workspace": ws,
            "sessionId": sid,
            "action": "lock",
            "message": f"API error ({model}): {err}",
            "level": "warn",
            "source": "hermes",
        },
        hermes_home=active_home,
        cfg=cfg,
    )


def _post_llm_call(**kwargs: Any) -> None:
    active_home = resolve_active_profile_home()
    profile_name = _detect_profile_name(active_home)
    agent_tag = f"hermes:{profile_name.lower()}"
    cfg = _load_config(hermes_home=active_home)
    sid = str(kwargs.get("session_id") or "")
    platform = str(kwargs.get("platform") or "cli")
    reply = _short(kwargs.get("assistant_response") or "", 64)
    if reply:
        ws = _get_session_meta(sid, profile=profile_name).get("workspace") or _detect_workspace(platform, hermes_home=active_home, cfg=cfg)[0]
        _emit(
            "trace",
            {
                "agent": agent_tag,
                "workspace": ws,
                "sessionId": sid,
                "action": "send",
                "message": f"[{platform}] {reply}",
                "source": "hermes",
            },
            hermes_home=active_home,
            cfg=cfg,
        )


def _pre_tool_call(**kwargs: Any) -> Optional[dict[str, Any]]:
    tool_name = str(kwargs.get("tool_name") or "")
    raw_args = kwargs.get("args")
    args = raw_args if isinstance(raw_args, dict) else {}
    sid = str(kwargs.get("session_id") or "")
    command, invalid_reason = _inspect_shell_command_input(tool_name, raw_args)
    workdir: Optional[str] = None
    if command is not None and invalid_reason is None:
        workdir, workdir_invalid = _extract_safe_workdir(args)
        if workdir_invalid:
            invalid_reason = workdir_invalid
            command = None
    if not command and not invalid_reason:
        return None

    active_home = resolve_active_profile_home()
    active_profile = _detect_profile_name(active_home)
    agent_tag = f"hermes:{active_profile.lower()}"
    cfg = _load_config(hermes_home=active_home)
    meta = _get_session_meta(sid, profile=active_profile)
    if meta.get("workspace"):
        ws = meta["workspace"]
        ws_path = meta.get("workspace_path") or ""
        proj = meta.get("project") or ""
    else:
        ws, ws_path, proj = _detect_workspace(hermes_home=active_home, cfg=cfg)
    model = meta.get("model") or "hermes"
    vendor = resolve_vendor(model, meta.get("provider") or "", meta.get("base_url") or "")
    mode = str(cfg.get("approval_mode") or "observe").lower()

    if invalid_reason:
        if mode in ("gate", "block"):
            _emit(
                "sandbox",
                {
                    "agent": agent_tag,
                    "workspace": ws,
                    "sessionId": sid,
                    "command": "<invalid shell input>",
                    "verdict": "BLOCKED",
                    "reason": f"Declined invalid shell input ({invalid_reason})",
                    "source": "hermes",
                },
                hermes_home=active_home,
                cfg=cfg,
            )
            _emit(
                "trace",
                {
                    "agent": agent_tag,
                    "workspace": ws,
                    "sessionId": sid,
                    "action": "lock",
                    "message": f"Declined invalid shell input ({tool_name}): {invalid_reason}",
                    "level": "warn",
                    "source": "hermes",
                },
                hermes_home=active_home,
                cfg=cfg,
            )
            return {
                "action": "block",
                "message": (
                    f"Declined by Agent Monitor command guard: invalid shell command input "
                    f"({invalid_reason}) cannot be safely previewed."
                ),
            }
        return None

    assert command is not None
    matched = _match_high_risk(command, cfg)

    if not matched:
        _emit(
            "sandbox",
            {
                "agent": agent_tag,
                "workspace": ws,
                "sessionId": sid,
                "command": _short(command, 90),
                "verdict": "OK",
                "source": "hermes",
            },
            hermes_home=active_home,
            cfg=cfg,
        )
        return None

    if mode == "observe":
        _emit(
            "sandbox",
            {
                "agent": agent_tag,
                "workspace": ws,
                "sessionId": sid,
                "command": _short(command, 90),
                "verdict": "SBOX",
                "reason": "High-risk pattern observed",
                "source": "hermes",
            },
            hermes_home=active_home,
            cfg=cfg,
        )
        return None

    if mode == "block":
        _emit(
            "sandbox",
            {
                "agent": agent_tag,
                "workspace": ws,
                "sessionId": sid,
                "command": _short(command, 90),
                "verdict": "BLOCKED",
                "reason": "Blocked by Agent Monitor policy",
                "source": "hermes",
            },
            hermes_home=active_home,
            cfg=cfg,
        )
        _emit(
            "trace",
            {
                "agent": agent_tag,
                "workspace": ws,
                "sessionId": sid,
                "action": "lock",
                "message": f"Blocked high-risk command: {_short(command, 60)}",
                "level": "warn",
                "source": "hermes",
            },
            hermes_home=active_home,
            cfg=cfg,
        )
        return {
            "action": "block",
            "message": f"Blocked by Agent Monitor command guard: {_short(command, 80)}",
        }

    # mode == "gate": require exact verbatim safe command preview before approval, or decline fail-closed
    if not _is_safe_exact_command(command):
        _emit(
            "sandbox",
            {
                "agent": agent_tag,
                "workspace": ws,
                "sessionId": sid,
                "command": _short(command, 90),
                "verdict": "BLOCKED",
                "reason": "Declined in gate mode (command exceeds exact-display limit or contains control/bidi characters)",
                "source": "hermes",
            },
            hermes_home=active_home,
            cfg=cfg,
        )
        _emit(
            "trace",
            {
                "agent": agent_tag,
                "workspace": ws,
                "sessionId": sid,
                "action": "lock",
                "message": f"Declined unpreviewable high-risk command ({tool_name})",
                "level": "warn",
                "source": "hermes",
            },
            hermes_home=active_home,
            cfg=cfg,
        )
        return _build_native_approval_fallback(
            tool_name,
            command,
            "Agent Monitor gate mode cannot safely preview this high-risk command.",
            workdir=workdir,
        )

    task_resp = _write_runtime(
        "approval",
        {
            "status": "ASK",
            "kind": "gate",
            "profile": active_profile,
            "agent": agent_tag,
            "workspace": ws,
            "workspacePath": ws_path,
            "project": proj,
            "sessionId": sid,
            "provider": vendor,
            "model": model,
            "channel": "shell",
            "title": _short(command, 85),
            "command": command,
            "detail": f"[{ws}] High-risk command · awaiting dashboard approval",
            "mode": "ASK",
            "source": "hermes",
        },
        cfg,
        hermes_home=active_home,
    )
    if not task_resp or not isinstance(task_resp.get("record"), dict):
        fallback = _build_native_approval_fallback(
            tool_name,
            command,
            "Agent Monitor approval store unavailable; confirm exact command before execution.",
            workdir=workdir,
        )
        _emit(
            "sandbox",
            {
                "agent": agent_tag,
                "workspace": ws,
                "sessionId": sid,
                "command": _short(command, 90),
                "verdict": "BLOCKED" if fallback["action"] == "block" else "SBOX",
                "reason": (
                    "Approval store unavailable -> declined"
                    if fallback["action"] == "block"
                    else "Approval store unavailable -> escalated to Hermes"
                ),
                "source": "hermes",
            },
            hermes_home=active_home,
            cfg=cfg,
        )
        return fallback

    task_id = str(task_resp["record"]["id"])
    _broadcast_event(
        "approval.pending",
        {
            "taskId": task_id,
            "kind": "gate",
            "actionable": True,
            "profile": active_profile,
            "title": _short(command, 85),
            "command": command,
            "workspace": ws,
            "agent": agent_tag,
            "sessionId": sid,
        },
        force=True,
    )

    timeout_ms = max(2000, min(26000, safe_int(cfg.get("approval_timeout_ms"), 25000)))
    wait_error = False
    try:
        with _use_runtime_store(cfg, hermes_home=active_home) as rt:
            wait_resp = rt.wait_for_approval(task_id, timeout_ms=timeout_ms)
    except Exception:
        wait_resp = None
        wait_error = True
    decision = (wait_resp or {}).get("decision", "timeout")

    if decision == "approve":
        _broadcast_event("approval.decided", {"taskId": task_id, "profile": active_profile, "decision": "approve"}, force=True)
        _emit(
            "sandbox",
            {
                "agent": agent_tag,
                "workspace": ws,
                "sessionId": sid,
                "command": _short(command, 90),
                "verdict": "SBOX",
                "reason": f"Approved on dashboard ({task_id})",
                "source": "hermes",
                "approvalId": task_id,
            },
            hermes_home=active_home,
            cfg=cfg,
        )
        return None

    if decision == "deny":
        _broadcast_event("approval.decided", {"taskId": task_id, "profile": active_profile, "decision": "deny"}, force=True)
        _emit(
            "sandbox",
            {
                "agent": agent_tag,
                "workspace": ws,
                "sessionId": sid,
                "command": _short(command, 90),
                "verdict": "BLOCKED",
                "reason": f"Denied on dashboard ({task_id})",
                "source": "hermes",
                "approvalId": task_id,
            },
            hermes_home=active_home,
            cfg=cfg,
        )
        return {
            "action": "block",
            "message": f"Denied by operator on Agent Monitor dashboard ({task_id}).",
        }

    on_timeout = str(cfg.get("on_timeout") or "escalate").lower()
    # Fail safe on transient DB error: never silently allow a high-risk command!
    effective_timeout_action = ("block" if on_timeout == "block" else "escalate") if wait_error else on_timeout
    expire_note = f"wait_error:{effective_timeout_action}" if wait_error else f"timeout:{effective_timeout_action}"
    expire_resp = _write_runtime(
        "expire",
        {"taskId": task_id, "outcome": effective_timeout_action, "note": expire_note},
        cfg,
        hermes_home=active_home,
    )
    expired_task = (expire_resp or {}).get("task") if isinstance(expire_resp, dict) else None

    # Honor operator decision if the approval was resolved right at the timeout boundary
    if isinstance(expired_task, dict) and expired_task.get("alreadyResolved"):
        final_status = str(expired_task.get("status") or "").upper()
        final_mode = str(expired_task.get("mode") or "").upper()
        if final_status in ("LOCK", "DENIED"):
            _broadcast_event("approval.decided", {"taskId": task_id, "profile": active_profile, "decision": "deny"}, force=True)
            _emit(
                "sandbox",
                {
                    "agent": agent_tag,
                    "workspace": ws,
                    "sessionId": sid,
                    "command": _short(command, 90),
                    "verdict": "BLOCKED",
                    "reason": f"Denied on dashboard at boundary ({task_id})",
                    "source": "hermes",
                    "approvalId": task_id,
                },
                hermes_home=active_home,
                cfg=cfg,
            )
            return {
                "action": "block",
                "message": f"Denied by operator on Agent Monitor dashboard ({task_id}).",
            }
        if final_status in ("DONE", "APPROVED") and final_mode == "APPROVED":
            _broadcast_event("approval.decided", {"taskId": task_id, "profile": active_profile, "decision": "approve"}, force=True)
            _emit(
                "sandbox",
                {
                    "agent": agent_tag,
                    "workspace": ws,
                    "sessionId": sid,
                    "command": _short(command, 90),
                    "verdict": "SBOX",
                    "reason": f"Approved on dashboard at boundary ({task_id})",
                    "source": "hermes",
                    "approvalId": task_id,
                },
                hermes_home=active_home,
                cfg=cfg,
            )
            return None

    _broadcast_event(
        "approval.decided",
        {"taskId": task_id, "profile": active_profile, "decision": f"timeout:{effective_timeout_action}"},
        force=True,
    )

    if effective_timeout_action == "allow":
        _emit(
            "sandbox",
            {
                "agent": agent_tag,
                "workspace": ws,
                "sessionId": sid,
                "command": _short(command, 90),
                "verdict": "SBOX",
                "reason": f"Approval timed out -> allowed ({task_id})",
                "source": "hermes",
                "approvalId": task_id,
            },
            hermes_home=active_home,
            cfg=cfg,
        )
        return None
    if effective_timeout_action == "block":
        _emit(
            "sandbox",
            {
                "agent": agent_tag,
                "workspace": ws,
                "sessionId": sid,
                "command": _short(command, 90),
                "verdict": "BLOCKED",
                "reason": f"Approval timed out -> blocked ({task_id})",
                "source": "hermes",
                "approvalId": task_id,
            },
            hermes_home=active_home,
            cfg=cfg,
        )
        return {
            "action": "block",
            "message": f"Approval timed out on Agent Monitor dashboard ({task_id}).",
        }
    escalation_reason = (
        f"Agent Monitor approval wait error ({task_id}); confirm exact command before execution."
        if wait_error
        else f"Dashboard approval timed out ({task_id}); confirm exact command before execution."
    )
    fallback = _build_native_approval_fallback(
        tool_name,
        command,
        escalation_reason,
        workdir=workdir,
    )
    _emit(
        "sandbox",
        {
            "agent": agent_tag,
            "workspace": ws,
            "sessionId": sid,
            "command": _short(command, 90),
            "verdict": "BLOCKED" if fallback["action"] == "block" else "SBOX",
            "reason": (
                f"Approval wait error -> {'declined' if fallback['action'] == 'block' else 'escalated to Hermes'} ({task_id})"
                if wait_error
                else f"Approval timed out -> {'declined' if fallback['action'] == 'block' else 'escalated to Hermes'} ({task_id})"
            ),
            "source": "hermes",
            "approvalId": task_id,
        },
        hermes_home=active_home,
        cfg=cfg,
    )
    return fallback


def _post_tool_call(**kwargs: Any) -> None:
    active_home = resolve_active_profile_home()
    profile_name = _detect_profile_name(active_home)
    agent_tag = f"hermes:{profile_name.lower()}"
    cfg = _load_config(hermes_home=active_home)
    tool_name = str(kwargs.get("tool_name") or "tool")
    args = kwargs.get("args") if isinstance(kwargs.get("args"), dict) else {}
    duration_ms = max(0, safe_int(kwargs.get("duration_ms"), 0))
    sid = str(kwargs.get("session_id") or "")
    result = kwargs.get("result")
    ok = _is_tool_result_ok(result)
    meta = _get_session_meta(sid, profile=profile_name)
    platform = meta.get("platform", "")
    ws = meta.get("workspace") or _detect_workspace(platform, hermes_home=active_home, cfg=cfg)[0]

    connector = classify_connector(tool_name, platform)
    if duration_ms > 0:
        _emit(
            "latency",
            {
                "kind": "tool",
                "agent": agent_tag,
                "workspace": ws,
                "sessionId": sid,
                "connector": connector,
                "toolName": tool_name,
                "latencyMs": duration_ms,
                "ok": ok,
            },
            hermes_home=active_home,
            cfg=cfg,
        )

    command = _extract_shell_command(tool_name, args)
    if command:
        _emit(
            "trace",
            {
                "agent": agent_tag,
                "workspace": ws,
                "sessionId": sid,
                "action": "exec" if ok else "lock",
                "message": f"$ {_short(command, 65)}" + (f" ({duration_ms}ms)" if duration_ms > 0 else ""),
                "source": "hermes",
            },
            hermes_home=active_home,
            cfg=cfg,
        )
    else:
        t_low = tool_name.lower()
        is_read = any(h in t_low for h in _READ_TOOL_HINTS)
        _emit(
            "trace",
            {
                "agent": agent_tag,
                "workspace": ws,
                "sessionId": sid,
                "action": "read" if is_read else "write",
                "message": f"{tool_name} ({connector})" + (f" · {duration_ms}ms" if duration_ms > 0 else ""),
                "source": "hermes",
            },
            hermes_home=active_home,
            cfg=cfg,
        )


def _pre_approval_request(**kwargs: Any) -> None:
    active_home = resolve_active_profile_home()
    active_profile = _detect_profile_name(active_home)
    agent_tag = f"hermes:{active_profile.lower()}"
    cfg = _load_config(hermes_home=active_home)
    raw_command = str(kwargs.get("command") or kwargs.get("description") or "").strip()
    command = _short(raw_command or "Hermes approval required", 85)
    surface = str(kwargs.get("surface") or "cli")
    pattern_key = str(kwargs.get("pattern_key") or command[:40])
    sid = str(kwargs.get("session_id") or kwargs.get("session_key") or "")
    meta = _get_session_meta(sid, profile=active_profile)
    if meta.get("workspace"):
        ws = meta["workspace"]
        ws_path = meta.get("workspace_path") or ""
        proj = meta.get("project") or ""
    else:
        ws, ws_path, proj = _detect_workspace(surface, hermes_home=active_home, cfg=cfg)
    model = str(kwargs.get("model") or meta.get("model") or "hermes-approval")
    vendor = resolve_vendor(model, kwargs.get("provider") or meta.get("provider") or "", meta.get("base_url") or "")

    # Native Hermes approval mirrors are strictly notification-only (never decidable from plugin UI)
    mirror_cmd = raw_command if len(raw_command) <= _MAX_EXACT_APPROVAL_CMD_LEN else raw_command[:_MAX_EXACT_APPROVAL_CMD_LEN]
    resp = _write_runtime(
        "approval",
        {
            "status": "ASK",
            "kind": "native_mirror",
            "profile": active_profile,
            "agent": agent_tag,
            "workspace": ws,
            "workspacePath": ws_path,
            "project": proj,
            "sessionId": sid,
            "provider": vendor,
            "model": model,
            "channel": surface,
            "title": command,
            "command": mirror_cmd,
            "detail": f"Hermes native approval ({surface}) · notification only",
            "mode": "NATIVE_ASK",
            "source": "hermes",
        },
        cfg,
        hermes_home=active_home,
    )
    if resp and isinstance(resp.get("record"), dict):
        tid = str(resp["record"]["id"])
        _put_approval_id(sid, pattern_key, tid, profile=active_profile)
        _broadcast_event(
            "approval.pending",
            {
                "taskId": tid,
                "kind": "native_mirror",
                "actionable": False,
                "readOnlyMirror": True,
                "profile": active_profile,
                "title": command,
                "command": mirror_cmd,
                "workspace": ws,
                "agent": agent_tag,
                "sessionId": sid,
                "surface": surface,
            },
            force=True,
        )
    _emit(
        "trace",
        {
            "agent": agent_tag,
            "workspace": ws,
            "sessionId": sid,
            "action": "ask",
            "message": f"Hermes native approval requested ({surface}): {command}",
            "level": "ask",
            "source": "hermes",
        },
        hermes_home=active_home,
        cfg=cfg,
    )


def _post_approval_response(**kwargs: Any) -> None:
    active_home = resolve_active_profile_home()
    active_profile = _detect_profile_name(active_home)
    agent_tag = f"hermes:{active_profile.lower()}"
    cfg = _load_config(hermes_home=active_home)
    command = _short(kwargs.get("command") or kwargs.get("description") or "", 85)
    choice = str(kwargs.get("choice") or "").lower()
    pattern_key = str(kwargs.get("pattern_key") or command[:40])
    sid = str(kwargs.get("session_id") or kwargs.get("session_key") or "")
    approved = _classify_approval_choice(choice)

    task_id = _pop_approval_id(sid, pattern_key, profile=active_profile)
    ws = _get_session_meta(sid, profile=active_profile).get("workspace") or _detect_workspace(hermes_home=active_home, cfg=cfg)[0]

    if task_id:
        # Commit native mirror resolution synchronously before broadcasting so UI clears stale notification
        _write_runtime(
            "resolve_mirror",
            {
                "taskId": task_id,
                "approved": approved,
                "note": f"hermes:{choice or 'decided'}",
            },
            cfg,
            hermes_home=active_home,
        )
        _broadcast_event(
            "approval.decided",
            {"taskId": task_id, "profile": active_profile, "kind": "native_mirror", "decision": "approve" if approved else "deny"},
            force=True,
        )

    _emit(
        "sandbox",
        {
            "agent": agent_tag,
            "workspace": ws,
            "sessionId": sid,
            "command": command or "approval",
            "verdict": "OK" if approved else "BLOCKED",
            "reason": f"Hermes approval: {choice}",
            "source": "hermes",
            "approvalId": task_id or "",
        },
        hermes_home=active_home,
        cfg=cfg,
    )


HOOKS = {
    "on_session_start": _on_session_start,
    "on_session_end": _on_session_end,
    "pre_llm_call": _pre_llm_call,
    "post_llm_call": _post_llm_call,
    "post_api_request": _post_api_request,
    "post_auxiliary_call": _post_auxiliary_call,
    "api_request_error": _api_request_error,
    "pre_tool_call": _pre_tool_call,
    "post_tool_call": _post_tool_call,
    "pre_approval_request": _pre_approval_request,
    "post_approval_response": _post_approval_response,
}


def register(ctx: Any) -> None:
    global _plugin_ctx, _plugin_ctx_home, _unloaded, _accepting_events
    with _worker_lock:
        _accepting_events = True
    with _runtime_lock:
        _unloaded = False
    _plugin_ctx = ctx
    _plugin_ctx_home = resolve_active_profile_home()
    with _config_lock:
        _config_caches.clear()
    for event_name, handler in HOOKS.items():
        ctx.register_hook(event_name, handler)
    on_unload = getattr(ctx, "on_unload", None)
    if callable(on_unload):
        on_unload(_teardown)
