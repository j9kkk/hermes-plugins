"""Evidence-backed unique attribution ledger, 5-relation workflow graph, and dual-axis cost breakdown.

Design invariants:
  1. **Strict Conservation**: Every visible ``usageRecord`` ``u`` satisfies
     ``sum_r w(u, r) + w(u, unattributed) == 1.0``. No session or subagent cost
     is ever double-counted across runs, tasks, or workflows.
  2. **Composite Identity**: All session lookups and bindings use ``(profile, sessionId)``
     so identical SIDs in different profiles never collide.
  3. **Authorized-DB Only**: ``owner_admitted.db`` is matched ONLY against the
     already-discovered authorized ``snap["stateDbs"]`` map (zero extra DB opens).
     Unauthorized/unloaded profile runs are marked ``profile_excluded`` with
     ``costUsd = None`` and ``canOpenSession = False``.
  4. **Five Distinct Relations**: ``decomposition`` (``decomposed.child_ids``),
     ``dependency`` (raw ``task_links``), ``origin`` (``tasks.session_id``),
     ``execution`` (``owner_admitted`` / ``worker_session_id``), and
     ``delegation`` (iterative ``parent_session_id`` walk, cycle/depth safe).
  5. **Mutually Exclusive Dual-Axis Breakdown**:
     ``initialNormalUsd + reworkNormalUsd + failureUsd + blockedUsd + otherUsd == attributedCostUsd``,
     paired with independent overlapping diagnostic views (``postRejectionUsd``,
     ``failureDuringReworkUsd``).
"""
from __future__ import annotations

from collections import deque
from pathlib import Path
from typing import Any, Optional

from .analytics_common import KANBAN_TASK_WS_RE, compute_cache_hit_pct
from .paths import canonical_profile_name_for_dir, resolve_hermes_root

FAILURE_OUTCOMES = frozenset(
    {"crashed", "timed_out", "rate_limited", "spawn_failed", "reclaimed", "gave_up", "failed", "cancelled", "canceled"}
)
BLOCKED_OUTCOMES = frozenset({"blocked", "block_loop_detected"})
NORMAL_OUTCOMES = frozenset({"completed", "review_requested", "changes_requested", "done", "ready"})
REJECTION_EVENTS = frozenset({"changes_requested", "review_reopened", "descendant_invalidated"})
COST_UNIT_SCALE = 1_000_000


def _normalize_real_path_str(raw: str) -> str:
    """Normalize a path string syntactically (without opening or stat'ing unauthorized paths)."""
    s = str(raw or "").strip().replace("\\", "/")
    while "//" in s:
        s = s.replace("//", "/")
    return s.rstrip("/")


def _build_hermes_root_prefixes(snap: dict[str, Any]) -> tuple[str, ...]:
    """Return normalized active Hermes root prefix(es) without probing sibling profile dirs."""
    raw_home = str((snap.get("diagnostics") or {}).get("hermesHome") or "").strip()
    if not raw_home:
        return ()
    root_p = resolve_hermes_root(raw_home)
    prefixes: list[str] = []
    norm_raw = _normalize_real_path_str(str(root_p))
    if norm_raw:
        prefixes.append(norm_raw)
    try:
        norm_res = _normalize_real_path_str(str(root_p.resolve()))
        if norm_res and norm_res not in prefixes:
            prefixes.append(norm_res)
    except OSError:
        pass
    return tuple(prefixes)


def _sanitize_profile_label(raw: str) -> str:
    """Strip control characters and path separators from profile labels before exposing them."""
    s = "".join(ch if (32 <= ord(ch) < 127 or ord(ch) >= 160) else " " for ch in str(raw or ""))
    s = s.replace("/", " ").replace("\\", " ")
    s = " ".join(s.split()).strip()
    return s[:64]


def _format_external_label(hint: str, *, from_db_path: bool) -> str:
    """Format a privacy-safe label for external/migrated DBs or removed profiles (never exposes host paths)."""
    clean = _sanitize_profile_label(hint)
    if from_db_path:
        if clean and clean.lower() != "external":
            return f"external:{clean}"
        return "external"
    return clean or "external"


def _classify_unauth_db_path(
    norm_db: str,
    profile_hint: str,
    fallback_profile: str,
    *,
    include_all: bool,
    hermes_roots: tuple[str, ...],
) -> tuple[str, str]:
    """Classify an unauthorized ``owner_admitted.db`` purely by path prefix (zero FS probing).

    Returns ``(exclusion_kind, label)`` where ``exclusion_kind`` is:
      - ``"isolation"``: belongs to another profile under the SAME ``hermes_root`` while
        ``includeAllProfiles`` is disabled (resolvable by enabling cross-profile analytics).
      - ``"external"``: belongs to another host/directory or appears when ``includeAllProfiles``
        is already enabled (not resolvable by toggling cross-profile analytics).
    """
    is_same_hermes_root = False
    matched_root_profile = ""
    if not include_all and norm_db and hermes_roots:
        segs = norm_db.split("/")
        if ".." not in segs and "." not in segs:
            for root in hermes_roots:
                if norm_db == f"{root}/state.db":
                    is_same_hermes_root = True
                    matched_root_profile = "default"
                    break
                prefix = f"{root}/profiles/"
                if norm_db.startswith(prefix) and norm_db.endswith("/state.db"):
                    rest = norm_db[len(prefix) : -len("/state.db")]
                    if rest and "/" not in rest and not rest.startswith("."):
                        is_same_hermes_root = True
                        matched_root_profile = canonical_profile_name_for_dir(rest)
                        break

    if is_same_hermes_root:
        label = _sanitize_profile_label(matched_root_profile or profile_hint or fallback_profile) or "other"
        return "isolation", label

    return "external", _format_external_label(profile_hint or fallback_profile, from_db_path=True)


def _build_authorized_db_map(snap: dict[str, Any]) -> tuple[dict[str, str], set[str]]:
    """Map authorized ``state.db`` paths (raw + resolved) to canonical profile name."""
    db_to_profile: dict[str, str] = {}
    auth_profiles: set[str] = set()
    for prof, path_str, _ in snap.get("stateDbs") or ():
        p_name = str(prof)
        auth_profiles.add(p_name)
        db_to_profile[_normalize_real_path_str(path_str)] = p_name
        try:
            resolved = _normalize_real_path_str(str(Path(path_str).resolve()))
            db_to_profile[resolved] = p_name
        except OSError:
            pass
    return db_to_profile, auth_profiles


def _match_authorized_profile(raw_profile: str, auth_profiles: set[str]) -> Optional[str]:
    p = str(raw_profile or "")
    if not p.strip():
        return None
    if p in auth_profiles:
        return p
    return None


