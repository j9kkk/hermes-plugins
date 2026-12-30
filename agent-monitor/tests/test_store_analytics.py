"""Unit tests for TelemetryStore and modular analytics pipelines (Phase 3)."""
from __future__ import annotations

import sqlite3
import sys
import threading
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

PLUGIN_ROOT = Path(__file__).resolve().parent.parent
if str(PLUGIN_ROOT) not in sys.path:
    sys.path.insert(0, str(PLUGIN_ROOT))

from dashboard.agent_monitor_core.analytics_common import compute_cache_hit_pct  # noqa: E402
from dashboard.agent_monitor_core.store import TelemetryStore  # noqa: E402


def _setup_rich_fixture(tmp_path: Path) -> tuple[Path, Path, float]:
    hh = tmp_path / "hermes_home"
    dd = tmp_path / "am_data"
    hh.mkdir()
    dd.mkdir()
    now = time.time()

    # Register two projects: proj-a and proj-b
    pconn = sqlite3.connect(str(hh / "projects.db"))
    pconn.executescript(
        """
        CREATE TABLE projects (
            id TEXT PRIMARY KEY, slug TEXT, name TEXT,
            board_slug TEXT, primary_path TEXT, archived INTEGER DEFAULT 0
        );
        """
    )
    pconn.execute("INSERT INTO projects VALUES ('pa', 'proj-a', 'Project A', 'proj-a', '/work/proj-a', 0)")
    pconn.execute("INSERT INTO projects VALUES ('pb', 'proj-b', 'Project B', 'proj-b', '/work/proj-b', 0)")
    pconn.commit()
    pconn.close()

    conn = sqlite3.connect(str(hh / "state.db"))
    conn.executescript(
        """
        CREATE TABLE sessions (
            id TEXT PRIMARY KEY, parent_session_id TEXT, source TEXT, model TEXT,
            billing_provider TEXT, billing_base_url TEXT, title TEXT,
            started_at REAL, ended_at REAL, last_activity_at REAL,
            message_count INTEGER, tool_call_count INTEGER, api_call_count INTEGER,
            input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER,
            cache_write_tokens INTEGER, reasoning_tokens INTEGER,
            cwd TEXT, git_repo_root TEXT, project_id TEXT,
            estimated_cost_usd REAL, actual_cost_usd REAL
        );
        CREATE TABLE session_model_usage (
            session_id TEXT, model TEXT, billing_provider TEXT, billing_base_url TEXT,
            billing_mode TEXT, task TEXT, api_call_count INTEGER,
            input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER,
            cache_write_tokens INTEGER, reasoning_tokens INTEGER,
            estimated_cost_usd REAL, actual_cost_usd REAL, first_seen REAL, last_seen REAL
        );
        CREATE TABLE messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT, role TEXT,
            content TEXT, tool_name TEXT, timestamp REAL
        );
        """
    )
    # All sessions use identical prompt cache split: input=100k, cache_read=200k, cache_write=100k
    # -> prompt = 400k, cachePct = 200k / 400k = 50.0%
    # Root session in proj-a (started 2h ago, last active 30s ago -> wall clamp test)
    conn.execute(
        """
        INSERT INTO sessions VALUES (
            's-a1', '', 'cli', 'deepseek-v3', 'deepseek', '', 'Alpha Core Build',
            ?, ?, ?, 12, 6, 4, 100000, 20000, 200000, 100000, 8000,
            '/work/proj-a', '/work/proj-a', 'pa', 0, 0
        )
        """,
        (now - 7200, now - 30, now - 30),
    )
    conn.execute(
        """
        INSERT INTO session_model_usage VALUES (
            's-a1', 'deepseek-v3', 'deepseek', '', '', '', 4,
            100000, 20000, 200000, 100000, 8000, 0, 0, ?, ?
        )
        """,
        (now - 240, now - 30),
    )
    # Child session in proj-a (LOCAL free ollama model -> counts in pricedCoveragePct!)
    conn.execute(
        """
        INSERT INTO sessions VALUES (
            's-a2', 's-a1', 'cli', 'ollama/llama3:8b', 'ollama', 'http://127.0.0.1:11434/v1', 'Local Helper',
            ?, ?, ?, 4, 2, 2, 100000, 10000, 200000, 100000, 0,
            '/work/proj-a', '/work/proj-a', 'pa', 0, 0
        )
        """,
        (now - 180, now - 20, now - 20),
    )
    # Session in proj-b (external project session linked into proj-a's Kanban chain!)
    conn.execute(
        """
        INSERT INTO sessions VALUES (
            's-b1', '', 'cli', 'claude-sonnet-4-5', 'anthropic', '', 'Beta External Work',
            ?, ?, ?, 6, 2, 3, 100000, 30000, 200000, 100000, 4000,
            '/work/proj-b', '/work/proj-b', 'pb', 0, 0
        )
        """,
        (now - 150, now - 15, now - 15),
    )
    conn.execute(
        """
        INSERT INTO session_model_usage VALUES (
            's-b1', 'claude-sonnet-4-5', 'anthropic', '', '', '', 3,
            100000, 30000, 200000, 100000, 4000, 0, 0, ?, ?
        )
        """,
        (now - 150, now - 15),
    )
    conn.commit()
    conn.close()

    # Kanban board for proj-a:
    # - 3-level hierarchy: t_root (s-a1) -> t_mid (no own session) -> t_leaf (s-b1, external project!)
    # - Cycle component: t_c1 (s-a1) <-> t_c2
    kb_dir = hh / "kanban" / "boards" / "proj-a"
    kb_dir.mkdir(parents=True)
    kconn = sqlite3.connect(str(kb_dir / "kanban.db"))
    kconn.executescript(
        """
        CREATE TABLE tasks (
            id TEXT PRIMARY KEY, title TEXT, status TEXT, assignee TEXT,
            workflow_template_id TEXT, session_id TEXT, workspace_path TEXT,
            created_at REAL, started_at REAL, completed_at REAL
        );
        CREATE TABLE task_links (parent_id TEXT, child_id TEXT);
        """
    )
    kconn.execute("INSERT INTO tasks VALUES ('t_root', 'Release Train', 'done', 'default', '', 's-a1', '', 1, 1, 2)")
    kconn.execute("INSERT INTO tasks VALUES ('t_mid', 'Integration Stage', 'done', 'default', '', '', '', 2, 2, 3)")
    kconn.execute("INSERT INTO tasks VALUES ('t_leaf', 'Cross Repo Fix', 'done', 'default', '', 's-b1', '', 3, 3, 4)")
    kconn.execute("INSERT INTO tasks VALUES ('t_c1', 'Cyclic Node One', 'done', 'default', '', 's-a1', '', 4, 4, 5)")
    kconn.execute("INSERT INTO tasks VALUES ('t_c2', 'Cyclic Node Two', 'done', 'default', '', '', '', 5, 5, 6)")
    kconn.execute("INSERT INTO task_links VALUES ('t_root', 't_mid')")
    kconn.execute("INSERT INTO task_links VALUES ('t_mid', 't_leaf')")
    kconn.execute("INSERT INTO task_links VALUES ('t_c1', 't_c2')")
    kconn.execute("INSERT INTO task_links VALUES ('t_c2', 't_c1')")
    kconn.commit()
    kconn.close()

    return hh, dd, now


