"""Self-contained embedded Python backend for the Hermes Agent Monitor plugin.

Reads Hermes's native SQLite databases (``state.db``, ``projects.db``,
``kanban.db``) strictly in read-only mode as the single source of truth for
all telemetry and cost analytics, paired with a tiny runtime control-plane
store (``runtime.db``) for cross-process command approvals and live traces.
"""
from __future__ import annotations

import os
import re
from pathlib import Path
from typing import Optional

from .config import (
    DEFAULT_HIGH_RISK_PATTERNS,
    DEFAULT_PLUGIN_CONFIG,
    get_env_overrides,
    load_effective_config,
    save_user_settings,
)
from .events import emit_plugin_event
from .importers import (
    compute_source_fingerprint,
    import_hermes_history,
    import_kanban_boards,
    sync_all_hermes_data,
)
from .pricing import DEFAULT_PRICING_CONFIG, PricingEngine, canonicalize_model, resolve_vendor
from .projects import (
    ProjectRegistry,
    canonicalize_project_key,
    extract_project_from_git_root,
    extract_project_from_path,
    load_hermes_project_registry,
)
from .raw_reader import RawHermesReader, normalize_workspace
from .runtime_state import RuntimeStateStore, classify_connector
from .store import (
    TelemetryStore,
    normalize_connector,
    normalize_provider,
    parse_time_range,
)


def resolve_hermes_root(hermes_home: Optional[str] = None) -> Path:
    """Resolve the root Hermes directory (~/.hermes), unwrapping /profiles/<name>."""
    raw = (hermes_home or os.getenv("HERMES_HOME") or "").strip()
    if raw:
        clean = raw.replace("\\", "/").rstrip("/")
        m = re.match(r"^(.*)/profiles/[^/]+$", clean)
        if m and m.group(1):
            return Path(m.group(1)).expanduser()
        return Path(raw).expanduser()
    return Path.home() / ".hermes"


def resolve_data_dir(
    data_dir: Optional[str] = None,
    hermes_home: Optional[str] = None,
) -> Path:
    """Resolve persistent storage directory for pricing.json, settings.json & runtime.db."""
    explicit = (data_dir or os.getenv("AGENT_MONITOR_DATA_DIR") or "").strip()
    if explicit:
        return Path(explicit).expanduser()
    return resolve_hermes_root(hermes_home) / "agent-monitor"


__all__ = [
    "DEFAULT_HIGH_RISK_PATTERNS",
    "DEFAULT_PLUGIN_CONFIG",
    "DEFAULT_PRICING_CONFIG",
    "PricingEngine",
    "ProjectRegistry",
    "RawHermesReader",
    "RuntimeStateStore",
    "TelemetryStore",
    "canonicalize_model",
    "canonicalize_project_key",
    "classify_connector",
    "compute_source_fingerprint",
    "emit_plugin_event",
    "extract_project_from_git_root",
    "extract_project_from_path",
    "get_env_overrides",
    "import_hermes_history",
    "import_kanban_boards",
    "load_effective_config",
    "load_hermes_project_registry",
    "normalize_connector",
    "normalize_provider",
    "normalize_workspace",
    "parse_time_range",
    "resolve_data_dir",
    "resolve_hermes_root",
    "resolve_vendor",
    "save_user_settings",
    "sync_all_hermes_data",
]
