"""Unit tests for RawHermesReader, sqlite_utils, and ProjectRegistry (Phase 3)."""
from __future__ import annotations

import os
import sqlite3
import sys
import time
from pathlib import Path

import pytest

PLUGIN_ROOT = Path(__file__).resolve().parent.parent
if str(PLUGIN_ROOT) not in sys.path:
    sys.path.insert(0, str(PLUGIN_ROOT))

from dashboard.agent_monitor_core.pricing import PricingEngine  # noqa: E402
from dashboard.agent_monitor_core.projects import (  # noqa: E402
    canonicalize_project_key,
    load_hermes_project_registry,
)
from dashboard.agent_monitor_core.raw_reader import (  # noqa: E402
    RawHermesReader,
    _compact_msg_buckets,
)
from dashboard.agent_monitor_core.sqlite_utils import (  # noqa: E402
    open_readonly_sqlite,
    stat_sqlite_pair,
)


def _init_state_db(db_path: Path, *, with_effect_disposition: bool = True) -> sqlite3.Connection:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path))
    eff_col = ", effect_disposition TEXT" if with_effect_disposition else ""
    conn.executescript(
        f"""
        PRAGMA journal_mode=WAL;
        CREATE TABLE sessions (
            id TEXT PRIMARY KEY,
            parent_session_id TEXT,
            source TEXT,
            display_name TEXT,
            title TEXT,
            model TEXT,
            billing_provider TEXT,
            billing_base_url TEXT,
            billing_mode TEXT,
            started_at REAL,
            ended_at REAL,
            last_activity_at REAL,
            end_reason TEXT,
            message_count INTEGER,
            tool_call_count INTEGER,
            api_call_count INTEGER,
            input_tokens INTEGER,
            output_tokens INTEGER,
            cache_read_tokens INTEGER,
            cache_write_tokens INTEGER,
            reasoning_tokens INTEGER,
            cwd TEXT,
            git_repo_root TEXT,
            git_branch TEXT,
            estimated_cost_usd REAL,
            actual_cost_usd REAL,
            project_id TEXT
        );
        CREATE TABLE session_model_usage (
            session_id TEXT,
            model TEXT,
            billing_provider TEXT,
            billing_base_url TEXT,
            billing_mode TEXT,
            task TEXT,
            api_call_count INTEGER,
            input_tokens INTEGER,
            output_tokens INTEGER,
            cache_read_tokens INTEGER,
            cache_write_tokens INTEGER,
            reasoning_tokens INTEGER,
            estimated_cost_usd REAL,
            actual_cost_usd REAL,
            first_seen REAL,
            last_seen REAL
        );
        CREATE TABLE messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id TEXT,
            role TEXT,
            content TEXT,
            tool_name TEXT,
            timestamp REAL{eff_col}
        );
        """
    )
    return conn


