"""Live HUD query pipeline and native desktop surface endpoints (pulse & session badges)."""
from __future__ import annotations

import math
import re
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

_REASON_APPROVAL_ID_RE = re.compile(r"\(([^()\s]+)\)\s*$")
_RUNNING_SESSION_IDLE_MS = 15 * 60_000

from .analytics_common import (
    DEFAULT_CONNECTORS,
    HEATMAP_COLS,
    MAX_ANALYTICS_CACHE,
    MAX_HUD_CACHE,
    MAX_SESSION_BADGE_CACHE,
    SERIES_POINTS,
    compute_cache_hit_pct,
    compute_z_risk,
    filter_time_bucket,
    filter_usage,
    now_ms,
    resolve_filters,
)
from .paths import API_VERSION, PLUGIN_VERSION
from .runtime_state import CANONICAL_CONNECTORS


def query_hud(
    store: Any,
    raw_filters: Optional[dict[str, Any]] = None,
    *,
    project_aliases: Optional[dict[str, str]] = None,
    ignored_workspaces: Optional[list[str]] = None,
    include_all_profiles: Optional[bool] = None,
) -> dict[str, Any]:
    now = now_ms()
    snap = store._get_snapshot(
        project_aliases=project_aliases,
        ignored_workspaces=ignored_workspaces,
        include_all_profiles=include_all_profiles,
    )
    filters = resolve_filters(raw_filters, "live", snap["bounds"])
    rv = store.runtime.data_version()
    hud_ck = (
        snap["snapshotKey"],
        rv,
        filter_time_bucket(filters, step_sec=3),
        filters["workspace"],
        filters["agent"],
        filters["provider"],
        filters["model"],
        filters["status"],
        filters["q"],
    )
    with store._lock:
        cached_hud = store._hud_cache.get(hud_ck)
        if cached_hud is not None:
            store._hud_cache.move_to_end(hud_ck)
            all_tasks = cached_hud.get("_allTasks") or []
            paged = all_tasks[filters["offset"] : filters["offset"] + filters["limit"]]
            out = {k: v for k, v in cached_hud.items() if k != "_allTasks"}
            out["ts"] = now
            out["uptimeSec"] = int((now - store.started_at) / 1000)
            out["usdToCny"] = store.pricing.get_fx_rate()
            out["filters"] = {**filters, "bucketMs": cached_hud["filters"]["bucketMs"]}
            out["tasks"] = paged
            return out

    rows = filter_usage(snap["usageRecords"], filters)

    span_ms = max(60_000, filters["to"] - filters["from"])
    bucket_count = SERIES_POINTS
    bucket_ms = max(5_000, math.ceil(span_ms / bucket_count))

    active_profile = getattr(store, "active_profile", "") or ""
    approvals_in_win = store.runtime.list_approvals_in_range(
        filters["from"],
        filters["to"],
        workspace=filters["workspace"],
        agent=filters["agent"],
        profile=active_profile,
        q=filters["q"],
    )
    pending_approvals = store.runtime.list_pending_approvals(limit=8, profile=active_profile)
    traces = store.runtime.query_traces(
        filters["from"],
        filters["to"],
        workspace=filters["workspace"],
        agent=filters["agent"],
        q=filters["q"],
        limit=30,
    )
    sandbox_logs, _raw_blocked_sandbox, _raw_blocked_sb_ts = store.runtime.query_sandbox_logs(
        filters["from"],
        filters["to"],
        workspace=filters["workspace"],
        agent=filters["agent"],
        q=filters["q"],
        limit=20,
    )
    sandbox_blocked_entries = store.runtime.query_sandbox_blocked_entries(
        filters["from"],
        filters["to"],
        workspace=filters["workspace"],
        agent=filters["agent"],
        q=filters["q"],
    )
    observed_lat = store.runtime.query_observed_latencies(
        filters["from"],
        filters["to"],
        workspace=filters["workspace"],
        agent=filters["agent"],
    )

    # Fallback traces are built below from deduplicated clean session cards (avoids [aux:*] hijacking).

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

    sessions_by_prof_sid = snap.get("sessionsByProfSid") or {}
    active_session_keys: set[tuple[str, str]] = set()
    total_tasks = 0
    main_calls = 0
    aux_calls = 0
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
    session_cards_map: dict[tuple[str, str], dict[str, Any]] = {}

    for r in rows:
        prof = str(r.get("profile") or "")
        sid = str(r.get("sessionId") or "")
        if sid:
            active_session_keys.add((prof, sid))
        calls = r["apiCalls"]
        tok = r["tokens"]
        cost = r["costUsd"]

        total_tasks += calls
        if r.get("recordKind") == "aux":
            aux_calls += calls
        else:
            main_calls += calls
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
            if sid:
                p_ent["sessions"].add((prof, sid))
            p_ent["calls"] += calls
            p_ent["tokens"] += tok
            p_ent["costUsd"] += cost

        mk = (r["canonicalModel"] or r["model"], p_name)
        m_ent = model_map.setdefault(mk, {"name": mk[0], "provider": p_name, "calls": 0, "tokens": 0, "costUsd": 0.0})
        m_ent["calls"] += calls
        m_ent["tokens"] += tok
        m_ent["costUsd"] += cost

        # Aggregate LIVE TASKS usage rows by composite (profile, sessionId) so 1 session = 1 card
        card_key = (prof, sid) if sid else (prof, str(r["id"]))
        card = session_cards_map.get(card_key)
        if card is None:
            srec = sessions_by_prof_sid.get((prof, sid)) if sid else None
            clean_title = (
                str(srec.get("title") or "")
                if srec is not None and srec.get("title")
                else str(r.get("title") or sid or r["id"])
            )
            card = {
                "id": f"sess-{prof}-{sid}" if sid else r["id"],
                "ts": r["ts"],
                "status": "DONE",
                "mode": "AUTO",
                "recordKind": "session",
                "agent": r["agent"],
                "profile": prof,
                "workspace": r["workspace"],
                "workspacePath": r["workspacePath"],
                "project": r["project"],
                "sessionId": sid,
                "parentSessionId": r["parentSessionId"],
                "provider": p_name,
                "model": r["model"],
                "canonicalModel": r["canonicalModel"],
                "channel": ch,
                "connector": r["connector"],
                "title": clean_title,
                "detail": "",
                "latencyMs": 0,
                "toolsCount": 0,
                "apiCalls": 0,
                "mainCalls": 0,
                "auxCalls": 0,
                "modelRows": 0,
                "tokens": 0,
                "inputTokens": 0,
                "outputTokens": 0,
                "cacheReadTokens": 0,
                "cacheWriteTokens": 0,
                "reasoningTokens": 0,
                "cacheTokens": 0,
                "costUsd": 0.0,
                "cacheSavingsUsd": 0.0,
                "reasoningAnomaly": False,
                "source": "hermes-raw",
                "resolvedAt": None,
                "_models": [],
                "_modelSet": set(),
                "_modelProvStats": {},
                "_auxTasks": set(),
            }
            session_cards_map[card_key] = card
        if r["ts"] > card["ts"]:
            card["ts"] = r["ts"]
        if r.get("recordKind") == "main" and card["title"].startswith("[aux:"):
            card["title"] = str(r.get("title") or card["title"])
        card["apiCalls"] += calls
        if r.get("recordKind") == "aux":
            card["auxCalls"] += calls
            t_tag = str(r.get("taskTag") or "").strip()
            if t_tag:
                card["_auxTasks"].add(t_tag)
        else:
            card["mainCalls"] += calls
        card["modelRows"] += 1
        card["tokens"] += tok
        card["inputTokens"] += r["inputTokens"]
        card["outputTokens"] += r["outputTokens"]
        card["cacheReadTokens"] += r["cacheReadTokens"]
        card["cacheWriteTokens"] += r["cacheWriteTokens"]
        card["reasoningTokens"] += r["reasoningTokens"]
        card["cacheTokens"] += r["cacheTokens"]
        card["costUsd"] += cost
        card["cacheSavingsUsd"] += r["cacheSavingsUsd"]
        if r.get("reasoningAnomaly"):
            card["reasoningAnomaly"] = True
        cm_name = r["canonicalModel"] or r["model"]
        if cm_name:
            mp_key = (cm_name, p_name)
            mp_st = card["_modelProvStats"].get(mp_key)
            if mp_st is None:
                card["_modelProvStats"][mp_key] = [cost, tok, calls, r["model"]]
            else:
                mp_st[0] += cost
                mp_st[1] += tok
                mp_st[2] += calls
            if cm_name not in card["_modelSet"]:
                card["_modelSet"].add(cm_name)
                card["_models"].append(cm_name)

    # Compute full-session all-time totals for active session cards so UI can show window vs all-time delta cleanly
    all_time_by_key: dict[tuple[str, str], dict[str, Any]] = {}
    if active_session_keys:
        for r in snap["usageRecords"]:
            k = (str(r.get("profile") or ""), str(r.get("sessionId") or ""))
            if k not in active_session_keys:
                continue
            at = all_time_by_key.get(k)
            if at is None:
                at = {"costMicro": 0, "tokens": 0, "apiCalls": 0, "rows": 0}
                all_time_by_key[k] = at
            at["costMicro"] += round(float(r["costUsd"]) * 1_000_000)
            at["tokens"] += r["tokens"]
            at["apiCalls"] += r["apiCalls"]
            at["rows"] += 1

    session_task_cards: list[dict[str, Any]] = []
    for ck_pair, card in session_cards_map.items():
        if card["_modelProvStats"]:
            (top_m, top_p), top_st = max(
                card["_modelProvStats"].items(),
                key=lambda kv: (kv[1][0], kv[1][1], kv[1][2]),
            )
            card["canonicalModel"] = top_m
            card["provider"] = top_p
            card["model"] = top_st[3]
        else:
            top_m = card["canonicalModel"] or card["model"]
        aux_tasks = sorted(card["_auxTasks"])
        detail_parts = [top_m, f"{card['apiCalls']} calls"]
        if aux_tasks:
            detail_parts.append(f"+{len(aux_tasks)} aux")
        card["detail"] = " · ".join(detail_parts)
        card["costUsd"] = round(card["costUsd"], 6)
        card["cacheSavingsUsd"] = round(card["cacheSavingsUsd"], 6)
        card["models"] = card["_models"]
        card["auxTasks"] = aux_tasks
        at = all_time_by_key.get(ck_pair)
        if at is not None:
            card["allTimeCostUsd"] = round(at["costMicro"] / 1_000_000.0, 6)
            card["allTimeTokens"] = at["tokens"]
            card["allTimeApiCalls"] = at["apiCalls"]
            card["windowClipped"] = at["rows"] > card["modelRows"]
        else:
            card["allTimeCostUsd"] = card["costUsd"]
            card["allTimeTokens"] = card["tokens"]
            card["allTimeApiCalls"] = card["apiCalls"]
            card["windowClipped"] = False
        card.pop("_models", None)
        card.pop("_modelSet", None)
        card.pop("_modelProvStats", None)
        card.pop("_auxTasks", None)
        session_task_cards.append(card)

    if not traces and session_task_cards:
        for sc in sorted(session_task_cards, key=lambda x: x["ts"], reverse=True)[:24]:
            sid = sc["sessionId"]
            if not sid:
                continue
            traces.append(
                {
                    "id": f"raw-tr-{sc['profile']}-{sid[:18]}",
                    "ts": sc["ts"],
                    "agent": sc["agent"],
                    "workspace": sc["workspace"],
                    "session_id": sid,
                    "action": "done",
                    "message": f"[{sc['profile']}/{sc['workspace']}] {sc['title'][:52]} · {sc['apiCalls']} calls",
                    "level": "info",
                    "source": "hermes-raw",
                }
            )

    asked_count = 0
    approval_denied = 0
    approval_approved = 0
    pending_ask_count = 0
    denied_approval_ids: set[str] = set()
    for a in approvals_in_win:
        asked_count += 1
        st = str(a.get("status") or "").upper()
        md = str(a.get("mode") or "").upper()
        if st == "ASK":
            pending_ask_count += 1
        elif st == "LOCK" or md in ("DENIED", "TIMEOUT_BLOCK", "NATIVE_DENIED"):
            approval_denied += 1
            aid = str(a.get("id") or "").strip()
            if aid:
                denied_approval_ids.add(aid)
        elif st in ("DONE", "APPROVED") or md in ("APPROVED", "NATIVE_APPROVED", "TIMEOUT_ALLOW"):
            approval_approved += 1
        bidx = max(0, min(bucket_count - 1, int((a["ts"] - filters["from"]) / bucket_ms)))
        series[bidx]["asked"] += 1
        if st == "LOCK" or md in ("DENIED", "TIMEOUT_BLOCK", "NATIVE_DENIED"):
            series[bidx]["blocked"] += 1

    policy_blocked = 0
    for sb_blk in sandbox_blocked_entries:
        sb_aid = str(sb_blk.get("approvalId") or "").strip()
        if not sb_aid:
            m_aid = _REASON_APPROVAL_ID_RE.search(str(sb_blk.get("reason") or ""))
            if m_aid and m_aid.group(1) in denied_approval_ids:
                sb_aid = m_aid.group(1)
        if sb_aid and sb_aid in denied_approval_ids:
            continue
        policy_blocked += 1
        bidx = max(0, min(bucket_count - 1, int((sb_blk["ts"] - filters["from"]) / bucket_ms)))
        series[bidx]["blocked"] += 1

    blocked_total = approval_denied + policy_blocked
    blocked_sandbox = blocked_total

    for b in series:
        b["costUsd"] = round(b["costUsd"], 4)

    t_from, t_to = filters["from"], filters["to"]
    sess_tool_lookup = {(s["profile"], s["sessionId"]): s["toolCallCount"] for s in snap["sessionRecords"]}
    sess_span_lookup: dict[tuple[str, str], float] = {}
    for s in snap["sessionRecords"]:
        st_ms = s["startedAt"]
        end_ms = s["lastActivityAt"]
        if st_ms > 0 and end_ms > st_ms:
            ov_start = max(st_ms, t_from)
            ov_end = min(end_ms, t_to)
            ov_sec = max(0.0, (ov_end - ov_start) / 1000.0) if ov_end > ov_start else 0.0
            sess_span_lookup[(s["profile"], s["sessionId"])] = min(1800.0, ov_sec)
        else:
            sess_span_lookup[(s["profile"], s["sessionId"])] = 0.0
    total_session_tools = sum(sess_tool_lookup.get(k, 0) for k in active_session_keys)
    active_wall_sec = sum(sess_span_lookup.get(k, 0.0) for k in active_session_keys)

    has_narrow_filter = bool(
        filters["provider"] or filters["model"] or filters["status"] or filters["q"]
    )
    tool_buckets = store.reader.query_tool_buckets(
        snap,
        from_ms=filters["from"],
        to_ms=filters["to"],
        workspace=filters["workspace"],
        agent=filters["agent"],
        session_keys=active_session_keys if has_narrow_filter else None,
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
            "avgLatencyMs": conn_obs_lat.get(name),
            "cells": heat_grid[name],
        }
        for name in top_connectors
    ]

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

    combined_tasks = sorted(
        [*approvals_in_win, *session_task_cards],
        key=lambda x: (1 if x.get("status") == "ASK" else 0, x.get("ts") or 0),
        reverse=True,
    )
    paged_tasks = combined_tasks[filters["offset"] : filters["offset"] + filters["limit"]]

    total_cost_usd = round(total_cost, 4)
    total_cache_savings_usd = round(total_sav, 4)
    active_sessions = len(active_session_keys)
    ended_sessions = 0
    running_sessions = 0
    root_sessions = 0
    sub_sessions = 0
    for sk in active_session_keys:
        srec = sessions_by_prof_sid.get(sk)
        if srec is None:
            ended_sessions += 1
            root_sessions += 1
            continue
        if srec.get("parentSessionId"):
            sub_sessions += 1
        else:
            root_sessions += 1
        s_ended_at = int(srec.get("endedAt") or 0)
        s_end_reason = str(srec.get("endReason") or "").strip()
        s_last_act = int(srec.get("lastActivityAt") or 0)
        if s_ended_at > 0 or s_end_reason:
            ended_sessions += 1
        elif s_last_act > 0 and (now - s_last_act) <= _RUNNING_SESSION_IDLE_MS:
            running_sessions += 1
        else:
            ended_sessions += 1
    window_clipped_sessions = sum(1 for sc in session_task_cards if sc.get("windowClipped"))

    # Only fall back to session-level tool_call_count on range='all' without narrow filters
    # (for legacy/synthetic DBs lacking a messages table); never fabricate tools in an empty time window.
    effective_tools = (
        total_conn_calls
        if total_conn_calls > 0
        else (total_session_tools if (filters["range"] == "all" and not has_narrow_filter) else 0)
    )

    span_hours = max(1.0 / 60.0, span_ms / 3_600_000.0)
    tasks_per_hour = round(total_tasks / span_hours)
    recent_tasks_per_min = round(total_tasks / span_minutes, 1)

    # Deduplicated command-guard accounting:
    # executed_actions covers auto-passed + approval-approved tool calls;
    # blocked_total and pending_ask_count were NOT executed so adding them yields exact total evaluated actions.
    executed_actions = max(effective_tools, approval_approved)
    total_guard_actions = executed_actions + blocked_total + pending_ask_count
    auto_passed = max(0, executed_actions - approval_approved)
    if total_guard_actions > 0:
        guard_auto_rate: Optional[float] = round((auto_passed / total_guard_actions) * 100.0, 1)
        guard_pass_rate: Optional[float] = round((executed_actions / total_guard_actions) * 100.0, 1)
        auto_rate = guard_auto_rate
        ask_rate = round((asked_count / total_guard_actions) * 100.0, 1)
    else:
        guard_auto_rate = None
        guard_pass_rate = None
        auto_rate = 100.0
        ask_rate = 0.0

    if asked_count > 0:
        approved_pct = max(
            0.0, min(100.0, round((max(0, asked_count - approval_denied) / asked_count) * 100.0, 1))
        )
    elif blocked_total > 0:
        sb_denom = max(blocked_total, effective_tools + blocked_total)
        approved_pct = max(
            0.0, min(100.0, round((max(0, sb_denom - blocked_total) / sb_denom) * 100.0, 1))
        )
    else:
        approved_pct = 100.0
    z_risk = compute_z_risk(total_tasks, asked_count, blocked_total)
    est_sec = active_wall_sec if active_wall_sec > 0 else (completed_tasks * 3.0 + effective_tools * 1.5)
    hours_saved = round(est_sec / 3600.0, 2)
    active_hours = round(active_wall_sec / 3600.0, 2)

    cache_hit_pct = compute_cache_hit_pct(inp_tok, cr_tok, cw_tok)

    tools_per_call = round(effective_tools / total_tasks, 1) if total_tasks > 0 else 0.0
    calls_per_session = round(total_tasks / active_sessions, 1) if active_sessions > 0 else 0.0
    avg_cost_per_call_usd = round(total_cost_usd / total_tasks, 4) if total_tasks > 0 else 0.0
    avg_cost_per_session_usd = round(total_cost_usd / active_sessions, 4) if active_sessions > 0 else 0.0
    effective_usd_per_mtok = round((total_cost_usd / total_tokens) * 1_000_000.0, 3) if total_tokens > 0 else 0.0

    top_tool_connectors: list[dict[str, Any]] = []
    if total_conn_calls > 0 and sorted_conns:
        for c_name, cnt in sorted_conns[:2]:
            top_tool_connectors.append(
                {
                    "name": c_name,
                    "calls": cnt,
                    "pct": round((cnt / total_conn_calls) * 100.0, 1),
                }
            )
        rest_conn_calls = sum(cnt for _, cnt in sorted_conns[2:])
        if rest_conn_calls > 0:
            top_tool_connectors.append(
                {
                    "name": "OTHER",
                    "isOther": True,
                    "calls": rest_conn_calls,
                    "pct": round((rest_conn_calls / total_conn_calls) * 100.0, 1),
                }
            )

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
            "sessions": active_sessions,
            "endedSessions": ended_sessions,
            "runningSessions": running_sessions,
            "rootSessions": root_sessions,
            "subSessions": sub_sessions,
            "windowClippedSessions": window_clipped_sessions,
            "apiCalls": total_tasks,
            "mainCalls": main_calls,
            "auxCalls": aux_calls,
            "callsPerSession": calls_per_session,
            "toolCalls": effective_tools,
            "topConnectors": top_tool_connectors,
            "guardActions": total_guard_actions,
            "guardAutoRate": guard_auto_rate,
            "guardPassRate": guard_pass_rate,
            "autoPassed": auto_passed,
            "asked": asked_count,
            "approvalApproved": approval_approved,
            "approvalDenied": approval_denied,
            "pendingAsk": pending_ask_count,
            "policyBlocked": policy_blocked,
            "blocked": blocked_total,
            # Legacy compatibility fields
            "signals": total_tasks + effective_tools,
            "delivered": active_sessions,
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

    seen_conns = store.reader.get_seen_connectors() | set(conn_totals.keys())
    total_connectors = max(len(CANONICAL_CONNECTORS), len(seen_conns), len(conn_totals))

    payload = {
        "pluginVersion": PLUGIN_VERSION,
        "apiVersion": API_VERSION,
        "ts": now,
        "uptimeSec": int((now - store.started_at) / 1000),
        "usdToCny": store.pricing.get_fx_rate(),
        "filters": {**filters, "bucketMs": bucket_ms},
        "host": dict(store.host_info),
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
        "tasksTotal": len(combined_tasks),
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
    cache_entry = {**payload, "_allTasks": combined_tasks}
    with store._lock:
        store._hud_cache[hud_ck] = cache_entry
        store._hud_cache.move_to_end(hud_ck)
        while len(store._hud_cache) > MAX_HUD_CACHE:
            store._hud_cache.popitem(last=False)
    return {**payload}


def get_live_pulse(
    store: Any,
    session_id: str = "",
    *,
    tz_offset_min: Optional[int] = None,
    project_aliases: Optional[dict[str, str]] = None,
    ignored_workspaces: Optional[list[str]] = None,
    include_all_profiles: Optional[bool] = None,
) -> dict[str, Any]:
    now = now_ms()
    if tz_offset_min is not None:
        clamped = max(-840, min(840, int(tz_offset_min)))
        local_tz = timezone(timedelta(minutes=-clamped))
        now_local = datetime.now(local_tz)
        day_start_ms = int(now_local.replace(hour=0, minute=0, second=0, microsecond=0).timestamp() * 1000)
    else:
        day_start_ms = int(datetime.now().replace(hour=0, minute=0, second=0, microsecond=0).timestamp() * 1000)
    recent_start_ms = now - 15 * 60_000

    snap = store._get_snapshot(
        project_aliases=project_aliases,
        ignored_workspaces=ignored_workspaces,
        include_all_profiles=include_all_profiles,
    )
    sid = str(session_id or "").strip()
    rv = store.runtime.data_version()
    ck = ("live_pulse", snap["snapshotKey"], rv, day_start_ms, sid, int(time.monotonic() // 2))
    cached = store._lru_get(store._analytics_cache, ck)
    if cached is not None:
        return {**cached, "ts": now, "usdToCny": store.pricing.get_fx_rate()}

    active_profile = getattr(store, "active_profile", "") or ""
    today_sids: set[tuple[str, str]] = set()
    t_calls = t_tok = t_in = t_cr = t_cw = 0
    t_cost = t_sav = 0.0
    today_model_stats: dict[str, list[Any]] = {}
    r_calls = 0

    s_calls = s_tok = s_in = s_cr = s_cw = 0
    s_cost = s_sav = 0.0
    s_model_stats: dict[str, list[Any]] = {}

    for r in snap["usageRecords"]:
        ts = r["ts"]
        prof = str(r.get("profile") or "")
        if ts >= day_start_ms:
            if r["sessionId"]:
                today_sids.add((prof, r["sessionId"]))
            t_calls += r["apiCalls"]
            t_tok += r["tokens"]
            t_in += r["inputTokens"]
            t_cr += r["cacheReadTokens"]
            t_cw += r["cacheWriteTokens"]
            t_cost += r["costUsd"]
            t_sav += r["cacheSavingsUsd"]
            mk = r["canonicalModel"] or r["model"]
            ms = today_model_stats.get(mk)
            if ms is None:
                today_model_stats[mk] = [r["costUsd"], r["tokens"], r["apiCalls"]]
            else:
                ms[0] += r["costUsd"]
                ms[1] += r["tokens"]
                ms[2] += r["apiCalls"]
        if ts >= recent_start_ms:
            r_calls += r["apiCalls"]
        # Focused status-bar session belongs to the active profile (prevents cross-profile SID collision)
        if sid and r["sessionId"] == sid and (not active_profile or prof == active_profile):
            s_calls += r["apiCalls"]
            s_tok += r["tokens"]
            s_in += r["inputTokens"]
            s_cr += r["cacheReadTokens"]
            s_cw += r["cacheWriteTokens"]
            s_cost += r["costUsd"]
            s_sav += r["cacheSavingsUsd"]
            smk = r["canonicalModel"] or r["model"]
            sms = s_model_stats.get(smk)
            if sms is None:
                s_model_stats[smk] = [r["costUsd"], r["tokens"], r["apiCalls"]]
            else:
                sms[0] += r["costUsd"]
                sms[1] += r["tokens"]
                sms[2] += r["apiCalls"]

    s_model = (
        max(s_model_stats.items(), key=lambda kv: (kv[1][0], kv[1][1], kv[1][2]))[0]
        if s_model_stats
        else ""
    )

    recent_approvals = store.runtime.list_approvals_in_range(recent_start_ms, now, profile=active_profile)
    _, recent_blk, _ = store.runtime.query_sandbox_logs(recent_start_ms, now, limit=1)
    pending = store.runtime.list_pending_approvals(limit=5, profile=active_profile)

    t_cache_pct = compute_cache_hit_pct(t_in, t_cr, t_cw)
    r_asked = len(recent_approvals)
    z_risk = compute_z_risk(r_calls, r_asked, recent_blk)

    session_summary: Optional[dict[str, Any]] = None
    if sid and (s_calls > 0 or s_tok > 0):
        session_summary = {
            "sessionId": sid,
            "apiCalls": s_calls,
            "tokens": s_tok,
            "costUsd": round(s_cost, 4),
            "cacheSavingsUsd": round(s_sav, 4),
            "cacheHitPct": compute_cache_hit_pct(s_in, s_cr, s_cw),
            "model": s_model,
        }

    top_model = (
        max(today_model_stats.items(), key=lambda kv: (kv[1][0], kv[1][1], kv[1][2]))[0]
        if today_model_stats
        else ""
    )

    result = {
        "ok": True,
        "pluginVersion": PLUGIN_VERSION,
        "apiVersion": API_VERSION,
        "activeProfile": active_profile or "default",
        "ts": now,
        "usdToCny": store.pricing.get_fx_rate(),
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
                "command": a.get("command") or "",
                "kind": a.get("kind") or "gate",
                "actionable": bool(a.get("actionable")),
                "readOnlyMirror": bool(a.get("readOnlyMirror")),
                "profile": a.get("profile") or active_profile or "default",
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
    store._lru_put(store._analytics_cache, ck, result, MAX_ANALYTICS_CACHE)
    return {**result}


def get_session_row_badges(
    store: Any,
    limit: int = 200,
    *,
    project_aliases: Optional[dict[str, str]] = None,
    ignored_workspaces: Optional[list[str]] = None,
    include_all_profiles: Optional[bool] = None,
) -> dict[str, Any]:
    cap = max(20, min(500, int(limit or 200)))
    snap = store._get_snapshot(
        project_aliases=project_aliases,
        ignored_workspaces=ignored_workspaces,
        include_all_profiles=include_all_profiles,
    )
    rv = store.runtime.data_version()
    fx = store.pricing.get_fx_rate()
    ck = (snap["snapshotKey"], rv, cap, fx)
    with store._lock:
        cached = store._session_badge_cache.get(cap)
        if cached and cached[0] == ck:
            store._session_badge_cache.move_to_end(cap)
            return cached[1]

    active_profile = getattr(store, "active_profile", "") or ""
    pending_map = store.runtime.pending_counts_by_session(profile=active_profile)
    agg: dict[str, dict[str, Any]] = {}
    for r in snap["usageRecords"]:
        sid = r["sessionId"]
        if not sid:
            continue
        # Desktop session sidebar belongs to the active profile; isolate even when include_all_profiles=True
        if active_profile and str(r.get("profile") or "") != active_profile:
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
            agg[sid] = {"apiCalls": 0, "tokens": 0, "in": 0, "cr": 0, "cw": 0, "costUsd": 0.0, "lastTs": now_ms()}

    ordered = sorted(agg.items(), key=lambda kv: (pending_map.get(kv[0], 0) > 0, kv[1]["lastTs"]), reverse=True)[:cap]
    sessions_map: dict[str, dict[str, Any]] = {}
    for sid, v in ordered:
        cache_pct = compute_cache_hit_pct(v["in"], v["cr"], v["cw"])
        sessions_map[sid] = {
            "costUsd": round(v["costUsd"], 4),
            "tokens": v["tokens"],
            "apiCalls": v["apiCalls"],
            "cachePct": cache_pct,
            "pendingAsk": pending_map.get(sid, 0),
        }

    result = {
        "ok": True,
        "ts": now_ms(),
        "usdToCny": fx,
        "count": len(sessions_map),
        "sessions": sessions_map,
    }
    with store._lock:
        store._session_badge_cache[cap] = (ck, result)
        store._session_badge_cache.move_to_end(cap)
        while len(store._session_badge_cache) > MAX_SESSION_BADGE_CACHE:
            store._session_badge_cache.popitem(last=False)
    return result
