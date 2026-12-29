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
