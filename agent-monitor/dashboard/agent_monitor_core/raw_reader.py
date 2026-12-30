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
import sqlite3
import threading
import time
from pathlib import Path
from typing import Any, Optional

from .paths import detect_active_profile_name, normalize_workspace, safe_float, safe_int, sanitize_session_title
from .pricing import PricingEngine, resolve_vendor
from .projects import (
    ProjectRegistry,
    load_hermes_project_registry,
)
from .runtime_state import classify_connector
from .sqlite_utils import (
    compute_kanban_content_stamp,
    compute_kanban_content_stamp_from_conn,
    discover_hermes_state_dbs,
    discover_kanban_boards,
    discover_profile_homes,
    is_allowed_base_path,
    is_root_home,
    open_readonly_sqlite,
    stat_sqlite_pair,
)

_open_readonly_sqlite = open_readonly_sqlite
_stat_sqlite_pair = stat_sqlite_pair


def _now_ms() -> int:
    return int(time.time() * 1000)


def _stable_hash(text: str) -> str:
    return hashlib.sha1(text.encode("utf-8", errors="replace")).hexdigest()[:12]


def _to_ms(val: Any, fallback: int = 0) -> int:
    n = safe_float(val, 0.0)
    if n <= 0:
        return fallback
    return int(n) if n > 1e12 else int(n * 1000)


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


_MSG_TOOL_MAX_BUCKETS_PER_PROFILE = 50_000
_MSG_TOOL_ROLLUP_AGE_SEC = 30 * 86_400


