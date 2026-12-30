"""Session delegation graph and Kanban task-chain cost analytics."""
from __future__ import annotations

from collections import deque
from typing import Any, Optional

from .analytics_common import (
    KANBAN_TASK_WS_RE,
    MAX_QUERY_CACHE,
    filter_time_bucket,
    filter_usage,
    now_ms,
    resolve_filters,
)
from .projects import canonicalize_project_key


def build_session_cost_graph(
    snap: dict[str, Any],
    filtered_usage: list[dict[str, Any]],
) -> dict[str, Any]:
    """Build per-session cost map and O(S+E) memoized delegation subtree collector."""
    sessions_by_prof_sid = snap.get("sessionsByProfSid") or {}
    by_sid_agent: dict[tuple[str, str], dict[str, Any]] = {}
    for r in filtered_usage:
        sid = r["sessionId"]
        if not sid:
            continue
        prof = str(r.get("profile") or "")
        key = (sid, r["agent"])
        cur = by_sid_agent.get(key)
        if cur is None:
            srec = sessions_by_prof_sid.get((prof, sid))
            clean_title = (
                str(srec.get("title") or "")
                if srec is not None and srec.get("title")
                else str(r.get("title") or sid)
            )
            cur = {
                "sessionId": sid,
                "agent": r["agent"],
                "profile": prof,
                "workspace": r["workspace"],
                "title": clean_title,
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
        if r.get("recordKind") == "main" and cur["title"].startswith("[aux:"):
            cur["title"] = str(r.get("title") or cur["title"])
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
    by_prof_sid: dict[tuple[str, str], dict[str, Any]] = {}
    for entry in by_sid_agent.values():
        entry.pop("_modelSet", None)
        by_session_id.setdefault(entry["sessionId"], []).append(entry)
        by_prof_sid[(str(entry["profile"]), entry["sessionId"])] = entry

    children_by_parent = snap["childrenByParent"]
    sessions_by_sid = snap["sessionsBySid"]
    children_by_prof_sid: dict[tuple[str, str], list[tuple[str, str]]] = {}
    for (p_name, s_id), srec in sessions_by_prof_sid.items():
        psid = str(srec.get("parentSessionId") or "")
        if psid and psid != s_id and (p_name, psid) in sessions_by_prof_sid:
            children_by_prof_sid.setdefault((p_name, psid), []).append((p_name, s_id))

    subtree_cache: dict[str, frozenset[str]] = {}
    prof_subtree_cache: dict[tuple[str, str], frozenset[tuple[str, str]]] = {}

    def _subtree_of_one(node: str, active: set[str]) -> tuple[frozenset[str], bool]:
        hit = subtree_cache.get(node)
        if hit is not None:
            return hit, False
        if node in active:
            return frozenset(), True
        active.add(node)
        acc: set[str] = {node}
        saw_cycle = False
        for ch in children_by_parent.get(node, ()):
            if ch in active:
                saw_cycle = True
                continue
            ch_set, ch_cyc = _subtree_of_one(ch, active)
            acc.update(ch_set)
            if ch_cyc:
                saw_cycle = True
        active.remove(node)
        frozen = frozenset(acc)
        if not saw_cycle:
            subtree_cache[node] = frozen
        return frozen, saw_cycle

    def _prof_subtree_of_one(node: tuple[str, str], active: set[tuple[str, str]]) -> tuple[frozenset[tuple[str, str]], bool]:
        hit = prof_subtree_cache.get(node)
        if hit is not None:
            return hit, False
        if node in active:
            return frozenset(), True
        active.add(node)
        acc: set[tuple[str, str]] = {node}
        saw_cycle = False
        for ch in children_by_prof_sid.get(node, ()):
            if ch in active:
                saw_cycle = True
                continue
            ch_set, ch_cyc = _prof_subtree_of_one(ch, active)
            acc.update(ch_set)
            if ch_cyc:
                saw_cycle = True
        active.remove(node)
        frozen = frozenset(acc)
        if not saw_cycle:
            prof_subtree_cache[node] = frozen
        return frozen, saw_cycle

    def collect_subtree_sids(seed_sids: Any) -> set[str]:
        visited: set[str] = set()
        for s in seed_sids:
            if not s or s in visited:
                continue
            sub, _ = _subtree_of_one(s, set())
            visited.update(sub)
        return visited

    def collect_subtree_prof_sids(seed_keys: Any) -> set[tuple[str, str]]:
        visited: set[tuple[str, str]] = set()
        for pk in seed_keys:
            if not pk or not pk[1] or pk in visited:
                continue
            sub, _ = _prof_subtree_of_one(pk, set())
            visited.update(sub)
        return visited

    return {
        "bySessionId": by_session_id,
        "byProfSid": by_prof_sid,
        "childrenByParent": children_by_parent,
        "childrenByProfSid": children_by_prof_sid,
        "metaBySid": sessions_by_sid,
        "metaByProfSid": sessions_by_prof_sid,
        "collectSubtreeSids": collect_subtree_sids,
        "collectSubtreeProfSids": collect_subtree_prof_sids,
    }


def compute_kanban_chains_full(
    store: Any,
    snap: dict[str, Any],
    filters: dict[str, Any],
    *,
    project_aliases: Optional[dict[str, str]] = None,
) -> dict[str, Any]:
    snap_key = snap["snapshotKey"]
    cache_key = (
        "kanban_chains_full",
        snap_key,
        filter_time_bucket(filters, step_sec=2),
        filters["workspace"],
        filters["agent"],
        filters["provider"],
        filters["model"],
        filters["status"],
        filters["q"],
    )
    cached = store._lru_get(store._query_cache, cache_key)
    if cached is not None:
        return cached

    usage_filters = {**filters, "q": ""}
    rows = filter_usage(snap["usageRecords"], usage_filters)
    graph = build_session_cost_graph(snap, rows)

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
        empty_res = {
            "filters": filters,
            "usdToCny": store.pricing.get_fx_rate(),
            "totalChainCostUsd": 0.0,
            "totalChainCacheSavingsUsd": 0.0,
            "totalChainSessions": 0,
            "matchedChains": 0,
            "chains": [],
            "_nodeBadges": {},
            "_chainSidsByIndex": [],
        }
        store._lru_put(store._query_cache, cache_key, empty_res, MAX_QUERY_CACHE)
        return empty_res

    by_session_id = graph["bySessionId"]
    by_prof_sid = graph["byProfSid"]
    meta_by_prof_sid = graph["metaByProfSid"]
    collect_subtree_prof_sids = graph["collectSubtreeProfSids"]
    profiles_by_sid: dict[str, list[str]] = {}
    for prof_k, sid_k in meta_by_prof_sid:
        profiles_by_sid.setdefault(sid_k, []).append(prof_k)
    for prof_k, sid_k in by_prof_sid:
        if prof_k not in profiles_by_sid.get(sid_k, ()):
            profiles_by_sid.setdefault(sid_k, []).append(prof_k)

    def _resolve_seed_prof_sids(
        sid: str,
        prof_hint: str = "",
        owner_profile: str = "",
    ) -> set[tuple[str, str]]:
        if not sid:
            return set()
        raw_hint = str(prof_hint or "")
        if raw_hint.strip():
            # Preserve exact profile identity (including leading whitespace like " Alpha")
            if (raw_hint, sid) in by_prof_sid or (raw_hint, sid) in meta_by_prof_sid:
                return {(raw_hint, sid)}
            return set()
        raw_owner = str(owner_profile or "")
        if raw_owner.strip() and (
            (raw_owner, sid) in by_prof_sid or (raw_owner, sid) in meta_by_prof_sid
        ):
            return {(raw_owner, sid)}
        profs = profiles_by_sid.get(sid) or []
        if len(profs) == 1:
            return {(profs[0], sid)}
        # Ambiguous bare SID across multiple profiles without exact profile match -> never fan out
        return set()

    task_map: dict[tuple[str, str], dict[str, Any]] = {}
    for t in k_tasks:
        td = dict(t)
        td["seedSessions"] = (
            _resolve_seed_prof_sids(
                t["session_id"],
                t.get("assignee") or "",
                t.get("owner_profile") or "",
            )
            if t["session_id"]
            else set()
        )
        td["runs"] = []
        td["children"] = []
        td["parents"] = []
        task_map[(t["board"], t["task_id"])] = td

    for r in snap["kanbanRuns"]:
        t = task_map.get((r["board"], r["task_id"]))
        if t is None:
            continue
        if r["session_id"]:
            run_prof = r["profile"] if str(r.get("profile") or "").strip() else (t.get("assignee") or "")
            t["seedSessions"].update(
                _resolve_seed_prof_sids(
                    r["session_id"],
                    run_prof,
                    r.get("owner_profile") or t.get("owner_profile") or "",
                )
            )
        t["runs"].append(r)

    for (prof_k, sid), meta in meta_by_prof_sid.items():
        wp = str(meta.get("workspacePath") or "").replace("\\", "/")
        m = KANBAN_TASK_WS_RE.search(wp)
        if m:
            t = task_map.get((m.group(1).lower(), m.group(2)))
            if t is not None:
                t["seedSessions"].add((prof_k, sid))

    for l in snap["kanbanLinks"]:
        p = task_map.get((l["board"], l["parent_id"]))
        c = task_map.get((l["board"], l["child_id"]))
        if p is not None and c is not None:
            p["children"].append(c)
            c["parents"].append(p)

    def aggregate_sessions(
        prof_sid_set: set[tuple[str, str]],
        share_counts: Optional[dict[tuple[str, str], int]] = None,
    ) -> dict[str, Any]:
        cost_usd = 0.0
        cache_savings_usd = 0.0
        tokens_f = 0.0
        api_calls_f = 0.0
        by_role_raw: dict[str, float] = {}
        by_model_raw: dict[str, float] = {}
        session_details: list[dict[str, Any]] = []

        for pk in prof_sid_set:
            e = by_prof_sid.get(pk)
            if e is None:
                continue
            div = max(1, share_counts.get(pk, 1)) if share_counts else 1
            c = e["costUsd"] / div
            sav = e["cacheSavingsUsd"] / div
            tok_part = e["tokens"] / div
            calls_part = e["apiCalls"] / div if e["apiCalls"] > 0 else 0.0
            cost_usd += c
            cache_savings_usd += sav
            tokens_f += tok_part
            api_calls_f += calls_part
            by_role_raw[e["profile"]] = by_role_raw.get(e["profile"], 0.0) + c
            for m_name, m_cost in e["modelCosts"].items():
                by_model_raw[m_name] = by_model_raw.get(m_name, 0.0) + (m_cost / div)
            session_details.append(
                {
                    "sessionId": e["sessionId"],
                    "profile": e["profile"],
                    "costUsd": round(c, 4),
                    "tokens": round(tok_part),
                    "apiCalls": round(calls_part) if e["apiCalls"] > 0 else 0,
                    "sharedBy": div if div > 1 else 0,
                    "models": e["models"],
                    "title": e["title"],
                }
            )

        session_details.sort(key=lambda item: item["costUsd"], reverse=True)
        return {
            "costUsd": round(cost_usd, 4),
            "cacheSavingsUsd": round(cache_savings_usd, 4),
            "tokens": round(tokens_f),
            "apiCalls": round(api_calls_f),
            "sessionCount": len(session_details),
            "byRole": {k: round(v, 4) for k, v in by_role_raw.items()},
            "byModel": {k: round(v, 4) for k, v in by_model_raw.items()},
            "sessions": session_details,
        }

    def _collect_descendants(start: dict[str, Any]) -> list[dict[str, Any]]:
        desc: list[dict[str, Any]] = []
        seen_keys = {(start["board"], start["task_id"])}
        q: deque[dict[str, Any]] = deque(start["children"])
        while q:
            cur = q.popleft()
            ck = (cur["board"], cur["task_id"])
            if ck in seen_keys:
                continue
            seen_keys.add(ck)
            desc.append(cur)
            q.extend(cur["children"])
        return desc

    roots: list[dict[str, Any]] = [t for t in task_map.values() if not t["parents"]]
    roots.sort(key=lambda t: (t["created_at"], t["board"], t["task_id"]))
    visited_task_keys: set[tuple[str, str]] = set()
    root_traversals: list[tuple[dict[str, Any], list[dict[str, Any]]]] = []

    for r_node in roots:
        desc_tasks = _collect_descendants(r_node)
        visited_task_keys.add((r_node["board"], r_node["task_id"]))
        for d in desc_tasks:
            visited_task_keys.add((d["board"], d["task_id"]))
        root_traversals.append((r_node, desc_tasks))

    remaining = [t for k, t in task_map.items() if k not in visited_task_keys]
    remaining.sort(key=lambda t: (t["created_at"], t["board"], t["task_id"]))
    for cyc_root in remaining:
        rk = (cyc_root["board"], cyc_root["task_id"])
        if rk in visited_task_keys:
            continue
        desc_tasks = _collect_descendants(cyc_root)
        visited_task_keys.add(rk)
        for d in desc_tasks:
            visited_task_keys.add((d["board"], d["task_id"]))
        root_traversals.append((cyc_root, desc_tasks))

    needle = filters["q"].lower()

    def _chain_matches_query(
        root_node: dict[str, Any],
        desc_tasks: list[dict[str, Any]],
        chain_sids: set[tuple[str, str]],
    ) -> bool:
        if not needle:
            return True
        if (
            needle in str(root_node["title"]).lower()
            or needle in str(root_node["task_id"]).lower()
            or needle in str(root_node["workspace"]).lower()
            or needle in str(root_node["board"]).lower()
        ):
            return True
        for d in desc_tasks:
            if needle in str(d["title"]).lower() or needle in str(d["task_id"]).lower():
                return True
        for pk in chain_sids:
            if needle in pk[1].lower():
                return True
            e = by_prof_sid.get(pk)
            if e is not None:
                hay = f"{e['title']} {e['workspace']} {e['profile']} {' '.join(e['models'])}".lower()
                if needle in hay:
                    return True
        return False

    matched_items: list[dict[str, Any]] = []
    sid_share_counts: dict[tuple[str, str], int] = {}
    global_seen_sids: set[tuple[str, str]] = set()

    for root, desc_tasks in root_traversals:
        root_self_sids = collect_subtree_prof_sids(root["seedSessions"])
        chain_sids = set(root_self_sids)
        child_sids_list: list[tuple[dict[str, Any], set[tuple[str, str]]]] = []
        for child in desc_tasks:
            c_sids = collect_subtree_prof_sids(child["seedSessions"])
            child_sids_list.append((child, c_sids))
            chain_sids.update(c_sids)

        if not any(pk in by_prof_sid for pk in chain_sids):
            continue
        if not _chain_matches_query(root, desc_tasks, chain_sids):
            continue

        for pk in chain_sids:
            if pk in by_prof_sid:
                sid_share_counts[pk] = sid_share_counts.get(pk, 0) + 1
                global_seen_sids.add(pk)

        matched_items.append(
            {
                "root": root,
                "descTasks": desc_tasks,
                "rootSelfSids": root_self_sids,
                "chainSids": chain_sids,
                "childSidsList": child_sids_list,
            }
        )

    chains_with_sids: list[tuple[dict[str, Any], set[tuple[str, str]]]] = []
    node_badges: dict[tuple[str, str], dict[str, Any]] = {}

    for item in matched_items:
        root = item["root"]
        root_self_stats = aggregate_sessions(item["rootSelfSids"], sid_share_counts)
        chain_stats = aggregate_sessions(item["chainSids"], sid_share_counts)
        if chain_stats["costUsd"] == 0 and chain_stats["tokens"] == 0:
            continue

        child_summaries: list[dict[str, Any]] = []
        for child, c_self_sids in item["childSidsList"]:
            c_stats = aggregate_sessions(c_self_sids, sid_share_counts)
            c_desc = _collect_descendants(child)
            if c_desc:
                c_tree_sids = set(c_self_sids)
                for gd in c_desc:
                    c_tree_sids.update(collect_subtree_prof_sids(gd["seedSessions"]))
                c_tree_stats = aggregate_sessions(c_tree_sids, sid_share_counts)
            else:
                c_tree_stats = c_stats

            ck_node = (child["board"], child["task_id"])
            if ck_node not in node_badges or c_tree_stats["costUsd"] > node_badges[ck_node]["chainCostUsd"]:
                node_badges[ck_node] = {
                    "taskId": child["task_id"],
                    "board": child["board"],
                    "costUsd": c_stats["costUsd"],
                    "chainCostUsd": c_tree_stats["costUsd"],
                    "cacheSavingsUsd": c_tree_stats["cacheSavingsUsd"],
                    "tokens": c_tree_stats["tokens"],
                    "apiCalls": c_tree_stats["apiCalls"],
                    "sessions": c_tree_stats["sessionCount"],
                    "childCount": len(c_desc),
                    "isChainRoot": len(c_desc) > 0,
                }

            if c_stats["costUsd"] > 0 or c_stats["tokens"] > 0 or child["runs"] or c_tree_stats["costUsd"] > 0:
                child_summaries.append(
                    {
                        "taskId": child["task_id"],
                        "title": child["title"],
                        "status": child["status"],
                        "assignee": child["assignee"],
                        "costUsd": c_stats["costUsd"],
                        "chainCostUsd": c_tree_stats["costUsd"],
                        "cacheSavingsUsd": c_stats["cacheSavingsUsd"],
                        "tokens": c_stats["tokens"],
                        "apiCalls": c_stats["apiCalls"],
                        "sessionCount": c_stats["sessionCount"],
                        "childCount": len(c_desc),
                        "byRole": c_stats["byRole"],
                        "sessions": c_stats["sessions"][:8],
                    }
                )

        rk_node = (root["board"], root["task_id"])
        node_badges[rk_node] = {
            "taskId": root["task_id"],
            "board": root["board"],
            "costUsd": root_self_stats["costUsd"],
            "chainCostUsd": chain_stats["costUsd"],
            "cacheSavingsUsd": chain_stats["cacheSavingsUsd"],
            "tokens": chain_stats["tokens"],
            "apiCalls": chain_stats["apiCalls"],
            "sessions": chain_stats["sessionCount"],
            "childCount": len(item["descTasks"]),
            "isChainRoot": len(item["descTasks"]) > 0,
        }

        child_summaries.sort(key=lambda c: c["costUsd"], reverse=True)
        chain_obj = {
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
        chains_with_sids.append((chain_obj, item["chainSids"]))

    chains_with_sids.sort(key=lambda pair: pair[0]["chainCostUsd"], reverse=True)
    chains = [pair[0] for pair in chains_with_sids]
    chain_sids_by_idx = [pair[1] for pair in chains_with_sids]
    dedup_global = aggregate_sessions(global_seen_sids)

    result = {
        "filters": filters,
        "usdToCny": store.pricing.get_fx_rate(),
        "totalChainCostUsd": dedup_global["costUsd"],
        "totalChainCacheSavingsUsd": dedup_global["cacheSavingsUsd"],
        "totalChainSessions": dedup_global["sessionCount"],
        "matchedChains": len(chains),
        "chains": chains,
        "_nodeBadges": node_badges,
        "_chainSidsByIndex": chain_sids_by_idx,
    }
    store._lru_put(store._query_cache, cache_key, result, MAX_QUERY_CACHE)
    return result


def get_kanban_chain_costs(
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
    full = compute_kanban_chains_full(store, snap, filters, project_aliases=project_aliases)
    return {
        "filters": filters,
        "usdToCny": store.pricing.get_fx_rate(),
        "totalChainCostUsd": full["totalChainCostUsd"],
        "totalChainCacheSavingsUsd": full["totalChainCacheSavingsUsd"],
        "totalChainSessions": full["totalChainSessions"],
        "matchedChains": full["matchedChains"],
        "chains": full["chains"][:120],
    }


def get_kanban_card_badges(
    store: Any,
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
    fx = store.pricing.get_fx_rate()
    ck = ("kanban_badges", snap["snapshotKey"], fx)
    cached = store._lru_get(store._query_cache, ck)
    if cached is not None:
        return cached

    filters = resolve_filters({"range": "all"}, "all", snap["bounds"])
    chain_data = compute_kanban_chains_full(
        store,
        snap,
        filters,
        project_aliases=project_aliases,
    )
    node_badges: dict[tuple[str, str], dict[str, Any]] = chain_data.get("_nodeBadges") or {}
    tasks_map: dict[str, dict[str, Any]] = {}
    by_board_task: dict[str, dict[str, Any]] = {}

    for (board, tid), badge in node_badges.items():
        if not tid:
            continue
        bkey = f"{board}:{tid}" if board else tid
        by_board_task[bkey] = dict(badge)
        prev = tasks_map.get(tid)
        if prev is None or badge["chainCostUsd"] > prev["chainCostUsd"]:
            tasks_map[tid] = dict(badge)

    result = {
        "ok": True,
        "ts": now_ms(),
        "usdToCny": fx,
        "count": len(tasks_map),
        "tasks": tasks_map,
        "byBoardTask": by_board_task,
    }
    store._lru_put(store._query_cache, ck, result, MAX_QUERY_CACHE)
    return result
