"""Four-category deduplicated cost-waste diagnostics and evidence-backed workflow query engine."""
from __future__ import annotations

from typing import Any, Optional

from .analytics_common import (
    MAX_ANALYTICS_CACHE,
    compute_cache_hit_pct,
    filter_time_bucket,
    filter_usage,
    resolve_filters,
)
from .projects import canonicalize_project_key
from .sqlite_utils import discover_kanban_board_sources
from .workflow_attribution import (
    COST_UNIT_SCALE,
    build_attribution_ledger,
    summarize_run_cost,
    summarize_task_costs,
)

# Centralized diagnostic thresholds (Phase 2 may promote these into Settings)
LONG_SESSION_CALLS_THRESHOLD = 60
LOW_CACHE_MIN_PROMPT_TOKENS = 50_000
LOW_CACHE_MAX_HIT_PCT = 80.0

VALID_WORKFLOW_SORTS = frozenset({"rework", "cost", "rejections", "recent"})
VALID_SESSION_HINTS = frozenset({"", "longSession", "lowCache"})


def is_long_session(api_calls: int) -> bool:
    return int(api_calls or 0) >= LONG_SESSION_CALLS_THRESHOLD


def is_low_cache_session(input_tokens: int, cache_read_tokens: int, cache_write_tokens: int) -> bool:
    """Exact unrounded C4 threshold check: prompt >= 50,000 AND cacheRead / prompt < 0.80."""
    inp = max(0, int(input_tokens or 0))
    cr = max(0, int(cache_read_tokens or 0))
    cw = max(0, int(cache_write_tokens or 0))
    prompt = inp + cr + cw
    if prompt < LOW_CACHE_MIN_PROMPT_TOKENS:
        return False
    # Exact integer cross-multiplication avoids float rounding edge drift at 79.95% vs 80.0%
    return (cr * 100) < (prompt * 80)


def _units_to_usd(units: int) -> float:
    return round(units / float(COST_UNIT_SCALE), 4)


def _share_pct(part_units: int, total_units: int) -> Optional[float]:
    if total_units <= 0:
        return None
    return round((part_units / total_units) * 100.0, 1)


MAX_LEDGER_CACHE = 8


def _adaptive_time_bucket(filters: dict[str, Any]) -> tuple[Any, ...]:
    """Bucket relative query time bounds so rapid pagination/sorting hits cache while staying fresh."""
    rng = str(filters.get("range") or "")
    if rng == "all":
        return ("all", 0)
    if rng == "custom":
        return ("custom", int(filters.get("from") or 0), int(filters.get("to") or 0))
    if rng in ("live", "15m"):
        return filter_time_bucket(filters, step_sec=2)
    if rng in ("1h", "6h"):
        return filter_time_bucket(filters, step_sec=5)
    return filter_time_bucket(filters, step_sec=20)


def _get_or_build_ledger(
    store: Any,
    snap: dict[str, Any],
    *,
    include_all_profiles: bool,
) -> dict[str, Any]:
    """Build or retrieve the cached full-history workflow attribution ledger."""
    sources = discover_kanban_board_sources(
        store.hermes_home,
        include_all_profiles=include_all_profiles,
    )
    board_stamps = tuple(
        (str(s["sourceKey"]), str(s["realPath"]), store.evidence_reader.get_board_content_stamp(s))
        for s in sources
    )
    # Store (snap, ledger) in a dedicated _ledger_cache so high-cardinality query caches
    # never evict the full-history attribution ledger; verify identity with `is snap`.
    ck = ("workflow_ledger_v2", snap["snapshotKey"], include_all_profiles, board_stamps)
    ledger_cache = getattr(store, "_ledger_cache", store._analytics_cache)
    cached = store._lru_get(ledger_cache, ck)
    if cached is not None and cached[0] is snap:
        return cached[1]

    boards = [store.evidence_reader.load_board(s) for s in sources]
    ledger = build_attribution_ledger(snap, boards)
    # Re-anchor cache key on atomic post-read contentStamps so a subsequent heartbeat-only
    # write hits the exact same cache key immediately without rebuilding the ledger!
    final_board_stamps = tuple(
        (
            str(b["sourceKey"]),
            str(b["realPath"]),
            b["contentStamp"] if b.get("contentStamp") is not None else ("raw_stat", b.get("stamp")),
        )
        for b in boards
    )
    final_ck = ("workflow_ledger_v2", snap["snapshotKey"], include_all_profiles, final_board_stamps)
    ledger["ledgerCacheKey"] = final_ck
    if not ledger.get("snapshotUnstable"):
        store._lru_put(ledger_cache, final_ck, (snap, ledger), MAX_LEDGER_CACHE)
    return ledger