def _compact_msg_buckets(
    buckets: dict[tuple[str, str, int], int],
    now_sec: Optional[int] = None,
) -> dict[tuple[str, str, int], int]:
    """Roll up buckets older than 30d to daily resolution and cap total entries per profile."""
    if not buckets:
        return buckets
    cutoff = (int(time.time()) if now_sec is None else int(now_sec)) - _MSG_TOOL_ROLLUP_AGE_SEC
    compacted: dict[tuple[str, str, int], int] = {}
    for (sid, c_name, b_sec), cnt in buckets.items():
        if b_sec < cutoff:
            day_sec = (b_sec // 86_400) * 86_400
            key = (sid, c_name, day_sec)
        else:
            key = (sid, c_name, b_sec)
        compacted[key] = compacted.get(key, 0) + cnt
    if len(compacted) > _MSG_TOOL_MAX_BUCKETS_PER_PROFILE:
        # Keep the most recent buckets by timestamp
        ordered = sorted(compacted.items(), key=lambda kv: kv[0][2], reverse=True)
        compacted = dict(ordered[:_MSG_TOOL_MAX_BUCKETS_PER_PROFILE])
    return compacted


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

        # Per-file Stage-1 caches (keyed by profile/board; SQLite I/O runs under per-resource locks)
        self._stage1_cache: dict[str, dict[str, Any]] = {}
        self._state_cache: dict[str, dict[str, Any]] = self._stage1_cache  # alias for compatibility
        self._kanban_cache: dict[str, dict[str, Any]] = {}
        self._projects_cache: Optional[tuple[tuple[Any, ...], ProjectRegistry]] = None

        self._state_profile_locks: dict[str, threading.Lock] = {}
        self._kanban_board_locks: dict[str, threading.Lock] = {}
        self._projects_lock = threading.Lock()

        # Derived snapshot cache (keyed by source stamps + pricing version + attribution config)
        self._snapshot_key: Optional[tuple[Any, ...]] = None
        self._snapshot: Optional[dict[str, Any]] = None

        # Incremental messages tool-call watermark cache per profile (for 30d/all queries)
        self._msg_tool_cache: dict[str, dict[str, Any]] = {}
        self._msg_profile_locks: dict[str, threading.Lock] = {}
        # Short-window indexed messages cache
        self._short_tool_cache: dict[tuple[Any, ...], list[dict[str, Any]]] = {}

    def _get_profile_state_lock(self, profile: str) -> threading.Lock:
        with self._lock:
            lk = self._state_profile_locks.get(profile)
            if lk is None:
                lk = threading.Lock()
                self._state_profile_locks[profile] = lk
            return lk

    def _get_kanban_board_lock(self, board: str) -> threading.Lock:
        with self._lock:
            lk = self._kanban_board_locks.get(board)
            if lk is None:
                lk = threading.Lock()
                self._kanban_board_locks[board] = lk
            return lk

    def _get_profile_msg_lock(self, profile: str) -> threading.Lock:
        with self._lock:
            lk = self._msg_profile_locks.get(profile)
            if lk is None:
                lk = threading.Lock()
                self._msg_profile_locks[profile] = lk
            return lk

    def get_seen_connectors(self) -> set[str]:
        """Return connectors already observed in warm message watermark caches (zero SQL cost)."""
        seen: set[str] = set()
        with self._lock:
            for entry in self._msg_tool_cache.values():
                for c_name, _ in entry.get("connBuckets", {}):
                    if c_name:
                        seen.add(c_name)
        return seen

    def invalidate(self) -> None:
        with self._lock:
            self._stage1_cache.clear()
            self._kanban_cache.clear()
            self._projects_cache = None
            self._snapshot_key = None
            self._snapshot = None
            self._msg_tool_cache.clear()
            self._short_tool_cache.clear()

    def _build_stage1_usage_entry(
        self,
        *,
        profile: str,
        sid: str,
        row: dict[str, Any],
        session_row: dict[str, Any],
        compact_session: dict[str, Any],
        ts: int,
        pricing_models: Any,
        is_smu: bool,
        smu_cols: Optional[set[str]] = None,
    ) -> Optional[dict[str, Any]]:
        """Unified Stage-1 vendor/pricing record builder for both SMU and session-fallback rows."""
        api_calls = max(0, safe_int(row.get("api_call_count"), 0))
        inp = max(0, safe_int(row.get("input_tokens"), 0))
        outp = max(0, safe_int(row.get("output_tokens"), 0))
        cache_r = max(0, safe_int(row.get("cache_read_tokens"), 0))
        cache_w = max(0, safe_int(row.get("cache_write_tokens"), 0))
        reas = max(0, safe_int(row.get("reasoning_tokens"), 0))
        # Hermes CanonicalUsage contract: output_tokens already includes reasoning_tokens as a subset.
        total_tokens = inp + outp + cache_r + cache_w
        cache_tokens = cache_r + cache_w
        reasoning_anomaly = bool(reas > outp)

        task_tag = str(row.get("task") or "").strip() if is_smu else ""
        is_aux = bool(task_tag)
        if is_smu and is_aux:
            # Hermes intentionally keeps missing aux model/route blank/unknown; never inherit main-loop route.
            model = str(row.get("model") or "unknown").strip() or "unknown"
            bp = str(row.get("billing_provider") or "").strip()
            base_url = str(row.get("billing_base_url") or "").strip()
            bmode = str(row.get("billing_mode") or "").strip()
            cost_status = str(row.get("cost_status") or "").strip().lower()
            cost_source = str(row.get("cost_source") or "").strip().lower()
        elif is_smu:
            # Main-loop SMU row: preserve stored empty-string PK/cost values strictly when columns exist
            # so mid-session model/billing-mode switches never leak session_row attributes across SMU rows.
            model = str(row.get("model") or session_row.get("model") or "unknown").strip() or "unknown"
            sess_model = str(session_row.get("model") or "").strip()
            sess_bp = str(session_row.get("billing_provider") or "").strip()
            has_col = (lambda c: True) if smu_cols is None else (lambda c: c in smu_cols)

            if has_col("billing_provider"):
                bp = str(row.get("billing_provider") or "").strip()
            else:
                bp = sess_bp if (not sess_model or model == sess_model) else ""

            can_inherit_legacy = (not sess_model or model == sess_model) and (not sess_bp or bp == sess_bp)
            base_url = (
                str(row.get("billing_base_url") or "").strip()
                if has_col("billing_base_url")
                else (str(session_row.get("billing_base_url") or "").strip() if can_inherit_legacy else "")
            )
            bmode = (
                str(row.get("billing_mode") or "").strip()
                if has_col("billing_mode")
                else (str(session_row.get("billing_mode") or "").strip() if can_inherit_legacy else "")
            )
            cost_status = (
                str(row.get("cost_status") or "").strip().lower()
                if has_col("cost_status")
                else (str(session_row.get("cost_status") or "").strip().lower() if can_inherit_legacy else "")
            )
            cost_source = (
                str(row.get("cost_source") or "").strip().lower()
                if has_col("cost_source")
                else (str(session_row.get("cost_source") or "").strip().lower() if can_inherit_legacy else "")
            )
        else:
            model = str(row.get("model") or session_row.get("model") or "unknown").strip() or "unknown"
            bp = str(row.get("billing_provider") or session_row.get("billing_provider") or "").strip()
            base_url = str(row.get("billing_base_url") or session_row.get("billing_base_url") or "").strip()
            bmode = str(row.get("billing_mode") or session_row.get("billing_mode") or "").strip()
            cost_status = str(row.get("cost_status") or session_row.get("cost_status") or "").strip().lower()
            cost_source = str(row.get("cost_source") or session_row.get("cost_source") or "").strip().lower()

        raw_actual_val = row.get("actual_cost_usd")
        raw_actual_parsed = safe_float(raw_actual_val, -1.0) if raw_actual_val is not None else -1.0
        raw_actual = max(0.0, raw_actual_parsed)
        raw_est = max(0.0, safe_float(row.get("estimated_cost_usd"), 0.0))
        is_included = (cost_status == "included") or (bmode.lower() == "subscription_included")
        is_confirmed_actual = (
            cost_status == "actual"
            and cost_source not in ("", "none")
            and raw_actual_parsed >= 0.0
        )
        provider = resolve_vendor(model, bp, base_url, pricing_models, actual_cost_usd=raw_actual)

        calc = self.pricing.calculate_cost(
            model=model,
            ts=ts or None,
            billing_provider=bp,
            billing_base_url=base_url,
            vendor=provider,
            actual_cost_usd=raw_actual,
            input_tokens=inp,
            output_tokens=outp,
            cache_read_tokens=cache_r,
            cache_write_tokens=cache_w,
            reasoning_tokens=reas,
            fallback_total_tokens=total_tokens,
            skip_reload=True,
        )
        if provider == "LOCAL":
            cost_usd = 0.0
            cache_savings_usd = 0.0
            pricing_source = "local"
            cost_priced = True
        elif is_included and raw_actual <= 0.0:
            cost_usd = 0.0
            cache_savings_usd = 0.0
            pricing_source = "included"
            cost_priced = True
        elif raw_actual > 0.0 or is_confirmed_actual:
            cost_usd = round(raw_actual, 6)
            cache_savings_usd = calc["cacheSavingsUsd"] if raw_actual > 0.0 else 0.0
            pricing_source = "actual"
            cost_priced = True
        elif calc["matched"]:
            cost_usd = calc["costUsd"]
            cache_savings_usd = calc["cacheSavingsUsd"]
            pricing_source = "catalog"
            cost_priced = True
        elif raw_est > 0.0:
            cost_usd = round(raw_est, 6)
            cache_savings_usd = 0.0
            pricing_source = "hermes_estimate"
            cost_priced = True
        else:
            cost_usd = 0.0
            cache_savings_usd = 0.0
            pricing_source = "unpriced"
            cost_priced = False

        if api_calls == 0 and total_tokens == 0 and cost_usd <= 0.0:
            return None

        detail_parts = [model, f"{api_calls} calls"]
        if is_smu:
            if is_aux:
                detail_parts.append(f"aux:{task_tag}")
            if compact_session["git_branch"]:
                detail_parts.append(f"@{compact_session['git_branch']}")
        else:
            detail_parts.append(f"{compact_session['messageCount']} msgs")
        prompt_tokens = inp + cache_r + cache_w
        if cache_r > 0 and prompt_tokens > 0:
            detail_parts.append(f"cache {round((cache_r / prompt_tokens) * 100.0, 1)}%")

        if is_smu:
            row_key = _stable_hash(f"{profile}|{sid}|{model}|{bp}|{base_url}|{bmode}|{task_tag}")
            rec_id = f"raw-{profile}-u-{sid[:14]}-{row_key}"
        else:
            sid_hash6 = _stable_hash(f"{profile}|{sid}")[:6]
            rec_id = f"raw-{profile}-s-{sid[:16]}-{sid_hash6}"

        return {
            "id": rec_id,
            "ts": ts,
            "recordKind": "aux" if is_aux else "main",
            "taskTag": task_tag,
            "sessionId": sid,
            "provider": provider,
            "billingProvider": bp,
            "billingBaseUrl": base_url,
            "model": model,
            "canonicalModel": calc["canonicalModel"],
            "pricingMatched": bool(calc["matched"]),
            "pricingSource": pricing_source,
            "costPriced": cost_priced,
            "costStatus": cost_status,
            "reasoningAnomaly": reasoning_anomaly,
            "detail": " · ".join(detail_parts),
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
        }

    def _read_stage1_profile(
        self,
        profile: str,
        db_path: Path,
        pricing_ver: tuple[int, int],
        pricing_models: Any,
    ) -> dict[str, Any]:
        """Stage 1 (cached per profile + stamp + pricing_version): SQLite read + vendor/pricing enrichment."""
        path_str = str(db_path)
        stamp = _stat_sqlite_pair(db_path)
        with self._lock:
            cached = self._stage1_cache.get(profile)
            if (
                cached is not None
                and cached["stamp"] == stamp
                and cached["path"] == path_str
                and cached.get("pricingVersion") == pricing_ver
                and cached.get("readOk", False)
            ):
                return cached

        prof_lock = self._get_profile_state_lock(profile)
        with prof_lock:
            # Re-check after acquiring per-profile lock
            stamp = _stat_sqlite_pair(db_path)
            with self._lock:
                cached = self._stage1_cache.get(profile)
                if (
                    cached is not None
                    and cached["stamp"] == stamp
                    and cached["path"] == path_str
                    and cached.get("pricingVersion") == pricing_ver
                    and cached.get("readOk", False)
                ):
                    return cached

            raw_sessions: list[dict[str, Any]] = []
            raw_usage_rows: list[dict[str, Any]] = []
            u_cols: set[str] = set()
            read_ok = False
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

                        raw_sessions = [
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
                                       {_col('cost_status', "''")},
                                       {_col('cost_source', "''")},
                                       {_col('project_id', "''")}
                                FROM sessions
                                """
                            ).fetchall()
                        ]

                    if "session_model_usage" in tables:
                        u_cols = {c["name"] for c in conn.execute("PRAGMA table_info(session_model_usage)").fetchall()}

                        def _ucol(name: str, default_expr: str) -> str:
                            return name if name in u_cols else f"{default_expr} AS {name}"

                        raw_usage_rows = [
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
                                       {_ucol('cost_status', "''")},
                                       {_ucol('cost_source', "''")},
                                       {_ucol('first_seen', '0')},
                                       {_ucol('last_seen', '0')}
                                FROM session_model_usage
                                """
                            ).fetchall()
                        ]
                    read_ok = True
                except sqlite3.Error:
                    read_ok = False
                finally:
                    conn.close()

            if not read_ok:
                with self._lock:
                    prev = self._stage1_cache.get(profile)
                if prev is not None and prev.get("path") == path_str:
                    return {**prev, "readOk": False}
                return {
                    "profile": profile,
                    "path": path_str,
                    "stamp": (-1, -1, -1, -1, -1),
                    "pricingVersion": pricing_ver,
                    "sessions": [],
                    "usageEntries": [],
                    "readOk": False,
                }

            # Transform raw SQLite rows into compact Stage-1 structures (drop redundant raw payloads)
            compact_sessions: list[dict[str, Any]] = []
            session_by_id: dict[str, dict[str, Any]] = {}
            compact_by_id: dict[str, dict[str, Any]] = {}
            for s in raw_sessions:
                sid = str(s.get("id") or "")
                if not sid:
                    continue
                session_by_id[sid] = s
                started_ms = _to_ms(s.get("started_at"))
                ended_ms = _to_ms(s.get("ended_at"))
                last_ms = _to_ms(s.get("last_activity_at") or s.get("ended_at") or s.get("started_at"))
                cs = {
                    "id": sid,
                    "parent_session_id": str(s.get("parent_session_id") or ""),
                    "source": str(s.get("source") or "cli"),
                    "title_raw": str(s.get("title") or s.get("display_name") or ""),
                    "cwd": str(s.get("cwd") or ""),
                    "git_repo_root": str(s.get("git_repo_root") or ""),
                    "git_branch": str(s.get("git_branch") or ""),
                    "project_id": str(s.get("project_id") or ""),
                    "startedAt": started_ms,
                    "endedAt": ended_ms,
                    "endReason": str(s.get("end_reason") or "").strip(),
                    "lastActivityAt": last_ms,
                    "toolCallCount": max(0, safe_int(s.get("tool_call_count"), 0)),
                    "apiCallCount": max(0, safe_int(s.get("api_call_count"), 0)),
                    "messageCount": max(0, safe_int(s.get("message_count"), 0)),
                }
                compact_sessions.append(cs)
                compact_by_id[sid] = cs

            usage_entries: list[dict[str, Any]] = []
            sessions_with_main_smu: set[str] = set()

            for u in raw_usage_rows:
                sid = str(u.get("session_id") or "")
                s = session_by_id.get(sid)
                if s is None:
                    continue
                cs = compact_by_id[sid]
                ts = _to_ms(
                    u.get("last_seen") or u.get("first_seen") or s.get("last_activity_at") or s.get("started_at"),
                    fallback=cs["lastActivityAt"],
                )
                if ts <= 0:
                    continue
                built = self._build_stage1_usage_entry(
                    profile=profile,
                    sid=sid,
                    row=u,
                    session_row=s,
                    compact_session=cs,
                    ts=ts,
                    pricing_models=pricing_models,
                    is_smu=True,
                    smu_cols=u_cols,
                )
                if built is None:
                    continue
                if built["recordKind"] == "main":
                    sessions_with_main_smu.add(sid)
                usage_entries.append(built)

            # Fallback for sessions with NO main session_model_usage rows (including aux-only SMU!)
            for s in raw_sessions:
                sid = str(s.get("id") or "")
                if not sid or sid in sessions_with_main_smu:
                    continue
                cs = compact_by_id[sid]
                ts = cs["lastActivityAt"] or cs["startedAt"]
                if ts <= 0:
                    continue
                built = self._build_stage1_usage_entry(
                    profile=profile,
                    sid=sid,
                    row=s,
                    session_row=s,
                    compact_session=cs,
                    ts=ts,
                    pricing_models=pricing_models,
                    is_smu=False,
                )
                if built is not None:
                    usage_entries.append(built)

            entry = {
                "profile": profile,
                "path": path_str,
                "stamp": stamp,
                "pricingVersion": pricing_ver,
                "sessions": compact_sessions,
                "usageEntries": usage_entries,
                "readOk": True,
            }
            with self._lock:
                self._stage1_cache[profile] = entry
            return entry

    def _resolve_kanban_content_stamp(self, board: str, db_path: Path) -> tuple[Any, ...]:
        """Return a heartbeat-immune content stamp for a Kanban board.

        Fast path (0 SQLite opens) when raw file stat is unchanged; when file stat
        changes solely due to worker heartbeats, updates cached file stamp in place
        and preserves the exact same content stamp so ``get_snapshot()`` stays cached.
        """
        path_str = str(db_path)
        raw_stat = _stat_sqlite_pair(db_path)
        with self._lock:
            cached = self._kanban_cache.get(board)
            if (
                cached
                and cached["path"] == path_str
                and cached.get("readOk", False)
                and cached.get("contentStamp") is not None
                and cached["stamp"] == raw_stat
            ):
                return cached["contentStamp"]

        if (
            cached
            and cached["path"] == path_str
            and cached.get("readOk", False)
            and cached.get("contentStamp") is not None
        ):
            kb_lock = self._get_kanban_board_lock(board)
            with kb_lock:
                raw_stat = _stat_sqlite_pair(db_path)
                with self._lock:
                    cached = self._kanban_cache.get(board)
                    if (
                        cached
                        and cached["path"] == path_str
                        and cached.get("readOk", False)
                        and cached.get("contentStamp") is not None
                        and cached["stamp"] == raw_stat
                    ):
                        return cached["contentStamp"]
                new_cs = compute_kanban_content_stamp(db_path, include_events=False)
                if (
                    new_cs is not None
                    and cached
                    and cached["path"] == path_str
                    and cached.get("readOk", False)
                    and new_cs == cached.get("contentStamp")
                ):
                    with self._lock:
                        cur = self._kanban_cache.get(board)
                        if cur is cached:
                            cur["stamp"] = raw_stat
                    return new_cs
                if new_cs is not None:
                    return new_cs
        return ("raw_stat", raw_stat)

    def _read_kanban_db(self, board: str, db_path: Path) -> dict[str, Any]:
        path_str = str(db_path)
        stamp = _stat_sqlite_pair(db_path)
        with self._lock:
            cached = self._kanban_cache.get(board)
            if cached and cached["stamp"] == stamp and cached["path"] == path_str and cached.get("readOk", False):
                return cached

        kb_lock = self._get_kanban_board_lock(board)
        with kb_lock:
            stamp = _stat_sqlite_pair(db_path)
            with self._lock:
                cached = self._kanban_cache.get(board)
                if cached and cached["stamp"] == stamp and cached["path"] == path_str and cached.get("readOk", False):
                    return cached

            if (
                cached
                and cached["path"] == path_str
                and cached.get("readOk", False)
                and cached.get("contentStamp") is not None
            ):
                new_cs = compute_kanban_content_stamp(db_path, include_events=False)
                if new_cs is not None and new_cs == cached.get("contentStamp"):
                    with self._lock:
                        cur = self._kanban_cache.get(board)
                        if cur is cached:
                            cur["stamp"] = stamp
                    return cached

            tasks: list[dict[str, Any]] = []
            links: list[dict[str, Any]] = []
            run_sessions: list[dict[str, Any]] = []
            ws = normalize_workspace("", board)
            if db_path.parent.parent.name == "boards" and db_path.parent.parent.parent.name == "kanban":
                kb_base_dir = db_path.parent.parent.parent.parent
            else:
                kb_base_dir = db_path.parent
            kb_owner_prof = detect_active_profile_name(kb_base_dir)
            read_ok = False
            content_stamp: Optional[tuple[Any, ...]] = None

            stamp_before = _stat_sqlite_pair(db_path)
            conn = _open_readonly_sqlite(db_path)
            if conn is not None:
                try:
                    conn.execute("BEGIN DEFERRED")
                    tables = {
                        r["name"]
                        for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
                    }
                    if "tasks" in tables:
                        t_cols = {c["name"] for c in conn.execute("PRAGMA table_info(tasks)").fetchall()}
                        if "id" in t_cols:

                            def _tcol(name: str, default_expr: str) -> str:
                                return name if name in t_cols else f"{default_expr} AS {name}"

                            for t in conn.execute(
                                f"""
                                SELECT id,
                                       {_tcol('title', "''")},
                                       {_tcol('status', "'todo'")},
                                       {_tcol('assignee', "''")},
                                       {_tcol('workflow_template_id', "''")},
                                       {_tcol('session_id', "''")},
                                       {_tcol('workspace_path', "''")},
                                       {_tcol('created_at', '0')},
                                       {_tcol('started_at', '0')},
                                       {_tcol('completed_at', '0')}
                                FROM tasks
                                """
                            ).fetchall():
                                td = {
                                    "board": board,
                                    "owner_profile": kb_owner_prof,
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
                                            "owner_profile": kb_owner_prof,
                                            "task_id": td["task_id"],
                                            "run_id": 0,
                                            "profile": str(td["assignee"] or ""),
                                            "step_key": "main",
                                            "session_id": td["session_id"],
                                            "status": td["status"],
                                        }
                                    )
                    if "task_links" in tables:
                        tl_cols = {c["name"] for c in conn.execute("PRAGMA table_info(task_links)").fetchall()}
                        if "parent_id" in tl_cols and "child_id" in tl_cols:
                            links = [
                                {"board": board, "parent_id": str(l["parent_id"]), "child_id": str(l["child_id"])}
                                for l in conn.execute("SELECT parent_id, child_id FROM task_links").fetchall()
                            ]
                    if "task_runs" in tables:
                        tr_cols = {c["name"] for c in conn.execute("PRAGMA table_info(task_runs)").fetchall()}
                        if "task_id" in tr_cols and "metadata" in tr_cols:

                            def _trcol(name: str, default_expr: str) -> str:
                                return name if name in tr_cols else f"{default_expr} AS {name}"

                            for r in conn.execute(
                                f"""
                                SELECT {_trcol('id', '0')},
                                       task_id,
                                       {_trcol('profile', "''")},
                                       {_trcol('step_key', "''")},
                                       {_trcol('status', "''")},
                                       {_trcol('started_at', '0')},
                                       {_trcol('ended_at', '0')},
                                       metadata
                                FROM task_runs
                                """
                            ).fetchall():
                                for sid in _extract_session_ids_from_metadata(r["metadata"]):
                                    run_sessions.append(
                                        {
                                            "board": board,
                                            "owner_profile": kb_owner_prof,
                                            "task_id": str(r["task_id"]),
                                            "run_id": safe_int(r["id"], 0),
                                            "profile": str(r["profile"] or ""),
                                            "step_key": str(r["step_key"] or ""),
                                            "session_id": sid,
                                            "status": str(r["status"] or ""),
                                        }
                                    )
                    content_stamp = compute_kanban_content_stamp_from_conn(conn, include_events=False)
                    conn.execute("COMMIT")
                    read_ok = True
                except sqlite3.Error:
                    try:
                        conn.execute("ROLLBACK")
                    except sqlite3.Error:
                        pass
                    read_ok = False
                finally:
                    conn.close()

            stamp_after = _stat_sqlite_pair(db_path)
            if not read_ok:
                with self._lock:
                    prev = self._kanban_cache.get(board)
                if prev is not None and prev.get("path") == path_str:
                    return {**prev, "readOk": False}
                return {
                    "board": board,
                    "path": path_str,
                    "stamp": (-1, -1, -1, -1, -1),
                    "contentStamp": None,
                    "tasks": [],
                    "links": [],
                    "runSessions": [],
                    "readOk": False,
                }

            entry = {
                "board": board,
                "path": path_str,
                "stamp": stamp_after,
                "contentStamp": content_stamp if stamp_after == stamp_before else None,
                "tasks": tasks,
                "links": links,
                "runSessions": run_sessions,
                "readOk": True,
            }
            if stamp_after == stamp_before:
                with self._lock:
                    self._kanban_cache[board] = entry
            return entry

    def _compute_project_cache_key(
        self,
        aliases: Optional[dict[str, str]],
        ignored_workspaces: Optional[list[str]],
        kanban_stamps: tuple[Any, ...],
        include_all_profiles: bool = False,
    ) -> tuple[Any, ...]:
        prof_homes = discover_profile_homes(
            self.hermes_home,
            include_all_profiles=include_all_profiles,
        )
        prof_sig = tuple((p_name, str(p_dir)) for p_name, p_dir in prof_homes)
        proj_files: list[Path] = []
        for _, prof_dir in prof_homes:
            pdb = prof_dir / "projects.db"
            if pdb.is_file() and is_allowed_base_path(
                pdb,
                prof_dir,
                exclude_profiles_subdir=is_root_home(prof_dir),
            ):
                proj_files.append(pdb)
        proj_stamps = tuple((str(p), _stat_sqlite_pair(p)) for p in proj_files)
        alias_key = tuple(sorted((aliases or {}).items()))
        ignored_key = tuple(sorted(ignored_workspaces or ()))
        return (bool(include_all_profiles), prof_sig, proj_stamps, kanban_stamps, alias_key, ignored_key)

    def _load_project_registry(
        self,
        aliases: Optional[dict[str, str]],
        ignored_workspaces: Optional[list[str]],
        kanban_stamps: tuple[Any, ...],
        cache_key: Optional[tuple[Any, ...]] = None,
        include_all_profiles: bool = False,
    ) -> tuple[ProjectRegistry, tuple[Any, ...]]:
        ck = cache_key if cache_key is not None else self._compute_project_cache_key(
            aliases, ignored_workspaces, kanban_stamps, include_all_profiles=include_all_profiles
        )
        with self._lock:
            if self._projects_cache and self._projects_cache[0] == ck:
                return self._projects_cache[1], ck

        with self._projects_lock:
            with self._lock:
                if self._projects_cache and self._projects_cache[0] == ck:
                    return self._projects_cache[1], ck
            registry = load_hermes_project_registry(
                self.hermes_home,
                aliases=aliases,
                ignored_names=ignored_workspaces,
                include_all_profiles=include_all_profiles,
            )
            if getattr(registry, "read_ok", True):
                with self._lock:
                    self._projects_cache = (ck, registry)
            return registry, ck

    def get_snapshot(
        self,
        *,
        project_aliases: Optional[dict[str, str]] = None,
        ignored_workspaces: Optional[list[str]] = None,
        include_all_profiles: bool = False,
    ) -> dict[str, Any]:
        """Return the cached, live-derived Source-of-Truth snapshot for the active profile (or all profiles if opted in)."""
        include_all = bool(include_all_profiles)
        state_dbs = discover_hermes_state_dbs(self.hermes_home, include_all_profiles=include_all)
        kanban_dbs = discover_kanban_boards(self.hermes_home, include_all_profiles=include_all)

        # Prune removed or re-pointed profiles/boards from per-file caches
        live_profile_paths = {p: str(path) for p, path in state_dbs}
        live_board_paths = {b: str(path) for b, path in kanban_dbs}
        with self._lock:
            for stale, cached in list(self._stage1_cache.items()):
                if live_profile_paths.get(stale) != cached.get("path"):
                    self._stage1_cache.pop(stale, None)
                    self._msg_tool_cache.pop(stale, None)
            for stale, cached in list(self._kanban_cache.items()):
                if live_board_paths.get(stale) != cached.get("path"):
                    self._kanban_cache.pop(stale, None)

        state_stamps = tuple((p, str(path), _stat_sqlite_pair(path)) for p, path in state_dbs)
        kanban_stamps = tuple((b, str(path), self._resolve_kanban_content_stamp(b, path)) for b, path in kanban_dbs)

        # Fast-path check BEFORE any SQLite reads or config copies
        pricing_ver = self.pricing.get_version()
        alias_key = tuple(sorted((project_aliases or {}).items()))
        ignored_key = tuple(sorted(ignored_workspaces or ()))
        proj_key = self._compute_project_cache_key(
            project_aliases, ignored_workspaces, kanban_stamps, include_all_profiles=include_all
        )
        snap_key = (include_all, state_stamps, kanban_stamps, proj_key, pricing_ver, alias_key, ignored_key)

        with self._lock:
            if (
                self._snapshot is not None
                and self._snapshot_key == snap_key
                and self._projects_cache is not None
                and self._projects_cache[0] == proj_key
            ):
                return self._snapshot

        t0 = time.perf_counter()

        # Zero-copy read-only reference to active pricing catalog
        pricing_ver, pricing_cfg = self.pricing.get_readonly_snapshot()
        pricing_models = pricing_cfg.get("models") or {}

        # Stage 1: load Kanban boards first so we have atomic post-read contentStamps
        # BEFORE computing proj_key / loading ProjectRegistry under _projects_lock.
        # This eliminates any post-hoc _projects_cache overwrite or projects.db re-stat race.
        loaded_kanbans = [self._read_kanban_db(board, path) for board, path in kanban_dbs]
        final_kanban_stamps = (
            tuple((kb["board"], kb["path"], kb["contentStamp"]) for kb in loaded_kanbans)
            if all(kb.get("readOk", True) and kb.get("contentStamp") is not None for kb in loaded_kanbans)
            else kanban_stamps
        )
        registry, proj_key = self._load_project_registry(
            project_aliases,
            ignored_workspaces,
            final_kanban_stamps,
            include_all_profiles=include_all,
        )
        proj_ok = bool(getattr(registry, "read_ok", True))
        loaded_states = [
            self._read_stage1_profile(prof, path, pricing_ver, pricing_models)
            for prof, path in state_dbs
        ]
        all_reads_ok = (
            proj_ok
            and all(st.get("readOk", True) for st in loaded_states)
            and all(kb.get("readOk", True) for kb in loaded_kanbans)
        )
        snap_key = (
            include_all,
            state_stamps,
            final_kanban_stamps,
            proj_key,
            pricing_ver,
            alias_key,
            ignored_key,
        )

        # Stage 2: fast O(S + U) in-memory cross-profile project inheritance & Kanban linking
        all_kanban_tasks: list[dict[str, Any]] = []
        all_kanban_links: list[dict[str, Any]] = []
        all_kanban_runs: list[dict[str, Any]] = []
        boards_by_sid: dict[str, set[str]] = {}
        boards_by_prof_sid: dict[tuple[str, str], set[str]] = {}

        # Pre-compute which profiles contain each session_id to prevent cross-profile SID collisions
        profiles_by_sid: dict[str, set[str]] = {}
        known_prof_sids: set[tuple[str, str]] = set()
        parent_by_prof_sid: dict[tuple[str, str], str] = {}
        parent_candidates_by_sid: dict[str, set[str]] = {}
        for st in loaded_states:
            prof = st["profile"]
            for cs in st["sessions"]:
                sid = cs["id"]
                known_prof_sids.add((prof, sid))
                profiles_by_sid.setdefault(sid, set()).add(prof)
                if cs["parent_session_id"]:
                    psid = cs["parent_session_id"]
                    parent_by_prof_sid[(prof, sid)] = psid
                    parent_candidates_by_sid.setdefault(sid, set()).add(psid)

        state_profiles = {st["profile"] for st in loaded_states}
        state_profiles_ci: dict[str, list[str]] = {}
        for sp in state_profiles:
            state_profiles_ci.setdefault(sp.lower(), []).append(sp)

        def _match_kanban_profile(raw_prof: str) -> Optional[str]:
            p = str(raw_prof or "")
            if not p.strip():
                return None
            return p if p in state_profiles else None

        for kb in loaded_kanbans:
            all_kanban_tasks.extend(kb["tasks"])
            all_kanban_links.extend(kb["links"])
            all_kanban_runs.extend(kb["runSessions"])
            kb_p = Path(kb["path"])
            if kb_p.parent.parent.name == "boards" and kb_p.parent.parent.parent.name == "kanban":
                kb_base_dir = kb_p.parent.parent.parent.parent
            else:
                kb_base_dir = kb_p.parent
            kb_owner_prof = detect_active_profile_name(kb_base_dir)
            for t in kb["tasks"]:
                if t["session_id"]:
                    boards_by_sid.setdefault(t["session_id"], set()).add(kb["board"])
                    t_prof = _match_kanban_profile(t.get("assignee") or "") or _match_kanban_profile(kb_owner_prof)
                    if t_prof:
                        boards_by_prof_sid.setdefault((t_prof, t["session_id"]), set()).add(kb["board"])
            for rs in kb["runSessions"]:
                if rs["session_id"]:
                    boards_by_sid.setdefault(rs["session_id"], set()).add(kb["board"])
                    r_prof = _match_kanban_profile(rs.get("profile") or "") or _match_kanban_profile(kb_owner_prof)
                    if r_prof:
                        boards_by_prof_sid.setdefault((r_prof, rs["session_id"]), set()).add(kb["board"])

        single_board_by_sid = {
            sid: next(iter(bset)) for sid, bset in boards_by_sid.items() if len(bset) == 1
        }
        single_board_by_prof_sid = {
            k: next(iter(bset)) for k, bset in boards_by_prof_sid.items() if len(bset) == 1
        }

        direct_project_by_prof_sid: dict[tuple[str, str], str] = {}
        for st in loaded_states:
            prof = st["profile"]
            for cs in st["sessions"]:
                sid = cs["id"]
                git_root = cs["git_repo_root"]
                ws_path = git_root or cs["cwd"]
                # Only use bare-SID board fallback when sid is unique across loaded profiles
                board_hint = single_board_by_prof_sid.get((prof, sid), "")
                if not board_hint and len(profiles_by_sid.get(sid, ())) == 1:
                    board_hint = single_board_by_sid.get(sid, "")
                resolved = registry.resolve_project(
                    project_id=cs["project_id"],
                    workspace_path=ws_path,
                    git_repo_root=git_root,
                    board=board_hint,
                    profile=prof,
                )
                if resolved:
                    direct_project_by_prof_sid[(prof, sid)] = resolved

        unique_profile_by_sid = {
            sid: next(iter(profs))
            for sid, profs in profiles_by_sid.items()
            if len(profs) == 1
        }

        def resolve_session_project(profile: str, sid: str) -> str:
            cur_prof = profile
            cur_sid = sid
            seen: set[tuple[str, str]] = set()
            while cur_sid and (cur_prof, cur_sid) not in seen:
                seen.add((cur_prof, cur_sid))
                hit = direct_project_by_prof_sid.get((cur_prof, cur_sid))
                if hit:
                    return hit
                if (cur_prof, cur_sid) not in known_prof_sids:
                    return ""
                next_sid = parent_by_prof_sid.get((cur_prof, cur_sid), "")
                if not next_sid:
                    return ""
                if (cur_prof, next_sid) in known_prof_sids:
                    cur_sid = next_sid
                elif next_sid in unique_profile_by_sid:
                    cur_prof = unique_profile_by_sid[next_sid]
                    cur_sid = next_sid
                else:
                    return ""
            return ""

        usage_records: list[dict[str, Any]] = []
        session_records: list[dict[str, Any]] = []
        sessions_by_prof_sid: dict[tuple[str, str], dict[str, Any]] = {}
        sessions_by_sid: dict[str, dict[str, Any]] = {}
        children_by_parent: dict[str, set[str]] = {}
        min_ts: Optional[int] = None
        max_ts: Optional[int] = None

        for st in loaded_states:
            profile = st["profile"]
            agent_tag = f"hermes:{profile}"
            profile_srec_map: dict[str, dict[str, Any]] = {}

            for cs in st["sessions"]:
                sid = cs["id"]
                parent_sid = cs["parent_session_id"]
                if parent_sid:
                    children_by_parent.setdefault(parent_sid, set()).add(sid)

                ws_path = cs["git_repo_root"] or cs["cwd"]
                proj = resolve_session_project(profile, sid)
                ws = proj or normalize_workspace(ws_path, cs["source"] or profile)
                channel = cs["source"].lower() if cs["source"] else "cli"
                title = sanitize_session_title(
                    cs["title_raw"],
                    profile=profile,
                    workspace=ws,
                    channel=channel,
                    limit=100,
                )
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
                    "startedAt": cs["startedAt"],
                    "endedAt": cs["endedAt"],
                    "endReason": cs["endReason"],
                    "lastActivityAt": cs["lastActivityAt"],
                    "toolCallCount": cs["toolCallCount"],
                    "apiCallCount": cs["apiCallCount"],
                    "messageCount": cs["messageCount"],
                    "dbPath": st["path"],
                }
                session_records.append(srec)
                profile_srec_map[sid] = srec
                sessions_by_prof_sid[(profile, sid)] = srec
                prev_meta = sessions_by_sid.get(sid)
                if prev_meta is None or srec["lastActivityAt"] >= prev_meta["lastActivityAt"]:
                    sessions_by_sid[sid] = srec

            for ue in st["usageEntries"]:
                sid = ue["sessionId"]
                srec = profile_srec_map.get(sid)
                if srec is None:
                    continue
                ts = ue["ts"]
                if min_ts is None or ts < min_ts:
                    min_ts = ts
                if max_ts is None or ts > max_ts:
                    max_ts = ts
                task_tag = ue["taskTag"]
                title = f"[aux:{task_tag}] {srec['title']}" if task_tag else srec["title"]
                usage_records.append(
                    {
                        "id": ue["id"],
                        "ts": ts,
                        "status": "DONE",
                        "mode": "AUTO",
                        "recordKind": ue["recordKind"],
                        "taskTag": task_tag,
                        "agent": agent_tag,
                        "profile": profile,
                        "workspace": srec["workspace"],
                        "workspacePath": srec["workspacePath"],
                        "project": srec["project"],
                        "sessionId": sid,
                        "parentSessionId": srec["parentSessionId"],
                        "provider": ue["provider"],
                        "billingProvider": ue["billingProvider"],
                        "billingBaseUrl": ue["billingBaseUrl"],
                        "model": ue["model"],
                        "canonicalModel": ue["canonicalModel"],
                        "pricingMatched": ue["pricingMatched"],
                        "pricingSource": ue["pricingSource"],
                        "costPriced": ue["costPriced"],
                        "costStatus": ue["costStatus"],
                        "reasoningAnomaly": ue["reasoningAnomaly"],
                        "channel": srec["channel"],
                        "connector": classify_connector("", srec["channel"]),
                        "title": title,
                        "detail": ue["detail"],
                        "latencyMs": 0,
                        "toolsCount": 0,
                        "apiCalls": ue["apiCalls"],
                        "tokens": ue["tokens"],
                        "inputTokens": ue["inputTokens"],
                        "outputTokens": ue["outputTokens"],
                        "cacheReadTokens": ue["cacheReadTokens"],
                        "cacheWriteTokens": ue["cacheWriteTokens"],
                        "reasoningTokens": ue["reasoningTokens"],
                        "cacheTokens": ue["cacheTokens"],
                        "costUsd": ue["costUsd"],
                        "cacheSavingsUsd": ue["cacheSavingsUsd"],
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

        total_raw_bytes = sum(
            max(0, st["stamp"][2]) + max(0, st["stamp"][4]) for st in loaded_states
        ) + sum(max(0, kb["stamp"][2]) + max(0, kb["stamp"][4]) for kb in loaded_kanbans)

        effective_snap_key = snap_key if all_reads_ok else ("incomplete", time.monotonic_ns())
        snapshot = {
            "snapshotKey": effective_snap_key,
            "usageRecords": usage_records,
            "sessionRecords": session_records,
            "sessionsByProfSid": sessions_by_prof_sid,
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
                "activeProfile": detect_active_profile_name(self.hermes_home),
                "includeAllProfiles": include_all,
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
        if all_reads_ok:
            with self._lock:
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
        session_keys: Optional[set[tuple[str, str]]] = None,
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
        session_keys_set = set(session_keys) if session_keys is not None else None
        if session_keys_set is not None and not session_keys_set:
            return []

        def _matches_session(srec: Optional[dict[str, Any]], agent_tag: str) -> bool:
            if agent and agent_tag != agent:
                return False
            if workspace:
                if srec is None:
                    return False
                if srec["workspace"] != workspace and srec["project"] != workspace:
                    return False
            if session_keys_set is not None:
                if srec is None:
                    return False
                if (str(srec.get("profile") or ""), str(srec.get("sessionId") or "")) not in session_keys_set:
                    return False
            return True

        # Fast path for windows <= 14d: indexed session-scoped lookup
        if span_ms <= 14 * 86_400_000:
            state_stamps = tuple((prof, stamp) for prof, _, stamp in snap["stateDbs"])
            # Bucket time key to 5s granularity for live polling cache hits
            sk_sig = frozenset(session_keys_set) if session_keys_set is not None else None
            q_key = (state_stamps, from_ms // 5000, to_ms // 5000, workspace, agent, sk_sig)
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
            short_reads_ok = True
            for prof, path_str, _ in snap["stateDbs"]:
                sids = sids_by_profile.get(prof)
                if not sids:
                    continue
                conn = _open_readonly_sqlite(Path(path_str))
                if conn is None:
                    short_reads_ok = False
                    continue
                try:
                    tables = {
                        r["name"]
                        for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
                    }
                    if "messages" not in tables:
                        continue
                    for i in range(0, len(sids), 400):
                        chunk = sids[i : i + 400]
                        ph = ",".join("?" for _ in chunk)
                        for r in conn.execute(
                            f"""
                            SELECT session_id, tool_name,
                                   CAST(
                                       (CASE WHEN timestamp > 1000000000000 THEN timestamp / 1000.0 ELSE timestamp END) / 600
                                       AS INTEGER
                                   ) * 600 AS bucket_sec,
                                   COUNT(*) AS cnt
                            FROM messages
                            WHERE session_id IN ({ph})
                              AND ((timestamp >= ? AND timestamp <= ?) OR (timestamp >= ? AND timestamp <= ?))
                              AND tool_name IS NOT NULL AND tool_name != ''
                            GROUP BY session_id, tool_name, bucket_sec
                            """,
                            (*chunk, from_sec, to_sec, from_ms, to_ms),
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
                    short_reads_ok = False
                finally:
                    conn.close()

            if short_reads_ok:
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
            prof_lock = self._get_profile_msg_lock(prof)
            with prof_lock:
                with self._lock:
                    entry = self._msg_tool_cache.get(prof)
                if entry is None or entry["stamp"] != stamp:
                    last_id = int(entry["maxId"]) if entry else 0
                    cached_count = int(entry.get("msgCount", 0)) if entry else 0
                    buckets: dict[tuple[str, str, int], int] = dict(entry["buckets"]) if entry else {}
                    db_count = cached_count
                    read_ok = False
                    conn = _open_readonly_sqlite(Path(path_str))
                    if conn is not None:
                        try:
                            conn.isolation_level = None
                            conn.execute("BEGIN DEFERRED")
                            tables = {
                                r["name"]
                                for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
                            }
                            if "messages" in tables:
                                stat_row = conn.execute(
                                    "SELECT COALESCE(MAX(id), 0) AS mid, COUNT(*) AS cnt FROM messages"
                                ).fetchone()
                                db_max_id = safe_int(stat_row["mid"] if stat_row else 0, 0)
                                db_count = safe_int(stat_row["cnt"] if stat_row else 0, 0)
                                # If DB was truncated, pruned, or recreated with smaller IDs/counts, reset watermark cleanly
                                if db_max_id < last_id or db_count < cached_count:
                                    last_id = 0
                                    buckets = {}
                                if db_max_id > last_id or entry is None or last_id == 0:
                                    if last_id > 0:
                                        where_clause = "AND id > ? AND id <= ?"
                                        params: tuple[Any, ...] = (last_id, db_max_id)
                                    else:
                                        where_clause = "AND id <= ?"
                                        params = (db_max_id,)
                                    for r in conn.execute(
                                        f"""
                                        SELECT session_id, tool_name,
                                               CAST(
                                                   (CASE WHEN timestamp > 1000000000000 THEN timestamp / 1000.0 ELSE timestamp END) / 600
                                                   AS INTEGER
                                               ) * 600 AS bucket_sec,
                                               COUNT(*) AS cnt
                                        FROM messages
                                        WHERE tool_name IS NOT NULL AND tool_name != '' AND timestamp IS NOT NULL {where_clause}
                                        GROUP BY session_id, tool_name, bucket_sec
                                        """,
                                        params,
                                    ).fetchall():
                                        bk = (
                                            str(r["session_id"] or ""),
                                            classify_connector(r["tool_name"]),
                                            safe_int(r["bucket_sec"], 0),
                                        )
                                        buckets[bk] = buckets.get(bk, 0) + safe_int(r["cnt"], 0)
                                    last_id = db_max_id
                            if conn.in_transaction:
                                conn.execute("COMMIT")
                            read_ok = True
                        except sqlite3.Error:
                            if conn.in_transaction:
                                try:
                                    conn.execute("ROLLBACK")
                                except sqlite3.Error:
                                    pass
                            read_ok = False
                        finally:
                            conn.close()
                    if read_ok:
                        now_sec = int(time.time())
                        buckets = _compact_msg_buckets(buckets, now_sec=now_sec)
                        conn_buckets: dict[tuple[str, int], int] = {}
                        for (_, c_name, b_sec), cnt in buckets.items():
                            ck = (c_name, b_sec)
                            conn_buckets[ck] = conn_buckets.get(ck, 0) + cnt
                        entry = {
                            "stamp": stamp,
                            "maxId": last_id,
                            "msgCount": db_count,
                            "buckets": buckets,
                            "connBuckets": conn_buckets,
                            "rollupCutoffSec": now_sec - _MSG_TOOL_ROLLUP_AGE_SEC,
                        }
                        with self._lock:
                            self._msg_tool_cache[prof] = entry
                    elif entry is None:
                        continue

            sessions_by_prof_sid = snap.get("sessionsByProfSid") or {}
            rollup_cutoff = int(entry.get("rollupCutoffSec") or 0)
            if not workspace and session_keys_set is None:
                for (c_name, b_sec), cnt in entry["connBuckets"].items():
                    bucket_span = 86_400 if (rollup_cutoff > 0 and b_sec < rollup_cutoff) else 600
                    bucket_start_ms = b_sec * 1000
                    bucket_end_ms = (b_sec + bucket_span) * 1000
                    if bucket_end_ms <= from_ms or bucket_start_ms > to_ms:
                        continue
                    out.append(
                        {
                            "sessionId": "",
                            "agent": agent_tag,
                            "connector": c_name,
                            "toolName": c_name,
                            "ts": max(from_ms, bucket_start_ms),
                            "calls": cnt,
                        }
                    )
            else:
                for (sid, c_name, b_sec), cnt in entry["buckets"].items():
                    bucket_span = 86_400 if (rollup_cutoff > 0 and b_sec < rollup_cutoff) else 600
                    bucket_start_ms = b_sec * 1000
                    bucket_end_ms = (b_sec + bucket_span) * 1000
                    if bucket_end_ms <= from_ms or bucket_start_ms > to_ms:
                        continue
                    if session_keys_set is not None and (prof, sid) not in session_keys_set:
                        continue
                    srec_match = sessions_by_prof_sid.get((prof, sid)) or sessions_by_sid.get(sid)
                    if not _matches_session(srec_match, agent_tag):
                        continue
                    out.append(
                        {
                            "sessionId": sid,
                            "agent": agent_tag,
                            "connector": c_name,
                            "toolName": c_name,
                            "ts": max(from_ms, bucket_start_ms),
                            "calls": cnt,
                        }
                    )
        return out

    def query_session_tools(
        self,
        snap: dict[str, Any],
        session_id: str,
        limit: int = 80,
        profile: Optional[str] = None,
        *,
        exact_profile: bool = False,
        return_total: bool = False,
    ) -> Any:
        """Fast indexed lookup of a single session's tool calls from raw ``messages`` across matching profiles."""
        sessions_by_prof_sid = snap.get("sessionsByProfSid") or {}
        candidates: list[str] = []
        seen_paths: set[str] = set()

        def _add_candidate(path_str: str) -> None:
            if path_str and path_str not in seen_paths:
                seen_paths.add(path_str)
                candidates.append(path_str)

        if profile is not None:
            raw_prof = str(profile)
            if not raw_prof.strip():
                return ([], 0) if return_total else []

            available_profiles: set[str] = {str(p_name) for p_name, _, _ in (snap.get("stateDbs") or ())}
            available_profiles.update(str(p_name) for p_name, _ in sessions_by_prof_sid)

            resolved_prof: Optional[str] = None
            if exact_profile:
                if raw_prof in available_profiles:
                    resolved_prof = raw_prof
            else:
                if raw_prof in available_profiles:
                    resolved_prof = raw_prof
                elif raw_prof.lower().startswith("hermes:"):
                    stripped = raw_prof[7:]
                    if stripped.strip() and stripped in available_profiles:
                        resolved_prof = stripped
            if not resolved_prof:
                return ([], 0) if return_total else []

            hit = sessions_by_prof_sid.get((resolved_prof, session_id))
            if hit and hit.get("dbPath"):
                _add_candidate(hit["dbPath"])
            else:
                for p_name, p_path, _ in snap.get("stateDbs") or ():
                    if str(p_name) == resolved_prof:
                        _add_candidate(p_path)
            if not candidates:
                return ([], 0) if return_total else []
        else:
            for (prof, sid), rec in sessions_by_prof_sid.items():
                if sid == session_id and rec.get("dbPath"):
                    _add_candidate(rec["dbPath"])
            if not candidates:
                srec = snap["sessionsBySid"].get(session_id)
                if srec and srec.get("dbPath"):
                    _add_candidate(srec["dbPath"])
                else:
                    for _, p, _ in snap["stateDbs"]:
                        _add_candidate(p)

        out: list[dict[str, Any]] = []
        total_count = 0
        multi_db = len(candidates) > 1
        for path_str in candidates:
            conn = _open_readonly_sqlite(Path(path_str))
            if conn is None:
                continue
            try:
                tables = {
                    r["name"]
                    for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
                }
                if "messages" not in tables:
                    continue
                m_cols = {c["name"] for c in conn.execute("PRAGMA table_info(messages)").fetchall()}
                if "session_id" not in m_cols or "tool_name" not in m_cols or "timestamp" not in m_cols:
                    continue
                if return_total:
                    cnt_row = conn.execute(
                        """
                        SELECT COUNT(*) AS cnt
                        FROM messages
                        WHERE session_id = ? AND tool_name IS NOT NULL AND tool_name != ''
                        """,
                        (session_id,),
                    ).fetchone()
                    total_count += safe_int(cnt_row["cnt"] if cnt_row else 0, 0)
                id_expr = "id" if "id" in m_cols else "rowid AS id"
                eff_expr = "effect_disposition" if "effect_disposition" in m_cols else "'' AS effect_disposition"
                db_tag = _stable_hash(path_str)[:6] if multi_db else ""
                for r in conn.execute(
                    f"""
                    SELECT {id_expr}, tool_name, timestamp, {eff_expr}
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
                            "id": f"msg-{db_tag}-{r['id']}" if db_tag else f"msg-{r['id']}",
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
        if multi_db and len(out) > 1:
            out.sort(key=lambda item: item["ts"], reverse=True)
            out = out[:limit]
        if return_total:
            return out, max(total_count, len(out))
        return out
