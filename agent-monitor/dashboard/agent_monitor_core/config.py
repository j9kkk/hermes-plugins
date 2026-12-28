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
import math
import os
import re
import threading
import uuid
from pathlib import Path
from typing import Any, Mapping, Optional

from .paths import canonicalize_kebab, resolve_active_profile_home, resolve_data_dir

_UNSET = object()
_settings_lock = threading.RLock()

_VALID_APPROVAL_MODES = frozenset({"observe", "gate", "block"})
_VALID_ON_TIMEOUT = frozenset({"escalate", "allow", "block"})
_MAX_HIGH_RISK_PATTERNS = 64
_MAX_HIGH_RISK_PATTERN_LEN = 300

DEFAULT_HIGH_RISK_PATTERNS: list[str] = [
    r"\brm\s+-[a-zA-Z]*r[a-zA-Z]*f\b",
    r"\brm\s+-[a-zA-Z]*f[a-zA-Z]*r\b",
    r"\brm\b[^\n]{0,200}(?:--recursive[^\n]{0,100}--force|--force[^\n]{0,100}--recursive|\s-r\b[^\n]{0,100}\s-f\b|\s-f\b[^\n]{0,100}\s-r\b)",
    r"\bgit\s+push\b[^\n]{0,200}(?:--force(?:-with-lease)?\b|-f\b)",
    r"\bchmod\b[^\n]{0,120}(?:\b0?777\b|[ugo]*a[+=][rwx]*r[rwx]*w[rwx]*x|[ugo]*a[+=]rwx)",
    r"\b(?:curl|wget)\b[^\n]{0,300}\|\s*(?:env\s+)?(?:/[\w./-]+/)?(?:sh|bash|zsh)\b",
    r"\bdd\s+if=",
    r"\bmkfs\b|\bshutdown\b|\breboot\b",
]

DEFAULT_PLUGIN_CONFIG: dict[str, Any] = {
    "data_dir": "",  # empty = <active_profile_home>/agent-monitor
    "approval_mode": "observe",  # observe | gate | block
    "approval_timeout_ms": 25000,  # strictly under Hermes 30s pre_tool_call timeout
    "on_timeout": "escalate",  # escalate | allow | block
    "retention_days": 90,  # retention window for live traces / sandbox logs (0 keeps ring-buffer caps)
    "high_risk_patterns": list(DEFAULT_HIGH_RISK_PATTERNS),
    "include_all_profiles": False,  # opt-in cross-profile read-only analytics (defaults to active profile only)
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
    "include_all_profiles",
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
    "include_all_profiles",
    "project_aliases",
    "ignored_workspaces",
    "show_statusbar_chip",
    "show_kanban_badges",
    "show_session_badges",
)


def _read_hermes_settings(
    ctx: Any = None,
    plugin_id: str = "agent-monitor",
    hermes_home: Optional[str | Path] = None,
) -> dict[str, Any]:
    """Read plugin settings for the active profile from Hermes PluginContext or config.yaml."""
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

    # Only read Hermes's context-local config store when no conflicting explicit hermes_home was passed
    if hermes_home is not None:
        try:
            active_now = resolve_active_profile_home()
            if Path(hermes_home).expanduser() != active_now:
                return out
        except Exception:
            pass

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
    if isinstance(settings_map, Mapping):
        for key in _CONFIG_KEYS:
            if key in settings_map and settings_map[key] is not None:
                out[key] = settings_map[key]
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
        vs = canonicalize_kebab(str(v or "").strip(), max_len=48)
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
        s = canonicalize_kebab(item, max_len=48)
        if s and s not in seen:
            seen.add(s)
            out.append(s)
    return out


def _normalize_bool(raw_b: Any, default: bool = True) -> bool:
    if isinstance(raw_b, bool):
        return raw_b
    if isinstance(raw_b, str):
        s = raw_b.strip().lower()
        if not s:
            return default
        if s in ("0", "false", "no", "off"):
            return False
        if s in ("1", "true", "yes", "on"):
            return True
        return default
    return bool(raw_b) if raw_b is not None else default


def _parse_strict_int(raw: Any, field: str, lo: int, hi: int) -> int:
    if isinstance(raw, bool):
        raise ValueError(f"{field} must be an integer between {lo} and {hi}")
    if isinstance(raw, int):
        ival = raw
    elif isinstance(raw, float):
        if not math.isfinite(raw) or not raw.is_integer():
            raise ValueError(f"{field} must be an exact integer")
        ival = int(raw)
    elif isinstance(raw, str):
        s = raw.strip()
        if not s:
            raise ValueError(f"{field} must be a valid integer")
        try:
            ival = int(s)
        except ValueError as exc:
            raise ValueError(f"{field} must be a valid integer") from exc
    else:
        raise ValueError(f"{field} must be a valid integer")
    if ival < lo or ival > hi:
        raise ValueError(f"{field} must be between {lo} and {hi}")
    return ival


