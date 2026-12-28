"""On-demand, strictly read-only Kanban Run & Event evidence reader.

Completely decoupled from ``RawHermesReader.get_snapshot()`` so hot paths
(``/query``, ``/live-pulse``, ``/badges/*``) never pay event-table scan overhead
or suffer cache invalidation storms from high-frequency ``heartbeat`` writes.
"""
from __future__ import annotations

import json
import re
import sqlite3
import threading
from pathlib import Path
from typing import Any, Optional

from .paths import canonical_profile_name_for_dir, detect_active_profile_name, normalize_workspace, safe_float, safe_int
from .sqlite_utils import (
    compute_kanban_content_stamp,
    compute_kanban_events_sig_from_conn,
    discover_kanban_board_sources,
    hash_kanban_core_rows,
    open_readonly_sqlite,
    stat_sqlite_pair,
)

RELEVANT_EVENT_KINDS: tuple[str, ...] = (
    "owner_admitted",
    "changes_requested",
    "review_requested",
    "claimed",
    "review_reopened",
    "descendant_invalidated",
    "blocked",
    "block_loop_detected",
    "crashed",
    "timed_out",
    "rate_limited",
    "gave_up",
    "stale",
    "decomposed",
)

_RELEVANT_KINDS_SQL = ", ".join(f"'{k}'" for k in RELEVANT_EVENT_KINDS)
_CTRL_TRANS = str.maketrans(
    {
        **{c: " " for c in range(0x00, 0x20)},
        **{c: " " for c in range(0x7F, 0xA1)},  # includes 0xA0 NBSP
        0x1680: " ",
        **{c: " " for c in range(0x2000, 0x200E)},  # Unicode spaces + ZWSP/ZWNJ/ZWJ
        0x2028: " ",
        0x2029: " ",
        0x202F: " ",
        0x205F: " ",
        0x3000: " ",
        0xFEFF: " ",
    }
)
_SENSITIVE_KEY_ALT = (
    r"(?:(?:api|access|secret|private|client)[_-]?(?:key|secret)|"
    r"(?:access|refresh|auth|id|session)[_-]?token|"
    r"key|token|secret|password|passwd)"
)
_CREDENTIAL_PATTERNS: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"\b(?:sk-[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9_]{16,}|xox[baprs]-[A-Za-z0-9-]{12,}|AIza[0-9A-Za-z_-]{20,})\b", re.ASCII), "[REDACTED]"),
    (re.compile(r"(?ai)\b(bearer)\s+[A-Za-z0-9._~+/-]{6,}=*"), r"\1 [REDACTED]"),
    # Double-quoted values (handles spaces, commas, escaped quotes, short values, AND truncated unclosed quotes)
    (re.compile(rf'(?ai)(["\']?\b{_SENSITIVE_KEY_ALT}\b["\']?\s*[:=]\s*")((?:\\.|[^"\\])*)("|$)'), r"\1[REDACTED]\3"),
    # Single-quoted values (also handles truncated unclosed quote)
    (re.compile(rf"(?ai)([\"']?\b{_SENSITIVE_KEY_ALT}\b[\"']?\s*[:=]\s*')((?:\\.|[^'\\])*)('|$)"), r"\1[REDACTED]\3"),
    # Unquoted values (covers JSON numeric/bool values like {"password":1234} and bare key=val)
    (re.compile(rf'(?ai)(["\']?\b{_SENSITIVE_KEY_ALT}\b["\']?\s*[:=]\s*)(?!["\'])([^\s\'",;}}\]]+)'), r"\1[REDACTED]"),
)
_HOME_PATH_RE = re.compile(r"(?:/home/[^/\s'\"]+|/Users/[^/\s'\"]+|/root(?=[/\s'\"]|$)|[A-Za-z]:\\Users\\[^\\\s'\"]+)", re.ASCII)
_KEY_ASSIGN_GUARD_RE = re.compile(r"(?ai)(?:key|token|secret|password|passwd)[\"']?\s*[:=]")
_DB_PROFILE_RE = re.compile(r"(?:^|[/\\])profiles[/\\]([^/\\]+)[/\\]state\.db$", re.IGNORECASE)
_DB_ROOT_STATE_RE = re.compile(r"(?:^|[/\\])state\.db$", re.IGNORECASE)