def _aggregate_workflow_metrics(
    wf: dict[str, Any],
    task_facts: dict[tuple[str, str], dict[str, Any]],
    *,
    window_from: Optional[int] = None,
    window_to: Optional[int] = None,
    allowed_usage_ids: Optional[set[str]] = None,
    has_narrow_filter: bool = False,
) -> dict[str, Any]:
    """Aggregate mutually-exclusive breakdown, diagnostics, coverage, and evidence across a workflow's unique tasks."""
    skey = wf["sourceKey"]
    bd_units = {
        "initialNormalUsd": 0,
        "reworkNormalUsd": 0,
        "failureUsd": 0,
        "blockedUsd": 0,
        "otherUsd": 0,
    }
    post_rej_units = 0
    fail_rework_units = 0
    total_tokens = 0
    total_calls = 0
    total_savings_units = 0
    active_duration_ms = 0
    rejection_count = 0
    failure_run_count = 0
    blocked_run_count = 0
    total_runs = 0
    window_run_count = 0
    attributed_runs = 0
    shared_runs = 0
    excluded_profile_runs = 0
    isolation_excluded_runs = 0
    external_excluded_runs = 0
    unwindowable_excluded_runs = 0
    unresolved_runs = 0
    unpriced_runs = 0
    local_free_runs = 0
    roles: set[str] = set()
    isolation_excluded_profiles: set[str] = set()
    external_excluded_labels: set[str] = set()
    any_in_window = False
    schema_all_ok = True
    first_ts = 0
    last_ts = 0

    for tid in wf["taskIds"]:
        tf = task_facts.get((skey, tid))
        if tf is None:
            continue
        if not (tf.get("hasTaskRuns") and tf.get("hasTaskEvents") and tf.get("schemaComplete", True)):
            schema_all_ok = False
        rejection_count += int(tf.get("rejectionCount") or 0)
        failure_run_count += int(tf.get("failureRunCount") or 0)
        blocked_run_count += int(tf.get("blockedRunCount") or 0)

        for t_ts in (tf.get("createdAt") or 0, tf.get("startedAt") or 0):
            if t_ts > 0 and (first_ts == 0 or t_ts < first_ts):
                first_ts = t_ts
        for t_ts in (tf.get("completedAt") or 0, tf.get("startedAt") or 0, tf.get("createdAt") or 0):
            if t_ts > last_ts:
                last_ts = t_ts
        for rf in tf.get("runs") or ():
            r_end = int(rf.get("endedAt") or rf.get("startedAt") or 0)
            if r_end > last_ts:
                last_ts = r_end

        st = summarize_task_costs(
            tf,
            window_from=window_from,
            window_to=window_to,
            allowed_usage_ids=allowed_usage_ids,
            has_narrow_filter=has_narrow_filter,
        )
        if st["inFilterWindow"]:
            any_in_window = True
        window_run_count += int(st.get("windowRunCount") or 0)
        for k, v in st["breakdownUnits"].items():
            bd_units[k] += int(v)
        post_rej_units += int(st["diagnostics"].get("postRejectionUnits", round(float(st["diagnostics"]["postRejectionUsd"]) * COST_UNIT_SCALE)))
        fail_rework_units += int(st["diagnostics"].get("failureDuringReworkUnits", round(float(st["diagnostics"]["failureDuringReworkUsd"]) * COST_UNIT_SCALE)))
        total_tokens += int(st["tokens"])
        total_calls += int(st["apiCalls"])
        total_savings_units += int(st.get("cacheSavingsUnits", round(float(st["cacheSavingsUsd"]) * COST_UNIT_SCALE)))
        active_duration_ms += int(st["activeDurationMs"])
        cov = st["coverage"]
        total_runs += cov["totalRuns"]
        attributed_runs += cov["attributedRuns"]
        shared_runs += cov["sharedRuns"]
        excluded_profile_runs += cov["excludedProfileRuns"]
        isolation_excluded_runs += cov.get("isolationExcludedRuns", 0)
        external_excluded_runs += cov.get("externalExcludedRuns", 0)
        unwindowable_excluded_runs += int(st.get("unwindowableExcludedRuns") or 0)
        unresolved_runs += cov["unresolvedRuns"]
        unpriced_runs += cov["unpricedRuns"]
        local_free_runs += cov["localFreeRuns"]
        roles.update(st["roles"])
        isolation_excluded_profiles.update(st.get("isolationExcludedProfiles") or ())
        external_excluded_labels.update(st.get("externalExcludedLabels") or ())

    total_units = sum(bd_units.values())
    if not schema_all_ok or total_runs == 0 or attributed_runs == 0:
        evidence = "none"
    elif excluded_profile_runs == 0 and unresolved_runs == 0 and shared_runs == 0 and unpriced_runs == 0:
        evidence = "full"
    else:
        evidence = "partial"

    root_tf = task_facts.get((skey, wf["rootTaskId"])) or {}
    wall_duration_ms = 0
    if first_ts > 0 and last_ts > first_ts:
        wall_duration_ms = last_ts - first_ts

    return {
        "totalCostUsd": _units_to_usd(total_units),
        "totalCostUnits": total_units,
        "cacheSavingsUsd": _units_to_usd(total_savings_units),
        "tokens": total_tokens,
        "apiCalls": total_calls,
        "inFilterWindow": any_in_window,
        "breakdown": {k: _units_to_usd(v) for k, v in bd_units.items()},
        "breakdownUnits": bd_units,
        "diagnostics": {
            "postRejectionUsd": _units_to_usd(post_rej_units),
            "failureDuringReworkUsd": _units_to_usd(fail_rework_units),
        },
        "rejectionCount": rejection_count,
        "failureRunCount": failure_run_count,
        "blockedRunCount": blocked_run_count,
        "taskCount": len(wf["taskIds"]),
        "runCount": total_runs,
        "windowRunCount": window_run_count,
        "roles": sorted(roles),
        "evidence": evidence,
        "coverage": {
            "totalRuns": total_runs,
            "attributedRuns": attributed_runs,
            "sharedRuns": shared_runs,
            "excludedProfileRuns": excluded_profile_runs,
            "isolationExcludedRuns": isolation_excluded_runs,
            "externalExcludedRuns": external_excluded_runs,
            "unresolvedRuns": unresolved_runs,
            "unpricedRuns": unpriced_runs,
            "localFreeRuns": local_free_runs,
        },
        "unwindowableExcludedRuns": unwindowable_excluded_runs,
        "isolationExcludedProfiles": sorted(isolation_excluded_profiles),
        "externalExcludedLabels": sorted(external_excluded_labels),
        "firstTs": first_ts,
        "lastTs": last_ts,
        "wallDurationMs": wall_duration_ms,
        "activeDurationMs": active_duration_ms,
        "title": str(root_tf.get("title") or wf["rootTaskId"]),
        "status": str(root_tf.get("status") or "todo"),
    }


def _workflow_matches_workspace(
    wf: dict[str, Any],
    ws_filter: str,
    project_aliases: Optional[dict[str, str]],
) -> bool:
    if not ws_filter:
        return True
    return (
        wf["workspace"] == ws_filter
        or canonicalize_project_key(wf["workspace"], aliases=project_aliases) == ws_filter
        or canonicalize_project_key(wf["board"], aliases=project_aliases) == ws_filter
    )


def _workflow_matches_query(
    wf: dict[str, Any],
    task_facts: dict[tuple[str, str], dict[str, Any]],
    needle: str,
) -> bool:
    if not needle:
        return True
    skey = wf["sourceKey"]
    if (
        needle in wf["board"].lower()
        or needle in wf["workspace"].lower()
        or needle in wf["rootTaskId"].lower()
    ):
        return True
    for tid in wf["taskIds"]:
        if needle in tid.lower():
            return True
        tf = task_facts.get((skey, tid))
        if tf is None:
            continue
        if needle in str(tf.get("title") or "").lower():
            return True
        for rf in tf.get("runs") or ():
            if needle in str(rf.get("profile") or "").lower():
                return True
    return False


