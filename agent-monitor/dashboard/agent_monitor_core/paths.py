"""Shared path resolution, safe numeric coercion, workspace normalization & title sanitization.

Single source of truth imported by ``config.py``, ``projects.py``, ``raw_reader.py``,
``pricing.py``, ``runtime_state.py``, ``store.py``, ``plugin_api.py``, and hooks.
"""
from __future__ import annotations

import math
import os
import re
from pathlib import Path
from typing import Any, Optional

PLUGIN_VERSION = "1.9.0"
API_VERSION = 2

NON_PROJECT_NAMES: frozenset[str] = frozenset(
    {
        "",
        "default",
        "~home",
        "~tmp",
        "~hermes",
        ".hermes",
        "hermes",
        "desktop",
        "local",
        "cli",
        "tui",
        "gui",
        "cron",
        "bot_room",
        "bot-room",
        "oneshot",
        "subagent",
        "gateway",
        "feishu",
        "weixin",
        "wechat",
        "slack",
        "telegram",
        "discord",
        "qqbot",
        "agent",
        "unknown",
        "project",
        "projects",
        "work",
        "workspace",
        "workspaces",
        "repo",
        "repos",
        "code",
        "dev",
        "src",
        "git",
        "github",
        "gitlab",
    }
)

CAMEL_1_RE = re.compile(r"([a-z0-9])([A-Z])")
CAMEL_2_RE = re.compile(r"([A-Z]+)([A-Z][a-z])")
SEP_RE = re.compile(r"[\s_]+")
DASH_RE = re.compile(r"-+")
TMP_PATH_RE = re.compile(
    r"^(?:(?:[a-zA-Z]:)?/(?:private/)?tmp(?:/|$)|/var/folders(?:/|$)|[a-zA-Z]:/(?:Windows/)?Temp(?:/|$)|.*/AppData/Local/Temp(?:/|$))",
    re.IGNORECASE,
)
HOME_PATH_RE = re.compile(r"^(?:(?:[a-zA-Z]:)?/(?:home|Users)/[^/]+|/root)$", re.IGNORECASE)
PROJ_ROOT_RE = re.compile(
    r"^(?:(?:[a-zA-Z]:)?/(?:home|Users)/[^/]+|/root)/(?:project|projects|work|workspace|workspaces|repo|repos|code|dev|src|git|github|gitlab)$",
    re.IGNORECASE,
)
HERMES_DIR_RE = re.compile(r"/\.hermes(?:/.*)?$", re.IGNORECASE)
HERMES_PROFILE_RE = re.compile(r"/\.hermes/profiles/([^/]+)(?:/.*)?$", re.IGNORECASE)
KANBAN_PATH_RE = re.compile(r"/kanban/boards/([^/]+)(?:/|$)", re.IGNORECASE)
KANBAN_WS_RE = re.compile(r"/kanban/boards/([^/]+)/workspaces(?:/|$)", re.IGNORECASE)
PROJ_PATH_RE = re.compile(
    r"/(?:project|projects|work|workspace|workspaces|repo|repos|code|dev|src|git|github|gitlab)/([^/]+)(?:/.*)?$",
    re.IGNORECASE,
)
WT_PATH_RE = re.compile(r"/([^/]+)/\.?worktrees/[^/]+(?:/.*)?$", re.IGNORECASE)
TASK_DIR_RE = re.compile(r"^t_[0-9a-f]{6,}$", re.IGNORECASE)
WS_WRAPPER_RE = re.compile(r"^(workspaces|worktrees|\.worktrees)$", re.IGNORECASE)
DRIVE_ROOT_RE = re.compile(r"^[a-zA-Z]:/?$")

_CTRL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f\u200b-\u200d\ufeff]+")
_SYSTEM_TAG_BLOCK_RE = re.compile(
    r"<(system|system_message|system-reminder|developer)(?:\s[^>]*)?>[\s\S]{0,4096}?</\1>",
    re.IGNORECASE,
)
_ASYNC_DELEGATION_RE = re.compile(
    r"^\s*\[ASYNC\s+DELEGATION[^\]]*\]\s*:?\s*",
    re.IGNORECASE,
)
_SYSTEM_BRACKET_RE = re.compile(
    r"^\s*\[(?:SYSTEM|INTERNAL|AUTO|HOOK)\s+[^\]]*\]\s*:?\s*",
    re.IGNORECASE,
)
_AT_FILE_RE = re.compile(r"@file:([^\s,;]+)", re.IGNORECASE)
_HERMES_ATTACH_PATH_RE = re.compile(
    r"(?:^|(?<=[\s,;]))[^\s,;]*\.hermes/attachments/([^\s,;]+)",
    re.IGNORECASE,
)
_HOME_SENTINEL_SUFFIX_RE = re.compile(r"\s*\((?:~home|~tmp|~hermes|~profile:[^)]+)\)\s*$", re.IGNORECASE)