def _to_ms(val: Any, fallback: int = 0) -> int:
    if type(val) is int:
        if val <= 0:
            return fallback
        return val if val > 1_000_000_000_000 else val * 1000
    n = safe_float(val, 0.0)
    if n <= 0:
        return fallback
    return int(n) if n > 1e12 else int(n * 1000)


def sanitize_excerpt(raw: Any, limit: int = 240) -> str:
    """Clean, redact credentials & home paths, and truncate human-readable excerpts."""
    if not raw:
        return ""
    # Normalize control & Unicode whitespace and collapse runs BEFORE bounding scan window
    # so long whitespace padding can never push a secret past the redaction boundary.
    collapsed = " ".join(str(raw)[:4096].translate(_CTRL_TRANS).split())
    if not collapsed:
        return ""
    scan_cap = max(1024, limit * 3)
    text = collapsed[:scan_cap]
    low = text.lower()
    if (
        "sk-" in low
        or "xox" in low
        or "aiza" in low
        or "ghp_" in low
        or "gho_" in low
        or "ghu_" in low
        or "ghs_" in low
        or "ghr_" in low
    ):
        text = _CREDENTIAL_PATTERNS[0][0].sub(_CREDENTIAL_PATTERNS[0][1], text)
    if "bearer" in low:
        text = _CREDENTIAL_PATTERNS[1][0].sub(_CREDENTIAL_PATTERNS[1][1], text)
    if (
        (":" in low or "=" in low)
        and ("key" in low or "token" in low or "secret" in low or "password" in low or "passwd" in low)
        and _KEY_ASSIGN_GUARD_RE.search(text) is not None
    ):
        for pat, repl in _CREDENTIAL_PATTERNS[2:]:
            text = pat.sub(repl, text)
    if "/home/" in text or "/Users/" in text or "/root" in text or "\\Users\\" in text:
        text = _HOME_PATH_RE.sub("~", text)
    text = " ".join(text.split()).strip()
    if len(text) <= limit:
        return text
    return text[: max(1, limit - 1)].rstrip() + "…"


def _parse_json_dict(raw: Any) -> dict[str, Any]:
    if not raw or raw == "{}":
        return {}
    if isinstance(raw, dict):
        return raw
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else {}
    except (ValueError, TypeError):
        return {}


def _extract_worker_sids(meta: dict[str, Any]) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for key in ("worker_session_id", "session_id", "subagent_session_id"):
        val = meta.get(key)
        if isinstance(val, str) and val.strip() and val.strip() not in seen:
            seen.add(val.strip())
            out.append(val.strip())
    arr = meta.get("session_ids")
    if isinstance(arr, list):
        for item in arr:
            if isinstance(item, str) and item.strip() and item.strip() not in seen:
                seen.add(item.strip())
                out.append(item.strip())
    return out


def _infer_profile_hint_from_db_path(db_str: str) -> str:
    """Pure string inference of profile name from an event's ``db`` field (never touches disk)."""
    s = str(db_str or "").strip()
    if not s:
        return ""
    m = _DB_PROFILE_RE.search(s)
    if m and m.group(1):
        return canonical_profile_name_for_dir(m.group(1))
    if _DB_ROOT_STATE_RE.search(s):
        return "default"
    return ""


def _resolve_owner_profile(kb_path: Path) -> str:
    if kb_path.parent.parent.name == "boards" and kb_path.parent.parent.parent.name == "kanban":
        base_dir = kb_path.parent.parent.parent.parent
    else:
        base_dir = kb_path.parent
    return detect_active_profile_name(base_dir)