def get_cost_diagnostics(
    store: Any,
    raw_filters: Optional[dict[str, Any]] = None,
    *,
    exclude_cron: bool = False,
    project_aliases: Optional[dict[str, str]] = None,
    ignored_workspaces: Optional[list[str]] = None,
    include_all_profiles: Optional[bool] = None,
) -> dict[str, Any]:
    """Compute deduplicated optimization-hint headline total + 4-category cost waste diagnostics."""
    inc_all = store.include_all_profiles if include_all_profiles is None else bool(include_all_profiles)
    snap = store._get_snapshot(
        project_aliases=project_aliases,
        ignored_workspaces=ignored_workspaces,
        include_all_profiles=inc_all,
    )
    filters = resolve_filters(raw_filters, "7d", snap["bounds"])
    excl_cron = bool(exclude_cron)
    ledger = _get_or_build_ledger(store, snap, include_all_profiles=inc_all)

    filtered_rows = filter_usage(snap["usageRecords"], filters)
    allowed_ids = {str(r["id"]) for r in filtered_rows}

    # Build per-record conserved integer units map keyed by id(u) (collision-free even if u["id"] collides)
    total_cost_units = 0
    allowed_obj_ids: set[int] = set()
    usage_units_by_oid: dict[int, int] = {}
    session_agg: dict[tuple[str, str], dict[str, Any]] = {}
    sessions_by_prof_sid = snap.get("sessionsByProfSid") or {}

    for u in filtered_rows:
        oid = id(u)
        allowed_obj_ids.add(oid)
        u_units = round(float(u.get("costUsd") or 0.0) * COST_UNIT_SCALE)
        usage_units_by_oid[oid] = u_units
        total_cost_units += u_units

        ps_key = (str(u.get("profile") or ""), str(u.get("sessionId") or ""))
        if not ps_key[1]:
            continue
        sa = session_agg.get(ps_key)
        if sa is None:
            srec = sessions_by_prof_sid.get(ps_key)
            clean_title = (
                str(srec.get("title") or "")
                if srec is not None and srec.get("title")
                else str(u.get("title") or ps_key[1])
            )
            sa = {
                "profile": ps_key[0],
                "sessionId": ps_key[1],
                "title": clean_title,
                "channel": str(u.get("channel") or "cli").lower(),
                "workspace": str(u.get("workspace") or ""),
                "apiCalls": 0,
                "tokens": 0,
                "inputTokens": 0,
                "cacheReadTokens": 0,
                "cacheWriteTokens": 0,
                "costUnits": 0,
                "usageOids": [],
            }
            session_agg[ps_key] = sa
        if u.get("recordKind") == "main" and sa["title"].startswith("[aux:"):
            sa["title"] = str(u.get("title") or sa["title"])
        sa["apiCalls"] += int(u.get("apiCalls") or 0)
        sa["tokens"] += int(u.get("tokens") or 0)
        sa["inputTokens"] += int(u.get("inputTokens") or 0)
        sa["cacheReadTokens"] += int(u.get("cacheReadTokens") or 0)
        sa["cacheWriteTokens"] += int(u.get("cacheWriteTokens") or 0)
        sa["costUnits"] += u_units
        sa["usageOids"].append(oid)

    # Track per-usageRecord units claimed by each of the 4 categories
    rework_units_by_oid: dict[int, int] = {}
    anomaly_units_by_oid: dict[int, int] = {}
    long_units_by_oid: dict[int, int] = {}
    low_cache_units_by_oid: dict[int, int] = {}

    # Categories 1 & 2: Rework & Anomaly (from conserved Run allocations filtered to allowed_ids)
    rework_total_units = 0
    post_rejection_total_units = 0
    failure_total_units = 0
    blocked_total_units = 0
    rework_task_keys: set[tuple[str, str]] = set()
    anomaly_task_keys: set[tuple[str, str]] = set()
    total_rejections = 0
    total_failure_runs = 0
    total_blocked_runs = 0

    task_facts = ledger["taskFacts"]
    run_facts = ledger["runFacts"]

    # Map each (sourceKey, taskId) -> owning workflow(s) so worstTarget uses the exact same filtered allocations
    wf_by_key: dict[str, dict[str, Any]] = {}
    wfs_by_task: dict[tuple[str, str], list[str]] = {}
    for wf in ledger["workflows"]:
        wfk = wf["workflowKey"]
        wf_by_key[wfk] = wf
        skey = wf["sourceKey"]
        for tid in wf["taskIds"]:
            wfs_by_task.setdefault((skey, tid), []).append(wfk)

    rework_units_by_wf: dict[str, int] = {}
    anomaly_units_by_wf: dict[str, int] = {}
    rej_count_by_wf: dict[str, int] = {}
    fail_count_by_wf: dict[str, int] = {}
    blk_count_by_wf: dict[str, int] = {}
    cron_excl_sessions: set[tuple[str, str]] = set()
    cron_excl_units_by_oid: dict[int, int] = {}

    has_narrow_filter = bool(
        filters["agent"] or filters["provider"] or filters["model"] or filters["status"]
    )
    for rk, rf in run_facts.items():
        if rf["attributionStatus"] == "profile_excluded":
            continue
        tkey = (rf["sourceKey"], rf["taskId"])
        tf = task_facts.get(tkey)
        if tf is None:
            continue
        if filters["workspace"] and not _workflow_matches_workspace(
            {"workspace": tf["workspace"], "board": tf["board"]},
            filters["workspace"],
            project_aliases,
        ):
            continue

        res_ax = rf["resultAxis"]
        stage = rf["workStage"]
        wf_keys_for_task = wfs_by_task.get(tkey) or ()
        run_in_window = False
        allocs = rf.get("allocations") or ()
        for alloc in allocs:
            u_obj = alloc["usage"]
            oid = id(u_obj)
            if oid not in allowed_obj_ids:
                continue
            cu = int(alloc["costUnits"])
            if excl_cron and str(u_obj.get("channel") or "").lower() == "cron":
                if (res_ax == "normal" and stage == "rework") or res_ax in ("failure", "blocked"):
                    ps_k = (str(u_obj.get("profile") or ""), str(u_obj.get("sessionId") or ""))
                    if ps_k[1]:
                        cron_excl_sessions.add(ps_k)
                    cron_excl_units_by_oid[oid] = min(
                        usage_units_by_oid.get(oid, cu),
                        cron_excl_units_by_oid.get(oid, 0) + cu,
                    )
                continue
            run_in_window = True
            if stage == "rework":
                post_rejection_total_units += cu
            if res_ax == "normal" and stage == "rework":
                rework_units_by_oid[oid] = rework_units_by_oid.get(oid, 0) + cu
                rework_total_units += cu
                rework_task_keys.add(tkey)
                for wfk in wf_keys_for_task:
                    rework_units_by_wf[wfk] = rework_units_by_wf.get(wfk, 0) + cu
            elif res_ax == "failure":
                anomaly_units_by_oid[oid] = anomaly_units_by_oid.get(oid, 0) + cu
                failure_total_units += cu
                anomaly_task_keys.add(tkey)
                for wfk in wf_keys_for_task:
                    anomaly_units_by_wf[wfk] = anomaly_units_by_wf.get(wfk, 0) + cu
            elif res_ax == "blocked":
                anomaly_units_by_oid[oid] = anomaly_units_by_oid.get(oid, 0) + cu
                blocked_total_units += cu
                anomaly_task_keys.add(tkey)
                for wfk in wf_keys_for_task:
                    anomaly_units_by_wf[wfk] = anomaly_units_by_wf.get(wfk, 0) + cu

        # Also count 0-usage failed/blocked/rejection runs whose timestamp falls in window when no narrow usage filter is active
        if not run_in_window and not allocs and not has_narrow_filter and not filters["q"]:
            r_start = int(rf.get("startedAt") or 0)
            r_end = int(rf.get("endedAt") or r_start)
            if r_start > 0 and r_end >= filters["from"] and r_start <= filters["to"]:
                run_in_window = True
                if res_ax in ("failure", "blocked"):
                    anomaly_task_keys.add(tkey)

        if run_in_window:
            if rf["isRejection"]:
                total_rejections += 1
                for wfk in wf_keys_for_task:
                    rej_count_by_wf[wfk] = rej_count_by_wf.get(wfk, 0) + 1
            if res_ax == "failure":
                total_failure_runs += 1
                for wfk in wf_keys_for_task:
                    fail_count_by_wf[wfk] = fail_count_by_wf.get(wfk, 0) + 1
            elif res_ax == "blocked":
                total_blocked_runs += 1
                for wfk in wf_keys_for_task:
                    blk_count_by_wf[wfk] = blk_count_by_wf.get(wfk, 0) + 1

    anomaly_total_units = failure_total_units + blocked_total_units

    # Evidence summary across matching workflows (aligned with get_workflows() Hero summary口径)
    full_chains = 0
    partial_chains = 0
    none_chains = 0
    wf_total_cost_units = 0
    wf_total_tasks = 0
    wf_total_rejections = 0
    scoped_iso_profiles: set[str] = set()
    scoped_ext_labels: set[str] = set()

    wf_usage_rows = (
        filter_usage(snap["usageRecords"], {**filters, "q": ""})
        if filters["q"]
        else filtered_rows
    )
    allowed_ids_all_wf = {str(u["id"]) for u in wf_usage_rows}
    for wf in ledger["workflows"]:
        if not _workflow_matches_workspace(wf, filters["workspace"], project_aliases):
            continue
        if filters["q"] and not _workflow_matches_query(wf, task_facts, filters["q"].lower()):
            continue
        m_all = _aggregate_workflow_metrics(
            wf,
            task_facts,
            window_from=filters["from"],
            window_to=filters["to"],
            allowed_usage_ids=allowed_ids_all_wf,
            has_narrow_filter=has_narrow_filter,
        )
        if not m_all["inFilterWindow"] and m_all["totalCostUnits"] == 0 and (filters["range"] != "all" or has_narrow_filter):
            continue
        ev = m_all["evidence"]
        if ev == "full":
            full_chains += 1
        elif ev == "partial":
            partial_chains += 1
        else:
            none_chains += 1
        wf_total_cost_units += int(m_all["totalCostUnits"])
        wf_total_tasks += int(m_all["taskCount"])
        wf_total_rejections += int(m_all["rejectionCount"])
        scoped_iso_profiles.update(m_all.get("isolationExcludedProfiles") or ())
        scoped_ext_labels.update(m_all.get("externalExcludedLabels") or ())

    # Compute worst_rework_wf & worst_anomaly_wf strictly from the same filtered allocations
    worst_rework_wf: Optional[dict[str, Any]] = None
    for wfk, rw_u in sorted(rework_units_by_wf.items(), key=lambda kv: (-kv[1], kv[0])):
        if rw_u <= 0:
            continue
        wf = wf_by_key.get(wfk)
        if wf is None:
            continue
        root_tf = task_facts.get((wf["sourceKey"], wf["rootTaskId"])) or {}
        worst_rework_wf = {
            "workflowKey": wfk,
            "sourceKey": wf["sourceKey"],
            "board": wf["board"],
            "taskId": wf["rootTaskId"],
            "title": root_tf.get("title") or wf["rootTaskId"],
            "costUsd": _units_to_usd(rw_u),
            "rejectionCount": rej_count_by_wf.get(wfk, 0),
        }
        break

    worst_anomaly_wf: Optional[dict[str, Any]] = None
    for wfk, an_u in sorted(anomaly_units_by_wf.items(), key=lambda kv: (-kv[1], kv[0])):
        if an_u <= 0:
            continue
        wf = wf_by_key.get(wfk)
        if wf is None:
            continue
        root_tf = task_facts.get((wf["sourceKey"], wf["rootTaskId"])) or {}
        worst_anomaly_wf = {
            "workflowKey": wfk,
            "sourceKey": wf["sourceKey"],
            "board": wf["board"],
            "taskId": wf["rootTaskId"],
            "title": root_tf.get("title") or wf["rootTaskId"],
            "costUsd": _units_to_usd(an_u),
            "failureRunCount": fail_count_by_wf.get(wfk, 0),
            "blockedRunCount": blk_count_by_wf.get(wfk, 0),
        }
        break

    # Categories 3 & 4: High-call Long Sessions & Low-Cache Exposure (by composite (profile, sid))
    long_total_units = 0
    long_session_count = 0
    long_total_calls = 0
    long_total_input = 0
    long_cron_excluded_units = 0
    long_cron_excluded_sessions = 0
    worst_long_sess: Optional[dict[str, Any]] = None

    low_cache_total_units = 0
    low_cache_session_count = 0
    low_cache_by_channel: dict[str, dict[str, Any]] = {}
    worst_low_cache_sess: Optional[dict[str, Any]] = None
    cron_excluded_units = 0
    cron_excluded_sessions = 0

    for sa in session_agg.values():
        calls = sa["apiCalls"]
        inp = sa["inputTokens"]
        cr = sa["cacheReadTokens"]
        cw = sa["cacheWriteTokens"]
        prompt = inp + cr + cw
        s_units = sa["costUnits"]
        ch = sa["channel"]

        if is_long_session(calls):
            if excl_cron and ch == "cron":
                long_cron_excluded_units += s_units
                long_cron_excluded_sessions += 1
                cron_excl_sessions.add((sa["profile"], sa["sessionId"]))
                for oid in sa["usageOids"]:
                    cron_excl_units_by_oid[oid] = usage_units_by_oid[oid]
            else:
                long_session_count += 1
                long_total_units += s_units
                long_total_calls += calls
                long_total_input += inp + cr + cw
                for oid in sa["usageOids"]:
                    long_units_by_oid[oid] = usage_units_by_oid[oid]
                if worst_long_sess is None or s_units > worst_long_sess["_units"]:
                    worst_long_sess = {
                        "_units": s_units,
                        "sessionId": sa["sessionId"],
                        "profile": sa["profile"],
                        "title": sa["title"],
                        "channel": ch,
                        "costUsd": _units_to_usd(s_units),
                        "apiCalls": calls,
                        "avgInputPerCall": round(prompt / calls) if calls > 0 else None,
                    }

        if is_low_cache_session(inp, cr, cw):
            if excl_cron and ch == "cron":
                cron_excluded_units += s_units
                cron_excluded_sessions += 1
                cron_excl_sessions.add((sa["profile"], sa["sessionId"]))
                for oid in sa["usageOids"]:
                    cron_excl_units_by_oid[oid] = usage_units_by_oid[oid]
            else:
                low_cache_session_count += 1
                low_cache_total_units += s_units
                for oid in sa["usageOids"]:
                    low_cache_units_by_oid[oid] = usage_units_by_oid[oid]
                ch_entry = low_cache_by_channel.setdefault(
                    ch,
                    {"channel": ch, "costUnits": 0, "sessions": 0, "inputTokens": 0, "cacheReadTokens": 0, "cacheWriteTokens": 0},
                )
                ch_entry["costUnits"] += s_units
                ch_entry["sessions"] += 1
                ch_entry["inputTokens"] += inp
                ch_entry["cacheReadTokens"] += cr
                ch_entry["cacheWriteTokens"] += cw

                if worst_low_cache_sess is None or s_units > worst_low_cache_sess["_units"]:
                    worst_low_cache_sess = {
                        "_units": s_units,
                        "sessionId": sa["sessionId"],
                        "profile": sa["profile"],
                        "title": sa["title"],
                        "channel": ch,
                        "costUsd": _units_to_usd(s_units),
                        "cacheHitPct": compute_cache_hit_pct(inp, cr, cw),
                        "promptTokens": prompt,
                    }

    if worst_long_sess is not None:
        worst_long_sess.pop("_units", None)
    if worst_low_cache_sess is not None:
        worst_low_cache_sess.pop("_units", None)

    by_channel_list = [
        {
            "channel": c["channel"],
            "costUsd": _units_to_usd(c["costUnits"]),
            "sessions": c["sessions"],
            "cacheHitPct": compute_cache_hit_pct(c["inputTokens"], c["cacheReadTokens"], c["cacheWriteTokens"]),
        }
        for c in sorted(low_cache_by_channel.values(), key=lambda x: x["costUnits"], reverse=True)
    ]

    # Exact deduplicated headline total across all 4 categories:
    # For each usageRecord u, rework & anomaly are mutually exclusive subsets of u, while longSession/lowCache cover u.
    # Thus exact union measure per record u is min(u_units, max(rework_u + anomaly_u, long_u, low_cache_u)).
    dedup_hint_units = 0
    for oid, u_units in usage_units_by_oid.items():
        wf_part = min(u_units, rework_units_by_oid.get(oid, 0) + anomaly_units_by_oid.get(oid, 0))
        sess_part = max(long_units_by_oid.get(oid, 0), low_cache_units_by_oid.get(oid, 0))
        dedup_hint_units += min(u_units, max(wf_part, sess_part))

    scoped_cross_incomplete = (not inc_all) and (len(scoped_iso_profiles) > 0)
    scoped_ext_incomplete = len(scoped_ext_labels) > 0
    total_chains = full_chains + partial_chains + none_chains
    wf_evidence = (
        "none"
        if total_chains == 0 or (full_chains == 0 and partial_chains == 0)
        else (
            "full"
            if (partial_chains == 0 and none_chains == 0 and not scoped_cross_incomplete and not scoped_ext_incomplete)
            else "partial"
        )
    )

    return {
        "filters": filters,
        "usdToCny": store.pricing.get_fx_rate(),
        "excludeCron": excl_cron,
        "includeAllProfiles": inc_all,
        "thresholds": {
            "longSessionCalls": LONG_SESSION_CALLS_THRESHOLD,
            "lowCacheMinPromptTokens": LOW_CACHE_MIN_PROMPT_TOKENS,
            "lowCacheMaxHitPct": LOW_CACHE_MAX_HIT_PCT,
        },
        "totalCostUsd": _units_to_usd(total_cost_units),
        "dedupHintCostUsd": _units_to_usd(dedup_hint_units),
        "dedupHintSharePct": _share_pct(dedup_hint_units, total_cost_units),
        "cronExcluded": {
            "sessions": len(cron_excl_sessions),
            "costUsd": _units_to_usd(sum(cron_excl_units_by_oid.values())),
        },
        "crossProfileIncomplete": scoped_cross_incomplete,
        "excludedProfiles": sorted(scoped_iso_profiles),
        "externalIncomplete": scoped_ext_incomplete,
        "externalExcludedLabels": sorted(scoped_ext_labels),
        "snapshotUnstable": ledger["snapshotUnstable"],
        "evidenceSummary": {
            "totalChains": total_chains,
            "fullChains": full_chains,
            "partialChains": partial_chains,
            "noneChains": none_chains,
            "totalCostUsd": _units_to_usd(wf_total_cost_units),
            "totalTasks": wf_total_tasks,
            "totalRejections": wf_total_rejections,
        },
        "categories": {
            "rework": {
                "costUsd": _units_to_usd(rework_total_units),
                "postRejectionCostUsd": _units_to_usd(post_rejection_total_units),
                "sharePct": _share_pct(rework_total_units, total_cost_units),
                "affectedTasks": len(rework_task_keys),
                "totalRejections": total_rejections,
                "evidence": wf_evidence,
                "worstTarget": worst_rework_wf,
            },
            "anomaly": {
                "costUsd": _units_to_usd(anomaly_total_units),
                "failureCostUsd": _units_to_usd(failure_total_units),
                "blockedCostUsd": _units_to_usd(blocked_total_units),
                "sharePct": _share_pct(anomaly_total_units, total_cost_units),
                "affectedTasks": len(anomaly_task_keys),
                "failureRuns": total_failure_runs,
                "blockedRuns": total_blocked_runs,
                "evidence": wf_evidence,
                "worstTarget": worst_anomaly_wf,
            },
            "longSession": {
                "costUsd": _units_to_usd(long_total_units),
                "sharePct": _share_pct(long_total_units, total_cost_units),
                "affectedSessions": long_session_count,
                "cronExcludedCostUsd": _units_to_usd(long_cron_excluded_units),
                "cronExcludedSessions": long_cron_excluded_sessions,
                "avgInputPerCall": round(long_total_input / long_total_calls) if long_total_calls > 0 else None,
                "evidence": "full" if session_agg else "none",
                "worstTarget": worst_long_sess,
            },
            "lowCache": {
                "costUsd": _units_to_usd(low_cache_total_units),
                "sharePct": _share_pct(low_cache_total_units, total_cost_units),
                "affectedSessions": low_cache_session_count,
                "cronExcludedCostUsd": _units_to_usd(cron_excluded_units),
                "cronExcludedSessions": cron_excluded_sessions,
                "byChannel": by_channel_list[:8],
                "evidence": "full" if session_agg else "none",
                "worstTarget": worst_low_cache_sess,
            },
        },
    }


