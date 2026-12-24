"""Incremental, idempotent Hermes history and Kanban board importers.

Reads Hermes's own ``state.db`` (root + all profiles), ``projects.db``, and
``kanban/boards/*/kanban.db`` strictly in SQLite read-only mode.

Key guarantees:
  - **Incremental watermark sync**: skips unmodified SQLite sources and fetches
    only changed sessions / newer messages, reading source DBs completely
    outside ``store._lock`` before committing in a short write transaction.
  - **Separate main vs aux reconciliation**: reconciles live hook records and
    historical ``session_model_usage`` separately for ``main`` and ``aux``
    calls so auxiliary calls are never double-counted.
  - **Approval-safe**: never deletes active ``status = 'ASK'`` or
    ``record_kind = 'approval'`` rows during reconciliation.
"""
from __future__ import annotations

import hashlib
import json
import os
import sqlite3
import time
from pathlib import Path
from typing import Any, Optional

from .projects import load_hermes_project_registry
from .store import (
    TelemetryStore,
    normalize_connector,
    normalize_provider,
    normalize_workspace,
)


def _now_ms() -> int:
    return int(time.time() * 1000)


def _stable_hash(text: str) -> str:
    return hashlib.sha1(text.encode("utf-8", errors="replace")).hexdigest()[:12]


def _to_ms(val: Any, fallback_now: bool = False) -> int:
    try:
        n = float(val or 0)
    except (TypeError, ValueError):
        return _now_ms() if fallback_now else 0
    if n <= 0:
        return _now_ms() if fallback_now else 0
    return int(n) if n > 1e12 else int(n * 1000)


def _short_text(val: Any, limit: int = 88) -> str:
    s = " ".join(str(val or "").split())
    return s if len(s) <= limit else s[: limit - 1] + "…"


def _open_readonly_sqlite(db_path: Path) -> Optional[sqlite3.Connection]:
    try:
        uri = f"{db_path.resolve().as_uri()}?mode=ro"
        conn = sqlite3.connect(uri, uri=True, timeout=2.0)
        conn.row_factory = sqlite3.Row
        return conn
    except (OSError, sqlite3.Error):
        return None


def _stat_sqlite_pair(db_path: Path) -> tuple[int, int]:
    """Return combined (max_mtime_ns, sum_size_bytes) across db + -wal."""
    max_mtime = 0
    total_size = 0
    for target in (db_path, Path(f"{db_path}-wal")):
        try:
            st = target.stat()
            if st.st_mtime_ns > max_mtime:
                max_mtime = st.st_mtime_ns
            total_size += st.st_size
        except OSError:
            pass
    return max_mtime, total_size


def _discover_kanban_boards(hermes_home: Path) -> list[tuple[str, Path]]:
    boards: list[tuple[str, Path]] = []
    boards_dir = hermes_home / "kanban" / "boards"
    if boards_dir.is_dir():
        try:
            for ent in sorted(boards_dir.iterdir(), key=lambda p: p.name):
                if not ent.is_dir():
                    continue
                kb_path = ent / "kanban.db"
                if kb_path.is_file():
                    boards.append((ent.name.lower(), kb_path))
        except OSError:
            pass
    return boards


def _discover_hermes_databases(hermes_home: Path) -> list[tuple[str, Path]]:
    dbs: list[tuple[str, Path]] = []
    default_db = hermes_home / "state.db"
    if default_db.is_file():
        dbs.append(("default", default_db))
    profiles_dir = hermes_home / "profiles"
    if profiles_dir.is_dir():
        try:
            for ent in sorted(profiles_dir.iterdir(), key=lambda p: p.name):
                if not ent.is_dir() or ent.name.startswith("."):
                    continue
                p_db = ent / "state.db"
                if p_db.is_file():
                    dbs.append((ent.name, p_db))
        except OSError:
            pass
    return dbs


def _extract_session_ids_from_metadata(meta_raw: Any) -> set[str]:
    sids: set[str] = set()
    if not meta_raw:
        return sids
    try:
        obj = json.loads(meta_raw) if isinstance(meta_raw, str) else meta_raw
        if not isinstance(obj, dict):
            return sids
        for key in ("worker_session_id", "session_id", "origin_session_id", "subagent_session_id"):
            val = obj.get(key)
            if isinstance(val, str) and val.strip():
                sids.add(val.strip())
        arr = obj.get("session_ids")
        if isinstance(arr, list):
            for s in arr:
                if isinstance(s, str) and s.strip():
                    sids.add(s.strip())
    except (ValueError, TypeError):
        pass
    return sids


def compute_source_fingerprint(hermes_home: Path) -> str:
    """Fast stat-only fingerprint across all Hermes state.db / projects.db / kanban.db files."""
    entries: list[str] = []
    candidates: list[Path] = [hermes_home / "state.db", hermes_home / "projects.db"]
    for _, p in _discover_hermes_databases(hermes_home):
        candidates.append(p)
        candidates.append(p.parent / "projects.db")
    for _, p in _discover_kanban_boards(hermes_home):
        candidates.append(p)

    seen: set[Path] = set()
    for path in candidates:
        if path in seen:
            continue
        seen.add(path)
        for target in (path, Path(f"{path}-wal")):
            try:
                st = target.stat()
                entries.append(f"{target}:{st.st_mtime_ns}:{st.st_size}")
            except OSError:
                pass
    entries.sort()
    return hashlib.sha1("\n".join(entries).encode("utf-8")).hexdigest()


