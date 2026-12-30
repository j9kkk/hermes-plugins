"""Cost ledger, facets, session detail, and pricing usage analytics."""
from __future__ import annotations

from collections import deque
import math
from typing import Any, Optional

from .analytics_common import (
    MAX_ANALYTICS_CACHE,
    compute_cache_hit_pct,
    filter_time_bucket,
    filter_usage,
    parse_time_range,
    resolve_filters,
)
from .diagnostics_analytics import (
    _get_or_build_ledger,
    is_long_session,
    is_low_cache_session,
)
from .kanban_analytics import build_session_cost_graph, compute_kanban_chains_full
from .projects import canonicalize_project_key
from .workflow_attribution import COST_UNIT_SCALE


def get_pricing_usage_stats(
    store: Any,
    *,
    project_aliases: Optional[dict[str, str]] = None,
    ignored_workspaces: Optional[list[str]] = None,
    include_all_profiles: Optional[bool] = None,
) -> dict[str, Any]:
    """Summarize per-canonical-model usage, unmatched models, and observed channels from cached snapshot."""
    snap = store._get_snapshot(
        project_aliases=project_aliases,
        ignored_workspaces=ignored_workspaces,
        include_all_profiles=include_all_profiles,
    )
    by_model: dict[str, dict[str, Any]] = {}
    unmatched_map: dict[str, dict[str, Any]] = {}
    observed_channels: set[str] = set()

    for r in snap["usageRecords"]:
        canonical = str(r.get("canonicalModel") or "").strip().lower()
        raw_model = str(r.get("model") or "").strip()
        provider = str(r.get("provider") or "OTHER")
        bp = str(r.get("billingProvider") or "").strip().lower()
        calls = int(r.get("apiCalls") or 0)
        tokens = int(r.get("tokens") or 0)
        cost_usd = float(r.get("costUsd") or 0.0)
        ts = int(r.get("ts") or 0)

        if provider == "LOCAL":
            continue

        if bp:
            observed_channels.add(bp)

        if canonical and canonical != "unknown":
            entry = by_model.get(canonical)
            if entry is None:
                entry = {
                    "calls": 0,
                    "tokens": 0,
                    "costUsd": 0.0,
                    "lastUsedTs": 0,
                    "provider": provider,
                }
                by_model[canonical] = entry
            entry["calls"] += calls
            entry["tokens"] += tokens
            entry["costUsd"] += cost_usd
            if ts > entry["lastUsedTs"]:
                entry["lastUsedTs"] = ts

            if not r.get("pricingMatched", True) and r.get("pricingSource") not in ("local", "included"):
                um = unmatched_map.get(canonical)
                if um is None:
                    um = {
                        "canonicalModel": canonical,
                        "rawModels": set(),
                        "provider": provider,
                        "billingProviders": set(),
                        "pricingSources": set(),
                        "costPriced": False,
                        "calls": 0,
                        "tokens": 0,
                        "lastUsedTs": 0,
                    }
                    unmatched_map[canonical] = um
                if raw_model:
                    um["rawModels"].add(raw_model)
                if bp:
                    um["billingProviders"].add(bp)
                ps = str(r.get("pricingSource") or "unpriced")
                um["pricingSources"].add(ps)
                if r.get("costPriced", False):
                    um["costPriced"] = True
                um["calls"] += calls
                um["tokens"] += tokens
                if ts > um["lastUsedTs"]:
                    um["lastUsedTs"] = ts

    for v in by_model.values():
        v["costUsd"] = round(v["costUsd"], 6)

    unmatched_list = [
        {
            "canonicalModel": k,
            "rawModels": sorted(v["rawModels"])[:5],
            "provider": v["provider"],
            "billingProviders": sorted(v["billingProviders"]),
            "pricingSources": sorted(v["pricingSources"]),
            "costPriced": bool(v["costPriced"]),
            "calls": v["calls"],
            "tokens": v["tokens"],
            "lastUsedTs": v["lastUsedTs"],
        }
        for k, v in unmatched_map.items()
    ]
    unmatched_list.sort(key=lambda x: (x["tokens"], x["calls"]), reverse=True)

    return {
        "byModel": by_model,
        "unmatchedModels": unmatched_list,
        "observedChannels": sorted(observed_channels),
    }


