"""Lightweight cross-process runtime control plane for Hermes Agent Monitor.

Stores ONLY ephemeral/control-plane data that does NOT exist in Hermes's own
databases (``state.db``, ``projects.db``, ``kanban.db``):
  - ``approvals``: cross-process ``gate`` high-risk command approval requests & decisions
  - ``traces``: live Decision Trace ring buffer (hook events + operator decisions)
  - ``sandbox_logs``: live Command Guard audit records (``OK`` / ``SBOX`` / ``BLOCKED``)
  - ``live_latencies``: real hook-observed LLM & tool latencies (never fabricated)

Historical tokens, costs, models, providers, projects, sessions, and Kanban
chains are NEVER copied here; they are read directly from raw Hermes DBs.
"""
from __future__ import annotations

import sqlite3
import threading
import time
import uuid
from pathlib import Path
from typing import Any, Optional

from .paths import safe_float, safe_int

PENDING_APPROVAL_TTL_MS = 15 * 60_000
_MAX_TRACES = 4000
_MAX_SANDBOX_LOGS = 4000
_MAX_LATENCIES = 6000
_MAX_VALID_LATENCY_MS = 300_000  # 5-minute sanity ceiling for latency stats

CANONICAL_CONNECTORS: tuple[str, ...] = (
    "SHELL",
    "FILES",
    "GITHUB",
    "WEB",
    "MEMORY",
    "KANBAN",
    "DELEGATE",
    "VISION",
    "DESKTOP",
    "CANVAS",
    "CONDUIT",
    "MCP",
    "CHAT",
    "GCAL",
    "GMAIL",
    "DRIVE",
    "NOTION",
    "OTHER",
)

_CONNECTOR_EXACT: dict[str, str] = {
    "terminal": "SHELL",
    "bash": "SHELL",
    "execute_code": "SHELL",
    "shell": "SHELL",
    "run_command": "SHELL",
    "process": "SHELL",
    "process_manage": "SHELL",
    "read_file": "FILES",
    "write_file": "FILES",
    "patch": "FILES",
    "search_files": "FILES",
    "edit": "FILES",
    "edit_file": "FILES",
    "multi_edit": "FILES",
    "view_file": "FILES",
    "list_dir": "FILES",
    "glob": "FILES",
    "grep": "FILES",
    "find_by_name": "FILES",
    "web_search": "WEB",
    "web_extract": "WEB",
    "browser_exec": "WEB",
    "skill_view": "MEMORY",
    "session_search": "MEMORY",
    "memory": "MEMORY",
    "corkboard": "MEMORY",
    "vision_analyze": "VISION",
    "media_placeholder": "VISION",
    "work_progress": "KANBAN",
    "manage_task": "KANBAN",
    "update_steps": "KANBAN",
    "delegate_task": "DELEGATE",
    "message_agent": "DELEGATE",
    "computer_use": "DESKTOP",
    "desktop_preview": "DESKTOP",
    "desktop_project": "DESKTOP",
    "office_status": "DESKTOP",
    "canvas_draw": "CANVAS",
    "canvas_get": "CANVAS",
    "canvas_next": "CANVAS",
    "canvas_update": "CANVAS",
    "conduit_call_user": "CONDUIT",
    "conduit_notify": "CONDUIT",
    "conduit_show": "CONDUIT",
    "conduit_user_computer": "CONDUIT",
    "manage_connections": "MCP",
    "manage_catalog": "MCP",
    "clarify": "CHAT",
    "ask_question": "CHAT",
    "calendar": "GCAL",
    "cal": "GCAL",
    "mail": "GMAIL",
    "email": "GMAIL",
    "gh": "GITHUB",
    "git": "GITHUB",
    "docs": "DRIVE",
    "gdrive": "DRIVE",
}

_PLATFORM_CONNECTOR: dict[str, str] = {
    "cli": "SHELL",
    "tui": "SHELL",
    "shell": "SHELL",
    "local": "SHELL",
    "oneshot": "SHELL",
    "acp": "SHELL",
    "desktop": "DESKTOP",
    "gui": "DESKTOP",
    "kanban": "KANBAN",
    "subagent": "DELEGATE",
    "cron": "GCAL",
    "feishu": "CHAT",
    "lark": "CHAT",
    "weixin": "CHAT",
    "wechat": "CHAT",
    "slack": "CHAT",
    "telegram": "CHAT",
    "discord": "CHAT",
    "qqbot": "CHAT",
    "bot_room": "CHAT",
    "bot-room": "CHAT",
}


def _now_ms() -> int:
    return int(time.time() * 1000)


def _percentile(sorted_vals: list[int], pct: float) -> Optional[int]:
    if not sorted_vals:
        return None
    n = len(sorted_vals)
    if n == 1:
        return sorted_vals[0]
    pos = (n - 1) * pct
    lo = int(pos)
    hi = min(n - 1, lo + 1)
    frac = pos - lo
    return round(sorted_vals[lo] * (1.0 - frac) + sorted_vals[hi] * frac)