def test_six_col_smu_pk_aux_only_fallback_and_unified_cache_detail(tmp_path: Path):
    hh = tmp_path / "hh"
    dd = tmp_path / "dd"
    hh.mkdir()
    dd.mkdir()
    now = time.time()

    conn = _init_state_db(hh / "state.db")
    conn.execute(
        """
        INSERT INTO sessions (
            id, source, title, model, billing_provider, started_at, last_activity_at,
            message_count, api_call_count, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens
        ) VALUES ('s-multi', 'cli', 'Multi Endpoint', 'deepseek-v3', 'openrouter', ?, ?, 8, 4, 10000, 2000, 10000, 0)
        """,
        (now - 120, now - 10),
    )
    # Two SMU rows with same (session_id, model) but distinct billing_base_url & billing_mode
    conn.execute(
        """
        INSERT INTO session_model_usage VALUES (
            's-multi', 'deepseek-v3', 'openrouter', 'https://openrouter.ai/api/v1', 'api', '',
            2, 10000, 2000, 10000, 0, 0, 0, 0, ?, ?
        )
        """,
        (now - 120, now - 60),
    )
    conn.execute(
        """
        INSERT INTO session_model_usage VALUES (
            's-multi', 'deepseek-v3', 'openrouter', 'https://backup.openrouter.ai/api/v1', 'byok', '',
            2, 5000, 1000, 0, 0, 0, 0, 0, ?, ?
        )
        """,
        (now - 50, now - 10),
    )
    # Session with ONLY an aux SMU row -> main session fallback must still be emitted with hash6 suffix!
    conn.execute(
        """
        INSERT INTO sessions (
            id, source, title, model, billing_provider, started_at, last_activity_at,
            message_count, api_call_count, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens
        ) VALUES ('s-aux-only-long-session-id', 'cli', 'Aux Only', 'deepseek-v3', 'deepseek', ?, ?, 5, 3, 20000, 4000, 20000, 0)
        """,
        (now - 90, now - 5),
    )
    conn.execute(
        """
        INSERT INTO session_model_usage VALUES (
            's-aux-only-long-session-id', 'deepseek-v3', 'deepseek', '', '', 'summarize',
            1, 1000, 200, 0, 0, 0, 0, 0, ?, ?
        )
        """,
        (now - 90, now - 5),
    )
    conn.commit()
    conn.close()

    pricing = PricingEngine(dd)
    reader = RawHermesReader(hh, pricing)
    snap = reader.get_snapshot()

    multi_recs = [r for r in snap["usageRecords"] if r["sessionId"] == "s-multi"]
    assert len(multi_recs) == 2
    assert len({r["id"] for r in multi_recs}) == 2  # zero PK collision
    cached_rec = next(r for r in multi_recs if r["cacheReadTokens"] == 10000)
    # Prompt cache hit = 10000 / (10000 + 10000 + 0) = 50.0%
    assert "cache 50.0%" in cached_rec["detail"]

    aux_recs = [r for r in snap["usageRecords"] if r["sessionId"] == "s-aux-only-long-session-id"]
    assert {r["recordKind"] for r in aux_recs} == {"aux", "main"}
    main_fb = next(r for r in aux_recs if r["recordKind"] == "main")
    assert main_fb["id"].startswith("raw-default-s-s-aux-only-long--")
    assert len(main_fb["id"].rsplit("-", 1)[-1]) == 6
    assert "cache 50.0%" in main_fb["detail"]


def test_two_stage_incremental_profile_rebuild_and_cross_profile_inheritance(tmp_path: Path, monkeypatch):
    hh = tmp_path / "hh"
    dd = tmp_path / "dd"
    hh.mkdir()
    dd.mkdir()
    now = time.time()

    c1 = _init_state_db(hh / "state.db")
    c1.execute(
        """
        INSERT INTO sessions (
            id, parent_session_id, source, title, model, started_at, last_activity_at,
            api_call_count, input_tokens, output_tokens, git_repo_root
        ) VALUES ('p-parent', '', 'cli', 'Parent', 'deepseek-v3', ?, ?, 1, 1000, 200, '/work/projects/my-app')
        """,
        (now - 100, now - 50),
    )
    c1.commit()
    c1.close()

    c2 = _init_state_db(hh / "profiles" / "worker" / "state.db")
    c2.execute(
        """
        INSERT INTO sessions (
            id, parent_session_id, source, title, model, started_at, last_activity_at,
            api_call_count, input_tokens, output_tokens
        ) VALUES ('p-child', 'p-parent', 'cli', 'Child', 'deepseek-v3', ?, ?, 1, 1000, 200)
        """,
        (now - 80, now - 20),
    )
    c2.commit()
    c2.close()

    reader = RawHermesReader(hh, PricingEngine(dd))
    opened_paths: list[str] = []
    orig_open = open_readonly_sqlite

    def spy_open(p: Path):
        opened_paths.append(str(p))
        return orig_open(p)

    monkeypatch.setattr("dashboard.agent_monitor_core.raw_reader._open_readonly_sqlite", spy_open)

    # Default (include_all_profiles=False): reads ONLY the active profile (default), never sibling profiles
    snap_active = reader.get_snapshot()
    assert snap_active["diagnostics"]["includeAllProfiles"] is False
    assert snap_active["diagnostics"]["profiles"] == ["default"]
    assert ("worker", "p-child") not in snap_active["sessionsByProfSid"]
    assert len(opened_paths) == 1

    # Opt-in (include_all_profiles=True): expands to all profiles & preserves cross-profile inheritance
    opened_paths.clear()
    snap1 = reader.get_snapshot(include_all_profiles=True)
    assert snap1["diagnostics"]["includeAllProfiles"] is True
    child1 = snap1["sessionsByProfSid"][("worker", "p-child")]
    assert child1["project"] == "my-app"  # inherited from default profile's parent_session_id!
    assert len(opened_paths) == 1  # default profile Stage-1 reused; only worker DB opened!

    # Cache hit -> zero SQLite opens
    opened_paths.clear()
    snap_hit = reader.get_snapshot(include_all_profiles=True)
    assert snap_hit is snap1
    assert opened_paths == []

    # Mutate ONLY default profile -> worker profile's Stage-1 cache is reused (only default DB opened!),
    # yet Stage-2 re-runs cross-profile inheritance so worker child inherits the updated project!
    c1 = sqlite3.connect(str(hh / "state.db"))
    c1.execute("UPDATE sessions SET git_repo_root = '/work/projects/renamed-app' WHERE id = 'p-parent'")
    c1.commit()
    c1.close()
    # Bump mtime explicitly in case filesystem timestamp granularity is coarse
    st = (hh / "state.db").stat()
    os.utime(hh / "state.db", ns=(st.st_atime_ns, st.st_mtime_ns + 1_000_000))

    opened_paths.clear()
    snap2 = reader.get_snapshot(include_all_profiles=True)
    assert len(opened_paths) == 1
    assert opened_paths[0].endswith("/hh/state.db")
    assert snap2["sessionsByProfSid"][("worker", "p-child")]["project"] == "renamed-app"