def _build_session_indexes(snap: dict[str, Any]) -> dict[str, Any]:
    """Build composite ``(profile, sid)`` indexes and iterative parent->children adjacency."""
    sessions_by_prof_sid: dict[tuple[str, str], dict[str, Any]] = snap.get("sessionsByProfSid") or {}
    children_by_prof_sid: dict[tuple[str, str], list[tuple[str, str]]] = {}
    sids_by_workspace_task: dict[tuple[str, str], set[tuple[str, str]]] = {}

    for (prof, sid), srec in sessions_by_prof_sid.items():
        psid = str(srec.get("parentSessionId") or "")
        if psid and psid != sid:
            if (prof, psid) in sessions_by_prof_sid:
                children_by_prof_sid.setdefault((prof, psid), []).append((prof, sid))
        wp = str(srec.get("workspacePath") or "").replace("\\", "/")
        m = KANBAN_TASK_WS_RE.search(wp)
        if m:
            sids_by_workspace_task.setdefault((m.group(1).lower(), m.group(2)), set()).add((prof, sid))

    usage_by_prof_sid: dict[tuple[str, str], list[dict[str, Any]]] = {}
    for u in snap.get("usageRecords") or ():
        key = (str(u.get("profile") or ""), str(u.get("sessionId") or ""))
        if key[1]:
            usage_by_prof_sid.setdefault(key, []).append(u)

    return {
        "sessionsByProfSid": sessions_by_prof_sid,
        "childrenByProfSid": children_by_prof_sid,
        "usageByProfSid": usage_by_prof_sid,
        "sidsByWorkspaceTask": sids_by_workspace_task,
    }


def _collect_delegation_descendants_iter(
    seed_key: tuple[str, str],
    children_by_prof_sid: dict[tuple[str, str], list[tuple[str, str]]],
    sessions_by_prof_sid: dict[tuple[str, str], dict[str, Any]],
    directly_bound_keys: set[tuple[str, str]],
) -> set[tuple[str, str]]:
    """Iteratively collect verifiable delegation descendants, stopping at any directly-bound child run.

    Cycle-safe and O(V+E) stackless (handles 1,200+ deep chains without RecursionError).
    """
    inherited: set[tuple[str, str]] = set()
    visited: set[tuple[str, str]] = {seed_key}
    q: deque[tuple[str, str]] = deque(children_by_prof_sid.get(seed_key, ()))
    while q:
        cur = q.popleft()
        if cur in visited:
            continue
        visited.add(cur)
        # Stop propagation when a child session is directly bound to its own Run
        if cur in directly_bound_keys:
            continue
        srec = sessions_by_prof_sid.get(cur)
        if srec is None:
            continue
        # Only inherit verifiable subagent/kanban delegation or compression continuations (never user chat branches)
        ch = str(srec.get("channel") or "").lower()
        if ch in ("subagent", "kanban", "acp"):
            inherited.add(cur)
            for nxt in children_by_prof_sid.get(cur, ()):
                if nxt not in visited:
                    q.append(nxt)
    return inherited


def _classify_run_result(run: dict[str, Any], run_events: list[dict[str, Any]]) -> tuple[str, bool, bool]:
    """Return ``(result_axis, is_rejection, is_review_run)``.

    Deduplicates ``run.outcome`` and run-scoped ``task_events``.
    """
    outcome = str(run.get("outcome") or "").strip().lower()
    status = str(run.get("status") or "").strip().lower()
    ev_kinds = {e["kind"] for e in run_events}

    is_rejection = (outcome == "changes_requested") or ("changes_requested" in ev_kinds)
    is_review_run = (
        is_rejection
        or any(e["kind"] == "claimed" and e.get("sourceStatus") == "review" for e in run_events)
        or (str(run.get("profile") or "").lower() == "reviewer")
    )

    # Prioritize explicit failure > blocked > normal > other
    if outcome in FAILURE_OUTCOMES or bool(ev_kinds & FAILURE_OUTCOMES) or status in FAILURE_OUTCOMES:
        return "failure", is_rejection, is_review_run
    if outcome in BLOCKED_OUTCOMES or bool(ev_kinds & BLOCKED_OUTCOMES) or status in BLOCKED_OUTCOMES:
        return "blocked", is_rejection, is_review_run
    if (
        outcome in NORMAL_OUTCOMES
        or status in ("done", "completed", "review", "ready")
        or bool(ev_kinds & {"review_requested", "changes_requested"})
    ):
        return "normal", is_rejection, is_review_run
    return "other", is_rejection, is_review_run


def _compute_run_stages(
    sorted_runs: list[dict[str, Any]],
    run_meta_by_id: dict[int, tuple[str, bool, bool]],
    task_level_reopen_ts: list[int],
    run_rejection_ts_by_id: Optional[dict[int, int]] = None,
) -> dict[int, str]:
    """Assign each run its work stage: ``initial`` | ``rework`` | ``unknown`` on FULL history.

    The first ``changes_requested`` review run itself belongs to ``initial`` (initial review);
    subsequent runs after that rejection belong to ``rework``. Overlapping or timestamp-missing
    runs straddling a rejection boundary are conservatively marked ``unknown``.
    """
    stages: dict[int, str] = {}
    rej_ts_map = run_rejection_ts_by_id or {}
    in_rework = False
    first_rejection_end_ts: Optional[int] = None
    earliest_reopen_ts = min(task_level_reopen_ts) if task_level_reopen_ts else None

    for r in sorted_runs:
        rid = r["runId"]
        started = int(r.get("startedAt") or 0)
        ended = int(r.get("endedAt") or 0)
        _, is_rej, _ = run_meta_by_id[rid]

        if earliest_reopen_ts is not None and started > 0 and started >= earliest_reopen_ts:
            in_rework = True

        if not in_rework:
            stages[rid] = "initial"
            if is_rej:
                in_rework = True
                # Prefer explicit endedAt, then run-level changes_requested event timestamp, then startedAt
                first_rejection_end_ts = ended or rej_ts_map.get(rid) or started
        else:
            if first_rejection_end_ts and started > 0 and started < first_rejection_end_ts:
                stages[rid] = "unknown"
            elif first_rejection_end_ts and started == 0 and ended == 0:
                stages[rid] = "unknown"
            else:
                stages[rid] = "rework"
    return stages


def _zero_breakdown_units() -> dict[str, int]:
    return {
        "initialNormalUsd": 0,
        "reworkNormalUsd": 0,
        "failureUsd": 0,
        "blockedUsd": 0,
        "otherUsd": 0,
    }


def _units_to_usd(units: int) -> float:
    return round(units / float(COST_UNIT_SCALE), 4)