def _is_repeating_quantifier_at(pat: str, idx: int) -> bool:
    """Return True if ``pat[idx:]`` starts with a repeating quantifier (+, *, or {m,n} with n>1/unbounded)."""
    if idx >= len(pat):
        return False
    ch = pat[idx]
    if ch in ("+", "*"):
        return True
    if ch == "{":
        m = re.match(r"\{(\d+)(?:,(\d*))?\}", pat[idx:])
        if m:
            lo = int(m.group(1))
            hi_s = m.group(2)
            if hi_s is None:
                return lo > 1
            if hi_s == "":
                return True
            return int(hi_s) > 1
    return False


def _validate_safe_regex(pat: str) -> None:
    """Validate regex syntax and reject ReDoS-prone nested quantifiers / excessive wildcards."""
    if len(pat) > _MAX_HIGH_RISK_PATTERN_LEN:
        raise ValueError(f"Regex pattern exceeds {_MAX_HIGH_RISK_PATTERN_LEN} characters")
    try:
        re.compile(pat)
    except re.error as exc:
        raise ValueError(f"Invalid regex pattern '{pat}': {exc}") from exc

    # Reject excessive unbounded wildcards (e.g. .*, .+, \s*, \S+)
    unbounded_wildcards = len(re.findall(r"(?<!\\)(?:\.[+*]|\\[sSwWdD][+*])", pat))
    if unbounded_wildcards > 6:
        raise ValueError(f"Regex pattern contains too many unbounded wildcards ({unbounded_wildcards} > 6)")

    # Reject nested repeating quantifiers such as (a+)+, (.*a){2,}, (a|aa)+
    in_char_class = False
    escaped = False
    # Stack frames: [has_repeating_quantifier_or_alt_overlap, has_alternation]
    group_stack: list[list[bool]] = []
    i = 0
    n = len(pat)
    while i < n:
        ch = pat[i]
        if escaped:
            escaped = False
            i += 1
            continue
        if ch == "\\":
            escaped = True
            i += 1
            continue
        if in_char_class:
            if ch == "]":
                in_char_class = False
            i += 1
            continue
        if ch == "[":
            in_char_class = True
            i += 1
            continue
        if ch == "(":
            group_stack.append([False, False])
            i += 1
            continue
        if ch == "|" and group_stack:
            group_stack[-1][1] = True
            i += 1
            continue
        if ch == ")" and group_stack:
            has_rep, has_alt = group_stack.pop()
            outer_rep = _is_repeating_quantifier_at(pat, i + 1)
            if outer_rep and (has_rep or has_alt):
                raise ValueError(f"Regex pattern '{pat}' contains unsafe nested quantifiers or repeated alternation")
            if group_stack and (has_rep or outer_rep):
                group_stack[-1][0] = True
            i += 1
            continue
        if group_stack and _is_repeating_quantifier_at(pat, i):
            group_stack[-1][0] = True
            # Skip past {m,n} token if applicable
            if ch == "{":
                end_b = pat.find("}", i)
                if end_b != -1:
                    i = end_b + 1
                    continue
        i += 1


def _normalize_config_dict(cfg: dict[str, Any]) -> dict[str, Any]:
    cfg["data_dir"] = str(cfg.get("data_dir") or "").strip()

    mode = str(cfg.get("approval_mode") or "observe").strip().lower()
    cfg["approval_mode"] = mode if mode in _VALID_APPROVAL_MODES else "observe"

    raw_timeout = cfg.get("approval_timeout_ms")
    try:
        t_val = float(raw_timeout) if raw_timeout is not None and not isinstance(raw_timeout, bool) else 25000.0
        timeout_ms = int(round(t_val)) if math.isfinite(t_val) else 25000
    except (TypeError, ValueError):
        timeout_ms = 25000
    cfg["approval_timeout_ms"] = max(2000, min(26000, timeout_ms))

    on_timeout = str(cfg.get("on_timeout") or "escalate").strip().lower()
    cfg["on_timeout"] = on_timeout if on_timeout in _VALID_ON_TIMEOUT else "escalate"

    raw_ret = cfg.get("retention_days")
    try:
        r_val = float(raw_ret) if raw_ret is not None and not isinstance(raw_ret, bool) else 90.0
        retention_days = int(round(r_val)) if math.isfinite(r_val) else 90
    except (TypeError, ValueError):
        retention_days = 90
    cfg["retention_days"] = max(0, min(3650, retention_days))

    pats = cfg.get("high_risk_patterns")
    if isinstance(pats, list):
        cfg["high_risk_patterns"] = [str(p).strip() for p in pats if isinstance(p, str) and p.strip()]
    else:
        cfg["high_risk_patterns"] = list(DEFAULT_HIGH_RISK_PATTERNS)

    cfg["include_all_profiles"] = _normalize_bool(cfg.get("include_all_profiles"), False)
    cfg["project_aliases"] = _normalize_aliases(cfg.get("project_aliases"))
    cfg["ignored_workspaces"] = _normalize_ignored(cfg.get("ignored_workspaces"))
    for bkey in ("show_statusbar_chip", "show_kanban_badges", "show_session_badges"):
        cfg[bkey] = _normalize_bool(cfg.get(bkey), True)
    return cfg