def test_transient_sqlite_error_never_poisons_snapshot_or_short_tool_cache(tmp_path: Path, monkeypatch):
    hh = tmp_path / "hh"
    dd = tmp_path / "dd"
    hh.mkdir()
    dd.mkdir()
    now = time.time()

    c = _init_state_db(hh / "state.db")
    c.execute(
        """
        INSERT INTO sessions (
            id, source, title, model, started_at, last_activity_at,
            message_count, tool_call_count, api_call_count, input_tokens, output_tokens
        ) VALUES ('s1', 'cli', 'T1', 'deepseek-v3', ?, ?, 2, 1, 1, 1000, 100)
        """,
        (now - 60, now - 10),
    )
    c.execute(
        "INSERT INTO messages (session_id, role, content, tool_name, timestamp) VALUES ('s1', 'tool', '', 'terminal', ?)",
        (now - 30,),
    )
    c.commit()
    c.close()

    reader = RawHermesReader(hh, PricingEngine(dd))

    # 1. Simulate transient SQLite open failure -> snapshot must NOT be cached
    monkeypatch.setattr("dashboard.agent_monitor_core.raw_reader._open_readonly_sqlite", lambda p: None)
    snap_bad = reader.get_snapshot()
    assert snap_bad["usageRecords"] == []
    assert reader._snapshot_key is None
    assert snap_bad["snapshotKey"][0] == "incomplete"

    # 2. Restore normal SQLite open -> next call immediately recovers full data!
    monkeypatch.setattr("dashboard.agent_monitor_core.raw_reader._open_readonly_sqlite", open_readonly_sqlite)
    snap_ok = reader.get_snapshot()
    assert len(snap_ok["usageRecords"]) == 1
    assert reader._snapshot_key is not None

    # 3. Simulate transient error on short-window tool buckets -> _short_tool_cache must stay empty
    monkeypatch.setattr("dashboard.agent_monitor_core.raw_reader._open_readonly_sqlite", lambda p: None)
    tb_bad = reader.query_tool_buckets(snap_ok, from_ms=int((now - 120) * 1000), to_ms=int((now + 10) * 1000))
    assert tb_bad == []
    assert len(reader._short_tool_cache) == 0

    monkeypatch.setattr("dashboard.agent_monitor_core.raw_reader._open_readonly_sqlite", open_readonly_sqlite)
    tb_ok = reader.query_tool_buckets(snap_ok, from_ms=int((now - 120) * 1000), to_ms=int((now + 10) * 1000))
    assert sum(b["calls"] for b in tb_ok) == 1
    assert len(reader._short_tool_cache) == 1


