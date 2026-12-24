"""Unified configuration loader for the Hermes Agent Monitor plugin.

Resolution priority (highest to lowest):
  1. Environment variables (``AGENT_MONITOR_DATA_DIR``, ``AGENT_MONITOR_APPROVAL_MODE``)
  2. Hermes native plugin settings (``ctx.get_config(...)`` or
     ``config.yaml -> plugins.entries.agent-monitor.settings``)
  3. Built-in ``DEFAULT_PLUGIN_CONFIG``
"""
from __future__ import annotations

import os
from pathlib import Path
from typing import Any, Mapping

_UNSET = object()

DEFAULT_HIGH_RISK_PATTERNS: list[str] = [
    r"\brm\s+-[a-zA-Z]*r[a-zA-Z]*f\b",
    r"\brm\s+-[a-zA-Z]*f[a-zA-Z]*r\b",
    r"\brm\b.*\s-r\b.*\s-f\b|\brm\b.*\s-f\b.*\s-r\b",
    r"\bgit\s+push\b.*(--force|-f\b)",
    r"\bchmod\s+777\b",
    r"\bcurl\b.*\|\s*(sh|bash)\b",
    r"\bwget\b.*\|\s*(sh|bash)\b",
    r"\bdd\s+if=",
    r"\bmkfs\b|\bshutdown\b|\breboot\b",
]

DEFAULT_PLUGIN_CONFIG: dict[str, Any] = {
    "data_dir": "",  # empty = ~/.hermes/agent-monitor
    "approval_mode": "observe",  # observe | gate | block
    "approval_timeout_ms": 25000,  # strictly under Hermes 30s pre_tool_call timeout
    "on_timeout": "escalate",  # escalate | allow | block
    "retention_days": 90,  # retention window for traces / sandbox_logs / connector_calls
    "high_risk_patterns": list(DEFAULT_HIGH_RISK_PATTERNS),
    "project_aliases": {},
    "ignored_workspaces": [],
    "show_statusbar_chip": True,
    "show_kanban_badges": True,
    "show_session_badges": True,
}

_CONFIG_KEYS: tuple[str, ...] = (
    "data_dir",
    "approval_mode",
    "approval_timeout_ms",
    "on_timeout",
    "retention_days",
    "high_risk_patterns",
    "project_aliases",
    "ignored_workspaces",
    "show_statusbar_chip",
    "show_kanban_badges",
    "show_session_badges",
)


def _read_hermes_settings(ctx: Any = None, plugin_id: str = "agent-monitor") -> dict[str, Any]:
    """Read plugin settings from Hermes PluginContext or config.yaml (public API)."""
    out: dict[str, Any] = {}

    if ctx is not None and callable(getattr(ctx, "get_config", None)):
        for key in _CONFIG_KEYS:
            try:
                val = ctx.get_config(key, _UNSET)
            except Exception:
                val = _UNSET
            if val is not _UNSET and val is not None:
                out[key] = val
        if out:
            return out

    try:
        from hermes_cli.config import load_config_readonly  # type: ignore[import-not-found]

        raw_cfg = load_config_readonly() or {}
    except Exception:
        return out

    if not isinstance(raw_cfg, Mapping):
        return out

    plugins_block = raw_cfg.get("plugins")
    if not isinstance(plugins_block, Mapping):
        return out
    entries = plugins_block.get("entries")
    if not isinstance(entries, Mapping):
        return out

    entry = entries.get(plugin_id)
    if not isinstance(entry, Mapping):
        return out

    settings_map = entry.get("settings")
    legacy_map = entry.get("config")
    for source in (legacy_map, settings_map):
        if isinstance(source, Mapping):
            for key in _CONFIG_KEYS:
                if key in source and source[key] is not None:
                    out[key] = source[key]
    return out


def _normalize_aliases(raw: Any) -> dict[str, str]:
    if not isinstance(raw, Mapping):
        return {}
    out: dict[str, str] = {}
    for k, v in raw.items():
        ks = str(k or "").strip().lower().replace("-", "").replace("_", "").replace(" ", "")
        vs = str(v or "").strip()
        if ks and vs:
            out[ks] = vs
    return out


def _normalize_ignored(raw: Any) -> list[str]:
    if not isinstance(raw, (list, tuple, set)):
        return []
    out: list[str] = []
    seen: set[str] = set()
    for item in raw:
        s = str(item or "").strip().lower()
        if s and s not in seen:
            seen.add(s)
            out.append(s)
    return out


def load_effective_config(
    plugin_dir: str | Path = "",
    *,
    ctx: Any = None,
    plugin_id: str = "agent-monitor",
) -> dict[str, Any]:
    """Load merged, normalized embedded configuration for Agent Monitor."""
    del plugin_dir
    cfg: dict[str, Any] = {
        **DEFAULT_PLUGIN_CONFIG,
        "high_risk_patterns": list(DEFAULT_HIGH_RISK_PATTERNS),
        "project_aliases": {},
        "ignored_workspaces": [],
    }

    hermes_cfg = _read_hermes_settings(ctx=ctx, plugin_id=plugin_id)
    for k, v in hermes_cfg.items():
        if v is not None:
            cfg[k] = v

    env_data_dir = os.getenv("AGENT_MONITOR_DATA_DIR", "").strip()
    if env_data_dir:
        cfg["data_dir"] = env_data_dir

    env_mode = os.getenv("AGENT_MONITOR_APPROVAL_MODE", "").strip().lower()
    if env_mode in {"observe", "gate", "block"}:
        cfg["approval_mode"] = env_mode

    cfg["data_dir"] = str(cfg.get("data_dir") or "").strip()

    mode = str(cfg.get("approval_mode") or "observe").strip().lower()
    cfg["approval_mode"] = mode if mode in {"observe", "gate", "block"} else "observe"

    try:
        timeout_ms = int(cfg.get("approval_timeout_ms") or 25000)
    except (TypeError, ValueError):
        timeout_ms = 25000
    cfg["approval_timeout_ms"] = max(2000, min(26000, timeout_ms))

    on_timeout = str(cfg.get("on_timeout") or "escalate").strip().lower()
    cfg["on_timeout"] = on_timeout if on_timeout in {"escalate", "allow", "block"} else "escalate"

    try:
        retention_days = int(cfg.get("retention_days") if cfg.get("retention_days") is not None else 90)
    except (TypeError, ValueError):
        retention_days = 90
    cfg["retention_days"] = max(0, min(3650, retention_days))

    pats = cfg.get("high_risk_patterns")
    if isinstance(pats, list):
        cfg["high_risk_patterns"] = [str(p) for p in pats if isinstance(p, str) and p.strip()]
    else:
        cfg["high_risk_patterns"] = list(DEFAULT_HIGH_RISK_PATTERNS)

    cfg["project_aliases"] = _normalize_aliases(cfg.get("project_aliases"))
    cfg["ignored_workspaces"] = _normalize_ignored(cfg.get("ignored_workspaces"))
    for bkey in ("show_statusbar_chip", "show_kanban_badges", "show_session_badges"):
        raw_b = cfg.get(bkey)
        if isinstance(raw_b, str):
            cfg[bkey] = raw_b.strip().lower() not in ("0", "false", "no", "off")
        else:
            cfg[bkey] = bool(raw_b) if raw_b is not None else True
    return cfg
