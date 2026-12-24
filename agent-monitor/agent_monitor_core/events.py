"""Throttled real-time plugin event bridge for Hermes Agent Monitor.

Emits ``plugin.agent-monitor.<event>`` over Hermes's public
``hermes_cli.plugin_events.broadcast_plugin_event`` channel so Hermes Desktop
surfaces (Statusbar Chip, Kanban Badges, Session Row Tags, and Live HUD)
react immediately without waiting for polling intervals.

Degrades silently to a no-op when running outside a live Hermes gateway (e.g.
standalone scripts, CLI validation, or unit tests).
"""
from __future__ import annotations

import threading
import time
from typing import Any, Optional

PLUGIN_ID = "agent-monitor"

_throttle_lock = threading.Lock()
_last_emit_ts: dict[str, float] = {}

# Critical approval events bypass throttling so operators see them immediately.
_IMMEDIATE_EVENTS = frozenset({"approval.pending", "approval.decided", "settings.changed", "settings.updated"})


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
            prev = _last_emit_ts.get(evt, 0.0)
            if (now - prev) < min_interval_sec:
                return False
            _last_emit_ts[evt] = now
    else:
        with _throttle_lock:
            _last_emit_ts[evt] = now

    try:
        from hermes_cli.plugin_events import broadcast_plugin_event  # type: ignore[import-not-found]
    except Exception:
        return False

    try:
        broadcast_plugin_event(PLUGIN_ID, evt, dict(payload or {}))
        return True
    except Exception:
        return False


def reset_throttle_state() -> None:
    """Reset per-event throttle timestamps (useful for tests)."""
    with _throttle_lock:
        _last_emit_ts.clear()