def get_workflows(
    store: Any,
    raw_filters: Optional[dict[str, Any]] = None,
    *,
    sort: str = "rework",
    project_aliases: Optional[dict[str, str]] = None,
    ignored_workspaces: Optional[list[str]] = None,
    include_all_profiles: Optional[bool] = None,
) -> dict[str, Any]:
    """Return paginated, stably attributed workflow summaries (no raw/unsanitized reason text in list)."""
    inc_all = store.include_all_profiles if include_all_profiles is None else bool(include_all_profiles)
    snap = store._get_snapshot(
        project_aliases=project_aliases,
        ignored_workspaces=ignored_workspaces,
        include_all_profiles=inc_all,
    )
    filters = resolve_filters(raw_filters, "7d", snap["bounds"])
    sort_key = sort if sort in VALID_WORKFLOW_SORTS else "rework"
    ledger = _get_or_build_ledger(store, snap, include_all_profiles=inc_all)
    alias_key = tuple(sorted((project_aliases or {}).items()))
    wf_ck = (
        "workflows_list_v1",
        snap["snapshotKey"],
        ledger.get("ledgerCacheKey"),
        inc_all,
        _adaptive_time_bucket(filters),
        filters["workspace"],
        filters["agent"],
        filters["provider"],
        filters["model"],
        filters["status"],
        filters["q"],
        sort_key,
        alias_key,
    )
    cached_entry = store._lru_get(store._analytics_cache, wf_ck)
    if cached_entry is not None and cached_entry[0] is snap and cached_entry[1] is ledger:
        bundle = cached_entry[2]
        items = bundle["items"]
        total = bundle["total"]
        offset = filters["offset"]
        limit = filters["limit"]
        page = items[offset : offset + limit]
        return {
            "filters": filters,
            "usdToCny": store.pricing.get_fx_rate(),
            "includeAllProfiles": inc_all,
            "sort": sort_key,
            "total": total,
            "hasMore": (offset + len(page)) < total,
            "crossProfileIncomplete": bundle["crossProfileIncomplete"],
            "excludedProfiles": bundle["excludedProfiles"],
            "externalIncomplete": bundle["externalIncomplete"],
            "externalExcludedLabels": bundle["externalExcludedLabels"],
            "snapshotUnstable": bundle["snapshotUnstable"],
            "summary": bundle["summary"],
            "evidenceSummary": bundle["evidenceSummary"],
            "workflows": page,
        }

    task_facts = ledger["taskFacts"]

    usage_filters_no_q = {**filters, "q": ""}
    filtered_no_q = filter_usage(snap["usageRecords"], usage_filters_no_q)
    allowed_ids = {str(r["id"]) for r in filtered_no_q}
    has_narrow_filter = bool(
        filters["agent"] or filters["provider"] or filters["model"] or filters["status"]
    )
    needle = filters["q"].lower()

    items: list[dict[str, Any]] = []
    full_chains = 0
    partial_chains = 0
    none_chains = 0
    scoped_iso_profiles: set[str] = set()
    scoped_ext_labels: set[str] = set()
    total_wf_cost_units = 0

    for wf in ledger["workflows"]:
        if not _workflow_matches_workspace(wf, filters["workspace"], project_aliases):
            continue
        if not _workflow_matches_query(wf, task_facts, needle):
            continue

        win_m = _aggregate_workflow_metrics(
            wf,
            task_facts,
            window_from=filters["from"],
            window_to=filters["to"],
            allowed_usage_ids=allowed_ids,
            has_narrow_filter=has_narrow_filter,
        )
        if not win_m["inFilterWindow"] and win_m["totalCostUnits"] == 0 and (filters["range"] != "all" or has_narrow_filter):
            continue

        life_m = (
            win_m
            if filters["range"] == "all"
            and not any(filters[k] for k in ("workspace", "agent", "provider", "model", "status"))
            else _aggregate_workflow_metrics(wf, task_facts)
        )

        ev = win_m["evidence"]
        if ev == "full":
            full_chains += 1
        elif ev == "partial":
            partial_chains += 1
        else:
            none_chains += 1
        scoped_iso_profiles.update(win_m.get("isolationExcludedProfiles") or ())
        scoped_ext_labels.update(win_m.get("externalExcludedLabels") or ())
        total_wf_cost_units += int(win_m["totalCostUnits"])

        comparable_life_runs = max(0, life_m["runCount"] - int(life_m.get("unwindowableExcludedRuns") or 0))
        window_truncated = (
            life_m["totalCostUnits"] > win_m["totalCostUnits"]
            or (
                filters["range"] != "all"
                and win_m["windowRunCount"] < comparable_life_runs
            )
        )

        items.append(
            {
                "workflowKey": wf["workflowKey"],
                "sourceKey": wf["sourceKey"],
                "board": wf["board"],
                "workspace": wf["workspace"],
                "rootTaskId": wf["rootTaskId"],
                "relationSource": wf["relationSource"],
                "title": win_m["title"],
                "status": win_m["status"],
                "taskCount": win_m["taskCount"],
                "runCount": win_m["runCount"],
                "rejectionCount": win_m["rejectionCount"],
                "failureRunCount": win_m["failureRunCount"],
                "blockedRunCount": win_m["blockedRunCount"],
                "totalCostUsd": win_m["totalCostUsd"],
                "lifecycleCostUsd": life_m["totalCostUsd"],
                "windowTruncated": window_truncated,
                "cacheSavingsUsd": win_m["cacheSavingsUsd"],
                "tokens": win_m["tokens"],
                "apiCalls": win_m["apiCalls"],
                "breakdown": win_m["breakdown"],
                "diagnostics": win_m["diagnostics"],
                "lifecycleBreakdown": life_m["breakdown"],
                "evidence": ev,
                "coverage": win_m["coverage"],
                "roles": win_m["roles"],
                "firstTs": win_m["firstTs"],
                "lastTs": win_m["lastTs"],
                "wallDurationMs": win_m["wallDurationMs"],
                "activeDurationMs": win_m["activeDurationMs"],
            }
        )

    if sort_key == "cost":
        items.sort(key=lambda x: (x["totalCostUsd"], x["tokens"], x["workflowKey"]), reverse=True)
    elif sort_key == "rejections":
        items.sort(
            key=lambda x: (x["rejectionCount"], x["failureRunCount"] + x["blockedRunCount"], x["totalCostUsd"], x["workflowKey"]),
            reverse=True,
        )
    elif sort_key == "recent":
        items.sort(key=lambda x: (x["lastTs"], x["totalCostUsd"], x["workflowKey"]), reverse=True)
    else:
        # default: rework
        items.sort(
            key=lambda x: (
                x["diagnostics"]["postRejectionUsd"],
                x["breakdown"]["reworkNormalUsd"],
                x["rejectionCount"],
                x["totalCostUsd"],
                x["workflowKey"],
            ),
            reverse=True,
        )

    total = len(items)
    total_wf_tasks = sum(int(x["taskCount"]) for x in items)
    total_wf_rejections = sum(int(x["rejectionCount"]) for x in items)
    bundle = {
        "items": items,
        "total": total,
        "crossProfileIncomplete": (not inc_all) and (len(scoped_iso_profiles) > 0),
        "excludedProfiles": sorted(scoped_iso_profiles),
        "externalIncomplete": len(scoped_ext_labels) > 0,
        "externalExcludedLabels": sorted(scoped_ext_labels),
        "snapshotUnstable": ledger["snapshotUnstable"],
        "summary": {
            "totalCostUsd": _units_to_usd(total_wf_cost_units),
            "totalTasks": total_wf_tasks,
            "totalRejections": total_wf_rejections,
        },
        "evidenceSummary": {
            "totalChains": full_chains + partial_chains + none_chains,
            "fullChains": full_chains,
            "partialChains": partial_chains,
            "noneChains": none_chains,
        },
    }
    if not ledger.get("snapshotUnstable"):
        store._lru_put(store._analytics_cache, wf_ck, (snap, ledger, bundle), MAX_ANALYTICS_CACHE)

    offset = filters["offset"]
    limit = filters["limit"]
    page = items[offset : offset + limit]

    return {
        "filters": filters,
        "usdToCny": store.pricing.get_fx_rate(),
        "includeAllProfiles": inc_all,
        "sort": sort_key,
        "total": total,
        "hasMore": (offset + len(page)) < total,
        "crossProfileIncomplete": bundle["crossProfileIncomplete"],
        "excludedProfiles": bundle["excludedProfiles"],
        "externalIncomplete": bundle["externalIncomplete"],
        "externalExcludedLabels": bundle["externalExcludedLabels"],
        "snapshotUnstable": bundle["snapshotUnstable"],
        "summary": bundle["summary"],
        "evidenceSummary": bundle["evidenceSummary"],
        "workflows": page,
    }