def _split_int_conserved(total: int, parts: int) -> list[int]:
    """Deterministically distribute an integer total across *parts* slots with exact conservation."""
    if parts <= 1:
        return [total]
    q, rem = divmod(total, parts)
    return [q + (1 if idx < rem else 0) for idx in range(parts)]


def _split_weights_conserved(parts: int) -> list[float]:
    """Return *parts* float weights whose sum is strictly 1.0 (compensating IEEE-754 drift in final slot)."""
    if parts <= 1:
        return [1.0]
    base = 1.0 / parts
    first = [base] * (parts - 1)
    last = 1.0 - sum(first)
    return first + [last]


def build_attribution_ledger(
    snap: dict[str, Any],
    board_evidences: list[dict[str, Any]],
) -> dict[str, Any]:
    """Build the full-history conserved attribution ledger over all authorized boards and usageRecords.

    Computed BEFORE search, sort, pagination, or time-window filtering so every Run's
    attribution weights remain 100% stable across query parameters.
    """
    db_to_profile, auth_profiles = _build_authorized_db_map(snap)
    include_all = bool((snap.get("diagnostics") or {}).get("includeAllProfiles", False))
    hermes_roots = _build_hermes_root_prefixes(snap)
    sidx = _build_session_indexes(snap)
    sessions_by_prof_sid = sidx["sessionsByProfSid"]
    children_by_prof_sid = sidx["childrenByProfSid"]
    usage_by_prof_sid = sidx["usageByProfSid"]
    sids_by_workspace_task = sidx["sidsByWorkspaceTask"]

    # Step 1: Index all tasks, runs, and events across boards
    # Run key: (sourceKey, taskId, runId)
    run_records: dict[tuple[str, str, int], dict[str, Any]] = {}
    runs_by_task: dict[tuple[str, str], list[dict[str, Any]]] = {}
    tasks_by_key: dict[tuple[str, str], dict[str, Any]] = {}
    decomp_children_by_task: dict[tuple[str, str], list[str]] = {}
    dep_links_by_board: dict[str, list[dict[str, str]]] = {}
    board_meta: dict[str, dict[str, Any]] = {}
    isolation_excluded_profiles: set[str] = set()
    external_excluded_labels: set[str] = set()
    any_unstable = False

    # Direct bindings: (profile, sid) -> list of run_keys
    direct_bindings_by_session: dict[tuple[str, str], list[tuple[str, str, int]]] = {}
    run_direct_sessions: dict[tuple[str, str, int], set[tuple[str, str]]] = {}
    run_excluded_profiles: dict[tuple[str, str, int], set[str]] = {}
    run_isolation_excluded: dict[tuple[str, str, int], set[str]] = {}
    run_external_excluded: dict[tuple[str, str, int], set[str]] = {}
    task_level_events: dict[tuple[str, str], list[dict[str, Any]]] = {}
    run_level_events: dict[tuple[str, str, int], list[dict[str, Any]]] = {}

    def _record_run_exclusion(rk: tuple[str, str, int], kind: str, label: str) -> None:
        if kind == "isolation":
            run_isolation_excluded[rk].add(label)
            isolation_excluded_profiles.add(label)
        else:
            run_external_excluded[rk].add(label)
            external_excluded_labels.add(label)
        run_excluded_profiles[rk].add(label)

    for b in board_evidences:
        skey = b["sourceKey"]
        board_meta[skey] = {
            "sourceKey": skey,
            "board": b["board"],
            "ownerProfile": b["ownerProfile"],
            "readOk": b["readOk"],
            "snapshotUnstable": b["snapshotUnstable"],
            "hasTaskRuns": b["hasTaskRuns"],
            "hasTaskEvents": b["hasTaskEvents"],
            "schemaComplete": bool(b.get("schemaComplete", False)),
        }
        if b["snapshotUnstable"]:
            any_unstable = True
        dep_links_by_board[skey] = list(b.get("links") or ())

        for t in b.get("tasks") or ():
            tkey = (skey, t["taskId"])
            tasks_by_key[tkey] = dict(t)

        # Group events by runId or task-level
        for ev in b.get("events") or ():
            tkey = (skey, ev["taskId"])
            rid = ev.get("runId")
            if ev["kind"] == "decomposed":
                cids = ev.get("childIds") or []
                if cids:
                    cur = decomp_children_by_task.setdefault(tkey, [])
                    for cid in cids:
                        if cid not in cur:
                            cur.append(cid)
            if rid is not None and rid > 0:
                run_level_events.setdefault((skey, ev["taskId"], rid), []).append(ev)
            else:
                task_level_events.setdefault(tkey, []).append(ev)

        # Detect board-wide unassociated (taskId='') or task-level (run_id=NULL) unauthorized owner_admitted
        task_unauth_entries: dict[tuple[str, str], set[tuple[str, str]]] = {}
        board_unauth_entries: set[tuple[str, str]] = set()
        for tkey_ev, t_evs_list in task_level_events.items():
            if tkey_ev[0] != skey:
                continue
            for ev in t_evs_list:
                if ev["kind"] != "owner_admitted":
                    continue
                norm_db = _normalize_real_path_str(ev.get("dbPath") or "")
                if norm_db and norm_db not in db_to_profile:
                    ex_kind, ex_label = _classify_unauth_db_path(
                        norm_db,
                        ev.get("profileHint") or "",
                        "",
                        include_all=include_all,
                        hermes_roots=hermes_roots,
                    )
                    if ex_kind == "isolation":
                        isolation_excluded_profiles.add(ex_label)
                    else:
                        external_excluded_labels.add(ex_label)
                    if tkey_ev[1]:
                        task_unauth_entries.setdefault(tkey_ev, set()).add((ex_kind, ex_label))
                    else:
                        board_unauth_entries.add((ex_kind, ex_label))

        for r in b.get("runs") or ():
            tkey = (skey, r["taskId"])
            # Filter orphan runs whose parent task no longer exists so they never siphon shared session cost
            if tkey not in tasks_by_key:
                continue
            rkey = (skey, r["taskId"], r["runId"])
            rec = dict(r)
            run_records[rkey] = rec
            runs_by_task.setdefault(tkey, []).append(rec)
            run_direct_sessions[rkey] = set()
            run_excluded_profiles[rkey] = set()
            run_isolation_excluded[rkey] = set()
            run_external_excluded[rkey] = set()

            # Priority 1: owner_admitted events matched ONLY against authorized DB paths.
            # Check DB authorization BEFORE session_id; ANY unauthorized DB invalidates ALL bindings for this Run!
            r_events = run_level_events.get(rkey) or []
            has_unauthorized_owner_db = False
            for ev in r_events:
                if ev["kind"] != "owner_admitted":
                    continue
                norm_db = _normalize_real_path_str(ev.get("dbPath") or "")
                matched_prof = db_to_profile.get(norm_db) if norm_db else None
                if norm_db and matched_prof is None:
                    has_unauthorized_owner_db = True
                    ex_kind, ex_label = _classify_unauth_db_path(
                        norm_db,
                        ev.get("profileHint") or "",
                        rec.get("profile") or "",
                        include_all=include_all,
                        hermes_roots=hermes_roots,
                    )
                    _record_run_exclusion(rkey, ex_kind, ex_label)
                    continue
                sid = str(ev.get("sessionId") or "").strip()
                if not sid:
                    continue
                if matched_prof is not None:
                    run_direct_sessions[rkey].add((matched_prof, sid))
                else:
                    has_unauthorized_owner_db = True
                    declared = _sanitize_profile_label(ev.get("profileHint") or rec.get("profile") or "")
                    if not include_all and declared and declared not in auth_profiles:
                        _record_run_exclusion(rkey, "isolation", declared)
                    else:
                        _record_run_exclusion(rkey, "external", _format_external_label(declared, from_db_path=True))

            if has_unauthorized_owner_db:
                run_direct_sessions[rkey].clear()
            elif (tkey in task_unauth_entries or board_unauth_entries) and not run_direct_sessions[rkey]:
                # Unassociated unauthorized owner_admitted on this task/board -> conservatively block fallback
                has_unauthorized_owner_db = True
                combined_unauth = (task_unauth_entries.get(tkey) or set()) | board_unauth_entries
                for ex_kind, ex_label in combined_unauth:
                    _record_run_exclusion(rkey, ex_kind, ex_label)

            # Priority 2: explicit task_runs.metadata worker_session_id (only when no unauthorized owner_admitted)
            declared_prof = str(rec.get("profile") or "").strip()
            if not run_direct_sessions[rkey] and not has_unauthorized_owner_db:
                run_prof = _match_authorized_profile(declared_prof, auth_profiles)
                if not run_prof and not declared_prof:
                    run_prof = _match_authorized_profile(b["ownerProfile"], auth_profiles)
                if run_prof:
                    for wsid in rec.get("workerSessionIds") or ():
                        if (run_prof, wsid) in sessions_by_prof_sid or (run_prof, wsid) in usage_by_prof_sid:
                            run_direct_sessions[rkey].add((run_prof, wsid))
                elif declared_prof:
                    prof_label = _sanitize_profile_label(declared_prof) or "external"
                    if not include_all:
                        _record_run_exclusion(rkey, "isolation", prof_label)
                    else:
                        _record_run_exclusion(rkey, "external", _format_external_label(prof_label, from_db_path=False))

            # Even if no session was found, check if run's own declared profile is excluded
            # (skip when already classified by an unauthorized owner_admitted dbPath to avoid misclassifying external DBs!)
            if (
                declared_prof
                and declared_prof not in auth_profiles
                and not run_direct_sessions[rkey]
                and not has_unauthorized_owner_db
            ):
                prof_label = _sanitize_profile_label(declared_prof) or "external"
                if not include_all:
                    _record_run_exclusion(rkey, "isolation", prof_label)
                else:
                    _record_run_exclusion(rkey, "external", _format_external_label(prof_label, from_db_path=False))

            for ps_key in run_direct_sessions[rkey]:
                direct_bindings_by_session.setdefault(ps_key, []).append(rkey)

    directly_bound_sessions = set(direct_bindings_by_session.keys())

    # Step 2: Inherited delegation sessions (Priority 3) — stops at any directly-bound child Run!
    inherited_bindings_by_session: dict[tuple[str, str], list[tuple[str, str, int]]] = {}
    run_inherited_sessions: dict[tuple[str, str, int], set[tuple[str, str]]] = {}
    for rkey, direct_set in run_direct_sessions.items():
        inh: set[tuple[str, str]] = set()
        for ps_key in direct_set:
            inh.update(
                _collect_delegation_descendants_iter(
                    ps_key,
                    children_by_prof_sid,
                    sessions_by_prof_sid,
                    directly_bound_sessions,
                )
            )
        run_inherited_sessions[rkey] = inh
        for ips in inh:
            inherited_bindings_by_session.setdefault(ips, []).append(rkey)

    # Step 3: Weak fallback via workspace_path ONLY for runs/tasks with no direct/inherited binding
    weak_bindings_by_session: dict[tuple[str, str], list[tuple[str, str, int]]] = {}
    already_claimed = directly_bound_sessions | set(inherited_bindings_by_session.keys())
    for tkey, task in tasks_by_key.items():
        skey, tid = tkey
        t_runs = runs_by_task.get(tkey) or []
        if not t_runs:
            continue
        ws_candidates = sids_by_workspace_task.get((task["board"].lower(), tid)) or set()
        unclaimed_ws = [ps for ps in ws_candidates if ps not in already_claimed]
        if not unclaimed_ws:
            continue
        # Only attach unclaimed workspace sessions to runs that have no direct session yet and match profile
        for ps in unclaimed_ws:
            matching_runs = [
                (skey, tid, r["runId"])
                for r in t_runs
                if not run_direct_sessions.get((skey, tid, r["runId"]))
                and not run_excluded_profiles.get((skey, tid, r["runId"]))
                and (not r["profile"] or r["profile"] == ps[0])
            ]
            if matching_runs:
                for mr in matching_runs:
                    weak_bindings_by_session.setdefault(ps, []).append(mr)

    # Step 4: Construct unique conservation weights & exact integer shares per usageRecord u:
    #   record_allocations[u_id] = list of (run_key, weight, mode)
    #   Invariant: sum(weight) == 1.0 strictly; fixed-point cost/token/call shares sum exactly to original record.
    record_allocations: dict[str, list[tuple[tuple[str, str, int], float, str]]] = {}
    run_alloc_records: dict[tuple[str, str, int], list[dict[str, Any]]] = {
        rk: [] for rk in run_records
    }
    session_attribution_mode: dict[tuple[str, str], str] = {}

    for u in snap.get("usageRecords") or ():
        uid = str(u["id"])
        ps_key = (str(u.get("profile") or ""), str(u.get("sessionId") or ""))
        if not ps_key[1]:
            continue

        owners = direct_bindings_by_session.get(ps_key)
        base_mode = "direct"
        if not owners:
            owners = inherited_bindings_by_session.get(ps_key)
            base_mode = "inherited"
        if not owners:
            owners = weak_bindings_by_session.get(ps_key)
            base_mode = "weak_workspace"
        if not owners:
            continue

        # Sort deterministically so integer remainder allocation is invariant across runs/queries
        uniq_owners = sorted(set(owners))
        share_n = len(uniq_owners)
        weights = _split_weights_conserved(share_n)
        mode = "shared" if share_n > 1 else base_mode
        session_attribution_mode[ps_key] = mode

        cost_units_shares = _split_int_conserved(round(float(u.get("costUsd") or 0.0) * COST_UNIT_SCALE), share_n)
        sav_units_shares = _split_int_conserved(round(float(u.get("cacheSavingsUsd") or 0.0) * COST_UNIT_SCALE), share_n)
        inp_shares = _split_int_conserved(int(u.get("inputTokens") or 0), share_n)
        cr_shares = _split_int_conserved(int(u.get("cacheReadTokens") or 0), share_n)
        cw_shares = _split_int_conserved(int(u.get("cacheWriteTokens") or 0), share_n)
        out_shares = _split_int_conserved(int(u.get("outputTokens") or 0), share_n)
        raw_total_tok = int(u.get("tokens") or 0)
        bucket_sum_tok = (
            int(u.get("inputTokens") or 0)
            + int(u.get("cacheReadTokens") or 0)
            + int(u.get("cacheWriteTokens") or 0)
            + int(u.get("outputTokens") or 0)
        )
        # Preserve strict per-Run 4-bucket conservation: when u["tokens"] matches the 4 buckets,
        # derive each share's total directly from its 4 bucket shares; only split residual fallback if any.
        extra_shares = (
            _split_int_conserved(raw_total_tok - bucket_sum_tok, share_n)
            if raw_total_tok > bucket_sum_tok
            else [0] * share_n
        )
        call_shares = _split_int_conserved(int(u.get("apiCalls") or 0), share_n)

        allocs: list[tuple[tuple[str, str, int], float, str]] = []
        for idx, rk in enumerate(uniq_owners):
            w = weights[idx]
            allocs.append((rk, w, mode))
            share_tokens = inp_shares[idx] + cr_shares[idx] + cw_shares[idx] + out_shares[idx] + extra_shares[idx]
            run_alloc_records[rk].append(
                {
                    "usage": u,
                    "weight": w,
                    "mode": mode,
                    "costUnits": cost_units_shares[idx],
                    "savingsUnits": sav_units_shares[idx],
                    "tokens": share_tokens,
                    "inputTokens": inp_shares[idx],
                    "cacheReadTokens": cr_shares[idx],
                    "cacheWriteTokens": cw_shares[idx],
                    "outputTokens": out_shares[idx],
                    "apiCalls": call_shares[idx],
                }
            )
        record_allocations[uid] = allocs

    # Step 5: Compute full-history Run stages, results, and per-task facts
    task_facts: dict[tuple[str, str], dict[str, Any]] = {}
    run_facts: dict[tuple[str, str, int], dict[str, Any]] = {}

    for tkey, task in tasks_by_key.items():
        skey, tid = tkey
        bmeta = board_meta[skey]
        t_runs = list(runs_by_task.get(tkey) or ())
        t_runs.sort(key=lambda r: (int(r.get("startedAt") or 0), int(r.get("runId") or 0)))

        t_evs = task_level_events.get(tkey) or []
        run_meta_by_id: dict[int, tuple[str, bool, bool]] = {}
        run_rej_ts_by_id: dict[int, int] = {}
        for r in t_runs:
            rk = (skey, tid, r["runId"])
            r_evs = run_level_events.get(rk) or []
            run_meta_by_id[r["runId"]] = _classify_run_result(r, r_evs)
            rej_ev_times = [int(e.get("createdAt") or 0) for e in r_evs if e["kind"] == "changes_requested" and int(e.get("createdAt") or 0) > 0]
            if rej_ev_times:
                run_rej_ts_by_id[r["runId"]] = max(rej_ev_times)

        # Deduplicate task-level (run_id=NULL) changes_requested against rejection runs covering the same timestamp,
        # using endedAt or run-level changes_requested.createdAt as the true rejection end boundary!
        rejection_run_windows = [
            (
                int(r.get("startedAt") or 0),
                int(r.get("endedAt") or 0) or run_rej_ts_by_id.get(r["runId"], 0) or int(r.get("startedAt") or 0),
            )
            for r in t_runs
            if run_meta_by_id[r["runId"]][1]
        ]

        def _matches_existing_rejection_run(ev_ts: int) -> bool:
            if not rejection_run_windows:
                return False
            if ev_ts <= 0:
                return True
            for r_start, r_end in rejection_run_windows:
                if r_start > 0 and r_start <= ev_ts <= r_end:
                    return True
                if r_end > 0 and abs(ev_ts - r_end) <= 2000:
                    return True
            return False

        task_level_rejections = 0
        task_reopen_ts: list[int] = []
        seen_task_rej_sigs: set[tuple[int, str]] = set()
        for ev in t_evs:
            ek = ev["kind"]
            ev_ts = int(ev.get("createdAt") or 0)
            if ek in ("review_reopened", "descendant_invalidated"):
                if ev_ts > 0:
                    task_reopen_ts.append(ev_ts)
            elif ek == "changes_requested":
                if not _matches_existing_rejection_run(ev_ts):
                    sig = (ev_ts, str(ev.get("excerpt") or ""))
                    if sig not in seen_task_rej_sigs:
                        seen_task_rej_sigs.add(sig)
                        task_level_rejections += 1
                        if ev_ts > 0:
                            task_reopen_ts.append(ev_ts)

        stages_by_id = _compute_run_stages(
            t_runs,
            run_meta_by_id,
            task_reopen_ts,
            run_rejection_ts_by_id=run_rej_ts_by_id,
        )

        task_run_list: list[dict[str, Any]] = []
        rejection_count = task_level_rejections
        failure_run_count = 0
        blocked_run_count = 0
        review_run_count = 0

        for r in t_runs:
            rid = r["runId"]
            rk = (skey, tid, rid)
            r_evs = run_level_events.get(rk) or []
            result_axis, is_rej, is_rev = run_meta_by_id[rid]
            stage = stages_by_id.get(rid, "unknown")

            if is_rej:
                rejection_count += 1
            if result_axis == "failure":
                failure_run_count += 1
            if result_axis == "blocked":
                blocked_run_count += 1
            if is_rev:
                review_run_count += 1

            allocs = run_alloc_records.get(rk) or []
            direct_sids = sorted(run_direct_sessions.get(rk) or ())
            excl_iso = sorted(run_isolation_excluded.get(rk) or ())
            excl_ext = sorted(run_external_excluded.get(rk) or ())
            excl_profs = sorted(run_excluded_profiles.get(rk) or ())

            # Determine run attribution status
            if excl_profs and not allocs:
                attr_status = "profile_excluded"
                can_open = False
                primary_prof = excl_iso[0] if excl_iso else excl_profs[0]
                primary_sid = ""
                if excl_iso and not excl_ext:
                    exclusion_kind = "isolation"
                elif excl_ext and not excl_iso:
                    exclusion_kind = "external"
                else:
                    exclusion_kind = "isolation" if not include_all else "external"
            elif allocs:
                exclusion_kind = "none"
                modes = {a["mode"] for a in allocs}
                has_local_only = all(
                    a["usage"].get("pricingSource") == "local" or a["usage"].get("provider") == "LOCAL"
                    for a in allocs
                )
                has_unpriced = any(
                    not a["usage"].get(
                        "costPriced",
                        bool(
                            a["usage"].get("pricingMatched", True)
                            or a["usage"].get("provider") == "LOCAL"
                            or float(a["usage"].get("costUsd") or 0.0) > 0.0
                        ),
                    )
                    for a in allocs
                )
                if "shared" in modes:
                    attr_status = "shared"
                elif has_local_only:
                    attr_status = "local_free"
                elif has_unpriced:
                    attr_status = "unpriced"
                elif "direct" in modes:
                    attr_status = "direct"
                elif "inherited" in modes:
                    attr_status = "inherited"
                else:
                    attr_status = "weak_workspace"
                can_open = bool(direct_sids)
                if direct_sids:
                    primary_prof, primary_sid = direct_sids[0]
                else:
                    top_u = max(allocs, key=lambda item: item["costUnits"])["usage"]
                    primary_prof = str(top_u.get("profile") or "")
                    primary_sid = str(top_u.get("sessionId") or "")
                    can_open = bool(primary_sid and primary_prof in auth_profiles)
            else:
                exclusion_kind = "none"
                attr_status = "unresolved"
                can_open = bool(direct_sids)
                primary_prof, primary_sid = direct_sids[0] if direct_sids else (str(r.get("profile") or ""), "")

            # Pick best sanitized excerpt from run events or run summary/error
            reason_excerpt = ""
            for ev in r_evs:
                if ev["kind"] == "changes_requested" and ev.get("excerpt"):
                    reason_excerpt = ev["excerpt"]
                    break
            if not reason_excerpt:
                for ev in r_evs:
                    if ev.get("excerpt"):
                        reason_excerpt = ev["excerpt"]
                        break
            if not reason_excerpt:
                reason_excerpt = r.get("errorExcerpt") or r.get("summaryExcerpt") or ""

            rf = {
                "runKey": rk,
                "sourceKey": skey,
                "board": task["board"],
                "taskId": tid,
                "runId": rid,
                "profile": str(r.get("profile") or primary_prof or bmeta["ownerProfile"]),
                "resolvedProfile": primary_prof,
                "sessionId": primary_sid if can_open else "",
                "canOpenSession": can_open,
                "stepKey": r.get("stepKey") or "",
                "status": r.get("status") or "",
                "outcome": r.get("outcome") or "",
                "startedAt": r.get("startedAt") or 0,
                "endedAt": r.get("endedAt") or 0,
                "durationMs": max(0, (r.get("endedAt") or 0) - (r.get("startedAt") or 0))
                if (r.get("startedAt") and r.get("endedAt"))
                else 0,
                "resultAxis": result_axis,
                "workStage": stage,
                "isRejection": is_rej,
                "isReviewRun": is_rev,
                "attributionStatus": attr_status,
                "exclusionKind": exclusion_kind,
                "excludedProfiles": excl_profs,
                "isolationExcludedProfiles": excl_iso,
                "externalExcludedLabels": excl_ext,
                "reasonExcerpt": reason_excerpt,
                "allocations": allocs,  # list of (usage_record, weight, mode)
            }
            run_facts[rk] = rf
            task_run_list.append(rf)

        # Origin session (never double-counted as child execution cost; checked against authorized profiles)
        orig_sid = str(task.get("originSessionId") or "").strip()
        orig_prof = ""
        orig_can_open = False
        if orig_sid:
            # Prefer task createdBy, then ownerProfile, then unambiguous single profile containing orig_sid
            cand_profs = [p for p in (task.get("createdBy") or "", bmeta["ownerProfile"]) if p and p in auth_profiles]
            for cp in cand_profs:
                if (cp, orig_sid) in sessions_by_prof_sid:
                    orig_prof = cp
                    orig_can_open = True
                    break
            if not orig_can_open:
                hits = [p for (p, s) in sessions_by_prof_sid if s == orig_sid and p in auth_profiles]
                if len(hits) == 1:
                    orig_prof = hits[0]
                    orig_can_open = True

        task_facts[tkey] = {
            **task,
            "originProfile": orig_prof,
            "originCanOpen": orig_can_open,
            "runs": task_run_list,
            "rejectionCount": rejection_count,
            "failureRunCount": failure_run_count,
            "blockedRunCount": blocked_run_count,
            "reviewRunCount": review_run_count,
            "hasTaskRuns": bmeta["hasTaskRuns"],
            "hasTaskEvents": bmeta["hasTaskEvents"],
            "schemaComplete": bmeta["schemaComplete"],
        }

    # Step 6: Build workflow groups (priority 1: decomposition edges; priority 2: dependency components)
    workflows = _build_workflow_groups(
        tasks_by_key=tasks_by_key,
        decomp_children_by_task=decomp_children_by_task,
        dep_links_by_board=dep_links_by_board,
    )

    return {
        "includeAllProfiles": include_all,
        "authorizedProfiles": auth_profiles,
        "excludedProfiles": sorted(isolation_excluded_profiles),
        "crossProfileIncomplete": (not include_all) and (len(isolation_excluded_profiles) > 0),
        "externalExcludedLabels": sorted(external_excluded_labels),
        "externalIncomplete": len(external_excluded_labels) > 0,
        "snapshotUnstable": any_unstable,
        "boardMeta": board_meta,
        "taskFacts": task_facts,
        "runFacts": run_facts,
        "recordAllocations": record_allocations,
        "workflows": workflows,
    }


