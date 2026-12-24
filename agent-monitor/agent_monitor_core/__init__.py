"""Self-contained embedded Python backend for the Hermes Agent Monitor plugin.

Reads Hermes's native SQLite databases (``state.db``, ``projects.db``,
``kanban.db``) strictly in read-only mode as the single source of truth for
all telemetry and cost analytics, paired with a tiny runtime control-plane
store (``runtime.db``) for cross-process command approvals and live traces.
"""
from __future__ import annotations

from .config import (
    DEFAULT_HIGH_RISK_PATTERNS,
    DEFAULT_PLUGIN_CONFIG,
    get_env_overrides,
    load_effective_config,
    save_user_settings,
)
from .events import emit_plugin_event
from .paths import (
    API_VERSION,
    PLUGIN_VERSION,
    normalize_workspace,
    resolve_data_dir,
    resolve_hermes_root,
    safe_float,
    safe_int,
    sanitize_session_title,
)
from .pricing import DEFAULT_PRICING_CONFIG, PricingEngine, canonicalize_model, resolve_vendor
from .projects import (
    ProjectRegistry,
    canonicalize_project_key,
    extract_project_from_git_root,
    extract_project_from_path,
    load_hermes_project_registry,
)
from .raw_reader import RawHermesReader
from .runtime_state import CANONICAL_CONNECTORS, RuntimeStateStore, classify_connector
from .store import TelemetryStore, parse_time_range

__all__ = [
    "API_VERSION",
    "CANONICAL_CONNECTORS",
    "DEFAULT_HIGH_RISK_PATTERNS",
    "DEFAULT_PLUGIN_CONFIG",
    "DEFAULT_PRICING_CONFIG",
    "PLUGIN_VERSION",
    "PricingEngine",
    "ProjectRegistry",
    "RawHermesReader",
    "RuntimeStateStore",
    "TelemetryStore",
    "canonicalize_model",
    "canonicalize_project_key",
    "classify_connector",
    "emit_plugin_event",
    "extract_project_from_git_root",
    "extract_project_from_path",
    "get_env_overrides",
    "load_effective_config",
    "load_hermes_project_registry",
    "normalize_workspace",
    "parse_time_range",
    "resolve_data_dir",
    "resolve_hermes_root",
    "resolve_vendor",
    "safe_float",
    "safe_int",
    "sanitize_session_title",
    "save_user_settings",
]