def get_facets(
    store: Any,
    params: Optional[dict[str, Any]] = None,
    *,
    project_aliases: Optional[dict[str, str]] = None,
    ignored_workspaces: Optional[list[str]] = None,
    include_all_profiles: Optional[bool] = None,
) -> dict[str, Any]:
    p = params or {}
    snap = store._get_snapshot(
        project_aliases=project_aliases,
        ignored_workspaces=ignored_workspaces,
        include_all_profiles=include_all_profiles,
    )
    bounds = snap["bounds"]
    tr = parse_time_range(p.get("range") or "all", p.get("from"), p.get("to"), bounds)
    t_from, t_to = tr["from"], tr["to"]
    ck = ("facets", snap["snapshotKey"], filter_time_bucket(tr, step_sec=5))
    cached = store._lru_get(store._analytics_cache, ck)
    if cached is not None:
        return {**cached, "range": tr}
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

    result = {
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
    store._lru_put(store._analytics_cache, ck, result, MAX_ANALYTICS_CACHE)
    return {**result}


def _resolve_strict_profile(requested: str, available_profiles: set[str]) -> Optional[str]:
    """Resolve an explicitly requested profile strictly by exact canonical identity.

    Supports stripping at most one leading ``hermes:`` agent-tag prefix (unless the raw
    string itself matches an exact profile name). Never performs cross-case fallback so
    isolated vs cross-profile mode cannot silently hit a different profile.
    """
    raw = str(requested)
    if not raw.strip():
        return None
    if raw in available_profiles:
        return raw
    if raw.lower().startswith("hermes:"):
        stripped = raw[7:]
        if not stripped.strip():
            return None
        if stripped in available_profiles:
            return stripped
    return None


def _summarize_session_detail_rows(rows: list[dict[str, Any]]) -> dict[str, Any]:
    ordered = sorted(rows, key=lambda r: r["ts"], reverse=True)
    pricing_sources = sorted({str(r.get("pricingSource") or "catalog") for r in ordered})
    cost_micro = sum(round(float(r["costUsd"]) * COST_UNIT_SCALE) for r in ordered)
    sav_micro = sum(round(float(r["cacheSavingsUsd"]) * COST_UNIT_SCALE) for r in ordered)
    return {
        "totalTaskRows": len(ordered),
        "totalApiCalls": sum(r["apiCalls"] for r in ordered),
        "totalTokens": sum(r["tokens"] for r in ordered),
        "totalInputTokens": sum(r["inputTokens"] for r in ordered),
        "totalOutputTokens": sum(r["outputTokens"] for r in ordered),
        "totalCacheReadTokens": sum(r["cacheReadTokens"] for r in ordered),
        "totalCacheWriteTokens": sum(r["cacheWriteTokens"] for r in ordered),
        "totalReasoningTokens": sum(r["reasoningTokens"] for r in ordered),
        "reasoningAnomalyCount": sum(1 for r in ordered if r.get("reasoningAnomaly")),
        "pricingSources": pricing_sources,
        "totalCostUsd": round(cost_micro / float(COST_UNIT_SCALE), 6),
        "totalCacheSavingsUsd": round(sav_micro / float(COST_UNIT_SCALE), 6),
        "tasks": ordered[:60],
    }


def get_session_detail(
    store: Any,
    session_id: str,
    *,
    profile: Optional[str] = None,
    raw_filters: Optional[dict[str, Any]] = None,
    project_aliases: Optional[dict[str, str]] = None,
    ignored_workspaces: Optional[list[str]] = None,
    include_all_profiles: Optional[bool] = None,
) -> Optional[dict[str, Any]]:
    if not session_id:
        return None
    snap = store._get_snapshot(
        project_aliases=project_aliases,
        ignored_workspaces=ignored_workspaces,
        include_all_profiles=include_all_profiles,
    )

    if profile is not None:
        sessions_by_prof_sid = snap.get("sessionsByProfSid") or {}
        available_profiles: set[str] = {str(p_name) for p_name, _, _ in (snap.get("stateDbs") or ())}
        available_profiles.update(str(p_name) for p_name, _ in sessions_by_prof_sid)
        available_profiles.update(str(r.get("profile") or "") for r in snap["usageRecords"] if r.get("profile"))

        resolved_prof = _resolve_strict_profile(profile, available_profiles)
        if not resolved_prof:
            return None

        all_rows = [
            r
            for r in snap["usageRecords"]
            if r["sessionId"] == session_id and str(r.get("profile") or "") == resolved_prof
        ]
        srec = sessions_by_prof_sid.get((resolved_prof, session_id))
        if not all_rows and srec is None:
            return None
        resolved_profile = resolved_prof
        conn_calls, total_conn_calls = store.reader.query_session_tools(
            snap,
            session_id,
            limit=80,
            profile=resolved_prof,
            exact_profile=True,
            return_total=True,
        )
    else:
        all_rows = [r for r in snap["usageRecords"] if r["sessionId"] == session_id]
        srec = snap["sessionsBySid"].get(session_id)
        if not all_rows and srec is None:
            return None
        resolved_profile = (
            str(srec.get("profile") or "")
            if srec is not None
            else (str(all_rows[0].get("profile") or "") if all_rows else "")
        )
        conn_calls, total_conn_calls = store.reader.query_session_tools(
            snap,
            session_id,
            limit=80,
            profile=None,
            return_total=True,
        )

    all_summary = _summarize_session_detail_rows(all_rows)
    has_scope = bool(
        raw_filters
        and any(
            str(raw_filters.get(k) or "").strip()
            for k in ("range", "from", "to", "workspace", "agent", "provider", "model", "status", "q")
        )
    )
    applied_filters: Optional[dict[str, Any]] = None
    if has_scope:
        applied_filters = resolve_filters(raw_filters, "all", snap["bounds"])
        scoped_rows = filter_usage(all_rows, applied_filters)
        primary_summary = _summarize_session_detail_rows(scoped_rows)
        scope_kind = "filtered"
        window_clipped = len(scoped_rows) < len(all_rows)
    else:
        primary_summary = all_summary
        scope_kind = "all"
        window_clipped = False

    clean_title = (
        str(srec.get("title") or "")
        if srec is not None and srec.get("title")
        else (str(all_rows[0].get("title") or session_id) if all_rows else session_id)
    )

    out: dict[str, Any] = {
        "sessionId": session_id,
        "profile": resolved_profile,
        "title": clean_title,
        "scope": scope_kind,
        "windowClipped": window_clipped,
        **primary_summary,
        "allTime": all_summary,
        "connectorCalls": conn_calls,
        "totalConnectorCalls": total_conn_calls,
    }
    if applied_filters is not None:
        out["appliedFilters"] = applied_filters
    return out


def build_profile_rows(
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
                "inputTokens": 0,
                "cacheReadTokens": 0,
                "cacheWriteTokens": 0,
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
        cur["inputTokens"] += r["inputTokens"]
        cur["cacheReadTokens"] += r["cacheReadTokens"]
        cur["cacheWriteTokens"] += r["cacheWriteTokens"]
        cur["costUsd"] += r["costUsd"]
        cur["cacheSavingsUsd"] += r["cacheSavingsUsd"]

        m_key = r["canonicalModel"] or r["model"]
        mc = model_cost_by_agent.setdefault(ag, {})
        prev_m = mc.get(m_key)
        if prev_m is None:
            mc[m_key] = [r["costUsd"], r["tokens"], r["apiCalls"]]
        else:
            prev_m[0] += r["costUsd"]
            prev_m[1] += r["tokens"]
            prev_m[2] += r["apiCalls"]

    total_cost_usd = sum(v["costUsd"] for v in by_agent.values())
    out: list[dict[str, Any]] = []
    for ag, v in by_agent.items():
        raw_cost = v["costUsd"]
        cost_usd = round(raw_cost, 4)
        tokens = v["tokens"]
        sess_cnt = len(v["sessions"])
        mc = model_cost_by_agent.get(ag) or {}
        top_model = max(mc.items(), key=lambda kv: (kv[1][0], kv[1][1], kv[1][2]))[0] if mc else "-"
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
                "cachePct": compute_cache_hit_pct(
                    v["inputTokens"], v["cacheReadTokens"], v["cacheWriteTokens"]
                ),
                "costUsd": cost_usd,
                "sharePct": round((raw_cost / total_cost_usd) * 100.0, 1) if total_cost_usd > 0 else 0.0,
                "cacheSavingsUsd": round(v["cacheSavingsUsd"], 4),
                "projectCostUsd": round(v["projectCostUsd"], 4),
                "generalCostUsd": round(v["generalCostUsd"], 4),
                "avgCostPerSessionUsd": round(raw_cost / sess_cnt, 4) if sess_cnt > 0 else 0.0,
                "topModel": top_model,
                "topProjects": top_projects,
            }
        )
    out.sort(key=lambda x: (x["costUsd"], x["tokens"]), reverse=True)
    return out