def _read_board_evidence_once(
    source: dict[str, Any],
    *,
    task_ids_filter: Optional[set[str]] = None,
) -> dict[str, Any]:
    """Read tasks, links, runs, and filtered events inside one short read-only transaction."""
    db_path: Path = source["path"]
    source_key = str(source["sourceKey"])
    board = str(source["board"])
    ws = normalize_workspace("", board)
    owner_profile = _resolve_owner_profile(db_path)

    stamp_before = stat_sqlite_pair(db_path)
    conn = open_readonly_sqlite(db_path)
    if conn is None:
        return {
            "sourceKey": source_key,
            "board": board,
            "ownerId": str(source.get("ownerId") or ""),
            "ownerProfile": owner_profile,
            "scope": str(source.get("scope") or "active"),
            "path": str(db_path),
            "realPath": str(source.get("realPath") or db_path),
            "stamp": (-1, -1, -1, -1, -1),
            "readOk": False,
            "snapshotUnstable": False,
            "hasTasks": False,
            "hasTaskRuns": False,
            "hasTaskEvents": False,
            "schemaComplete": False,
            "tasks": [],
            "links": [],
            "runs": [],
            "events": [],
        }

    tasks: list[dict[str, Any]] = []
    links: list[dict[str, Any]] = []
    runs: list[dict[str, Any]] = []
    events: list[dict[str, Any]] = []
    has_tasks = False
    has_runs = False
    has_events = False
    runs_schema_ok = False
    events_schema_ok = False
    read_ok = False

    try:
        conn.execute("BEGIN DEFERRED")
        tables = {
            r["name"]
            for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
        }
        raw_cur = conn.cursor()
        raw_cur.row_factory = None
        stamp_task_rows: Optional[list[tuple[Any, ...]]] = None
        stamp_link_rows: Optional[list[tuple[Any, ...]]] = None
        stamp_run_rows: Optional[list[tuple[Any, ...]]] = None
        stamp_has_run_id = False
        events_sig: tuple[Any, ...] = ("no_events",)

        if "tasks" in tables:
            t_cols = {c["name"] for c in conn.execute("PRAGMA table_info(tasks)").fetchall()}
            if "id" in t_cols:
                has_tasks = True

                def _tcol(name: str, default_expr: str) -> str:
                    return name if name in t_cols else f"{default_expr} AS {name}"

                sql = f"""
                    SELECT id,
                           {_tcol('title', "''")},
                           {_tcol('status', "'todo'")},
                           {_tcol('assignee', "''")},
                           {_tcol('created_by', "''")},
                           {_tcol('workflow_template_id', "''")},
                           {_tcol('session_id', "''")},
                           {_tcol('workspace_path', "''")},
                           {_tcol('created_at', '0')},
                           {_tcol('started_at', '0')},
                           {_tcol('completed_at', '0')},
                           {_tcol('consecutive_failures', '0')},
                           {_tcol('block_recurrences', '0')},
                           {_tcol('project_id', "''")}
                    FROM tasks
                    ORDER BY id
                """
                fetched_tasks = raw_cur.execute(sql).fetchall()
                if task_ids_filter is None:
                    stamp_task_rows = fetched_tasks
                for t in fetched_tasks:
                    tid = str(t[0])
                    if task_ids_filter is not None and tid not in task_ids_filter:
                        continue
                    tasks.append(
                        {
                            "sourceKey": source_key,
                            "board": board,
                            "ownerProfile": owner_profile,
                            "workspace": ws,
                            "taskId": tid,
                            "title": str(t[1] or tid)[:140],
                            "status": str(t[2] or "todo"),
                            "assignee": str(t[3] or ""),
                            "createdBy": str(t[4] or ""),
                            "workflowTemplateId": str(t[5] or ""),
                            "originSessionId": str(t[6] or ""),
                            "workspacePath": str(t[7] or ""),
                            "createdAt": _to_ms(t[8]),
                            "startedAt": _to_ms(t[9]),
                            "completedAt": _to_ms(t[10]),
                            "consecutiveFailures": max(0, safe_int(t[11], 0)),
                            "blockRecurrences": max(0, safe_int(t[12], 0)),
                        }
                    )

        if "task_links" in tables:
            tl_cols = {c["name"] for c in conn.execute("PRAGMA table_info(task_links)").fetchall()}
            if "parent_id" in tl_cols and "child_id" in tl_cols:
                fetched_links = raw_cur.execute(
                    "SELECT parent_id, child_id FROM task_links ORDER BY parent_id, child_id"
                ).fetchall()
                if task_ids_filter is None:
                    stamp_link_rows = fetched_links
                for l in fetched_links:
                    pid = str(l[0])
                    cid = str(l[1])
                    if task_ids_filter is not None and pid not in task_ids_filter and cid not in task_ids_filter:
                        continue
                    links.append({"parentId": pid, "childId": cid})

        if "task_runs" in tables:
            tr_cols = {c["name"] for c in conn.execute("PRAGMA table_info(task_runs)").fetchall()}
            if "task_id" in tr_cols and task_ids_filter is None:
                stamp_has_run_id = "id" in tr_cols
                if not stamp_has_run_id:
                    # Schema lacks 'id' column (degraded board): still capture stamp_run_rows for consistent contentStamp
                    sel_parts_noid = []
                    for cname, cdef in (
                        ("id", "NULL"),
                        ("task_id", "''"),
                        ("profile", "''"),
                        ("step_key", "''"),
                        ("status", "''"),
                        ("outcome", "''"),
                        ("started_at", "0"),
                        ("ended_at", "0"),
                        ("summary", "''"),
                        ("metadata", "''"),
                        ("error", "''"),
                    ):
                        if cname in ("summary", "error") and cname in tr_cols:
                            sel_parts_noid.append(f"SUBSTR({cname}, 1, 1024), LENGTH({cname})")
                        elif cname in tr_cols:
                            sel_parts_noid.append(cname)
                        else:
                            sel_parts_noid.append(f"{cdef} AS {cname}")
                    stamp_run_rows = raw_cur.execute(
                        f"SELECT {', '.join(sel_parts_noid)} FROM task_runs ORDER BY rowid"
                    ).fetchall()
            # Require real 'id' identity column to avoid colliding synthetic run_id=0 keys
            if "id" in tr_cols and "task_id" in tr_cols:
                has_runs = True
                runs_schema_ok = {"id", "task_id", "status", "outcome", "started_at"}.issubset(tr_cols)
                seen_run_ids: set[int] = set()

                def _trcol(name: str, default_expr: str) -> str:
                    return name if name in tr_cols else f"{default_expr} AS {name}"

                has_sum = "summary" in tr_cols
                has_err = "error" in tr_cols
                sum_sel = "SUBSTR(summary, 1, 1024), LENGTH(summary)" if has_sum else "'' AS summary"
                err_sel = "SUBSTR(error, 1, 1024), LENGTH(error)" if has_err else "'' AS error"
                run_sql_base = f"""
                    SELECT id,
                           task_id,
                           {_trcol('profile', "''")},
                           {_trcol('step_key', "''")},
                           {_trcol('status', "''")},
                           {_trcol('outcome', "''")},
                           {_trcol('started_at', '0')},
                           {_trcol('ended_at', '0')},
                           {sum_sel},
                           {_trcol('metadata', "''")},
                           {err_sel}
                    FROM task_runs
                """
                # Column offsets vary slightly depending on whether summary/error expanded to (SUBSTR, LENGTH)
                idx_sum = 8
                idx_meta = 10 if has_sum else 9
                idx_err = idx_meta + 1

                def _append_valid_run_tuple(row: tuple[Any, ...]) -> None:
                    nonlocal runs_schema_ok
                    raw_id = row[0]
                    if raw_id is None or isinstance(raw_id, (bool, float)):
                        runs_schema_ok = False
                        return
                    if isinstance(raw_id, int):
                        rid_int = raw_id
                    elif isinstance(raw_id, str):
                        s = raw_id.strip()
                        if not s.isdigit():
                            runs_schema_ok = False
                            return
                        rid_int = int(s)
                    else:
                        runs_schema_ok = False
                        return
                    if rid_int <= 0 or rid_int in seen_run_ids:
                        runs_schema_ok = False
                        return
                    seen_run_ids.add(rid_int)
                    meta = _parse_json_dict(row[idx_meta])
                    worker_sids = _extract_worker_sids(meta)
                    origin_sid = str(meta.get("origin_session_id") or "").strip()
                    err_excerpt = sanitize_excerpt(row[idx_err])
                    runs.append(
                        {
                            "sourceKey": source_key,
                            "board": board,
                            "runId": rid_int,
                            "taskId": str(row[1]),
                            "profile": str(row[2] or ""),
                            "stepKey": str(row[3] or ""),
                            "status": str(row[4] or "").strip().lower(),
                            "outcome": str(row[5] or "").strip().lower(),
                            "startedAt": _to_ms(row[6]),
                            "endedAt": _to_ms(row[7]),
                            "workerSessionIds": worker_sids,
                            "originSessionId": origin_sid,
                            "summaryExcerpt": "" if err_excerpt else sanitize_excerpt(row[idx_sum]),
                            "errorExcerpt": err_excerpt,
                        }
                    )

                if task_ids_filter is not None:
                    id_list = sorted(task_ids_filter)
                    for i in range(0, len(id_list), 200):
                        chunk = id_list[i : i + 200]
                        ph = ",".join("?" for _ in chunk)
                        for r in raw_cur.execute(f"{run_sql_base} WHERE task_id IN ({ph})", chunk):
                            _append_valid_run_tuple(r)
                else:
                    fetched_runs = raw_cur.execute(f"{run_sql_base} ORDER BY rowid").fetchall()
                    stamp_run_rows = fetched_runs
                    for r in fetched_runs:
                        _append_valid_run_tuple(r)

        if "task_events" in tables:
            te_cols = {c["name"] for c in conn.execute("PRAGMA table_info(task_events)").fetchall()}
            if "kind" in te_cols and ("task_id" in te_cols or "run_id" in te_cols):
                has_events = True
                events_schema_ok = {"task_id", "run_id", "kind", "payload", "created_at"}.issubset(te_cols)
                run_id_to_task_id = {r["runId"]: r["taskId"] for r in runs}

                def _tecol(name: str, default_expr: str) -> str:
                    return name if name in te_cols else f"{default_expr} AS {name}"

                ev_select = f"""
                    SELECT {_tecol('id', '0')},
                           {_tecol('task_id', "''")},
                           {_tecol('run_id', 'NULL')},
                           kind,
                           {_tecol('payload', "''")},
                           {_tecol('created_at', '0')}
                    FROM task_events
                """
                if task_ids_filter is not None and "task_id" in te_cols:
                    id_list = sorted(task_ids_filter)
                    # Uses idx_events_non_heartbeat (task_id, kind) without N+1 queries
                    for i in range(0, len(id_list), 200):
                        chunk = id_list[i : i + 200]
                        ph = ",".join("?" for _ in chunk)
                        for ev in raw_cur.execute(
                            f"{ev_select} WHERE task_id IN ({ph}) AND kind != 'heartbeat' AND kind IN ({_RELEVANT_KINDS_SQL})",
                            chunk,
                        ):
                            events.append(_parse_event_tuple(ev, run_id_to_task_id=run_id_to_task_id))
                else:
                    ev_cnt = 0
                    ev_id_seen = False
                    ev_min_id = 0
                    ev_max_id = 0
                    ev_sum_id = 0
                    ev_sum_plen = 0
                    ev_non_int_id = False
                    ev_has_id_payload = ("id" in te_cols and "payload" in te_cols)
                    ev_schema_sig = ("run_id" in te_cols, "task_id" in te_cols, "payload" in te_cols, "created_at" in te_cols)
                    for ev in raw_cur.execute(
                        f"{ev_select} WHERE kind != 'heartbeat' AND kind IN ({_RELEVANT_KINDS_SQL})"
                    ):
                        if task_ids_filter is None and ev_has_id_payload:
                            ev_cnt += 1
                            raw_eid = ev[0]
                            if raw_eid is not None:
                                if type(raw_eid) is int:
                                    if not ev_id_seen:
                                        ev_id_seen = True
                                        ev_min_id = raw_eid
                                        ev_max_id = raw_eid
                                    else:
                                        if raw_eid < ev_min_id:
                                            ev_min_id = raw_eid
                                        if raw_eid > ev_max_id:
                                            ev_max_id = raw_eid
                                    ev_sum_id += raw_eid
                                else:
                                    ev_non_int_id = True
                            rp = ev[4]
                            if rp is not None:
                                if type(rp) is str:
                                    ev_sum_plen += len(rp)
                                elif isinstance(rp, (bytes, bytearray)):
                                    ev_sum_plen += len(rp.decode("utf-8", errors="replace"))
                                else:
                                    ev_sum_plen += len(str(rp))
                        parsed_ev = _parse_event_tuple(ev, run_id_to_task_id=run_id_to_task_id)
                        if task_ids_filter is not None and parsed_ev["taskId"] and parsed_ev["taskId"] not in task_ids_filter:
                            continue
                        events.append(parsed_ev)
                    if task_ids_filter is None:
                        if ev_has_id_payload and not ev_non_int_id:
                            events_sig = (
                                "ev_agg_v1",
                                ev_schema_sig,
                                ev_cnt,
                                ev_min_id,
                                ev_max_id,
                                ev_sum_id,
                                ev_sum_plen,
                            )
                        else:
                            events_sig = compute_kanban_events_sig_from_conn(
                                conn,
                                tables,
                                relevant_event_kinds_sql=_RELEVANT_KINDS_SQL,
                            )

        if task_ids_filter is None:
            core_digest = hash_kanban_core_rows(
                stamp_task_rows,
                stamp_link_rows,
                stamp_run_rows,
                has_run_id=stamp_has_run_id,
            )
            content_stamp = ("kb_full_v1", core_digest, events_sig)
        else:
            content_stamp = None
        conn.execute("COMMIT")
        read_ok = True
    except sqlite3.Error:
        try:
            conn.execute("ROLLBACK")
        except sqlite3.Error:
            pass
        read_ok = False
        content_stamp = None
    finally:
        conn.close()

    stamp_after = stat_sqlite_pair(db_path)
    unstable = read_ok and (stamp_after != stamp_before)
    return {
        "sourceKey": source_key,
        "board": board,
        "ownerId": str(source.get("ownerId") or ""),
        "ownerProfile": owner_profile,
        "scope": str(source.get("scope") or "active"),
        "path": str(db_path),
        "realPath": str(source.get("realPath") or db_path),
        "stamp": stamp_after if read_ok else (-1, -1, -1, -1, -1),
        "contentStamp": content_stamp if (read_ok and not unstable) else None,
        "readOk": read_ok,
        "snapshotUnstable": unstable,
        "hasTasks": has_tasks,
        "hasTaskRuns": has_runs,
        "hasTaskEvents": has_events,
        "schemaComplete": bool(has_tasks and runs_schema_ok and events_schema_ok),
        "tasks": tasks,
        "links": links,
        "runs": runs,
        "events": events,
    }


