"""Source-of-Truth telemetry & cost query engine for Hermes Agent Monitor.

Zero historical data duplication:
  - All sessions, token usage, models, providers, projects, and Kanban chains
    are queried directly from Hermes's own SQLite DBs via ``RawHermesReader``
    (strictly ``?mode=ro`` with per-file stat caching).
  - All costs and original model vendors are evaluated dynamically against
    ``PricingEngine`` (``pricing.json``) — zero DB migrations or rewrites.
  - Only ephemeral cross-process control-plane data (``gate`` approvals, live
    Decision Traces, Command Guard sandbox audit logs, and real observed hook
    latencies) is persisted in the tiny ``RuntimeStateStore`` (``runtime.db``).
"""
from __future__ import annotations

import math
import re
import socket
import threading
import time
from collections import OrderedDict, deque
from datetime import datetime
from pathlib import Path
from typing import Any, Optional

from .paths import API_VERSION, PLUGIN_VERSION, resolve_hermes_root, safe_float, safe_int
from .pricing import PricingEngine
from .projects import canonicalize_project_key
from .raw_reader import RawHermesReader
from .runtime_state import CANONICAL_CONNECTORS, RuntimeStateStore

DEFAULT_CONNECTORS: tuple[str, ...] = ("SHELL", "FILES", "GITHUB", "WEB", "MEMORY", "KANBAN", "DELEGATE")
HEATMAP_COLS = 18
SERIES_POINTS = 36
_MAX_HUD_CACHE = 32
_MAX_SESSION_BADGE_CACHE = 8

_KANBAN_TASK_WS_RE = re.compile(r"/kanban/boards/([^/]+)/workspaces/(t_[0-9a-f]+)", re.IGNORECASE)


def _now_ms() -> int:
    return int(time.time() * 1000)


def _compute_z_risk(total_calls: int, asked_count: int, blocked_count: int) -> float:
    """Normalized [0.00, 0.99] risk score: 0.00 when idle/clean, >= 0.55 when ask/block share is high."""
    if total_calls <= 0 and asked_count <= 0 and blocked_count <= 0:
        return 0.0
    events = max(1, total_calls + asked_count + blocked_count)
    ask_ratio = asked_count / events
    block_ratio = blocked_count / events
    return round(min(0.99, ask_ratio * 0.75 + block_ratio * 1.25), 2)


def parse_time_range(
    range_name: Any = "live",
    from_param: Any = None,
    to_param: Any = None,
    db_bounds: Optional[dict[str, Any]] = None,
) -> dict[str, Any]:
    now = _now_ms()
    parsed_from = safe_float(from_param, float("nan")) if from_param not in (None, "") else float("nan")
    parsed_to = safe_float(to_param, float("nan")) if to_param not in (None, "") else float("nan")

    if math.isfinite(parsed_from) and math.isfinite(parsed_to) and parsed_to > parsed_from:
        return {
            "mode": "history",
            "range": "custom",
            "from": int(parsed_from),
            "to": int(parsed_to),
        }

    r = str(range_name or "live").lower()
    durations = {
        "live": 15 * 60_000,
        "15m": 15 * 60_000,
        "1h": 60 * 60_000,
        "6h": 6 * 60 * 60_000,
        "24h": 24 * 60 * 60_000,
        "7d": 7 * 24 * 60 * 60_000,
        "30d": 30 * 24 * 60 * 60_000,
    }

    if r == "all":
        min_ts = int(db_bounds["minTs"]) if (db_bounds and db_bounds.get("minTs")) else now - 30 * 24 * 60 * 60_000
        max_ts = max(now, int(db_bounds["maxTs"]) if (db_bounds and db_bounds.get("maxTs")) else now)
        return {
            "mode": "history",
            "range": "all",
            "from": min(min_ts, max_ts - 60_000),
            "to": max_ts,
        }

    dur = durations.get(r, durations["live"])
    return {
        "mode": "live" if r == "live" else "history",
        "range": r if r in durations else "live",
        "from": now - dur,
        "to": now,
    }