def safe_float(val: Any, default: float = 0.0) -> float:
    """Parse finite float; returns ``default`` on NaN, Inf, None, or invalid types."""
    if isinstance(val, bool):
        return default
    try:
        n = float(val)
        return n if math.isfinite(n) else default
    except (TypeError, ValueError):
        return default


def safe_int(val: Any, default: int = 0) -> int:
    """Parse finite int without float precision loss for large ints."""
    if isinstance(val, bool):
        return default
    if isinstance(val, int):
        return val
    if isinstance(val, str):
        s = val.strip()
        if not s:
            return default
        try:
            return int(s)
        except ValueError:
            pass
    try:
        n = float(val)
        return int(round(n)) if math.isfinite(n) else default
    except (TypeError, ValueError):
        return default


_PROFILE_SUFFIX_RE = re.compile(r"^(.*)/profiles/([^/]+)$")


def _get_runtime_hermes_home() -> Path:
    """Resolve the active context-local Hermes home via ``hermes_constants.get_hermes_home()``.

    On multi-profile Hermes gateways, ``get_hermes_home()`` reads the active
    request/hook context-local override rather than the process-wide launch
    ``HERMES_HOME`` env var. Falls back to ``HERMES_HOME`` or ``~/.hermes``
    only when running outside a Hermes host process.
    """
    try:
        from hermes_constants import get_hermes_home  # type: ignore[import-not-found]

        home = get_hermes_home()
        if home:
            return Path(home).expanduser()
    except Exception:
        pass
    raw = os.getenv("HERMES_HOME", "").strip()
    if raw:
        return Path(raw).expanduser()
    return Path.home() / ".hermes"


def resolve_active_profile_home(hermes_home: Optional[str | Path] = None) -> Path:
    """Resolve the active Hermes profile directory WITHOUT unwrapping ``/profiles/<name>``."""
    explicit = str(hermes_home or "").strip()
    if explicit:
        return Path(explicit).expanduser()
    return _get_runtime_hermes_home()


def canonical_profile_name_for_dir(dir_name: str) -> str:
    """Bijective canonical identity for a directory under ``<root>/profiles/<dir_name>``.

    Preserves exact directory names (including whitespace and case) while escaping
    ``default`` (reserved for root ``~/.hermes``) and any name starting with ``profile:``
    so no filesystem directory name can ever collide with root or another profile.
    """
    name = str(dir_name or "")
    if not name:
        return "default"
    if name == "default" or name.startswith("profile:"):
        return f"profile:{name}"
    return name


def detect_active_profile_name(hermes_home: Optional[str | Path] = None) -> str:
    """Return the active Hermes profile name (``default`` for root ``~/.hermes``)."""
    active = resolve_active_profile_home(hermes_home)
    clean = str(active).replace("\\", "/").rstrip("/")
    m = _PROFILE_SUFFIX_RE.match(clean)
    if m and m.group(2):
        return canonical_profile_name_for_dir(m.group(2))
    return "default"


def resolve_hermes_root(hermes_home: Optional[str | Path] = None) -> Path:
    """Resolve the root Hermes directory (``~/.hermes``), unwrapping ``/profiles/<name>``.

    Used ONLY when the operator explicitly opts into cross-profile analytics
    (``include_all_profiles: true``).
    """
    active = resolve_active_profile_home(hermes_home)
    clean = str(active).replace("\\", "/").rstrip("/")
    m = _PROFILE_SUFFIX_RE.match(clean)
    if m and m.group(1):
        return Path(m.group(1)).expanduser()
    return active


def resolve_data_dir(
    data_dir: Optional[str | Path] = None,
    hermes_home: Optional[str | Path] = None,
) -> Path:
    """Resolve per-profile persistent storage for pricing.json, settings.json & runtime.db.

    Defaults to ``<active_profile_home>/agent-monitor`` resolved dynamically via
    ``hermes_constants.get_hermes_home()`` so settings, pricing, audit logs,
    and approval decisions remain strictly isolated to the active profile.
    Priority matches ``config.py``: ``AGENT_MONITOR_DATA_DIR`` env > ``data_dir`` > default.
    """
    env_dir = os.getenv("AGENT_MONITOR_DATA_DIR", "").strip()
    if env_dir:
        return Path(env_dir).expanduser()
    explicit = str(data_dir or "").strip()
    if explicit:
        return Path(explicit).expanduser()
    return resolve_active_profile_home(hermes_home) / "agent-monitor"


def clean_posix_path(raw_path: Any = "") -> str:
    return str(raw_path or "").strip().replace("\\", "/").rstrip("/")