def test_long_window_watermark_wal_snapshot_deletion_reset_and_compaction(tmp_path: Path):
    hh = tmp_path / "hh"
    dd = tmp_path / "dd"
    hh.mkdir()
    dd.mkdir()
    now = time.time()

    db_path = hh / "state.db"
    c = _init_state_db(db_path, with_effect_disposition=False)
    c.execute(
        """
        INSERT INTO sessions (
            id, source, title, model, started_at, last_activity_at,
            message_count, tool_call_count, api_call_count, input_tokens, output_tokens
        ) VALUES ('s1', 'cli', 'T1', 'deepseek-v3', ?, ?, 3, 2, 1, 1000, 100)
        """,
        (now - 300, now - 10),
    )
    c.execute(
        "INSERT INTO messages (session_id, role, content, tool_name, timestamp) VALUES ('s1', 'tool', '', 'terminal', ?)",
        (now - 200,),
    )
    c.execute(
        "INSERT INTO messages (session_id, role, content, tool_name, timestamp) VALUES ('s1', 'tool', '', 'read_file', ?)",
        ((now - 100) * 1000.0,),  # ms timestamp!
    )
    c.commit()
    c.close()

    # 5-tuple stat stamp
    st5 = stat_sqlite_pair(db_path)
    assert len(st5) == 5 and st5[0] > 0 and st5[2] > 0

    reader = RawHermesReader(hh, PricingEngine(dd))
    snap = reader.get_snapshot()

    # Missing effect_disposition column tolerated cleanly
    tools = reader.query_session_tools(snap, "s1", limit=10)
    assert len(tools) == 2

    # Initial long-window scan sees 2 calls
    from_ms = int((now - 40 * 86_400) * 1000)
    to_ms = int((now + 60) * 1000)
    b1 = reader.query_tool_buckets(snap, from_ms=from_ms, to_ms=to_ms)
    assert sum(x["calls"] for x in b1) == 2
    assert reader._msg_tool_cache["default"]["msgCount"] == 2

    # Incremental append of 1 row -> watermark advances without double-counting (total == 3)
    c = sqlite3.connect(str(db_path))
    c.execute(
        "INSERT INTO messages (session_id, role, content, tool_name, timestamp) VALUES ('s1', 'tool', '', 'web_search', ?)",
        (now - 50,),
    )
    c.commit()
    c.close()
    st = db_path.stat()
    os.utime(db_path, ns=(st.st_atime_ns, st.st_mtime_ns + 2_000_000))
    snap2 = reader.get_snapshot()
    b2 = reader.query_tool_buckets(snap2, from_ms=from_ms, to_ms=to_ms)
    assert sum(x["calls"] for x in b2) == 3

    # Row deletion lowers COUNT(*) even though MAX(id) stays the same -> watermark resets cleanly (total == 2)
    c = sqlite3.connect(str(db_path))
    c.execute("DELETE FROM messages WHERE tool_name = 'terminal'")
    c.commit()
    c.close()
    st = db_path.stat()
    os.utime(db_path, ns=(st.st_atime_ns, st.st_mtime_ns + 4_000_000))
    snap3 = reader.get_snapshot()
    b3 = reader.query_tool_buckets(snap3, from_ms=from_ms, to_ms=to_ms)
    assert sum(x["calls"] for x in b3) == 2

    # _compact_msg_buckets rolls up >30d buckets to daily resolution
    old_day_base = (int(now) - 45 * 86_400) // 86_400 * 86_400
    raw_buckets = {
        ("s1", "SHELL", old_day_base + 600): 2,
        ("s1", "SHELL", old_day_base + 1200): 3,
        ("s1", "SHELL", int(now) - 600): 4,
    }
    compacted = _compact_msg_buckets(raw_buckets, now_sec=int(now))
    assert compacted[("s1", "SHELL", old_day_base)] == 5
    assert compacted[("s1", "SHELL", int(now) - 600)] == 4