class TelemetryStore:
    """Unified read-only Hermes analytics engine + lightweight runtime control plane."""

    def __init__(
        self,
        data_dir: str | Path,
        *,
        hermes_home: Optional[str | Path] = None,
    ) -> None:
        self.data_dir = Path(data_dir).expanduser()
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.hermes_home = Path(hermes_home).expanduser() if hermes_home else resolve_hermes_root()
        self.started_at = _now_ms()
        self._lock = threading.RLock()
        self._query_cache: dict[str, tuple[Any, Any]] = {}
        self._hud_cache: OrderedDict[tuple[Any, ...], dict[str, Any]] = OrderedDict()
        self._session_badge_cache: OrderedDict[int, tuple[Any, dict[str, Any]]] = OrderedDict()
        self.host_info = {"hostname": socket.gethostname()}

        self.pricing = PricingEngine(self.data_dir)
        self.runtime = RuntimeStateStore(self.data_dir)
        self.db_path = self.runtime.db_path
        self.reader = RawHermesReader(self.hermes_home, self.pricing)

    def close(self) -> None:
        self.runtime.close()

    def clear_cache(self) -> None:
        with self._lock:
            self._query_cache.clear()
            self._hud_cache.clear()
            self._session_badge_cache.clear()
            self.reader.invalidate()

    def _get_snapshot(
        self,
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
    ) -> dict[str, Any]:
        return self.reader.get_snapshot(
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
        )

    def refresh_sources(
        self,
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
        force_full: bool = True,
    ) -> dict[str, Any]:
        t0 = time.perf_counter()
        if force_full:
            self.clear_cache()
        snap = self._get_snapshot(
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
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
    ) -> dict[str, Any]:
        snap = self._get_snapshot(
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
        )
        return {
            "storageMode": "direct-raw-readonly",
            "rawSources": snap["diagnostics"],
            "runtimeStore": self.runtime.stats(),
            "pricingPath": str(self.pricing.file_path),
        }

    # -----------------------------------------------------------------------
    # Runtime Control Plane Delegates
    # -----------------------------------------------------------------------
    def decide_approval(self, task_id: str, decision: str, note: str = "") -> Optional[dict[str, Any]]:
        rec = self.runtime.decide_approval(task_id, decision, note)
        with self._lock:
            self._query_cache.clear()
            self._hud_cache.clear()
            self._session_badge_cache.clear()
        return rec

    def prune_old_records(self, retention_days: int = 90) -> dict[str, Any]:
        pruned = self.runtime.prune_old_records(retention_days)
        return {"ok": True, "pruned": pruned}

    def recalculate_all_costs(
        self,
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
    ) -> dict[str, Any]:
        """Pricing is evaluated dynamically from raw DBs — refresh cache with active attribution config."""
        t0 = time.perf_counter()
        self.clear_cache()
        snap = self._get_snapshot(
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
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

    # -----------------------------------------------------------------------
    # Filtering Helpers
    # -----------------------------------------------------------------------
    @staticmethod
    def _resolve_filters(
        raw_filters: Optional[dict[str, Any]],
        default_range: str,
        bounds: Optional[dict[str, Any]],
    ) -> dict[str, Any]:
        rf = raw_filters or {}
        tr = parse_time_range(rf.get("range") or default_range, rf.get("from"), rf.get("to"), bounds)
        return {
            "mode": tr["mode"],
            "range": tr["range"],
            "from": tr["from"],
            "to": tr["to"],
            "workspace": str(rf.get("workspace") or "").strip(),
            "agent": str(rf.get("agent") or "").strip(),
            "provider": str(rf.get("provider") or "").strip().upper(),
            "model": str(rf.get("model") or "").strip(),
            "status": str(rf.get("status") or "").strip().upper(),
            "q": str(rf.get("q") or "").strip(),
            "limit": min(200, max(10, safe_int(rf.get("limit"), 40) if rf.get("limit") not in (None, "") else 40)),
            "offset": max(0, safe_int(rf.get("offset"), 0) if rf.get("offset") not in (None, "") else 0),
        }

    @staticmethod
    def _filter_usage(records: list[dict[str, Any]], f: dict[str, Any]) -> list[dict[str, Any]]:
        t_from = f["from"]
        t_to = f["to"]
        ws = f["workspace"]
        agent = f["agent"]
        prov = f["provider"]
        model = f["model"]
        status = f["status"]
        q = f["q"].lower()

        out: list[dict[str, Any]] = []
        for r in records:
            ts = r["ts"]
            if ts < t_from or ts > t_to:
                continue
            if ws and r["workspace"] != ws and r["project"] != ws:
                continue
            if agent and r["agent"] != agent:
                continue
            if prov and r["provider"].upper() != prov:
                continue
            if model and r["model"] != model and r["canonicalModel"] != model:
                continue
            if status and r["status"].upper() != status:
                continue
            if q:
                hay = f"{r['title']} {r['detail']} {r['model']} {r['canonicalModel']} {r['workspace']} {r['channel']} {r['provider']} {r['id']}".lower()
                if q not in hay:
                    continue
            out.append(r)
        return out

    def _build_session_cost_graph(
        self,
        snap: dict[str, Any],
        filtered_usage: list[dict[str, Any]],
    ) -> dict[str, Any]:
        by_sid_agent: dict[tuple[str, str], dict[str, Any]] = {}
        for r in filtered_usage:
            sid = r["sessionId"]
            if not sid:
                continue
            key = (sid, r["agent"])
            cur = by_sid_agent.get(key)
            if cur is None:
                cur = {
                    "sessionId": sid,
                    "agent": r["agent"],
                    "profile": r["profile"],
                    "workspace": r["workspace"],
                    "title": r["title"],
                    "channel": r["channel"],
                    "firstTs": r["ts"],
                    "lastTs": r["ts"],
                    "apiCalls": 0,
                    "tokens": 0,
                    "inputTokens": 0,
                    "outputTokens": 0,
                    "cacheReadTokens": 0,
                    "cacheWriteTokens": 0,
                    "reasoningTokens": 0,
                    "costUsd": 0.0,
                    "cacheSavingsUsd": 0.0,
                    "modelCosts": {},
                    "models": [],
                    "_modelSet": set(),
                }
                by_sid_agent[key] = cur
            if r["ts"] < cur["firstTs"]:
                cur["firstTs"] = r["ts"]
            if r["ts"] > cur["lastTs"]:
                cur["lastTs"] = r["ts"]
            cur["apiCalls"] += r["apiCalls"]
            cur["tokens"] += r["tokens"]
            cur["inputTokens"] += r["inputTokens"]
            cur["outputTokens"] += r["outputTokens"]
            cur["cacheReadTokens"] += r["cacheReadTokens"]
            cur["cacheWriteTokens"] += r["cacheWriteTokens"]
            cur["reasoningTokens"] += r["reasoningTokens"]
            cur["costUsd"] += r["costUsd"]
            cur["cacheSavingsUsd"] += r["cacheSavingsUsd"]
            m_name = r["canonicalModel"] or r["model"]
            if m_name:
                cur["modelCosts"][m_name] = cur["modelCosts"].get(m_name, 0.0) + r["costUsd"]
                if m_name not in cur["_modelSet"]:
                    cur["_modelSet"].add(m_name)
                    cur["models"].append(m_name)

        by_session_id: dict[str, list[dict[str, Any]]] = {}
        for entry in by_sid_agent.values():
            entry.pop("_modelSet", None)
            by_session_id.setdefault(entry["sessionId"], []).append(entry)

        children_by_parent = snap["childrenByParent"]
        sessions_by_sid = snap["sessionsBySid"]

        def collect_subtree_sids(seed_sids: Any) -> set[str]:
            visited: set[str] = set()
            q: deque[str] = deque()
            for s in seed_sids:
                if s and s not in visited:
                    visited.add(s)
                    q.append(s)
            while q:
                cur = q.popleft()
                for k in children_by_parent.get(cur, ()):
                    if k not in visited:
                        visited.add(k)
                        q.append(k)
            return visited

        return {
            "bySessionId": by_session_id,
            "childrenByParent": children_by_parent,
            "metaBySid": sessions_by_sid,
            "collectSubtreeSids": collect_subtree_sids,
        }

    # -----------------------------------------------------------------------
    # Analytics & Cost Ledger Queries
    # -----------------------------------------------------------------------
    def get_facets(
        self,
        params: Optional[dict[str, Any]] = None,
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
    ) -> dict[str, Any]:
        p = params or {}
        snap = self._get_snapshot(
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
        )
        bounds = snap["bounds"]
        tr = parse_time_range(p.get("range") or "all", p.get("from"), p.get("to"), bounds)
        t_from, t_to = tr["from"], tr["to"]
        proj_meta = snap["projectMetaMap"]

        ws_map: dict[str, dict[str, Any]] = {}
        model_map: dict[tuple[str, str], dict[str, Any]] = {}
        prov_map: dict[str, dict[str, Any]] = {}
        agent_map: dict[str, dict[str, Any]] = {}

        for r in snap["usageRecords"]:
            if r["ts"] < t_from or r["ts"] > t_to:
                continue
            calls = r["apiCalls"]
            tok = r["tokens"]
            cost = r["costUsd"]

            proj = r["project"]
            if proj:
                w = ws_map.setdefault(
                    proj,
                    {
                        "value": proj,
                        "displayName": (proj_meta.get(proj) or {}).get("display_name") or proj,
                        "count": 0,
                        "tokens": 0,
                        "costUsd": 0.0,
                    },
                )
                w["count"] += calls
                w["tokens"] += tok
                w["costUsd"] += cost

            m_key = r["canonicalModel"] or r["model"]
            mk = (m_key, r["provider"])
            m = model_map.setdefault(
                mk,
                {"value": m_key, "provider": r["provider"], "count": 0, "tokens": 0, "costUsd": 0.0},
            )
            m["count"] += calls
            m["tokens"] += tok
            m["costUsd"] += cost

            pr = prov_map.setdefault(
                r["provider"],
                {"value": r["provider"], "count": 0, "tokens": 0, "costUsd": 0.0},
            )
            pr["count"] += calls
            pr["tokens"] += tok
            pr["costUsd"] += cost

            ag = agent_map.setdefault(
                r["agent"],
                {"value": r["agent"], "count": 0, "tokens": 0, "costUsd": 0.0},
            )
            ag["count"] += calls
            ag["tokens"] += tok
            ag["costUsd"] += cost

        def _sort_facets(items: list[dict[str, Any]], cap: int = 80) -> list[dict[str, Any]]:
            for item in items:
                item["costUsd"] = round(item["costUsd"], 4)
            items.sort(key=lambda x: (x["costUsd"], x["tokens"]), reverse=True)
            return items[:cap]

        workspaces = _sort_facets(list(ws_map.values()), 80)
        models = _sort_facets(list(model_map.values()), 80)
        providers = _sort_facets(list(prov_map.values()), 40)
        agents = _sort_facets(list(agent_map.values()), 40)

        return {
            "range": tr,
            "dbTotalTasks": len(snap["usageRecords"]),
            "dbMinTs": bounds.get("minTs"),
            "dbMaxTs": bounds.get("maxTs"),
            "workspaces": workspaces,
            "projects": workspaces,
            "models": models,
            "providers": providers,
            "agents": agents,
        }

    def get_session_detail(
        self,
        session_id: str,
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
    ) -> Optional[dict[str, Any]]:
        if not session_id:
            return None
        snap = self._get_snapshot(
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
        )
        rows = [r for r in snap["usageRecords"] if r["sessionId"] == session_id]
        srec = snap["sessionsBySid"].get(session_id)
        if not rows and srec is None:
            return None

        rows.sort(key=lambda r: r["ts"], reverse=True)
        conn_calls = self.reader.query_session_tools(snap, session_id, limit=80)
        return {
            "sessionId": session_id,
            "totalTaskRows": len(rows),
            "totalApiCalls": sum(r["apiCalls"] for r in rows),
            "totalTokens": sum(r["tokens"] for r in rows),
            "totalInputTokens": sum(r["inputTokens"] for r in rows),
            "totalOutputTokens": sum(r["outputTokens"] for r in rows),
            "totalCacheReadTokens": sum(r["cacheReadTokens"] for r in rows),
            "totalCacheWriteTokens": sum(r["cacheWriteTokens"] for r in rows),
            "totalReasoningTokens": sum(r["reasoningTokens"] for r in rows),
            "totalCostUsd": round(sum(r["costUsd"] for r in rows), 4),
            "totalCacheSavingsUsd": round(sum(r["cacheSavingsUsd"] for r in rows), 4),
            "tasks": rows[:60],
            "connectorCalls": conn_calls,
        }

    def _build_profile_rows(
        self,
        snap: dict[str, Any],
        filtered_usage: list[dict[str, Any]],
    ) -> list[dict[str, Any]]:
        proj_meta = snap["projectMetaMap"]
        by_agent: dict[str, dict[str, Any]] = {}
        model_cost_by_agent: dict[str, dict[str, float]] = {}
        proj_stats_by_agent: dict[str, dict[str, dict[str, Any]]] = {}

        for r in filtered_usage:
            ag = r["agent"]
            cur = by_agent.setdefault(
                ag,
                {
                    "agent": ag,
                    "profile": r["profile"],
                    "sessions": set(),
                    "projects": set(),
                    "apiCalls": 0,
                    "tokens": 0,
                    "cacheReadTokens": 0,
                    "costUsd": 0.0,
                    "cacheSavingsUsd": 0.0,
                    "projectCostUsd": 0.0,
                    "generalCostUsd": 0.0,
                },
            )
            if r["sessionId"]:
                cur["sessions"].add(r["sessionId"])
            if r["project"]:
                cur["projects"].add(r["project"])
                cur["projectCostUsd"] += r["costUsd"]
                ps = proj_stats_by_agent.setdefault(ag, {}).setdefault(
                    r["project"],
                    {
                        "project": r["project"],
                        "displayName": (proj_meta.get(r["project"]) or {}).get("display_name") or r["project"],
                        "costUsd": 0.0,
                        "calls": 0,
                    },
                )
                ps["costUsd"] += r["costUsd"]
                ps["calls"] += r["apiCalls"]
            else:
                cur["generalCostUsd"] += r["costUsd"]
            cur["apiCalls"] += r["apiCalls"]
            cur["tokens"] += r["tokens"]
            cur["cacheReadTokens"] += r["cacheReadTokens"]
            cur["costUsd"] += r["costUsd"]
            cur["cacheSavingsUsd"] += r["cacheSavingsUsd"]

            m_key = r["canonicalModel"] or r["model"]
            mc = model_cost_by_agent.setdefault(ag, {})
            mc[m_key] = mc.get(m_key, 0.0) + r["costUsd"]

        total_cost_usd = sum(v["costUsd"] for v in by_agent.values())
        out: list[dict[str, Any]] = []
        for ag, v in by_agent.items():
            cost_usd = round(v["costUsd"], 4)
            tokens = v["tokens"]
            sess_cnt = len(v["sessions"])
            mc = model_cost_by_agent.get(ag) or {}
            top_model = max(mc.items(), key=lambda kv: kv[1])[0] if mc else "-"
            p_list = list((proj_stats_by_agent.get(ag) or {}).values())
            p_list.sort(key=lambda x: (x["costUsd"], x["calls"]), reverse=True)
            top_projects = [
                {
                    "project": x["project"],
                    "displayName": x["displayName"],
                    "costUsd": round(x["costUsd"], 4),
                    "calls": x["calls"],
                }
                for x in p_list[:3]
            ]
            out.append(
                {
                    "agent": ag,
                    "profile": v["profile"],
                    "sessions": sess_cnt,
                    "projectCount": len(v["projects"]),
                    "apiCalls": v["apiCalls"],
                    "tokens": tokens,
                    "cachePct": round((v["cacheReadTokens"] / tokens) * 100) if tokens > 0 else 0,
                    "costUsd": cost_usd,
                    "sharePct": round((cost_usd / total_cost_usd) * 100.0, 1) if total_cost_usd > 0 else 0.0,
                    "cacheSavingsUsd": round(v["cacheSavingsUsd"], 4),
                    "projectCostUsd": round(v["projectCostUsd"], 4),
                    "generalCostUsd": round(v["generalCostUsd"], 4),
                    "avgCostPerSessionUsd": round(cost_usd / sess_cnt, 4) if sess_cnt > 0 else 0.0,
                    "topModel": top_model,
                    "topProjects": top_projects,
                }
            )
        out.sort(key=lambda x: (x["costUsd"], x["tokens"]), reverse=True)
        return out

    def get_cost_summary(
        self,
        raw_filters: Optional[dict[str, Any]] = None,
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
    ) -> dict[str, Any]:
        snap = self._get_snapshot(
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
        )
        filters = self._resolve_filters(raw_filters, "all", snap["bounds"])
        rows = self._filter_usage(snap["usageRecords"], filters)

        span_ms = max(60_000, filters["to"] - filters["from"])
        bucket_count = 30
        bucket_ms = max(60_000, math.ceil(span_ms / bucket_count))

        series = [
            {"ts": filters["from"] + i * bucket_ms, "costUsd": 0.0, "cacheSavingsUsd": 0.0, "tokens": 0, "apiCalls": 0}
            for i in range(bucket_count)
        ]

        sessions_set: set[str] = set()
        total_api_calls = 0
        total_tokens = 0
        inp_tok = out_tok = cr_tok = cw_tok = reas_tok = 0
        total_cost = 0.0
        total_sav = 0.0
        priced_tokens = 0
        by_model_map: dict[tuple[str, str], dict[str, Any]] = {}

        for r in rows:
            if r["sessionId"]:
                sessions_set.add(r["sessionId"])
            total_api_calls += r["apiCalls"]
            total_tokens += r["tokens"]
            inp_tok += r["inputTokens"]
            out_tok += r["outputTokens"]
            cr_tok += r["cacheReadTokens"]
            cw_tok += r["cacheWriteTokens"]
            reas_tok += r["reasoningTokens"]
            total_cost += r["costUsd"]
            total_sav += r["cacheSavingsUsd"]
            if r["costUsd"] > 0:
                priced_tokens += r["tokens"]

            bidx = max(0, min(bucket_count - 1, int((r["ts"] - filters["from"]) / bucket_ms)))
            b = series[bidx]
            b["costUsd"] += r["costUsd"]
            b["cacheSavingsUsd"] += r["cacheSavingsUsd"]
            b["tokens"] += r["tokens"]
            b["apiCalls"] += r["apiCalls"]

            mk = (r["canonicalModel"] or r["model"], r["provider"])
            m = by_model_map.setdefault(
                mk,
                {
                    "model": mk[0],
                    "provider": mk[1],
                    "apiCalls": 0,
                    "tokens": 0,
                    "inputTokens": 0,
                    "outputTokens": 0,
                    "cacheReadTokens": 0,
                    "costUsd": 0.0,
                    "cacheSavingsUsd": 0.0,
                },
            )
            m["apiCalls"] += r["apiCalls"]
            m["tokens"] += r["tokens"]
            m["inputTokens"] += r["inputTokens"]
            m["outputTokens"] += r["outputTokens"] + r["reasoningTokens"]
            m["cacheReadTokens"] += r["cacheReadTokens"]
            m["costUsd"] += r["costUsd"]
            m["cacheSavingsUsd"] += r["cacheSavingsUsd"]

        for b in series:
            b["costUsd"] = round(b["costUsd"], 4)
            b["cacheSavingsUsd"] = round(b["cacheSavingsUsd"], 4)

        by_model = list(by_model_map.values())
        for m in by_model:
            m["costUsd"] = round(m["costUsd"], 4)
            m["cacheSavingsUsd"] = round(m["cacheSavingsUsd"], 4)
        by_model.sort(key=lambda x: (x["costUsd"], x["tokens"]), reverse=True)

        by_agent = self._build_profile_rows(snap, rows)
        total_cost_usd = round(total_cost, 4)
        total_cache_savings_usd = round(total_sav, 4)
        sess_cnt = len(sessions_set)
        days = max(1.0 / 24.0, span_ms / 86_400_000.0)
        priced_coverage_pct = round((priced_tokens / total_tokens) * 100.0, 1) if total_tokens > 0 else 100.0

        return {
            "filters": filters,
            "usdToCny": self.pricing.get_config()["usdToCny"],
            "totals": {
                "totalCostUsd": total_cost_usd,
                "totalCacheSavingsUsd": total_cache_savings_usd,
                "avgCostPerSessionUsd": round(total_cost_usd / sess_cnt, 4) if sess_cnt > 0 else 0.0,
                "dailyBurnUsd": round(total_cost_usd / days, 4),
                "sessions": sess_cnt,
                "apiCalls": total_api_calls,
                "totalTokens": total_tokens,
                "inputTokens": inp_tok,
                "outputTokens": out_tok,
                "cacheReadTokens": cr_tok,
                "cacheWriteTokens": cw_tok,
                "reasoningTokens": reas_tok,
                "pricedCoveragePct": priced_coverage_pct,
            },
            "series": series,
            "byModel": by_model,
            "byAgent": by_agent,
        }

    def get_profile_costs(
        self,
        raw_filters: Optional[dict[str, Any]] = None,
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
    ) -> dict[str, Any]:
        snap = self._get_snapshot(
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
        )
        filters = self._resolve_filters(raw_filters, "all", snap["bounds"])
        rows = self._filter_usage(snap["usageRecords"], filters)
        profiles = self._build_profile_rows(snap, rows)
        total_cost_usd = sum(p["costUsd"] for p in profiles)
        return {
            "filters": filters,
            "usdToCny": self.pricing.get_config()["usdToCny"],
            "totalCostUsd": round(total_cost_usd, 4),
            "profiles": profiles,
        }

    def _compute_kanban_chains_full(
        self,
        snap: dict[str, Any],
        filters: dict[str, Any],
        *,
        project_aliases: Optional[dict[str, str]] = None,
    ) -> dict[str, Any]:
        snap_key = snap["snapshotKey"]
        with self._lock:
            time_bucket: tuple[Any, ...] = (
                ("all", 0)
                if filters["range"] == "all"
                else (("custom", filters["from"], filters["to"]) if filters["range"] == "custom" else (filters["range"], int(time.monotonic() // 2)))
            )
            cache_key = (
                "kanban_chains_full",
                snap_key,
                time_bucket,
                filters["workspace"],
                filters["agent"],
                filters["provider"],
                filters["model"],
                filters["status"],
                filters["q"],
            )
            cached = self._query_cache.get("kanban_chains_full")
            if cached and cached[0] == cache_key:
                return cached[1]

        rows = self._filter_usage(snap["usageRecords"], filters)
        graph = self._build_session_cost_graph(snap, rows)

        ws_filter = filters["workspace"]
        k_tasks = (
            [
                t
                for t in snap["kanbanTasks"]
                if t["workspace"] == ws_filter
                or canonicalize_project_key(t["workspace"], aliases=project_aliases) == ws_filter
                or canonicalize_project_key(t["board"], aliases=project_aliases) == ws_filter
            ]
            if ws_filter
            else snap["kanbanTasks"]
        )
        if not k_tasks:
            return {
                "filters": filters,
                "usdToCny": self.pricing.get_config()["usdToCny"],
                "totalChainCostUsd": 0.0,
                "totalChainCacheSavingsUsd": 0.0,
                "totalChainSessions": 0,
                "matchedChains": 0,
                "chains": [],
            }

        task_map: dict[tuple[str, str], dict[str, Any]] = {}
        for t in k_tasks:
            td = dict(t)
            td["seedSessions"] = {t["session_id"]} if t["session_id"] else set()
            td["runs"] = []
            td["children"] = []
            td["parents"] = []
            task_map[(t["board"], t["task_id"])] = td

        for r in snap["kanbanRuns"]:
            t = task_map.get((r["board"], r["task_id"]))
            if t is None:
                continue
            if r["session_id"]:
                t["seedSessions"].add(r["session_id"])
            t["runs"].append(r)

        for sid, meta in graph["metaBySid"].items():
            wp = str(meta.get("workspacePath") or "").replace("\\", "/")
            m = _KANBAN_TASK_WS_RE.search(wp)
            if m:
                t = task_map.get((m.group(1).lower(), m.group(2)))
                if t is not None:
                    t["seedSessions"].add(sid)

        for l in snap["kanbanLinks"]:
            p = task_map.get((l["board"], l["parent_id"]))
            c = task_map.get((l["board"], l["child_id"]))
            if p is not None and c is not None:
                p["children"].append(c)
                c["parents"].append(p)

        by_session_id = graph["bySessionId"]
        collect_subtree_sids = graph["collectSubtreeSids"]

        def aggregate_sessions(sid_set: set[str], share_counts: Optional[dict[str, int]] = None) -> dict[str, Any]:
            cost_usd = 0.0
            cache_savings_usd = 0.0
            tokens = 0
            api_calls = 0
            by_role: dict[str, float] = {}
            by_model: dict[str, float] = {}
            session_details: list[dict[str, Any]] = []

            for sid in sid_set:
                entries = by_session_id.get(sid)
                if not entries:
                    continue
                div = max(1, share_counts.get(sid, 1)) if share_counts else 1
                for e in entries:
                    c = e["costUsd"] / div
                    sav = e["cacheSavingsUsd"] / div
                    tok = round(e["tokens"] / div)
                    calls = round(e["apiCalls"] / div) if e["apiCalls"] > 0 else 0
                    cost_usd += c
                    cache_savings_usd += sav
                    tokens += tok
                    api_calls += calls
                    by_role[e["profile"]] = round(by_role.get(e["profile"], 0.0) + c, 4)
                    # Exact per-model cost attribution (never dividing equally across models!)
                    for m_name, m_cost in e["modelCosts"].items():
                        by_model[m_name] = round(by_model.get(m_name, 0.0) + (m_cost / div), 4)
                    session_details.append(
                        {
                            "sessionId": e["sessionId"],
                            "profile": e["profile"],
                            "costUsd": round(c, 4),
                            "tokens": tok,
                            "apiCalls": calls,
                            "sharedBy": div if div > 1 else 0,
                            "models": e["models"],
                            "title": e["title"],
                        }
                    )

            session_details.sort(key=lambda item: item["costUsd"], reverse=True)
            return {
                "costUsd": round(cost_usd, 4),
                "cacheSavingsUsd": round(cache_savings_usd, 4),
                "tokens": tokens,
                "apiCalls": api_calls,
                "sessionCount": len(session_details),
                "byRole": by_role,
                "byModel": by_model,
                "sessions": session_details,
            }

        roots = [t for t in task_map.values() if not t["parents"]]
        precomputed: list[dict[str, Any]] = []
        sid_share_counts: dict[str, int] = {}
        global_seen_sids: set[str] = set()

        for root in roots:
            desc_tasks: list[dict[str, Any]] = []
            seen_task_ids = {root["task_id"]}
            q: deque[dict[str, Any]] = deque(root["children"])
            while q:
                cur = q.popleft()
                if cur["task_id"] in seen_task_ids:
                    continue
                seen_task_ids.add(cur["task_id"])
                desc_tasks.append(cur)
                q.extend(cur["children"])

            root_self_sids = collect_subtree_sids(root["seedSessions"])
            chain_sids = set(root_self_sids)
            child_sids_list: list[tuple[dict[str, Any], set[str]]] = []
            for child in desc_tasks:
                c_sids = collect_subtree_sids(child["seedSessions"])
                child_sids_list.append((child, c_sids))
                chain_sids.update(c_sids)

            has_cost = False
            for s in chain_sids:
                if s in by_session_id:
                    has_cost = True
                    sid_share_counts[s] = sid_share_counts.get(s, 0) + 1
                    global_seen_sids.add(s)
            if has_cost:
                precomputed.append(
                    {
                        "root": root,
                        "descTasks": desc_tasks,
                        "rootSelfSids": root_self_sids,
                        "chainSids": chain_sids,
                        "childSidsList": child_sids_list,
                    }
                )

        chains: list[dict[str, Any]] = []
        needle = filters["q"].lower()
        for item in precomputed:
            root = item["root"]
            root_self_stats = aggregate_sessions(item["rootSelfSids"], sid_share_counts)
            child_summaries: list[dict[str, Any]] = []

            for child, c_sids in item["childSidsList"]:
                c_stats = aggregate_sessions(c_sids, sid_share_counts)
                if c_stats["costUsd"] > 0 or c_stats["tokens"] > 0 or child["runs"]:
                    child_summaries.append(
                        {
                            "taskId": child["task_id"],
                            "title": child["title"],
                            "status": child["status"],
                            "assignee": child["assignee"],
                            "costUsd": c_stats["costUsd"],
                            "cacheSavingsUsd": c_stats["cacheSavingsUsd"],
                            "tokens": c_stats["tokens"],
                            "apiCalls": c_stats["apiCalls"],
                            "sessionCount": c_stats["sessionCount"],
                            "byRole": c_stats["byRole"],
                            "sessions": c_stats["sessions"][:8],
                        }
                    )

            chain_stats = aggregate_sessions(item["chainSids"], sid_share_counts)
            if chain_stats["costUsd"] == 0 and chain_stats["tokens"] == 0:
                continue

            if needle:
                hit = (
                    needle in str(root["title"]).lower()
                    or needle in str(root["task_id"]).lower()
                    or needle in str(root["workspace"]).lower()
                    or any(
                        needle in str(c["title"]).lower() or needle in str(c["taskId"]).lower()
                        for c in child_summaries
                    )
                )
                if not hit:
                    continue

            child_summaries.sort(key=lambda c: c["costUsd"], reverse=True)
            chains.append(
                {
                    "board": root["board"],
                    "workspace": root["workspace"],
                    "taskId": root["task_id"],
                    "title": root["title"],
                    "status": root["status"],
                    "assignee": root["assignee"],
                    "workflowTemplateId": root["workflow_template_id"],
                    "createdAt": root["created_at"],
                    "completedAt": root["completed_at"],
                    "selfCostUsd": root_self_stats["costUsd"],
                    "chainCostUsd": chain_stats["costUsd"],
                    "cacheSavingsUsd": chain_stats["cacheSavingsUsd"],
                    "tokens": chain_stats["tokens"],
                    "apiCalls": chain_stats["apiCalls"],
                    "sessionCount": chain_stats["sessionCount"],
                    "childCount": len(item["descTasks"]),
                    "byRole": chain_stats["byRole"],
                    "byModel": chain_stats["byModel"],
                    "children": child_summaries,
                    "sessions": chain_stats["sessions"][:12],
                }
            )

        chains.sort(key=lambda c: c["chainCostUsd"], reverse=True)
        dedup_global = aggregate_sessions(global_seen_sids)

        result = {
            "filters": filters,
            "usdToCny": self.pricing.get_config()["usdToCny"],
            "totalChainCostUsd": dedup_global["costUsd"],
            "totalChainCacheSavingsUsd": dedup_global["cacheSavingsUsd"],
            "totalChainSessions": dedup_global["sessionCount"],
            "matchedChains": len(chains),
            "chains": chains,
        }
        with self._lock:
            self._query_cache["kanban_chains_full"] = (cache_key, result)
        return result

    def get_kanban_chain_costs(
        self,
        raw_filters: Optional[dict[str, Any]] = None,
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
    ) -> dict[str, Any]:
        snap = self._get_snapshot(
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
        )
        filters = self._resolve_filters(raw_filters, "all", snap["bounds"])
        full = self._compute_kanban_chains_full(snap, filters, project_aliases=project_aliases)
        return {**full, "chains": full["chains"][:120]}

    def get_project_costs(
        self,
        raw_filters: Optional[dict[str, Any]] = None,
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
    ) -> dict[str, Any]:
        snap = self._get_snapshot(
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
        )
        filters = self._resolve_filters(raw_filters, "all", snap["bounds"])
        rows = self._filter_usage(snap["usageRecords"], filters)
        proj_meta = snap["projectMetaMap"]

        by_proj: dict[str, dict[str, Any]] = {}
        model_cost_by_proj: dict[str, dict[str, float]] = {}
        unassigned_sids: set[str] = set()
        unassigned_calls = 0
        unassigned_tokens = 0
        unassigned_cost = 0.0

        for r in rows:
            proj = r["project"]
            if not proj:
                if r["sessionId"]:
                    unassigned_sids.add(r["sessionId"])
                unassigned_calls += r["apiCalls"]
                unassigned_tokens += r["tokens"]
                unassigned_cost += r["costUsd"]
                continue

            cur = by_proj.setdefault(
                proj,
                {
                    "project": proj,
                    "sessions": set(),
                    "profiles": set(),
                    "apiCalls": 0,
                    "tokens": 0,
                    "cacheReadTokens": 0,
                    "costUsd": 0.0,
                    "cacheSavingsUsd": 0.0,
                    "firstTs": r["ts"],
                    "lastTs": r["ts"],
                },
            )
            if r["sessionId"]:
                cur["sessions"].add(r["sessionId"])
            cur["profiles"].add(r["profile"])
            cur["apiCalls"] += r["apiCalls"]
            cur["tokens"] += r["tokens"]
            cur["cacheReadTokens"] += r["cacheReadTokens"]
            cur["costUsd"] += r["costUsd"]
            cur["cacheSavingsUsd"] += r["cacheSavingsUsd"]
            if r["ts"] < cur["firstTs"]:
                cur["firstTs"] = r["ts"]
            if r["ts"] > cur["lastTs"]:
                cur["lastTs"] = r["ts"]

            m_key = r["canonicalModel"] or r["model"]
            mc = model_cost_by_proj.setdefault(proj, {})
            mc[m_key] = mc.get(m_key, 0.0) + r["costUsd"]

        kanban_data = self._compute_kanban_chains_full(
            snap,
            filters,
            project_aliases=project_aliases,
        )
        kb_by_proj: dict[str, dict[str, Any]] = {}
        for c in kanban_data["chains"]:
            p_key = canonicalize_project_key(c.get("workspace") or c.get("board"), aliases=project_aliases)
            cur = kb_by_proj.setdefault(p_key, {"taskCount": 0, "chainCount": 0, "kanbanCostUsd": 0.0})
            cur["chainCount"] += 1
            cur["taskCount"] += 1 + int(c.get("childCount") or 0)
            cur["kanbanCostUsd"] += float(c.get("chainCostUsd") or 0.0)

        total_cost_usd = sum(v["costUsd"] for v in by_proj.values())
        projects: list[dict[str, Any]] = []
        for p_key, v in by_proj.items():
            meta = proj_meta.get(p_key) or {}
            cost_usd = round(v["costUsd"], 4)
            kb = kb_by_proj.get(p_key) or {"taskCount": 0, "chainCount": 0, "kanbanCostUsd": 0.0}
            kanban_cost_usd = round(float(kb["kanbanCostUsd"]), 4)
            direct_cost_usd = round(max(0.0, cost_usd - kanban_cost_usd), 4)
            profiles = sorted(v["profiles"])
            tokens = v["tokens"]
            mc = model_cost_by_proj.get(p_key) or {}
            top_model = max(mc.items(), key=lambda kv: kv[1])[0] if mc else "-"
            projects.append(
                {
                    "project": p_key,
                    "workspace": p_key,
                    "displayName": meta.get("display_name") or p_key,
                    "primaryPath": meta.get("primary_path") or "",
                    "profiles": profiles,
                    "profileCount": len(profiles),
                    "sessions": len(v["sessions"]),
                    "apiCalls": v["apiCalls"],
                    "tokens": tokens,
                    "cachePct": round((v["cacheReadTokens"] / tokens) * 100) if tokens > 0 else 0,
                    "costUsd": cost_usd,
                    "sharePct": round((cost_usd / total_cost_usd) * 100.0, 1) if total_cost_usd > 0 else 0.0,
                    "cacheSavingsUsd": round(v["cacheSavingsUsd"], 4),
                    "kanbanChains": kb["chainCount"],
                    "kanbanTasks": kb["taskCount"],
                    "kanbanCostUsd": kanban_cost_usd,
                    "directCostUsd": direct_cost_usd,
                    "topModel": top_model,
                    "firstTs": v["firstTs"],
                    "lastTs": v["lastTs"],
                }
            )
        projects.sort(key=lambda x: (x["costUsd"], x["tokens"]), reverse=True)

        return {
            "filters": filters,
            "usdToCny": self.pricing.get_config()["usdToCny"],
            "totalCostUsd": round(total_cost_usd, 4),
            "unassignedCostUsd": round(unassigned_cost, 4),
            "unassignedSessions": len(unassigned_sids),
            "unassignedApiCalls": unassigned_calls,
            "projects": projects,
        }

    def get_session_costs(
        self,
        raw_filters: Optional[dict[str, Any]] = None,
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
    ) -> dict[str, Any]:
        snap = self._get_snapshot(
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
        )
        filters = self._resolve_filters(raw_filters, "all", snap["bounds"])
        rows = self._filter_usage(snap["usageRecords"], filters)
        graph = self._build_session_cost_graph(snap, rows)

        sid_to_kanban: dict[str, dict[str, Any]] = {}
        title_by_key = {(t["board"], t["task_id"]): t["title"] for t in snap["kanbanTasks"]}
        for t in snap["kanbanTasks"]:
            if t["session_id"]:
                sid_to_kanban[t["session_id"]] = {"board": t["board"], "taskId": t["task_id"], "title": t["title"]}
        for r in snap["kanbanRuns"]:
            if r["session_id"] and r["session_id"] not in sid_to_kanban:
                sid_to_kanban[r["session_id"]] = {
                    "board": r["board"],
                    "taskId": r["task_id"],
                    "title": title_by_key.get((r["board"], r["task_id"])) or r["task_id"],
                }

        by_session_id = graph["bySessionId"]
        collect_subtree_sids = graph["collectSubtreeSids"]
        sessions: list[dict[str, Any]] = []

        for sid, entries in by_session_id.items():
            direct_cost_usd = 0.0
            direct_savings_usd = 0.0
            direct_tokens = 0
            direct_cache_read = 0
            direct_api_calls = 0
            model_set: list[str] = []
            seen_models: set[str] = set()
            first = entries[0]

            for e in entries:
                direct_cost_usd += e["costUsd"]
                direct_savings_usd += e["cacheSavingsUsd"]
                direct_tokens += e["tokens"]
                direct_cache_read += e["cacheReadTokens"]
                direct_api_calls += e["apiCalls"]
                for m in e["models"]:
                    if m not in seen_models:
                        seen_models.add(m)
                        model_set.append(m)
                if e["costUsd"] > first["costUsd"]:
                    first = e

            subtree_sids = collect_subtree_sids([sid])
            tree_cost_usd = 0.0
            for sub_sid in subtree_sids:
                for se in by_session_id.get(sub_sid, ()):
                    tree_cost_usd += se["costUsd"]

            sessions.append(
                {
                    "sessionId": sid,
                    "agent": first["agent"],
                    "workspace": first["workspace"],
                    "title": first["title"],
                    "channel": first["channel"],
                    "firstTs": first["firstTs"],
                    "lastTs": first["lastTs"],
                    "apiCalls": direct_api_calls,
                    "tokens": direct_tokens,
                    "cachePct": round((direct_cache_read / direct_tokens) * 100) if direct_tokens > 0 else 0,
                    "directCostUsd": round(direct_cost_usd, 4),
                    "treeCostUsd": round(tree_cost_usd, 4),
                    "cacheSavingsUsd": round(direct_savings_usd, 4),
                    "subagentCount": max(0, len(subtree_sids) - 1),
                    "models": model_set,
                    "kanbanTask": sid_to_kanban.get(sid),
                }
            )

        sessions.sort(key=lambda s: (s["treeCostUsd"], s["directCostUsd"]), reverse=True)
        total = len(sessions)
        offset = filters["offset"]
        limit = filters["limit"]
        return {
            "filters": filters,
            "usdToCny": self.pricing.get_config()["usdToCny"],
            "total": total,
            "sessions": sessions[offset : offset + limit],
        }

    # -----------------------------------------------------------------------
    # Live HUD Main Query (100% Raw Source + Live Runtime Overlay)
    # -----------------------------------------------------------------------
    def query(
        self,
        raw_filters: Optional[dict[str, Any]] = None,
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
    ) -> dict[str, Any]:
        now = _now_ms()
        snap = self._get_snapshot(
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
        )
        filters = self._resolve_filters(raw_filters, "live", snap["bounds"])
        rv = self.runtime.data_version()
        hud_time_bucket: tuple[Any, ...] = (
            ("all", 0)
            if filters["range"] == "all"
            else (
                ("custom", filters["from"], filters["to"])
                if filters["range"] == "custom"
                else (filters["range"], int(time.monotonic() // 3))
            )
        )
        hud_ck = (
            snap["snapshotKey"],
            rv,
            hud_time_bucket,
            filters["workspace"],
            filters["agent"],
            filters["provider"],
            filters["model"],
            filters["status"],
            filters["q"],
            filters["limit"],
            filters["offset"],
        )
        with self._lock:
            cached_hud = self._hud_cache.get(hud_ck)
            if cached_hud is not None:
                self._hud_cache.move_to_end(hud_ck)
                return {**cached_hud, "ts": now, "uptimeSec": int((now - self.started_at) / 1000)}

        rows = self._filter_usage(snap["usageRecords"], filters)

        span_ms = max(60_000, filters["to"] - filters["from"])
        bucket_count = SERIES_POINTS
        bucket_ms = max(5_000, math.ceil(span_ms / bucket_count))

        # Runtime control-plane events in window (approvals, traces, sandbox, observed latencies)
        approvals_in_win = self.runtime.list_approvals_in_range(
            filters["from"],
            filters["to"],
            workspace=filters["workspace"],
            agent=filters["agent"],
            q=filters["q"],
        )
        pending_approvals = self.runtime.list_pending_approvals(limit=8)
        traces = self.runtime.query_traces(
            filters["from"],
            filters["to"],
            workspace=filters["workspace"],
            agent=filters["agent"],
            q=filters["q"],
            limit=30,
        )
        sandbox_logs, blocked_sandbox, blocked_sb_ts = self.runtime.query_sandbox_logs(
            filters["from"],
            filters["to"],
            workspace=filters["workspace"],
            agent=filters["agent"],
            q=filters["q"],
            limit=20,
        )
        observed_lat = self.runtime.query_observed_latencies(
            filters["from"],
            filters["to"],
            workspace=filters["workspace"],
            agent=filters["agent"],
        )

        # Fallback read-only traces from recent sessions when no live hook traces exist yet
        if not traces and rows:
            seen_tr: set[str] = set()
            for r in rows:
                sid = r["sessionId"]
                if not sid or sid in seen_tr:
                    continue
                seen_tr.add(sid)
                traces.append(
                    {
                        "id": f"raw-tr-{sid[:18]}",
                        "ts": r["ts"],
                        "agent": r["agent"],
                        "workspace": r["workspace"],
                        "session_id": sid,
                        "action": "done",
                        "message": f"[{r['profile']}/{r['workspace']}] {r['title'][:52]} · {r['apiCalls']} calls",
                        "level": "info",
                        "source": "hermes-raw",
                    }
                )
                if len(traces) >= 24:
                    break

        series: list[dict[str, Any]] = [
            {
                "ts": filters["from"] + i * bucket_ms,
                "tasks": 0,
                "asked": 0,
                "blocked": 0,
                "costUsd": 0.0,
                "tokens": {},
            }
            for i in range(bucket_count)
        ]

        active_session_keys: set[tuple[str, str]] = set()
        active_sids: set[str] = set()
        total_tasks = 0
        completed_tasks = 0
        total_tokens = 0
        inp_tok = out_tok = cr_tok = cw_tok = reas_tok = cache_tok = 0
        total_cost = 0.0
        total_sav = 0.0

        prov_totals: dict[str, int] = {}
        prov_costs: dict[str, float] = {}
        channel_map: dict[str, dict[str, Any]] = {}
        proj_map: dict[str, dict[str, Any]] = {}
        model_map: dict[tuple[str, str], dict[str, Any]] = {}

        for r in rows:
            if r["sessionId"]:
                active_sids.add(r["sessionId"])
                active_session_keys.add((r["profile"], r["sessionId"]))
            calls = r["apiCalls"]
            tok = r["tokens"]
            cost = r["costUsd"]

            total_tasks += calls
            completed_tasks += calls
            total_tokens += tok
            inp_tok += r["inputTokens"]
            out_tok += r["outputTokens"]
            cr_tok += r["cacheReadTokens"]
            cw_tok += r["cacheWriteTokens"]
            reas_tok += r["reasoningTokens"]
            cache_tok += r["cacheTokens"]
            total_cost += cost
            total_sav += r["cacheSavingsUsd"]

            p_name = r["provider"] or "OTHER"
            prov_totals[p_name] = prov_totals.get(p_name, 0) + tok
            prov_costs[p_name] = prov_costs.get(p_name, 0.0) + cost

            bidx = max(0, min(bucket_count - 1, int((r["ts"] - filters["from"]) / bucket_ms)))
            b = series[bidx]
            b["tasks"] += calls
            b["costUsd"] += cost
            b["tokens"][p_name] = b["tokens"].get(p_name, 0) + tok

            ch = r["channel"] or "unknown"
            c_ent = channel_map.setdefault(ch, {"name": ch, "calls": 0, "tokens": 0, "costUsd": 0.0})
            c_ent["calls"] += calls
            c_ent["tokens"] += tok
            c_ent["costUsd"] += cost

            if r["project"]:
                p_ent = proj_map.setdefault(
                    r["project"],
                    {"name": r["project"], "sessions": set(), "calls": 0, "tokens": 0, "costUsd": 0.0},
                )
                if r["sessionId"]:
                    p_ent["sessions"].add(r["sessionId"])
                p_ent["calls"] += calls
                p_ent["tokens"] += tok
                p_ent["costUsd"] += cost

            mk = (r["canonicalModel"] or r["model"], p_name)
            m_ent = model_map.setdefault(mk, {"name": mk[0], "provider": p_name, "calls": 0, "tokens": 0, "costUsd": 0.0})
            m_ent["calls"] += calls
            m_ent["tokens"] += tok
            m_ent["costUsd"] += cost

        # Overlay runtime approvals & blocked sandbox events onto series + KPIs
        asked_count = 0
        denied_or_locked = 0
        for a in approvals_in_win:
            asked_count += 1
            if a["status"] == "LOCK" or a["mode"] in ("DENIED", "TIMEOUT_BLOCK"):
                denied_or_locked += 1
            bidx = max(0, min(bucket_count - 1, int((a["ts"] - filters["from"]) / bucket_ms)))
            series[bidx]["asked"] += 1
            if a["status"] == "LOCK":
                series[bidx]["blocked"] += 1

        for ts_blk, cnt_blk in blocked_sb_ts:
            bidx = max(0, min(bucket_count - 1, int((ts_blk - filters["from"]) / bucket_ms)))
            series[bidx]["blocked"] += cnt_blk

        for b in series:
            b["costUsd"] = round(b["costUsd"], 4)

        # True session-level tool_call_count & clamped active wall time summed ONCE per distinct active session
        sess_tool_lookup = {(s["profile"], s["sessionId"]): s["toolCallCount"] for s in snap["sessionRecords"]}
        sess_span_lookup = {
            (s["profile"], s["sessionId"]): max(
                0.0,
                min(1800.0, (s["lastActivityAt"] - s["startedAt"]) / 1000.0),
            )
            if (s["startedAt"] > 0 and s["lastActivityAt"] > s["startedAt"])
            else 0.0
            for s in snap["sessionRecords"]
        }
        total_session_tools = sum(sess_tool_lookup.get(k, 0) for k in active_session_keys)
        active_wall_sec = sum(sess_span_lookup.get(k, 0.0) for k in active_session_keys)

        # Connector heatmap directly from raw messages (indexed for <=14d, watermark-cached for 30d/all)
        tool_buckets = self.reader.query_tool_buckets(
            snap,
            from_ms=filters["from"],
            to_ms=filters["to"],
            workspace=filters["workspace"],
            agent=filters["agent"],
        )
        conn_totals: dict[str, int] = {}
        total_conn_calls = 0
        for tb in tool_buckets:
            c_name = tb["connector"]
            cnt = tb["calls"]
            conn_totals[c_name] = conn_totals.get(c_name, 0) + cnt
            total_conn_calls += cnt

        sorted_conns = sorted(conn_totals.items(), key=lambda kv: kv[1], reverse=True)
        top_connectors = [name for name, _ in sorted_conns[:7]]
        for default_c in DEFAULT_CONNECTORS:
            if len(top_connectors) >= 7:
                break
            if default_c not in top_connectors:
                top_connectors.append(default_c)

        heat_bucket_ms = max(1000, math.ceil(span_ms / HEATMAP_COLS))
        heat_grid: dict[str, list[int]] = {name: [0] * HEATMAP_COLS for name in top_connectors}
        for tb in tool_buckets:
            c_name = tb["connector"]
            if c_name not in heat_grid:
                continue
            hidx = max(0, min(HEATMAP_COLS - 1, int((tb["ts"] - filters["from"]) / heat_bucket_ms)))
            heat_grid[c_name][hidx] += tb["calls"]

        conn_obs_lat = observed_lat["connAvgMs"]
        heatmap_rows = [
            {
                "name": name,
                "calls": conn_totals.get(name, 0),
                "avgLatencyMs": conn_obs_lat.get(name),  # None if unobserved (never fake 140ms!)
                "cells": heat_grid[name],
            }
            for name in top_connectors
        ]

        # Dynamic original-vendor Provider Mix (only active vendors, sorted by tokens DESC)
        sum_prov_tokens = sum(prov_totals.values())
        sum_prov_cost = sum(prov_costs.values())
        span_minutes = max(1.0, span_ms / 60_000.0)
        active_vendors = [
            name
            for name in set(prov_totals) | set(prov_costs)
            if prov_totals.get(name, 0) > 0 or prov_costs.get(name, 0.0) > 0
        ]
        active_vendors.sort(key=lambda n: (prov_totals.get(n, 0), prov_costs.get(n, 0.0)), reverse=True)

        provider_mix = [
            {
                "name": name,
                "tokens": prov_totals.get(name, 0),
                "costUsd": round(prov_costs.get(name, 0.0), 4),
                "pct": round((prov_totals.get(name, 0) / sum_prov_tokens) * 100) if sum_prov_tokens > 0 else 0,
                "costPct": round((prov_costs.get(name, 0.0) / sum_prov_cost) * 100, 1) if sum_prov_cost > 0 else 0.0,
                "tokensPerMin": round(prov_totals.get(name, 0) / span_minutes),
                "spark": [b["tokens"].get(name, 0) for b in series[-24:]],
            }
            for name in active_vendors
        ]

        # Merge live approvals + usage records for the LIVE TASKS feed
        combined_tasks = sorted(
            [*approvals_in_win, *rows],
            key=lambda x: (1 if x.get("status") == "ASK" else 0, x.get("ts") or 0),
            reverse=True,
        )
        paged_tasks = combined_tasks[filters["offset"] : filters["offset"] + filters["limit"]]

        total_cost_usd = round(total_cost, 4)
        total_cache_savings_usd = round(total_sav, 4)
        active_sessions = len(active_sids)
        effective_tools = total_conn_calls if total_conn_calls > 0 else total_session_tools

        span_hours = max(1.0 / 60.0, span_ms / 3_600_000.0)
        tasks_per_hour = round(total_tasks / span_hours)
        recent_tasks_per_min = round(total_tasks / span_minutes, 1)
        denom = max(1, total_tasks + asked_count)
        auto_rate = 100.0 if (total_tasks + asked_count) == 0 else round(((denom - asked_count) / denom) * 100.0, 1)
        ask_rate = 0.0 if (total_tasks + asked_count) == 0 else round((asked_count / denom) * 100.0, 1)
        approved_pct = (
            100.0
            if (total_tasks + asked_count) == 0
            else max(0.0, min(100.0, round(((denom - denied_or_locked) / denom) * 100.0, 2)))
        )
        z_risk = _compute_z_risk(total_tasks, asked_count, denied_or_locked + blocked_sandbox)
        # Grounded conservative estimate: prefer bounded active session wall time (capped 30m/session),
        # falling back to conservative per-call/tool heuristic when timestamps are collapsed.
        est_sec = active_wall_sec if active_wall_sec > 0 else (completed_tasks * 3.0 + effective_tools * 1.5)
        hours_saved = round(est_sec / 3600.0, 2)
        active_hours = round(active_wall_sec / 3600.0, 2)

        prompt_total_tokens = inp_tok + cr_tok + cw_tok
        if prompt_total_tokens > 0:
            cache_hit_pct = round((cr_tok / prompt_total_tokens) * 100.0, 1)
        elif total_tokens > 0 and cache_tok > 0:
            cache_hit_pct = round((cache_tok / total_tokens) * 100.0, 1)
        else:
            cache_hit_pct = 0.0

        tools_per_call = round(effective_tools / total_tasks, 1) if total_tasks > 0 else 0.0
        avg_cost_per_call_usd = round(total_cost_usd / total_tasks, 4) if total_tasks > 0 else 0.0
        avg_cost_per_session_usd = round(total_cost_usd / active_sessions, 4) if active_sessions > 0 else 0.0
        effective_usd_per_mtok = round((total_cost_usd / total_tokens) * 1_000_000.0, 3) if total_tokens > 0 else 0.0
        auto_passed = max(0, total_tasks - denied_or_locked)

        all_channels_sorted = sorted(channel_map.values(), key=lambda x: (x["calls"], x["costUsd"]), reverse=True)
        total_channels = len(all_channels_sorted)
        formatted_channels: list[dict[str, Any]] = []
        if total_channels > 4:
            top4 = all_channels_sorted[:4]
            rest = all_channels_sorted[4:]
            for c in top4:
                formatted_channels.append(
                    {
                        "name": c["name"],
                        "calls": c["calls"],
                        "pct": round((c["calls"] / total_tasks) * 100) if total_tasks > 0 else 0,
                        "tokens": c["tokens"],
                        "costUsd": round(c["costUsd"], 4),
                    }
                )
            rest_calls = sum(c["calls"] for c in rest)
            rest_tokens = sum(c["tokens"] for c in rest)
            rest_cost = sum(c["costUsd"] for c in rest)
            formatted_channels.append(
                {
                    "name": "other",
                    "isOther": True,
                    "mergedCount": len(rest),
                    "calls": rest_calls,
                    "pct": round((rest_calls / total_tasks) * 100) if total_tasks > 0 else 0,
                    "tokens": rest_tokens,
                    "costUsd": round(rest_cost, 4),
                }
            )
        else:
            for c in all_channels_sorted:
                formatted_channels.append(
                    {
                        "name": c["name"],
                        "calls": c["calls"],
                        "pct": round((c["calls"] / total_tasks) * 100) if total_tasks > 0 else 0,
                        "tokens": c["tokens"],
                        "costUsd": round(c["costUsd"], 4),
                    }
                )

        proj_meta = snap["projectMetaMap"]
        ws_rows = sorted(proj_map.values(), key=lambda x: (x["costUsd"], x["calls"]), reverse=True)[:5]
        top_model_rows = sorted(model_map.values(), key=lambda x: (x["costUsd"], x["tokens"]), reverse=True)[:4]

        funnel = {
            "activeSessions": active_sessions,
            "toolsPerCall": tools_per_call,
            "avgCostPerCallUsd": avg_cost_per_call_usd,
            "avgCostPerSessionUsd": avg_cost_per_session_usd,
            "effectiveUsdPerMTok": effective_usd_per_mtok,
            "totalChannels": total_channels,
            "channels": formatted_channels,
            "topWorkspaces": [
                {
                    "name": w["name"],
                    "displayName": (proj_meta.get(w["name"]) or {}).get("display_name") or w["name"],
                    "sessions": len(w["sessions"]),
                    "calls": w["calls"],
                    "pct": round((w["costUsd"] / total_cost_usd) * 100)
                    if total_cost_usd > 0
                    else (round((w["calls"] / total_tasks) * 100) if total_tasks > 0 else 0),
                    "tokens": w["tokens"],
                    "costUsd": round(w["costUsd"], 4),
                }
                for w in ws_rows
            ],
            "topModels": [
                {
                    "name": m["name"],
                    "provider": m["provider"],
                    "calls": m["calls"],
                    "pct": round((m["costUsd"] / total_cost_usd) * 100)
                    if total_cost_usd > 0
                    else (round((m["tokens"] / total_tokens) * 100) if total_tokens > 0 else 0),
                    "tokens": m["tokens"],
                    "costUsd": round(m["costUsd"], 4),
                }
                for m in top_model_rows
            ],
            "stages": {
                "signals": total_tasks + effective_tools,
                "apiCalls": total_tasks,
                "autoPassed": auto_passed,
                "asked": asked_count,
                "blocked": denied_or_locked + blocked_sandbox,
                "delivered": completed_tasks,
            },
            "tokens": {
                "total": total_tokens,
                "input": inp_tok,
                "cacheRead": cr_tok,
                "cacheWrite": cw_tok,
                "output": out_tok,
                "reasoning": reas_tok,
                "cacheHitPct": cache_hit_pct,
                "cacheSavingsUsd": total_cache_savings_usd,
            },
        }

        seen_conns = self.reader.get_seen_connectors() | set(conn_totals.keys())
        total_connectors = max(len(CANONICAL_CONNECTORS), len(seen_conns), len(conn_totals))

        payload = {
            "pluginVersion": PLUGIN_VERSION,
            "apiVersion": API_VERSION,
            "ts": now,
            "uptimeSec": int((now - self.started_at) / 1000),
            "usdToCny": self.pricing.get_config()["usdToCny"],
            "filters": {**filters, "bucketMs": bucket_ms},
            "host": dict(self.host_info),
            "kpis": {
                "activeSessions": active_sessions,
                "totalTasks": total_tasks,
                "completedTasks": completed_tasks,
                "totalTokens": total_tokens,
                "totalCacheTokens": cache_tok,
                "cacheHitPct": cache_hit_pct,
                "totalCostUsd": total_cost_usd,
                "totalCacheSavingsUsd": total_cache_savings_usd,
                "activeApps": len(conn_totals),
                "totalConnectors": total_connectors,
                "approvedPct": approved_pct,
                "autoRate": auto_rate,
                "askRate": ask_rate,
                "askedCount": asked_count,
                "blockedSandbox": blocked_sandbox,
                "hoursSaved": hours_saved,
                "activeHours": active_hours,
                "tasksPerHour": tasks_per_hour,
                "recentTasksPerMin": recent_tasks_per_min,
                "avgLatencyMs": observed_lat["apiAvgMs"],
                "p50LatencyMs": observed_lat["apiP50Ms"],
                "p95LatencyMs": observed_lat["apiP95Ms"],
                "zRisk": z_risk,
                "zone": "ASK ZONE" if z_risk >= 0.55 else "AUTO ZONE",
                "inboundItems": total_tasks + effective_tools,
                "outboundDeliverables": completed_tasks,
                "connCallsPerMin": round(total_conn_calls / span_minutes, 1),
                "connAvgLatencyMs": observed_lat["overallToolAvgMs"],
            },
            "funnel": funnel,
            "pendingApprovals": pending_approvals,
            "tasks": paged_tasks,
            "traces": traces,
            "sandboxLogs": sandbox_logs,
            "providerMix": provider_mix,
            "heatmap": {
                "cols": HEATMAP_COLS,
                "from": filters["from"],
                "bucketMs": heat_bucket_ms,
                "rows": heatmap_rows,
            },
            "series": series,
        }
        with self._lock:
            self._hud_cache[hud_ck] = payload
            self._hud_cache.move_to_end(hud_ck)
            while len(self._hud_cache) > _MAX_HUD_CACHE:
                self._hud_cache.popitem(last=False)
        return payload

    # -----------------------------------------------------------------------
    # Native Desktop Surface Endpoints (Statusbar Chip, Kanban, Session Tags)
    # -----------------------------------------------------------------------
    def get_live_pulse(
        self,
        session_id: str = "",
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
    ) -> dict[str, Any]:
        now = _now_ms()
        day_start_ms = int(datetime.now().replace(hour=0, minute=0, second=0, microsecond=0).timestamp() * 1000)
        recent_start_ms = now - 15 * 60_000

        snap = self._get_snapshot(
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
        )

        today_sids: set[str] = set()
        t_calls = t_tok = t_in = t_cr = t_cw = 0
        t_cost = t_sav = 0.0
        today_model_cost: dict[str, float] = {}
        r_calls = 0

        sid = str(session_id or "").strip()
        s_calls = s_tok = s_in = s_cr = s_cw = 0
        s_cost = s_sav = 0.0
        s_model = ""
        s_model_cost = -1.0

        for r in snap["usageRecords"]:
            ts = r["ts"]
            if ts >= day_start_ms:
                if r["sessionId"]:
                    today_sids.add(r["sessionId"])
                t_calls += r["apiCalls"]
                t_tok += r["tokens"]
                t_in += r["inputTokens"]
                t_cr += r["cacheReadTokens"]
                t_cw += r["cacheWriteTokens"]
                t_cost += r["costUsd"]
                t_sav += r["cacheSavingsUsd"]
                mk = r["canonicalModel"] or r["model"]
                today_model_cost[mk] = today_model_cost.get(mk, 0.0) + r["costUsd"]
            if ts >= recent_start_ms:
                r_calls += r["apiCalls"]
            if sid and r["sessionId"] == sid:
                s_calls += r["apiCalls"]
                s_tok += r["tokens"]
                s_in += r["inputTokens"]
                s_cr += r["cacheReadTokens"]
                s_cw += r["cacheWriteTokens"]
                s_cost += r["costUsd"]
                s_sav += r["cacheSavingsUsd"]
                if r["costUsd"] >= s_model_cost:
                    s_model_cost = r["costUsd"]
                    s_model = r["canonicalModel"] or r["model"]

        recent_approvals = self.runtime.list_approvals_in_range(recent_start_ms, now)
        _, recent_blk, _ = self.runtime.query_sandbox_logs(recent_start_ms, now, limit=1)
        pending = self.runtime.list_pending_approvals(limit=5)

        t_prompt = t_in + t_cr + t_cw
        t_cache_pct = round((t_cr / t_prompt) * 100.0, 1) if t_prompt > 0 else 0.0

        r_asked = len(recent_approvals)
        z_risk = _compute_z_risk(r_calls, r_asked, recent_blk)

        session_summary: Optional[dict[str, Any]] = None
        if sid and (s_calls > 0 or s_tok > 0):
            s_prompt = s_in + s_cr + s_cw
            session_summary = {
                "sessionId": sid,
                "apiCalls": s_calls,
                "tokens": s_tok,
                "costUsd": round(s_cost, 4),
                "cacheSavingsUsd": round(s_sav, 4),
                "cacheHitPct": round((s_cr / s_prompt) * 100.0, 1) if s_prompt > 0 else 0.0,
                "model": s_model,
            }

        top_model = max(today_model_cost.items(), key=lambda kv: kv[1])[0] if today_model_cost else ""

        return {
            "ok": True,
            "pluginVersion": PLUGIN_VERSION,
            "apiVersion": API_VERSION,
            "ts": now,
            "usdToCny": self.pricing.get_config()["usdToCny"],
            "today": {
                "costUsd": round(t_cost, 4),
                "cacheSavingsUsd": round(t_sav, 4),
                "tokens": t_tok,
                "apiCalls": t_calls,
                "cacheHitPct": t_cache_pct,
                "activeSessions": len(today_sids),
            },
            "session": session_summary,
            "pendingApprovals": [
                {
                    "id": a["id"],
                    "title": a["title"],
                    "workspace": a["workspace"],
                    "agent": a["agent"],
                    "model": a["model"],
                    "sessionId": a["sessionId"],
                    "ts": a["ts"],
                }
                for a in pending
            ],
            "topModel": top_model,
            "zRisk": z_risk,
        }

    def get_kanban_card_badges(
        self,
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
    ) -> dict[str, Any]:
        snap = self._get_snapshot(
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
        )
        ck = (snap["snapshotKey"],)
        with self._lock:
            cached = self._query_cache.get("kanban_badges")
            if cached and cached[0] == ck:
                return cached[1]

        filters = self._resolve_filters({"range": "all"}, "all", snap["bounds"])
        chain_data = self._compute_kanban_chains_full(
            snap,
            filters,
            project_aliases=project_aliases,
        )
        tasks_map: dict[str, dict[str, Any]] = {}
        for chain in chain_data.get("chains") or []:
            root_id = str(chain.get("taskId") or "")
            if root_id:
                tasks_map[root_id] = {
                    "taskId": root_id,
                    "board": chain.get("board") or "",
                    "costUsd": round(float(chain.get("selfCostUsd") or 0.0), 4),
                    "chainCostUsd": round(float(chain.get("chainCostUsd") or 0.0), 4),
                    "cacheSavingsUsd": round(float(chain.get("cacheSavingsUsd") or 0.0), 4),
                    "tokens": int(chain.get("tokens") or 0),
                    "apiCalls": int(chain.get("apiCalls") or 0),
                    "sessions": int(chain.get("sessionCount") or 0),
                    "childCount": int(chain.get("childCount") or 0),
                    "isChainRoot": int(chain.get("childCount") or 0) > 0,
                }
            for child in chain.get("children") or []:
                cid = str(child.get("taskId") or "")
                if not cid or cid in tasks_map:
                    continue
                tasks_map[cid] = {
                    "taskId": cid,
                    "board": chain.get("board") or "",
                    "costUsd": round(float(child.get("costUsd") or 0.0), 4),
                    "chainCostUsd": round(float(child.get("costUsd") or 0.0), 4),
                    "cacheSavingsUsd": round(float(child.get("cacheSavingsUsd") or 0.0), 4),
                    "tokens": int(child.get("tokens") or 0),
                    "apiCalls": int(child.get("apiCalls") or 0),
                    "sessions": int(child.get("sessionCount") or 0),
                    "childCount": 0,
                    "isChainRoot": False,
                }

        result = {
            "ok": True,
            "ts": _now_ms(),
            "usdToCny": self.pricing.get_config()["usdToCny"],
            "count": len(tasks_map),
            "tasks": tasks_map,
        }
        with self._lock:
            self._query_cache["kanban_badges"] = (ck, result)
        return result

    def get_session_row_badges(
        self,
        limit: int = 200,
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
    ) -> dict[str, Any]:
        cap = max(20, min(500, int(limit or 200)))
        snap = self._get_snapshot(
            project_aliases=project_aliases,
            ignored_workspaces=ignored_workspaces,
        )
        rv = self.runtime.data_version()
        ck = (snap["snapshotKey"], rv, cap)
        with self._lock:
            cached = self._session_badge_cache.get(cap)
            if cached and cached[0] == ck:
                self._session_badge_cache.move_to_end(cap)
                return cached[1]

        pending_map = self.runtime.pending_counts_by_session()
        agg: dict[str, dict[str, Any]] = {}
        for r in snap["usageRecords"]:
            sid = r["sessionId"]
            if not sid:
                continue
            cur = agg.setdefault(
                sid,
                {"apiCalls": 0, "tokens": 0, "in": 0, "cr": 0, "cw": 0, "costUsd": 0.0, "lastTs": 0},
            )
            cur["apiCalls"] += r["apiCalls"]
            cur["tokens"] += r["tokens"]
            cur["in"] += r["inputTokens"]
            cur["cr"] += r["cacheReadTokens"]
            cur["cw"] += r["cacheWriteTokens"]
            cur["costUsd"] += r["costUsd"]
            if r["ts"] > cur["lastTs"]:
                cur["lastTs"] = r["ts"]

        for sid, pcnt in pending_map.items():
            if sid not in agg:
                agg[sid] = {"apiCalls": 0, "tokens": 0, "in": 0, "cr": 0, "cw": 0, "costUsd": 0.0, "lastTs": _now_ms()}

        ordered = sorted(agg.items(), key=lambda kv: (pending_map.get(kv[0], 0) > 0, kv[1]["lastTs"]), reverse=True)[:cap]
        sessions_map: dict[str, dict[str, Any]] = {}
        for sid, v in ordered:
            p_tot = v["in"] + v["cr"] + v["cw"]
            cache_pct = round((v["cr"] / p_tot) * 100.0) if p_tot > 0 else 0
            sessions_map[sid] = {
                "costUsd": round(v["costUsd"], 4),
                "tokens": v["tokens"],
                "apiCalls": v["apiCalls"],
                "cachePct": cache_pct,
                "pendingAsk": pending_map.get(sid, 0),
            }

        result = {
            "ok": True,
            "ts": _now_ms(),
            "usdToCny": self.pricing.get_config()["usdToCny"],
            "count": len(sessions_map),
            "sessions": sessions_map,
        }
        with self._lock:
            self._session_badge_cache[cap] = (ck, result)
            self._session_badge_cache.move_to_end(cap)
            while len(self._session_badge_cache) > _MAX_SESSION_BADGE_CACHE:
                self._session_badge_cache.popitem(last=False)
        return result
