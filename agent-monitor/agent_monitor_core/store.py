"""Thread-safe, multi-process WAL SQLite telemetry store for Agent Monitor.

Runs 100% embedded using Python's standard library ``sqlite3`` only (zero
third-party dependencies, zero external network calls).
"""
from __future__ import annotations

import math
import re
import socket
import sqlite3
import threading
import time
import uuid
from collections import deque
from pathlib import Path
from typing import Any, Optional

from .pricing import PricingEngine
from .projects import NON_PROJECT_NAMES, canonicalize_project_key, extract_project_from_path

PROVIDERS: tuple[str, ...] = ("CLAUDE", "GPT", "GEMINI", "OTHER", "LOCAL")
DEFAULT_CONNECTORS: tuple[str, ...] = ("SHELL", "FILES", "GITHUB", "WEB", "MEMORY", "SLACK", "NOTION")
HEATMAP_COLS = 18
SERIES_POINTS = 36
PENDING_APPROVAL_TTL_MS = 15 * 60_000

_O_MODEL_RE = re.compile(r"\bo[134](-|\b)")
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
_KANBAN_TASK_WS_RE = re.compile(r"/kanban/boards/([^/]+)/workspaces/(t_[0-9a-f]+)", re.IGNORECASE)

_CONNECTOR_ALIASES: dict[str, str] = {
    "CALENDAR": "GCAL",
    "CAL": "GCAL",
    "MAIL": "GMAIL",
    "EMAIL": "GMAIL",
    "GH": "GITHUB",
    "GIT": "GITHUB",
    "DOCS": "DRIVE",
    "GDRIVE": "DRIVE",
    "TERMINAL": "SHELL",
    "BASH": "SHELL",
    "EXECUTE_CODE": "SHELL",
    "READ_FILE": "FILES",
    "WRITE_FILE": "FILES",
    "PATCH": "FILES",
    "SEARCH_FILES": "FILES",
    "WEB_SEARCH": "WEB",
    "WEB_EXTRACT": "WEB",
    "BROWSER_EXEC": "WEB",
    "SKILL_VIEW": "MEMORY",
    "SESSION_SEARCH": "MEMORY",
    "VISION_ANALYZE": "VISION",
    "PROCESS_MANAGE": "SHELL",
    "WORK_PROGRESS": "KANBAN",
}


def _now_ms() -> int:
    return int(time.time() * 1000)


def _safe_num(val: Any, default: float = 0.0) -> float:
    try:
        n = float(val)
        return n if math.isfinite(n) else default
    except (TypeError, ValueError):
        return default


def _safe_int(val: Any, default: int = 0) -> int:
    return int(round(_safe_num(val, float(default))))


def normalize_provider(raw: Any = "", billing_provider: Any = "") -> str:
    s = f"{raw or ''} {billing_provider or ''}".lower()
    if any(k in s for k in ("claude", "anthropic", "sonnet", "opus", "haiku")):
        return "CLAUDE"
    if any(k in s for k in ("gpt", "openai", "codex")) or _O_MODEL_RE.search(s):
        return "GPT"
    if any(k in s for k in ("gemini", "google", "gemma", "veo")):
        return "GEMINI"
    if any(k in s for k in ("ollama", "lmstudio", "lm-studio", "vllm", "llama.cpp", "llamacpp", "mlx", "local", "127.0.0.1", "localhost")):
        return "LOCAL"
    return "OTHER"


def normalize_connector(raw: Any = "") -> str:
    s = str(raw or "").strip().upper()
    if not s:
        return "SHELL"
    return _CONNECTOR_ALIASES.get(s) or s[:12]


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