def test_unified_cache_pct_across_all_six_endpoints_and_cost_summary_contracts(tmp_path: Path):
    hh, dd, now = _setup_rich_fixture(tmp_path)
    store = TelemetryStore(dd, hermes_home=hh)
    try:
        assert compute_cache_hit_pct(100000, 200000, 100000) == 50.0

        # 1. HUD query()
        hud = store.query({"range": "15m"})
        assert hud["kpis"]["cacheHitPct"] == 50.0
        assert hud["funnel"]["tokens"]["cacheHitPct"] == 50.0
        # s-a1 started 2h ago; clamped to 15m window overlap (~870s) + s-a2 (160s) + s-b1 (135s) ~= 0.32h
        # (without clamping, s-a1 alone would hit 1800s -> total ~0.58h!)
        assert 0.20 <= hud["kpis"]["activeHours"] <= 0.40

        # 2. get_live_pulse()
        pulse = store.get_live_pulse("s-a1", tz_offset_min=-480)
        assert pulse["today"]["cacheHitPct"] == 50.0
        assert pulse["session"]["cacheHitPct"] == 50.0

        # 3. get_session_row_badges()
        s_badges = store.get_session_row_badges()
        assert s_badges["sessions"]["s-a1"]["cachePct"] == 50.0

        # 4. get_profile_costs()
        p_costs = store.get_profile_costs({"range": "all"})
        assert p_costs["profiles"][0]["cachePct"] == 50.0

        # 5. get_project_costs()
        proj_costs = store.get_project_costs({"range": "all"})
        proj_a = next(p for p in proj_costs["projects"] if p["project"] == "proj-a")
        assert proj_a["cachePct"] == 50.0
        # proj-a's kanban chain includes external s-b1 (proj-b), so directCostUsd is NOT under-clamped
        # and kanbanExternalCostUsd captures the external session's cost!
        assert proj_a["kanbanCostUsd"] <= proj_a["costUsd"]
        assert proj_a["kanbanExternalCostUsd"] > 0.0
        assert round(proj_a["kanbanCostUsd"] + proj_a["directCostUsd"], 4) == proj_a["costUsd"]

        # 6. get_session_costs()
        sess_costs = store.get_session_costs({"range": "all", "limit": 2, "offset": 0})
        assert sess_costs["total"] == 3
        assert sess_costs["hasMore"] is True
        assert len(sess_costs["sessions"]) == 2
        s_a1 = next(s for s in store.get_session_costs({"range": "all"})["sessions"] if s["sessionId"] == "s-a1")
        assert s_a1["cachePct"] == 50.0
        assert s_a1["subagentCount"] == 1

        # Cost summary contracts: zero future buckets on 15m & 1m custom, pricedCoveragePct == 100.0 (LOCAL counts),
        # byModel[].outputTokens pure output + explicit reasoningTokens
        for rf in (
            {"range": "15m"},
            {"range": "custom", "from": int((now - 60) * 1000), "to": int(now * 1000)},
        ):
            summary = store.get_cost_summary(rf)
            assert all(b["ts"] < summary["filters"]["to"] for b in summary["series"])

        sum_all = store.get_cost_summary({"range": "all"})
        assert sum_all["totals"]["pricedCoveragePct"] == 100.0
        assert sum(m["outputTokens"] for m in sum_all["byModel"]) == sum_all["totals"]["outputTokens"]
        assert sum(m["reasoningTokens"] for m in sum_all["byModel"]) == sum_all["totals"]["reasoningTokens"]
        assert sum_all["totals"]["reasoningTokens"] == 12000
    finally:
        store.close()


def test_kanban_cycles_search_post_filter_totals_and_intermediate_badges(tmp_path: Path):
    hh, dd, _ = _setup_rich_fixture(tmp_path)
    store = TelemetryStore(dd, hermes_home=hh)
    try:
        kb_all = store.get_kanban_chain_costs({"range": "all"})
        ids = {c["taskId"] for c in kb_all["chains"]}
        assert "t_root" in ids
        assert "t_c1" in ids  # cycle component gets deterministic synthetic root

        # q matching ONLY Kanban task title (not in session titles!) returns matching chain & recomputed totals
        kb_title = store.get_kanban_chain_costs({"range": "all", "q": "Release Train"})
        assert kb_title["matchedChains"] == 1
        assert kb_title["chains"][0]["taskId"] == "t_root"
        # Totals match ONLY the filtered chain (no unshared split across excluded cycle chain!)
        assert kb_title["totalChainCostUsd"] == kb_title["chains"][0]["chainCostUsd"]

        # q matching linked session title ("Beta External Work") also matches the chain
        kb_sess = store.get_kanban_chain_costs({"range": "all", "q": "Beta External"})
        assert kb_sess["matchedChains"] == 1
        assert kb_sess["chains"][0]["taskId"] == "t_root"

        # Multi-level intermediate node badge gets recursive descendant cost from t_leaf
        badges = store.get_kanban_card_badges()
        assert badges["tasks"]["t_mid"]["chainCostUsd"] > 0.0
        assert badges["tasks"]["t_mid"]["childCount"] == 1
        assert badges["tasks"]["t_mid"]["isChainRoot"] is True
        assert "proj-a:t_mid" in badges["byBoardTask"]
    finally:
        store.close()


