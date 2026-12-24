"""Direct read-only Hermes Source-of-Truth reader with per-file stat caching.

Reads Hermes's own SQLite databases strictly in read-only mode (``?mode=ro``):
  - ``~/.hermes/state.db`` and ``~/.hermes/profiles/*/state.db``
  - ``~/.hermes/projects.db`` and ``~/.hermes/profiles/*/projects.db``
  - ``~/.hermes/kanban/boards/*/kanban.db``

Design guarantees:
  1. **Zero data duplication**: never copies historical telemetry into a second
     SQLite database. Raw Hermes DBs are the single source of truth.
  2. **Strict raw-semantic fidelity**:
     - Preserves the full 6-column primary key of ``session_model_usage``
       (including ``billing_base_url`` and ``billing_mode``) so no rows are
       ever silently overwritten.
     - Resolves original model vendors dynamically via ``resolve_vendor`` using
       ``model``, ``billing_base_url``, and ``pricing.json``.
     - Evaluates costs live against ``PricingEngine`` (zero DB rewrites on
       pricing edits).
     - Preserves raw ``api_call_count = 0`` and session-level ``tool_call_count``
       without artificial inflation or cross-row duplication.
  3. **Fast per-file stat caching & indexed ``messages`` scans**:
     - Reloads an individual ``state.db`` / ``kanban.db`` only when its
       ``(mtime_ns, size_bytes)`` across ``db`` + ``-wal`` changes.
     - Queries short-window tool calls via ``idx_messages_session`` and
       maintains an in-memory ``last_msg_id`` incremental watermark for
       all-time tool aggregation so 4GB+ ``messages`` tables are never
       repeatedly full-scanned.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import sqlite3
import threading
import time
from pathlib import Path
from typing import Any, Optional

from .pricing import PricingEngine, resolve_vendor
from .projects import (
    ProjectRegistry,
    canonicalize_project_key,
    load_hermes_project_registry,
)
from .runtime_state import classify_connector

_CAMEL_1 = re.compile(r"([a-z0-9])([A-Z])")
_CAMEL_2 = re.compile(r"([A-Z]+)([A-Z][a-z])")
_SEP_RE = re.compile(r"[\s_]+")
_DASH_RE = re.compile(r"-+")
_TMP_RE = re.compile(
    r"^(?:(?:[a-zA-Z]:)?/(?:private/)?tmp(?:/|$)|/var/folders(?:/|$)|[a-zA-Z]:/(?:Windows/)?Temp(?:/|$)|.*/AppData/Local/Temp(?:/|$))",
    re.IGNORECASE,
)
_HOME_RE = re.compile(r"^(?:[a-zA-Z]:)?/(?:home|Users)/[^/]+$", re.IGNORECASE)
_KANBAN_WS_RE = re.compile(r"/kanban/boards/([^/]+)/workspaces(?:/|$)", re.IGNORECASE)
_PROFILE_PATH_RE = re.compile(r"/\.hermes/profiles/([^/]+)(?:/.*)?$", re.IGNORECASE)
_HERMES_ROOT_RE = re.compile(r"/\.hermes$", re.IGNORECASE)
_PROJ_PATH_RE = re.compile(
    r"/(?:project|projects|work|workspace|workspaces|repo|repos|code|dev|src|git|github|gitlab)/([^/]+)(?:/.*)?$",
    re.IGNORECASE,
)
_WT_PATH_RE = re.compile(r"/([^/]+)/\.?worktrees/[^/]+(?:/.*)?$", re.IGNORECASE)
_TASK_DIR_RE = re.compile(r"^t_[0-9a-f]{6,}$", re.IGNORECASE)
_WS_WRAPPER_RE = re.compile(r"^(workspaces|worktrees|\.worktrees)$", re.IGNORECASE)


def _now_ms() -> int:
    return int(time.time() * 1000)


def _stable_hash(text: str) -> str:
    return hashlib.sha1(text.encode("utf-8", errors="replace")).hexdigest()[:12]


def _to_ms(val: Any, fallback: int = 0) -> int:
    try:
        n = float(val or 0)
    except (TypeError, ValueError):
        return fallback
    if n <= 0:
        return fallback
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


def _canonicalize_workspace_name(name: Any) -> str:
    s = str(name or "").strip()
    if not s:
        return "default"
    if s.startswith("~"):
        return s.lower()
    kebab = _CAMEL_1.sub(r"\1-\2", s)
    kebab = _CAMEL_2.sub(r"\1-\2", kebab)
    kebab = _SEP_RE.sub("-", kebab)
    kebab = _DASH_RE.sub("-", kebab).strip("-").lower()
    return (kebab or "default")[:32]


def normalize_workspace(raw_path: Any = "", fallback: Any = "default") -> str:
    raw = str(raw_path or "").strip()
    fb = _canonicalize_workspace_name(fallback or "default")
    if not raw or raw in ("/", "\\"):
        return fb

    clean = raw.replace("\\", "/").rstrip("/")
    if not clean or clean == "/":
        return fb

    if _TMP_RE.search(clean):
        return "~tmp"
    if _HOME_RE.search(clean):
        return "~home"

    km = _KANBAN_WS_RE.search(clean)
    if km:
        return _canonicalize_workspace_name(km.group(1))

    pm_prof = _PROFILE_PATH_RE.search(clean)
    if pm_prof:
        return f"~profile:{pm_prof.group(1).lower()}"
    if _HERMES_ROOT_RE.search(clean):
        return "~hermes"

    wt_m = _WT_PATH_RE.search(clean)
    if wt_m:
        return _canonicalize_workspace_name(wt_m.group(1))

    proj_m = _PROJ_PATH_RE.search(clean)
    if proj_m:
        return _canonicalize_workspace_name(proj_m.group(1))

    parts = [p for p in clean.split("/") if p and not re.fullmatch(r"[a-zA-Z]:", p)]
    while len(parts) > 1 and _TASK_DIR_RE.match(parts[-1]):
        parts.pop()
        if len(parts) > 1 and _WS_WRAPPER_RE.match(parts[-1]):
            parts.pop()

    base = parts[-1] if parts else clean
    return _canonicalize_workspace_name(base)


def discover_hermes_state_dbs(hermes_home: Path) -> list[tuple[str, Path]]:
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


def discover_kanban_boards(hermes_home: Path) -> list[tuple[str, Path]]:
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


class RawHermesReader:
    """Stat-cached, strictly read-only reader over Hermes's native SQLite databases."""

    def __init__(
        self,
        hermes_home: str | Path,
        pricing: PricingEngine,
    ) -> None:
        self.hermes_home = Path(hermes_home).expanduser()
        self.pricing = pricing
        self._lock = threading.RLock()

        # Per-file caches
        self._state_cache: dict[str, dict[str, Any]] = {}
        self._kanban_cache: dict[str, dict[str, Any]] = {}
        self._projects_cache: Optional[tuple[tuple[Any, ...], ProjectRegistry]] = None

        # Derived snapshot cache (keyed by source stamps + pricing mtime + attribution config)
        self._snapshot_key: Optional[tuple[Any, ...]] = None
        self._snapshot: Optional[dict[str, Any]] = None

        # Incremental messages tool-call watermark cache per profile (for 30d/all queries)
        self._msg_tool_cache: dict[str, dict[str, Any]] = {}
        # Short-window indexed messages cache
        self._short_tool_cache: dict[tuple[Any, ...], list[dict[str, Any]]] = {}

    def invalidate(self) -> None:
        with self._lock:
            self._state_cache.clear()
            self._kanban_cache.clear()
            self._projects_cache = None
            self._snapshot_key = None
            self._snapshot = None
            self._msg_tool_cache.clear()
            self._short_tool_cache.clear()

    def _read_state_db(self, profile: str, db_path: Path) -> dict[str, Any]:
        stamp = _stat_sqlite_pair(db_path)
        cached = self._state_cache.get(profile)
        if cached and cached["stamp"] == stamp and cached["path"] == str(db_path):
            return cached

        sessions: list[dict[str, Any]] = []
        usage_rows: list[dict[str, Any]] = []
        conn = _open_readonly_sqlite(db_path)
        if conn is not None:
            try:
                tables = {
                    r["name"]
                    for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
                }
                if "sessions" in tables:
                    s_cols = {c["name"] for c in conn.execute("PRAGMA table_info(sessions)").fetchall()}

                    def _col(name: str, default_expr: str) -> str:
                        return name if name in s_cols else f"{default_expr} AS {name}"

                    sessions = [
                        dict(r)
                        for r in conn.execute(
                            f"""
                            SELECT id,
                                   {_col('parent_session_id', "''")},
                                   {_col('source', "'cli'")},
                                   {_col('display_name', "''")},
                                   {_col('title', "''")},
                                   {_col('model', "''")},
                                   {_col('billing_provider', "''")},
                                   {_col('billing_base_url', "''")},
                                   {_col('billing_mode', "''")},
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
                            """
                        ).fetchall()
                    ]

                if "session_model_usage" in tables:
                    u_cols = {c["name"] for c in conn.execute("PRAGMA table_info(session_model_usage)").fetchall()}

                    def _ucol(name: str, default_expr: str) -> str:
                        return name if name in u_cols else f"{default_expr} AS {name}"

                    usage_rows = [
                        dict(r)
                        for r in conn.execute(
                            f"""
                            SELECT session_id,
                                   model,
                                   {_ucol('billing_provider', "''")},
                                   {_ucol('billing_base_url', "''")},
                                   {_ucol('billing_mode', "''")},
                                   {_ucol('task', "''")},
                                   {_ucol('api_call_count', '0')},
                                   {_ucol('input_tokens', '0')},
                                   {_ucol('output_tokens', '0')},
                                   {_ucol('cache_read_tokens', '0')},
                                   {_ucol('cache_write_tokens', '0')},
                                   {_ucol('reasoning_tokens', '0')},
                                   {_ucol('estimated_cost_usd', '0')},
                                   {_ucol('actual_cost_usd', '0')},
                                   {_ucol('first_seen', '0')},
                                   {_ucol('last_seen', '0')}
                            FROM session_model_usage
                            """
                        ).fetchall()
                    ]
            except sqlite3.Error:
                pass
            finally:
                conn.close()

        entry = {
            "profile": profile,
            "path": str(db_path),
            "stamp": stamp,
            "sessions": sessions,
            "usageRows": usage_rows,
        }
        self._state_cache[profile] = entry
        return entry

    def _read_kanban_db(self, board: str, db_path: Path) -> dict[str, Any]:
        stamp = _stat_sqlite_pair(db_path)
        cached = self._kanban_cache.get(board)
        if cached and cached["stamp"] == stamp and cached["path"] == str(db_path):
            return cached

        tasks: list[dict[str, Any]] = []
        links: list[dict[str, Any]] = []
        run_sessions: list[dict[str, Any]] = []
        ws = normalize_workspace("", board)

        conn = _open_readonly_sqlite(db_path)
        if conn is not None:
            try:
                tables = {
                    r["name"]
                    for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
                }
                if "tasks" in tables:
                    for t in conn.execute(
                        """
                        SELECT id, title, status, assignee, workflow_template_id, session_id,
                               workspace_path, created_at, started_at, completed_at
                        FROM tasks
                        """
                    ).fetchall():
                        td = {
                            "board": board,
                            "task_id": str(t["id"]),
                            "workspace": ws,
                            "title": str(t["title"] or t["id"])[:140],
                            "status": str(t["status"] or "todo"),
                            "assignee": str(t["assignee"] or ""),
                            "workflow_template_id": str(t["workflow_template_id"] or ""),
                            "session_id": str(t["session_id"] or ""),
                            "workspace_path": str(t["workspace_path"] or ""),
                            "created_at": _to_ms(t["created_at"]),
                            "started_at": _to_ms(t["started_at"]),
                            "completed_at": _to_ms(t["completed_at"]),
                        }
                        tasks.append(td)
                        if td["session_id"]:
                            run_sessions.append(
                                {
                                    "board": board,
                                    "task_id": td["task_id"],
                                    "run_id": 0,
                                    "profile": str(td["assignee"] or "default").lower(),
                                    "step_key": "main",
                                    "session_id": td["session_id"],
                                    "status": td["status"],
                                }
                            )
                if "task_links" in tables:
                    links = [
                        {"board": board, "parent_id": str(l["parent_id"]), "child_id": str(l["child_id"])}
                        for l in conn.execute("SELECT parent_id, child_id FROM task_links").fetchall()
                    ]
                if "task_runs" in tables:
                    for r in conn.execute(
                        "SELECT id, task_id, profile, step_key, status, started_at, ended_at, metadata FROM task_runs"
                    ).fetchall():
                        for sid in _extract_session_ids_from_metadata(r["metadata"]):
                            run_sessions.append(
                                {
                                    "board": board,
                                    "task_id": str(r["task_id"]),
                                    "run_id": int(r["id"] or 0),
                                    "profile": str(r["profile"] or "default").lower(),
                                    "step_key": str(r["step_key"] or ""),
                                    "session_id": sid,
                                    "status": str(r["status"] or ""),
                                }
                            )
            except sqlite3.Error:
                pass
            finally:
                conn.close()

        entry = {
            "board": board,
            "path": str(db_path),
            "stamp": stamp,
            "tasks": tasks,
            "links": links,
            "runSessions": run_sessions,
        }
        self._kanban_cache[board] = entry
        return entry

    def _load_project_registry(
        self,
        aliases: Optional[dict[str, str]],
        ignored_workspaces: Optional[list[str]],
        kanban_stamps: tuple[Any, ...],
    ) -> ProjectRegistry:
        proj_files: list[Path] = []
        root_proj = self.hermes_home / "projects.db"
        if root_proj.is_file():
            proj_files.append(root_proj)
        profiles_dir = self.hermes_home / "profiles"
        if profiles_dir.is_dir():
            try:
                for ent in sorted(profiles_dir.iterdir(), key=lambda p: p.name):
                    if ent.is_dir() and not ent.name.startswith("."):
                        pdb = ent / "projects.db"
                        if pdb.is_file():
                            proj_files.append(pdb)
            except OSError:
                pass
        proj_stamps = tuple((str(p), _stat_sqlite_pair(p)) for p in proj_files)
        alias_key = tuple(sorted((aliases or {}).items()))
        ignored_key = tuple(sorted(ignored_workspaces or ()))
        cache_key = (proj_stamps, kanban_stamps, alias_key, ignored_key)

        if self._projects_cache and self._projects_cache[0] == cache_key:
            return self._projects_cache[1]

        registry = load_hermes_project_registry(
            self.hermes_home,
            aliases=aliases,
            ignored_names=ignored_workspaces,
        )
        self._projects_cache = (cache_key, registry)
        return registry

    def get_snapshot(
        self,
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
    ) -> dict[str, Any]:
        """Return the cached, live-derived Source-of-Truth snapshot across all raw Hermes DBs."""
        with self._lock:
            state_dbs = discover_hermes_state_dbs(self.hermes_home)
            kanban_dbs = discover_kanban_boards(self.hermes_home)

            # Prune removed profiles/boards from per-file cache
            live_profiles = {p for p, _ in state_dbs}
            for stale in list(self._state_cache):
                if stale not in live_profiles:
                    self._state_cache.pop(stale, None)
                    self._msg_tool_cache.pop(stale, None)
            live_boards = {b for b, _ in kanban_dbs}
            for stale in list(self._kanban_cache):
                if stale not in live_boards:
                    self._kanban_cache.pop(stale, None)

            state_stamps = tuple((p, str(path), _stat_sqlite_pair(path)) for p, path in state_dbs)
            kanban_stamps = tuple((b, str(path), _stat_sqlite_pair(path)) for b, path in kanban_dbs)

            self.pricing._reload_if_changed()
            pricing_cfg = self.pricing.config
            pricing_models = pricing_cfg.get("models") or {}
            pricing_mtime = int(self.pricing._mtime_ns)
            alias_key = tuple(sorted((project_aliases or {}).items()))
            ignored_key = tuple(sorted(ignored_workspaces or ()))

            registry = self._load_project_registry(project_aliases, ignored_workspaces, kanban_stamps)
            proj_key = self._projects_cache[0] if self._projects_cache else ()
            snap_key = (state_stamps, kanban_stamps, proj_key, pricing_mtime, alias_key, ignored_key)

            if self._snapshot is not None and self._snapshot_key == snap_key:
                return self._snapshot

            t0 = time.perf_counter()

            # Refresh only modified raw DBs
            loaded_states = [self._read_state_db(prof, path) for prof, path in state_dbs]
            loaded_kanbans = [self._read_kanban_db(board, path) for board, path in kanban_dbs]

            # Build Kanban session -> single-board map & global parent map
            boards_by_sid: dict[str, set[str]] = {}
            all_kanban_tasks: list[dict[str, Any]] = []
            all_kanban_links: list[dict[str, Any]] = []
            all_kanban_runs: list[dict[str, Any]] = []
            for kb in loaded_kanbans:
                all_kanban_tasks.extend(kb["tasks"])
                all_kanban_links.extend(kb["links"])
                all_kanban_runs.extend(kb["runSessions"])
                for t in kb["tasks"]:
                    if t["session_id"]:
                        boards_by_sid.setdefault(t["session_id"], set()).add(kb["board"])
                for rs in kb["runSessions"]:
                    if rs["session_id"]:
                        boards_by_sid.setdefault(rs["session_id"], set()).add(kb["board"])

            single_board_by_sid = {
                sid: next(iter(bset)) for sid, bset in boards_by_sid.items() if len(bset) == 1
            }

            global_parent_by_sid: dict[str, str] = {}
            direct_project_by_sid: dict[str, str] = {}
            for st in loaded_states:
                for s in st["sessions"]:
                    sid = str(s.get("id") or "")
                    if not sid:
                        continue
                    if s.get("parent_session_id"):
                        global_parent_by_sid[sid] = str(s["parent_session_id"])
                    git_root = str(s.get("git_repo_root") or "")
                    ws_path = git_root or str(s.get("cwd") or "")
                    resolved = registry.resolve_project(
                        project_id=str(s.get("project_id") or ""),
                        workspace_path=ws_path,
                        git_repo_root=git_root,
                        board=single_board_by_sid.get(sid, ""),
                    )
                    if resolved:
                        direct_project_by_sid[sid] = resolved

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

            usage_records: list[dict[str, Any]] = []
            session_records: list[dict[str, Any]] = []
            sessions_by_sid: dict[str, dict[str, Any]] = {}
            children_by_parent: dict[str, set[str]] = {}
            min_ts: Optional[int] = None
            max_ts: Optional[int] = None

            for st in loaded_states:
                profile = st["profile"]
                agent_tag = f"hermes:{profile}"
                session_map: dict[str, dict[str, Any]] = {}

                for s in st["sessions"]:
                    sid = str(s.get("id") or "")
                    if not sid:
                        continue
                    session_map[sid] = s
                    parent_sid = str(s.get("parent_session_id") or "")
                    if parent_sid:
                        children_by_parent.setdefault(parent_sid, set()).add(sid)

                    ws_path = str(s.get("git_repo_root") or s.get("cwd") or "")
                    proj = resolve_session_project(sid)
                    ws = proj or normalize_workspace(ws_path, s.get("source") or profile)
                    started_ms = _to_ms(s.get("started_at"))
                    last_ms = _to_ms(s.get("last_activity_at") or s.get("ended_at") or s.get("started_at"))
                    title = _short_text(s.get("title") or s.get("display_name") or f"Hermes {profile} ({ws})", 100)
                    channel = str(s.get("source") or "cli").lower()
                    srec = {
                        "profile": profile,
                        "agent": agent_tag,
                        "sessionId": sid,
                        "parentSessionId": parent_sid,
                        "workspace": ws,
                        "workspacePath": ws_path,
                        "project": proj,
                        "title": title,
                        "channel": channel,
                        "startedAt": started_ms,
                        "lastActivityAt": last_ms,
                        "toolCallCount": max(0, int(s.get("tool_call_count") or 0)),
                        "apiCallCount": max(0, int(s.get("api_call_count") or 0)),
                        "messageCount": max(0, int(s.get("message_count") or 0)),
                        "dbPath": st["path"],
                    }
                    session_records.append(srec)
                    # Keep highest-activity entry per sid for metadata lookup
                    prev_meta = sessions_by_sid.get(sid)
                    if prev_meta is None or last_ms >= prev_meta["lastActivityAt"]:
                        sessions_by_sid[sid] = srec

                sessions_with_smu: set[str] = set()
                for u in st["usageRows"]:
                    sid = str(u.get("session_id") or "")
                    s = session_map.get(sid)
                    if s is None:
                        continue
                    sessions_with_smu.add(sid)

                    srec = sessions_by_sid[sid]
                    task_tag = str(u.get("task") or "").strip()
                    is_aux = bool(task_tag)
                    ts = _to_ms(
                        u.get("last_seen") or u.get("first_seen") or s.get("last_activity_at") or s.get("started_at"),
                        fallback=srec["lastActivityAt"],
                    )
                    if ts > 0:
                        if min_ts is None or ts < min_ts:
                            min_ts = ts
                        if max_ts is None or ts > max_ts:
                            max_ts = ts

                    api_calls = max(0, int(u.get("api_call_count") or 0))
                    inp = max(0, int(u.get("input_tokens") or 0))
                    outp = max(0, int(u.get("output_tokens") or 0))
                    cache_r = max(0, int(u.get("cache_read_tokens") or 0))
                    cache_w = max(0, int(u.get("cache_write_tokens") or 0))
                    reas = max(0, int(u.get("reasoning_tokens") or 0))
                    total_tokens = inp + outp + cache_r + cache_w + reas
                    cache_tokens = cache_r + cache_w

                    model = str(u.get("model") or s.get("model") or "unknown")
                    bp = str(u.get("billing_provider") or s.get("billing_provider") or "")
                    base_url = str(u.get("billing_base_url") or s.get("billing_base_url") or "")
                    bmode = str(u.get("billing_mode") or s.get("billing_mode") or "")
                    provider = resolve_vendor(model, bp, base_url, pricing_models)

                    calc = self.pricing.calculate_cost(
                        model=model,
                        ts=ts or None,
                        billing_provider=bp,
                        input_tokens=inp,
                        output_tokens=outp,
                        cache_read_tokens=cache_r,
                        cache_write_tokens=cache_w,
                        reasoning_tokens=reas,
                        fallback_total_tokens=total_tokens,
                        skip_reload=True,
                    )
                    raw_actual = float(u.get("actual_cost_usd") or 0.0)
                    raw_est = float(u.get("estimated_cost_usd") or 0.0)
                    if raw_actual > 0:
                        cost_usd = round(raw_actual, 6)
                    elif calc["matched"]:
                        cost_usd = calc["costUsd"]
                    else:
                        cost_usd = max(0.0, raw_est)
                    cache_savings_usd = calc["cacheSavingsUsd"]
                    canonical_model = calc["canonicalModel"]

                    title = f"[aux:{task_tag}] {srec['title']}" if is_aux else srec["title"]
                    detail_parts = [model, f"{api_calls} calls"]
                    if is_aux:
                        detail_parts.append(f"aux:{task_tag}")
                    if s.get("git_branch"):
                        detail_parts.append(f"@{s['git_branch']}")
                    if cache_tokens > 0 and total_tokens > 0:
                        detail_parts.append(f"cache {round((cache_tokens / total_tokens) * 100)}%")

                    # Full 6-tuple primary key — ZERO hash collisions!
                    row_key = _stable_hash(
                        f"{profile}|{sid}|{model}|{bp}|{base_url}|{bmode}|{task_tag}"
                    )
                    usage_records.append(
                        {
                            "id": f"raw-{profile}-u-{sid[:14]}-{row_key}",
                            "ts": ts,
                            "status": "DONE",
                            "mode": "AUTO",
                            "recordKind": "aux" if is_aux else "main",
                            "agent": agent_tag,
                            "profile": profile,
                            "workspace": srec["workspace"],
                            "workspacePath": srec["workspacePath"],
                            "project": srec["project"],
                            "sessionId": sid,
                            "parentSessionId": srec["parentSessionId"],
                            "provider": provider,
                            "billingProvider": bp,
                            "billingBaseUrl": base_url,
                            "model": model,
                            "canonicalModel": canonical_model,
                            "channel": srec["channel"],
                            "connector": classify_connector("", srec["channel"]),
                            "title": title,
                            "detail": " · ".join(detail_parts),
                            "latencyMs": 0,
                            "toolsCount": 0,  # Session-level tools tracked once on session_records!
                            "apiCalls": api_calls,
                            "tokens": total_tokens,
                            "inputTokens": inp,
                            "outputTokens": outp,
                            "cacheReadTokens": cache_r,
                            "cacheWriteTokens": cache_w,
                            "reasoningTokens": reas,
                            "cacheTokens": cache_tokens,
                            "costUsd": cost_usd,
                            "cacheSavingsUsd": cache_savings_usd,
                            "source": "hermes-raw",
                            "resolvedAt": None,
                        }
                    )

                # Fallback for older sessions with NO session_model_usage rows
                for s in st["sessions"]:
                    sid = str(s.get("id") or "")
                    if not sid or sid in sessions_with_smu:
                        continue
                    srec = sessions_by_sid[sid]
                    ts = srec["lastActivityAt"] or srec["startedAt"]
                    api_calls = max(0, int(s.get("api_call_count") or 0))
                    inp = max(0, int(s.get("input_tokens") or 0))
                    outp = max(0, int(s.get("output_tokens") or 0))
                    cache_r = max(0, int(s.get("cache_read_tokens") or 0))
                    cache_w = max(0, int(s.get("cache_write_tokens") or 0))
                    reas = max(0, int(s.get("reasoning_tokens") or 0))
                    total_tokens = inp + outp + cache_r + cache_w + reas
                    cache_tokens = cache_r + cache_w

                    # Skip empty 0-call, 0-token sessions from usage ledger (preserve raw truth!)
                    if api_calls == 0 and total_tokens == 0:
                        continue

                    if ts > 0:
                        if min_ts is None or ts < min_ts:
                            min_ts = ts
                        if max_ts is None or ts > max_ts:
                            max_ts = ts

                    model = str(s.get("model") or "unknown")
                    bp = str(s.get("billing_provider") or "")
                    base_url = str(s.get("billing_base_url") or "")
                    provider = resolve_vendor(model, bp, base_url, pricing_models)

                    calc = self.pricing.calculate_cost(
                        model=model,
                        ts=ts or None,
                        billing_provider=bp,
                        input_tokens=inp,
                        output_tokens=outp,
                        cache_read_tokens=cache_r,
                        cache_write_tokens=cache_w,
                        reasoning_tokens=reas,
                        fallback_total_tokens=total_tokens,
                        skip_reload=True,
                    )
                    raw_actual = float(s.get("actual_cost_usd") or 0.0)
                    raw_est = float(s.get("estimated_cost_usd") or 0.0)
                    if raw_actual > 0:
                        cost_usd = round(raw_actual, 6)
                    elif calc["matched"]:
                        cost_usd = calc["costUsd"]
                    else:
                        cost_usd = max(0.0, raw_est)
                    cache_savings_usd = calc["cacheSavingsUsd"]
                    canonical_model = calc["canonicalModel"]

                    usage_records.append(
                        {
                            "id": f"raw-{profile}-s-{sid[:20]}",
                            "ts": ts,
                            "status": "DONE",
                            "mode": "AUTO",
                            "recordKind": "main",
                            "agent": agent_tag,
                            "profile": profile,
                            "workspace": srec["workspace"],
                            "workspacePath": srec["workspacePath"],
                            "project": srec["project"],
                            "sessionId": sid,
                            "parentSessionId": srec["parentSessionId"],
                            "provider": provider,
                            "billingProvider": bp,
                            "billingBaseUrl": base_url,
                            "model": model,
                            "canonicalModel": canonical_model,
                            "channel": srec["channel"],
                            "connector": classify_connector("", srec["channel"]),
                            "title": srec["title"],
                            "detail": f"{model} · {api_calls} calls · {srec['messageCount']} msgs",
                            "latencyMs": 0,
                            "toolsCount": 0,
                            "apiCalls": api_calls,
                            "tokens": total_tokens,
                            "inputTokens": inp,
                            "outputTokens": outp,
                            "cacheReadTokens": cache_r,
                            "cacheWriteTokens": cache_w,
                            "reasoningTokens": reas,
                            "cacheTokens": cache_tokens,
                            "costUsd": cost_usd,
                            "cacheSavingsUsd": cache_savings_usd,
                            "source": "hermes-raw",
                            "resolvedAt": None,
                        }
                    )

            usage_records.sort(key=lambda r: r["ts"], reverse=True)
            build_ms = round((time.perf_counter() - t0) * 1000.0, 2)

            project_meta_map: dict[str, dict[str, Any]] = {}
            for p in registry.list_projects():
                project_meta_map[p["projectKey"]] = {
                    "project_key": p["projectKey"],
                    "display_name": p["displayName"],
                    "primary_path": p["primaryPath"],
                }

            total_raw_bytes = sum(st["stamp"][1] for st in loaded_states) + sum(
                kb["stamp"][1] for kb in loaded_kanbans
            )

            snapshot = {
                "usageRecords": usage_records,
                "sessionRecords": session_records,
                "sessionsBySid": sessions_by_sid,
                "childrenByParent": children_by_parent,
                "kanbanTasks": all_kanban_tasks,
                "kanbanLinks": all_kanban_links,
                "kanbanRuns": all_kanban_runs,
                "projectMetaMap": project_meta_map,
                "bounds": {"minTs": min_ts, "maxTs": max_ts},
                "stateDbs": [(st["profile"], st["path"], st["stamp"]) for st in loaded_states],
                "diagnostics": {
                    "hermesHome": str(self.hermes_home),
                    "profileCount": len(loaded_states),
                    "profiles": [st["profile"] for st in loaded_states],
                    "kanbanBoardCount": len(loaded_kanbans),
                    "kanbanBoards": [kb["board"] for kb in loaded_kanbans],
                    "rawDbSizeBytes": total_raw_bytes,
                    "sessionCount": len(session_records),
                    "usageRecordCount": len(usage_records),
                    "lastBuildMs": build_ms,
                },
            }
            self._snapshot_key = snap_key
            self._snapshot = snapshot
            return snapshot

    def query_tool_buckets(
        self,
        snap: dict[str, Any],
        *,
        from_ms: int,
        to_ms: int,
        workspace: str = "",
        agent: str = "",
    ) -> list[dict[str, Any]]:
        """Read aggregated tool calls from raw ``messages`` tables without full-scanning on short windows.

        - Windows <= 14 days: indexed lookup via ``idx_messages_session(session_id, timestamp)``
          restricted to sessions active in ``[from_ms, to_ms]``.
        - Windows > 14 days (``30d`` / ``all``): per-profile incremental ``id > last_msg_id``
          in-memory watermark cache (hydrated once, then < 2ms incremental updates).
        """
        span_ms = max(0, to_ms - from_ms)
        from_sec = from_ms / 1000.0
        to_sec = to_ms / 1000.0
        sessions_by_sid = snap["sessionsBySid"]

        def _matches_session(srec: Optional[dict[str, Any]], agent_tag: str) -> bool:
            if agent and agent_tag != agent:
                return False
            if workspace:
                if srec is None:
                    return False
                if srec["workspace"] != workspace and srec["project"] != workspace:
                    return False
            return True

        # Fast path for windows <= 14d: indexed session-scoped lookup
        if span_ms <= 14 * 86_400_000:
            state_stamps = tuple((prof, stamp) for prof, _, stamp in snap["stateDbs"])
            # Bucket time key to 5s granularity for live polling cache hits
            q_key = (state_stamps, from_ms // 5000, to_ms // 5000, workspace, agent)
            with self._lock:
                cached = self._short_tool_cache.get(q_key)
                if cached is not None:
                    return cached

            sids_by_profile: dict[str, list[str]] = {}
            for srec in snap["sessionRecords"]:
                if not _matches_session(srec, srec["agent"]):
                    continue
                if srec["lastActivityAt"] < from_ms and srec["startedAt"] < from_ms:
                    continue
                if srec["startedAt"] > to_ms and srec["lastActivityAt"] > to_ms:
                    continue
                if srec["toolCallCount"] <= 0 and srec["messageCount"] <= 0:
                    continue
                sids_by_profile.setdefault(srec["profile"], []).append(srec["sessionId"])

            results: list[dict[str, Any]] = []
            for prof, path_str, _ in snap["stateDbs"]:
                sids = sids_by_profile.get(prof)
                if not sids:
                    continue
                conn = _open_readonly_sqlite(Path(path_str))
                if conn is None:
                    continue
                try:
                    for i in range(0, len(sids), 400):
                        chunk = sids[i : i + 400]
                        ph = ",".join("?" for _ in chunk)
                        for r in conn.execute(
                            f"""
                            SELECT session_id, tool_name,
                                   CAST(timestamp / 600 AS INTEGER) * 600 AS bucket_sec,
                                   COUNT(*) AS cnt
                            FROM messages
                            WHERE session_id IN ({ph})
                              AND timestamp >= ? AND timestamp <= ?
                              AND tool_name IS NOT NULL AND tool_name != ''
                            GROUP BY session_id, tool_name, bucket_sec
                            """,
                            (*chunk, from_sec, to_sec),
                        ).fetchall():
                            results.append(
                                {
                                    "sessionId": str(r["session_id"] or ""),
                                    "agent": f"hermes:{prof}",
                                    "connector": classify_connector(r["tool_name"]),
                                    "toolName": str(r["tool_name"] or ""),
                                    "ts": int(r["bucket_sec"] or 0) * 1000,
                                    "calls": int(r["cnt"] or 0),
                                }
                            )
                except sqlite3.Error:
                    pass
                finally:
                    conn.close()

            with self._lock:
                if len(self._short_tool_cache) >= 24:
                    self._short_tool_cache.clear()
                self._short_tool_cache[q_key] = results
            return results

        # Long window (30d / all): incremental per-profile last_msg_id watermark cache
        out: list[dict[str, Any]] = []
        for prof, path_str, stamp in snap["stateDbs"]:
            agent_tag = f"hermes:{prof}"
            if agent and agent != agent_tag:
                continue
            with self._lock:
                entry = self._msg_tool_cache.get(prof)
            if entry is None or entry["stamp"] != stamp:
                last_id = int(entry["maxId"]) if entry else 0
                buckets: dict[tuple[str, str, int], int] = dict(entry["buckets"]) if entry else {}
                conn = _open_readonly_sqlite(Path(path_str))
                if conn is not None:
                    try:
                        tables = {
                            r["name"]
                            for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
                        }
                        if "messages" in tables:
                            max_row = conn.execute("SELECT COALESCE(MAX(id), 0) AS mid FROM messages").fetchone()
                            new_max_id = max(last_id, int((max_row["mid"] if max_row else 0) or 0))
                            if new_max_id > last_id or entry is None:
                                where_clause = "AND id > ?" if last_id > 0 else ""
                                params: tuple[Any, ...] = (last_id,) if last_id > 0 else ()
                                for r in conn.execute(
                                    f"""
                                    SELECT session_id, tool_name,
                                           CAST(timestamp / 600 AS INTEGER) * 600 AS bucket_sec,
                                           COUNT(*) AS cnt
                                    FROM messages
                                    WHERE tool_name IS NOT NULL AND tool_name != '' AND timestamp IS NOT NULL {where_clause}
                                    GROUP BY session_id, tool_name, bucket_sec
                                    """,
                                    params,
                                ).fetchall():
                                    # Pre-classify connector once on ingest so warm all-time reads avoid 36k re-classifications
                                    bk = (
                                        str(r["session_id"] or ""),
                                        classify_connector(r["tool_name"]),
                                        int(r["bucket_sec"] or 0),
                                    )
                                    buckets[bk] = buckets.get(bk, 0) + int(r["cnt"] or 0)
                                last_id = new_max_id
                    except sqlite3.Error:
                        pass
                    finally:
                        conn.close()
                # Also pre-aggregate unfiltered (connector, bucket_sec) -> cnt for instant range=all/30d queries
                conn_buckets: dict[tuple[str, int], int] = {}
                for (_, c_name, b_sec), cnt in buckets.items():
                    ck = (c_name, b_sec)
                    conn_buckets[ck] = conn_buckets.get(ck, 0) + cnt
                entry = {"stamp": stamp, "maxId": last_id, "buckets": buckets, "connBuckets": conn_buckets}
                with self._lock:
                    self._msg_tool_cache[prof] = entry

            if not workspace:
                for (c_name, b_sec), cnt in entry["connBuckets"].items():
                    ts_ms = b_sec * 1000
                    if ts_ms < from_ms or ts_ms > to_ms:
                        continue
                    out.append(
                        {
                            "sessionId": "",
                            "agent": agent_tag,
                            "connector": c_name,
                            "toolName": c_name,
                            "ts": ts_ms,
                            "calls": cnt,
                        }
                    )
            else:
                for (sid, c_name, b_sec), cnt in entry["buckets"].items():
                    ts_ms = b_sec * 1000
                    if ts_ms < from_ms or ts_ms > to_ms:
                        continue
                    if not _matches_session(sessions_by_sid.get(sid), agent_tag):
                        continue
                    out.append(
                        {
                            "sessionId": sid,
                            "agent": agent_tag,
                            "connector": c_name,
                            "toolName": c_name,
                            "ts": ts_ms,
                            "calls": cnt,
                        }
                    )
        return out

    def query_session_tools(self, snap: dict[str, Any], session_id: str, limit: int = 80) -> list[dict[str, Any]]:
        """Fast indexed lookup of a single session's tool calls from raw ``messages``."""
        srec = snap["sessionsBySid"].get(session_id)
        candidates = [srec["dbPath"]] if srec and srec.get("dbPath") else [p for _, p, _ in snap["stateDbs"]]
        out: list[dict[str, Any]] = []
        for path_str in candidates:
            conn = _open_readonly_sqlite(Path(path_str))
            if conn is None:
                continue
            try:
                for r in conn.execute(
                    """
                    SELECT id, tool_name, timestamp, effect_disposition
                    FROM messages
                    WHERE session_id = ? AND tool_name IS NOT NULL AND tool_name != ''
                    ORDER BY timestamp DESC LIMIT ?
                    """,
                    (session_id, limit),
                ).fetchall():
                    tname = str(r["tool_name"] or "")
                    eff = str(r["effect_disposition"] or "")
                    out.append(
                        {
                            "id": f"msg-{r['id']}",
                            "ts": _to_ms(r["timestamp"]),
                            "connector": classify_connector(tname),
                            "action": tname,
                            "call_count": 1,
                            "ok": 0 if eff in ("denied", "error") else 1,
                        }
                    )
            except sqlite3.Error:
                pass
            finally:
                conn.close()
            if out:
                break
        return out
