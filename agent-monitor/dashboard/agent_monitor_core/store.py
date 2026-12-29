"""Source-of-Truth telemetry & cost query facade for Hermes Agent Monitor.

Delegates analytics pipelines to focused flat submodules (``analytics_common``,
``cost_analytics``, ``kanban_analytics``, ``hud_analytics``) while preserving
every public method signature, lock/cache coordination, and lifecycle cleanup.
"""
from __future__ import annotations

import socket
import threading
import time
import weakref
from collections import OrderedDict
from pathlib import Path
from typing import Any, Optional

from .analytics_common import (
    DEFAULT_CONNECTORS,
    HEATMAP_COLS,
    MAX_ANALYTICS_CACHE as _MAX_ANALYTICS_CACHE,
    MAX_HUD_CACHE as _MAX_HUD_CACHE,
    MAX_QUERY_CACHE as _MAX_QUERY_CACHE,
    MAX_SESSION_BADGE_CACHE as _MAX_SESSION_BADGE_CACHE,
    SERIES_POINTS,
    compute_cache_hit_pct,
    compute_z_risk as _compute_z_risk,
    filter_time_bucket as _filter_time_bucket,
    filter_usage as _filter_usage_fn,
    now_ms as _now_ms,
    parse_time_range,
    resolve_filters as _resolve_filters_fn,
)
from .cost_analytics import (
    build_profile_rows as _build_profile_rows_fn,
    get_cost_summary as _get_cost_summary,
    get_facets as _get_facets,
    get_pricing_usage_stats as _get_pricing_usage_stats,
    get_profile_costs as _get_profile_costs,
    get_project_costs as _get_project_costs,
    get_session_costs as _get_session_costs,
    get_session_detail as _get_session_detail,
)
from .diagnostics_analytics import (
    get_cost_diagnostics as _get_cost_diagnostics,
    get_workflow_detail as _get_workflow_detail,
    get_workflows as _get_workflows,
)
from .hud_analytics import (
    get_live_pulse as _get_live_pulse,
    get_session_row_badges as _get_session_row_badges,
    query_hud as _query_hud,
)
from .kanban_analytics import (
    build_session_cost_graph as _build_session_cost_graph_fn,
    compute_kanban_chains_full as _compute_kanban_chains_full_fn,
    get_kanban_card_badges as _get_kanban_card_badges,
    get_kanban_chain_costs as _get_kanban_chain_costs,
)
from .kanban_evidence import KanbanEvidenceReader
from .paths import detect_active_profile_name, resolve_active_profile_home
from .pricing import PricingEngine
from .raw_reader import RawHermesReader
from .runtime_state import RuntimeStateStore


def _close_runtime_safe(rt: RuntimeStateStore) -> None:
    try:
        rt.close()
    except Exception:
        pass


