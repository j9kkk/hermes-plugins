"""Self-contained embedded Python backend for the Hermes Agent Monitor plugin.

Provides a zero-dependency SQLite (WAL) telemetry store, official model pricing
engine, cross-profile Hermes project registry, and idempotent Hermes history &
Kanban board importers so the plugin works out-of-the-box after Git install
without running any external server process.
"""
from __future__ import annotations

import os
import re
from pathlib import Path
from typing import Optional

from .config import DEFAULT_PLUGIN_CONFIG, load_effective_config
from .events import emit_plugin_event
from .pricing import DEFAULT_PRICING_CONFIG, PricingEngine, canonicalize_model
from .projects import (
    ProjectRegistry,
    canonicalize_project_key,
    extract_project_from_git_root,
    extract_project_from_path,
    load_hermes_project_registry,
)
from .store import (
    TelemetryStore,
    normalize_connector,
    normalize_provider,
    normalize_workspace,
    parse_time_range,
)
from .importers import (
    import_hermes_history,
    import_kanban_boards,
    sync_all_hermes_data,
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
    """Resolve persistent storage directory for embedded telemetry.db & pricing.json."""
    explicit = (data_dir or os.getenv("AGENT_MONITOR_DATA_DIR") or "").strip()
    if explicit:
        return Path(explicit).expanduser()
    return resolve_hermes_root(hermes_home) / "agent-monitor"


__all__ = [
    "DEFAULT_PLUGIN_CONFIG",
    "DEFAULT_PRICING_CONFIG",
    "PricingEngine",
    "ProjectRegistry",
    "TelemetryStore",
    "canonicalize_model",
    "canonicalize_project_key",
    "emit_plugin_event",
    "extract_project_from_git_root",
    "extract_project_from_path",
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
    "sync_all_hermes_data",
]