def get_cost_summary(
    store: Any,
    raw_filters: Optional[dict[str, Any]] = None,
    *,
    project_aliases: Optional[dict[str, str]] = None,
    ignored_workspaces: Optional[list[str]] = None,
    include_all_profiles: Optional[bool] = None,
) -> dict[str, Any]:
    snap = store._get_snapshot(
        project_aliases=project_aliases,
        ignored_workspaces=ignored_workspaces,
        include_all_profiles=include_all_profiles,
    )
    filters = resolve_filters(raw_filters, "all", snap["bounds"])
    ck = (
        "cost_summary",
        snap["snapshotKey"],
        filter_time_bucket(filters, step_sec=2),
        filters["workspace"],
        filters["agent"],
        filters["provider"],
        filters["model"],
        filters["status"],
        filters["q"],
    )
    cached = store._lru_get(store._analytics_cache, ck)
    if cached is not None:
        return {
            **cached,
            "filters": {**filters, "bucketMs": cached["filters"]["bucketMs"]},
            "usdToCny": store.pricing.get_fx_rate(),
        }

    rows = filter_usage(snap["usageRecords"], filters)

    span_ms = max(60_000, filters["to"] - filters["from"])
    bucket_count = 30
    bucket_ms = max(10_000, math.ceil(span_ms / bucket_count))
    actual_bucket_count = max(1, min(bucket_count, math.ceil(span_ms / bucket_ms)))

    series = [
        {"ts": filters["from"] + i * bucket_ms, "costUsd": 0.0, "cacheSavingsUsd": 0.0, "tokens": 0, "apiCalls": 0}
        for i in range(actual_bucket_count)
    ]

    sessions_set: set[tuple[str, str]] = set()
    total_api_calls = 0
    total_tokens = 0
    inp_tok = out_tok = cr_tok = cw_tok = reas_tok = 0
    total_cost = 0.0
    total_sav = 0.0
    priced_tokens = 0
    by_model_map: dict[tuple[str, str], dict[str, Any]] = {}
    pricing_sources_seen: set[str] = set()

    for r in rows:
        if r["sessionId"]:
            sessions_set.add((str(r.get("profile") or ""), r["sessionId"]))
        total_api_calls += r["apiCalls"]
        total_tokens += r["tokens"]
        inp_tok += r["inputTokens"]
        out_tok += r["outputTokens"]
        cr_tok += r["cacheReadTokens"]
        cw_tok += r["cacheWriteTokens"]
        reas_tok += r["reasoningTokens"]
        total_cost += r["costUsd"]
        total_sav += r["cacheSavingsUsd"]
        if r.get("pricingSource"):
            pricing_sources_seen.add(str(r["pricingSource"]))
        if r.get("costPriced", bool(r.get("pricingMatched") or r["costUsd"] > 0)):
            priced_tokens += r["tokens"]

        bidx = max(0, min(actual_bucket_count - 1, int((r["ts"] - filters["from"]) / bucket_ms)))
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
                "reasoningTokens": 0,
                "cacheReadTokens": 0,
                "costUsd": 0.0,
                "cacheSavingsUsd": 0.0,
            },
        )
        m["apiCalls"] += r["apiCalls"]
        m["tokens"] += r["tokens"]
        m["inputTokens"] += r["inputTokens"]
        m["outputTokens"] += r["outputTokens"]
        m["reasoningTokens"] += r["reasoningTokens"]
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

    by_agent = build_profile_rows(snap, rows)
    total_cost_usd = round(total_cost, 4)
    total_cache_savings_usd = round(total_sav, 4)
    sess_cnt = len(sessions_set)
    days = max(1.0 / 24.0, span_ms / 86_400_000.0)
    priced_coverage_pct = round((priced_tokens / total_tokens) * 100.0, 1) if total_tokens > 0 else None

    result = {
        "filters": {**filters, "bucketMs": bucket_ms},
        "usdToCny": store.pricing.get_fx_rate(),
        "totals": {
            "totalCostUsd": total_cost_usd,
            "totalCacheSavingsUsd": total_cache_savings_usd,
            "avgCostPerSessionUsd": round(total_cost / sess_cnt, 4) if sess_cnt > 0 else 0.0,
            "dailyBurnUsd": round(total_cost / days, 4),
            "sessions": sess_cnt,
            "apiCalls": total_api_calls,
            "totalTokens": total_tokens,
            "inputTokens": inp_tok,
            "outputTokens": out_tok,
            "cacheReadTokens": cr_tok,
            "cacheWriteTokens": cw_tok,
            "reasoningTokens": reas_tok,
            "pricedCoveragePct": priced_coverage_pct,
            "pricingSources": sorted(pricing_sources_seen),
        },
        "series": series,
        "byModel": by_model,
        "byAgent": by_agent,
    }
    store._lru_put(store._analytics_cache, ck, result, MAX_ANALYTICS_CACHE)
    return {**result}