def get_workflow_detail(
    store: Any,
    *,
    source_key: str,
    board: str,
    task_id: str,
    raw_filters: Optional[dict[str, Any]] = None,
    project_aliases: Optional[dict[str, str]] = None,
    ignored_workspaces: Optional[list[str]] = None,
    include_all_profiles: Optional[bool] = None,
) -> Optional[dict[str, Any]]:
    """Return full-lifecycle detail for a single workflow with window flags, tree rows, and sanitized run timelines."""
    inc_all = store.include_all_profiles if include_all_profiles is None else bool(include_all_profiles)
    snap = store._get_snapshot(
        project_aliases=project_aliases,
        ignored_workspaces=ignored_workspaces,
        include_all_profiles=inc_all,
    )
    filters = resolve_filters(raw_filters, "7d", snap["bounds"])
    ledger = _get_or_build_ledger(store, snap, include_all_profiles=inc_all)
    task_facts = ledger["taskFacts"]

    # Unambiguous lookup by (sourceKey, board, taskId) — accepts root OR any task inside the workflow
    matches: list[dict[str, Any]] = []
    for wf in ledger["workflows"]:
        if source_key and wf["sourceKey"] != source_key:
            continue
        if board and wf["board"].lower() != board.lower():
            continue
        if wf["rootTaskId"] == task_id or task_id in wf["taskIds"]:
            matches.append(wf)

    if len(matches) != 1:
        return None
    target_wf = matches[0]

    skey = target_wf["sourceKey"]
    usage_filters_no_q = {**filters, "q": ""}
    filtered_no_q = filter_usage(snap["usageRecords"], usage_filters_no_q)
    allowed_ids = {str(r["id"]) for r in filtered_no_q}
    has_narrow_filter = bool(
        filters["agent"] or filters["provider"] or filters["model"] or filters["status"]
    )

    life_m = _aggregate_workflow_metrics(target_wf, task_facts)
    win_m = _aggregate_workflow_metrics(
        target_wf,
        task_facts,
        window_from=filters["from"],
        window_to=filters["to"],
        allowed_usage_ids=allowed_ids,
        has_narrow_filter=has_narrow_filter,
    )

    root_tf = task_facts.get((skey, target_wf["rootTaskId"])) or {}
    origin_session = None
    if root_tf.get("originSessionId"):
        origin_session = {
            "sessionId": root_tf["originSessionId"] if root_tf.get("originCanOpen") else "",
            "profile": root_tf.get("originProfile") or "",
            "canOpenSession": bool(root_tf.get("originCanOpen")),
        }

    # Build flattened tree rows with full-lifecycle summaries and per-run timelines
    task_nodes: list[dict[str, Any]] = []
    for row in target_wf["treeRows"]:
        tid = row["taskId"]
        tf = task_facts.get((skey, tid))
        if tf is None:
            continue
        is_shared_ref = bool(row["sharedRef"])
        t_life = summarize_task_costs(tf)
        t_win = summarize_task_costs(
            tf,
            window_from=filters["from"],
            window_to=filters["to"],
            allowed_usage_ids=allowed_ids,
            has_narrow_filter=has_narrow_filter,
        )

        runs_out: list[dict[str, Any]] = []
        if not is_shared_ref:
            for rf in tf["runs"]:
                rc_life = summarize_run_cost(rf)
                rc_win = summarize_run_cost(
                    rf,
                    window_from=filters["from"],
                    window_to=filters["to"],
                    allowed_usage_ids=allowed_ids,
                    has_narrow_filter=has_narrow_filter,
                )
                is_excl = rf["attributionStatus"] == "profile_excluded"
                runs_out.append(
                    {
                        "runId": rf["runId"],
                        "profile": rf["profile"],
                        "resolvedProfile": "" if is_excl else rf["resolvedProfile"],
                        "sessionId": "" if is_excl else rf["sessionId"],
                        "canOpenSession": False if is_excl else bool(rf["canOpenSession"]),
                        "stepKey": rf["stepKey"],
                        "status": rf["status"],
                        "outcome": rf["outcome"],
                        "startedAt": rf["startedAt"],
                        "endedAt": rf["endedAt"],
                        "durationMs": rf["durationMs"],
                        "resultAxis": rf["resultAxis"],
                        "workStage": rf["workStage"],
                        "isRejection": rf["isRejection"],
                        "isReviewRun": rf["isReviewRun"],
                        "attributionStatus": rf["attributionStatus"],
                        "exclusionKind": rf.get("exclusionKind", "none"),
                        "excludedProfiles": rf["excludedProfiles"],
                        "externalExcludedLabels": rf.get("externalExcludedLabels") or [],
                        "reasonExcerpt": "" if is_excl else rf["reasonExcerpt"],
                        "costUsd": rc_life["costUsd"],
                        "windowCostUsd": rc_win["costUsd"],
                        "tokens": rc_life["tokens"],
                        "apiCalls": rc_life["apiCalls"],
                        "cacheHitPct": rc_life["cacheHitPct"],
                        "models": rc_life["models"],
                        "inFilterWindow": rc_win["inFilterWindow"],
                    }
                )

        task_nodes.append(
            {
                "taskId": tid,
                "parentTaskId": row["parentTaskId"],
                "depth": row["depth"],
                "relationType": row["relationType"],
                "sharedRef": is_shared_ref,
                "refCostCounted": not is_shared_ref,
                "title": tf["title"],
                "status": tf["status"],
                "assignee": tf["assignee"],
                "createdBy": tf["createdBy"],
                "createdAt": tf["createdAt"],
                "startedAt": tf["startedAt"],
                "completedAt": tf["completedAt"],
                "rejectionCount": tf["rejectionCount"],
                "failureRunCount": tf["failureRunCount"],
                "blockedRunCount": tf["blockedRunCount"],
                "inFilterWindow": t_win["inFilterWindow"],
                "costUsd": t_life["attributedCostUsd"],
                "windowCostUsd": t_win["attributedCostUsd"],
                "tokens": t_life["tokens"],
                "apiCalls": t_life["apiCalls"],
                "breakdown": t_life["breakdown"],
                "diagnostics": t_life["diagnostics"],
                "coverage": t_life["coverage"],
                "evidence": t_life["evidence"],
                "roles": t_life["roles"],
                "runs": runs_out,
            }
        )

    detail_iso = list(life_m.get("isolationExcludedProfiles") or ())
    detail_ext = list(life_m.get("externalExcludedLabels") or ())

    return {
        "filters": filters,
        "usdToCny": store.pricing.get_fx_rate(),
        "includeAllProfiles": inc_all,
        "workflowKey": target_wf["workflowKey"],
        "sourceKey": target_wf["sourceKey"],
        "board": target_wf["board"],
        "workspace": target_wf["workspace"],
        "rootTaskId": target_wf["rootTaskId"],
        "requestedTaskId": task_id,
        "relationSource": target_wf["relationSource"],
        "title": life_m["title"],
        "status": life_m["status"],
        "inFilterWindow": win_m["inFilterWindow"],
        "totalCostUsd": life_m["totalCostUsd"],
        "windowCostUsd": win_m["totalCostUsd"],
        "cacheSavingsUsd": life_m["cacheSavingsUsd"],
        "tokens": life_m["tokens"],
        "apiCalls": life_m["apiCalls"],
        "breakdown": life_m["breakdown"],
        "windowBreakdown": win_m["breakdown"],
        "diagnostics": life_m["diagnostics"],
        "rejectionCount": life_m["rejectionCount"],
        "failureRunCount": life_m["failureRunCount"],
        "blockedRunCount": life_m["blockedRunCount"],
        "taskCount": life_m["taskCount"],
        "runCount": life_m["runCount"],
        "roles": life_m["roles"],
        "firstTs": life_m["firstTs"],
        "lastTs": life_m["lastTs"],
        "wallDurationMs": life_m["wallDurationMs"],
        "activeDurationMs": life_m["activeDurationMs"],
        "evidence": life_m["evidence"],
        "coverage": life_m["coverage"],
        "crossProfileIncomplete": (not inc_all) and (len(detail_iso) > 0),
        "excludedProfiles": detail_iso,
        "externalIncomplete": len(detail_ext) > 0,
        "externalExcludedLabels": detail_ext,
        "snapshotUnstable": ledger["snapshotUnstable"],
        "originSession": origin_session,
        "tasks": task_nodes,
        "edges": target_wf["edges"],
    }