def load_effective_config(
    *,
    ctx: Any = None,
    plugin_id: str = "agent-monitor",
    data_dir: Optional[str | Path] = None,
    hermes_home: Optional[str | Path] = None,
) -> dict[str, Any]:
    """Load merged, normalized configuration for Agent Monitor scoped to the active profile."""
    active_home = resolve_active_profile_home(hermes_home)
    cfg: dict[str, Any] = {
        **DEFAULT_PLUGIN_CONFIG,
        "high_risk_patterns": list(DEFAULT_HIGH_RISK_PATTERNS),
        "project_aliases": {},
        "ignored_workspaces": [],
    }

    hermes_cfg = _read_hermes_settings(ctx=ctx, plugin_id=plugin_id, hermes_home=active_home)
    for k, v in hermes_cfg.items():
        if v is None:
            continue
        if k == "high_risk_patterns" and isinstance(v, list) and len(v) == 0:
            continue
        cfg[k] = v

    env_data_dir = os.getenv("AGENT_MONITOR_DATA_DIR", "").strip()
    if env_data_dir:
        cfg["data_dir"] = env_data_dir

    if data_dir is not None:
        settings_dir = Path(data_dir).expanduser()
    else:
        settings_dir = resolve_data_dir(str(cfg.get("data_dir") or ""), hermes_home=active_home)

    user_settings = _read_user_settings_file(settings_dir)
    for k, v in user_settings.items():
        if v is not None:
            cfg[k] = v

    env_mode = os.getenv("AGENT_MONITOR_APPROVAL_MODE", "").strip().lower()
    if env_mode in _VALID_APPROVAL_MODES:
        cfg["approval_mode"] = env_mode

    return _normalize_config_dict(cfg)


def _resolve_settings_target_dir(
    *,
    ctx: Any = None,
    plugin_id: str = "agent-monitor",
    data_dir: Optional[str | Path] = None,
    hermes_home: Optional[str | Path] = None,
) -> Path:
    if data_dir is not None:
        return Path(data_dir).expanduser()
    env_data_dir = os.getenv("AGENT_MONITOR_DATA_DIR", "").strip()
    if env_data_dir:
        return Path(env_data_dir).expanduser()
    active_home = resolve_active_profile_home(hermes_home)
    hermes_cfg = _read_hermes_settings(ctx=ctx, plugin_id=plugin_id, hermes_home=active_home)
    return resolve_data_dir(str(hermes_cfg.get("data_dir") or ""), hermes_home=active_home)