def parse_time_range(
    range_name: Any = "live",
    from_param: Any = None,
    to_param: Any = None,
    db_bounds: Optional[dict[str, Any]] = None,
) -> dict[str, Any]:
    now = _now_ms()
    parsed_from = _safe_num(from_param, float("nan")) if from_param not in (None, "") else float("nan")
    parsed_to = _safe_num(to_param, float("nan")) if to_param not in (None, "") else float("nan")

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
    def __init__(self, data_dir: str | Path) -> None:
        self.data_dir = Path(data_dir)
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.db_path = self.data_dir / "telemetry.db"
        self.started_at = _now_ms()
        self._write_gen = 0
        self._query_cache: dict[str, tuple[tuple[int, int, int], Any]] = {}
        self._lock = threading.RLock()

        self.host_info = {
            "hostname": socket.gethostname(),
        }

        self.pricing = PricingEngine(self.data_dir)
        self.conn = self._open_db()
        self._init_schema()

    def _open_db(self) -> sqlite3.Connection:
        conn = sqlite3.connect(
            str(self.db_path),
            timeout=5.0,
            isolation_level=None,  # explicit transaction management
            check_same_thread=False,
        )
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode = WAL")
        conn.execute("PRAGMA synchronous = NORMAL")
        conn.execute("PRAGMA busy_timeout = 5000")
        conn.execute("PRAGMA temp_store = MEMORY")
        conn.execute("PRAGMA cache_size = -16000")
        return conn

    def _ensure_columns(self, table: str, columns: list[tuple[str, str]]) -> None:
        existing = {r["name"] for r in self.conn.execute(f'PRAGMA table_info("{table}")').fetchall()}
        for col, col_def in columns:
            if col not in existing:
                self.conn.execute(f'ALTER TABLE "{table}" ADD COLUMN {col} {col_def}')

    def _init_schema(self) -> None:
        with self._lock:
            self.conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS tasks (
                  id TEXT PRIMARY KEY,
                  ts INTEGER NOT NULL,
                  status TEXT NOT NULL,
                  agent TEXT NOT NULL DEFAULT 'agent',
                  workspace TEXT NOT NULL DEFAULT 'default',
                  workspace_path TEXT DEFAULT '',
                  project TEXT NOT NULL DEFAULT '',
                  session_id TEXT DEFAULT '',
                  parent_session_id TEXT DEFAULT '',
                  provider TEXT NOT NULL DEFAULT 'LOCAL',
                  billing_provider TEXT DEFAULT '',
                  model TEXT NOT NULL DEFAULT 'unknown',
                  canonical_model TEXT DEFAULT '',
                  channel TEXT NOT NULL DEFAULT 'cli',
                  connector TEXT NOT NULL DEFAULT 'SHELL',
                  title TEXT NOT NULL,
                  detail TEXT DEFAULT '',
                  latency_ms INTEGER NOT NULL DEFAULT 0,
                  tools_count INTEGER NOT NULL DEFAULT 1,
                  api_calls INTEGER NOT NULL DEFAULT 1,
                  tokens INTEGER NOT NULL DEFAULT 0,
                  input_tokens INTEGER NOT NULL DEFAULT 0,
                  output_tokens INTEGER NOT NULL DEFAULT 0,
                  cache_read_tokens INTEGER NOT NULL DEFAULT 0,
                  cache_write_tokens INTEGER NOT NULL DEFAULT 0,
                  reasoning_tokens INTEGER NOT NULL DEFAULT 0,
                  cache_tokens INTEGER NOT NULL DEFAULT 0,
                  cost_usd REAL NOT NULL DEFAULT 0,
                  cache_savings_usd REAL NOT NULL DEFAULT 0,
                  mode TEXT NOT NULL DEFAULT 'AUTO',
                  record_kind TEXT NOT NULL DEFAULT 'main',
                  source TEXT NOT NULL DEFAULT 'live',
                  resolved_at INTEGER
                );

                CREATE TABLE IF NOT EXISTS traces (
                  id TEXT PRIMARY KEY,
                  ts INTEGER NOT NULL,
                  agent TEXT NOT NULL DEFAULT 'agent',
                  workspace TEXT NOT NULL DEFAULT 'default',
                  session_id TEXT DEFAULT '',
                  action TEXT NOT NULL,
                  message TEXT NOT NULL,
                  level TEXT NOT NULL DEFAULT 'info',
                  source TEXT NOT NULL DEFAULT 'live'
                );

                CREATE TABLE IF NOT EXISTS sandbox_logs (
                  id TEXT PRIMARY KEY,
                  ts INTEGER NOT NULL,
                  agent TEXT NOT NULL DEFAULT 'agent',
                  workspace TEXT NOT NULL DEFAULT 'default',
                  session_id TEXT DEFAULT '',
                  command TEXT NOT NULL,
                  verdict TEXT NOT NULL,
                  reason TEXT DEFAULT '',
                  source TEXT NOT NULL DEFAULT 'live'
                );

                CREATE TABLE IF NOT EXISTS connector_calls (
                  id TEXT PRIMARY KEY,
                  ts INTEGER NOT NULL,
                  agent TEXT NOT NULL DEFAULT 'agent',
                  workspace TEXT NOT NULL DEFAULT 'default',
                  session_id TEXT DEFAULT '',
                  connector TEXT NOT NULL,
                  latency_ms INTEGER NOT NULL DEFAULT 0,
                  ok INTEGER NOT NULL DEFAULT 1,
                  call_count INTEGER NOT NULL DEFAULT 1,
                  action TEXT DEFAULT '',
                  source TEXT NOT NULL DEFAULT 'live'
                );

                CREATE TABLE IF NOT EXISTS sessions_meta (
                  session_key TEXT PRIMARY KEY,
                  agent TEXT NOT NULL,
                  session_id TEXT NOT NULL,
                  parent_session_id TEXT DEFAULT '',
                  workspace TEXT NOT NULL DEFAULT 'default',
                  workspace_path TEXT DEFAULT '',
                  project_id TEXT DEFAULT '',
                  project TEXT DEFAULT '',
                  title TEXT DEFAULT '',
                  source TEXT DEFAULT '',
                  started_at INTEGER NOT NULL DEFAULT 0,
                  last_activity_at INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS hermes_projects (
                  project_key TEXT PRIMARY KEY,
                  display_name TEXT NOT NULL DEFAULT '',
                  primary_path TEXT DEFAULT '',
                  board_slugs TEXT DEFAULT '[]',
                  project_ids TEXT DEFAULT '[]',
                  folders TEXT DEFAULT '[]',
                  profiles TEXT DEFAULT '[]',
                  archived INTEGER NOT NULL DEFAULT 0,
                  updated_at INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS kanban_tasks (
                  board TEXT NOT NULL,
                  task_id TEXT NOT NULL,
                  workspace TEXT NOT NULL,
                  title TEXT NOT NULL,
                  status TEXT NOT NULL DEFAULT 'todo',
                  assignee TEXT DEFAULT '',
                  workflow_template_id TEXT DEFAULT '',
                  session_id TEXT DEFAULT '',
                  workspace_path TEXT DEFAULT '',
                  created_at INTEGER NOT NULL DEFAULT 0,
                  started_at INTEGER DEFAULT 0,
                  completed_at INTEGER DEFAULT 0,
                  PRIMARY KEY (board, task_id)
                );

                CREATE TABLE IF NOT EXISTS kanban_task_links (
                  board TEXT NOT NULL,
                  parent_id TEXT NOT NULL,
                  child_id TEXT NOT NULL,
                  PRIMARY KEY (board, parent_id, child_id)
                );

                CREATE TABLE IF NOT EXISTS kanban_task_sessions (
                  board TEXT NOT NULL,
                  task_id TEXT NOT NULL,
                  run_id INTEGER NOT NULL DEFAULT 0,
                  profile TEXT DEFAULT 'default',
                  step_key TEXT DEFAULT '',
                  session_id TEXT NOT NULL,
                  status TEXT DEFAULT '',
                  started_at INTEGER DEFAULT 0,
                  ended_at INTEGER DEFAULT 0,
                  PRIMARY KEY (board, task_id, run_id, session_id)
                );

                CREATE TABLE IF NOT EXISTS sync_watermarks (
                  source_key TEXT PRIMARY KEY,
                  mtime_ns INTEGER NOT NULL DEFAULT 0,
                  size_bytes INTEGER NOT NULL DEFAULT 0,
                  max_ts REAL NOT NULL DEFAULT 0,
                  max_msg_id INTEGER NOT NULL DEFAULT 0,
                  updated_at INTEGER NOT NULL DEFAULT 0
                );
                """
            )

            self._ensure_columns(
                "tasks",
                [
                    ("parent_session_id", "TEXT DEFAULT ''"),
                    ("billing_provider", "TEXT DEFAULT ''"),
                    ("canonical_model", "TEXT DEFAULT ''"),
                    ("api_calls", "INTEGER NOT NULL DEFAULT 1"),
                    ("input_tokens", "INTEGER NOT NULL DEFAULT 0"),
                    ("output_tokens", "INTEGER NOT NULL DEFAULT 0"),
                    ("cache_read_tokens", "INTEGER NOT NULL DEFAULT 0"),
                    ("cache_write_tokens", "INTEGER NOT NULL DEFAULT 0"),
                    ("reasoning_tokens", "INTEGER NOT NULL DEFAULT 0"),
                    ("cache_tokens", "INTEGER NOT NULL DEFAULT 0"),
                    ("cache_savings_usd", "REAL NOT NULL DEFAULT 0"),
                    ("project", "TEXT NOT NULL DEFAULT ''"),
                    ("record_kind", "TEXT NOT NULL DEFAULT 'main'"),
                ],
            )
            self._ensure_columns(
                "sessions_meta",
                [
                    ("project_id", "TEXT DEFAULT ''"),
                    ("project", "TEXT DEFAULT ''"),
                ],
            )
            self._ensure_columns("connector_calls", [("call_count", "INTEGER NOT NULL DEFAULT 1")])

            self.conn.executescript(
                """
                CREATE INDEX IF NOT EXISTS idx_tasks_ts ON tasks (ts DESC);
                CREATE INDEX IF NOT EXISTS idx_tasks_ws_ts ON tasks (workspace, ts DESC);
                CREATE INDEX IF NOT EXISTS idx_tasks_project_ts ON tasks (project, ts DESC);
                CREATE INDEX IF NOT EXISTS idx_tasks_model_ts ON tasks (model, ts DESC);
                CREATE INDEX IF NOT EXISTS idx_tasks_cmodel_ts ON tasks (canonical_model, ts DESC);
                CREATE INDEX IF NOT EXISTS idx_tasks_agent_ts ON tasks (agent, ts DESC);
                CREATE INDEX IF NOT EXISTS idx_tasks_provider_ts ON tasks (provider, ts DESC);
                CREATE INDEX IF NOT EXISTS idx_tasks_session ON tasks (session_id, ts DESC);
                CREATE INDEX IF NOT EXISTS idx_traces_ts ON traces (ts DESC);
                CREATE INDEX IF NOT EXISTS idx_traces_ws_ts ON traces (workspace, ts DESC);
                CREATE INDEX IF NOT EXISTS idx_traces_session ON traces (session_id, ts DESC);
                CREATE INDEX IF NOT EXISTS idx_sb_ts ON sandbox_logs (ts DESC);
                CREATE INDEX IF NOT EXISTS idx_sb_ws_ts ON sandbox_logs (workspace, ts DESC);
                CREATE INDEX IF NOT EXISTS idx_sb_session ON sandbox_logs (session_id, ts DESC);
                CREATE INDEX IF NOT EXISTS idx_conn_ts ON connector_calls (ts DESC);
                CREATE INDEX IF NOT EXISTS idx_conn_ws_ts ON connector_calls (workspace, ts DESC);
                CREATE INDEX IF NOT EXISTS idx_conn_app_ts ON connector_calls (connector, ts DESC);
                CREATE INDEX IF NOT EXISTS idx_conn_session ON connector_calls (session_id, ts DESC);
                CREATE INDEX IF NOT EXISTS idx_smeta_sid ON sessions_meta (session_id);
                CREATE INDEX IF NOT EXISTS idx_smeta_parent ON sessions_meta (parent_session_id);
                CREATE INDEX IF NOT EXISTS idx_ktasks_ws ON kanban_tasks (workspace);
                CREATE INDEX IF NOT EXISTS idx_ktask_sess_sid ON kanban_task_sessions (session_id);
                """
            )

    def mark_written(self) -> None:
        with self._lock:
            self._write_gen += 1
            self._query_cache.clear()

    def _cache_key(self) -> tuple[int, int, int]:
        try:
            row = self.conn.execute("PRAGMA data_version").fetchone()
            dv = int(row[0]) if row else 0
        except sqlite3.Error:
            dv = 0
        self.pricing._reload_if_changed()
        return (self._write_gen, dv, int(self.pricing._mtime_ns))

    def get_sync_watermark(self, source_key: str) -> Optional[dict[str, Any]]:
        with self._lock:
            row = self.conn.execute(
                "SELECT source_key, mtime_ns, size_bytes, max_ts, max_msg_id, updated_at FROM sync_watermarks WHERE source_key = ?",
                (source_key,),
            ).fetchone()
            return dict(row) if row is not None else None

    def set_sync_watermark(
        self,
        source_key: str,
        *,
        mtime_ns: int,
        size_bytes: int,
        max_ts: float = 0.0,
        max_msg_id: int = 0,
    ) -> None:
        with self._lock:
            self.conn.execute(
                """
                INSERT INTO sync_watermarks (source_key, mtime_ns, size_bytes, max_ts, max_msg_id, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(source_key) DO UPDATE SET
                  mtime_ns = excluded.mtime_ns,
                  size_bytes = excluded.size_bytes,
                  max_ts = MAX(sync_watermarks.max_ts, excluded.max_ts),
                  max_msg_id = MAX(sync_watermarks.max_msg_id, excluded.max_msg_id),
                  updated_at = excluded.updated_at
                """,
                (source_key, int(mtime_ns), int(size_bytes), float(max_ts), int(max_msg_id), _now_ms()),
            )

    def prune_old_records(self, retention_days: int = 90) -> dict[str, int]:
        """Prune old verbose logs (traces/sandbox/connectors) while keeping cost ledger tasks intact."""
        days = int(retention_days or 0)
        if days <= 0:
            return {"traces": 0, "sandbox": 0, "connectors": 0}
        cutoff = _now_ms() - days * 86_400_000
        with self._lock:
            c1 = self.conn.execute("DELETE FROM traces WHERE ts < ?", (cutoff,)).rowcount or 0
            c2 = self.conn.execute("DELETE FROM sandbox_logs WHERE ts < ?", (cutoff,)).rowcount or 0
            c3 = self.conn.execute("DELETE FROM connector_calls WHERE ts < ?", (cutoff,)).rowcount or 0
            if c1 or c2 or c3:
                self._write_gen += 1
                self._query_cache.clear()
        return {"traces": c1, "sandbox": c2, "connectors": c3}

    def close(self) -> None:
        with self._lock:
            try:
                self.conn.close()
            except sqlite3.Error:
                pass

    def upsert_session_meta(self, meta: dict[str, Any]) -> None:
        agent = str(meta.get("agent") or "hermes:default").lower()
        sid = str(meta.get("sessionId") or "").strip()
        if not sid:
            return
        key = f"{agent}::{sid}"
        project = str(meta.get("project") or "").strip()
        ws = project or normalize_workspace(
            meta.get("workspace") or meta.get("workspacePath") or "",
            meta.get("source") or agent,
        )
        with self._lock:
            self.conn.execute(
                """
                INSERT INTO sessions_meta (
                  session_key, agent, session_id, parent_session_id, workspace, workspace_path,
                  project_id, project, title, source, started_at, last_activity_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(session_key) DO UPDATE SET
                  parent_session_id = COALESCE(NULLIF(excluded.parent_session_id, ''), sessions_meta.parent_session_id),
                  workspace = excluded.workspace,
                  workspace_path = excluded.workspace_path,
                  project_id = COALESCE(NULLIF(excluded.project_id, ''), sessions_meta.project_id),
                  project = excluded.project,
                  title = COALESCE(NULLIF(excluded.title, ''), sessions_meta.title),
                  last_activity_at = MAX(sessions_meta.last_activity_at, excluded.last_activity_at)
                """,
                (
                    key,
                    agent,
                    sid,
                    str(meta.get("parentSessionId") or ""),
                    ws,
                    str(meta.get("workspacePath") or ""),
                    str(meta.get("projectId") or ""),
                    project,
                    str(meta.get("title") or ""),
                    str(meta.get("source") or ""),
                    int(_safe_num(meta.get("startedAt"), 0)),
                    int(_safe_num(meta.get("lastActivityAt"), 0)),
                ),
            )

    def upsert_hermes_project(self, p: dict[str, Any]) -> None:
        import json as _json

        key = canonicalize_project_key(p.get("projectKey") or p.get("slug") or p.get("name") or "")
        if not key:
            return
        with self._lock:
            self.conn.execute(
                """
                INSERT INTO hermes_projects (
                  project_key, display_name, primary_path, board_slugs, project_ids,
                  folders, profiles, archived, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(project_key) DO UPDATE SET
                  display_name = COALESCE(NULLIF(excluded.display_name, ''), hermes_projects.display_name),
                  primary_path = COALESCE(NULLIF(excluded.primary_path, ''), hermes_projects.primary_path),
                  board_slugs = excluded.board_slugs,
                  project_ids = excluded.project_ids,
                  folders = excluded.folders,
                  profiles = excluded.profiles,
                  archived = excluded.archived,
                  updated_at = excluded.updated_at
                """,
                (
                    key,
                    str(p.get("displayName") or p.get("name") or key),
                    str(p.get("primaryPath") or ""),
                    _json.dumps(p.get("boardSlugs") or []),
                    _json.dumps(p.get("projectIds") or []),
                    _json.dumps(p.get("folders") or []),
                    _json.dumps(p.get("profiles") or []),
                    1 if p.get("archived") else 0,
                    _now_ms(),
                ),
            )

    def upsert_kanban_task(self, t: dict[str, Any]) -> None:
        with self._lock:
            self.conn.execute(
                """
                INSERT OR REPLACE INTO kanban_tasks (
                  board, task_id, workspace, title, status, assignee, workflow_template_id,
                  session_id, workspace_path, created_at, started_at, completed_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    t["board"],
                    t["taskId"],
                    t["workspace"],
                    t["title"],
                    t.get("status") or "todo",
                    t.get("assignee") or "",
                    t.get("workflowTemplateId") or "",
                    t.get("sessionId") or "",
                    t.get("workspacePath") or "",
                    int(_safe_num(t.get("createdAt"), 0)),
                    int(_safe_num(t.get("startedAt"), 0)),
                    int(_safe_num(t.get("completedAt"), 0)),
                ),
            )

    def upsert_kanban_link(self, board: str, parent_id: str, child_id: str) -> None:
        if not parent_id or not child_id or parent_id == child_id:
            return
        with self._lock:
            self.conn.execute(
                "INSERT OR IGNORE INTO kanban_task_links (board, parent_id, child_id) VALUES (?, ?, ?)",
                (board, parent_id, child_id),
            )

    def upsert_kanban_task_session(self, r: dict[str, Any]) -> None:
        if not r.get("sessionId"):
            return
        with self._lock:
            self.conn.execute(
                """
                INSERT OR REPLACE INTO kanban_task_sessions (
                  board, task_id, run_id, profile, step_key, session_id, status, started_at, ended_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    r["board"],
                    r["taskId"],
                    int(_safe_num(r.get("runId"), 0)),
                    str(r.get("profile") or "default").lower(),
                    str(r.get("stepKey") or ""),
                    str(r["sessionId"]),
                    str(r.get("status") or ""),
                    int(_safe_num(r.get("startedAt"), 0)),
                    int(_safe_num(r.get("endedAt"), 0)),
                ),
            )

    def recalculate_all_costs(self) -> dict[str, Any]:
        started_at = _now_ms()
        with self._lock:
            rows = self.conn.execute(
                """
                SELECT id, ts, model, billing_provider, tokens,
                       input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, reasoning_tokens,
                       cost_usd, cache_savings_usd
                FROM tasks
                """
            ).fetchall()

            updates: list[tuple[str, float, float, str]] = []
            total_cost_usd = 0.0
            total_cache_savings_usd = 0.0
            unmatched_count = 0
            for r in rows:
                calc = self.pricing.calculate_cost(
                    model=r["model"],
                    ts=r["ts"],
                    billing_provider=r["billing_provider"] or "",
                    input_tokens=r["input_tokens"],
                    output_tokens=r["output_tokens"],
                    cache_read_tokens=r["cache_read_tokens"],
                    cache_write_tokens=r["cache_write_tokens"],
                    reasoning_tokens=r["reasoning_tokens"],
                    fallback_total_tokens=r["tokens"],
                )
                if calc["matched"]:
                    next_cost = calc["costUsd"]
                    next_savings = calc["cacheSavingsUsd"]
                else:
                    unmatched_count += 1
                    next_cost = float(r["cost_usd"] or 0.0)
                    next_savings = float(r["cache_savings_usd"] or 0.0)
                updates.append((calc["canonicalModel"], next_cost, next_savings, r["id"]))
                total_cost_usd += next_cost
                total_cache_savings_usd += next_savings

            self.conn.execute("BEGIN IMMEDIATE")
            try:
                self.conn.executemany(
                    "UPDATE tasks SET canonical_model = ?, cost_usd = ?, cache_savings_usd = ? WHERE id = ?",
                    updates,
                )
                self.conn.execute("COMMIT")
            except Exception:
                self.conn.execute("ROLLBACK")
                raise
            self._write_gen += 1
            self._query_cache.clear()

        return {
            "ok": True,
            "updated": len(updates),
            "unmatched": unmatched_count,
            "durationMs": _now_ms() - started_at,
            "totalCostUsd": round(total_cost_usd, 4),
            "totalCacheSavingsUsd": round(total_cache_savings_usd, 4),
        }

    def ingest_task(self, payload: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        p = payload or {}
        ts = int(_safe_num(p.get("ts"), 0)) or _now_ms()
        if p.get("id"):
            task_id = str(p["id"])
        else:
            # Globally unique across concurrent OS processes (profiles, CLI sessions, Kanban workers)
            task_id = f"t-{ts}-{uuid.uuid4().hex[:8]}"

        status = str(p.get("status") or "DONE").upper()
        agent = str(p.get("agent") or p.get("source") or "agent").lower()[:28]
        workspace_path = str(p.get("workspacePath") or p.get("workspace_path") or p.get("cwd") or "")
        if "project" in p and p.get("project") is not None:
            project = canonicalize_project_key(p.get("project"))
        else:
            project = extract_project_from_path(workspace_path)
        if project in NON_PROJECT_NAMES or project.startswith(("~", ".")):
            project = ""
        workspace = project or normalize_workspace(
            p.get("workspace") or workspace_path,
            p.get("channel") or agent,
        )
        session_id = str(p.get("sessionId") or p.get("session_id") or "")
        parent_session_id = str(p.get("parentSessionId") or p.get("parent_session_id") or "")
        model = str(p.get("model") or p.get("provider") or "unknown")
        billing_provider = str(p.get("billingProvider") or p.get("billing_provider") or "")
        provider = normalize_provider(p.get("provider") or model, billing_provider)
        channel = str(p.get("channel") or p.get("connector") or "cli").lower()
        connector = normalize_connector(p.get("connector") or p.get("channel"))
        title = str(p.get("title") or p.get("summary") or "Agent task execution")
        detail = str(p.get("detail") or p.get("subtitle") or "")
        lat_raw = p.get("latencyMs")
        if lat_raw is None and p.get("latencySec") is not None:
            lat_raw = _safe_num(p.get("latencySec"), 0.0) * 1000.0
        latency_ms = max(0, _safe_int(lat_raw, 0))
        tools_raw = p.get("toolsCount") if p.get("toolsCount") is not None else p.get("tools")
        tools_count = max(0, _safe_int(tools_raw, 1)) if tools_raw is not None else 1
        calls_raw = p.get("apiCalls") if p.get("apiCalls") is not None else p.get("api_calls")
        api_calls = max(1, _safe_int(calls_raw, 1)) if calls_raw is not None else 1

        input_tokens = max(0, _safe_int(p.get("inputTokens") if p.get("inputTokens") is not None else p.get("input_tokens"), 0))
        output_tokens = max(0, _safe_int(p.get("outputTokens") if p.get("outputTokens") is not None else p.get("output_tokens"), 0))
        cache_read_tokens = max(0, _safe_int(p.get("cacheReadTokens") if p.get("cacheReadTokens") is not None else p.get("cache_read_tokens"), 0))
        cache_write_tokens = max(0, _safe_int(p.get("cacheWriteTokens") if p.get("cacheWriteTokens") is not None else p.get("cache_write_tokens"), 0))
        reasoning_tokens = max(0, _safe_int(p.get("reasoningTokens") if p.get("reasoningTokens") is not None else p.get("reasoning_tokens"), 0))
        cache_tokens = max(
            cache_read_tokens + cache_write_tokens,
            _safe_int(p.get("cacheTokens") if p.get("cacheTokens") is not None else p.get("cache_tokens"), 0),
        )
        summed_tokens = input_tokens + output_tokens + cache_read_tokens + cache_write_tokens + reasoning_tokens
        tokens = max(summed_tokens, _safe_int(p.get("tokens"), 0))

        calc = self.pricing.calculate_cost(
            model=model,
            ts=ts,
            billing_provider=billing_provider,
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            cache_read_tokens=cache_read_tokens,
            cache_write_tokens=cache_write_tokens,
            reasoning_tokens=reasoning_tokens,
            fallback_total_tokens=tokens,
        )
        explicit_cost = _safe_num(p.get("costUsd") if p.get("costUsd") is not None else p.get("cost_usd"), 0.0)
        cost_usd = calc["costUsd"] if calc["matched"] else max(0.0, explicit_cost)
        cache_savings_usd = calc["cacheSavingsUsd"]
        canonical_model = calc["canonicalModel"]

        mode = str(p.get("mode") or ("ASK" if status == "ASK" else "SBOX" if status == "LOCK" else "AUTO")).upper()
        raw_kind = str(p.get("recordKind") or p.get("record_kind") or "").strip().lower()
        if raw_kind in ("main", "aux", "approval"):
            record_kind = raw_kind
        elif status == "ASK" or mode == "ASK":
            record_kind = "approval"
        elif title.startswith("[aux:"):
            record_kind = "aux"
        else:
            record_kind = "main"
        source = str(p.get("source") or "live")
        resolved_at = int(_safe_num(p.get("resolvedAt"), 0)) if p.get("resolvedAt") else None

        with self._lock:
            self.conn.execute(
                """
                INSERT INTO tasks (
                  id, ts, status, agent, workspace, workspace_path, project, session_id, parent_session_id,
                  provider, billing_provider, model, canonical_model, channel, connector, title, detail,
                  latency_ms, tools_count, api_calls, tokens,
                  input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, reasoning_tokens, cache_tokens,
                  cost_usd, cache_savings_usd, mode, record_kind, source, resolved_at
                ) VALUES (
                  ?, ?, ?, ?, ?, ?, ?, ?, ?,
                  ?, ?, ?, ?, ?, ?, ?, ?,
                  ?, ?, ?, ?,
                  ?, ?, ?, ?, ?, ?,
                  ?, ?, ?, ?, ?, ?
                )
                ON CONFLICT(id) DO UPDATE SET
                  ts = excluded.ts,
                  status = excluded.status,
                  agent = excluded.agent,
                  workspace = excluded.workspace,
                  workspace_path = excluded.workspace_path,
                  project = excluded.project,
                  session_id = excluded.session_id,
                  parent_session_id = excluded.parent_session_id,
                  provider = excluded.provider,
                  billing_provider = excluded.billing_provider,
                  model = excluded.model,
                  canonical_model = excluded.canonical_model,
                  channel = excluded.channel,
                  connector = excluded.connector,
                  title = excluded.title,
                  detail = excluded.detail,
                  latency_ms = excluded.latency_ms,
                  tools_count = excluded.tools_count,
                  api_calls = excluded.api_calls,
                  tokens = excluded.tokens,
                  input_tokens = excluded.input_tokens,
                  output_tokens = excluded.output_tokens,
                  cache_read_tokens = excluded.cache_read_tokens,
                  cache_write_tokens = excluded.cache_write_tokens,
                  reasoning_tokens = excluded.reasoning_tokens,
                  cache_tokens = excluded.cache_tokens,
                  cost_usd = excluded.cost_usd,
                  cache_savings_usd = excluded.cache_savings_usd,
                  mode = excluded.mode,
                  record_kind = excluded.record_kind,
                  source = excluded.source,
                  resolved_at = COALESCE(excluded.resolved_at, tasks.resolved_at)
                """,
                (
                    task_id, ts, status, agent, workspace, workspace_path, project, session_id, parent_session_id,
                    provider, billing_provider, model, canonical_model, channel, connector, title, detail,
                    latency_ms, tools_count, api_calls, tokens,
                    input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, reasoning_tokens, cache_tokens,
                    cost_usd, cache_savings_usd, mode, record_kind, source, resolved_at,
                ),
            )
            self._write_gen += 1
            self._query_cache.clear()

        return {
            "kind": "task",
            "id": task_id,
            "ts": ts,
            "status": status,
            "agent": agent,
            "workspace": workspace,
            "workspacePath": workspace_path,
            "project": project,
            "sessionId": session_id,
            "parentSessionId": parent_session_id,
            "provider": provider,
            "billingProvider": billing_provider,
            "model": model,
            "canonicalModel": canonical_model,
            "channel": channel,
            "connector": connector,
            "title": title,
            "detail": detail,
            "latencyMs": latency_ms,
            "toolsCount": tools_count,
            "apiCalls": api_calls,
            "tokens": tokens,
            "inputTokens": input_tokens,
            "outputTokens": output_tokens,
            "cacheReadTokens": cache_read_tokens,
            "cacheWriteTokens": cache_write_tokens,
            "reasoningTokens": reasoning_tokens,
            "cacheTokens": cache_tokens,
            "costUsd": cost_usd,
            "cacheSavingsUsd": cache_savings_usd,
            "mode": mode,
            "recordKind": record_kind,
            "source": source,
            "resolvedAt": resolved_at,
        }

    def ingest_trace(self, payload: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        p = payload or {}
        ts = int(_safe_num(p.get("ts"), 0)) or _now_ms()
        rec_id = str(p.get("id") or uuid.uuid4().hex[:12])
        agent = str(p.get("agent") or p.get("source") or "agent").lower()[:28]
        workspace = normalize_workspace(p.get("workspace") or p.get("cwd") or "", agent)
        session_id = str(p.get("sessionId") or p.get("session_id") or "")
        action = str(p.get("action") or p.get("verb") or "plan").lower()[:10]
        message = str(p.get("message") or p.get("detail") or "")
        level = str(p.get("level") or ("warn" if action == "lock" else "ask" if action == "ask" else "info"))
        source = str(p.get("source") or "live")

        with self._lock:
            self.conn.execute(
                """
                INSERT OR REPLACE INTO traces (id, ts, agent, workspace, session_id, action, message, level, source)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (rec_id, ts, agent, workspace, session_id, action, message, level, source),
            )
        return {
            "kind": "trace",
            "id": rec_id,
            "ts": ts,
            "agent": agent,
            "workspace": workspace,
            "sessionId": session_id,
            "action": action,
            "message": message,
            "level": level,
            "source": source,
        }

    def ingest_sandbox(self, payload: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        p = payload or {}
        ts = int(_safe_num(p.get("ts"), 0)) or _now_ms()
        rec_id = str(p.get("id") or uuid.uuid4().hex[:12])
        agent = str(p.get("agent") or p.get("source") or "agent").lower()[:28]
        workspace = normalize_workspace(p.get("workspace") or p.get("cwd") or "", agent)
        session_id = str(p.get("sessionId") or p.get("session_id") or "")
        command = str(p.get("command") or "").strip() or "echo ok"
        verdict = str(p.get("verdict") or p.get("status") or "OK").upper()
        reason = str(p.get("reason") or "")
        source = str(p.get("source") or "live")

        with self._lock:
            self.conn.execute(
                """
                INSERT OR REPLACE INTO sandbox_logs (id, ts, agent, workspace, session_id, command, verdict, reason, source)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (rec_id, ts, agent, workspace, session_id, command, verdict, reason, source),
            )
        return {
            "kind": "sandbox",
            "id": rec_id,
            "ts": ts,
            "agent": agent,
            "workspace": workspace,
            "sessionId": session_id,
            "command": command,
            "verdict": verdict,
            "reason": reason,
            "source": source,
        }

    def ingest_connector(self, payload: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        p = payload or {}
        ts = int(_safe_num(p.get("ts"), 0)) or _now_ms()
        rec_id = str(p.get("id") or uuid.uuid4().hex[:12])
        agent = str(p.get("agent") or p.get("source") or "agent").lower()[:28]
        workspace = normalize_workspace(p.get("workspace") or p.get("cwd") or "", agent)
        session_id = str(p.get("sessionId") or p.get("session_id") or "")
        connector = normalize_connector(p.get("connector") or p.get("app") or "")
        latency_ms = max(0, _safe_int(p.get("latencyMs"), 100)) if p.get("latencyMs") is not None else 100
        ok_int = 0 if p.get("ok") is False else 1
        cc_raw = p.get("callCount") if p.get("callCount") is not None else p.get("call_count")
        call_count = max(1, _safe_int(cc_raw, 1)) if cc_raw is not None else 1
        action = str(p.get("action") or "call")
        source = str(p.get("source") or "live")

        with self._lock:
            self.conn.execute(
                """
                INSERT OR REPLACE INTO connector_calls (
                  id, ts, agent, workspace, session_id, connector, latency_ms, ok, call_count, action, source
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (rec_id, ts, agent, workspace, session_id, connector, latency_ms, ok_int, call_count, action, source),
            )
        return {
            "kind": "connector",
            "id": rec_id,
            "ts": ts,
            "agent": agent,
            "workspace": workspace,
            "sessionId": session_id,
            "connector": connector,
            "latencyMs": latency_ms,
            "ok": bool(ok_int),
            "callCount": call_count,
            "action": action,
            "source": source,
        }

    def decide_approval(self, task_id: str, decision: str, note: str = "") -> Optional[dict[str, Any]]:
        with self._lock:
            existing = self.conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
            if existing is None:
                return None

            normalized = "deny" if str(decision or "").lower() == "deny" else "approve"
            now = _now_ms()
            next_status = "DONE" if normalized == "approve" else "LOCK"
            next_mode = "APPROVED" if normalized == "approve" else "DENIED"

            self.conn.execute(
                "UPDATE tasks SET status = ?, mode = ?, resolved_at = ? WHERE id = ?",
                (next_status, next_mode, now, task_id),
            )
            self._write_gen += 1
            self._query_cache.clear()
            self.ingest_trace(
                {
                    "ts": now,
                    "agent": existing["agent"],
                    "workspace": existing["workspace"],
                    "sessionId": existing["session_id"],
                    "action": "ok" if normalized == "approve" else "lock",
                    "message": f"{task_id} {'approved' if normalized == 'approve' else 'denied'}{f' ({note})' if note else ''}",
                    "level": "ok" if normalized == "approve" else "warn",
                    "source": "operator",
                }
            )
            updated = self.conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
            return self._format_task_row(updated)

    def expire_approval(self, task_id: str, outcome: str = "escalate", note: str = "") -> Optional[dict[str, Any]]:
        """Resolve a timed-out ASK task so no ghost pending approval stays stuck on screen."""
        with self._lock:
            existing = self.conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
            if existing is None:
                return None
            if existing["status"] != "ASK":
                return self._format_task_row(existing)

            out_norm = str(outcome or "escalate").lower()
            now = _now_ms()
            if out_norm == "allow":
                next_status, next_mode = "DONE", "TIMEOUT_ALLOW"
            elif out_norm == "block":
                next_status, next_mode = "LOCK", "TIMEOUT_BLOCK"
            else:
                next_status, next_mode = "TIMEOUT", "ESCALATED"

            self.conn.execute(
                "UPDATE tasks SET status = ?, mode = ?, resolved_at = ? WHERE id = ?",
                (next_status, next_mode, now, task_id),
            )
            self._write_gen += 1
            self._query_cache.clear()
            self.ingest_trace(
                {
                    "ts": now,
                    "agent": existing["agent"],
                    "workspace": existing["workspace"],
                    "sessionId": existing["session_id"],
                    "action": "lock" if out_norm == "block" else "ask",
                    "message": f"{task_id} approval timed out ({out_norm}){f' · {note}' if note else ''}",
                    "level": "warn",
                    "source": "hermes",
                }
            )
            updated = self.conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
            return self._format_task_row(updated)

    def wait_for_approval(self, task_id: str, timeout_ms: int = 25_000, poll_interval: float = 0.2) -> dict[str, Any]:
        """Cross-process approval wait using SQLite WAL polling."""
        deadline = time.monotonic() + max(0.2, timeout_ms / 1000.0)
        while True:
            with self._lock:
                row = self.conn.execute(
                    "SELECT status, resolved_at, ts FROM tasks WHERE id = ?",
                    (task_id,),
                ).fetchone()
            if row is not None and row["status"] != "ASK":
                return {
                    "taskId": task_id,
                    "decision": "deny" if row["status"] in ("DENIED", "LOCK") else "approve",
                    "resolvedAt": row["resolved_at"] or row["ts"],
                }
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                return {"taskId": task_id, "decision": "timeout", "resolvedAt": _now_ms()}
            time.sleep(min(poll_interval, remaining))

    @staticmethod
    def _format_task_row(r: Optional[sqlite3.Row]) -> Optional[dict[str, Any]]:
        if r is None:
            return None
        return {
            "id": r["id"],
            "ts": r["ts"],
            "status": r["status"],
            "agent": r["agent"],
            "workspace": r["workspace"],
            "workspacePath": r["workspace_path"] or "",
            "project": r["project"] or "",
            "sessionId": r["session_id"] or "",
            "parentSessionId": r["parent_session_id"] or "",
            "provider": r["provider"],
            "billingProvider": r["billing_provider"] or "",
            "model": r["model"],
            "canonicalModel": r["canonical_model"] or r["model"],
            "channel": r["channel"],
            "connector": r["connector"],
            "title": r["title"],
            "detail": r["detail"] or "",
            "latencyMs": r["latency_ms"],
            "toolsCount": r["tools_count"],
            "apiCalls": r["api_calls"] or 1,
            "tokens": r["tokens"],
            "inputTokens": r["input_tokens"] or 0,
            "outputTokens": r["output_tokens"] or 0,
            "cacheReadTokens": r["cache_read_tokens"] or 0,
            "cacheWriteTokens": r["cache_write_tokens"] or 0,
            "reasoningTokens": r["reasoning_tokens"] or 0,
            "cacheTokens": r["cache_tokens"] or 0,
            "costUsd": float(r["cost_usd"] or 0.0),
            "cacheSavingsUsd": float(r["cache_savings_usd"] or 0.0),
            "mode": r["mode"],
            "source": r["source"],
            "resolvedAt": r["resolved_at"] or None,
        }

    def _resolve_filters(self, raw_filters: Optional[dict[str, Any]] = None, default_range: str = "live") -> dict[str, Any]:
        rf = raw_filters or {}
        bounds_row = self.conn.execute("SELECT MIN(ts) AS minTs, MAX(ts) AS maxTs FROM tasks").fetchone()
        bounds = dict(bounds_row) if bounds_row else None
        tr = parse_time_range(rf.get("range") or default_range, rf.get("from"), rf.get("to"), bounds)
        return {
            "mode": tr["mode"],
            "range": tr["range"],
            "from": tr["from"],
            "to": tr["to"],
            "workspace": str(rf.get("workspace") or "").strip(),
            "agent": str(rf.get("agent") or "").strip(),
            "provider": str(rf.get("provider") or "").strip(),
            "model": str(rf.get("model") or "").strip(),
            "status": str(rf.get("status") or "").strip(),
            "q": str(rf.get("q") or "").strip(),
            "limit": min(200, max(10, _safe_int(rf.get("limit"), 40) if rf.get("limit") not in (None, "") else 40)),
            "offset": max(0, _safe_int(rf.get("offset"), 0) if rf.get("offset") not in (None, "") else 0),
        }

    @staticmethod
    def _build_where(filters: dict[str, Any], table: str) -> tuple[str, list[Any]]:
        clauses = ["ts >= ?", "ts <= ?"]
        params: list[Any] = [filters["from"], filters["to"]]

        if filters["workspace"]:
            if table == "tasks":
                clauses.append("(workspace = ? OR project = ?)")
                params.extend([filters["workspace"], filters["workspace"]])
            else:
                clauses.append("workspace = ?")
                params.append(filters["workspace"])
        if filters["agent"]:
            clauses.append("agent = ?")
            params.append(filters["agent"])

        if table == "tasks":
            if filters["provider"]:
                clauses.append("provider = ?")
                params.append(filters["provider"].upper())
            if filters["model"]:
                clauses.append("(model = ? OR canonical_model = ?)")
                params.extend([filters["model"], filters["model"]])
            if filters["status"]:
                clauses.append("status = ?")
                params.append(filters["status"].upper())
            if filters["q"]:
                like = f"%{filters['q']}%"
                clauses.append(
                    "(title LIKE ? OR detail LIKE ? OR model LIKE ? OR canonical_model LIKE ? OR workspace LIKE ? OR channel LIKE ? OR id LIKE ?)"
                )
                params.extend([like] * 7)
        elif table == "traces" and filters["q"]:
            like = f"%{filters['q']}%"
            clauses.append("(message LIKE ? OR action LIKE ? OR workspace LIKE ?)")
            params.extend([like] * 3)
        elif table == "sandbox_logs" and filters["q"]:
            like = f"%{filters['q']}%"
            clauses.append("(command LIKE ? OR verdict LIKE ? OR workspace LIKE ?)")
            params.extend([like] * 3)

        return " AND ".join(clauses), params

    def _build_session_cost_graph(self, filters: dict[str, Any]) -> dict[str, Any]:
        task_sql, task_params = self._build_where(filters, "tasks")
        sess_rows = self.conn.execute(
            f"""
            SELECT session_id, agent, workspace,
                   MAX(title) AS title,
                   MAX(channel) AS channel,
                   MIN(ts) AS firstTs,
                   MAX(ts) AS lastTs,
                   COALESCE(SUM(api_calls), 0) AS apiCalls,
                   COALESCE(SUM(tokens), 0) AS tokens,
                   COALESCE(SUM(input_tokens), 0) AS inputTokens,
                   COALESCE(SUM(output_tokens), 0) AS outputTokens,
                   COALESCE(SUM(cache_read_tokens), 0) AS cacheReadTokens,
                   COALESCE(SUM(cache_write_tokens), 0) AS cacheWriteTokens,
                   COALESCE(SUM(reasoning_tokens), 0) AS reasoningTokens,
                   COALESCE(SUM(cost_usd), 0) AS costUsd,
                   COALESCE(SUM(cache_savings_usd), 0) AS cacheSavingsUsd,
                   GROUP_CONCAT(DISTINCT canonical_model) AS models
            FROM tasks
            WHERE {task_sql} AND session_id != ''
            GROUP BY session_id, agent
            """,
            task_params,
        ).fetchall()

        by_session_id: dict[str, list[dict[str, Any]]] = {}
        for r in sess_rows:
            sid = r["session_id"]
            agent = str(r["agent"] or "")
            models_raw = str(r["models"] or "")
            by_session_id.setdefault(sid, []).append(
                {
                    "sessionId": sid,
                    "agent": agent,
                    "profile": agent[7:] if agent.startswith("hermes:") else agent,
                    "workspace": r["workspace"],
                    "title": r["title"],
                    "channel": r["channel"],
                    "firstTs": r["firstTs"],
                    "lastTs": r["lastTs"],
                    "apiCalls": int(r["apiCalls"] or 0),
                    "tokens": int(r["tokens"] or 0),
                    "inputTokens": int(r["inputTokens"] or 0),
                    "outputTokens": int(r["outputTokens"] or 0),
                    "cacheReadTokens": int(r["cacheReadTokens"] or 0),
                    "cacheWriteTokens": int(r["cacheWriteTokens"] or 0),
                    "reasoningTokens": int(r["reasoningTokens"] or 0),
                    "costUsd": float(r["costUsd"] or 0.0),
                    "cacheSavingsUsd": float(r["cacheSavingsUsd"] or 0.0),
                    "models": [m for m in models_raw.split(",") if m],
                }
            )

        children_by_parent: dict[str, set[str]] = {}
        meta_by_sid: dict[str, dict[str, Any]] = {}
        for m in self.conn.execute(
            "SELECT session_id, parent_session_id, workspace_path, title FROM sessions_meta"
        ).fetchall():
            meta_by_sid[m["session_id"]] = dict(m)
            if m["parent_session_id"]:
                children_by_parent.setdefault(m["parent_session_id"], set()).add(m["session_id"])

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
            "metaBySid": meta_by_sid,
            "collectSubtreeSids": collect_subtree_sids,
        }

    def _enrich_profile_rows(
        self,
        rows: list[sqlite3.Row],
        task_sql: str,
        task_params: list[Any],
    ) -> list[dict[str, Any]]:
        project_meta_map: dict[str, str] = {}
        try:
            for m in self.conn.execute("SELECT project_key, display_name FROM hermes_projects").fetchall():
                project_meta_map[m["project_key"]] = m["display_name"] or m["project_key"]
        except sqlite3.Error:
            pass

        top_model_by_agent: dict[str, str] = {}
        for r in self.conn.execute(
            f"""
            SELECT agent, COALESCE(NULLIF(canonical_model, ''), model) AS model, SUM(cost_usd) AS costUsd
            FROM tasks WHERE {task_sql}
            GROUP BY agent, COALESCE(NULLIF(canonical_model, ''), model)
            ORDER BY agent, costUsd DESC
            """,
            task_params,
        ).fetchall():
            if r["agent"] not in top_model_by_agent:
                top_model_by_agent[r["agent"]] = r["model"]

        top_projects_by_agent: dict[str, list[dict[str, Any]]] = {}
        for r in self.conn.execute(
            f"""
            SELECT agent, project, COALESCE(SUM(cost_usd), 0) AS costUsd, COALESCE(SUM(api_calls), 0) AS calls
            FROM tasks WHERE {task_sql} AND project != ''
            GROUP BY agent, project
            ORDER BY agent, costUsd DESC, calls DESC
            """,
            task_params,
        ).fetchall():
            lst = top_projects_by_agent.setdefault(r["agent"], [])
            if len(lst) < 3:
                lst.append(
                    {
                        "project": r["project"],
                        "displayName": project_meta_map.get(r["project"]) or r["project"],
                        "costUsd": round(float(r["costUsd"] or 0.0), 4),
                        "calls": int(r["calls"] or 0),
                    }
                )

        total_cost_usd = sum(float(r["costUsd"] or 0.0) for r in rows)
        out: list[dict[str, Any]] = []
        for r in rows:
            agent = str(r["agent"] or "default")
            profile = agent[7:] if agent.startswith("hermes:") else agent
            cost_usd = round(float(r["costUsd"] or 0.0), 4)
            tokens = int(r["tokens"] or 0)
            sessions = int(r["sessions"] or 0)
            out.append(
                {
                    "agent": agent,
                    "profile": profile,
                    "sessions": sessions,
                    "projectCount": int(r["projectCount"] or 0),
                    "apiCalls": int(r["apiCalls"] or 0),
                    "tokens": tokens,
                    "cachePct": round((int(r["cacheReadTokens"] or 0) / tokens) * 100) if tokens > 0 else 0,
                    "costUsd": cost_usd,
                    "sharePct": round((cost_usd / total_cost_usd) * 100.0, 1) if total_cost_usd > 0 else 0.0,
                    "cacheSavingsUsd": round(float(r["cacheSavingsUsd"] or 0.0), 4),
                    "projectCostUsd": round(float(r["projectCostUsd"] or 0.0), 4),
                    "generalCostUsd": round(float(r["generalCostUsd"] or 0.0), 4),
                    "avgCostPerSessionUsd": round(cost_usd / sessions, 4) if sessions > 0 else 0.0,
                    "topModel": top_model_by_agent.get(agent) or "-",
                    "topProjects": top_projects_by_agent.get(agent) or [],
                }
            )
        return out

    def get_cost_summary(self, raw_filters: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        with self._lock:
            filters = self._resolve_filters(raw_filters, "all")
            task_sql, task_params = self._build_where(filters, "tasks")
            span_ms = max(60_000, filters["to"] - filters["from"])
            bucket_count = 30
            bucket_ms = max(60_000, math.ceil(span_ms / bucket_count))

            totals = self.conn.execute(
                f"""
                SELECT
                  COUNT(*) AS records,
                  COUNT(DISTINCT NULLIF(session_id, '')) AS sessions,
                  COALESCE(SUM(api_calls), 0) AS apiCalls,
                  COALESCE(SUM(tokens), 0) AS totalTokens,
                  COALESCE(SUM(input_tokens), 0) AS inputTokens,
                  COALESCE(SUM(output_tokens), 0) AS outputTokens,
                  COALESCE(SUM(cache_read_tokens), 0) AS cacheReadTokens,
                  COALESCE(SUM(cache_write_tokens), 0) AS cacheWriteTokens,
                  COALESCE(SUM(reasoning_tokens), 0) AS reasoningTokens,
                  COALESCE(SUM(cost_usd), 0) AS totalCostUsd,
                  COALESCE(SUM(cache_savings_usd), 0) AS totalCacheSavingsUsd,
                  SUM(CASE WHEN cost_usd > 0 THEN tokens ELSE 0 END) AS pricedTokens
                FROM tasks WHERE {task_sql}
                """,
                task_params,
            ).fetchone()

            series = [
                {"ts": filters["from"] + i * bucket_ms, "costUsd": 0.0, "cacheSavingsUsd": 0.0, "tokens": 0, "apiCalls": 0}
                for i in range(bucket_count)
            ]
            for r in self.conn.execute(
                f"""
                SELECT CAST((ts - ?) / ? AS INTEGER) AS bidx,
                       COALESCE(SUM(cost_usd), 0) AS costUsd,
                       COALESCE(SUM(cache_savings_usd), 0) AS savingsUsd,
                       COALESCE(SUM(tokens), 0) AS tokens,
                       COALESCE(SUM(api_calls), 0) AS calls
                FROM tasks WHERE {task_sql}
                GROUP BY bidx
                """,
                [filters["from"], bucket_ms, *task_params],
            ).fetchall():
                idx = max(0, min(bucket_count - 1, int(r["bidx"] or 0)))
                series[idx]["costUsd"] = round(float(r["costUsd"] or 0.0), 4)
                series[idx]["cacheSavingsUsd"] = round(float(r["savingsUsd"] or 0.0), 4)
                series[idx]["tokens"] = int(r["tokens"] or 0)
                series[idx]["apiCalls"] = int(r["calls"] or 0)

            by_model = [
                {
                    "model": r["model"],
                    "provider": r["provider"],
                    "apiCalls": int(r["apiCalls"] or 0),
                    "tokens": int(r["tokens"] or 0),
                    "inputTokens": int(r["inputTokens"] or 0),
                    "outputTokens": int(r["outputTokens"] or 0),
                    "cacheReadTokens": int(r["cacheReadTokens"] or 0),
                    "costUsd": round(float(r["costUsd"] or 0.0), 4),
                    "cacheSavingsUsd": round(float(r["cacheSavingsUsd"] or 0.0), 4),
                }
                for r in self.conn.execute(
                    f"""
                    SELECT COALESCE(NULLIF(canonical_model, ''), model) AS model,
                           provider,
                           COALESCE(SUM(api_calls), 0) AS apiCalls,
                           COALESCE(SUM(tokens), 0) AS tokens,
                           COALESCE(SUM(input_tokens), 0) AS inputTokens,
                           COALESCE(SUM(output_tokens + reasoning_tokens), 0) AS outputTokens,
                           COALESCE(SUM(cache_read_tokens), 0) AS cacheReadTokens,
                           COALESCE(SUM(cost_usd), 0) AS costUsd,
                           COALESCE(SUM(cache_savings_usd), 0) AS cacheSavingsUsd
                    FROM tasks WHERE {task_sql}
                    GROUP BY COALESCE(NULLIF(canonical_model, ''), model), provider
                    ORDER BY costUsd DESC, tokens DESC
                    """,
                    task_params,
                ).fetchall()
            ]

            by_agent_rows = self.conn.execute(
                f"""
                SELECT agent,
                       COUNT(DISTINCT NULLIF(session_id, '')) AS sessions,
                       COUNT(DISTINCT NULLIF(project, '')) AS projectCount,
                       COALESCE(SUM(api_calls), 0) AS apiCalls,
                       COALESCE(SUM(tokens), 0) AS tokens,
                       COALESCE(SUM(cache_read_tokens), 0) AS cacheReadTokens,
                       COALESCE(SUM(cost_usd), 0) AS costUsd,
                       COALESCE(SUM(cache_savings_usd), 0) AS cacheSavingsUsd,
                       COALESCE(SUM(CASE WHEN project != '' THEN cost_usd ELSE 0 END), 0) AS projectCostUsd,
                       COALESCE(SUM(CASE WHEN project = '' THEN cost_usd ELSE 0 END), 0) AS generalCostUsd
                FROM tasks WHERE {task_sql}
                GROUP BY agent
                ORDER BY costUsd DESC, tokens DESC
                """,
                task_params,
            ).fetchall()
            by_agent = self._enrich_profile_rows(by_agent_rows, task_sql, task_params)

            total_cost_usd = round(float((totals["totalCostUsd"] if totals else 0) or 0.0), 4)
            total_cache_savings_usd = round(float((totals["totalCacheSavingsUsd"] if totals else 0) or 0.0), 4)
            sessions = int((totals["sessions"] if totals else 0) or 0)
            days = max(1.0 / 24.0, span_ms / 86_400_000.0)
            total_tokens = int((totals["totalTokens"] if totals else 0) or 0)
            priced_tokens = int((totals["pricedTokens"] if totals else 0) or 0)
            priced_coverage_pct = round((priced_tokens / total_tokens) * 100.0, 1) if total_tokens > 0 else 100.0

            return {
                "filters": filters,
                "usdToCny": self.pricing.get_config()["usdToCny"],
                "totals": {
                    "totalCostUsd": total_cost_usd,
                    "totalCacheSavingsUsd": total_cache_savings_usd,
                    "avgCostPerSessionUsd": round(total_cost_usd / sessions, 4) if sessions > 0 else 0.0,
                    "dailyBurnUsd": round(total_cost_usd / days, 4),
                    "sessions": sessions,
                    "apiCalls": int((totals["apiCalls"] if totals else 0) or 0),
                    "totalTokens": total_tokens,
                    "inputTokens": int((totals["inputTokens"] if totals else 0) or 0),
                    "outputTokens": int((totals["outputTokens"] if totals else 0) or 0),
                    "cacheReadTokens": int((totals["cacheReadTokens"] if totals else 0) or 0),
                    "cacheWriteTokens": int((totals["cacheWriteTokens"] if totals else 0) or 0),
                    "reasoningTokens": int((totals["reasoningTokens"] if totals else 0) or 0),
                    "pricedCoveragePct": priced_coverage_pct,
                },
                "series": series,
                "byModel": by_model,
                "byAgent": by_agent,
            }

    def get_project_costs(self, raw_filters: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        with self._lock:
            filters = self._resolve_filters(raw_filters, "all")
            task_sql, task_params = self._build_where(filters, "tasks")

            rows = self.conn.execute(
                f"""
                SELECT project,
                       COUNT(DISTINCT NULLIF(session_id, '')) AS sessions,
                       GROUP_CONCAT(DISTINCT agent) AS agents,
                       COALESCE(SUM(api_calls), 0) AS apiCalls,
                       COALESCE(SUM(tokens), 0) AS tokens,
                       COALESCE(SUM(cache_read_tokens), 0) AS cacheReadTokens,
                       COALESCE(SUM(cost_usd), 0) AS costUsd,
                       COALESCE(SUM(cache_savings_usd), 0) AS cacheSavingsUsd,
                       MIN(ts) AS firstTs,
                       MAX(ts) AS lastTs
                FROM tasks
                WHERE {task_sql} AND project != ''
                GROUP BY project
                ORDER BY costUsd DESC, tokens DESC
                """,
                task_params,
            ).fetchall()

            unassigned = self.conn.execute(
                f"""
                SELECT COUNT(DISTINCT NULLIF(session_id, '')) AS sessions,
                       COALESCE(SUM(api_calls), 0) AS apiCalls,
                       COALESCE(SUM(tokens), 0) AS tokens,
                       COALESCE(SUM(cost_usd), 0) AS costUsd
                FROM tasks
                WHERE {task_sql} AND project = ''
                """,
                task_params,
            ).fetchone()

            project_meta_map: dict[str, dict[str, Any]] = {}
            try:
                for m in self.conn.execute(
                    "SELECT project_key, display_name, primary_path FROM hermes_projects"
                ).fetchall():
                    project_meta_map[m["project_key"]] = dict(m)
            except sqlite3.Error:
                pass

            top_model_by_proj: dict[str, str] = {}
            for r in self.conn.execute(
                f"""
                SELECT project, COALESCE(NULLIF(canonical_model, ''), model) AS model, SUM(cost_usd) AS costUsd
                FROM tasks
                WHERE {task_sql} AND project != ''
                GROUP BY project, COALESCE(NULLIF(canonical_model, ''), model)
                ORDER BY project, costUsd DESC
                """,
                task_params,
            ).fetchall():
                if r["project"] not in top_model_by_proj:
                    top_model_by_proj[r["project"]] = r["model"]

            kanban_data = self.get_kanban_chain_costs(raw_filters)
            kb_by_proj: dict[str, dict[str, Any]] = {}
            for c in kanban_data["chains"]:
                p_key = canonicalize_project_key(c.get("workspace") or c.get("board"))
                cur = kb_by_proj.setdefault(p_key, {"taskCount": 0, "chainCount": 0, "kanbanCostUsd": 0.0})
                cur["chainCount"] += 1
                cur["taskCount"] += 1 + int(c.get("childCount") or 0)
                cur["kanbanCostUsd"] += float(c.get("chainCostUsd") or 0.0)

            total_cost_usd = sum(float(r["costUsd"] or 0.0) for r in rows)
            projects: list[dict[str, Any]] = []
            for r in rows:
                p_key = r["project"]
                meta = project_meta_map.get(p_key) or {}
                cost_usd = round(float(r["costUsd"] or 0.0), 4)
                kb = kb_by_proj.get(p_key) or {"taskCount": 0, "chainCount": 0, "kanbanCostUsd": 0.0}
                kanban_cost_usd = round(min(cost_usd, float(kb["kanbanCostUsd"])), 4)
                direct_cost_usd = round(max(0.0, cost_usd - kanban_cost_usd), 4)
                profiles = sorted(
                    {
                        a[7:] if a.startswith("hermes:") else a
                        for a in str(r["agents"] or "").split(",")
                        if a
                    }
                )
                tokens = int(r["tokens"] or 0)
                projects.append(
                    {
                        "project": p_key,
                        "workspace": p_key,
                        "displayName": meta.get("display_name") or p_key,
                        "primaryPath": meta.get("primary_path") or "",
                        "profiles": profiles,
                        "profileCount": len(profiles),
                        "sessions": int(r["sessions"] or 0),
                        "apiCalls": int(r["apiCalls"] or 0),
                        "tokens": tokens,
                        "cachePct": round((int(r["cacheReadTokens"] or 0) / tokens) * 100) if tokens > 0 else 0,
                        "costUsd": cost_usd,
                        "sharePct": round((cost_usd / total_cost_usd) * 100.0, 1) if total_cost_usd > 0 else 0.0,
                        "cacheSavingsUsd": round(float(r["cacheSavingsUsd"] or 0.0), 4),
                        "kanbanChains": kb["chainCount"],
                        "kanbanTasks": kb["taskCount"],
                        "kanbanCostUsd": kanban_cost_usd,
                        "directCostUsd": direct_cost_usd,
                        "topModel": top_model_by_proj.get(p_key) or "-",
                        "firstTs": r["firstTs"],
                        "lastTs": r["lastTs"],
                    }
                )

            return {
                "filters": filters,
                "usdToCny": self.pricing.get_config()["usdToCny"],
                "totalCostUsd": round(total_cost_usd, 4),
                "unassignedCostUsd": round(float((unassigned["costUsd"] if unassigned else 0) or 0.0), 4),
                "unassignedSessions": int((unassigned["sessions"] if unassigned else 0) or 0),
                "unassignedApiCalls": int((unassigned["apiCalls"] if unassigned else 0) or 0),
                "projects": projects,
            }

    def get_profile_costs(self, raw_filters: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        with self._lock:
            filters = self._resolve_filters(raw_filters, "all")
            task_sql, task_params = self._build_where(filters, "tasks")

            rows = self.conn.execute(
                f"""
                SELECT agent,
                       COUNT(DISTINCT NULLIF(session_id, '')) AS sessions,
                       COUNT(DISTINCT NULLIF(project, '')) AS projectCount,
                       COALESCE(SUM(api_calls), 0) AS apiCalls,
                       COALESCE(SUM(tokens), 0) AS tokens,
                       COALESCE(SUM(cache_read_tokens), 0) AS cacheReadTokens,
                       COALESCE(SUM(cost_usd), 0) AS costUsd,
                       COALESCE(SUM(cache_savings_usd), 0) AS cacheSavingsUsd,
                       COALESCE(SUM(CASE WHEN project != '' THEN cost_usd ELSE 0 END), 0) AS projectCostUsd,
                       COALESCE(SUM(CASE WHEN project = '' THEN cost_usd ELSE 0 END), 0) AS generalCostUsd
                FROM tasks WHERE {task_sql}
                GROUP BY agent
                ORDER BY costUsd DESC, tokens DESC
                """,
                task_params,
            ).fetchall()

            profiles = self._enrich_profile_rows(rows, task_sql, task_params)
            total_cost_usd = sum(p["costUsd"] for p in profiles)

            return {
                "filters": filters,
                "usdToCny": self.pricing.get_config()["usdToCny"],
                "totalCostUsd": round(total_cost_usd, 4),
                "profiles": profiles,
            }

    def get_kanban_chain_costs(self, raw_filters: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        with self._lock:
            filters = self._resolve_filters(raw_filters, "all")
            ck = self._cache_key()
            if filters["range"] == "all":
                time_bucket: tuple[Any, ...] = ("all", 0)
            elif filters["range"] == "custom":
                time_bucket = ("custom", filters["from"], filters["to"])
            else:
                time_bucket = (filters["range"], int(time.monotonic() // 2))
            cache_name = (
                f"kanban_chains:{time_bucket}:{filters['workspace']}:{filters['agent']}:"
                f"{filters['provider']}:{filters['model']}:{filters['status']}:{filters['q']}"
            )
            cached = self._query_cache.get(cache_name)
            if cached and cached[0] == ck:
                return cached[1]

            graph = self._build_session_cost_graph(filters)

            if filters["workspace"]:
                k_tasks = self.conn.execute(
                    "SELECT * FROM kanban_tasks WHERE workspace = ?",
                    (filters["workspace"],),
                ).fetchall()
            else:
                k_tasks = self.conn.execute("SELECT * FROM kanban_tasks").fetchall()

            if not k_tasks:
                empty_result = {
                    "filters": filters,
                    "usdToCny": self.pricing.get_config()["usdToCny"],
                    "totalChainCostUsd": 0.0,
                    "totalChainCacheSavingsUsd": 0.0,
                    "totalChainSessions": 0,
                    "matchedChains": 0,
                    "chains": [],
                }
                if len(self._query_cache) >= 32:
                    self._query_cache.clear()
                self._query_cache[cache_name] = (ck, empty_result)
                return empty_result

            k_links = self.conn.execute("SELECT board, parent_id, child_id FROM kanban_task_links").fetchall()
            k_runs = self.conn.execute(
                "SELECT board, task_id, run_id, profile, step_key, session_id, status FROM kanban_task_sessions"
            ).fetchall()

            task_map: dict[tuple[str, str], dict[str, Any]] = {}
            for t in k_tasks:
                td = dict(t)
                td["seedSessions"] = {t["session_id"]} if t["session_id"] else set()
                td["runs"] = []
                td["children"] = []
                td["parents"] = []
                task_map[(t["board"], t["task_id"])] = td

            for r in k_runs:
                t = task_map.get((r["board"], r["task_id"]))
                if t is None:
                    continue
                if r["session_id"]:
                    t["seedSessions"].add(r["session_id"])
                t["runs"].append(dict(r))

            for sid, meta in graph["metaBySid"].items():
                wp = str(meta.get("workspace_path") or "").replace("\\", "/")
                m = _KANBAN_TASK_WS_RE.search(wp)
                if m:
                    t = task_map.get((m.group(1).lower(), m.group(2)))
                    if t is not None:
                        t["seedSessions"].add(sid)

            for l in k_links:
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
                        calls = max(1, round(e["apiCalls"] / div))
                        cost_usd += c
                        cache_savings_usd += sav
                        tokens += tok
                        api_calls += calls
                        by_role[e["profile"]] = round(by_role.get(e["profile"], 0.0) + c, 4)
                        m_len = max(1, len(e["models"]))
                        for m_name in e["models"]:
                            by_model[m_name] = round(by_model.get(m_name, 0.0) + c / m_len, 4)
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
                "chains": chains[:120],
            }
            if len(self._query_cache) >= 32:
                self._query_cache.clear()
            self._query_cache[cache_name] = (ck, result)
            return result

    def get_session_costs(self, raw_filters: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        with self._lock:
            filters = self._resolve_filters(raw_filters, "all")
            graph = self._build_session_cost_graph(filters)

            sid_to_kanban: dict[str, dict[str, Any]] = {}
            for r in self.conn.execute(
                "SELECT board, task_id, title, session_id FROM kanban_tasks WHERE session_id != ''"
            ).fetchall():
                sid_to_kanban[r["session_id"]] = {"board": r["board"], "taskId": r["task_id"], "title": r["title"]}
            for r in self.conn.execute(
                """
                SELECT s.board, s.task_id, s.session_id, t.title
                FROM kanban_task_sessions s
                LEFT JOIN kanban_tasks t ON t.board = s.board AND t.task_id = s.task_id
                """
            ).fetchall():
                if r["session_id"] not in sid_to_kanban:
                    sid_to_kanban[r["session_id"]] = {
                        "board": r["board"],
                        "taskId": r["task_id"],
                        "title": r["title"] or r["task_id"],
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

    def _project_display_map(self) -> dict[str, str]:
        out: dict[str, str] = {}
        try:
            for m in self.conn.execute("SELECT project_key, display_name FROM hermes_projects").fetchall():
                out[m["project_key"]] = m["display_name"] or m["project_key"]
        except sqlite3.Error:
            pass
        return out

    def get_facets(self, params: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        p = params or {}
        with self._lock:
            bounds_row = self.conn.execute("SELECT MIN(ts) AS minTs, MAX(ts) AS maxTs FROM tasks").fetchone()
            bounds = dict(bounds_row) if bounds_row else None
            tr = parse_time_range(p.get("range") or "all", p.get("from"), p.get("to"), bounds)
            display_map = self._project_display_map()

            workspaces = [
                {
                    **dict(r),
                    "displayName": display_map.get(r["value"]) or r["value"],
                }
                for r in self.conn.execute(
                    """
                    SELECT project AS value, COALESCE(SUM(api_calls), COUNT(*)) AS count,
                           SUM(tokens) AS tokens, SUM(cost_usd) AS costUsd
                    FROM tasks WHERE ts >= ? AND ts <= ? AND project != ''
                    GROUP BY project ORDER BY costUsd DESC, tokens DESC LIMIT 80
                    """,
                    (tr["from"], tr["to"]),
                ).fetchall()
            ]
            models = [
                dict(r)
                for r in self.conn.execute(
                    """
                    SELECT COALESCE(NULLIF(canonical_model, ''), model) AS value, provider,
                           COALESCE(SUM(api_calls), COUNT(*)) AS count,
                           SUM(tokens) AS tokens, SUM(cost_usd) AS costUsd
                    FROM tasks WHERE ts >= ? AND ts <= ?
                    GROUP BY COALESCE(NULLIF(canonical_model, ''), model), provider
                    ORDER BY costUsd DESC, tokens DESC LIMIT 80
                    """,
                    (tr["from"], tr["to"]),
                ).fetchall()
            ]
            providers = [
                dict(r)
                for r in self.conn.execute(
                    """
                    SELECT provider AS value, COALESCE(SUM(api_calls), COUNT(*)) AS count,
                           SUM(tokens) AS tokens, SUM(cost_usd) AS costUsd
                    FROM tasks WHERE ts >= ? AND ts <= ?
                    GROUP BY provider ORDER BY costUsd DESC, tokens DESC
                    """,
                    (tr["from"], tr["to"]),
                ).fetchall()
            ]
            agents = [
                dict(r)
                for r in self.conn.execute(
                    """
                    SELECT agent AS value, COALESCE(SUM(api_calls), COUNT(*)) AS count,
                           SUM(tokens) AS tokens, SUM(cost_usd) AS costUsd
                    FROM tasks WHERE ts >= ? AND ts <= ?
                    GROUP BY agent ORDER BY costUsd DESC, tokens DESC
                    """,
                    (tr["from"], tr["to"]),
                ).fetchall()
            ]
            db_total_row = self.conn.execute("SELECT COUNT(*) AS c FROM tasks").fetchone()
            db_total = int(db_total_row["c"]) if db_total_row else 0

            return {
                "range": tr,
                "dbTotalTasks": db_total,
                "dbMinTs": bounds.get("minTs") if bounds else None,
                "dbMaxTs": bounds.get("maxTs") if bounds else None,
                "workspaces": workspaces,
                "projects": workspaces,
                "models": models,
                "providers": providers,
                "agents": agents,
            }

    def get_session_detail(self, session_id: str) -> Optional[dict[str, Any]]:
        if not session_id:
            return None
        with self._lock:
            agg = self.conn.execute(
                """
                SELECT
                  COUNT(*) AS totalTaskRows,
                  COALESCE(SUM(api_calls), 0) AS totalApiCalls,
                  COALESCE(SUM(tokens), 0) AS totalTokens,
                  COALESCE(SUM(input_tokens), 0) AS totalInputTokens,
                  COALESCE(SUM(output_tokens), 0) AS totalOutputTokens,
                  COALESCE(SUM(cache_read_tokens), 0) AS totalCacheReadTokens,
                  COALESCE(SUM(cache_write_tokens), 0) AS totalCacheWriteTokens,
                  COALESCE(SUM(reasoning_tokens), 0) AS totalReasoningTokens,
                  COALESCE(SUM(cost_usd), 0) AS totalCostUsd,
                  COALESCE(SUM(cache_savings_usd), 0) AS totalCacheSavingsUsd
                FROM tasks WHERE session_id = ?
                """,
                (session_id,),
            ).fetchone()

            tasks = [
                self._format_task_row(r)
                for r in self.conn.execute(
                    "SELECT * FROM tasks WHERE session_id = ? ORDER BY ts DESC LIMIT 300",
                    (session_id,),
                ).fetchall()
            ]
            traces = [
                dict(r)
                for r in self.conn.execute(
                    "SELECT * FROM traces WHERE session_id = ? ORDER BY ts DESC LIMIT 120",
                    (session_id,),
                ).fetchall()
            ]
            sandbox_logs = [
                dict(r)
                for r in self.conn.execute(
                    "SELECT * FROM sandbox_logs WHERE session_id = ? ORDER BY ts DESC LIMIT 80",
                    (session_id,),
                ).fetchall()
            ]
            connector_calls = [
                dict(r)
                for r in self.conn.execute(
                    "SELECT * FROM connector_calls WHERE session_id = ? ORDER BY ts DESC LIMIT 150",
                    (session_id,),
                ).fetchall()
            ]

            return {
                "sessionId": session_id,
                "totalCostUsd": round(float((agg["totalCostUsd"] if agg else 0) or 0.0), 4),
                "totalCacheSavingsUsd": round(float((agg["totalCacheSavingsUsd"] if agg else 0) or 0.0), 4),
                "totalTaskRows": int((agg["totalTaskRows"] if agg else len(tasks)) or 0),
                "totalApiCalls": int((agg["totalApiCalls"] if agg else 0) or 0),
                "totalTokens": int((agg["totalTokens"] if agg else 0) or 0),
                "totalInputTokens": int((agg["totalInputTokens"] if agg else 0) or 0),
                "totalOutputTokens": int((agg["totalOutputTokens"] if agg else 0) or 0),
                "totalCacheReadTokens": int((agg["totalCacheReadTokens"] if agg else 0) or 0),
                "totalCacheWriteTokens": int((agg["totalCacheWriteTokens"] if agg else 0) or 0),
                "totalReasoningTokens": int((agg["totalReasoningTokens"] if agg else 0) or 0),
                "usdToCny": self.pricing.get_config()["usdToCny"],
                "tasks": tasks,
                "traces": traces,
                "sandboxLogs": sandbox_logs,
                "connectorCalls": connector_calls,
            }

    def query(self, raw_filters: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        now = _now_ms()
        with self._lock:
            filters = self._resolve_filters(raw_filters, "live")
            span_ms = max(60_000, filters["to"] - filters["from"])
            bucket_count = SERIES_POINTS
            bucket_ms = max(1000, math.ceil(span_ms / bucket_count))

            task_sql, task_params = self._build_where(filters, "tasks")
            trace_sql, trace_params = self._build_where(filters, "traces")
            sb_sql, sb_params = self._build_where(filters, "sandbox_logs")
            conn_sql, conn_params = self._build_where(filters, "connector_calls")

            agg = self.conn.execute(
                f"""
                SELECT
                  COUNT(*) AS recordCount,
                  COUNT(DISTINCT NULLIF(session_id, '')) AS activeSessions,
                  COALESCE(SUM(api_calls), 0) AS totalTasks,
                  COALESCE(SUM(CASE WHEN status IN ('DONE', 'SENT') THEN api_calls ELSE 0 END), 0) AS completedTasks,
                  COALESCE(SUM(CASE WHEN status = 'ASK' OR mode = 'ASK' THEN 1 ELSE 0 END), 0) AS askedCount,
                  COALESCE(SUM(CASE WHEN status = 'LOCK' OR mode = 'DENIED' THEN 1 ELSE 0 END), 0) AS deniedOrLocked,
                  COALESCE(SUM(tokens), 0) AS totalTokens,
                  COALESCE(SUM(input_tokens), 0) AS inputTokens,
                  COALESCE(SUM(output_tokens), 0) AS outputTokens,
                  COALESCE(SUM(cache_read_tokens), 0) AS cacheReadTokens,
                  COALESCE(SUM(cache_write_tokens), 0) AS cacheWriteTokens,
                  COALESCE(SUM(reasoning_tokens), 0) AS reasoningTokens,
                  COALESCE(SUM(cache_tokens), 0) AS totalCacheTokens,
                  COALESCE(SUM(tools_count), 0) AS totalTools,
                  COALESCE(SUM(cost_usd), 0) AS totalCostUsd,
                  COALESCE(SUM(cache_savings_usd), 0) AS totalCacheSavingsUsd,
                  COALESCE(AVG(NULLIF(latency_ms, 0)), 0) AS avgLatencyMs
                FROM tasks WHERE {task_sql}
                """,
                task_params,
            ).fetchone()

            sb_agg = self.conn.execute(
                f"""
                SELECT COUNT(*) AS totalSb,
                       SUM(CASE WHEN verdict = 'BLOCKED' THEN 1 ELSE 0 END) AS blockedCount
                FROM sandbox_logs WHERE {sb_sql}
                """,
                sb_params,
            ).fetchone()

            active_sessions = int((agg["activeSessions"] if agg else 0) or 0)
            total_tasks = int((agg["totalTasks"] if agg else 0) or 0)
            completed_tasks = int((agg["completedTasks"] if agg else 0) or 0)
            asked_count = int((agg["askedCount"] if agg else 0) or 0)
            denied_or_locked = int((agg["deniedOrLocked"] if agg else 0) or 0)
            total_tokens = int((agg["totalTokens"] if agg else 0) or 0)
            input_tokens = int((agg["inputTokens"] if agg else 0) or 0)
            output_tokens = int((agg["outputTokens"] if agg else 0) or 0)
            cache_read_tokens = int((agg["cacheReadTokens"] if agg else 0) or 0)
            cache_write_tokens = int((agg["cacheWriteTokens"] if agg else 0) or 0)
            reasoning_tokens = int((agg["reasoningTokens"] if agg else 0) or 0)
            total_cache_tokens = int((agg["totalCacheTokens"] if agg else 0) or 0)
            total_tools = int((agg["totalTools"] if agg else 0) or 0)
            total_cost_usd = round(float((agg["totalCostUsd"] if agg else 0) or 0.0), 4)
            total_cache_savings_usd = round(float((agg["totalCacheSavingsUsd"] if agg else 0) or 0.0), 4)
            avg_latency_ms = round(float((agg["avgLatencyMs"] if agg else 0) or 0.0))
            blocked_sandbox = int((sb_agg["blockedCount"] if sb_agg else 0) or 0)

            series = [
                {
                    "ts": filters["from"] + i * bucket_ms,
                    "tasks": 0,
                    "asked": 0,
                    "blocked": 0,
                    "costUsd": 0.0,
                    "tokens": {p: 0 for p in PROVIDERS},
                }
                for i in range(bucket_count)
            ]

            for r in self.conn.execute(
                f"""
                SELECT CAST((ts - ?) / ? AS INTEGER) AS bidx,
                       provider,
                       COALESCE(SUM(api_calls), 0) AS cnt,
                       SUM(CASE WHEN status = 'ASK' OR mode = 'ASK' THEN 1 ELSE 0 END) AS asked,
                       SUM(CASE WHEN status = 'LOCK' THEN 1 ELSE 0 END) AS locked,
                       COALESCE(SUM(tokens), 0) AS tok,
                       COALESCE(SUM(cost_usd), 0) AS costUsd
                FROM tasks WHERE {task_sql}
                GROUP BY bidx, provider
                """,
                [filters["from"], bucket_ms, *task_params],
            ).fetchall():
                idx = max(0, min(bucket_count - 1, int(r["bidx"] or 0)))
                b = series[idx]
                b["tasks"] += int(r["cnt"] or 0)
                b["asked"] += int(r["asked"] or 0)
                b["blocked"] += int(r["locked"] or 0)
                b["costUsd"] = round(b["costUsd"] + float(r["costUsd"] or 0.0), 4)
                p_name = r["provider"] if r["provider"] in PROVIDERS else "OTHER"
                b["tokens"][p_name] += int(r["tok"] or 0)

            for r in self.conn.execute(
                f"""
                SELECT CAST((ts - ?) / ? AS INTEGER) AS bidx, COUNT(*) AS blk
                FROM sandbox_logs WHERE {sb_sql} AND verdict = 'BLOCKED'
                GROUP BY bidx
                """,
                [filters["from"], bucket_ms, *sb_params],
            ).fetchall():
                idx = max(0, min(bucket_count - 1, int(r["bidx"] or 0)))
                series[idx]["blocked"] += int(r["blk"] or 0)

            prov_totals = {p: 0 for p in PROVIDERS}
            prov_costs = {p: 0.0 for p in PROVIDERS}
            for r in self.conn.execute(
                f"SELECT provider, COALESCE(SUM(tokens), 0) AS tok, COALESCE(SUM(cost_usd), 0) AS costUsd FROM tasks WHERE {task_sql} GROUP BY provider",
                task_params,
            ).fetchall():
                p_name = r["provider"] if r["provider"] in PROVIDERS else "OTHER"
                prov_totals[p_name] += int(r["tok"] or 0)
                prov_costs[p_name] += float(r["costUsd"] or 0.0)

            sum_prov_tokens = sum(prov_totals.values())
            span_minutes = max(1.0, span_ms / 60_000.0)
            provider_mix = [
                {
                    "name": name,
                    "tokens": prov_totals[name],
                    "costUsd": round(prov_costs[name], 4),
                    "pct": round((prov_totals[name] / sum_prov_tokens) * 100) if sum_prov_tokens > 0 else 0,
                    "tokensPerMin": round(prov_totals[name] / span_minutes),
                    "spark": [b["tokens"][name] for b in series[-24:]],
                }
                for name in PROVIDERS
            ]

            conn_totals_rows = self.conn.execute(
                f"""
                SELECT connector, COALESCE(SUM(call_count), 0) AS calls, COALESCE(AVG(NULLIF(latency_ms, 0)), 0) AS avgLat
                FROM connector_calls WHERE {conn_sql}
                GROUP BY connector ORDER BY calls DESC
                """,
                conn_params,
            ).fetchall()

            conn_stat_map: dict[str, dict[str, float]] = {}
            total_conn_calls = 0
            weighted_lat_sum = 0.0
            for r in conn_totals_rows:
                c = int(r["calls"] or 0)
                lat = float(r["avgLat"] or 0.0)
                conn_stat_map[r["connector"]] = {"calls": c, "avgLat": lat}
                total_conn_calls += c
                weighted_lat_sum += c * lat

            top_connectors = [r["connector"] for r in conn_totals_rows[:7]]
            for default_c in DEFAULT_CONNECTORS:
                if len(top_connectors) >= 7:
                    break
                if default_c not in top_connectors:
                    top_connectors.append(default_c)

            heat_bucket_ms = max(1000, math.ceil(span_ms / HEATMAP_COLS))
            heat_grid: dict[str, list[int]] = {name: [0] * HEATMAP_COLS for name in top_connectors}
            for r in self.conn.execute(
                f"""
                SELECT connector, CAST((ts - ?) / ? AS INTEGER) AS hidx, COALESCE(SUM(call_count), 0) AS c
                FROM connector_calls WHERE {conn_sql}
                GROUP BY connector, hidx
                """,
                [filters["from"], heat_bucket_ms, *conn_params],
            ).fetchall():
                if r["connector"] not in heat_grid:
                    continue
                idx = max(0, min(HEATMAP_COLS - 1, int(r["hidx"] or 0)))
                heat_grid[r["connector"]][idx] += int(r["c"] or 0)

            heatmap_rows = [
                {
                    "name": name,
                    "calls": int(conn_stat_map.get(name, {}).get("calls", 0)),
                    "avgLatencyMs": round(conn_stat_map.get(name, {}).get("avgLat", 0.0)),
                    "cells": heat_grid[name],
                }
                for name in top_connectors
            ]

            tasks = [
                self._format_task_row(r)
                for r in self.conn.execute(
                    f"SELECT * FROM tasks WHERE {task_sql} ORDER BY ts DESC LIMIT ? OFFSET ?",
                    [*task_params, filters["limit"], filters["offset"]],
                ).fetchall()
            ]
            ask_cutoff = now - PENDING_APPROVAL_TTL_MS
            pending_approvals = [
                self._format_task_row(r)
                for r in self.conn.execute(
                    "SELECT * FROM tasks WHERE status = 'ASK' AND ts >= ? ORDER BY ts DESC LIMIT 8",
                    (ask_cutoff,),
                ).fetchall()
            ]
            traces = [
                dict(r)
                for r in self.conn.execute(
                    f"SELECT * FROM traces WHERE {trace_sql} ORDER BY ts DESC LIMIT 30",
                    trace_params,
                ).fetchall()
            ]
            sandbox_logs = [
                dict(r)
                for r in self.conn.execute(
                    f"SELECT * FROM sandbox_logs WHERE {sb_sql} ORDER BY ts DESC LIMIT 20",
                    sb_params,
                ).fetchall()
            ]

            channel_rows = self.conn.execute(
                f"""
                SELECT COALESCE(NULLIF(channel, ''), 'unknown') AS name,
                       COALESCE(SUM(api_calls), 0) AS calls,
                       COALESCE(SUM(tokens), 0) AS tokens,
                       COALESCE(SUM(cost_usd), 0) AS costUsd
                FROM tasks WHERE {task_sql}
                GROUP BY COALESCE(NULLIF(channel, ''), 'unknown')
                ORDER BY calls DESC, costUsd DESC LIMIT 6
                """,
                task_params,
            ).fetchall()

            display_map = self._project_display_map()
            ws_rows = self.conn.execute(
                f"""
                SELECT project AS name,
                       COUNT(DISTINCT NULLIF(session_id, '')) AS sessions,
                       COALESCE(SUM(api_calls), 0) AS calls,
                       COALESCE(SUM(tokens), 0) AS tokens,
                       COALESCE(SUM(cost_usd), 0) AS costUsd
                FROM tasks WHERE {task_sql} AND project != ''
                GROUP BY project ORDER BY costUsd DESC, calls DESC LIMIT 5
                """,
                task_params,
            ).fetchall()

            top_model_rows = self.conn.execute(
                f"""
                SELECT COALESCE(NULLIF(canonical_model, ''), model) AS name,
                       provider,
                       COALESCE(SUM(api_calls), 0) AS calls,
                       COALESCE(SUM(tokens), 0) AS tokens,
                       COALESCE(SUM(cost_usd), 0) AS costUsd
                FROM tasks WHERE {task_sql}
                GROUP BY COALESCE(NULLIF(canonical_model, ''), model), provider
                ORDER BY costUsd DESC, tokens DESC LIMIT 4
                """,
                task_params,
            ).fetchall()

        span_hours = max(1.0 / 60.0, span_ms / 3_600_000.0)
        tasks_per_hour = round(total_tasks / span_hours)
        recent_tasks_per_min = round(total_tasks / span_minutes, 1)
        denom = max(1, total_tasks)
        auto_rate = 100.0 if total_tasks == 0 else round(((total_tasks - asked_count) / denom) * 100.0, 1)
        ask_rate = 0.0 if total_tasks == 0 else round((asked_count / denom) * 100.0, 1)
        approved_pct = (
            100.0
            if total_tasks == 0
            else max(0.0, min(100.0, round(((total_tasks - denied_or_locked) / denom) * 100.0, 2)))
        )
        z_risk = (
            0.08
            if total_tasks == 0
            else round(min(0.99, (asked_count * 0.14 + blocked_sandbox * 0.25) / max(1.0, total_tasks * 0.45)), 2)
        )
        hours_saved = round(((completed_tasks * 18) + (total_tools * 12)) / 3600.0, 2)

        prompt_total_tokens = input_tokens + cache_read_tokens + cache_write_tokens
        if prompt_total_tokens > 0:
            cache_hit_pct = round((cache_read_tokens / prompt_total_tokens) * 100.0, 1)
        elif total_tokens > 0 and total_cache_tokens > 0:
            cache_hit_pct = round((total_cache_tokens / total_tokens) * 100.0, 1)
        else:
            cache_hit_pct = 0.0

        tools_per_call = round((total_tools + total_conn_calls) / total_tasks, 1) if total_tasks > 0 else 0.0
        avg_cost_per_call_usd = round(total_cost_usd / total_tasks, 4) if total_tasks > 0 else 0.0
        avg_cost_per_session_usd = round(total_cost_usd / active_sessions, 4) if active_sessions > 0 else 0.0
        effective_usd_per_mtok = round((total_cost_usd / total_tokens) * 1_000_000.0, 3) if total_tokens > 0 else 0.0
        auto_passed = max(0, total_tasks - asked_count - denied_or_locked)

        funnel = {
            "activeSessions": active_sessions,
            "toolsPerCall": tools_per_call,
            "avgCostPerCallUsd": avg_cost_per_call_usd,
            "avgCostPerSessionUsd": avg_cost_per_session_usd,
            "effectiveUsdPerMTok": effective_usd_per_mtok,
            "channels": [
                {
                    "name": r["name"],
                    "calls": int(r["calls"] or 0),
                    "pct": round((int(r["calls"] or 0) / total_tasks) * 100) if total_tasks > 0 else 0,
                    "tokens": int(r["tokens"] or 0),
                    "costUsd": round(float(r["costUsd"] or 0.0), 4),
                }
                for r in channel_rows
            ],
            "topWorkspaces": [
                {
                    "name": r["name"],
                    "displayName": display_map.get(r["name"]) or r["name"],
                    "sessions": int(r["sessions"] or 0),
                    "calls": int(r["calls"] or 0),
                    "pct": round((float(r["costUsd"] or 0.0) / total_cost_usd) * 100)
                    if total_cost_usd > 0
                    else (round((int(r["calls"] or 0) / total_tasks) * 100) if total_tasks > 0 else 0),
                    "tokens": int(r["tokens"] or 0),
                    "costUsd": round(float(r["costUsd"] or 0.0), 4),
                }
                for r in ws_rows
            ],
            "topModels": [
                {
                    "name": r["name"],
                    "provider": r["provider"],
                    "calls": int(r["calls"] or 0),
                    "pct": round((float(r["costUsd"] or 0.0) / total_cost_usd) * 100)
                    if total_cost_usd > 0
                    else (round((int(r["tokens"] or 0) / total_tokens) * 100) if total_tokens > 0 else 0),
                    "tokens": int(r["tokens"] or 0),
                    "costUsd": round(float(r["costUsd"] or 0.0), 4),
                }
                for r in top_model_rows
            ],
            "stages": {
                "signals": total_tools + total_conn_calls + total_tasks,
                "apiCalls": total_tasks,
                "autoPassed": auto_passed,
                "asked": asked_count,
                "blocked": denied_or_locked + blocked_sandbox,
                "delivered": completed_tasks,
            },
            "tokens": {
                "total": total_tokens,
                "input": input_tokens,
                "cacheRead": cache_read_tokens,
                "cacheWrite": cache_write_tokens,
                "output": output_tokens,
                "reasoning": reasoning_tokens,
                "cacheHitPct": cache_hit_pct,
                "cacheSavingsUsd": total_cache_savings_usd,
            },
        }

        return {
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
                "totalCacheTokens": total_cache_tokens,
                "cacheHitPct": cache_hit_pct,
                "totalCostUsd": total_cost_usd,
                "totalCacheSavingsUsd": total_cache_savings_usd,
                "activeApps": len(conn_totals_rows),
                "totalConnectors": max(7, len(conn_totals_rows)),
                "approvedPct": approved_pct,
                "autoRate": auto_rate,
                "askRate": ask_rate,
                "askedCount": asked_count,
                "blockedSandbox": blocked_sandbox,
                "hoursSaved": hours_saved,
                "tasksPerHour": tasks_per_hour,
                "recentTasksPerMin": recent_tasks_per_min,
                "avgLatencyMs": avg_latency_ms,
                "zRisk": z_risk,
                "zone": "ASK ZONE" if z_risk >= 0.55 else "AUTO ZONE",
                "inboundItems": total_tools + total_conn_calls + total_tasks,
                "outboundDeliverables": completed_tasks,
                "connCallsPerMin": round(total_conn_calls / span_minutes, 1),
                "connAvgLatencyMs": round(weighted_lat_sum / total_conn_calls) if total_conn_calls > 0 else 0,
            },
            "funnel": funnel,
            "pendingApprovals": pending_approvals,
            "tasks": tasks,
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

    def get_live_pulse(self, session_id: str = "") -> dict[str, Any]:
        """Lightweight snapshot for the Hermes Desktop Statusbar Chip & Quick Popover."""
        now = _now_ms()
        lt = time.localtime(now / 1000.0)
        day_start_sec = time.mktime((lt.tm_year, lt.tm_mon, lt.tm_mday, 0, 0, 0, lt.tm_wday, lt.tm_yday, lt.tm_isdst))
        day_start_ms = int(day_start_sec * 1000)
        recent_start_ms = now - 15 * 60_000

        with self._lock:
            today_row = self.conn.execute(
                """
                SELECT
                  COUNT(DISTINCT NULLIF(session_id, '')) AS activeSessions,
                  COALESCE(SUM(api_calls), 0) AS apiCalls,
                  COALESCE(SUM(tokens), 0) AS tokens,
                  COALESCE(SUM(input_tokens), 0) AS inputTokens,
                  COALESCE(SUM(cache_read_tokens), 0) AS cacheReadTokens,
                  COALESCE(SUM(cache_write_tokens), 0) AS cacheWriteTokens,
                  COALESCE(SUM(cost_usd), 0) AS costUsd,
                  COALESCE(SUM(cache_savings_usd), 0) AS cacheSavingsUsd
                FROM tasks WHERE ts >= ?
                """,
                (day_start_ms,),
            ).fetchone()

            top_model_row = self.conn.execute(
                """
                SELECT COALESCE(NULLIF(canonical_model, ''), model) AS model
                FROM tasks WHERE ts >= ?
                GROUP BY COALESCE(NULLIF(canonical_model, ''), model)
                ORDER BY SUM(cost_usd) DESC, SUM(tokens) DESC
                LIMIT 1
                """,
                (day_start_ms,),
            ).fetchone()

            recent_row = self.conn.execute(
                """
                SELECT
                  COALESCE(SUM(api_calls), 0) AS totalCalls,
                  COALESCE(SUM(CASE WHEN status = 'ASK' OR mode = 'ASK' THEN 1 ELSE 0 END), 0) AS askedCount
                FROM tasks WHERE ts >= ?
                """,
                (recent_start_ms,),
            ).fetchone()

            recent_blk_row = self.conn.execute(
                "SELECT COUNT(*) AS blk FROM sandbox_logs WHERE ts >= ? AND verdict = 'BLOCKED'",
                (recent_start_ms,),
            ).fetchone()

            ask_cutoff = now - PENDING_APPROVAL_TTL_MS
            pending_rows = self.conn.execute(
                "SELECT * FROM tasks WHERE status = 'ASK' AND ts >= ? ORDER BY ts DESC LIMIT 5",
                (ask_cutoff,),
            ).fetchall()

            session_summary: Optional[dict[str, Any]] = None
            sid = str(session_id or "").strip()
            if sid:
                srow = self.conn.execute(
                    """
                    SELECT
                      COALESCE(SUM(api_calls), 0) AS apiCalls,
                      COALESCE(SUM(tokens), 0) AS tokens,
                      COALESCE(SUM(input_tokens), 0) AS inputTokens,
                      COALESCE(SUM(cache_read_tokens), 0) AS cacheReadTokens,
                      COALESCE(SUM(cache_write_tokens), 0) AS cacheWriteTokens,
                      COALESCE(SUM(cost_usd), 0) AS costUsd,
                      COALESCE(SUM(cache_savings_usd), 0) AS cacheSavingsUsd,
                      MAX(COALESCE(NULLIF(canonical_model, ''), model)) AS model
                    FROM tasks WHERE session_id = ?
                    """,
                    (sid,),
                ).fetchone()
                if srow and (int(srow["apiCalls"] or 0) > 0 or int(srow["tokens"] or 0) > 0):
                    s_in = int(srow["inputTokens"] or 0)
                    s_cr = int(srow["cacheReadTokens"] or 0)
                    s_cw = int(srow["cacheWriteTokens"] or 0)
                    s_prompt = s_in + s_cr + s_cw
                    session_summary = {
                        "sessionId": sid,
                        "apiCalls": int(srow["apiCalls"] or 0),
                        "tokens": int(srow["tokens"] or 0),
                        "costUsd": round(float(srow["costUsd"] or 0.0), 4),
                        "cacheSavingsUsd": round(float(srow["cacheSavingsUsd"] or 0.0), 4),
                        "cacheHitPct": round((s_cr / s_prompt) * 100.0, 1) if s_prompt > 0 else 0.0,
                        "model": str(srow["model"] or ""),
                    }

        t_in = int((today_row["inputTokens"] if today_row else 0) or 0)
        t_cr = int((today_row["cacheReadTokens"] if today_row else 0) or 0)
        t_cw = int((today_row["cacheWriteTokens"] if today_row else 0) or 0)
        t_prompt = t_in + t_cr + t_cw
        t_cache_pct = round((t_cr / t_prompt) * 100.0, 1) if t_prompt > 0 else 0.0

        r_calls = int((recent_row["totalCalls"] if recent_row else 0) or 0)
        r_asked = int((recent_row["askedCount"] if recent_row else 0) or 0)
        r_blk = int((recent_blk_row["blk"] if recent_blk_row else 0) or 0)
        z_risk = (
            0.08
            if r_calls == 0
            else round(min(0.99, (r_asked * 0.14 + r_blk * 0.25) / max(1.0, r_calls * 0.45)), 2)
        )

        pending_approvals = [
            {
                "id": r["id"],
                "title": r["title"],
                "workspace": r["workspace"],
                "agent": r["agent"],
                "model": r["canonical_model"] or r["model"],
                "sessionId": r["session_id"] or "",
                "ts": r["ts"],
            }
            for r in pending_rows
        ]

        return {
            "ok": True,
            "ts": now,
            "usdToCny": self.pricing.get_config()["usdToCny"],
            "today": {
                "costUsd": round(float((today_row["costUsd"] if today_row else 0) or 0.0), 4),
                "cacheSavingsUsd": round(float((today_row["cacheSavingsUsd"] if today_row else 0) or 0.0), 4),
                "tokens": int((today_row["tokens"] if today_row else 0) or 0),
                "apiCalls": int((today_row["apiCalls"] if today_row else 0) or 0),
                "cacheHitPct": t_cache_pct,
                "activeSessions": int((today_row["activeSessions"] if today_row else 0) or 0),
            },
            "session": session_summary,
            "pendingApprovals": pending_approvals,
            "topModel": str(top_model_row["model"]) if top_model_row and top_model_row["model"] else "",
            "zRisk": z_risk,
        }

    def get_kanban_card_badges(self) -> dict[str, Any]:
        """Compact per-card cost & cache map keyed by Kanban taskId (cached by DB data_version)."""
        with self._lock:
            ck = self._cache_key()
            cached = self._query_cache.get("kanban_badges")
            if cached and cached[0] == ck:
                return cached[1]

            chain_data = self.get_kanban_chain_costs({"range": "all"})
            tasks_map: dict[str, dict[str, Any]] = {}

            for chain in chain_data.get("chains") or []:
                root_id = str(chain.get("taskId") or "")
                if root_id:
                    tok = int(chain.get("tokens") or 0)
                    sav = float(chain.get("cacheSavingsUsd") or 0.0)
                    tasks_map[root_id] = {
                        "taskId": root_id,
                        "board": chain.get("board") or "",
                        "costUsd": round(float(chain.get("selfCostUsd") or 0.0), 4),
                        "chainCostUsd": round(float(chain.get("chainCostUsd") or 0.0), 4),
                        "cacheSavingsUsd": round(sav, 4),
                        "tokens": tok,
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
            self._query_cache["kanban_badges"] = (ck, result)
            return result

    def get_session_row_badges(self, limit: int = 200) -> dict[str, Any]:
        """Compact per-session cost map keyed by sessionId (cached by DB data_version)."""
        cap = max(20, min(500, int(limit or 200)))
        cache_name = f"session_badges:{cap}"
        now = _now_ms()
        ask_cutoff = now - PENDING_APPROVAL_TTL_MS
        with self._lock:
            ck = self._cache_key()
            cached = self._query_cache.get(cache_name)
            if cached and cached[0] == ck:
                return cached[1]

            rows = self.conn.execute(
                """
                SELECT
                  session_id,
                  COALESCE(SUM(api_calls), 0) AS apiCalls,
                  COALESCE(SUM(tokens), 0) AS tokens,
                  COALESCE(SUM(input_tokens), 0) AS inputTokens,
                  COALESCE(SUM(cache_read_tokens), 0) AS cacheReadTokens,
                  COALESCE(SUM(cache_write_tokens), 0) AS cacheWriteTokens,
                  COALESCE(SUM(cost_usd), 0) AS costUsd,
                  SUM(CASE WHEN status = 'ASK' AND ts >= ? THEN 1 ELSE 0 END) AS pendingAsk,
                  MAX(ts) AS lastTs
                FROM tasks
                WHERE session_id != ''
                GROUP BY session_id
                ORDER BY lastTs DESC
                LIMIT ?
                """,
                (ask_cutoff, cap),
            ).fetchall()

            sessions_map: dict[str, dict[str, Any]] = {}
            for r in rows:
                sid = str(r["session_id"] or "")
                if not sid:
                    continue
                p_tot = int(r["inputTokens"] or 0) + int(r["cacheReadTokens"] or 0) + int(r["cacheWriteTokens"] or 0)
                cache_pct = round((int(r["cacheReadTokens"] or 0) / p_tot) * 100.0) if p_tot > 0 else 0
                sessions_map[sid] = {
                    "costUsd": round(float(r["costUsd"] or 0.0), 4),
                    "tokens": int(r["tokens"] or 0),
                    "apiCalls": int(r["apiCalls"] or 0),
                    "cachePct": cache_pct,
                    "pendingAsk": int(r["pendingAsk"] or 0),
                }

            result = {
                "ok": True,
                "ts": now,
                "usdToCny": self.pricing.get_config()["usdToCny"],
                "count": len(sessions_map),
                "sessions": sessions_map,
            }
            self._query_cache[cache_name] = (ck, result)
            return result