def test_deep_delegation_memoization_tz_offset_and_hud_concurrent_non_mutation(tmp_path: Path):
    hh = tmp_path / "hh_deep"
    dd = tmp_path / "dd_deep"
    hh.mkdir()
    dd.mkdir()

    # Build a 60-deep delegation tree + one session timed specifically between UTC+8 and UTC-5 midnights
    conn = sqlite3.connect(str(hh / "state.db"))
    conn.executescript(
        """
        CREATE TABLE sessions (
            id TEXT PRIMARY KEY, parent_session_id TEXT, source TEXT, model TEXT,
            billing_provider TEXT, billing_base_url TEXT, title TEXT,
            started_at REAL, ended_at REAL, last_activity_at REAL,
            message_count INTEGER, tool_call_count INTEGER, api_call_count INTEGER,
            input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER,
            cache_write_tokens INTEGER, reasoning_tokens INTEGER,
            estimated_cost_usd REAL, actual_cost_usd REAL
        );
        """
    )
    now = time.time()
    for i in range(60):
        sid = f"chain-{i:02d}"
        parent = f"chain-{i - 1:02d}" if i > 0 else ""
        conn.execute(
            """
            INSERT INTO sessions VALUES (
                ?, ?, 'cli', 'deepseek-v3', 'deepseek', '', ?,
                ?, ?, ?, 2, 0, 1, 10000, 1000, 0, 0, 0, 0, 0
            )
            """,
            (sid, parent, f"Node {i}", now - 100, now - 50, now - 50),
        )

    # Insert an event that is guaranteed to be "today" in UTC+14 (-840) and "yesterday" in UTC-12 (+720)
    # Pick a timestamp 30 minutes before UTC-12 midnight -> wait: check dynamically!
    now_utc = datetime.now(timezone.utc)
    mid_plus14 = now_utc.astimezone(timezone(timedelta(hours=14))).replace(hour=0, minute=0, second=0, microsecond=0)
    mid_minus12 = now_utc.astimezone(timezone(timedelta(hours=-12))).replace(hour=0, minute=0, second=0, microsecond=0)
    # Ensure boundary timestamp sits strictly between the two midnights
    lo_mid = min(mid_plus14, mid_minus12)
    hi_mid = max(mid_plus14, mid_minus12)
    between_ts = (lo_mid + (hi_mid - lo_mid) / 2).timestamp()
    conn.execute(
        """
        INSERT INTO sessions VALUES (
            'tz-edge', '', 'cli', 'deepseek-v3', 'deepseek', '', 'TZ Edge',
            ?, ?, ?, 2, 0, 1, 50000, 5000, 0, 0, 0, 0, 0
        )
        """,
        (between_ts, between_ts, between_ts),
    )
    conn.commit()
    conn.close()

    store = TelemetryStore(dd, hermes_home=hh)
    try:
        # 1. Memoized O(S+E) deep subtree: root sees all 59 descendants
        sc = store.get_session_costs({"range": "all", "limit": 100, "offset": 0})
        root = next(s for s in sc["sessions"] if s["sessionId"] == "chain-00")
        assert root["subagentCount"] == 59
        assert root["treeCostUsd"] > root["directCostUsd"] * 50

        # 2. JS tzOffsetMin sign convention produces distinct today counts across UTC+14 vs UTC-12
        pulse_p14 = store.get_live_pulse(tz_offset_min=-840)
        pulse_m12 = store.get_live_pulse(tz_offset_min=720)
        assert pulse_p14["today"]["activeSessions"] != pulse_m12["today"]["activeSessions"]

        # 3. HUD cache separates offset/limit slicing AND never shares mutable top-level dict
        h_p1 = store.query({"range": "all", "limit": 5, "offset": 0})
        h_p2 = store.query({"range": "all", "limit": 5, "offset": 5})
        assert len(h_p1["tasks"]) == 5
        assert len(h_p2["tasks"]) == 5
        assert h_p1["tasks"][0]["id"] != h_p2["tasks"][0]["id"]
        assert len(store._hud_cache) == 1  # both pages hit the SAME _hud_cache entry!

        # Concurrent callers mutating returned dicts never corrupt _hud_cache
        errors: list[Exception] = []

        def worker(idx: int) -> None:
            try:
                res = store.query({"range": "all", "limit": 10, "offset": 0})
                res[f"mut_{idx}"] = True
                assert "mut_0" not in store._hud_cache[next(iter(store._hud_cache))]
            except Exception as exc:  # pragma: no cover
                errors.append(exc)

        threads = [threading.Thread(target=worker, args=(i,)) for i in range(6)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        assert errors == []
    finally:
        store.close()


def test_t2_hud_session_cards_scoped_detail_aux_title_and_cross_profile_isolation(tmp_path: Path):
    """T2 AC:
    1. LIVE TASKS aggregates main + aux rows per (profile, sessionId) into 1 card with clean title.
    2. get_session_detail with same filter matches LIVE TASKS card exactly, while returning allTime + windowClipped
       and true totalConnectorCalls (105 total vs 80 capped rows).
    3. Newest [aux:prompt_suggestion] row never hijacks session title in HUD, Sessions, Traces, or Diagnostics.
    4. Cross-profile identical sessionId under include_all_profiles=True never merges in Pulse/Badges/HUD/Summary/Projects.
    5. Narrow HUD model filter scopes tool calls and zero-tool short window does not fabricate from sessions.tool_call_count.
    """
    hh = tmp_path / "hermes_root"
    dd = tmp_path / "am_data"
    worker_dir = hh / "profiles" / "worker"
    hh.mkdir(parents=True)
    worker_dir.mkdir(parents=True)
    dd.mkdir(parents=True)

    now = time.time()
    # Root (default) profile DB
    conn = sqlite3.connect(str(hh / "state.db"))
    conn.executescript(
        """
        CREATE TABLE sessions (
            id TEXT PRIMARY KEY, parent_session_id TEXT, source TEXT, model TEXT,
            billing_provider TEXT, billing_base_url TEXT, title TEXT,
            started_at REAL, ended_at REAL, last_activity_at REAL,
            message_count INTEGER, tool_call_count INTEGER, api_call_count INTEGER,
            input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER,
            cache_write_tokens INTEGER, reasoning_tokens INTEGER,
            cwd TEXT, git_repo_root TEXT, project_id TEXT,
            estimated_cost_usd REAL, actual_cost_usd REAL
        );
        CREATE TABLE session_model_usage (
            session_id TEXT, model TEXT, billing_provider TEXT, billing_base_url TEXT,
            billing_mode TEXT, task TEXT, api_call_count INTEGER,
            input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER,
            cache_write_tokens INTEGER, reasoning_tokens INTEGER,
            estimated_cost_usd REAL, actual_cost_usd REAL,
            first_seen REAL, last_seen REAL
        );
        CREATE TABLE messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT, role TEXT,
            tool_name TEXT, timestamp REAL, effect_disposition TEXT
        );
        """
    )
    # Session 1 (ppt-sess): main loop at now-30, aux:vision at now-20, aux:prompt_suggestion (NEWEST at now-5 -> must NOT hijack title!),
    # plus aux:title_generation at now-3600 (OUTSIDE 15m live window!). Also 105 tool messages!
    conn.execute(
        """INSERT INTO sessions VALUES (
            'ppt-sess', '', 'local', 'gemini-4-neon', 'custom', 'https://proxy.example/v1',
            '整理年终总结PPT和汇报素材', ?, NULL, ?, 69, 32, 90,
            400000, 100000, 1000000, 0, 30000, '/home/user', '', '', 0, 0
        )""",
        (now - 3600, now - 5),
    )
    conn.execute(
        """INSERT INTO session_model_usage VALUES (
            'ppt-sess', 'gemini-4-neon', 'custom', 'https://proxy.example/v1', '', '',
            90, 400000, 100000, 1000000, 0, 30000, 0, 0, ?, ?
        )""",
        (now - 3600, now - 30),
    )
    conn.execute(
        """INSERT INTO session_model_usage VALUES (
            'ppt-sess', 'agy-cli/gemini-4-neon', 'custom', 'https://proxy.example/v1/', '', 'vision',
            30, 300000, 80000, 0, 0, 40000, 0, 0, ?, ?
        )""",
        (now - 200, now - 20),
    )
    # Newest row is aux:prompt_suggestion (ts = now - 5) -> would previously hijack title!
    conn.execute(
        """INSERT INTO session_model_usage VALUES (
            'ppt-sess', 'gemini-4-neon', 'custom', 'https://proxy.example/v1', '', 'prompt_suggestion',
            5, 10000, 1000, 50000, 0, 900, 0, 0, ?, ?
        )""",
        (now - 200, now - 5),
    )
    # Old aux row outside 15m live window (now - 3600)
    conn.execute(
        """INSERT INTO session_model_usage VALUES (
            'ppt-sess', 'deepseek-v4.1-flash', 'sg-cpa', 'https://proxy.example/v1/', '', 'title_generation',
            1, 100000, 10000, 0, 0, 5000, 0, 0, ?, ?
        )""",
        (now - 3600, now - 3600),
    )
    for i in range(105):
        conn.execute(
            "INSERT INTO messages (session_id, role, tool_name, timestamp, effect_disposition) VALUES (?, 'tool', ?, ?, ?)",
            ("ppt-sess", "terminal" if i % 2 == 0 else "vision_analyze", now - 3000 + i, "error" if i == 104 else ""),
        )

    # Session 2 ('dup-sid') in default profile (with 0 tool messages in 15m window despite sessions.tool_call_count=9)
    conn.execute(
        """INSERT INTO sessions VALUES (
            'dup-sid', '', 'cli', 'deepseek-v3', 'deepseek', '',
            'Default Profile Dup', ?, NULL, ?, 4, 9, 2,
            100000, 10000, 0, 0, 0, '/work/alpha', '/work/alpha', '', 0, 0
        )""",
        (now - 60, now - 10),
    )
    conn.execute(
        """INSERT INTO session_model_usage VALUES (
            'dup-sid', 'deepseek-v3', 'deepseek', '', '', '',
            2, 100000, 10000, 0, 0, 0, 0, 0, ?, ?
        )""",
        (now - 60, now - 10),
    )
    conn.commit()
    conn.close()

    # Worker profile DB with IDENTICAL sessionId 'dup-sid'
    wconn = sqlite3.connect(str(worker_dir / "state.db"))
    wconn.executescript(
        """
        CREATE TABLE sessions (
            id TEXT PRIMARY KEY, parent_session_id TEXT, source TEXT, model TEXT,
            billing_provider TEXT, billing_base_url TEXT, title TEXT,
            started_at REAL, ended_at REAL, last_activity_at REAL,
            message_count INTEGER, tool_call_count INTEGER, api_call_count INTEGER,
            input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER,
            cache_write_tokens INTEGER, reasoning_tokens INTEGER,
            cwd TEXT, git_repo_root TEXT, project_id TEXT,
            estimated_cost_usd REAL, actual_cost_usd REAL
        );
        CREATE TABLE session_model_usage (
            session_id TEXT, model TEXT, billing_provider TEXT, billing_base_url TEXT,
            billing_mode TEXT, task TEXT, api_call_count INTEGER,
            input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER,
            cache_write_tokens INTEGER, reasoning_tokens INTEGER,
            estimated_cost_usd REAL, actual_cost_usd REAL,
            first_seen REAL, last_seen REAL
        );
        """
    )
    wconn.execute(
        """INSERT INTO sessions VALUES (
            'dup-sid', '', 'cli', 'gpt-5', 'openai', '',
            'Worker Profile Dup', ?, NULL, ?, 4, 0, 3,
            200000, 50000, 0, 0, 0, '/work/alpha', '/work/alpha', '', 0, 0
        )""",
        (now - 50, now - 8),
    )
    wconn.execute(
        """INSERT INTO session_model_usage VALUES (
            'dup-sid', 'gpt-5', 'openai', '', '', '',
            3, 200000, 50000, 0, 0, 0, 0, 0, ?, ?
        )""",
        (now - 50, now - 8),
    )
    wconn.commit()
    wconn.close()

    # Kanban boards in BOTH default and worker profiles to verify AC-2 clean titles & AC-3 cross-profile isolation
    kb_def = hh / "kanban" / "boards" / "alpha" / "kanban.db"
    kb_def.parent.mkdir(parents=True, exist_ok=True)
    kd = sqlite3.connect(str(kb_def))
    kd.executescript(
        """
        CREATE TABLE tasks (
            id TEXT PRIMARY KEY, title TEXT, status TEXT, assignee TEXT,
            workflow_template_id TEXT, session_id TEXT, workspace_path TEXT,
            created_at REAL, started_at REAL, completed_at REAL
        );
        CREATE TABLE task_links (parent_id TEXT, child_id TEXT);
        CREATE TABLE task_runs (id INTEGER PRIMARY KEY, task_id TEXT, profile TEXT, step_key TEXT, status TEXT, started_at REAL, ended_at REAL, metadata TEXT);
        """
    )
    # Unassigned task on default's board pointing to 'dup-sid' -> MUST bind ONLY to ('default', 'dup-sid'), never worker!
    kd.execute(
        "INSERT INTO tasks VALUES ('t_def_unassigned', 'Default Unassigned Dup', 'done', '', '', 'dup-sid', '/work/alpha', ?, ?, ?)",
        (now - 60, now - 60, now - 10),
    )
    # Task on default's board explicitly assigned to 'worker' pointing to 'dup-sid' -> MUST bind ONLY to ('worker', 'dup-sid')!
    kd.execute(
        "INSERT INTO tasks VALUES ('t_w_assigned', 'Worker Assigned Dup', 'done', 'worker', '', 'dup-sid', '/work/alpha', ?, ?, ?)",
        (now - 50, now - 50, now - 8),
    )
    kd.commit()
    kd.close()

    kb_ppt = hh / "kanban" / "boards" / "ppt-board" / "kanban.db"
    kb_ppt.parent.mkdir(parents=True, exist_ok=True)
    kp = sqlite3.connect(str(kb_ppt))
    kp.executescript(
        """
        CREATE TABLE tasks (
            id TEXT PRIMARY KEY, title TEXT, status TEXT, assignee TEXT,
            workflow_template_id TEXT, session_id TEXT, workspace_path TEXT,
            created_at REAL, started_at REAL, completed_at REAL
        );
        CREATE TABLE task_links (parent_id TEXT, child_id TEXT);
        CREATE TABLE task_runs (id INTEGER PRIMARY KEY, task_id TEXT, profile TEXT, step_key TEXT, status TEXT, started_at REAL, ended_at REAL, metadata TEXT);
        """
    )
    # Task pointing to ppt-sess (whose newest SMU row is aux:prompt_suggestion) -> session title in chain MUST stay clean!
    kp.execute(
        "INSERT INTO tasks VALUES ('t_ppt_chain', 'PPT Chain', 'done', 'default', '', 'ppt-sess', '/home/user', ?, ?, ?)",
        (now - 3600, now - 3600, now - 5),
    )
    kp.commit()
    kp.close()

    kb_w = worker_dir / "kanban" / "boards" / "worker-board" / "kanban.db"
    kb_w.parent.mkdir(parents=True, exist_ok=True)
    kw = sqlite3.connect(str(kb_w))
    kw.executescript(
        """
        CREATE TABLE tasks (
            id TEXT PRIMARY KEY, title TEXT, status TEXT, assignee TEXT,
            workflow_template_id TEXT, session_id TEXT, workspace_path TEXT,
            created_at REAL, started_at REAL, completed_at REAL
        );
        CREATE TABLE task_links (parent_id TEXT, child_id TEXT);
        CREATE TABLE task_runs (id INTEGER PRIMARY KEY, task_id TEXT, profile TEXT, step_key TEXT, status TEXT, started_at REAL, ended_at REAL, metadata TEXT);
        """
    )
    # Unassigned task on worker's own board pointing to 'dup-sid' -> MUST bind ONLY to ('worker', 'dup-sid'), never default!
    kw.execute(
        "INSERT INTO tasks VALUES ('t_w_unassigned', 'Worker Unassigned Dup', 'done', '', '', 'dup-sid', '/work/alpha', ?, ?, ?)",
        (now - 50, now - 50, now - 8),
    )
    kw.commit()
    kw.close()

    store = TelemetryStore(dd, hermes_home=hh, include_all_profiles=True)
    store_w = TelemetryStore(tmp_path / "am_data_w", hermes_home=worker_dir, include_all_profiles=True)
    try:
        # 1. LIVE TASKS aggregates ppt-sess (3 in-window rows) into 1 session card with clean title
        hud_live = store.query({"range": "live"})
        ppt_cards = [t for t in hud_live["tasks"] if t["sessionId"] == "ppt-sess"]
        assert len(ppt_cards) == 1
        card = ppt_cards[0]
        assert card["recordKind"] == "session"
        assert card["title"] == "整理年终总结PPT和汇报素材"  # NOT [aux:prompt_suggestion]!
        assert card["apiCalls"] == 90 + 30 + 5
        assert card["mainCalls"] == 90
        assert card["auxCalls"] == 35
        assert card["windowClipped"] is True
        assert card["allTimeApiCalls"] == 126
        assert card["allTimeCostUsd"] > card["costUsd"]

        # Fallback trace uses clean session title too (never [aux:...])
        assert all("[aux:" not in tr_item["message"] for tr_item in hud_live["traces"])

        # 2. Scoped get_session_detail matches LIVE TASKS card EXACTLY (to 6 decimals), while allTime has full lifecycle & true tool count 105
        det_live = store.get_session_detail("ppt-sess", profile="hermes:default", raw_filters={"range": "live"})
        assert det_live is not None
        assert det_live["scope"] == "filtered"
        assert det_live["windowClipped"] is True
        assert det_live["totalApiCalls"] == card["apiCalls"]
        assert det_live["totalTokens"] == card["tokens"]
        assert det_live["totalCostUsd"] == card["costUsd"]
        assert det_live["allTime"]["totalApiCalls"] == 126
        assert det_live["allTime"]["totalCostUsd"] == card["allTimeCostUsd"]
        assert len(det_live["connectorCalls"]) == 80
        assert det_live["totalConnectorCalls"] == 105

        # Unfiltered get_session_detail defaults to all-time
        det_all = store.get_session_detail("ppt-sess", profile="hermes:default")
        assert det_all is not None
        assert det_all["scope"] == "all"
        assert det_all["windowClipped"] is False
        assert det_all["totalApiCalls"] == 126
        assert det_all["totalConnectorCalls"] == 105

        # 3. Cost -> Sessions, Diagnostics & Kanban chains use clean session title (not [aux:prompt_suggestion])
        sc = store.get_session_costs({"range": "24h"})
        ppt_sc = next(s for s in sc["sessions"] if s["sessionId"] == "ppt-sess")
        assert ppt_sc["title"] == "整理年终总结PPT和汇报素材"
        diag = store.get_cost_diagnostics({"range": "24h"})
        assert diag["categories"]["longSession"]["worstTarget"]["title"] == "整理年终总结PPT和汇报素材"

        kb_chains = store.get_kanban_chain_costs({"range": "24h"})
        ppt_chain = next(c for c in kb_chains["chains"] if c["taskId"] == "t_ppt_chain")
        assert ppt_chain["sessions"][0]["title"] == "整理年终总结PPT和汇报素材"
        # Default unassigned vs worker assigned tasks MUST NOT merge cross-profile 'dup-sid'!
        def_chain = next(c for c in kb_chains["chains"] if c["taskId"] == "t_def_unassigned")
        w_assigned_chain = next(c for c in kb_chains["chains"] if c["taskId"] == "t_w_assigned")
        assert def_chain["sessionCount"] == 1 and def_chain["sessions"][0]["profile"] == "default"
        assert def_chain["apiCalls"] == 2
        assert w_assigned_chain["sessionCount"] == 1 and w_assigned_chain["sessions"][0]["profile"] == "worker"
        assert w_assigned_chain["apiCalls"] == 3

        # From worker profile store (seeing both root & worker boards), unassigned worker board task binds ONLY to worker
        # (shared 50/50 with t_w_assigned -> sharedBy=2, never merged with ('default', 'dup-sid')!)
        kb_w_chains = store_w.get_kanban_chain_costs({"range": "24h"})
        w_unassigned_chain = next(c for c in kb_w_chains["chains"] if c["taskId"] == "t_w_unassigned")
        def_chain_w = next(c for c in kb_w_chains["chains"] if c["taskId"] == "t_def_unassigned")
        assert w_unassigned_chain["sessionCount"] == 1 and w_unassigned_chain["sessions"][0]["profile"] == "worker"
        assert w_unassigned_chain["sessions"][0]["sharedBy"] == 2
        assert def_chain_w["sessionCount"] == 1 and def_chain_w["sessions"][0]["profile"] == "default"
        assert def_chain_w["sessions"][0]["sharedBy"] == 0 and def_chain_w["apiCalls"] == 2

        # 4. Cross-profile identical 'dup-sid' never merges in HUD/Summary/Pulse/Badges/Projects
        assert hud_live["kpis"]["activeSessions"] == 3  # ppt-sess + (default, dup-sid) + (worker, dup-sid)
        cs = store.get_cost_summary({"range": "24h"})
        cs_cached = store.get_cost_summary({"range": "24h"})
        assert cs["totals"]["sessions"] == 3
        assert cs["filters"]["bucketMs"] >= 10_000
        assert cs_cached["filters"]["bucketMs"] == cs["filters"]["bucketMs"]  # cache hit preserves bucketMs!
        pulse = store.get_live_pulse(session_id="dup-sid")
        assert pulse["today"]["activeSessions"] == 3
        # Active profile is 'default', so focused status-bar session ONLY counts default's 2 calls (NOT worker's +3 calls!)
        assert pulse["session"]["apiCalls"] == 2
        assert pulse["session"]["model"] == "deepseek-v3"
        badges = store.get_session_row_badges()
        assert badges["sessions"]["dup-sid"]["apiCalls"] == 2  # active_profile='default' only!
        proj = store.get_project_costs({"range": "24h"})
        proj_cached = store.get_project_costs({"range": "24h"})
        assert proj_cached["totalCostUsd"] == proj["totalCostUsd"]
        profs = store.get_profile_costs({"range": "24h"})
        profs_cached = store.get_profile_costs({"range": "24h"})
        assert profs_cached["totalCostUsd"] == profs["totalCostUsd"]
        alpha_p = next(p for p in proj["projects"] if p["project"] == "alpha")
        assert alpha_p["sessions"] == 2

        # Ambiguous cross-subprofile bare SID without owner_profile hit must NOT fan out,
        # and leading-whitespace profile name " Alpha" must match strictly without stripping.
        from dashboard.agent_monitor_core.kanban_analytics import compute_kanban_chains_full

        ws_p1 = hh / "profiles" / " Alpha"
        ws_p2 = hh / "profiles" / "Alpha"
        for pdir, calls_n in ((ws_p1, 4), (ws_p2, 7)):
            pdir.mkdir(parents=True, exist_ok=True)
            c_ws = sqlite3.connect(str(pdir / "state.db"))
            c_ws.executescript(
                """
                CREATE TABLE sessions (
                    id TEXT PRIMARY KEY, parent_session_id TEXT, source TEXT, model TEXT,
                    billing_provider TEXT, billing_base_url TEXT, title TEXT,
                    started_at REAL, ended_at REAL, last_activity_at REAL,
                    message_count INTEGER, tool_call_count INTEGER, api_call_count INTEGER,
                    input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER,
                    cache_write_tokens INTEGER, reasoning_tokens INTEGER,
                    cwd TEXT, git_repo_root TEXT, project_id TEXT,
                    estimated_cost_usd REAL, actual_cost_usd REAL
                );
                CREATE TABLE session_model_usage (
                    session_id TEXT, model TEXT, billing_provider TEXT, billing_base_url TEXT,
                    billing_mode TEXT, task TEXT, api_call_count INTEGER,
                    input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER,
                    cache_write_tokens INTEGER, reasoning_tokens INTEGER,
                    estimated_cost_usd REAL, actual_cost_usd REAL,
                    first_seen REAL, last_seen REAL
                );
                """
            )
            c_ws.execute(
                "INSERT INTO sessions VALUES ('ambig-sid','','cli','deepseek-v3','deepseek','','Ambig',?,NULL,?,2,0,?,10000,1000,0,0,0,'/home/user','','',0,0)",
                (now - 30, now - 10, calls_n),
            )
            c_ws.execute(
                "INSERT INTO session_model_usage VALUES ('ambig-sid','deepseek-v3','deepseek','','','',?,10000,1000,0,0,0,0,0,?,?)",
                (calls_n, now - 30, now - 10),
            )
            c_ws.commit()
            c_ws.close()

        store.clear_cache()
        snap_ws = store._get_snapshot(include_all_profiles=True)
        snap_synth = {
            **snap_ws,
            "kanbanTasks": [
                {
                    "board": "b_exact",
                    "owner_profile": "default",
                    "task_id": "t_lead_space",
                    "workspace": "b_exact",
                    "title": "Leading Space Exact",
                    "status": "done",
                    "assignee": " Alpha",
                    "workflow_template_id": "",
                    "session_id": "ambig-sid",
                    "workspace_path": "",
                    "created_at": int((now - 30) * 1000),
                    "started_at": int((now - 30) * 1000),
                    "completed_at": int((now - 10) * 1000),
                },
                {
                    "board": "b_ambig",
                    "owner_profile": "default",  # default has NO 'ambig-sid', while ' Alpha' & 'Alpha' both do!
                    "task_id": "t_ambig_unassigned",
                    "workspace": "b_ambig",
                    "title": "Ambiguous Unassigned",
                    "status": "done",
                    "assignee": "",
                    "workflow_template_id": "",
                    "session_id": "ambig-sid",
                    "workspace_path": "",
                    "created_at": int((now - 30) * 1000),
                    "started_at": int((now - 30) * 1000),
                    "completed_at": int((now - 10) * 1000),
                },
            ],
            "kanbanRuns": [
                {
                    "board": "b_exact",
                    "owner_profile": "default",
                    "task_id": "t_lead_space",
                    "run_id": 1,
                    "profile": "   ",  # whitespace-only run profile must fall back to assignee=" Alpha"
                    "step_key": "main",
                    "session_id": "ambig-sid",
                    "status": "done",
                }
            ],
            "kanbanLinks": [],
        }
        kb_ambig = compute_kanban_chains_full(
            store,
            snap_synth,
            store._resolve_filters({"range": "24h"}, "all", snap_synth["bounds"]),
        )
        chain_ids = [c["taskId"] for c in kb_ambig["chains"]]
        assert chain_ids == ["t_lead_space"]  # t_ambig_unassigned did NOT fan out across profiles!
        exact_c = kb_ambig["chains"][0]
        assert exact_c["sessionCount"] == 1
        assert exact_c["sessions"][0]["profile"] == " Alpha"
        assert exact_c["apiCalls"] == 4  # ' Alpha' has 4 calls, NOT 'Alpha' (7 calls)!

        # 5. Narrow model filter scopes HUD tool calls & zero-tool short window does NOT fabricate from tool_call_count=9
        hud_ds = store.query({"range": "live", "model": "deepseek-v3"})
        assert hud_ds["kpis"]["activeApps"] == 0
        assert hud_ds["funnel"]["toolsPerCall"] == 0.0
    finally:
        store.close()
        store_w.close()


def test_hud_execution_pipeline_and_deduplicated_guard_metrics(tmp_path: Path) -> None:
    """Verify execution-pipeline stage accounting: session split, main/aux calls, top connectors,
    strict approval/sandbox block deduplication, and non-100% autoRate under direct policy blocks."""
    hh = tmp_path / "hermes_home"
    dd = tmp_path / "am_data"
    hh.mkdir()
    dd.mkdir()
    now = time.time()
    now_ms = int(now * 1000)

    conn = sqlite3.connect(str(hh / "state.db"))
    conn.executescript(
        """
        CREATE TABLE sessions (
            id TEXT PRIMARY KEY, parent_session_id TEXT, source TEXT, model TEXT,
            billing_provider TEXT, billing_base_url TEXT, title TEXT,
            started_at REAL, ended_at REAL, last_activity_at REAL, end_reason TEXT,
            message_count INTEGER, tool_call_count INTEGER, api_call_count INTEGER,
            input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER,
            cache_write_tokens INTEGER, reasoning_tokens INTEGER,
            cwd TEXT, git_repo_root TEXT, project_id TEXT,
            estimated_cost_usd REAL, actual_cost_usd REAL
        );
        CREATE TABLE session_model_usage (
            session_id TEXT, model TEXT, billing_provider TEXT, billing_base_url TEXT,
            billing_mode TEXT, task TEXT, api_call_count INTEGER,
            input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER,
            cache_write_tokens INTEGER, reasoning_tokens INTEGER,
            estimated_cost_usd REAL, actual_cost_usd REAL, first_seen REAL, last_seen REAL
        );
        CREATE TABLE messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT, role TEXT,
            content TEXT, tool_name TEXT, timestamp REAL
        );
        """
    )
    # 2 sessions: s-root (ended) + s-sub (running, child of s-root)
    conn.execute(
        """
        INSERT INTO sessions VALUES (
            's-root', '', 'cli', 'gpt-4o', 'openai', '', 'Main Root Session',
            ?, ?, ?, 'completed', 20, 10, 8, 10000, 2000, 5000, 0, 0,
            '/work/demo', '/work/demo', '', 0, 0
        )
        """,
        (now - 300, now - 120, now - 120),
    )
    conn.execute(
        """
        INSERT INTO sessions VALUES (
            's-sub', 's-root', 'cli', 'gpt-4o', 'openai', '', 'Running Child Session',
            ?, 0, ?, '', 4, 0, 2, 2000, 500, 1000, 0, 0,
            '/work/demo', '/work/demo', '', 0, 0
        )
        """,
        (now - 60, now - 10),
    )
    # Main calls (8 + 2 = 10) + aux calls (2) => total apiCalls = 12
    conn.execute(
        "INSERT INTO session_model_usage VALUES ('s-root', 'gpt-4o', 'openai', '', '', '', 8, 10000, 2000, 5000, 0, 0, 0, 0, ?, ?)",
        (now - 300, now - 120),
    )
    conn.execute(
        "INSERT INTO session_model_usage VALUES ('s-root', 'gpt-4o-mini', 'openai', '', '', 'title', 2, 500, 100, 0, 0, 0, 0, 0, ?, ?)",
        (now - 290, now - 120),
    )
    conn.execute(
        "INSERT INTO session_model_usage VALUES ('s-sub', 'gpt-4o', 'openai', '', '', '', 2, 2000, 500, 1000, 0, 0, 0, 0, ?, ?)",
        (now - 60, now - 10),
    )
    # Pure-chat session with 0 tools for zero-action guard check (filtered via model='claude-haiku-4-5')
    conn.execute(
        """
        INSERT INTO sessions VALUES (
            's-chat', '', 'cli', 'claude-haiku-4-5', 'anthropic', '', 'Chat Only',
            ?, ?, ?, 'completed', 2, 0, 1, 1000, 200, 0, 0, 0,
            '/work/chat', '/work/chat', '', 0, 0
        )
        """,
        (now - 50, now - 40, now - 40),
    )
    conn.execute(
        "INSERT INTO session_model_usage VALUES ('s-chat', 'claude-haiku-4-5', 'anthropic', '', '', '', 1, 1000, 200, 0, 0, 0, 0, 0, ?, ?)",
        (now - 50, now - 40),
    )
    # 10 executed tool calls on s-root: 6 FILES, 3 SHELL, 1 WEB
    for i in range(6):
        conn.execute("INSERT INTO messages (session_id, role, content, tool_name, timestamp) VALUES ('s-root', 'tool', '', 'read_file', ?)", (now - 200 + i,))
    for i in range(3):
        conn.execute("INSERT INTO messages (session_id, role, content, tool_name, timestamp) VALUES ('s-root', 'tool', '', 'terminal', ?)", (now - 180 + i,))
    conn.execute("INSERT INTO messages (session_id, role, content, tool_name, timestamp) VALUES ('s-root', 'tool', '', 'web_search', ?)", (now - 170,))
    conn.commit()
    conn.close()

    store = TelemetryStore(hermes_home=hh, data_dir=dd)
    try:
        # Case A: Zero-tool chat session -> guardAutoRate is None, kpis.autoRate stays 100.0
        hud_chat = store.query({"range": "live", "workspace": "chat"})
        st_chat = hud_chat["funnel"]["stages"]
        assert st_chat["sessions"] == 1
        assert st_chat["endedSessions"] == 1
        assert st_chat["runningSessions"] == 0
        assert st_chat["toolCalls"] == 0
        assert st_chat["guardActions"] == 0
        assert st_chat["guardAutoRate"] is None
        assert st_chat["guardPassRate"] is None
        assert hud_chat["kpis"]["autoRate"] == 100.0

        # Case B: Policy-only direct blocks (block mode, 0 approvals) must reduce autoRate below 100%!
        store.runtime.record_sandbox(
            {"id": "sb-pol-1", "ts": now_ms - 5000, "workspace": "demo", "command": "rm -rf /a", "verdict": "BLOCKED", "reason": "Blocked by policy"}
        )
        store.runtime.record_sandbox(
            {"id": "sb-pol-2", "ts": now_ms - 4000, "workspace": "demo", "command": "rm -rf /b", "verdict": "BLOCKED", "reason": "Blocked by policy"}
        )
        hud_pol = store.query({"range": "live", "workspace": "demo"})
        st_pol = hud_pol["funnel"]["stages"]
        assert st_pol["sessions"] == 2
        assert st_pol["endedSessions"] == 1 and st_pol["runningSessions"] == 1
        assert st_pol["rootSessions"] == 1 and st_pol["subSessions"] == 1
        assert st_pol["apiCalls"] == 12
        assert st_pol["mainCalls"] == 10 and st_pol["auxCalls"] == 2
        assert st_pol["callsPerSession"] == 6.0
        assert st_pol["toolCalls"] == 10
        assert [c["name"] for c in st_pol["topConnectors"]] == ["FILES", "SHELL", "OTHER"]
        assert st_pol["topConnectors"][0]["calls"] == 6 and st_pol["topConnectors"][0]["pct"] == 60.0
        assert st_pol["asked"] == 0
        assert st_pol["policyBlocked"] == 2
        assert st_pol["blocked"] == 2
        assert st_pol["guardActions"] == 12  # 10 executed + 2 policy blocked
        assert st_pol["autoPassed"] == 10
        assert st_pol["guardAutoRate"] == round(10 / 12 * 100.0, 1)  # 83.3%, NEVER 100.0%!
        assert hud_pol["kpis"]["autoRate"] == round(10 / 12 * 100.0, 1)

        # Case C: Mixed approvals (1 approved, 1 denied with approvalId, 1 legacy denied matched via reason)
        # Verify ZERO double-counting of blocked count and ZERO double-counting of approved calls in denom!
        store.runtime.create_approval({"id": "ask-ok", "ts": now_ms - 3000, "workspace": "demo", "title": "git push"})
        store.runtime.decide_approval("ask-ok", "approve")
        store.runtime.record_sandbox(
            {"id": "sb-ok", "ts": now_ms - 2900, "workspace": "demo", "command": "git push", "verdict": "SBOX", "reason": "Approved on dashboard (ask-ok)", "approvalId": "ask-ok"}
        )

        store.runtime.create_approval({"id": "ask-deny-new", "ts": now_ms - 2500, "workspace": "demo", "title": "rm -rf /c"})
        store.runtime.decide_approval("ask-deny-new", "deny")
        store.runtime.record_sandbox(
            {"id": "sb-deny-new", "ts": now_ms - 2400, "workspace": "demo", "command": "rm -rf /c", "verdict": "BLOCKED", "reason": "Denied on dashboard (ask-deny-new)", "approvalId": "ask-deny-new"}
        )

        store.runtime.create_approval({"id": "ask-deny-legacy", "ts": now_ms - 2000, "workspace": "demo", "title": "rm -rf /d"})
        store.runtime.decide_approval("ask-deny-legacy", "deny")
        # Legacy sandbox log without approval_id column value, matched via trailing (task_id) in reason
        store.runtime.record_sandbox(
            {"id": "sb-deny-legacy", "ts": now_ms - 1900, "workspace": "demo", "command": "rm -rf /d", "verdict": "BLOCKED", "reason": "Denied on dashboard (ask-deny-legacy)"}
        )

        hud_mix = store.query({"range": "live", "workspace": "demo"})
        st_mix = hud_mix["funnel"]["stages"]
        assert st_mix["asked"] == 3
        assert st_mix["approvalApproved"] == 1
        assert st_mix["approvalDenied"] == 2
        assert st_mix["policyBlocked"] == 2  # Both approval denials deduplicated!
        assert st_mix["blocked"] == 4  # 2 policy + 2 denied (NOT 6!)
        assert sum(b["blocked"] for b in hud_mix["series"]) == 4  # Series also deduplicated!
        assert st_mix["guardActions"] == 14  # 10 executed (incl. 1 approved) + 4 blocked
        assert st_mix["autoPassed"] == 9  # 10 executed - 1 approved
        assert st_mix["guardAutoRate"] == round(9 / 14 * 100.0, 1)  # 64.3%
        assert st_mix["guardPassRate"] == round(10 / 14 * 100.0, 1)  # 71.4%
        assert hud_mix["kpis"]["autoRate"] == round(9 / 14 * 100.0, 1)
        assert hud_mix["kpis"]["blockedSandbox"] == 4
    finally:
        store.close()