def test_cross_profile_session_isolation_and_project_registry_invariants(tmp_path: Path):
    hh = tmp_path / "hh"
    dd = tmp_path / "dd"
    hh.mkdir()
    dd.mkdir()
    now = time.time()

    # Same session_id 'shared-sid' exists in both default & neon profiles with different tools
    for prof_dir, tool_name in ((hh, "terminal"), (hh / "profiles" / "neon", "read_file")):
        c = _init_state_db(prof_dir / "state.db")
        c.execute(
            """
            INSERT INTO sessions (
                id, source, title, model, started_at, last_activity_at,
                message_count, tool_call_count, api_call_count, input_tokens, output_tokens
            ) VALUES ('shared-sid', 'cli', 'Shared', 'deepseek-v3', ?, ?, 2, 1, 1, 1000, 100)
            """,
            (now - 60, now - 10),
        )
        c.execute(
            "INSERT INTO messages (session_id, role, content, tool_name, timestamp) VALUES ('shared-sid', 'tool', '', ?, ?)",
            (tool_name, now - 20),
        )
        c.commit()
        c.close()

    # Projects DBs:
    # - default has project 'neon' (matches profile name 'neon'!) with pid '1' and folder '~/Code/neon'
    # - profile 'neon' has project 'other-proj' with same pid '1' and folder '/opt/CaseSensitive/App'
    for prof_dir, pid, slug, folder in (
        (hh, "1", "neon", "~/Code/neon"),
        (hh / "profiles" / "neon", "1", "other-proj", "/opt/CaseSensitive/App"),
    ):
        pc = sqlite3.connect(str(prof_dir / "projects.db"))
        # Intentionally omit optional 'archived' column to verify defensive PRAGMA table_info
        pc.executescript(
            """
            CREATE TABLE projects (id TEXT PRIMARY KEY, slug TEXT, name TEXT, board_slug TEXT, primary_path TEXT);
            """
        )
        pc.execute("INSERT INTO projects VALUES (?, ?, ?, ?, ?)", (pid, slug, slug, slug, folder))
        pc.commit()
        pc.close()

    # Default (include_all_profiles=False) on named profile reads ONLY that profile's DBs
    reg_neon_only = load_hermes_project_registry(hh / "profiles" / "neon")
    assert set(reg_neon_only.projects_by_key.keys()) == {"other-proj"}
    assert "neon" not in reg_neon_only.projects_by_key

    # Opt-in cross-profile registry (include_all_profiles=True)
    reg = load_hermes_project_registry(
        hh,
        aliases={"Legacy_Alias": "Canonical Target"},
        ignored_names=["Scratch Space"],
        include_all_profiles=True,
    )
    # Profile-named registered project 'neon' is preserved
    assert "neon" in reg.projects_by_key
    assert reg.is_non_project_name("neon") is False
    # (profile, pid) isolation + ambiguous global fallback returns ""
    assert reg.resolve_project(project_id="1", profile="default") == "neon"
    assert reg.resolve_project(project_id="1", profile="neon") == "other-proj"
    assert reg.resolve_project_id("1") == ""
    # Normalized ignored_names & alias values
    assert "scratch-space" in reg.ignored_names
    assert canonicalize_project_key("legacy-alias", aliases=reg.aliases) == "canonical-target"
    # Tilde expansion in add_folder / resolve_folder_path
    home_expanded = str(Path("~/Code/neon/sub").expanduser())
    assert reg.resolve_folder_path(home_expanded) == "neon"
    # POSIX case sensitivity preserved
    assert reg.resolve_folder_path("/opt/CaseSensitive/App/src") == "other-proj"
    if os.name != "nt":
        assert reg.resolve_folder_path("/opt/casesensitive/app/src") == ""

    # RawHermesReader defaults to active profile only; opt-in isolates (profile, sid) across both profiles
    reader_neon = RawHermesReader(hh / "profiles" / "neon", PricingEngine(dd))
    snap_neon_only = reader_neon.get_snapshot()
    assert set(snap_neon_only["sessionsByProfSid"].keys()) == {("neon", "shared-sid")}

    reader = RawHermesReader(hh, PricingEngine(dd))
    snap = reader.get_snapshot(include_all_profiles=True)
    assert ("default", "shared-sid") in snap["sessionsByProfSid"]
    assert ("neon", "shared-sid") in snap["sessionsByProfSid"]
    all_tools = reader.query_session_tools(snap, "shared-sid", limit=10)
    assert {t["action"] for t in all_tools} == {"terminal", "read_file"}
    neon_tools = reader.query_session_tools(snap, "shared-sid", limit=10, profile="neon")
    assert [t["action"] for t in neon_tools] == ["read_file"]