def save_user_settings(
    patch: Mapping[str, Any],
    *,
    data_dir: Optional[str | Path] = None,
    ctx: Any = None,
    plugin_id: str = "agent-monitor",
    hermes_home: Optional[str | Path] = None,
) -> dict[str, Any]:
    """Validate and atomically persist ONLY user-overridden editable settings to ``<data_dir>/settings.json``.

    Never snapshots transient environment variables or Hermes ``config.yaml`` defaults
    into ``settings.json`` unless the operator explicitly included those keys in ``patch``.
    """
    if not isinstance(patch, Mapping):
        raise ValueError("Settings payload must be a JSON object")

    explicit_dir = Path(data_dir).expanduser() if data_dir is not None else None
    active_home = resolve_active_profile_home(hermes_home)

    with _settings_lock:
        target_dir = _resolve_settings_target_dir(
            ctx=ctx, plugin_id=plugin_id, data_dir=explicit_dir, hermes_home=active_home
        )
        existing_overrides = _read_user_settings_file(target_dir)
        effective_before = load_effective_config(
            ctx=ctx, plugin_id=plugin_id, data_dir=explicit_dir, hermes_home=active_home
        )
        next_overrides: dict[str, Any] = dict(existing_overrides)

        if "approval_mode" in patch and patch["approval_mode"] is not None:
            mode = str(patch["approval_mode"]).strip().lower()
            if mode not in _VALID_APPROVAL_MODES:
                raise ValueError(f"approval_mode must be one of {sorted(_VALID_APPROVAL_MODES)}")
            next_overrides["approval_mode"] = mode

        if "on_timeout" in patch and patch["on_timeout"] is not None:
            ot = str(patch["on_timeout"]).strip().lower()
            if ot not in _VALID_ON_TIMEOUT:
                raise ValueError(f"on_timeout must be one of {sorted(_VALID_ON_TIMEOUT)}")
            next_overrides["on_timeout"] = ot

        if "approval_timeout_ms" in patch and patch["approval_timeout_ms"] is not None:
            next_overrides["approval_timeout_ms"] = _parse_strict_int(
                patch["approval_timeout_ms"], "approval_timeout_ms", 2000, 26000
            )

        if "retention_days" in patch and patch["retention_days"] is not None:
            next_overrides["retention_days"] = _parse_strict_int(
                patch["retention_days"], "retention_days", 0, 3650
            )

        if "high_risk_patterns" in patch and patch["high_risk_patterns"] is not None:
            raw_pats = patch["high_risk_patterns"]
            if isinstance(raw_pats, str):
                pats = [line.strip() for line in raw_pats.splitlines() if line.strip()]
            elif isinstance(raw_pats, list):
                pats = [str(p).strip() for p in raw_pats if isinstance(p, str) and p.strip()]
                if any(not isinstance(p, str) for p in raw_pats):
                    raise ValueError("high_risk_patterns must be a list of regex strings")
            else:
                raise ValueError("high_risk_patterns must be a list of regex strings")
            if len(pats) > _MAX_HIGH_RISK_PATTERNS:
                raise ValueError(f"high_risk_patterns cannot exceed {_MAX_HIGH_RISK_PATTERNS} patterns")
            for pat in pats:
                _validate_safe_regex(pat)
            next_overrides["high_risk_patterns"] = pats

        if "project_aliases" in patch and patch["project_aliases"] is not None:
            if not isinstance(patch["project_aliases"], Mapping):
                raise ValueError("project_aliases must be a JSON object")
            next_overrides["project_aliases"] = _normalize_aliases(patch["project_aliases"])

        if "ignored_workspaces" in patch and patch["ignored_workspaces"] is not None:
            raw_ign = patch["ignored_workspaces"]
            if not isinstance(raw_ign, (list, tuple, set, str)):
                raise ValueError("ignored_workspaces must be a list of strings")
            next_overrides["ignored_workspaces"] = _normalize_ignored(raw_ign)

        for bkey, bdefault in (
            ("include_all_profiles", False),
            ("show_statusbar_chip", True),
            ("show_kanban_badges", True),
            ("show_session_badges", True),
        ):
            if bkey in patch and patch[bkey] is not None:
                val = patch[bkey]
                if not isinstance(val, (bool, str, int)):
                    raise ValueError(f"{bkey} must be a boolean")
                if isinstance(val, str) and val.strip().lower() not in ("0", "1", "true", "false", "yes", "no", "on", "off"):
                    raise ValueError(f"{bkey} must be a boolean")
                next_overrides[bkey] = _normalize_bool(val, bdefault)

        # Reject empty high_risk_patterns when resulting approval_mode is gate or block
        resulting_mode = next_overrides.get("approval_mode", effective_before.get("approval_mode", "observe"))
        resulting_pats = next_overrides.get("high_risk_patterns", effective_before.get("high_risk_patterns", []))
        if resulting_mode in ("gate", "block") and not resulting_pats:
            raise ValueError("high_risk_patterns cannot be empty when approval_mode is 'gate' or 'block'")

        to_write = {k: next_overrides[k] for k in _EDITABLE_SETTINGS_KEYS if k in next_overrides}

        target_dir.mkdir(parents=True, exist_ok=True)
        path = target_dir / "settings.json"
        tmp_path = target_dir / f".settings.{os.getpid()}.{uuid.uuid4().hex[:8]}.tmp"
        try:
            tmp_path.write_text(json.dumps(to_write, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            os.replace(tmp_path, path)
        finally:
            if tmp_path.exists():
                try:
                    tmp_path.unlink()
                except OSError:
                    pass
        return load_effective_config(
            ctx=ctx, plugin_id=plugin_id, data_dir=explicit_dir, hermes_home=active_home
        )


def get_env_overrides() -> dict[str, str]:
    out: dict[str, str] = {}
    if os.getenv("AGENT_MONITOR_DATA_DIR", "").strip():
        out["data_dir"] = "AGENT_MONITOR_DATA_DIR"
    env_mode = os.getenv("AGENT_MONITOR_APPROVAL_MODE", "").strip().lower()
    if env_mode in _VALID_APPROVAL_MODES:
        out["approval_mode"] = "AGENT_MONITOR_APPROVAL_MODE"
    return out