def get_profile_costs(
    store: Any,
    raw_filters: Optional[dict[str, Any]] = None,
    *,
    project_aliases: Optional[dict[str, str]] = None,
    ignored_workspaces: Optional[list[str]] = None,
    include_all_profiles: Optional[bool] = None,
) -> dict[str, Any]:
    snap = store._get_snapshot(
        project_aliases=project_aliases,
        ignored_workspaces=ignored_workspaces,
        include_all_profiles=include_all_profiles,
    )
    filters = resolve_filters(raw_filters, "all", snap["bounds"])
    ck = (
        "profile_costs",
        snap["snapshotKey"],
        filter_time_bucket(filters, step_sec=2),
        filters["workspace"],
        filters["agent"],
        filters["provider"],
        filters["model"],
        filters["status"],
        filters["q"],
    )
    cached = store._lru_get(store._analytics_cache, ck)
    if cached is not None:
        return {**cached, "filters": filters, "usdToCny": store.pricing.get_fx_rate()}

    rows = filter_usage(snap["usageRecords"], filters)
    profiles = build_profile_rows(snap, rows)
    raw_total_cost = sum(r["costUsd"] for r in rows)
    result = {
        "filters": filters,
        "usdToCny": store.pricing.get_fx_rate(),
        "totalCostUsd": round(raw_total_cost, 4),
        "profiles": profiles,
    }
    store._lru_put(store._analytics_cache, ck, result, MAX_ANALYTICS_CACHE)
    return {**result}