def _build_workflow_groups(
    *,
    tasks_by_key: dict[tuple[str, str], dict[str, Any]],
    decomp_children_by_task: dict[tuple[str, str], list[str]],
    dep_links_by_board: dict[str, list[dict[str, str]]],
) -> list[dict[str, Any]]:
    """Group tasks per board into cycle-safe workflow trees with explicit ``decomposition`` vs ``dependency`` edges."""
    tasks_by_board: dict[str, dict[str, dict[str, Any]]] = {}
    for (skey, tid), t in tasks_by_key.items():
        tasks_by_board.setdefault(skey, {})[tid] = t

    workflows: list[dict[str, Any]] = []

    for skey, tmap in sorted(tasks_by_board.items()):
        # Build explicit decomposition adjacency (parent -> children) and dependency adjacency (prereq -> dependent)
        decomp_children: dict[str, list[str]] = {}
        decomp_parents: dict[str, list[str]] = {}
        for (dk_skey, pid), cids in decomp_children_by_task.items():
            if dk_skey != skey or pid not in tmap:
                continue
            for cid in cids:
                if cid in tmap and cid != pid:
                    if cid not in decomp_children.setdefault(pid, []):
                        decomp_children[pid].append(cid)
                    if pid not in decomp_parents.setdefault(cid, []):
                        decomp_parents[cid].append(pid)

        dep_children: dict[str, list[str]] = {}
        dep_parents: dict[str, list[str]] = {}
        edges_all: list[dict[str, str]] = []
        seen_edge: set[tuple[str, str, str]] = set()
        for pid, cids in decomp_children.items():
            for cid in cids:
                ek = ("decomposition", pid, cid)
                if ek not in seen_edge:
                    seen_edge.add(ek)
                    edges_all.append({"type": "decomposition", "from": pid, "to": cid})

        for link in dep_links_by_board.get(skey) or ():
            pid = link["parentId"]
            cid = link["childId"]
            if pid not in tmap or cid not in tmap or pid == cid:
                continue
            if cid not in dep_children.setdefault(pid, []):
                dep_children[pid].append(cid)
            if pid not in dep_parents.setdefault(cid, []):
                dep_parents[cid].append(pid)
            ek = ("dependency", pid, cid)
            if ek not in seen_edge:
                seen_edge.add(ek)
                edges_all.append({"type": "dependency", "from": pid, "to": cid})

        # Build undirected adjacency to find connected components safely (handles diamonds, cycles, reverse edges)
        undir: dict[str, set[str]] = {tid: set() for tid in tmap}
        for e in edges_all:
            undir[e["from"]].add(e["to"])
            undir[e["to"]].add(e["from"])

        visited_comp: set[str] = set()
        all_tids_sorted = sorted(tmap.keys(), key=lambda tid: (tmap[tid].get("createdAt") or 0, tid))

        for start_tid in all_tids_sorted:
            if start_tid in visited_comp:
                continue
            comp: set[str] = set()
            q: deque[str] = deque([start_tid])
            visited_comp.add(start_tid)
            while q:
                cur = q.popleft()
                comp.add(cur)
                for nb in undir.get(cur, ()):
                    if nb not in visited_comp:
                        visited_comp.add(nb)
                        q.append(nb)

            comp_has_decomp = any(
                (t in decomp_children and any(c in comp for c in decomp_children[t])) for t in comp
            )

            # Choose root(s) deterministically (preserve multiple roots in multi-root DAGs like A->C, B->C!)
            if comp_has_decomp:
                decomp_roots = [
                    t for t in comp if not any(p in comp for p in decomp_parents.get(t, ())) and t in decomp_children
                ]
                decomp_roots.sort(key=lambda tid: (tmap[tid].get("createdAt") or 0, tid))
                root_list = decomp_roots or [min(comp, key=lambda tid: (tmap[tid].get("createdAt") or 0, tid))]
                root_tid = root_list[0]
                relation_source = "decomposed"
            else:
                dep_roots = [t for t in comp if not any(p in comp for p in dep_parents.get(t, ()))]
                dep_roots.sort(key=lambda tid: (tmap[tid].get("createdAt") or 0, tid))
                root_list = dep_roots or [min(comp, key=lambda tid: (tmap[tid].get("createdAt") or 0, tid))]
                root_tid = root_list[0]
                relation_source = "dependency" if len(comp) > 1 else "standalone"

            # Build flattened tree rows iteratively across ALL real roots (avoiding fabricated parent edges!)
            tree_rows: list[dict[str, Any]] = []
            primary_seen: set[str] = set()

            def _children_of(tid: str) -> list[tuple[str, str]]:
                out: list[tuple[str, str]] = []
                seen_local: set[str] = set()
                for c in decomp_children.get(tid, ()):
                    if c in comp and c not in seen_local:
                        seen_local.add(c)
                        out.append((c, "decomposition"))
                for c in dep_children.get(tid, ()):
                    if c in comp and c not in seen_local:
                        if tid in decomp_children.get(c, ()):
                            continue
                        seen_local.add(c)
                        out.append((c, "dependency"))
                return out

            def _traverse_from_root(start_id: str) -> None:
                stack: list[tuple[str, Optional[str], int, str, frozenset[str]]] = [
                    (start_id, None, 0, "root", frozenset())
                ]
                while stack:
                    tid, parent_tid, depth, rel_type, ancestors = stack.pop()
                    if tid in ancestors:
                        continue
                    is_shared_ref = tid in primary_seen
                    tree_rows.append(
                        {
                            "taskId": tid,
                            "parentTaskId": parent_tid,
                            "depth": depth,
                            "relationType": rel_type,
                            "sharedRef": is_shared_ref,
                        }
                    )
                    if is_shared_ref:
                        continue
                    primary_seen.add(tid)
                    next_anc = ancestors | {tid}
                    kids = _children_of(tid)
                    for c_tid, c_rel in reversed(kids):
                        if c_tid not in next_anc:
                            stack.append((c_tid, tid, depth + 1, c_rel, next_anc))

            for r_id in root_list:
                if r_id not in primary_seen:
                    _traverse_from_root(r_id)

            # Traverse any remaining unreached nodes (e.g., upstream prereqs pointing into a decomposed root) as roots
            remaining = sorted(comp - primary_seen, key=lambda tid: (tmap[tid].get("createdAt") or 0, tid))
            for rem_tid in remaining:
                if rem_tid not in primary_seen:
                    _traverse_from_root(rem_tid)

            comp_edges = [e for e in edges_all if e["from"] in comp and e["to"] in comp]
            workflows.append(
                {
                    "workflowKey": f"{skey}::{root_tid}",
                    "sourceKey": skey,
                    "board": tmap[root_tid]["board"],
                    "workspace": tmap[root_tid]["workspace"],
                    "rootTaskId": root_tid,
                    "relationSource": relation_source,
                    "taskIds": sorted(primary_seen),
                    "treeRows": tree_rows,
                    "edges": comp_edges,
                }
            )

    return workflows