def _parse_run_row(
    r: sqlite3.Row,
    source_key: str,
    board: str,
    *,
    run_id_override: Optional[int] = None,
) -> dict[str, Any]:
    meta = _parse_json_dict(r["metadata"])
    worker_sids = _extract_worker_sids(meta)
    origin_sid = str(meta.get("origin_session_id") or "").strip()
    err_excerpt = sanitize_excerpt(r["error"])
    return {
        "sourceKey": source_key,
        "board": board,
        "runId": run_id_override if run_id_override is not None else safe_int(r["id"], 0),
        "taskId": str(r["task_id"]),
        "profile": str(r["profile"] or ""),
        "stepKey": str(r["step_key"] or ""),
        "status": str(r["status"] or "").strip().lower(),
        "outcome": str(r["outcome"] or "").strip().lower(),
        "startedAt": _to_ms(r["started_at"]),
        "endedAt": _to_ms(r["ended_at"]),
        "workerSessionIds": worker_sids,
        "originSessionId": origin_sid,
        "summaryExcerpt": "" if err_excerpt else sanitize_excerpt(r["summary"]),
        "errorExcerpt": err_excerpt,
    }


def _parse_event_tuple(
    ev: tuple[Any, ...],
    *,
    run_id_to_task_id: Optional[dict[int, str]] = None,
) -> dict[str, Any]:
    ev_id_raw, raw_tid_val, raw_run_id, raw_kind, raw_payload, raw_created = ev
    kind = str(raw_kind or "").strip().lower()
    run_id = safe_int(raw_run_id, 0) if raw_run_id is not None else None
    raw_tid = str(raw_tid_val or "").strip() if raw_tid_val is not None else ""
    if not raw_tid and run_id is not None and run_id > 0 and run_id_to_task_id:
        raw_tid = run_id_to_task_id.get(run_id, "")
    payload = _parse_json_dict(raw_payload)

    rec: dict[str, Any] = {
        "eventId": safe_int(ev_id_raw, 0),
        "taskId": raw_tid,
        "runId": run_id,
        "kind": kind,
        "createdAt": _to_ms(raw_created),
    }
    if kind == "owner_admitted":
        db_str = str(payload.get("db") or "").strip()
        rec["sessionId"] = str(payload.get("session_id") or "").strip()
        rec["dbPath"] = db_str
        rec["profileHint"] = _infer_profile_hint_from_db_path(db_str)
    elif kind == "claimed":
        rec["sourceStatus"] = str(payload.get("source_status") or "").strip().lower()
    elif kind == "decomposed":
        raw_children = payload.get("child_ids")
        if isinstance(raw_children, list):
            rec["childIds"] = [str(c).strip() for c in raw_children if str(c).strip()]
        else:
            rec["childIds"] = []
    elif kind == "changes_requested":
        rec["excerpt"] = sanitize_excerpt(payload.get("reason") or payload.get("summary") or payload.get("message"))
    elif kind == "review_requested":
        rec["excerpt"] = sanitize_excerpt(payload.get("summary") or payload.get("message"))
    elif kind in ("blocked", "block_loop_detected", "crashed", "timed_out", "rate_limited", "gave_up", "stale"):
        rec["excerpt"] = sanitize_excerpt(
            payload.get("reason") or payload.get("error") or payload.get("message") or payload.get("summary")
        )
    return rec