class TelemetryStore:
    """Unified read-only Hermes analytics engine + lightweight runtime control plane."""

    def __init__(
        self,
        data_dir: str | Path,
        *,
        hermes_home: Optional[str | Path] = None,
        include_all_profiles: bool = False,
    ) -> None:
        self.data_dir = Path(data_dir).expanduser()
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.hermes_home = (
            Path(hermes_home).expanduser() if hermes_home else resolve_active_profile_home()
        )
        self.active_profile = detect_active_profile_name(self.hermes_home)
        self.include_all_profiles = bool(include_all_profiles)
        self.started_at = _now_ms()
        self._lock = threading.RLock()
        self._query_cache: OrderedDict[tuple[Any, ...], Any] = OrderedDict()
        self._analytics_cache: OrderedDict[tuple[Any, ...], Any] = OrderedDict()
        self._ledger_cache: OrderedDict[tuple[Any, ...], Any] = OrderedDict()
        self._hud_cache: OrderedDict[tuple[Any, ...], dict[str, Any]] = OrderedDict()
        self._session_badge_cache: OrderedDict[int, tuple[Any, dict[str, Any]]] = OrderedDict()
        self.host_info = {"hostname": socket.gethostname()}

        self.pricing = PricingEngine(self.data_dir)
        self.runtime = RuntimeStateStore(self.data_dir)
        self._runtime_finalizer = weakref.finalize(self, _close_runtime_safe, self.runtime)
        self.db_path = self.runtime.db_path
        self.reader = RawHermesReader(self.hermes_home, self.pricing)
        self.evidence_reader = KanbanEvidenceReader(self.hermes_home)

    def close(self) -> None:
        self._runtime_finalizer()

    def clear_cache(self) -> None:
        with self._lock:
            self._query_cache.clear()
            self._analytics_cache.clear()
            self._ledger_cache.clear()
            self._hud_cache.clear()
            self._session_badge_cache.clear()
            self.reader.invalidate()
            self.evidence_reader.invalidate()

    def _lru_get(self, cache: OrderedDict[tuple[Any, ...], Any], key: tuple[Any, ...]) -> Any:
        with self._lock:
            val = cache.get(key)
            if val is not None:
                cache.move_to_end(key)
            return val

    def _lru_put(
        self,
        cache: OrderedDict[tuple[Any, ...], Any],
        key: tuple[Any, ...],
        val: Any,
        max_size: int,
    ) -> None:
        with self._lock:
            cache[key] = val
            cache.move_to_end(key)
            while len(cache) > max_size:
                cache.popitem(last=False)

    @staticmethod
    def _filter_time_bucket(filters: dict[str, Any], step_sec: int = 2) -> tuple[Any, ...]:
        return _filter_time_bucket(filters, step_sec=step_sec)

    @staticmethod
    def _resolve_filters(
        raw_filters: Optional[dict[str, Any]],
        default_range: str,
        bounds: Optional[dict[str, Any]],
    ) -> dict[str, Any]:
        return _resolve_filters_fn(raw_filters, default_range, bounds)

    @staticmethod
    def _filter_usage(records: list[dict[str, Any]], f: dict[str, Any]) -> list[dict[str, Any]]:
        return _filter_usage_fn(records, f)

    def _build_session_cost_graph(
        self,
        snap: dict[str, Any],
        filtered_usage: list[dict[str, Any]],
    ) -> dict[str, Any]:
        return _build_session_cost_graph_fn(snap, filtered_usage)

    def _build_profile_rows(
        self,
        snap: dict[str, Any],
        filtered_usage: list[dict[str, Any]],
    ) -> list[dict[str, Any]]:
        return _build_profile_rows_fn(snap, filtered_usage)

    def _compute_kanban_chains_full(
        self,
        snap: dict[str, Any],
        filters: dict[str, Any],
        *,
        project_aliases: Optional[dict[str, str]] = None,
    ) -> dict[str, Any]:
        return _compute_kanban_chains_full_fn(self, snap, filters, project_aliases=project_aliases)

    def _get_snapshot(
        self,
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
        include_all_profiles: Optional[bool] = None,
    ) -> dict[str, Any]:
        inc_all = self.include_all_profiles if include_all_profiles is None else bool(include_all_profiles)
        return self.reader.get_snapshot(
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
            include_all_profiles=inc_all,
        )

    def refresh_sources(
        self,
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
        include_all_profiles: Optional[bool] = None,
        force_full: bool = True,
    ) -> dict[str, Any]:
        t0 = time.perf_counter()
        if force_full:
            self.clear_cache()
        snap = self._get_snapshot(
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
            include_all_profiles=include_all_profiles,
        )
        diag = snap["diagnostics"]
        total_api_calls = sum(r["apiCalls"] for r in snap["usageRecords"])
        return {
            "ok": True,
            "mode": "direct-raw-readonly",
            "durationMs": round((time.perf_counter() - t0) * 1000.0, 2),
            "profiles": diag["profiles"],
            "importedTasks": diag["usageRecordCount"],
            "importedApiCalls": total_api_calls,
            "kanbanTasks": len(snap["kanbanTasks"]),
            "diagnostics": diag,
        }

    def get_diagnostics(
        self,
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
        include_all_profiles: Optional[bool] = None,
    ) -> dict[str, Any]:
        snap = self._get_snapshot(
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
            include_all_profiles=include_all_profiles,
        )
        return {
            "storageMode": "direct-raw-readonly",
            "activeProfile": self.active_profile,
            "includeAllProfiles": bool(
                self.include_all_profiles if include_all_profiles is None else include_all_profiles
            ),
            "rawSources": snap["diagnostics"],
            "runtimeStore": self.runtime.stats(),
            "pricingPath": str(self.pricing.file_path),
        }

    def decide_approval(self, task_id: str, decision: str, note: str = "") -> Optional[dict[str, Any]]:
        rec = self.runtime.decide_approval(
            task_id,
            decision,
            note,
            expected_profile=self.active_profile,
        )
        with self._lock:
            self._query_cache.clear()
            self._analytics_cache.clear()
            self._hud_cache.clear()
            self._session_badge_cache.clear()
        return rec

    def prune_old_records(self, retention_days: int = 90) -> dict[str, Any]:
        pruned = self.runtime.prune_old_records(retention_days)
        return {"ok": True, "pruned": pruned}

    def get_pricing_usage_stats(
        self,
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
        include_all_profiles: Optional[bool] = None,
    ) -> dict[str, Any]:
        return _get_pricing_usage_stats(
            self,
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
            include_all_profiles=include_all_profiles,
        )

    def recalculate_all_costs(
        self,
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
        include_all_profiles: Optional[bool] = None,
    ) -> dict[str, Any]:
        t0 = time.perf_counter()
        self.clear_cache()
        snap = self._get_snapshot(
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
            include_all_profiles=include_all_profiles,
        )
        records = snap["usageRecords"]
        total_cost = sum(r["costUsd"] for r in records)
        total_sav = sum(r["cacheSavingsUsd"] for r in records)
        unmatched = sum(1 for r in records if not r.get("pricingMatched", True))
        return {
            "ok": True,
            "updated": len(records),
            "unmatched": unmatched,
            "durationMs": round((time.perf_counter() - t0) * 1000.0, 2),
            "totalCostUsd": round(total_cost, 4),
            "totalCacheSavingsUsd": round(total_sav, 4),
        }

    def get_facets(
        self,
        params: Optional[dict[str, Any]] = None,
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
        include_all_profiles: Optional[bool] = None,
    ) -> dict[str, Any]:
        return _get_facets(
            self,
            params,
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
            include_all_profiles=include_all_profiles,
        )

    def get_session_detail(
        self,
        session_id: str,
        *,
        profile: Optional[str] = None,
        raw_filters: Optional[dict[str, Any]] = None,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
        include_all_profiles: Optional[bool] = None,
    ) -> Optional[dict[str, Any]]:
        return _get_session_detail(
            self,
            session_id,
            profile=profile,
            raw_filters=raw_filters,
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
            include_all_profiles=include_all_profiles,
        )

    def get_cost_summary(
        self,
        raw_filters: Optional[dict[str, Any]] = None,
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
        include_all_profiles: Optional[bool] = None,
    ) -> dict[str, Any]:
        return _get_cost_summary(
            self,
            raw_filters,
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
            include_all_profiles=include_all_profiles,
        )

    def get_profile_costs(
        self,
        raw_filters: Optional[dict[str, Any]] = None,
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
        include_all_profiles: Optional[bool] = None,
    ) -> dict[str, Any]:
        return _get_profile_costs(
            self,
            raw_filters,
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
            include_all_profiles=include_all_profiles,
        )

    def get_kanban_chain_costs(
        self,
        raw_filters: Optional[dict[str, Any]] = None,
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
        include_all_profiles: Optional[bool] = None,
    ) -> dict[str, Any]:
        return _get_kanban_chain_costs(
            self,
            raw_filters,
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
            include_all_profiles=include_all_profiles,
        )

    def get_project_costs(
        self,
        raw_filters: Optional[dict[str, Any]] = None,
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
        include_all_profiles: Optional[bool] = None,
    ) -> dict[str, Any]:
        return _get_project_costs(
            self,
            raw_filters,
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
            include_all_profiles=include_all_profiles,
        )

    def get_session_costs(
        self,
        raw_filters: Optional[dict[str, Any]] = None,
        *,
        hint: str = "",
        exclude_cron: bool = False,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
        include_all_profiles: Optional[bool] = None,
    ) -> dict[str, Any]:
        return _get_session_costs(
            self,
            raw_filters,
            hint=hint,
            exclude_cron=exclude_cron,
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
            include_all_profiles=include_all_profiles,
        )

    def get_cost_diagnostics(
        self,
        raw_filters: Optional[dict[str, Any]] = None,
        *,
        exclude_cron: bool = False,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
        include_all_profiles: Optional[bool] = None,
    ) -> dict[str, Any]:
        return _get_cost_diagnostics(
            self,
            raw_filters,
            exclude_cron=exclude_cron,
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
            include_all_profiles=include_all_profiles,
        )

    def get_workflows(
        self,
        raw_filters: Optional[dict[str, Any]] = None,
        *,
        sort: str = "rework",
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
        include_all_profiles: Optional[bool] = None,
    ) -> dict[str, Any]:
        return _get_workflows(
            self,
            raw_filters,
            sort=sort,
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
            include_all_profiles=include_all_profiles,
        )

    def get_workflow_detail(
        self,
        *,
        source_key: str,
        board: str,
        task_id: str,
        raw_filters: Optional[dict[str, Any]] = None,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
        include_all_profiles: Optional[bool] = None,
    ) -> Optional[dict[str, Any]]:
        return _get_workflow_detail(
            self,
            source_key=source_key,
            board=board,
            task_id=task_id,
            raw_filters=raw_filters,
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
            include_all_profiles=include_all_profiles,
        )

    def query(
        self,
        raw_filters: Optional[dict[str, Any]] = None,
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
        include_all_profiles: Optional[bool] = None,
    ) -> dict[str, Any]:
        return _query_hud(
            self,
            raw_filters,
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
            include_all_profiles=include_all_profiles,
        )

    def get_live_pulse(
        self,
        session_id: str = "",
        *,
        tz_offset_min: Optional[int] = None,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
        include_all_profiles: Optional[bool] = None,
    ) -> dict[str, Any]:
        return _get_live_pulse(
            self,
            session_id,
            tz_offset_min=tz_offset_min,
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
            include_all_profiles=include_all_profiles,
        )

    def get_kanban_card_badges(
        self,
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
        include_all_profiles: Optional[bool] = None,
    ) -> dict[str, Any]:
        return _get_kanban_card_badges(
            self,
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
            include_all_profiles=include_all_profiles,
        )

    def get_session_row_badges(
        self,
        limit: int = 200,
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
        include_all_profiles: Optional[bool] = None,
    ) -> dict[str, Any]:
        return _get_session_row_badges(
            self,
            limit,
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
            include_all_profiles=include_all_profiles,
        )
