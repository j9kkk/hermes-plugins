"""Idempotent Hermes history and Kanban board importers for Agent Monitor.

Reads Hermes's own ``state.db`` (root + all profiles), ``projects.db``, and
``kanban/boards/*/kanban.db`` strictly in SQLite read-only mode.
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
) -> dict[str, Any]:
    root = Path(hermes_home or os.getenv("HERMES_HOME") or (Path.home() / ".hermes")).expanduser()
    boards = _discover_kanban_boards(root)
    if not boards:
        return {
            "ok": False,
            "reason": f"No kanban boards found under {root}/kanban/boards",
            "boards": [],
            "tasks": 0,
            "links": 0,
            "runSessions": 0,
        }

    started_at = _now_ms()
    task_count = 0
    link_count = 0
    run_session_count = 0
    board_names: list[str] = []

    with store._lock:
        store.conn.execute("BEGIN IMMEDIATE")
        try:
            for board, db_path in boards:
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
                    board_names.append(board)
                    ws = normalize_workspace("", board)

                    tasks = src_db.execute(
                        """
                        SELECT id, title, status, assignee, workflow_template_id, session_id,
                               workspace_path, created_at, started_at, completed_at
                        FROM tasks
                        """
                    ).fetchall()

                    for t in tasks:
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

                    if "task_links" in tables:
                        for l in src_db.execute("SELECT parent_id, child_id FROM task_links").fetchall():
                            store.upsert_kanban_link(board, l["parent_id"], l["child_id"])
                            link_count += 1

                    if "task_runs" in tables:
                        for r in src_db.execute(
                            "SELECT id, task_id, profile, step_key, status, started_at, ended_at, metadata FROM task_runs"
                        ).fetchall():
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
                except sqlite3.Error:
                    pass
                finally:
                    src_db.close()

            store.conn.execute("COMMIT")
        except Exception:
            store.conn.execute("ROLLBACK")
            raise

    return {
        "ok": True,
        "durationMs": _now_ms() - started_at,
        "boards": board_names,
        "tasks": task_count,
        "links": link_count,
        "runSessions": run_session_count,
    }


def import_hermes_history(
    store: TelemetryStore,
    *,
    hermes_home: Optional[str | Path] = None,
    db_path: Optional[str | Path] = None,
) -> dict[str, Any]:
    root = Path(hermes_home or os.getenv("HERMES_HOME") or (Path.home() / ".hermes")).expanduser()
    dbs = [("custom", Path(db_path))] if db_path else _discover_hermes_databases(root)

    if not dbs:
        return {
            "ok": False,
            "reason": f"No Hermes state.db found under {root}",
            "profiles": [],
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

    project_registry = load_hermes_project_registry(root)

    single_board_by_sid: dict[str, str] = {}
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
        except sqlite3.Error:
            pass

    profile_payloads: list[tuple[str, Path, list[dict[str, Any]]]] = []
    global_parent_by_sid: dict[str, str] = {}
    direct_project_by_sid: dict[str, str] = {}

    for profile, src_path in dbs:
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
                ORDER BY COALESCE(last_activity_at, started_at) DESC
            """
            sessions = [dict(r) for r in src_db.execute(query_sql).fetchall()]
            for s in sessions:
                sid = str(s["id"] or "")
                if not sid:
                    continue
                if s.get("parent_session_id") and sid not in global_parent_by_sid:
                    global_parent_by_sid[sid] = str(s["parent_session_id"])
                ws_path = str(s.get("git_repo_root") or s.get("cwd") or "")
                resolved = project_registry.resolve_project(
                    project_id=str(s.get("project_id") or ""),
                    workspace_path=ws_path,
                    board=single_board_by_sid.get(sid, ""),
                )
                if resolved and sid not in direct_project_by_sid:
                    direct_project_by_sid[sid] = resolved
            profile_payloads.append((profile, src_path, sessions))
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

    with store._lock:
        store.conn.execute("BEGIN IMMEDIATE")
        try:
            for p in project_registry.list_projects():
                store.upsert_hermes_project(p)

            for profile, src_path, sessions in profile_payloads:
                agent_tag = f"hermes:{profile}"
                src_db = _open_readonly_sqlite(src_path)
                if src_db is None:
                    continue
                try:
                    imported_profiles.append(profile)
                    src_tables = {
                        r["name"]
                        for r in src_db.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
                    }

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

                    usage_rows: list[dict[str, Any]] = []
                    if "session_model_usage" in src_tables:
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

                    store.conn.execute(
                        "DELETE FROM tasks WHERE source = 'hermes-history' AND agent = ?",
                        (agent_tag,),
                    )

                    live_by_sid: dict[str, dict[str, int]] = {}
                    for lr in store.conn.execute(
                        """
                        SELECT session_id,
                               COUNT(*) AS row_cnt,
                               COALESCE(SUM(api_calls), 0) AS live_calls,
                               SUM(CASE WHEN (input_tokens + output_tokens + cache_read_tokens + cache_write_tokens + reasoning_tokens) = 0 AND tokens > 0 THEN 1 ELSE 0 END) AS legacy_zero_bucket_cnt
                        FROM tasks
                        WHERE source = 'hermes' AND id NOT LIKE 'h-%' AND session_id != ''
                        GROUP BY session_id
                        """
                    ).fetchall():
                        live_by_sid[lr["session_id"]] = {
                            "rowCnt": int(lr["row_cnt"] or 0),
                            "liveCalls": int(lr["live_calls"] or 0),
                            "legacyZeroCnt": int(lr["legacy_zero_bucket_cnt"] or 0),
                        }

                    main_calls_by_sid: dict[str, int] = {}
                    for u in usage_rows:
                        if not u.get("task"):
                            sid = str(u["session_id"] or "")
                            main_calls_by_sid[sid] = main_calls_by_sid.get(sid, 0) + max(
                                1, int(u.get("api_call_count") or 1)
                            )

                    keep_live_main_for_sid: set[str] = set()
                    for s in sessions:
                        sid = str(s["id"] or "")
                        live = live_by_sid.get(sid)
                        if not live or live["rowCnt"] == 0:
                            continue
                        expected_main = main_calls_by_sid.get(sid) or max(1, int(s.get("api_call_count") or 0))
                        if live["legacyZeroCnt"] == 0 and live["liveCalls"] >= max(1, int(expected_main * 0.95)):
                            keep_live_main_for_sid.add(sid)
                            live_proj = resolve_session_project(sid)
                            store.conn.execute(
                                """
                                UPDATE tasks SET project = ?, workspace = CASE WHEN ? != '' THEN ? ELSE workspace END
                                WHERE source = 'hermes' AND id NOT LIKE 'h-%' AND session_id = ?
                                """,
                                (live_proj, live_proj, live_proj, sid),
                            )
                        else:
                            store.conn.execute(
                                "DELETE FROM tasks WHERE source = 'hermes' AND id NOT LIKE 'h-%' AND session_id = ?",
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
                        if not is_aux and sid in keep_live_main_for_sid:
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
                        if not sid or sid in sessions_with_usage or sid in keep_live_main_for_sid:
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

                    if "messages" in src_tables:
                        m_cols = {c["name"] for c in src_db.execute("PRAGMA table_info(messages)").fetchall()}
                        eff_expr = "effect_disposition" if "effect_disposition" in m_cols else "''"

                        store.conn.execute(
                            "DELETE FROM connector_calls WHERE source = 'hermes-history' AND agent = ?",
                            (agent_tag,),
                        )
                        tool_rows = src_db.execute(
                            f"""
                            SELECT session_id, tool_name,
                                   CAST(timestamp / 600 AS INTEGER) * 600 AS bucket_sec,
                                   COUNT(*) AS cnt,
                                   SUM(CASE WHEN {eff_expr} IN ('denied', 'error') THEN 1 ELSE 0 END) AS err_cnt
                            FROM messages
                            WHERE tool_name IS NOT NULL AND tool_name != '' AND timestamp IS NOT NULL
                            GROUP BY session_id, tool_name, bucket_sec
                            """
                        ).fetchall()

                        conn_batch: list[tuple[Any, ...]] = []
                        for idx, r in enumerate(tool_rows, start=1):
                            sid = str(r["session_id"] or "")
                            s = session_map.get(sid)
                            ws_path = str((s.get("git_repo_root") or s.get("cwd") or "")) if s else ""
                            ws = resolve_session_project(sid) or normalize_workspace(
                                ws_path,
                                (s.get("source") if s else None) or profile,
                            )
                            cnt = int(r["cnt"] or 1)
                            conn_batch.append(
                                (
                                    f"h-{profile}-t-{idx}",
                                    _to_ms(r["bucket_sec"], fallback_now=True),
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
                                INSERT OR REPLACE INTO connector_calls (
                                  id, ts, agent, workspace, session_id, connector, latency_ms, ok, call_count, action, source
                                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                                """,
                                conn_batch,
                            )

                        sb_rows = src_db.execute(
                            f"""
                            SELECT id, session_id, tool_name, timestamp, {eff_expr} AS effect_disposition
                            FROM messages
                            WHERE tool_name IN ('terminal', 'execute_code', 'process_manage')
                            ORDER BY timestamp DESC LIMIT 400
                            """
                        ).fetchall()
                        sb_batch: list[tuple[Any, ...]] = []
                        for m in sb_rows:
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
                except sqlite3.Error:
                    pass
                finally:
                    src_db.close()

            store.conn.execute("COMMIT")
        except Exception:
            store.conn.execute("ROLLBACK")
            raise

    return {
        "ok": True,
        "durationMs": _now_ms() - started_at,
        "profiles": imported_profiles,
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
) -> dict[str, Any]:
    kanban = import_kanban_boards(store, hermes_home=hermes_home)
    hermes = import_hermes_history(store, hermes_home=hermes_home)
    return {
        "ok": bool(hermes.get("ok") or kanban.get("ok")),
        "importedTasks": int(hermes.get("importedTasks") or 0),
        "importedApiCalls": int(hermes.get("importedApiCalls") or 0),
        "kanbanTasks": int(kanban.get("tasks") or 0),
        "hermes": hermes,
        "kanban": kanban,
    }