def _parse_event_row(
    ev: sqlite3.Row,
    *,
    run_id_to_task_id: Optional[dict[int, str]] = None,
) -> dict[str, Any]:
    kind = str(ev["kind"] or "").strip().lower()
    raw_run_id = ev["run_id"]
    run_id = safe_int(raw_run_id, 0) if raw_run_id is not None else None
    raw_tid = str(ev["task_id"] or "").strip() if ev["task_id"] is not None else ""
    if not raw_tid and run_id is not None and run_id > 0 and run_id_to_task_id:
        raw_tid = run_id_to_task_id.get(run_id, "")
    payload = _parse_json_dict(ev["payload"])

    rec: dict[str, Any] = {
        "eventId": safe_int(ev["id"], 0),
        "taskId": raw_tid,
        "runId": run_id,
        "kind": kind,
        "createdAt": _to_ms(ev["created_at"]),
    }
    if kind == "owner_admitted":
        db_str = str(payload.get("db") or "").strip()
        rec["sessionId"] = str(payload.get("session_id") or "").strip()
        rec["dbPath"] = db_str
        rec["profileHint"] = _infer_profile_hint_from_db_path(db_str)
    elif kind == "claimed":
        rec["sourceStatus"] = str(payload.get("source_status") or "").strip().lower()
    elif kind == "decomposed":
        raw_children = payload.get("child_ids")
        if isinstance(raw_children, list):
            rec["childIds"] = [str(c).strip() for c in raw_children if str(c).strip()]
        else:
            rec["childIds"] = []
    elif kind == "changes_requested":
        rec["excerpt"] = sanitize_excerpt(payload.get("reason") or payload.get("summary") or payload.get("message"))
    elif kind == "review_requested":
        rec["excerpt"] = sanitize_excerpt(payload.get("summary") or payload.get("message"))
    elif kind in ("blocked", "block_loop_detected", "crashed", "timed_out", "rate_limited", "gave_up", "stale"):
        rec["excerpt"] = sanitize_excerpt(
            payload.get("reason") or payload.get("error") or payload.get("message") or payload.get("summary")
        )
    return rec


