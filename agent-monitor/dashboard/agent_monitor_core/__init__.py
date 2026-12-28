"""Self-contained embedded Python backend for the Hermes Agent Monitor plugin.

Reads Hermes's native SQLite databases (``state.db``, ``projects.db``,
``kanban.db``) strictly in read-only mode as the single source of truth for
all telemetry and cost analytics, paired with a tiny runtime control-plane
store (``runtime.db``) for cross-process command approvals and live traces.

Uses PEP 562 lazy ``__getattr__`` exports so CLI hook startup only imports
lightweight modules (``paths``, ``config``, ``events``, ``runtime_state``)
until dashboard analytics or pricing-sync symbols are actually accessed.
"""
from __future__ import annotations

import importlib
from typing import Any

_EXPORT_MAP: dict[str, tuple[str, str]] = {
    # config
    "DEFAULT_HIGH_RISK_PATTERNS": ("config", "DEFAULT_HIGH_RISK_PATTERNS"),
    "DEFAULT_PLUGIN_CONFIG": ("config", "DEFAULT_PLUGIN_CONFIG"),
    "get_env_overrides": ("config", "get_env_overrides"),
    "load_effective_config": ("config", "load_effective_config"),
    "save_user_settings": ("config", "save_user_settings"),
    # diagnostics
    "VALID_SESSION_HINTS": ("diagnostics_analytics", "VALID_SESSION_HINTS"),
    "VALID_WORKFLOW_SORTS": ("diagnostics_analytics", "VALID_WORKFLOW_SORTS"),
    # events
    "emit_plugin_event": ("events", "emit_plugin_event"),
    # paths
    "API_VERSION": ("paths", "API_VERSION"),
    "PLUGIN_VERSION": ("paths", "PLUGIN_VERSION"),
    "detect_active_profile_name": ("paths", "detect_active_profile_name"),
    "normalize_workspace": ("paths", "normalize_workspace"),
    "resolve_active_profile_home": ("paths", "resolve_active_profile_home"),
    "resolve_data_dir": ("paths", "resolve_data_dir"),
    "resolve_hermes_root": ("paths", "resolve_hermes_root"),
    "safe_float": ("paths", "safe_float"),
    "safe_int": ("paths", "safe_int"),
    "sanitize_session_title": ("paths", "sanitize_session_title"),
    # pricing
    "DEFAULT_PRICING_CONFIG": ("pricing", "DEFAULT_PRICING_CONFIG"),
    "PricingEngine": ("pricing", "PricingEngine"),
    "canonicalize_model": ("pricing", "canonicalize_model"),
    "resolve_vendor": ("pricing", "resolve_vendor"),
    # pricing_sync
    "VALID_CATALOG_SOURCES": ("pricing_sync", "VALID_CATALOG_SOURCES"),
    "SyncValidationError": ("pricing_sync", "SyncValidationError"),
    "UpstreamFetchError": ("pricing_sync", "UpstreamFetchError"),
    "compute_catalog_diff": ("pricing_sync", "compute_catalog_diff"),
    "fetch_catalog_source": ("pricing_sync", "fetch_catalog_source"),
    "fetch_live_fx": ("pricing_sync", "fetch_live_fx"),
    "get_local_cache_info": ("pricing_sync", "get_local_cache_info"),
    "lookup_local_cache_suggestions": ("pricing_sync", "lookup_local_cache_suggestions"),
    # projects
    "ProjectRegistry": ("projects", "ProjectRegistry"),
    "canonicalize_project_key": ("projects", "canonicalize_project_key"),
    "extract_project_from_git_root": ("projects", "extract_project_from_git_root"),
    "extract_project_from_path": ("projects", "extract_project_from_path"),
    "load_hermes_project_registry": ("projects", "load_hermes_project_registry"),
    # raw_reader
    "RawHermesReader": ("raw_reader", "RawHermesReader"),
    # runtime_state
    "CANONICAL_CONNECTORS": ("runtime_state", "CANONICAL_CONNECTORS"),
    "RuntimeStateStore": ("runtime_state", "RuntimeStateStore"),
    "classify_connector": ("runtime_state", "classify_connector"),
    # store
    "TelemetryStore": ("store", "TelemetryStore"),
    "parse_time_range": ("store", "parse_time_range"),
}

__all__ = sorted(_EXPORT_MAP.keys())


def __getattr__(name: str) -> Any:
    target = _EXPORT_MAP.get(name)
    if target is None:
        raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
    submod_name, attr_name = target
    submod = importlib.import_module(f".{submod_name}", __name__)
    val = getattr(submod, attr_name)
    globals()[name] = val
    return val


def __dir__() -> list[str]:
    return sorted(set(globals().keys()) | set(__all__))