def import_kanban_boards(
    store: TelemetryStore,
    *,
    hermes_home: Optional[str | Path] = None,
    force_full: bool = False,
) -> dict[str, Any]:
    root = Path(hermes_home or os.getenv("HERMES_HOME") or (Path.home() / ".hermes")).expanduser()
    boards = _discover_kanban_boards(root)
    if not boards:
        return {
            "ok": False,
            "reason": f"No kanban boards found under {root}/kanban/boards",
            "boards": [],
            "skippedBoards": [],
            "tasks": 0,
            "links": 0,
            "runSessions": 0,
        }

    started_at = _now_ms()
    staged_boards: list[dict[str, Any]] = []
    skipped_boards: list[str] = []

    # Read all changed kanban.db files completely OUTSIDE store._lock
    for board, db_path in boards:
        wm_key = f"kanban:{board}:{db_path}"
        mtime_ns, size_bytes = _stat_sqlite_pair(db_path)
        if not force_full:
            wm = store.get_sync_watermark(wm_key)
            if wm and wm["mtime_ns"] == mtime_ns and wm["size_bytes"] == size_bytes:
                skipped_boards.append(board)
                continue

        src_db = _open_readonly_sqlite(db_path)
        if src_db is None:
            continue
        try:
            tables = {
                r["name"]
                for r in src_db.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
            }
            if "tasks" not in tables:
                continue
            ws = normalize_workspace("", board)
            tasks = [
                dict(t)
                for t in src_db.execute(
                    """
                    SELECT id, title, status, assignee, workflow_template_id, session_id,
                           workspace_path, created_at, started_at, completed_at
                    FROM tasks
                    """
                ).fetchall()
            ]
            links = (
                [dict(l) for l in src_db.execute("SELECT parent_id, child_id FROM task_links").fetchall()]
                if "task_links" in tables
                else []
            )
            runs = (
                [
                    dict(r)
                    for r in src_db.execute(
                        "SELECT id, task_id, profile, step_key, status, started_at, ended_at, metadata FROM task_runs"
                    ).fetchall()
                ]
                if "task_runs" in tables
                else []
            )
            staged_boards.append(
                {
                    "board": board,
                    "ws": ws,
                    "wmKey": wm_key,
                    "mtimeNs": mtime_ns,
                    "sizeBytes": size_bytes,
                    "tasks": tasks,
                    "links": links,
                    "runs": runs,
                }
            )
        except sqlite3.Error:
            pass
        finally:
            src_db.close()

    task_count = 0
    link_count = 0
    run_session_count = 0
    board_names = [b["board"] for b in staged_boards]

    if staged_boards:
        with store._lock:
            store.conn.execute("BEGIN IMMEDIATE")
            try:
                for b in staged_boards:
                    board = b["board"]
                    ws = b["ws"]
                    for t in b["tasks"]:
                        store.upsert_kanban_task(
                            {
                                "board": board,
                                "taskId": t["id"],
                                "workspace": ws,
                                "title": str(t["title"] or t["id"])[:140],
                                "status": str(t["status"] or "todo"),
                                "assignee": str(t["assignee"] or ""),
                                "workflowTemplateId": str(t["workflow_template_id"] or ""),
                                "sessionId": str(t["session_id"] or ""),
                                "workspacePath": str(t["workspace_path"] or ""),
                                "createdAt": _to_ms(t["created_at"]),
                                "startedAt": _to_ms(t["started_at"]),
                                "completedAt": _to_ms(t["completed_at"]),
                            }
                        )
                        task_count += 1
                        if t["session_id"]:
                            store.upsert_kanban_task_session(
                                {
                                    "board": board,
                                    "taskId": t["id"],
                                    "runId": 0,
                                    "profile": str(t["assignee"] or "default"),
                                    "stepKey": "main",
                                    "sessionId": t["session_id"],
                                    "status": str(t["status"] or ""),
                                    "startedAt": _to_ms(t["started_at"]),
                                    "endedAt": _to_ms(t["completed_at"]),
                                }
                            )
                            run_session_count += 1

                    for l in b["links"]:
                        store.upsert_kanban_link(board, l["parent_id"], l["child_id"])
                        link_count += 1

                    for r in b["runs"]:
                        for sid in _extract_session_ids_from_metadata(r["metadata"]):
                            store.upsert_kanban_task_session(
                                {
                                    "board": board,
                                    "taskId": r["task_id"],
                                    "runId": r["id"],
                                    "profile": str(r["profile"] or "default"),
                                    "stepKey": str(r["step_key"] or ""),
                                    "sessionId": sid,
                                    "status": str(r["status"] or ""),
                                    "startedAt": _to_ms(r["started_at"]),
                                    "endedAt": _to_ms(r["ended_at"]),
                                }
                            )
                            run_session_count += 1

                    store.set_sync_watermark(
                        b["wmKey"],
                        mtime_ns=b["mtimeNs"],
                        size_bytes=b["sizeBytes"],
                    )

                store.conn.execute("COMMIT")
            except Exception:
                store.conn.execute("ROLLBACK")
                raise
            store.mark_written()

    return {
        "ok": True,
        "durationMs": _now_ms() - started_at,
        "boards": board_names,
        "skippedBoards": skipped_boards,
        "tasks": task_count,
        "links": link_count,
        "runSessions": run_session_count,
    }


