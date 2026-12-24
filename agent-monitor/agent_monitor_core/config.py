"""Unified configuration loader & persistent settings manager for Hermes Agent Monitor.

Resolution priority (highest to lowest):
  1. Environment variables (``AGENT_MONITOR_DATA_DIR``, ``AGENT_MONITOR_APPROVAL_MODE``)
  2. Plugin Settings saved from the Settings page (``<data_dir>/settings.json``)
  3. Hermes native plugin settings (``ctx.get_config(...)`` or
     ``config.yaml -> plugins.entries.agent-monitor.settings``)
  4. Built-in ``DEFAULT_PLUGIN_CONFIG``
"""
from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any, Mapping, Optional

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
    "retention_days": 90,  # retention window for live traces / sandbox logs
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

_EDITABLE_SETTINGS_KEYS: tuple[str, ...] = (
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


def _resolve_hermes_root_dir() -> Path:
    raw = (os.getenv("HERMES_HOME") or "").strip()
    if raw:
        clean = raw.replace("\\", "/").rstrip("/")
        m = re.match(r"^(.*)/profiles/[^/]+$", clean)
        if m and m.group(1):
            return Path(m.group(1)).expanduser()
        return Path(raw).expanduser()
    return Path.home() / ".hermes"


def _resolve_settings_dir(data_dir: str = "") -> Path:
    explicit = (data_dir or os.getenv("AGENT_MONITOR_DATA_DIR") or "").strip()
    if explicit:
        return Path(explicit).expanduser()
    return _resolve_hermes_root_dir() / "agent-monitor"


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


def _read_user_settings_file(data_dir: Path) -> dict[str, Any]:
    path = data_dir / "settings.json"
    if not path.is_file():
        return {}
    try:
        parsed = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(parsed, Mapping):
            return {}
        return {k: parsed[k] for k in _EDITABLE_SETTINGS_KEYS if k in parsed and parsed[k] is not None}
    except (OSError, ValueError):
        return {}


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
    if isinstance(raw, str):
        items = [s.strip() for s in re.split(r"[\n,;]+", raw) if s.strip()]
    elif isinstance(raw, (list, tuple, set)):
        items = [str(x or "").strip() for x in raw]
    else:
        return []
    out: list[str] = []
    seen: set[str] = set()
    for item in items:
        s = item.lower()
        if s and s not in seen:
            seen.add(s)
            out.append(s)
    return out


def _normalize_bool(raw_b: Any, default: bool = True) -> bool:
    if isinstance(raw_b, str):
        return raw_b.strip().lower() not in ("0", "false", "no", "off")
    return bool(raw_b) if raw_b is not None else default


def _normalize_config_dict(cfg: dict[str, Any]) -> dict[str, Any]:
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
        cfg["high_risk_patterns"] = [str(p).strip() for p in pats if isinstance(p, str) and p.strip()]
    else:
        cfg["high_risk_patterns"] = list(DEFAULT_HIGH_RISK_PATTERNS)

    cfg["project_aliases"] = _normalize_aliases(cfg.get("project_aliases"))
    cfg["ignored_workspaces"] = _normalize_ignored(cfg.get("ignored_workspaces"))
    for bkey in ("show_statusbar_chip", "show_kanban_badges", "show_session_badges"):
        cfg[bkey] = _normalize_bool(cfg.get(bkey), True)
    return cfg


def load_effective_config(
    plugin_dir: str | Path = "",
    *,
    ctx: Any = None,
    plugin_id: str = "agent-monitor",
) -> dict[str, Any]:
    """Load merged, normalized configuration for Agent Monitor."""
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

    settings_dir = _resolve_settings_dir(str(cfg.get("data_dir") or ""))
    user_settings = _read_user_settings_file(settings_dir)
    for k, v in user_settings.items():
        if v is not None:
            cfg[k] = v

    env_mode = os.getenv("AGENT_MONITOR_APPROVAL_MODE", "").strip().lower()
    if env_mode in {"observe", "gate", "block"}:
        cfg["approval_mode"] = env_mode

    return _normalize_config_dict(cfg)


def save_user_settings(
    patch: Mapping[str, Any],
    *,
    data_dir: Optional[str | Path] = None,
) -> dict[str, Any]:
    """Validate and persist editable plugin settings to ``<data_dir>/settings.json``."""
    target_dir = Path(data_dir).expanduser() if data_dir else _resolve_settings_dir()
    current = load_effective_config()
    merged = dict(current)

    if "high_risk_patterns" in patch and patch["high_risk_patterns"] is not None:
        raw_pats = patch["high_risk_patterns"]
        if isinstance(raw_pats, str):
            pats = [line.strip() for line in raw_pats.splitlines() if line.strip()]
        elif isinstance(raw_pats, list):
            pats = [str(p).strip() for p in raw_pats if str(p or "").strip()]
        else:
            raise ValueError("high_risk_patterns must be a list of regex strings")
        for pat in pats:
            try:
                re.compile(pat)
            except re.error as exc:
                raise ValueError(f"Invalid regex pattern '{pat}': {exc}") from exc
        merged["high_risk_patterns"] = pats

    for key in _EDITABLE_SETTINGS_KEYS:
        if key == "high_risk_patterns" or key not in patch or patch[key] is None:
            continue
        merged[key] = patch[key]

    normalized = _normalize_config_dict(merged)
    to_write = {k: normalized[k] for k in _EDITABLE_SETTINGS_KEYS}

    target_dir.mkdir(parents=True, exist_ok=True)
    path = target_dir / "settings.json"
    tmp_path = target_dir / f".settings.{os.getpid()}.tmp"
    tmp_path.write_text(json.dumps(to_write, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    os.replace(tmp_path, path)
    return load_effective_config()


def get_env_overrides() -> dict[str, str]:
    out: dict[str, str] = {}
    if os.getenv("AGENT_MONITOR_DATA_DIR", "").strip():
        out["data_dir"] = "AGENT_MONITOR_DATA_DIR"
    env_mode = os.getenv("AGENT_MONITOR_APPROVAL_MODE", "").strip().lower()
    if env_mode in {"observe", "gate", "block"}:
        out["approval_mode"] = "AGENT_MONITOR_APPROVAL_MODE"
    return out