def get_project_costs(
    store: Any,
    raw_filters: Optional[dict[str, Any]] = None,
    *,
    project_aliases: Optional[dict[str, str]] = None,
    ignored_workspaces: Optional[list[str]] = None,
    include_all_profiles: Optional[bool] = None,
) -> dict[str, Any]:
    snap = store._get_snapshot(
        project_aliases=project_aliases,
        ignored_workspaces=ignored_workspaces,
        include_all_profiles=include_all_profiles,
    )
    filters = resolve_filters(raw_filters, "all", snap["bounds"])
    ck = (
        "project_costs",
        snap["snapshotKey"],
        filter_time_bucket(filters, step_sec=2),
        filters["workspace"],
        filters["agent"],
        filters["provider"],
        filters["model"],
        filters["status"],
        filters["q"],
    )
    cached = store._lru_get(store._analytics_cache, ck)
    if cached is not None:
        return {**cached, "filters": filters, "usdToCny": store.pricing.get_fx_rate()}

    rows = filter_usage(snap["usageRecords"], filters)
    proj_meta = snap["projectMetaMap"]

    by_proj: dict[str, dict[str, Any]] = {}
    proj_sid_cost: dict[str, dict[tuple[str, str], float]] = {}
    model_cost_by_proj: dict[str, dict[str, list[Any]]] = {}
    unassigned_sids: set[tuple[str, str]] = set()
    unassigned_calls = 0
    unassigned_tokens = 0
    unassigned_cost = 0.0

    for r in rows:
        proj = r["project"]
        ps_key = (str(r.get("profile") or ""), str(r.get("sessionId") or ""))
        if not proj:
            if ps_key[1]:
                unassigned_sids.add(ps_key)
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
                "inputTokens": 0,
                "cacheReadTokens": 0,
                "cacheWriteTokens": 0,
                "costUsd": 0.0,
                "cacheSavingsUsd": 0.0,
                "firstTs": r["ts"],
                "lastTs": r["ts"],
            },
        )
        if ps_key[1]:
            cur["sessions"].add(ps_key)
            sc = proj_sid_cost.setdefault(proj, {})
            sc[ps_key] = sc.get(ps_key, 0.0) + r["costUsd"]
        cur["profiles"].add(r["profile"])
        cur["apiCalls"] += r["apiCalls"]
        cur["tokens"] += r["tokens"]
        cur["inputTokens"] += r["inputTokens"]
        cur["cacheReadTokens"] += r["cacheReadTokens"]
        cur["cacheWriteTokens"] += r["cacheWriteTokens"]
        cur["costUsd"] += r["costUsd"]
        cur["cacheSavingsUsd"] += r["cacheSavingsUsd"]
        if r["ts"] < cur["firstTs"]:
            cur["firstTs"] = r["ts"]
        if r["ts"] > cur["lastTs"]:
            cur["lastTs"] = r["ts"]

        m_key = r["canonicalModel"] or r["model"]
        mc = model_cost_by_proj.setdefault(proj, {})
        prev_m = mc.get(m_key)
        if prev_m is None:
            mc[m_key] = [r["costUsd"], r["tokens"], r["apiCalls"]]
        else:
            prev_m[0] += r["costUsd"]
            prev_m[1] += r["tokens"]
            prev_m[2] += r["apiCalls"]

    kanban_data = compute_kanban_chains_full(
        store,
        snap,
        filters,
        project_aliases=project_aliases,
    )
    kb_by_proj: dict[str, dict[str, Any]] = {}
    chain_sids_list = kanban_data.get("_chainSidsByIndex") or []
    for idx, c in enumerate(kanban_data["chains"]):
        p_key = canonicalize_project_key(c.get("workspace") or c.get("board"), aliases=project_aliases)
        cur = kb_by_proj.setdefault(
            p_key,
            {"taskCount": 0, "chainCount": 0, "totalChainCostUsd": 0.0, "sids": set()},
        )
        cur["chainCount"] += 1
        cur["taskCount"] += 1 + int(c.get("childCount") or 0)
        cur["totalChainCostUsd"] += float(c.get("chainCostUsd") or 0.0)
        if idx < len(chain_sids_list):
            cur["sids"].update(chain_sids_list[idx])

    total_cost_usd = sum(v["costUsd"] for v in by_proj.values())
    projects: list[dict[str, Any]] = []
    for p_key, v in by_proj.items():
        meta = proj_meta.get(p_key) or {}
        raw_proj_cost = v["costUsd"]
        cost_usd = round(raw_proj_cost, 4)
        kb = kb_by_proj.get(p_key) or {"taskCount": 0, "chainCount": 0, "totalChainCostUsd": 0.0, "sids": set()}
        sc_map = proj_sid_cost.get(p_key) or {}
        kanban_in_proj = sum(sc_map.get(pk, 0.0) for pk in kb["sids"] if pk in sc_map)
        kanban_cost_usd = round(kanban_in_proj, 4)
        kanban_ext_usd = round(max(0.0, float(kb["totalChainCostUsd"]) - kanban_in_proj), 4)
        direct_cost_usd = round(max(0.0, raw_proj_cost - kanban_in_proj), 4)
        profiles = sorted(v["profiles"])
        tokens = v["tokens"]
        mc = model_cost_by_proj.get(p_key) or {}
        top_model = max(mc.items(), key=lambda kv: (kv[1][0], kv[1][1], kv[1][2]))[0] if mc else "-"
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
                "cachePct": compute_cache_hit_pct(
                    v["inputTokens"], v["cacheReadTokens"], v["cacheWriteTokens"]
                ),
                "costUsd": cost_usd,
                "sharePct": round((raw_proj_cost / total_cost_usd) * 100.0, 1) if total_cost_usd > 0 else 0.0,
                "cacheSavingsUsd": round(v["cacheSavingsUsd"], 4),
                "kanbanChains": kb["chainCount"],
                "kanbanTasks": kb["taskCount"],
                "kanbanCostUsd": kanban_cost_usd,
                "kanbanExternalCostUsd": kanban_ext_usd,
                "directCostUsd": direct_cost_usd,
                "topModel": top_model,
                "firstTs": v["firstTs"],
                "lastTs": v["lastTs"],
            }
        )
    projects.sort(key=lambda x: (x["costUsd"], x["tokens"]), reverse=True)

    result = {
        "filters": filters,
        "usdToCny": store.pricing.get_fx_rate(),
        "totalCostUsd": round(total_cost_usd, 4),
        "unassignedCostUsd": round(unassigned_cost, 4),
        "unassignedSessions": len(unassigned_sids),
        "unassignedApiCalls": unassigned_calls,
        "projects": projects,
    }
    store._lru_put(store._analytics_cache, ck, result, MAX_ANALYTICS_CACHE)
    return {**result}