def summarize_run_cost(
    rf: dict[str, Any],
    *,
    window_from: Optional[int] = None,
    window_to: Optional[int] = None,
    allowed_usage_ids: Optional[set[str]] = None,
    has_narrow_filter: bool = False,
) -> dict[str, Any]:
    """Evaluate a single Run's conserved cost/tokens under full-lifecycle or filtered window."""
    if rf["attributionStatus"] == "profile_excluded":
        in_window = False
        if not has_narrow_filter and window_from is not None and window_to is not None:
            r_start = int(rf.get("startedAt") or 0)
            r_end = int(rf.get("endedAt") or r_start)
            if r_start > 0 and r_end >= window_from and r_start <= window_to:
                in_window = True
        return {
            "costUsd": None,
            "costUnits": None,
            "cacheSavingsUsd": None,
            "savingsUnits": None,
            "tokens": None,
            "inputTokens": None,
            "cacheReadTokens": None,
            "cacheWriteTokens": None,
            "outputTokens": None,
            "apiCalls": None,
            "cacheHitPct": None,
            "models": [],
            "inFilterWindow": in_window,
        }

    cost_units = 0
    sav_units = 0
    tokens = 0
    inp = 0
    cr = 0
    cw = 0
    outp = 0
    calls = 0
    models: list[str] = []
    seen_m: set[str] = set()
    in_window = False

    for alloc in rf.get("allocations") or ():
        u = alloc["usage"]
        ts = int(u.get("ts") or 0)
        u_in_win = True
        if window_from is not None and ts < window_from:
            u_in_win = False
        if window_to is not None and ts > window_to:
            u_in_win = False
        if allowed_usage_ids is not None and str(u.get("id")) not in allowed_usage_ids:
            u_in_win = False
        if not u_in_win:
            continue
        in_window = True
        cost_units += int(alloc["costUnits"])
        sav_units += int(alloc["savingsUnits"])
        tokens += int(alloc["tokens"])
        inp += int(alloc["inputTokens"])
        cr += int(alloc["cacheReadTokens"])
        cw += int(alloc["cacheWriteTokens"])
        outp += int(alloc.get("outputTokens") or 0)
        calls += int(alloc["apiCalls"])
        m = str(u.get("canonicalModel") or u.get("model") or "")
        if m and m not in seen_m:
            seen_m.add(m)
            models.append(m)

    if not in_window and not has_narrow_filter and window_from is not None and window_to is not None:
        r_start = int(rf.get("startedAt") or 0)
        r_end = int(rf.get("endedAt") or r_start)
        if r_start > 0 and r_end >= window_from and r_start <= window_to:
            in_window = True

    return {
        "costUsd": _units_to_usd(cost_units),
        "costUnits": cost_units,
        "cacheSavingsUsd": _units_to_usd(sav_units),
        "savingsUnits": sav_units,
        "tokens": tokens,
        "inputTokens": inp,
        "cacheReadTokens": cr,
        "cacheWriteTokens": cw,
        "outputTokens": outp,
        "apiCalls": calls,
        "cacheHitPct": compute_cache_hit_pct(inp, cr, cw) if (inp + cr + cw) > 0 else None,
        "models": models,
        "inFilterWindow": in_window,
    }