class KanbanEvidenceReader:
    """Stat-cached, on-demand Kanban evidence reader for workflows and cost diagnostics."""

    def __init__(self, hermes_home: str | Path) -> None:
        self.hermes_home = Path(hermes_home).expanduser()
        self._lock = threading.RLock()
        self._board_cache: dict[tuple[str, str], dict[str, Any]] = {}
        self._board_locks: dict[str, threading.Lock] = {}

    def invalidate(self) -> None:
        with self._lock:
            self._board_cache.clear()

    def _get_board_lock(self, key: str) -> threading.Lock:
        with self._lock:
            lk = self._board_locks.get(key)
            if lk is None:
                lk = threading.Lock()
                self._board_locks[key] = lk
            return lk

    def load_all_boards(self, *, include_all_profiles: bool = False) -> list[dict[str, Any]]:
        """Discover and load evidence for all authorized Kanban boards."""
        sources = discover_kanban_board_sources(
            self.hermes_home,
            include_all_profiles=include_all_profiles,
        )
        live_keys = {(str(s["sourceKey"]), str(s["realPath"])) for s in sources}
        with self._lock:
            for k in list(self._board_cache):
                if k not in live_keys:
                    self._board_cache.pop(k, None)

        return [self.load_board(src) for src in sources]

    def get_board_content_stamp(self, source: dict[str, Any]) -> tuple[Any, ...]:
        """Return a heartbeat-immune content stamp for *source* (updates cached file stamp in place on pure heartbeat)."""
        cache_key = (str(source["sourceKey"]), str(source["realPath"]))
        db_path: Path = source["path"]
        raw_stat = stat_sqlite_pair(db_path)

        with self._lock:
            cached = self._board_cache.get(cache_key)
            if (
                cached is not None
                and cached.get("readOk")
                and not cached.get("snapshotUnstable")
                and cached.get("contentStamp") is not None
                and cached["stamp"] == raw_stat
            ):
                return cached["contentStamp"]

        if (
            cached is not None
            and cached.get("readOk")
            and not cached.get("snapshotUnstable")
            and cached.get("contentStamp") is not None
        ):
            blk = self._get_board_lock(cache_key[0])
            with blk:
                raw_stat = stat_sqlite_pair(db_path)
                with self._lock:
                    cached = self._board_cache.get(cache_key)
                    if (
                        cached is not None
                        and cached.get("readOk")
                        and not cached.get("snapshotUnstable")
                        and cached.get("contentStamp") is not None
                        and cached["stamp"] == raw_stat
                    ):
                        return cached["contentStamp"]
                new_cs = compute_kanban_content_stamp(
                    db_path,
                    include_events=True,
                    relevant_event_kinds_sql=_RELEVANT_KINDS_SQL,
                )
                if new_cs is not None and cached is not None and new_cs == cached.get("contentStamp"):
                    with self._lock:
                        cur = self._board_cache.get(cache_key)
                        if cur is cached:
                            cur["stamp"] = raw_stat
                    return new_cs
                if new_cs is not None:
                    return new_cs
        return ("raw_stat", raw_stat)

    def load_board(self, source: dict[str, Any]) -> dict[str, Any]:
        """Load one Kanban board with heartbeat-immune content caching and bounded retry on mid-read mutation."""
        cache_key = (str(source["sourceKey"]), str(source["realPath"]))
        db_path: Path = source["path"]
        stamp = stat_sqlite_pair(db_path)

        with self._lock:
            cached = self._board_cache.get(cache_key)
            if cached is not None and cached["stamp"] == stamp and cached.get("readOk") and not cached.get("snapshotUnstable"):
                return cached

        blk = self._get_board_lock(cache_key[0])
        with blk:
            stamp = stat_sqlite_pair(db_path)
            with self._lock:
                cached = self._board_cache.get(cache_key)
                if cached is not None and cached["stamp"] == stamp and cached.get("readOk") and not cached.get("snapshotUnstable"):
                    return cached

            if (
                cached is not None
                and cached.get("readOk")
                and not cached.get("snapshotUnstable")
                and cached.get("contentStamp") is not None
            ):
                new_cs = compute_kanban_content_stamp(
                    db_path,
                    include_events=True,
                    relevant_event_kinds_sql=_RELEVANT_KINDS_SQL,
                )
                if new_cs is not None and new_cs == cached.get("contentStamp"):
                    with self._lock:
                        cur = self._board_cache.get(cache_key)
                        if cur is cached:
                            cur["stamp"] = stamp
                    return cached

            result = _read_board_evidence_once(source)
            if result["snapshotUnstable"]:
                # Bounded 1-time retry on concurrent WAL update
                result = _read_board_evidence_once(source)

            if result["readOk"] and not result["snapshotUnstable"]:
                with self._lock:
                    self._board_cache[cache_key] = result
                return result

            # Never cache unstable/failed snapshots; fall back ONLY to same-key cached copy if read failed
            if not result["readOk"]:
                with self._lock:
                    prev = self._board_cache.get(cache_key)
                if prev is not None and prev.get("realPath") == result["realPath"]:
                    return {**prev, "readOk": False}
            return result

    def load_board_for_tasks(
        self,
        source: dict[str, Any],
        task_ids: set[str],
    ) -> dict[str, Any]:
        """Indexed detail read for a subset of tasks (hits ``idx_events_non_heartbeat``)."""
        if not task_ids:
            return self.load_board(source)
        result = _read_board_evidence_once(source, task_ids_filter=task_ids)
        if result["snapshotUnstable"]:
            result = _read_board_evidence_once(source, task_ids_filter=task_ids)
        return result