def get_session_costs(
    store: Any,
    raw_filters: Optional[dict[str, Any]] = None,
    *,
    hint: str = "",
    exclude_cron: bool = False,
    project_aliases: Optional[dict[str, str]] = None,
    ignored_workspaces: Optional[list[str]] = None,
    include_all_profiles: Optional[bool] = None,
) -> dict[str, Any]:
    inc_all = store.include_all_profiles if include_all_profiles is None else bool(include_all_profiles)
    snap = store._get_snapshot(
        project_aliases=project_aliases,
        ignored_workspaces=ignored_workspaces,
        include_all_profiles=inc_all,
    )
    filters = resolve_filters(raw_filters, "all", snap["bounds"])
    hint_clean = str(hint or "").strip()
    excl_cron = bool(exclude_cron)
    ledger = _get_or_build_ledger(store, snap, include_all_profiles=inc_all)
    ck = (
        "session_costs",
        snap["snapshotKey"],
        ledger.get("ledgerCacheKey"),
        inc_all,
        filter_time_bucket(filters, step_sec=2),
        filters["workspace"],
        filters["agent"],
        filters["provider"],
        filters["model"],
        filters["status"],
        filters["q"],
        hint_clean,
        excl_cron,
    )
    cached_entry = store._lru_get(store._analytics_cache, ck)
    cached_sessions = (
        cached_entry[2]
        if (cached_entry is not None and cached_entry[0] is snap and cached_entry[1] is ledger)
        else None
    )
    if cached_sessions is None:
        rows = filter_usage(snap["usageRecords"], filters)
        graph = build_session_cost_graph(snap, rows)

        # Reuse cached attribution ledger for authoritative (profile, sessionId) -> (sourceKey, board, taskId, title)
        # so multi-profile same-slug boards always carry exact sourceKey and respect isolation.
        sid_to_kanban_by_prof: dict[tuple[str, str], dict[str, Any]] = {}
        sid_to_kanban_global: dict[str, dict[str, Any]] = {}
        ledger_task_facts = ledger.get("taskFacts") or {}
        for (_skey, _tid), tf in ledger_task_facts.items():
            o_sid = str(tf.get("originSessionId") or "")
            o_prof = str(tf.get("originProfile") or "")
            if o_sid and tf.get("originCanOpen"):
                kb_info = {
                    "sourceKey": _skey,
                    "board": tf["board"],
                    "taskId": tf["taskId"],
                    "title": tf["title"],
                }
                if o_prof:
                    sid_to_kanban_by_prof.setdefault((o_prof, o_sid), kb_info)
                else:
                    sid_to_kanban_global.setdefault(o_sid, kb_info)
        for rf in (ledger.get("runFacts") or {}).values():
            if rf.get("attributionStatus") == "profile_excluded":
                continue
            r_sid = str(rf.get("sessionId") or "")
            r_prof = str(rf.get("resolvedProfile") or "")
            if not r_sid or not r_prof:
                continue
            tf = ledger_task_facts.get((rf["sourceKey"], rf["taskId"]))
            kb_info = {
                "sourceKey": rf["sourceKey"],
                "board": rf["board"],
                "taskId": rf["taskId"],
                "title": (tf["title"] if tf else rf["taskId"]),
            }
            sid_to_kanban_by_prof.setdefault((r_prof, r_sid), kb_info)
            for alloc in rf.get("allocations") or ():
                u_obj = alloc.get("usage") or {}
                u_prof = str(u_obj.get("profile") or "")
                u_sid = str(u_obj.get("sessionId") or "")
                if u_prof and u_sid:
                    sid_to_kanban_by_prof.setdefault((u_prof, u_sid), kb_info)

        # Fallback only for synthetic snapshots where no real kanban DBs were loaded into the ledger
        if not ledger_task_facts:
            title_by_key = {(t["board"], t["task_id"]): t["title"] for t in snap["kanbanTasks"]}
            for t in snap["kanbanTasks"]:
                if t["session_id"]:
                    kb_info = {"board": t["board"], "taskId": t["task_id"], "title": t["title"]}
                    t_prof = str(t.get("assignee") or "").strip()
                    if t_prof:
                        sid_to_kanban_by_prof.setdefault((t_prof, t["session_id"]), kb_info)
                    else:
                        sid_to_kanban_global.setdefault(t["session_id"], kb_info)
            for r in snap["kanbanRuns"]:
                if r["session_id"]:
                    kb_info = {
                        "board": r["board"],
                        "taskId": r["task_id"],
                        "title": title_by_key.get((r["board"], r["task_id"])) or r["task_id"],
                    }
                    r_prof = str(r.get("profile") or "").strip()
                    if r_prof:
                        sid_to_kanban_by_prof.setdefault((r_prof, r["session_id"]), kb_info)
                    else:
                        sid_to_kanban_global.setdefault(r["session_id"], kb_info)

        profiles_per_sid: dict[str, set[str]] = {}
        for p_k, s_k in (snap.get("sessionsByProfSid") or ()):
            profiles_per_sid.setdefault(s_k, set()).add(str(p_k))

        # Build composite (profile, sessionId) parent->children map & exact per-record cost units
        sessions_by_prof_sid = snap.get("sessionsByProfSid") or {}
        children_by_prof_sid: dict[tuple[str, str], list[tuple[str, str]]] = {}
        for (p_name, s_id), srec in sessions_by_prof_sid.items():
            psid = str(srec.get("parentSessionId") or "")
            if psid and psid != s_id and (p_name, psid) in sessions_by_prof_sid:
                children_by_prof_sid.setdefault((p_name, psid), []).append((p_name, s_id))

        cost_units_by_prof_sid: dict[tuple[str, str], int] = {}
        for r in rows:
            pk = (str(r.get("profile") or ""), str(r.get("sessionId") or ""))
            if pk[1]:
                cost_units_by_prof_sid[pk] = cost_units_by_prof_sid.get(pk, 0) + round(float(r.get("costUsd") or 0.0) * COST_UNIT_SCALE)

        def _collect_prof_subtree(prof_name: str, root_sid: str) -> list[tuple[str, str]]:
            start = (prof_name, root_sid)
            visited: set[tuple[str, str]] = {start}
            order: list[tuple[str, str]] = [start]
            q: deque[tuple[str, str]] = deque(children_by_prof_sid.get(start, ()))
            while q:
                cur = q.popleft()
                if cur in visited:
                    continue
                visited.add(cur)
                order.append(cur)
                for nxt in children_by_prof_sid.get(cur, ()):
                    if nxt not in visited:
                        q.append(nxt)
            return order

        by_session_id = graph["bySessionId"]
        sessions: list[dict[str, Any]] = []

        # Aggregate strictly per composite (profile, sessionId) so identical SIDs in different profiles never merge
        by_prof_sid: dict[tuple[str, str], dict[str, Any]] = {}
        for sid, entries in by_session_id.items():
            for e in entries:
                by_prof_sid[(str(e["profile"]), sid)] = e

        for (prof, sid), e in by_prof_sid.items():
            direct_cost_units = cost_units_by_prof_sid.get((prof, sid), round(float(e["costUsd"]) * COST_UNIT_SCALE))
            direct_savings_usd = e["cacheSavingsUsd"]
            direct_tokens = e["tokens"]
            direct_input = e["inputTokens"]
            direct_cache_read = e["cacheReadTokens"]
            direct_cache_write = e["cacheWriteTokens"]
            direct_api_calls = e["apiCalls"]
            model_set = list(e["models"])
            min_first_ts = e["firstTs"]
            max_last_ts = e["lastTs"]

            channel = str(e["channel"] or "cli").lower()
            if excl_cron and channel == "cron":
                continue

            prompt_tokens = direct_input + direct_cache_read + direct_cache_write
            hints: list[str] = []
            if is_long_session(direct_api_calls):
                hints.append("longSession")
            if is_low_cache_session(direct_input, direct_cache_read, direct_cache_write):
                hints.append("lowCache")

            if hint_clean == "longSession" and "longSession" not in hints:
                continue
            if hint_clean == "lowCache" and "lowCache" not in hints:
                continue

            subtree_keys = _collect_prof_subtree(prof, sid)
            tree_cost_units = 0
            active_subagents = 0
            for sub_key in subtree_keys:
                se = by_prof_sid.get(sub_key)
                if se is None:
                    continue
                if excl_cron and str(se["channel"] or "").lower() == "cron":
                    continue
                if sub_key != (prof, sid):
                    active_subagents += 1
                tree_cost_units += cost_units_by_prof_sid.get(sub_key, round(float(se["costUsd"]) * COST_UNIT_SCALE))

            sessions.append(
                {
                    "sessionId": sid,
                    "agent": e["agent"],
                    "profile": prof,
                    "workspace": e["workspace"],
                    "title": e["title"],
                    "channel": channel,
                    "firstTs": min_first_ts,
                    "lastTs": max_last_ts,
                    "apiCalls": direct_api_calls,
                    "tokens": direct_tokens,
                    "promptTokens": prompt_tokens,
                    "avgInputPerCall": round(prompt_tokens / direct_api_calls) if direct_api_calls > 0 else None,
                    "cachePct": (
                        compute_cache_hit_pct(direct_input, direct_cache_read, direct_cache_write)
                        if prompt_tokens > 0
                        else None
                    ),
                    "hints": hints,
                    "directCostUsd": round(direct_cost_units / float(COST_UNIT_SCALE), 4),
                    "treeCostUsd": round(tree_cost_units / float(COST_UNIT_SCALE), 4),
                    "cacheSavingsUsd": round(direct_savings_usd, 4),
                    "subagentCount": active_subagents,
                    "models": model_set,
                    "kanbanTask": (
                        sid_to_kanban_by_prof.get((prof, sid))
                        or (sid_to_kanban_global.get(sid) if len(profiles_per_sid.get(sid, ())) <= 1 else None)
                    ),
                }
            )

        sessions.sort(key=lambda s: (s["treeCostUsd"], s["directCostUsd"]), reverse=True)
        cached_sessions = sessions
        if not ledger.get("snapshotUnstable"):
            store._lru_put(store._analytics_cache, ck, (snap, ledger, cached_sessions), MAX_ANALYTICS_CACHE)

    total = len(cached_sessions)
    offset = filters["offset"]
    limit = filters["limit"]
    page = cached_sessions[offset : offset + limit]
    return {
        "filters": filters,
        "usdToCny": store.pricing.get_fx_rate(),
        "hint": hint_clean,
        "excludeCron": excl_cron,
        "total": total,
        "hasMore": (offset + len(page)) < total,
        "sessions": page,
    }