def summarize_task_costs(
    tf: dict[str, Any],
    *,
    window_from: Optional[int] = None,
    window_to: Optional[int] = None,
    allowed_usage_ids: Optional[set[str]] = None,
    has_narrow_filter: bool = False,
) -> dict[str, Any]:
    """Compute mutually-exclusive dual-axis breakdown, overlapping diagnostics, and coverage for a single task."""
    bd_units = _zero_breakdown_units()
    post_rejection_units = 0
    failure_during_rework_units = 0
    total_tokens = 0
    total_calls = 0
    total_sav_units = 0
    active_duration_ms = 0
    any_in_window = False

    total_runs = len(tf["runs"])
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

    for rf in tf["runs"]:
        if rf["profile"]:
            roles.add(rf["profile"])
        active_duration_ms += int(rf.get("durationMs") or 0)
        st = rf["attributionStatus"]
        if st == "profile_excluded":
            excluded_profile_runs += 1
            if int(rf.get("startedAt") or 0) <= 0:
                unwindowable_excluded_runs += 1
            if rf.get("exclusionKind") == "isolation":
                isolation_excluded_runs += 1
            else:
                external_excluded_runs += 1
            isolation_excluded_profiles.update(rf.get("isolationExcludedProfiles") or ())
            external_excluded_labels.update(rf.get("externalExcludedLabels") or ())
        elif st == "unresolved":
            unresolved_runs += 1
        else:
            attributed_runs += 1
            if st == "shared":
                shared_runs += 1
            elif st == "unpriced":
                unpriced_runs += 1
            elif st == "local_free":
                local_free_runs += 1

        rc = summarize_run_cost(
            rf,
            window_from=window_from,
            window_to=window_to,
            allowed_usage_ids=allowed_usage_ids,
            has_narrow_filter=has_narrow_filter,
        )
        if rc["inFilterWindow"]:
            any_in_window = True
            window_run_count += 1
        if rc["costUnits"] is None:
            continue

        cu = int(rc["costUnits"])
        total_sav_units += int(rc["savingsUnits"] or 0)
        total_tokens += int(rc["tokens"] or 0)
        total_calls += int(rc["apiCalls"] or 0)

        res_ax = rf["resultAxis"]
        stage = rf["workStage"]
        if res_ax == "failure":
            bd_units["failureUsd"] += cu
        elif res_ax == "blocked":
            bd_units["blockedUsd"] += cu
        elif res_ax == "normal" and stage == "initial":
            bd_units["initialNormalUsd"] += cu
        elif res_ax == "normal" and stage == "rework":
            bd_units["reworkNormalUsd"] += cu
        else:
            bd_units["otherUsd"] += cu

        if stage == "rework":
            post_rejection_units += cu
            if res_ax == "failure":
                failure_during_rework_units += cu

    total_units = sum(bd_units.values())
    rounded_bd = {k: _units_to_usd(v) for k, v in bd_units.items()}
    attributed_cost = _units_to_usd(total_units)

    schema_ok = bool(tf.get("hasTaskRuns") and tf.get("hasTaskEvents") and tf.get("schemaComplete", True))
    if not schema_ok or total_runs == 0 or attributed_runs == 0:
        evidence = "none"
    elif excluded_profile_runs == 0 and unresolved_runs == 0 and shared_runs == 0 and unpriced_runs == 0:
        evidence = "full"
    else:
        evidence = "partial"

    return {
        "attributedCostUsd": attributed_cost,
        "attributedCostUnits": total_units,
        "cacheSavingsUsd": _units_to_usd(total_sav_units),
        "cacheSavingsUnits": total_sav_units,
        "tokens": total_tokens,
        "apiCalls": total_calls,
        "activeDurationMs": active_duration_ms,
        "inFilterWindow": any_in_window,
        "windowRunCount": window_run_count,
        "breakdown": rounded_bd,
        "breakdownUnits": dict(bd_units),
        "diagnostics": {
            "postRejectionUsd": _units_to_usd(post_rejection_units),
            "failureDuringReworkUsd": _units_to_usd(failure_during_rework_units),
            "postRejectionUnits": post_rejection_units,
            "failureDuringReworkUnits": failure_during_rework_units,
        },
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
        "evidence": evidence,
        "roles": sorted(roles),
    }