def import_hermes_history(
    store: TelemetryStore,
    *,
    hermes_home: Optional[str | Path] = None,
    db_path: Optional[str | Path] = None,
    project_aliases: Optional[dict[str, str]] = None,
    ignored_workspaces: Optional[list[str] | set[str]] = None,
    force_full: bool = False,
) -> dict[str, Any]:
    root = Path(hermes_home or os.getenv("HERMES_HOME") or (Path.home() / ".hermes")).expanduser()
    dbs = [("custom", Path(db_path))] if db_path else _discover_hermes_databases(root)

    if not dbs:
        return {
            "ok": False,
            "reason": f"No Hermes state.db found under {root}",
            "profiles": [],
            "skippedProfiles": [],
            "importedTasks": 0,
            "importedApiCalls": 0,
            "importedConnectors": 0,
            "importedSandbox": 0,
            "importedTraces": 0,
        }

    started_at = _now_ms()
    imported_tasks = 0
    imported_api_calls = 0
    imported_connectors = 0
    imported_sandbox = 0
    imported_traces = 0
    imported_profiles: list[str] = []
    skipped_profiles: list[str] = []

    project_registry = load_hermes_project_registry(
        root,
        aliases=project_aliases,
        ignored_names=ignored_workspaces,
    )

    # Read board->session mapping and existing session hierarchy once (light read)
    single_board_by_sid: dict[str, str] = {}
    global_parent_by_sid: dict[str, str] = {}
    direct_project_by_sid: dict[str, str] = {}
    with store._lock:
        try:
            for r in store.conn.execute(
                """
                SELECT session_id, COUNT(DISTINCT board) AS bcnt, MIN(board) AS board
                FROM (
                  SELECT session_id, board FROM kanban_task_sessions WHERE session_id != ''
                  UNION
                  SELECT session_id, board FROM kanban_tasks WHERE session_id != ''
                )
                GROUP BY session_id
                """
            ).fetchall():
                if int(r["bcnt"] or 0) == 1 and r["board"]:
                    single_board_by_sid[r["session_id"]] = str(r["board"]).lower()
            for m in store.conn.execute(
                "SELECT session_id, parent_session_id, project FROM sessions_meta"
            ).fetchall():
                sid = str(m["session_id"] or "")
                if m["parent_session_id"]:
                    global_parent_by_sid[sid] = str(m["parent_session_id"])
                if m["project"]:
                    direct_project_by_sid[sid] = str(m["project"])
        except sqlite3.Error:
            pass

    # Phase 1: Read ONLY changed Hermes state.db files completely OUTSIDE store._lock
    staged_profiles: list[dict[str, Any]] = []
    for profile, src_path in dbs:
        wm_key = f"state:{profile}:{src_path}"
        mtime_ns, size_bytes = _stat_sqlite_pair(src_path)
        wm = None if force_full else store.get_sync_watermark(wm_key)
        if wm and wm["mtime_ns"] == mtime_ns and wm["size_bytes"] == size_bytes:
            skipped_profiles.append(profile)
            continue

        last_max_ts = float(wm["max_ts"]) if wm else 0.0
        last_max_msg_id = int(wm["max_msg_id"]) if wm else 0
        incremental_sessions = (not force_full) and last_max_ts > 0.0

        src_db = _open_readonly_sqlite(src_path)
        if src_db is None:
            continue
        try:
            tables = {
                r["name"]
                for r in src_db.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
            }
            if "sessions" not in tables:
                continue
            s_cols = {c["name"] for c in src_db.execute("PRAGMA table_info(sessions)").fetchall()}

            def _col(name: str, default_expr: str) -> str:
                return name if name in s_cols else f"{default_expr} AS {name}"

            where_sess = ""
            sess_params: tuple[Any, ...] = ()
            if incremental_sessions:
                # 60s safety overlap catches in-flight updates without full-table reload
                where_sess = "WHERE COALESCE(last_activity_at, ended_at, started_at, 0) >= ?"
                sess_params = (max(0.0, last_max_ts - 60.0),)

            query_sql = f"""
                SELECT id,
                       {_col('parent_session_id', "''")},
                       {_col('source', "'cli'")},
                       {_col('display_name', "''")},
                       {_col('title', "''")},
                       {_col('model', "'hermes'")},
                       {_col('billing_provider', "''")},
                       {_col('started_at', '0')},
                       {_col('ended_at', '0')},
                       {_col('last_activity_at', '0')},
                       {_col('end_reason', "''")},
                       {_col('message_count', '0')},
                       {_col('tool_call_count', '0')},
                       {_col('api_call_count', '0')},
                       {_col('input_tokens', '0')},
                       {_col('output_tokens', '0')},
                       {_col('cache_read_tokens', '0')},
                       {_col('cache_write_tokens', '0')},
                       {_col('reasoning_tokens', '0')},
                       {_col('cwd', "''")},
                       {_col('git_repo_root', "''")},
                       {_col('git_branch', "''")},
                       {_col('estimated_cost_usd', '0')},
                       {_col('actual_cost_usd', '0')},
                       {_col('project_id', "''")}
                FROM sessions
                {where_sess}
                ORDER BY COALESCE(last_activity_at, started_at) DESC
            """
            sessions = [dict(r) for r in src_db.execute(query_sql, sess_params).fetchall()]
            changed_sids: list[str] = []
            new_max_ts = last_max_ts
            for s in sessions:
                sid = str(s["id"] or "")
                if not sid:
                    continue
                changed_sids.append(sid)
                act_ts = float(s.get("last_activity_at") or s.get("ended_at") or s.get("started_at") or 0.0)
                if act_ts > new_max_ts:
                    new_max_ts = act_ts
                if s.get("parent_session_id"):
                    global_parent_by_sid[sid] = str(s["parent_session_id"])
                git_root = str(s.get("git_repo_root") or "")
                ws_path = git_root or str(s.get("cwd") or "")
                resolved = project_registry.resolve_project(
                    project_id=str(s.get("project_id") or ""),
                    workspace_path=ws_path,
                    git_repo_root=git_root,
                    board=single_board_by_sid.get(sid, ""),
                )
                if resolved:
                    direct_project_by_sid[sid] = resolved

            usage_rows: list[dict[str, Any]] = []
            if "session_model_usage" in tables and changed_sids:
                if incremental_sessions and len(changed_sids) <= 400:
                    placeholders = ",".join("?" for _ in changed_sids)
                    usage_rows = [
                        dict(r)
                        for r in src_db.execute(
                            f"""
                            SELECT session_id, model, billing_provider, task, api_call_count,
                                   input_tokens, output_tokens, cache_read_tokens, cache_write_tokens,
                                   reasoning_tokens, estimated_cost_usd, actual_cost_usd, first_seen, last_seen
                            FROM session_model_usage
                            WHERE session_id IN ({placeholders})
                            ORDER BY COALESCE(last_seen, first_seen) DESC
                            """,
                            changed_sids,
                        ).fetchall()
                    ]
                else:
                    usage_rows = [
                        dict(r)
                        for r in src_db.execute(
                            """
                            SELECT session_id, model, billing_provider, task, api_call_count,
                                   input_tokens, output_tokens, cache_read_tokens, cache_write_tokens,
                                   reasoning_tokens, estimated_cost_usd, actual_cost_usd, first_seen, last_seen
                            FROM session_model_usage
                            ORDER BY COALESCE(last_seen, first_seen) DESC
                            """
                        ).fetchall()
                    ]

            tool_rows: list[dict[str, Any]] = []
            sb_rows: list[dict[str, Any]] = []
            new_max_msg_id = last_max_msg_id
            if "messages" in tables:
                m_cols = {c["name"] for c in src_db.execute("PRAGMA table_info(messages)").fetchall()}
                eff_expr = "effect_disposition" if "effect_disposition" in m_cols else "''"
                has_id = "id" in m_cols

                if has_id:
                    max_id_row = src_db.execute("SELECT COALESCE(MAX(id), 0) AS mid FROM messages").fetchone()
                    new_max_msg_id = max(last_max_msg_id, int((max_id_row["mid"] if max_id_row else 0) or 0))

                msg_where = "AND id > ?" if (has_id and not force_full and last_max_msg_id > 0) else ""
                msg_params: tuple[Any, ...] = (last_max_msg_id,) if msg_where else ()

                tool_rows = [
                    dict(r)
                    for r in src_db.execute(
                        f"""
                        SELECT session_id, tool_name,
                               CAST(timestamp / 600 AS INTEGER) * 600 AS bucket_sec,
                               COUNT(*) AS cnt,
                               SUM(CASE WHEN {eff_expr} IN ('denied', 'error') THEN 1 ELSE 0 END) AS err_cnt
                        FROM messages
                        WHERE tool_name IS NOT NULL AND tool_name != '' AND timestamp IS NOT NULL {msg_where}
                        GROUP BY session_id, tool_name, bucket_sec
                        """,
                        msg_params,
                    ).fetchall()
                ]
                sb_rows = [
                    dict(r)
                    for r in src_db.execute(
                        f"""
                        SELECT id, session_id, tool_name, timestamp, {eff_expr} AS effect_disposition
                        FROM messages
                        WHERE tool_name IN ('terminal', 'execute_code', 'process_manage') {msg_where}
                        ORDER BY timestamp DESC LIMIT 400
                        """,
                        msg_params,
                    ).fetchall()
                ]

            staged_profiles.append(
                {
                    "profile": profile,
                    "wmKey": wm_key,
                    "mtimeNs": mtime_ns,
                    "sizeBytes": size_bytes,
                    "newMaxTs": new_max_ts,
                    "newMaxMsgId": new_max_msg_id,
                    "incremental": incremental_sessions,
                    "sessions": sessions,
                    "changedSids": changed_sids,
                    "usageRows": usage_rows,
                    "toolRows": tool_rows,
                    "sbRows": sb_rows,
                }
            )
        except sqlite3.Error:
            pass
        finally:
            src_db.close()

    def resolve_session_project(sid: str) -> str:
        cur = sid
        seen: set[str] = set()
        while cur and cur not in seen:
            seen.add(cur)
            hit = direct_project_by_sid.get(cur)
            if hit:
                return hit
            cur = global_parent_by_sid.get(cur, "")
        return ""

    # Phase 2: Short, atomic write transaction into telemetry.db
    if staged_profiles or project_registry.projects_by_key:
        with store._lock:
            store.conn.execute("BEGIN IMMEDIATE")
            try:
                for p in project_registry.list_projects():
                    store.upsert_hermes_project(p)

                for st in staged_profiles:
                    profile = st["profile"]
                    agent_tag = f"hermes:{profile}"
                    sessions = st["sessions"]
                    changed_sids = st["changedSids"]
                    usage_rows = st["usageRows"]
                    imported_profiles.append(profile)

                    session_map: dict[str, dict[str, Any]] = {}
                    for s in sessions:
                        sid = str(s["id"] or "")
                        if not sid:
                            continue
                        session_map[sid] = s
                        ws_path = str(s.get("git_repo_root") or s.get("cwd") or "")
                        proj = resolve_session_project(sid)
                        ws = proj or normalize_workspace(ws_path, s.get("source") or profile)
                        store.upsert_session_meta(
                            {
                                "agent": agent_tag,
                                "sessionId": sid,
                                "parentSessionId": str(s.get("parent_session_id") or ""),
                                "workspace": ws,
                                "workspacePath": ws_path,
                                "projectId": str(s.get("project_id") or ""),
                                "project": proj,
                                "title": _short_text(s.get("title") or s.get("display_name") or "", 100),
                                "source": str(s.get("source") or ""),
                                "startedAt": _to_ms(s.get("started_at"), fallback_now=True),
                                "lastActivityAt": _to_ms(
                                    s.get("last_activity_at") or s.get("ended_at") or s.get("started_at"),
                                    fallback_now=True,
                                ),
                            }
                        )

                    # Delete only stale hermes-history rows for affected sessions (or full profile on force_full)
                    if not st["incremental"]:
                        store.conn.execute(
                            "DELETE FROM tasks WHERE source = 'hermes-history' AND agent = ?",
                            (agent_tag,),
                        )
                    elif changed_sids:
                        for i in range(0, len(changed_sids), 200):
                            chunk = changed_sids[i : i + 200]
                            ph = ",".join("?" for _ in chunk)
                            store.conn.execute(
                                f"DELETE FROM tasks WHERE source = 'hermes-history' AND agent = ? AND session_id IN ({ph})",
                                [agent_tag, *chunk],
                            )

                    # Reconcile live 'main' and 'aux' rows SEPARATELY, and NEVER touch approval/ASK rows!
                    live_by_sid_kind: dict[tuple[str, str], dict[str, int]] = {}
                    for lr in store.conn.execute(
                        """
                        SELECT session_id,
                               COALESCE(NULLIF(record_kind, ''), 'main') AS rkind,
                               COUNT(*) AS row_cnt,
                               COALESCE(SUM(api_calls), 0) AS live_calls,
                               SUM(CASE WHEN (input_tokens + output_tokens + cache_read_tokens + cache_write_tokens + reasoning_tokens) = 0 AND tokens > 0 THEN 1 ELSE 0 END) AS legacy_zero_bucket_cnt
                        FROM tasks
                        WHERE source = 'hermes'
                          AND id NOT LIKE 'h-%'
                          AND session_id != ''
                          AND status != 'ASK'
                          AND COALESCE(record_kind, 'main') != 'approval'
                        GROUP BY session_id, COALESCE(NULLIF(record_kind, ''), 'main')
                        """
                    ).fetchall():
                        live_by_sid_kind[(lr["session_id"], lr["rkind"])] = {
                            "rowCnt": int(lr["row_cnt"] or 0),
                            "liveCalls": int(lr["live_calls"] or 0),
                            "legacyZeroCnt": int(lr["legacy_zero_bucket_cnt"] or 0),
                        }

                    expected_calls_by_sid_kind: dict[tuple[str, str], int] = {}
                    for u in usage_rows:
                        sid = str(u.get("session_id") or "")
                        rkind = "aux" if (u.get("task") and str(u.get("task")).strip() != "") else "main"
                        expected_calls_by_sid_kind[(sid, rkind)] = expected_calls_by_sid_kind.get((sid, rkind), 0) + max(
                            1, int(u.get("api_call_count") or 1)
                        )

                    keep_live_main: set[str] = set()
                    keep_live_aux: set[str] = set()
                    for s in sessions:
                        sid = str(s["id"] or "")
                        live_proj = resolve_session_project(sid)

                        # Main calls reconciliation
                        live_main = live_by_sid_kind.get((sid, "main"))
                        if live_main and live_main["rowCnt"] > 0:
                            exp_main = expected_calls_by_sid_kind.get((sid, "main")) or max(1, int(s.get("api_call_count") or 0))
                            if live_main["legacyZeroCnt"] == 0 and live_main["liveCalls"] >= max(1, int(exp_main * 0.95)):
                                keep_live_main.add(sid)
                                store.conn.execute(
                                    """
                                    UPDATE tasks SET project = ?, workspace = CASE WHEN ? != '' THEN ? ELSE workspace END
                                    WHERE source = 'hermes' AND id NOT LIKE 'h-%' AND session_id = ?
                                      AND COALESCE(record_kind, 'main') = 'main' AND status != 'ASK'
                                    """,
                                    (live_proj, live_proj, live_proj, sid),
                                )
                            else:
                                store.conn.execute(
                                    """
                                    DELETE FROM tasks
                                    WHERE source = 'hermes' AND id NOT LIKE 'h-%' AND session_id = ?
                                      AND COALESCE(record_kind, 'main') = 'main' AND status != 'ASK'
                                    """,
                                    (sid,),
                                )

                        # Aux calls reconciliation (prevents double-counting!)
                        live_aux = live_by_sid_kind.get((sid, "aux"))
                        if live_aux and live_aux["rowCnt"] > 0:
                            exp_aux = expected_calls_by_sid_kind.get((sid, "aux"), 0)
                            if exp_aux == 0 or (live_aux["legacyZeroCnt"] == 0 and live_aux["liveCalls"] >= max(1, int(exp_aux * 0.95))):
                                keep_live_aux.add(sid)
                                store.conn.execute(
                                    """
                                    UPDATE tasks SET project = ?, workspace = CASE WHEN ? != '' THEN ? ELSE workspace END
                                    WHERE source = 'hermes' AND id NOT LIKE 'h-%' AND session_id = ?
                                      AND record_kind = 'aux' AND status != 'ASK'
                                    """,
                                    (live_proj, live_proj, live_proj, sid),
                                )
                            else:
                                store.conn.execute(
                                    """
                                    DELETE FROM tasks
                                    WHERE source = 'hermes' AND id NOT LIKE 'h-%' AND session_id = ?
                                      AND record_kind = 'aux' AND status != 'ASK'
                                    """,
                                    (sid,),
                                )

                    sessions_with_usage: set[str] = set()
                    for u in usage_rows:
                        sid = str(u.get("session_id") or "")
                        s = session_map.get(sid)
                        if s is None:
                            continue
                        sessions_with_usage.add(sid)

                        is_aux = bool(u.get("task") and str(u.get("task")).strip() != "")
                        if not is_aux and sid in keep_live_main:
                            continue
                        if is_aux and sid in keep_live_aux:
                            continue

                        ws_path = str(s.get("git_repo_root") or s.get("cwd") or "")
                        proj = resolve_session_project(sid)
                        ws = proj or normalize_workspace(ws_path, s.get("source") or profile)
                        ts = _to_ms(
                            u.get("last_seen") or u.get("first_seen") or s.get("last_activity_at") or s.get("started_at"),
                            fallback_now=True,
                        )
                        start_ms = _to_ms(u.get("first_seen") or s.get("started_at"), fallback_now=True)
                        api_calls = max(1, int(u.get("api_call_count") or 1))
                        raw_lat = round((ts - start_ms) / api_calls) if ts > start_ms else 1500
                        latency_ms = max(400, min(3_600_000, raw_lat or 1500))

                        inp = max(0, int(u.get("input_tokens") or 0))
                        outp = max(0, int(u.get("output_tokens") or 0))
                        cache_r = max(0, int(u.get("cache_read_tokens") or 0))
                        cache_w = max(0, int(u.get("cache_write_tokens") or 0))
                        reas = max(0, int(u.get("reasoning_tokens") or 0))
                        total_tokens = inp + outp + cache_r + cache_w + reas
                        cache_tokens = cache_r + cache_w

                        cost_usd = float(u.get("actual_cost_usd") or u.get("estimated_cost_usd") or 0.0)
                        model = str(u.get("model") or s.get("model") or "hermes")
                        bp = str(u.get("billing_provider") or s.get("billing_provider") or "")
                        provider = normalize_provider(model, bp)
                        base_title = _short_text(s.get("title") or s.get("display_name") or f"Hermes {profile} ({ws})", 84)
                        title = f"[aux:{u['task']}] {base_title}" if is_aux else base_title
                        channel = str(s.get("source") or "cli").lower()
                        detail_parts = [model, f"{api_calls} calls"]
                        if is_aux:
                            detail_parts.append(f"aux:{u['task']}")
                        if s.get("git_branch"):
                            detail_parts.append(f"@{s['git_branch']}")
                        if cache_tokens > 0:
                            detail_parts.append(f"cache {round((cache_tokens / max(1, total_tokens)) * 100)}%")
                        if cost_usd > 0:
                            detail_parts.append(f"${cost_usd:.3f}")

                        row_key = _stable_hash(f"{profile}|{sid}|{model}|{u.get('billing_provider') or ''}|{u.get('task') or ''}")
                        store.ingest_task(
                            {
                                "id": f"h-{profile}-u-{sid[:14]}-{row_key}",
                                "ts": ts,
                                "status": "DONE",
                                "recordKind": "aux" if is_aux else "main",
                                "agent": agent_tag,
                                "workspace": ws,
                                "workspacePath": ws_path,
                                "project": proj,
                                "sessionId": sid,
                                "parentSessionId": str(s.get("parent_session_id") or ""),
                                "provider": provider,
                                "billingProvider": bp,
                                "model": model,
                                "channel": channel,
                                "connector": normalize_connector(channel),
                                "title": title,
                                "detail": " · ".join(detail_parts),
                                "latencyMs": latency_ms,
                                "toolsCount": max(1, int(s.get("tool_call_count") or 1)),
                                "apiCalls": api_calls,
                                "tokens": total_tokens,
                                "inputTokens": inp,
                                "outputTokens": outp,
                                "cacheReadTokens": cache_r,
                                "cacheWriteTokens": cache_w,
                                "reasoningTokens": reas,
                                "cacheTokens": cache_tokens,
                                "costUsd": cost_usd,
                                "mode": "AUTO",
                                "source": "hermes-history",
                            }
                        )
                        imported_tasks += 1
                        imported_api_calls += api_calls

                    for s in sessions:
                        sid = str(s["id"] or "")
                        if not sid or sid in sessions_with_usage or sid in keep_live_main:
                            continue
                        ws_path = str(s.get("git_repo_root") or s.get("cwd") or "")
                        proj = resolve_session_project(sid)
                        ws = proj or normalize_workspace(ws_path, s.get("source") or profile)
                        ts = _to_ms(s.get("last_activity_at") or s.get("ended_at") or s.get("started_at"), fallback_now=True)
                        start_ms = _to_ms(s.get("started_at"), fallback_now=True)
                        api_calls = max(1, int(s.get("api_call_count") or 1))
                        raw_lat = round((ts - start_ms) / api_calls) if ts > start_ms else 1500
                        latency_ms = max(400, min(3_600_000, raw_lat or 1500))

                        inp = max(0, int(s.get("input_tokens") or 0))
                        outp = max(0, int(s.get("output_tokens") or 0))
                        cache_r = max(0, int(s.get("cache_read_tokens") or 0))
                        cache_w = max(0, int(s.get("cache_write_tokens") or 0))
                        reas = max(0, int(s.get("reasoning_tokens") or 0))
                        total_tokens = inp + outp + cache_r + cache_w + reas
                        cache_tokens = cache_r + cache_w

                        cost_usd = float(s.get("actual_cost_usd") or s.get("estimated_cost_usd") or 0.0)
                        model = str(s.get("model") or "hermes")
                        bp = str(s.get("billing_provider") or "")
                        provider = normalize_provider(model, bp)
                        title = _short_text(s.get("title") or s.get("display_name") or f"Hermes {profile} ({ws})", 84)
                        channel = str(s.get("source") or "cli").lower()

                        store.ingest_task(
                            {
                                "id": f"h-{profile}-s-{sid[:20]}",
                                "ts": ts,
                                "status": "DONE",
                                "recordKind": "main",
                                "agent": agent_tag,
                                "workspace": ws,
                                "workspacePath": ws_path,
                                "project": proj,
                                "sessionId": sid,
                                "parentSessionId": str(s.get("parent_session_id") or ""),
                                "provider": provider,
                                "billingProvider": bp,
                                "model": model,
                                "channel": channel,
                                "connector": normalize_connector(channel),
                                "title": title,
                                "detail": f"{model} · {api_calls} calls · {s.get('message_count') or 0} msgs",
                                "latencyMs": latency_ms,
                                "toolsCount": max(1, int(s.get("tool_call_count") or 1)),
                                "apiCalls": api_calls,
                                "tokens": total_tokens,
                                "inputTokens": inp,
                                "outputTokens": outp,
                                "cacheReadTokens": cache_r,
                                "cacheWriteTokens": cache_w,
                                "reasoningTokens": reas,
                                "cacheTokens": cache_tokens,
                                "costUsd": cost_usd,
                                "mode": "AUTO",
                                "source": "hermes-history",
                            }
                        )
                        imported_tasks += 1
                        imported_api_calls += api_calls

                    # Connector calls (incremental deterministic key per session+tool+10m bucket)
                    if not st["incremental"]:
                        store.conn.execute(
                            "DELETE FROM connector_calls WHERE source = 'hermes-history' AND agent = ?",
                            (agent_tag,),
                        )
                    conn_batch: list[tuple[Any, ...]] = []
                    for r in st["toolRows"]:
                        sid = str(r["session_id"] or "")
                        s = session_map.get(sid)
                        ws_path = str((s.get("git_repo_root") or s.get("cwd") or "")) if s else ""
                        ws = resolve_session_project(sid) or normalize_workspace(
                            ws_path,
                            (s.get("source") if s else None) or profile,
                        )
                        cnt = int(r["cnt"] or 1)
                        b_sec = int(r["bucket_sec"] or 0)
                        ckey = _stable_hash(f"{profile}|{sid}|{r['tool_name']}|{b_sec}")
                        conn_batch.append(
                            (
                                f"h-{profile}-t-{ckey}",
                                _to_ms(b_sec, fallback_now=True),
                                agent_tag,
                                ws,
                                sid,
                                normalize_connector(r["tool_name"]),
                                140,
                                1 if int(r["err_cnt"] or 0) == 0 else 0,
                                cnt,
                                str(r["tool_name"]),
                                "hermes-history",
                            )
                        )
                        imported_connectors += cnt
                    if conn_batch:
                        store.conn.executemany(
                            """
                            INSERT INTO connector_calls (
                              id, ts, agent, workspace, session_id, connector, latency_ms, ok, call_count, action, source
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            ON CONFLICT(id) DO UPDATE SET
                              call_count = CASE WHEN ? = 1 THEN connector_calls.call_count + excluded.call_count ELSE excluded.call_count END,
                              ok = MIN(connector_calls.ok, excluded.ok)
                            """,
                            [(*row, 1 if st["incremental"] else 0) for row in conn_batch],
                        )

                    sb_batch: list[tuple[Any, ...]] = []
                    for m in st["sbRows"]:
                        sid = str(m["session_id"] or "")
                        s = session_map.get(sid)
                        ws_path = str((s.get("git_repo_root") or s.get("cwd") or "")) if s else ""
                        ws = resolve_session_project(sid) or normalize_workspace(
                            ws_path,
                            (s.get("source") if s else None) or profile,
                        )
                        verdict = "BLOCKED" if m["effect_disposition"] == "denied" else "OK"
                        sb_batch.append(
                            (
                                f"h-{profile}-sb-{m['id']}",
                                _to_ms(m["timestamp"], fallback_now=True),
                                agent_tag,
                                ws,
                                sid,
                                f"[{profile}] {m['tool_name']} ({ws})",
                                verdict,
                                str(m["effect_disposition"] or ""),
                                "hermes-history",
                            )
                        )
                        imported_sandbox += 1
                    if sb_batch:
                        store.conn.executemany(
                            """
                            INSERT OR REPLACE INTO sandbox_logs (
                              id, ts, agent, workspace, session_id, command, verdict, reason, source
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            sb_batch,
                        )

                    trace_batch: list[tuple[Any, ...]] = []
                    for s in sessions[:60]:
                        sid = str(s["id"] or "")
                        if not sid:
                            continue
                        ws_path = str(s.get("git_repo_root") or s.get("cwd") or "")
                        ws = resolve_session_project(sid) or normalize_workspace(ws_path, s.get("source") or profile)
                        ts = _to_ms(s.get("last_activity_at") or s.get("started_at"), fallback_now=True)
                        title = _short_text(s.get("title") or s.get("display_name") or sid[:12], 52)
                        trace_batch.append(
                            (
                                f"h-{profile}-tr-{sid[:18]}",
                                ts,
                                agent_tag,
                                ws,
                                sid,
                                "done",
                                f"[{profile}/{ws}] {title} · {s.get('api_call_count') or 1} calls",
                                "info",
                                "hermes-history",
                            )
                        )
                        imported_traces += 1
                    if trace_batch:
                        store.conn.executemany(
                            """
                            INSERT OR REPLACE INTO traces (
                              id, ts, agent, workspace, session_id, action, message, level, source
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            trace_batch,
                        )

                    store.set_sync_watermark(
                        st["wmKey"],
                        mtime_ns=st["mtimeNs"],
                        size_bytes=st["sizeBytes"],
                        max_ts=st["newMaxTs"],
                        max_msg_id=st["newMaxMsgId"],
                    )

                store.conn.execute("COMMIT")
            except Exception:
                store.conn.execute("ROLLBACK")
                raise
            store.mark_written()

    return {
        "ok": True,
        "durationMs": _now_ms() - started_at,
        "profiles": imported_profiles,
        "skippedProfiles": skipped_profiles,
        "importedTasks": imported_tasks,
        "importedApiCalls": imported_api_calls,
        "importedConnectors": imported_connectors,
        "importedSandbox": imported_sandbox,
        "importedTraces": imported_traces,
    }


def sync_all_hermes_data(
    store: TelemetryStore,
    *,
    hermes_home: Optional[str | Path] = None,
    project_aliases: Optional[dict[str, str]] = None,
    ignored_workspaces: Optional[list[str] | set[str]] = None,
    force_full: bool = False,
) -> dict[str, Any]:
    kanban = import_kanban_boards(store, hermes_home=hermes_home, force_full=force_full)
    hermes = import_hermes_history(
        store,
        hermes_home=hermes_home,
        project_aliases=project_aliases,
        ignored_workspaces=ignored_workspaces,
        force_full=force_full,
    )
    return {
        "ok": bool(hermes.get("ok") or kanban.get("ok")),
        "importedTasks": int(hermes.get("importedTasks") or 0),
        "importedApiCalls": int(hermes.get("importedApiCalls") or 0),
        "kanbanTasks": int(kanban.get("tasks") or 0),
        "hermes": hermes,
        "kanban": kanban,
    }