def canonicalize_kebab(raw: Any, max_len: int = 48) -> str:
    s = str(raw or "").strip()
    if not s:
        return ""
    if s.startswith("~"):
        return s.lower()[:max_len]
    kebab = CAMEL_1_RE.sub(r"\1-\2", s)
    kebab = CAMEL_2_RE.sub(r"\1-\2", kebab)
    kebab = SEP_RE.sub("-", kebab)
    kebab = DASH_RE.sub("-", kebab).strip("-").lower()
    return (kebab or "")[:max_len]


def is_non_project_path(clean: str) -> bool:
    if not clean or clean == "/" or DRIVE_ROOT_RE.match(clean):
        return True
    if TMP_PATH_RE.search(clean):
        return True
    if HOME_PATH_RE.search(clean):
        return True
    if PROJ_ROOT_RE.search(clean):
        return True
    if HERMES_DIR_RE.search(clean):
        return True
    return False


def normalize_workspace(raw_path: Any = "", fallback: Any = "default") -> str:
    """Normalize a raw filesystem path into a compact canonical workspace tag."""
    raw = str(raw_path or "").strip()
    fb = canonicalize_kebab(fallback or "default", max_len=32) or "default"
    if not raw or raw in ("/", "\\"):
        return fb

    clean = clean_posix_path(raw)
    if not clean or clean == "/":
        return fb

    if TMP_PATH_RE.search(clean):
        return "~tmp"
    if HOME_PATH_RE.search(clean):
        return "~home"

    km = KANBAN_WS_RE.search(clean)
    if km:
        return canonicalize_kebab(km.group(1), max_len=32) or fb

    pm_prof = HERMES_PROFILE_RE.search(clean)
    if pm_prof:
        return f"~profile:{pm_prof.group(1).lower()}"
    if HERMES_DIR_RE.search(clean):
        return "~hermes"

    wt_m = WT_PATH_RE.search(clean)
    if wt_m:
        return canonicalize_kebab(wt_m.group(1), max_len=32) or fb

    proj_m = PROJ_PATH_RE.search(clean)
    if proj_m:
        return canonicalize_kebab(proj_m.group(1), max_len=32) or fb

    parts = [p for p in clean.split("/") if p and not re.fullmatch(r"[a-zA-Z]:", p)]
    while len(parts) > 1 and TASK_DIR_RE.match(parts[-1]):
        parts.pop()
        if len(parts) > 1 and WS_WRAPPER_RE.match(parts[-1]):
            parts.pop()

    base = parts[-1] if parts else clean
    return canonicalize_kebab(base, max_len=32) or fb


def _friendly_workspace_label(workspace: str) -> str:
    ws = str(workspace or "").strip()
    if not ws or ws.startswith("~") or ws.lower() in ("default", "unknown"):
        return ""
    return ws


def sanitize_session_title(
    raw_title: Any,
    *,
    profile: str = "default",
    workspace: str = "",
    channel: str = "",
    limit: int = 100,
) -> str:
    """Clean raw Hermes session titles for operator display (no internal noise or raw sentinels)."""
    text = str(raw_title or "")[:4096]
    if "<" in text and "</" in text:
        text = _SYSTEM_TAG_BLOCK_RE.sub(" ", text)
    text = _CTRL_CHARS_RE.sub(" ", text)
    text = " ".join(text.split()).strip()

    was_async = False
    if text and _ASYNC_DELEGATION_RE.match(text):
        was_async = True
        text = _ASYNC_DELEGATION_RE.sub("", text).strip()

    if text:
        text = _SYSTEM_BRACKET_RE.sub("", text).strip()

    if text:
        def _replace_at_file(m: re.Match[str]) -> str:
            fpath = m.group(1).replace("\\", "/")
            fname = fpath.rsplit("/", 1)[-1] or fpath
            return f"Attachment: {fname}"

        text = _AT_FILE_RE.sub(_replace_at_file, text)
        text = _HERMES_ATTACH_PATH_RE.sub(lambda m: m.group(1).rsplit("/", 1)[-1], text)
        text = _HOME_SENTINEL_SUFFIX_RE.sub("", text)
        text = " ".join(text.split()).strip(" -·:")

    if not text:
        if was_async:
            text = "Async delegation batch"
        else:
            ws_label = _friendly_workspace_label(workspace)
            prof = str(profile or "default").strip()
            ch = str(channel or "").strip().lower()
            if ws_label:
                text = f"{prof} · {ws_label}" if prof and prof != "default" else f"Hermes · {ws_label}"
            elif ch and ch not in ("local", "unknown"):
                text = f"{prof} · {ch}" if prof and prof != "default" else f"Hermes · {ch}"
            elif prof and prof != "default":
                text = f"Hermes · {prof}"
            else:
                text = "Hermes session"

    return text if len(text) <= limit else text[: limit - 1] + "…"
