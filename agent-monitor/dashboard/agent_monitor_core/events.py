"""Throttled real-time plugin event bridge for Hermes Agent Monitor.

Emits ``plugin.agent-monitor.<event>`` over Hermes's public
``hermes_cli.plugin_events.broadcast_plugin_event`` channel so Hermes Desktop
surfaces (Statusbar Chip, Kanban Badges, Session Row Tags, and Live HUD)
react immediately without waiting for polling intervals.

Degrades silently to a no-op when running outside a live Hermes gateway (e.g.
standalone scripts, CLI validation, or unit tests).
"""
from __future__ import annotations

import logging
import sys
import threading
import time
from typing import Any, Callable, Optional

PLUGIN_ID = "agent-monitor"

log = logging.getLogger("hermes.plugins.agent_monitor.events")

_throttle_lock = threading.Lock()
_last_emit_ts: dict[str, float] = {}

_broadcaster_lock = threading.Lock()
_broadcaster_resolved = False
_broadcaster_fn: Optional[Callable[..., Any]] = None

# Critical approval events bypass throttling so operators see them immediately.
_IMMEDIATE_EVENTS = frozenset({"approval.pending", "approval.decided", "settings.changed"})


def _get_broadcaster() -> Optional[Callable[..., Any]]:
    """Resolve and cache ``hermes_cli.plugin_events.broadcast_plugin_event``.

    Uses a negative cache when running outside a live Hermes gateway so repeated
    hook calls do not incur repeated ``sys.path`` import lookups, while still
    honoring test-time ``sys.modules['hermes_cli.plugin_events']`` injection.
    """
    global _broadcaster_resolved, _broadcaster_fn
    mod = sys.modules.get("hermes_cli.plugin_events")
    if mod is not None:
        fn = getattr(mod, "broadcast_plugin_event", None)
        if callable(fn):
            return fn
    with _broadcaster_lock:
        if _broadcaster_resolved:
            return _broadcaster_fn
        try:
            from hermes_cli.plugin_events import broadcast_plugin_event  # type: ignore[import-not-found]

            _broadcaster_fn = broadcast_plugin_event if callable(broadcast_plugin_event) else None
        except Exception as exc:
            log.debug("Hermes plugin event bus unavailable in current process: %s", exc)
            _broadcaster_fn = None
        _broadcaster_resolved = True
        return _broadcaster_fn


def emit_plugin_event(
    event: str,
    payload: Optional[dict[str, Any]] = None,
    *,
    min_interval_sec: float = 0.4,
    force: bool = False,
) -> bool:
    """Broadcast ``plugin.agent-monitor.<event>`` with per-event throttling.

    Returns True if forwarded to Hermes's gateway event bus, False if throttled
    or unavailable in the current process.
    """
    evt = str(event or "").strip()
    if not evt:
        return False

    now = time.monotonic()
    if not force and evt not in _IMMEDIATE_EVENTS and min_interval_sec > 0:
        with _throttle_lock:
            prev = _last_emit_ts.get(evt)
            if prev is not None and (now - prev) < min_interval_sec:
                return False

    broadcaster = _get_broadcaster()
    if broadcaster is None:
        return False

    try:
        broadcaster(PLUGIN_ID, evt, dict(payload or {}))
    except Exception as exc:
        log.debug("Failed to broadcast plugin event %s: %s", evt, exc)
        return False

    with _throttle_lock:
        _last_emit_ts[evt] = time.monotonic()
    return True


def reset_throttle_state() -> None:
    """Reset per-event throttle timestamps and broadcaster cache (useful for tests)."""
    global _broadcaster_resolved, _broadcaster_fn
    with _throttle_lock:
        _last_emit_ts.clear()
    with _broadcaster_lock:
        _broadcaster_resolved = False
        _broadcaster_fn = None