def classify_connector(tool_name: Any = "", platform: Any = "") -> str:
    """Single canonical bounded connector classifier shared by live hooks and raw message scans.

    Always returns a member of ``CANONICAL_CONNECTORS`` — never leaks raw tool names.
    """
    raw = str(tool_name or "").strip()
    t = raw.lower()
    if t:
        if t in _CONNECTOR_EXACT:
            return _CONNECTOR_EXACT[t]
        if t.startswith(("mcp_", "mcp.", "mcp:")):
            return "MCP"
        if "conduit" in t:
            return "CONDUIT"
        if "canvas" in t:
            return "CANVAS"
        if any(k in t for k in ("desktop_", "computer_use", "office_", "clipboard", "window")):
            return "DESKTOP"
        if any(k in t for k in ("slack", "feishu", "lark", "weixin", "wechat", "telegram", "discord", "qq", "clarify", "chat")):
            return "CHAT"
        if any(k in t for k in ("github", "git_", "pr_", "issue")):
            return "GITHUB"
        if any(k in t for k in ("kanban", "work_progress", "board", "manage_task")):
            return "KANBAN"
        if any(k in t for k in ("notion", "todo")):
            return "NOTION"
        if any(k in t for k in ("gmail", "email", "mail")):
            return "GMAIL"
        if any(k in t for k in ("calendar", "gcal", "cron", "schedule")):
            return "GCAL"
        if any(k in t for k in ("drive", "docs", "sheet")):
            return "DRIVE"
        if any(k in t for k in ("memory", "session_search", "skill", "corkboard")):
            return "MEMORY"
        if any(k in t for k in ("file", "patch", "read", "write", "grep", "find", "edit", "diff", "glob")):
            return "FILES"
        if any(k in t for k in ("web_", "browser", "search", "fetch", "url", "http")):
            return "WEB"
        if any(k in t for k in ("delegate", "subagent", "spawn", "swarm", "agent")):
            return "DELEGATE"
        if any(k in t for k in ("vision", "image", "screenshot", "media")):
            return "VISION"
        if any(k in t for k in ("shell", "bash", "terminal", "exec", "command", "process")):
            return "SHELL"
        return "OTHER"

    plat = str(platform or "").strip().lower()
    if plat:
        if plat in _PLATFORM_CONNECTOR:
            return _PLATFORM_CONNECTOR[plat]
        return classify_connector(plat, "")
    return "SHELL"


_SCHEMA_VERSION = 4
_ABANDONED_ASK_TTL_MS = 24 * 3600_000
_VALID_APPROVAL_KINDS = frozenset({"gate", "native_mirror"})


def _escape_like(q: str) -> str:
    return q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


class RuntimeStateStore:
    """Tiny SQLite WAL control-plane store (``runtime.db``) for approvals & live runtime events."""

    def __init__(self, data_dir: str | Path) -> None:
        self.data_dir = Path(data_dir)
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.db_path = self.data_dir / "runtime.db"
        self._lock = threading.RLock()
        self._write_gen = 0
        self.conn = self._open_db()
        self._init_schema()

    def _open_db(self) -> sqlite3.Connection:
        conn = sqlite3.connect(
            str(self.db_path),
            timeout=5.0,
            isolation_level=None,
            check_same_thread=False,
        )
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode = WAL")
        conn.execute("PRAGMA synchronous = NORMAL")
        conn.execute("PRAGMA busy_timeout = 5000")
        conn.execute("PRAGMA temp_store = MEMORY")
        return conn

    def _init_schema(self) -> None:
        with self._lock:
            row = self.conn.execute("PRAGMA user_version").fetchone()
            cur_ver = int(row[0]) if row else 0
            if cur_ver >= _SCHEMA_VERSION:
                return
            self.conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS approvals (
                  id TEXT PRIMARY KEY,
                  ts INTEGER NOT NULL,
                  status TEXT NOT NULL DEFAULT 'ASK',
                  mode TEXT NOT NULL DEFAULT 'ASK',
                  kind TEXT NOT NULL DEFAULT 'gate',
                  profile TEXT NOT NULL DEFAULT 'default',
                  agent TEXT NOT NULL DEFAULT 'hermes:default',
                  workspace TEXT NOT NULL DEFAULT 'default',
                  workspace_path TEXT DEFAULT '',
                  project TEXT NOT NULL DEFAULT '',
                  session_id TEXT DEFAULT '',
                  provider TEXT NOT NULL DEFAULT 'OTHER',
                  model TEXT NOT NULL DEFAULT 'unknown',
                  channel TEXT NOT NULL DEFAULT 'shell',
                  title TEXT NOT NULL,
                  command TEXT NOT NULL DEFAULT '',
                  detail TEXT DEFAULT '',
                  source TEXT NOT NULL DEFAULT 'hermes',
                  resolved_at INTEGER
                );

                CREATE TABLE IF NOT EXISTS traces (
                  id TEXT PRIMARY KEY,
                  ts INTEGER NOT NULL,
                  agent TEXT NOT NULL DEFAULT 'hermes:default',
                  workspace TEXT NOT NULL DEFAULT 'default',
                  session_id TEXT DEFAULT '',
                  action TEXT NOT NULL,
                  message TEXT NOT NULL,
                  level TEXT NOT NULL DEFAULT 'info',
                  source TEXT NOT NULL DEFAULT 'hermes'
                );

                CREATE TABLE IF NOT EXISTS sandbox_logs (
                  id TEXT PRIMARY KEY,
                  ts INTEGER NOT NULL,
                  agent TEXT NOT NULL DEFAULT 'hermes:default',
                  workspace TEXT NOT NULL DEFAULT 'default',
                  session_id TEXT DEFAULT '',
                  command TEXT NOT NULL,
                  verdict TEXT NOT NULL,
                  reason TEXT DEFAULT '',
                  source TEXT NOT NULL DEFAULT 'hermes',
                  approval_id TEXT NOT NULL DEFAULT ''
                );

                CREATE TABLE IF NOT EXISTS live_latencies (
                  id TEXT PRIMARY KEY,
                  ts INTEGER NOT NULL,
                  kind TEXT NOT NULL,
                  agent TEXT NOT NULL DEFAULT 'hermes:default',
                  workspace TEXT NOT NULL DEFAULT 'default',
                  session_id TEXT DEFAULT '',
                  connector TEXT DEFAULT '',
                  tool_name TEXT DEFAULT '',
                  latency_ms INTEGER NOT NULL DEFAULT 0,
                  ok INTEGER NOT NULL DEFAULT 1
                );

                CREATE INDEX IF NOT EXISTS idx_approvals_status_ts ON approvals (status, ts DESC);
                CREATE INDEX IF NOT EXISTS idx_approvals_session ON approvals (session_id, ts DESC);
                CREATE INDEX IF NOT EXISTS idx_traces_ts ON traces (ts DESC);
                CREATE INDEX IF NOT EXISTS idx_sandbox_ts ON sandbox_logs (ts DESC);
                CREATE INDEX IF NOT EXISTS idx_sandbox_verdict_ts ON sandbox_logs (verdict, ts DESC);
                CREATE INDEX IF NOT EXISTS idx_lat_kind_ts ON live_latencies (kind, ts DESC);
                """
            )
            # Safe additive migration for pre-v4 runtime.db tables
            ap_cols = {c["name"] for c in self.conn.execute("PRAGMA table_info(approvals)").fetchall()}
            if "kind" not in ap_cols:
                self.conn.execute("ALTER TABLE approvals ADD COLUMN kind TEXT NOT NULL DEFAULT 'gate'")
            if "profile" not in ap_cols:
                self.conn.execute("ALTER TABLE approvals ADD COLUMN profile TEXT NOT NULL DEFAULT 'default'")
            if "command" not in ap_cols:
                self.conn.execute("ALTER TABLE approvals ADD COLUMN command TEXT NOT NULL DEFAULT ''")
            sb_cols = {c["name"] for c in self.conn.execute("PRAGMA table_info(sandbox_logs)").fetchall()}
            if "approval_id" not in sb_cols:
                self.conn.execute("ALTER TABLE sandbox_logs ADD COLUMN approval_id TEXT NOT NULL DEFAULT ''")
            self.conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_approvals_profile_status_ts ON approvals (profile, status, ts DESC)"
            )
            self.conn.execute(f"PRAGMA user_version = {_SCHEMA_VERSION}")

    def close(self) -> None:
        with self._lock:
            try:
                self.conn.close()
            except sqlite3.Error:
                pass

    def data_version(self) -> tuple[int, int]:
        with self._lock:
            try:
                row = self.conn.execute("PRAGMA data_version").fetchone()
                dv = int(row[0]) if row else 0
            except sqlite3.Error:
                dv = 0
            return (self._write_gen, dv)

    @staticmethod
    def _infer_profile_from_agent(agent: str) -> str:
        ag = str(agent or "").strip()
        if ag.lower().startswith("hermes:") and len(ag) > 7:
            return ag[7:].strip() or "default"
        return "default"

    @staticmethod
    def format_approval_row(r: Optional[sqlite3.Row]) -> Optional[dict[str, Any]]:
        if r is None:
            return None
        keys = set(r.keys())
        kind = str(r["kind"] or "gate") if "kind" in keys else "gate"
        if kind not in _VALID_APPROVAL_KINDS:
            kind = "gate"
        profile = str(r["profile"] or "").strip() if "profile" in keys else ""
        if not profile:
            profile = RuntimeStateStore._infer_profile_from_agent(r["agent"])
        command = str(r["command"] or "") if "command" in keys else ""
        is_mirror = kind != "gate"
        return {
            "id": r["id"],
            "ts": r["ts"],
            "status": r["status"],
            "mode": r["mode"],
            "kind": kind,
            "profile": profile,
            "actionable": (not is_mirror) and str(r["status"] or "").upper() == "ASK" and bool(command),
            "readOnlyMirror": is_mirror,
            "agent": r["agent"],
            "workspace": r["workspace"],
            "workspacePath": r["workspace_path"] or "",
            "project": r["project"] or "",
            "sessionId": r["session_id"] or "",
            "provider": r["provider"],
            "model": r["model"],
            "canonicalModel": r["model"],
            "channel": r["channel"],
            "connector": "SHELL",
            "title": r["title"],
            "command": command,
            "detail": r["detail"] or "",
            "latencyMs": 0,
            "toolsCount": 0,
            "apiCalls": 0,
            "tokens": 0,
            "inputTokens": 0,
            "outputTokens": 0,
            "cacheReadTokens": 0,
            "cacheWriteTokens": 0,
            "reasoningTokens": 0,
            "cacheTokens": 0,
            "costUsd": 0.0,
            "cacheSavingsUsd": 0.0,
            "recordKind": "approval",
            "source": r["source"],
            "resolvedAt": r["resolved_at"] or None,
        }

    def create_approval(self, payload: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        p = payload or {}
        ts = int(safe_float(p.get("ts"), 0)) or _now_ms()
        rec_id = str(p.get("id") or f"ask-{ts}-{uuid.uuid4().hex[:8]}")
        status = str(p.get("status") or "ASK").upper()
        mode = str(p.get("mode") or "ASK").upper()
        raw_kind = str(p.get("kind") or "gate").strip().lower()
        kind = raw_kind if raw_kind in _VALID_APPROVAL_KINDS else "gate"
        agent = str(p.get("agent") or "hermes:default").lower()[:128]
        profile = str(p.get("profile") or self._infer_profile_from_agent(agent)).strip()[:128] or "default"
        workspace = str(p.get("workspace") or "default")[:128]
        workspace_path = str(p.get("workspacePath") or p.get("workspace_path") or "")
        project = str(p.get("project") or "")
        session_id = str(p.get("sessionId") or p.get("session_id") or "")
        provider = str(p.get("provider") or "OTHER").upper()[:16]
        model = str(p.get("model") or "unknown")
        channel = str(p.get("channel") or "shell").lower()
        title = str(p.get("title") or "High-risk command approval")
        command = str(p.get("command") if p.get("command") is not None else "")
        detail = str(p.get("detail") or "")
        source = str(p.get("source") or "hermes")
        resolved_at = int(safe_float(p.get("resolvedAt"), 0)) if p.get("resolvedAt") else None

        with self._lock:
            self.conn.execute(
                """
                INSERT INTO approvals (
                  id, ts, status, mode, kind, profile, agent, workspace, workspace_path, project,
                  session_id, provider, model, channel, title, command, detail, source, resolved_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                  detail = excluded.detail
                WHERE approvals.status = 'ASK'
                """,
                (
                    rec_id, ts, status, mode, kind, profile, agent, workspace, workspace_path, project,
                    session_id, provider, model, channel, title, command, detail, source, resolved_at,
                ),
            )
            self._write_gen += 1
            row = self.conn.execute("SELECT * FROM approvals WHERE id = ?", (rec_id,)).fetchone()
            return self.format_approval_row(row) or {"id": rec_id, "status": status, "kind": kind}

    def decide_approval(
        self,
        task_id: str,
        decision: str,
        note: str = "",
        *,
        expected_profile: Optional[str] = None,
    ) -> Optional[dict[str, Any]]:
        normalized = str(decision or "").strip().lower()
        if normalized not in ("approve", "deny"):
            raise ValueError("decision must be 'approve' or 'deny'")
        now = _now_ms()
        next_status = "DONE" if normalized == "approve" else "LOCK"
        next_mode = "APPROVED" if normalized == "approve" else "DENIED"
        exp_prof = str(expected_profile or "").strip().lower()
        with self._lock:
            self.conn.execute("BEGIN IMMEDIATE")
            try:
                existing = self.conn.execute("SELECT * FROM approvals WHERE id = ?", (task_id,)).fetchone()
                if existing is None:
                    self.conn.execute("COMMIT")
                    return None
                row_prof = str(existing["profile"] or self._infer_profile_from_agent(existing["agent"])).strip().lower()
                if exp_prof and row_prof != exp_prof:
                    self.conn.execute("COMMIT")
                    return None
                if str(existing["kind"] or "gate") != "gate":
                    self.conn.execute("COMMIT")
                    mirror_fmt = self.format_approval_row(existing) or {"id": task_id, "status": existing["status"]}
                    return {**mirror_fmt, "readOnlyMirror": True}

                cur = self.conn.execute(
                    "UPDATE approvals SET status = ?, mode = ?, resolved_at = ? WHERE id = ? AND status = 'ASK' AND kind = 'gate'",
                    (next_status, next_mode, now, task_id),
                )
                row = self.conn.execute("SELECT * FROM approvals WHERE id = ?", (task_id,)).fetchone()
                if row is None:
                    self.conn.execute("COMMIT")
                    return None
                if cur.rowcount == 0:
                    self.conn.execute("COMMIT")
                    existing_fmt = self.format_approval_row(row) or {"id": task_id, "status": row["status"]}
                    return {**existing_fmt, "alreadyResolved": True}
                trace_id = f"tr-{now}-{uuid.uuid4().hex[:8]}"
                trace_msg = f"{task_id} {'approved' if normalized == 'approve' else 'denied'}{f' ({note})' if note else ''}"
                self.conn.execute(
                    """
                    INSERT OR REPLACE INTO traces (id, ts, agent, workspace, session_id, action, message, level, source)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        trace_id,
                        now,
                        row["agent"],
                        row["workspace"],
                        row["session_id"] or "",
                        "ok" if normalized == "approve" else "lock",
                        trace_msg,
                        "ok" if normalized == "approve" else "warn",
                        "operator",
                    ),
                )
                self.conn.execute("COMMIT")
            except Exception:
                if self.conn.in_transaction:
                    self.conn.execute("ROLLBACK")
                raise
            self._write_gen += 1
            return self.format_approval_row(row)

    def resolve_native_mirror(
        self,
        task_id: str,
        approved: bool,
        note: str = "",
    ) -> Optional[dict[str, Any]]:
        """Close a notification-only Hermes native approval mirror when Hermes reports the outcome."""
        now = _now_ms()
        next_status = "DONE" if approved else "LOCK"
        next_mode = "NATIVE_APPROVED" if approved else "NATIVE_DENIED"
        with self._lock:
            self.conn.execute("BEGIN IMMEDIATE")
            try:
                cur = self.conn.execute(
                    "UPDATE approvals SET status = ?, mode = ?, resolved_at = ? WHERE id = ? AND status = 'ASK' AND kind = 'native_mirror'",
                    (next_status, next_mode, now, task_id),
                )
                row = self.conn.execute("SELECT * FROM approvals WHERE id = ?", (task_id,)).fetchone()
                if row is None:
                    self.conn.execute("COMMIT")
                    return None
                if cur.rowcount == 0:
                    self.conn.execute("COMMIT")
                    existing_fmt = self.format_approval_row(row) or {"id": task_id, "status": row["status"]}
                    return {**existing_fmt, "alreadyResolved": True}
                trace_id = f"tr-{now}-{uuid.uuid4().hex[:8]}"
                trace_msg = f"{task_id} native approval {'approved' if approved else 'denied'}{f' ({note})' if note else ''}"
                self.conn.execute(
                    """
                    INSERT OR REPLACE INTO traces (id, ts, agent, workspace, session_id, action, message, level, source)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        trace_id,
                        now,
                        row["agent"],
                        row["workspace"],
                        row["session_id"] or "",
                        "ok" if approved else "lock",
                        trace_msg,
                        "ok" if approved else "warn",
                        "hermes",
                    ),
                )
                self.conn.execute("COMMIT")
            except Exception:
                if self.conn.in_transaction:
                    self.conn.execute("ROLLBACK")
                raise
            self._write_gen += 1
            return self.format_approval_row(row)

    def expire_approval(self, task_id: str, outcome: str = "escalate", note: str = "") -> Optional[dict[str, Any]]:
        out_norm = str(outcome or "escalate").lower()
        now = _now_ms()
        if out_norm == "allow":
            next_status, next_mode = "DONE", "TIMEOUT_ALLOW"
        elif out_norm == "block":
            next_status, next_mode = "LOCK", "TIMEOUT_BLOCK"
        else:
            next_status, next_mode = "TIMEOUT", "ESCALATED"
        with self._lock:
            self.conn.execute("BEGIN IMMEDIATE")
            try:
                cur = self.conn.execute(
                    "UPDATE approvals SET status = ?, mode = ?, resolved_at = ? WHERE id = ? AND status = 'ASK'",
                    (next_status, next_mode, now, task_id),
                )
                row = self.conn.execute("SELECT * FROM approvals WHERE id = ?", (task_id,)).fetchone()
                if row is None:
                    self.conn.execute("COMMIT")
                    return None
                if cur.rowcount == 0:
                    self.conn.execute("COMMIT")
                    existing_fmt = self.format_approval_row(row) or {"id": task_id, "status": row["status"]}
                    return {**existing_fmt, "alreadyResolved": True}
                trace_id = f"tr-{now}-{uuid.uuid4().hex[:8]}"
                trace_msg = f"{task_id} approval timed out ({out_norm}){f' · {note}' if note else ''}"
                self.conn.execute(
                    """
                    INSERT OR REPLACE INTO traces (id, ts, agent, workspace, session_id, action, message, level, source)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        trace_id,
                        now,
                        row["agent"],
                        row["workspace"],
                        row["session_id"] or "",
                        "lock" if out_norm == "block" else "ask",
                        trace_msg,
                        "warn",
                        "hermes",
                    ),
                )
                self.conn.execute("COMMIT")
            except Exception:
                if self.conn.in_transaction:
                    self.conn.execute("ROLLBACK")
                raise
            self._write_gen += 1
            return self.format_approval_row(row)

    def wait_for_approval(self, task_id: str, timeout_ms: int = 25_000, poll_interval: float = 0.2) -> dict[str, Any]:
        deadline = time.monotonic() + max(0.2, timeout_ms / 1000.0)
        while True:
            with self._lock:
                row = self.conn.execute(
                    "SELECT status, resolved_at, ts FROM approvals WHERE id = ?",
                    (task_id,),
                ).fetchone()
            if row is not None and row["status"] != "ASK":
                st = str(row["status"] or "").upper()
                if st in ("DENIED", "LOCK"):
                    dec = "deny"
                elif st in ("DONE", "APPROVED"):
                    dec = "approve"
                else:
                    dec = "timeout"
                return {
                    "taskId": task_id,
                    "decision": dec,
                    "resolvedAt": row["resolved_at"] or row["ts"],
                }
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                return {"taskId": task_id, "decision": "timeout", "resolvedAt": _now_ms()}
            time.sleep(min(poll_interval, remaining))

    def list_pending_approvals(self, limit: int = 8, *, profile: str = "") -> list[dict[str, Any]]:
        cutoff = _now_ms() - PENDING_APPROVAL_TTL_MS
        clauses = ["status = 'ASK'", "ts >= ?"]
        params: list[Any] = [cutoff]
        if profile:
            clauses.append("LOWER(profile) = LOWER(?)")
            params.append(profile)
        with self._lock:
            rows = self.conn.execute(
                f"SELECT * FROM approvals WHERE {' AND '.join(clauses)} ORDER BY (CASE WHEN kind = 'gate' THEN 1 ELSE 0 END) DESC, ts DESC LIMIT ?",
                [*params, limit],
            ).fetchall()
        return [r for r in (self.format_approval_row(row) for row in rows) if r is not None]

    def list_approvals_in_range(
        self,
        from_ms: int,
        to_ms: int,
        *,
        workspace: str = "",
        agent: str = "",
        profile: str = "",
        q: str = "",
    ) -> list[dict[str, Any]]:
        clauses = ["ts >= ?", "ts <= ?"]
        params: list[Any] = [from_ms, to_ms]
        if profile:
            clauses.append("LOWER(profile) = LOWER(?)")
            params.append(profile)
        if workspace:
            clauses.append("(LOWER(workspace) = LOWER(?) OR LOWER(project) = LOWER(?))")
            params.extend([workspace, workspace])
        if agent:
            clauses.append("agent = ?")
            params.append(agent)
        if q:
            like = f"%{_escape_like(q)}%"
            clauses.append(
                r"(title LIKE ? ESCAPE '\' OR command LIKE ? ESCAPE '\' OR detail LIKE ? ESCAPE '\' OR workspace LIKE ? ESCAPE '\')"
            )
            params.extend([like, like, like, like])
        with self._lock:
            rows = self.conn.execute(
                f"SELECT * FROM approvals WHERE {' AND '.join(clauses)} ORDER BY ts DESC LIMIT 200",
                params,
            ).fetchall()
        return [r for r in (self.format_approval_row(row) for row in rows) if r is not None]

    def pending_counts_by_session(self, *, profile: str = "") -> dict[str, int]:
        cutoff = _now_ms() - PENDING_APPROVAL_TTL_MS
        clauses = ["status = 'ASK'", "ts >= ?", "session_id != ''"]
        params: list[Any] = [cutoff]
        if profile:
            clauses.append("LOWER(profile) = LOWER(?)")
            params.append(profile)
        out: dict[str, int] = {}
        with self._lock:
            for r in self.conn.execute(
                f"SELECT session_id, COUNT(*) AS cnt FROM approvals WHERE {' AND '.join(clauses)} GROUP BY session_id",
                params,
            ).fetchall():
                out[str(r["session_id"])] = int(r["cnt"] or 0)
        return out

    def record_trace(self, payload: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        p = payload or {}
        ts = int(safe_float(p.get("ts"), 0)) or _now_ms()
        rec_id = str(p.get("id") or f"tr-{ts}-{uuid.uuid4().hex[:8]}")
        agent = str(p.get("agent") or "hermes:default").lower()[:128]
        workspace = str(p.get("workspace") or "default")[:128]
        session_id = str(p.get("sessionId") or p.get("session_id") or "")
        action = str(p.get("action") or p.get("verb") or "plan").lower()[:10]
        message = str(p.get("message") or p.get("detail") or "")
        level = str(p.get("level") or ("warn" if action == "lock" else "ask" if action == "ask" else "info"))
        source = str(p.get("source") or "hermes")

        with self._lock:
            self.conn.execute(
                """
                INSERT OR REPLACE INTO traces (id, ts, agent, workspace, session_id, action, message, level, source)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (rec_id, ts, agent, workspace, session_id, action, message, level, source),
            )
            self._write_gen += 1
        return {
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

    def record_sandbox(self, payload: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        p = payload or {}
        ts = int(safe_float(p.get("ts"), 0)) or _now_ms()
        rec_id = str(p.get("id") or f"sb-{ts}-{uuid.uuid4().hex[:8]}")
        agent = str(p.get("agent") or "hermes:default").lower()[:128]
        workspace = str(p.get("workspace") or "default")[:128]
        session_id = str(p.get("sessionId") or p.get("session_id") or "")
        command = str(p.get("command") or "").strip()
        if not command:
            return {}
        verdict = str(p.get("verdict") or p.get("status") or "OK").upper()
        reason = str(p.get("reason") or "")
        source = str(p.get("source") or "hermes")
        approval_id = str(p.get("approvalId") or p.get("approval_id") or "").strip()[:128]

        with self._lock:
            self.conn.execute(
                """
                INSERT OR REPLACE INTO sandbox_logs (id, ts, agent, workspace, session_id, command, verdict, reason, source, approval_id)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (rec_id, ts, agent, workspace, session_id, command, verdict, reason, source, approval_id),
            )
            self._write_gen += 1
        return {
            "id": rec_id,
            "ts": ts,
            "agent": agent,
            "workspace": workspace,
            "sessionId": session_id,
            "command": command,
            "verdict": verdict,
            "reason": reason,
            "source": source,
            "approvalId": approval_id,
        }

    def record_latency(self, payload: Optional[dict[str, Any]] = None) -> None:
        p = payload or {}
        latency_ms = max(0, safe_int(p.get("latencyMs"), 0))
        if latency_ms <= 0:
            return
        ts = int(safe_float(p.get("ts"), 0)) or _now_ms()
        rec_id = f"lat-{ts}-{uuid.uuid4().hex[:8]}"
        kind = "tool" if str(p.get("kind") or "").lower() == "tool" else "api"
        agent = str(p.get("agent") or "hermes:default").lower()[:128]
        workspace = str(p.get("workspace") or "default")[:128]
        session_id = str(p.get("sessionId") or p.get("session_id") or "")
        connector = str(p.get("connector") or "")[:12]
        tool_name = str(p.get("toolName") or "")[:64]
        ok_int = 0 if p.get("ok") is False else 1
        with self._lock:
            self.conn.execute(
                """
                INSERT INTO live_latencies (id, ts, kind, agent, workspace, session_id, connector, tool_name, latency_ms, ok)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (rec_id, ts, kind, agent, workspace, session_id, connector, tool_name, latency_ms, ok_int),
            )
            self._write_gen += 1

    def query_traces(
        self,
        from_ms: int,
        to_ms: int,
        *,
        workspace: str = "",
        agent: str = "",
        q: str = "",
        limit: int = 30,
    ) -> list[dict[str, Any]]:
        clauses = ["ts >= ?", "ts <= ?"]
        params: list[Any] = [from_ms, to_ms]
        if workspace:
            clauses.append("LOWER(workspace) = LOWER(?)")
            params.append(workspace)
        if agent:
            clauses.append("agent = ?")
            params.append(agent)
        if q:
            like = f"%{_escape_like(q)}%"
            clauses.append(r"(message LIKE ? ESCAPE '\' OR action LIKE ? ESCAPE '\' OR workspace LIKE ? ESCAPE '\')")
            params.extend([like, like, like])
        with self._lock:
            rows = self.conn.execute(
                f"SELECT * FROM traces WHERE {' AND '.join(clauses)} ORDER BY ts DESC LIMIT ?",
                [*params, limit],
            ).fetchall()
        return [dict(r) for r in rows]

    def query_sandbox_logs(
        self,
        from_ms: int,
        to_ms: int,
        *,
        workspace: str = "",
        agent: str = "",
        q: str = "",
        limit: int = 20,
    ) -> tuple[list[dict[str, Any]], int, list[tuple[int, int]]]:
        """Return (recent_rows, blocked_count, blocked_timestamps) in the window."""
        clauses = ["ts >= ?", "ts <= ?"]
        params: list[Any] = [from_ms, to_ms]
        if workspace:
            clauses.append("LOWER(workspace) = LOWER(?)")
            params.append(workspace)
        if agent:
            clauses.append("agent = ?")
            params.append(agent)
        if q:
            like = f"%{_escape_like(q)}%"
            clauses.append(r"(command LIKE ? ESCAPE '\' OR verdict LIKE ? ESCAPE '\' OR workspace LIKE ? ESCAPE '\')")
            params.extend([like, like, like])
        where_sql = " AND ".join(clauses)
        with self._lock:
            rows = self.conn.execute(
                f"SELECT * FROM sandbox_logs WHERE {where_sql} ORDER BY ts DESC LIMIT ?",
                [*params, limit],
            ).fetchall()
            blk_rows = self.conn.execute(
                f"SELECT ts FROM sandbox_logs WHERE {where_sql} AND verdict = 'BLOCKED' ORDER BY ts DESC LIMIT 2000",
                params,
            ).fetchall()
        return [dict(r) for r in rows], len(blk_rows), [(int(r["ts"]), 1) for r in blk_rows]

    def query_sandbox_blocked_entries(
        self,
        from_ms: int,
        to_ms: int,
        *,
        workspace: str = "",
        agent: str = "",
        q: str = "",
    ) -> list[dict[str, Any]]:
        """Return blocked sandbox log entries with approval_id and reason for deduplicated gate accounting."""
        clauses = ["ts >= ?", "ts <= ?", "verdict = 'BLOCKED'"]
        params: list[Any] = [from_ms, to_ms]
        if workspace:
            clauses.append("LOWER(workspace) = LOWER(?)")
            params.append(workspace)
        if agent:
            clauses.append("agent = ?")
            params.append(agent)
        if q:
            like = f"%{_escape_like(q)}%"
            clauses.append(r"(command LIKE ? ESCAPE '\' OR verdict LIKE ? ESCAPE '\' OR workspace LIKE ? ESCAPE '\')")
            params.extend([like, like, like])
        where_sql = " AND ".join(clauses)
        with self._lock:
            rows = self.conn.execute(
                f"SELECT ts, approval_id, reason FROM sandbox_logs WHERE {where_sql} ORDER BY ts DESC LIMIT 2000",
                params,
            ).fetchall()
        return [
            {
                "ts": int(r["ts"] or 0),
                "approvalId": str(r["approval_id"] or ""),
                "reason": str(r["reason"] or ""),
            }
            for r in rows
        ]

    def query_observed_latencies(
        self,
        from_ms: int,
        to_ms: int,
        *,
        workspace: str = "",
        agent: str = "",
    ) -> dict[str, Any]:
        """Return robust P50 (median) observed LLM & tool latencies (immune to stalled outliers)."""
        clauses = ["ts >= ?", "ts <= ?", "latency_ms > 0", "latency_ms <= ?"]
        params: list[Any] = [from_ms, to_ms, _MAX_VALID_LATENCY_MS]
        if workspace:
            clauses.append("LOWER(workspace) = LOWER(?)")
            params.append(workspace)
        if agent:
            clauses.append("agent = ?")
            params.append(agent)
        where_sql = " AND ".join(clauses)
        with self._lock:
            api_rows = self.conn.execute(
                f"SELECT latency_ms FROM live_latencies WHERE {where_sql} AND kind = 'api' ORDER BY ts DESC LIMIT 2000",
                params,
            ).fetchall()
            tool_rows = self.conn.execute(
                f"SELECT connector, latency_ms FROM live_latencies WHERE {where_sql} AND kind = 'tool' ORDER BY ts DESC LIMIT 4000",
                params,
            ).fetchall()

        api_vals = sorted(int(r["latency_ms"]) for r in api_rows if int(r["latency_ms"] or 0) > 0)
        api_p50 = _percentile(api_vals, 0.50)
        api_p95 = _percentile(api_vals, 0.95)
        api_mean = round(sum(api_vals) / len(api_vals)) if api_vals else None

        by_conn: dict[str, list[int]] = {}
        all_tool_vals: list[int] = []
        for r in tool_rows:
            ms = int(r["latency_ms"] or 0)
            if ms <= 0:
                continue
            all_tool_vals.append(ms)
            conn_name = str(r["connector"] or "").strip()
            if conn_name:
                by_conn.setdefault(conn_name, []).append(ms)

        conn_p50: dict[str, int] = {}
        for c_name, vals in by_conn.items():
            vals.sort()
            p50 = _percentile(vals, 0.50)
            if p50 is not None:
                conn_p50[c_name] = p50

        all_tool_vals.sort()
        overall_tool_p50 = _percentile(all_tool_vals, 0.50)
        return {
            "apiAvgMs": api_p50,
            "apiP50Ms": api_p50,
            "apiP95Ms": api_p95,
            "apiMeanMs": api_mean,
            "apiSampleCount": len(api_vals),
            "connAvgMs": conn_p50,
            "overallToolAvgMs": overall_tool_p50,
        }

    def prune_old_records(self, retention_days: int = 90) -> dict[str, int]:
        """Prune old runtime logs (and enforce fast cutoff-based ring-buffer caps)."""
        now = _now_ms()
        cutoff = now - max(1, int(retention_days)) * 86_400_000 if retention_days > 0 else 0
        abandoned_ask_cutoff = max(cutoff, now - _ABANDONED_ASK_TTL_MS) if cutoff > 0 else (now - _ABANDONED_ASK_TTL_MS)
        deleted_traces = 0
        deleted_sb = 0
        deleted_lat = 0
        deleted_approvals = 0
        with self._lock:
            self.conn.execute("BEGIN IMMEDIATE")
            try:
                if cutoff > 0:
                    deleted_traces += self.conn.execute("DELETE FROM traces WHERE ts < ?", (cutoff,)).rowcount
                    deleted_sb += self.conn.execute("DELETE FROM sandbox_logs WHERE ts < ?", (cutoff,)).rowcount
                    deleted_lat += self.conn.execute("DELETE FROM live_latencies WHERE ts < ?", (cutoff,)).rowcount
                    deleted_approvals += self.conn.execute(
                        "DELETE FROM approvals WHERE status != 'ASK' AND ts < ?",
                        (cutoff,),
                    ).rowcount

                # Always prune abandoned ASK approvals well past their 15m TTL (> 24h old)
                deleted_approvals += self.conn.execute(
                    "DELETE FROM approvals WHERE status = 'ASK' AND ts < ?",
                    (abandoned_ask_cutoff,),
                ).rowcount

                # Enforce bounded ring-buffer caps via fast (ts, rowid) cutoff instead of NOT IN subquery
                ring_deleted = {"traces": 0, "sandbox_logs": 0, "live_latencies": 0}
                for tbl, cap in (
                    ("traces", _MAX_TRACES),
                    ("sandbox_logs", _MAX_SANDBOX_LOGS),
                    ("live_latencies", _MAX_LATENCIES),
                ):
                    cutoff_row = self.conn.execute(
                        f"SELECT ts, rowid FROM {tbl} ORDER BY ts DESC, rowid DESC LIMIT 1 OFFSET ?",
                        (cap,),
                    ).fetchone()
                    if cutoff_row is not None:
                        c_ts = int(cutoff_row["ts"])
                        c_rowid = int(cutoff_row["rowid"])
                        rc = self.conn.execute(
                            f"DELETE FROM {tbl} WHERE ts < ? OR (ts = ? AND rowid <= ?)",
                            (c_ts, c_ts, c_rowid),
                        ).rowcount
                        if rc and rc > 0:
                            ring_deleted[tbl] += rc

                deleted_traces += ring_deleted["traces"]
                deleted_sb += ring_deleted["sandbox_logs"]
                deleted_lat += ring_deleted["live_latencies"]
                self.conn.execute("COMMIT")
            except Exception:
                if self.conn.in_transaction:
                    self.conn.execute("ROLLBACK")
                raise
            self._write_gen += 1
        return {
            "traces": deleted_traces,
            "sandboxLogs": deleted_sb,
            "latencies": deleted_lat,
            "approvals": deleted_approvals,
        }

    def stats(self) -> dict[str, Any]:
        with self._lock:
            counts: dict[str, int] = {}
            for tbl in ("approvals", "traces", "sandbox_logs", "live_latencies"):
                row = self.conn.execute(f"SELECT COUNT(*) AS c FROM {tbl}").fetchone()
                counts[tbl] = int(row["c"] or 0) if row else 0
        try:
            size_bytes = self.db_path.stat().st_size
        except OSError:
            size_bytes = 0
        return {
            "dbPath": str(self.db_path),
            "sizeBytes": size_bytes,
            "counts": counts,
        }
