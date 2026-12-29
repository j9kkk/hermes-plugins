"""T3 tests: 4-category deduplicated cost diagnostics, exact threshold boundaries, window vs lifecycle workflows, and Sessions hint filtering."""
from __future__ import annotations

import json
import sqlite3
import sys
import time
from pathlib import Path

PLUGIN_ROOT = Path(__file__).resolve().parent.parent
if str(PLUGIN_ROOT) not in sys.path:
    sys.path.insert(0, str(PLUGIN_ROOT))

from dashboard.agent_monitor_core.diagnostics_analytics import (  # noqa: E402
    is_long_session,
    is_low_cache_session,
)
from dashboard.agent_monitor_core.store import TelemetryStore  # noqa: E402


def _create_state(db_path: Path, rows: list[tuple]) -> None:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path))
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
        """
    )
    for r in rows:
        sid, src, title, ts, calls, inp, outp, cr, cw, actual_cost = r
        conn.execute(
            """
            INSERT INTO sessions VALUES (
                ?, '', ?, 'claude-sonnet-4-5', 'anthropic', '', ?, ?, ?, ?,
                4, 1, ?, ?, ?, ?, ?, 0, '/work/demo', '/work/demo', '', 0, ?
            )
            """,
            (sid, src, title, ts - 10, ts, ts, calls, inp, outp, cr, cw, actual_cost),
        )
        conn.execute(
            """
            INSERT INTO session_model_usage VALUES (
                ?, 'claude-sonnet-4-5', 'anthropic', '', '', '', ?, ?, ?, ?, ?, 0, 0, ?, ?, ?
            )
            """,
            (sid, calls, inp, outp, cr, cw, actual_cost, ts - 10, ts),
        )
    conn.commit()
    conn.close()


def _create_kanban(db_path: Path, *, tasks: list[tuple], runs: list[tuple], events: list[tuple]) -> None:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path))
    conn.executescript(
        """
        CREATE TABLE tasks (
            id TEXT PRIMARY KEY, title TEXT, status TEXT, assignee TEXT,
            created_by TEXT, workflow_template_id TEXT, session_id TEXT,
            workspace_path TEXT, created_at INTEGER, started_at INTEGER,
            completed_at INTEGER, consecutive_failures INTEGER DEFAULT 0,
            block_recurrences INTEGER DEFAULT 0
        );
        CREATE TABLE task_links (parent_id TEXT, child_id TEXT);
        CREATE TABLE task_runs (
            id INTEGER PRIMARY KEY, task_id TEXT, profile TEXT, step_key TEXT,
            status TEXT, outcome TEXT, started_at INTEGER, ended_at INTEGER,
            summary TEXT, metadata TEXT, error TEXT
        );
        CREATE TABLE task_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT, task_id TEXT, run_id INTEGER,
            kind TEXT, payload TEXT, created_at INTEGER
        );
        """
    )
    for t in tasks:
        conn.execute("INSERT INTO tasks VALUES (?, ?, ?, ?, ?, '', ?, '', ?, ?, ?, 0, 0)", t)
    for r in runs:
        conn.execute("INSERT INTO task_runs VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?)", r)
    for ev in events:
        conn.execute("INSERT INTO task_events (task_id, run_id, kind, payload, created_at) VALUES (?, ?, ?, ?, ?)", ev)
    conn.commit()
    conn.close()


def test_exact_threshold_boundaries():
    # apiCalls: 59 vs 60
    assert is_long_session(59) is False
    assert is_long_session(60) is True
    assert is_long_session(100) is True

    # promptTokens: 49,999 vs 50,000
    assert is_low_cache_session(49_999, 0, 0) is False
    assert is_low_cache_session(50_000, 0, 0) is True

    # unrounded cacheHitPct: 79.95% (rounds to 80.0% if naively rounded!) vs exact 80.0%
    # 79,950 / 100,000 = 79.95% -> MUST be low cache!
    assert is_low_cache_session(20_050, 79_950, 0) is True
    # 80,000 / 100,000 = 80.0% -> MUST NOT be low cache!
    assert is_low_cache_session(20_000, 80_000, 0) is False


def test_dedup_conservation_overlap_exclude_cron_and_zero_denominator(tmp_path: Path):
    """Verifies:
    - Single session hitting rework + longSession + lowCache simultaneously:
      dedupHintCostUsd <= sum(4 categories) AND dedupHintCostUsd <= totalCostUsd
    - excludeCron=True removes channel='cron' from lowCache and dedupHintCostUsd
    - Empty window returns None for zero-denominator percentages and avgInputPerCall
    """
    root = tmp_path / "hermes_root"
    data_dir = tmp_path / "am_data"
    now = int(time.time())

    # 1. Empty store zero-denominator check
    empty_store = TelemetryStore(data_dir / "empty", hermes_home=tmp_path / "empty_hh")
    try:
        empty_diag = empty_store.get_cost_diagnostics({"range": "7d"})
        assert empty_diag["totalCostUsd"] == 0.0
        assert empty_diag["dedupHintCostUsd"] == 0.0
        assert empty_diag["dedupHintSharePct"] is None
        assert empty_diag["categories"]["longSession"]["avgInputPerCall"] is None
        assert empty_diag["categories"]["rework"]["sharePct"] is None
    finally:
        empty_store.close()

    # 2. Rich overlapping fixture
    _create_state(
        root / "state.db",
        [
            # s_init: normal initial run ($10), 10 calls, 90% cache -> clean (0 hints)
            ("s_init", "kanban", "Init Run", now - 300, 10, 10_000, 1_000, 90_000, 0, 10.0),
            # s_rej: rejection review ($2), 5 calls, 90% cache -> clean initial review
            ("s_rej", "kanban", "Review 1", now - 200, 5, 10_000, 1_000, 90_000, 0, 2.0),
            # s_triple: rework run ($8) that ALSO has 65 calls (longSession) AND 50% cache on 100k prompt (lowCache)!
            ("s_triple", "kanban", "Heavy Rework", now - 100, 65, 50_000, 5_000, 50_000, 0, 8.0),
            # s_fail: crashed run ($4), 5 calls, 90% cache -> anomaly only
            ("s_fail", "kanban", "Crashed Run", now - 50, 5, 10_000, 1_000, 90_000, 0, 4.0),
            # s_cron: cron session ($6), 10 calls, 40% cache on 100k prompt -> lowCache (excluded when excludeCron=True!)
            ("s_cron", "cron", "Heartbeat Cron", now - 30, 10, 60_000, 1_000, 40_000, 0, 6.0),
        ],
    )
    _create_kanban(
        root / "kanban" / "boards" / "demo" / "kanban.db",
        tasks=[("t1", "Alpha Feature", "done", "default", "pm", "", now - 400, now - 300, now - 40)],
        runs=[
            (1, "t1", "default", "review", "review_requested", now - 300, now - 250, "", None, ""),
            (2, "t1", "default", "ready", "changes_requested", now - 220, now - 200, "", None, ""),
            (3, "t1", "default", "review", "review_requested", now - 150, now - 100, "", None, ""),
            (4, "t1", "default", "crashed", "crashed", now - 80, now - 50, "", None, "boom"),
        ],
        events=[
            ("t1", 1, "owner_admitted", json.dumps({"db": str(root / "state.db"), "session_id": "s_init"}), now - 300),
            ("t1", 2, "owner_admitted", json.dumps({"db": str(root / "state.db"), "session_id": "s_rej"}), now - 220),
            ("t1", 2, "changes_requested", json.dumps({"reason": "fix bug"}), now - 200),
            ("t1", 3, "owner_admitted", json.dumps({"db": str(root / "state.db"), "session_id": "s_triple"}), now - 150),
            ("t1", 4, "owner_admitted", json.dumps({"db": str(root / "state.db"), "session_id": "s_fail"}), now - 80),
        ],
    )

    store = TelemetryStore(data_dir / "rich", hermes_home=root, include_all_profiles=False)
    try:
        # Total = 10 + 2 + 8 + 4 + 6 = $30.0
        # Rework = $8 (s_triple); Anomaly = $4 (s_fail); LongSession = $8 (s_triple); LowCache = $8 (s_triple) + $6 (s_cron) = $14
        # Sum of 4 categories = 8 + 4 + 8 + 14 = $34 > $30!
        # Exact dedup union = s_triple($8) + s_fail($4) + s_cron($6) = $18.0 (60.0%)!
        diag = store.get_cost_diagnostics({"range": "7d"}, exclude_cron=False)
        assert diag["totalCostUsd"] == 30.0
        cats = diag["categories"]
        assert cats["rework"]["costUsd"] == 8.0
        assert cats["anomaly"]["costUsd"] == 4.0
        assert cats["longSession"]["costUsd"] == 8.0
        assert cats["lowCache"]["costUsd"] == 14.0
        sum_4 = sum(cats[k]["costUsd"] for k in ("rework", "anomaly", "longSession", "lowCache"))
        assert diag["dedupHintCostUsd"] == 18.0
        assert diag["dedupHintCostUsd"] < sum_4
        assert diag["dedupHintCostUsd"] <= diag["totalCostUsd"]
        assert diag["dedupHintSharePct"] == 60.0
        assert {c["channel"] for c in cats["lowCache"]["byChannel"]} == {"kanban", "cron"}

        # With exclude_cron=True: lowCache drops s_cron ($6) -> $8, dedup drops to $12 (40.0%)!
        diag_no_cron = store.get_cost_diagnostics({"range": "7d"}, exclude_cron=True)
        assert diag_no_cron["categories"]["lowCache"]["costUsd"] == 8.0
        assert diag_no_cron["categories"]["lowCache"]["cronExcludedCostUsd"] == 6.0
        assert diag_no_cron["dedupHintCostUsd"] == 12.0
        assert diag_no_cron["dedupHintSharePct"] == 40.0

        # Sessions Tab hint & excludeCron filtering matches diagnostics exactly
        sess_long = store.get_session_costs({"range": "7d"}, hint="longSession")
        assert {s["sessionId"] for s in sess_long["sessions"]} == {"s_triple"}
        sess_lc_all = store.get_session_costs({"range": "7d"}, hint="lowCache", exclude_cron=False)
        assert {s["sessionId"] for s in sess_lc_all["sessions"]} == {"s_triple", "s_cron"}
        sess_lc_nocron = store.get_session_costs({"range": "7d"}, hint="lowCache", exclude_cron=True)
        assert {s["sessionId"] for s in sess_lc_nocron["sessions"]} == {"s_triple"}
    finally:
        store.close()


def test_cross_window_workflow_attribution_stability_and_detail(tmp_path: Path):
    """Task created 10 days ago with rework yesterday:
    - 7d window keeps full-history stage (rework!) and exposes window vs lifecycle costs
    - Search/sort/pagination never mutate a workflow's or run's attributed cost
    - List view never leaks raw reasonExcerpt; detail view returns sanitized reasonExcerpt & inFilterWindow flags
    """
    root = tmp_path / "hermes_root"
    data_dir = tmp_path / "am_data"
    now = int(time.time())
    ten_days_ago = now - 10 * 86400
    yesterday = now - 86400

    _create_state(
        root / "state.db",
        [
            ("s_old_init", "kanban", "Old Init", ten_days_ago, 5, 10_000, 1_000, 90_000, 0, 10.0),
            ("s_old_rej", "kanban", "Old Rej", ten_days_ago + 100, 3, 10_000, 1_000, 90_000, 0, 2.0),
            ("s_recent_fix", "kanban", "Recent Fix", yesterday, 8, 10_000, 1_000, 90_000, 0, 8.0),
            ("s_other_wf", "kanban", "Other WF", yesterday, 4, 10_000, 1_000, 90_000, 0, 3.0),
        ],
    )
    _create_kanban(
        root / "kanban" / "boards" / "demo" / "kanban.db",
        tasks=[
            ("t_cross", "Cross Window Feature", "done", "default", "pm", "s_old_init", ten_days_ago, ten_days_ago, yesterday),
            ("t_other", "Other Simple Task", "done", "default", "pm", "", yesterday - 100, yesterday - 100, yesterday),
        ],
        runs=[
            (1, "t_cross", "default", "review", "review_requested", ten_days_ago, ten_days_ago + 50, "", None, ""),
            (2, "t_cross", "default", "ready", "changes_requested", ten_days_ago + 60, ten_days_ago + 100, "", None, ""),
            (3, "t_cross", "default", "done", "completed", yesterday - 50, yesterday, "", None, ""),
            (4, "t_other", "default", "done", "completed", yesterday - 50, yesterday, "", None, ""),
        ],
        events=[
            ("t_cross", 1, "owner_admitted", json.dumps({"db": str(root / "state.db"), "session_id": "s_old_init"}), ten_days_ago),
            ("t_cross", 2, "owner_admitted", json.dumps({"db": str(root / "state.db"), "session_id": "s_old_rej"}), ten_days_ago + 60),
            ("t_cross", 2, "changes_requested", json.dumps({"reason": "secret detail reason"}), ten_days_ago + 100),
            ("t_cross", 3, "owner_admitted", json.dumps({"db": str(root / "state.db"), "session_id": "s_recent_fix"}), yesterday - 50),
            ("t_other", 4, "owner_admitted", json.dumps({"db": str(root / "state.db"), "session_id": "s_other_wf"}), yesterday - 50),
        ],
    )

    store = TelemetryStore(data_dir, hermes_home=root, include_all_profiles=False)
    try:
        wf_all_7d = store.get_workflows({"range": "7d"}, sort="rework")
        assert wf_all_7d["total"] == 2
        cross_item = wf_all_7d["workflows"][0]
        assert cross_item["rootTaskId"] == "t_cross"
        # 7d window cost = $8 (rework!), full lifecycle = $20 ($12 initial + $8 rework)
        assert cross_item["totalCostUsd"] == 8.0
        assert cross_item["breakdown"]["reworkNormalUsd"] == 8.0
        assert cross_item["breakdown"]["initialNormalUsd"] == 0.0
        assert cross_item["lifecycleCostUsd"] == 20.0
        assert cross_item["lifecycleBreakdown"]["initialNormalUsd"] == 12.0
        assert cross_item["lifecycleBreakdown"]["reworkNormalUsd"] == 8.0
        assert cross_item["windowTruncated"] is True
        # List item MUST NOT contain raw reason text
        assert "secret detail reason" not in json.dumps(cross_item)

        # Search/sort/pagination stability: attributed cost of t_cross is identical!
        wf_filtered = store.get_workflows({"range": "7d", "q": "Cross Window", "limit": 1, "offset": 0}, sort="cost")
        assert wf_filtered["total"] == 1
        assert wf_filtered["workflows"][0]["totalCostUsd"] == cross_item["totalCostUsd"]
        assert wf_filtered["workflows"][0]["lifecycleCostUsd"] == cross_item["lifecycleCostUsd"]
        assert wf_filtered["summary"]["totalCostUsd"] == 8.0
        assert wf_filtered["summary"]["totalTasks"] == 1
        assert wf_filtered["summary"]["totalRejections"] == 1

        # Diagnostics evidenceSummary must match get_workflows summary under search `q` and `exclude_cron=True`
        diag_filtered = store.get_cost_diagnostics({"range": "7d", "q": "Cross Window"}, exclude_cron=True)
        assert diag_filtered["evidenceSummary"]["totalCostUsd"] == wf_filtered["summary"]["totalCostUsd"]
        assert diag_filtered["evidenceSummary"]["totalTasks"] == wf_filtered["summary"]["totalTasks"]
        assert diag_filtered["evidenceSummary"]["totalRejections"] == wf_filtered["summary"]["totalRejections"]
        # When `q` matches workflow title only (not session title), rework category cost is 0 so worstTarget must be None
        assert diag_filtered["categories"]["rework"]["costUsd"] == 0.0
        assert diag_filtered["categories"]["rework"]["worstTarget"] is None
        # When `q` matches the rework session title ("Recent Fix"), rework category cost & worstTarget align on t_cross ($8)
        # and worstTarget.rejectionCount stays window-scoped (0 in 7d since rejection happened 10d ago)
        diag_by_sess = store.get_cost_diagnostics({"range": "7d", "q": "Recent Fix"})
        assert diag_by_sess["categories"]["rework"]["costUsd"] == 8.0
        assert diag_by_sess["categories"]["rework"]["totalRejections"] == 0
        assert diag_by_sess["categories"]["rework"]["worstTarget"]["taskId"] == "t_cross"
        assert diag_by_sess["categories"]["rework"]["worstTarget"]["costUsd"] == 8.0
        assert diag_by_sess["categories"]["rework"]["worstTarget"]["rejectionCount"] == 0

        # Detail endpoint returns full lifecycle + per-run inFilterWindow flags + sanitized reasonExcerpt
        detail = store.get_workflow_detail(
            source_key=cross_item["sourceKey"],
            board="demo",
            task_id="t_cross",
            raw_filters={"range": "7d"},
        )
        assert detail is not None
        assert detail["totalCostUsd"] == 20.0
        assert detail["windowCostUsd"] == 8.0
        runs_by_id = {r["runId"]: r for r in detail["tasks"][0]["runs"]}
        assert runs_by_id[1]["inFilterWindow"] is False
        assert runs_by_id[2]["inFilterWindow"] is False
        assert runs_by_id[2]["reasonExcerpt"] == "secret detail reason"
        assert runs_by_id[3]["inFilterWindow"] is True
        assert runs_by_id[3]["workStage"] == "rework"
        assert detail["originSession"]["canOpenSession"] is True
    finally:
        store.close()


def test_t3_round2_composite_sessions_cron_long_workspace_lifecycle_zero_denom_and_zero_cost_truncation(tmp_path: Path):
    """Regression suite for all 3 P1 + 2 P2 T3 Round-1 findings."""
    root = tmp_path / "hermes_root"
    prof_a = root / "profiles" / "alpha"
    prof_b = root / "profiles" / "beta"
    data_dir = tmp_path / "am_data"
    now = int(time.time())
    ten_days_ago = now - 10 * 86400
    yesterday = now - 86400

    # 1. Cross-profile same SID: each has 30 calls & 25k prompt (NEITHER hits 60 calls or 50k prompt!)
    _create_state(
        prof_a / "state.db",
        [
            ("same-sid", "cli", "Alpha 30", yesterday, 30, 25_000, 1_000, 0, 0, 2.5),
            # Long cron session (60 calls, 50k prompt, $7)
            ("cron-long", "cron", "Long Cron", yesterday, 60, 50_000, 1_000, 0, 0, 7.0),
            # Zero-prompt, zero-call session (cost > 0) -> cachePct=None, avgInputPerCall=None
            ("zero-prompt", "cli", "Zero Prompt", yesterday, 0, 0, 100, 0, 0, 0.5),
        ],
    )
    _create_state(
        prof_b / "state.db",
        [
            ("same-sid", "cli", "Beta 30", yesterday, 30, 25_000, 1_000, 0, 0, 2.5),
            # True zero-cost old rejection (LOCAL free model) + $5 recent rework (tests windowTruncated on $0 run!)
            ("s_rework_5", "kanban", "Rework 5", yesterday, 4, 10_000, 1000, 90_000, 0, 5.0),
        ],
    )
    # Add true LOCAL free session s_zero_old + cross-profile same-SID parent->child isolation + cron child test
    con_b = sqlite3.connect(str(prof_b / "state.db"))
    con_b.execute(
        """
        INSERT INTO sessions VALUES (
            's_zero_old', '', 'kanban', 'ollama/llama3:8b', 'ollama', 'http://127.0.0.1:11434/v1', 'Zero Local Old',
            ?, ?, ?, 2, 0, 2, 1000, 100, 0, 0, 0, '/work/demo', '/work/demo', '', 0, 0
        )
        """,
        (ten_days_ago - 10, ten_days_ago, ten_days_ago),
    )
    con_b.execute(
        """
        INSERT INTO sessions VALUES (
            'p_shared', '', 'cli', 'claude-sonnet-4-5', 'anthropic', '', 'Beta P',
            ?, ?, ?, 2, 0, 2, 1000, 100, 0, 0, 0, '/work/demo', '/work/demo', '', 0, 1.0
        )
        """,
        (yesterday - 20, yesterday - 10, yesterday - 10),
    )
    con_b.execute(
        """
        INSERT INTO sessions VALUES (
            'c_shared', 'p_shared', 'subagent', 'claude-sonnet-4-5', 'anthropic', '', 'Beta C',
            ?, ?, ?, 2, 0, 2, 1000, 100, 0, 0, 0, '/work/demo', '/work/demo', '', 0, 9.0
        )
        """,
        (yesterday - 15, yesterday - 5, yesterday - 5),
    )
    con_b.commit()
    con_b.close()

    con_a = sqlite3.connect(str(prof_a / "state.db"))
    # Alpha has P ($1) and UNLINKED C ($9), plus a parent ($1) with a cron child ($9)
    con_a.execute(
        """
        INSERT INTO sessions VALUES (
            'p_shared', '', 'cli', 'claude-sonnet-4-5', 'anthropic', '', 'Alpha P',
            ?, ?, ?, 2, 0, 2, 1000, 100, 0, 0, 0, '/work/demo', '/work/demo', '', 0, 1.0
        )
        """,
        (yesterday - 20, yesterday - 10, yesterday - 10),
    )
    con_a.execute(
        """
        INSERT INTO sessions VALUES (
            'c_shared', '', 'cli', 'claude-sonnet-4-5', 'anthropic', '', 'Alpha C Unlinked',
            ?, ?, ?, 2, 0, 2, 1000, 100, 0, 0, 0, '/work/demo', '/work/demo', '', 0, 9.0
        )
        """,
        (yesterday - 15, yesterday - 5, yesterday - 5),
    )
    con_a.execute(
        """
        INSERT INTO sessions VALUES (
            'p_with_cron', '', 'cli', 'claude-sonnet-4-5', 'anthropic', '', 'Normal Parent',
            ?, ?, ?, 2, 0, 2, 1000, 100, 0, 0, 0, '/work/demo', '/work/demo', '', 0, 1.0
        )
        """,
        (yesterday - 20, yesterday - 10, yesterday - 10),
    )
    con_a.execute(
        """
        INSERT INTO sessions VALUES (
            'c_cron_child', 'p_with_cron', 'cron', 'claude-sonnet-4-5', 'anthropic', '', 'Cron Child',
            ?, ?, ?, 2, 0, 2, 1000, 100, 0, 0, 0, '/work/demo', '/work/demo', '', 0, 9.0
        )
        """,
        (yesterday - 15, yesterday - 5, yesterday - 5),
    )
    con_a.commit()
    con_a.close()
    # Cross-workspace session for demo board task (resides in /work/other, while board is demo!)
    conn_other = sqlite3.connect(str(root / "state.db"))
    conn_other.executescript(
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
        """
    )
    conn_other.execute(
        """
        INSERT INTO sessions VALUES (
            's_other_ws', '', 'kanban', 'claude-sonnet-4-5', 'anthropic', '', 'Other WS',
            ?, ?, ?, 4, 1, 5, 10000, 1000, 90000, 0, 0, '/work/other', '/work/other', '', 0, 9.0
        )
        """,
        (yesterday - 10, yesterday, yesterday),
    )
    conn_other.execute(
        """
        INSERT INTO session_model_usage VALUES (
            's_other_ws', 'claude-sonnet-4-5', 'anthropic', '', '', '', 5, 10000, 1000, 90000, 0, 0, 0, 9.0, ?, ?
        )
        """,
        (yesterday - 10, yesterday),
    )
    conn_other.commit()
    conn_other.close()

    _create_kanban(
        root / "kanban" / "boards" / "demo" / "kanban.db",
        tasks=[
            ("t_ws", "Demo Board Other WS", "done", "default", "pm", "", yesterday - 100, yesterday - 100, yesterday),
            ("t_ztrunc", "Zero Cost Old Rej", "done", "beta", "pm", "", ten_days_ago, ten_days_ago, yesterday),
        ],
        runs=[
            (1, "t_ws", "default", "done", "completed", yesterday - 10, yesterday, "", None, ""),
            (2, "t_ztrunc", "beta", "ready", "changes_requested", ten_days_ago, ten_days_ago + 10, "", None, ""),
            (3, "t_ztrunc", "beta", "done", "completed", yesterday - 10, yesterday, "", None, ""),
        ],
        events=[
            ("t_ws", 1, "owner_admitted", json.dumps({"db": str(root / "state.db"), "session_id": "s_other_ws"}), yesterday - 10),
            ("t_ztrunc", 2, "owner_admitted", json.dumps({"db": str(prof_b / "state.db"), "session_id": "s_zero_old"}), ten_days_ago),
            ("t_ztrunc", 2, "changes_requested", json.dumps({"reason": "fix"}), ten_days_ago + 10),
            ("t_ztrunc", 3, "owner_admitted", json.dumps({"db": str(prof_b / "state.db"), "session_id": "s_rework_5"}), yesterday - 10),
        ],
    )

    store = TelemetryStore(data_dir, hermes_home=root, include_all_profiles=True)
    try:
        # P1-1: same-sid across alpha & beta stays separate (30 calls each -> NO hints!)
        sess_all = store.get_session_costs({"range": "all"}, include_all_profiles=True)
        same_rows = [s for s in sess_all["sessions"] if s["sessionId"] == "same-sid"]
        assert len(same_rows) == 2
        assert all(s["apiCalls"] == 30 and s["hints"] == [] for s in same_rows)

        # P2-2: zero-prompt session returns cachePct=None and avgInputPerCall=None
        zp_row = next(s for s in sess_all["sessions"] if s["sessionId"] == "zero-prompt")
        assert zp_row["cachePct"] is None
        assert zp_row["avgInputPerCall"] is None

        # P1-2: exclude_cron=True matches across diagnostics AND sessions for longSession too!
        diag_no_cron = store.get_cost_diagnostics({"range": "7d"}, exclude_cron=True, include_all_profiles=True)
        sess_long_no_cron = store.get_session_costs({"range": "7d"}, hint="longSession", exclude_cron=True, include_all_profiles=True)
        assert diag_no_cron["categories"]["longSession"]["affectedSessions"] == 0
        assert diag_no_cron["categories"]["longSession"]["cronExcludedSessions"] == 1
        assert len(sess_long_no_cron["sessions"]) == 0

        # P1-3: range=all + workspace=demo still reports true lifecycleCostUsd == $9.0 for t_ws!
        wfs_demo_all = store.get_workflows({"range": "all", "workspace": "demo"}, include_all_profiles=True)
        t_ws_row = next(w for w in wfs_demo_all["workflows"] if w["rootTaskId"] == "t_ws")
        assert t_ws_row["lifecycleCostUsd"] == 9.0

        # P2-1: true $0 historical rejection run outside 7d window (totalCostUsd == lifecycleCostUsd == 5.0) sets windowTruncated=True!
        wfs_7d = store.get_workflows({"range": "7d"}, include_all_profiles=True)
        t_zt_row = next(w for w in wfs_7d["workflows"] if w["rootTaskId"] == "t_ztrunc")
        assert t_zt_row["totalCostUsd"] == 5.0
        assert t_zt_row["lifecycleCostUsd"] == 5.0
        assert t_zt_row["windowTruncated"] is True

        # P1-1 (R2): cross-profile P->C in beta does NOT inflate alpha's unlinked P treeCostUsd!
        p_alpha = next(s for s in sess_all["sessions"] if s["sessionId"] == "p_shared" and s["profile"] == "alpha")
        p_beta = next(s for s in sess_all["sessions"] if s["sessionId"] == "p_shared" and s["profile"] == "beta")
        assert p_alpha["treeCostUsd"] == 1.0 and p_alpha["subagentCount"] == 0
        assert p_beta["treeCostUsd"] == 10.0 and p_beta["subagentCount"] == 1

        # P1-2 (R2): exclude_cron=True excludes cron child from parent's treeCostUsd & subagentCount!
        sess_no_cron_all = store.get_session_costs({"range": "all"}, exclude_cron=True, include_all_profiles=True)
        p_cron_parent = next(s for s in sess_no_cron_all["sessions"] if s["sessionId"] == "p_with_cron")
        assert p_cron_parent["treeCostUsd"] == 1.0 and p_cron_parent["subagentCount"] == 0
    finally:
        store.close()


def test_disjoint_cron_exclusion_summary_deduplicated(tmp_path: Path) -> None:
    """Two disjoint cron sessions ($5 longSession + $7 lowCache) report cronExcluded = 2 sessions, $12.00."""
    root = tmp_path / "hermes"
    data_dir = tmp_path / "data"
    now_s = time.time() - 300
    _create_state(
        root / "state.db",
        [
            # Cron 1: longSession only (65 calls, high cache 90%), $5
            ("cron_long", "cron", "Cron Long", now_s, 65, 10_000, 1_000, 90_000, 0, 5.0),
            # Cron 2: lowCache only (10 calls, 50K input / 0 cache), $7
            ("cron_lc", "cron", "Cron LowCache", now_s + 10, 10, 50_000, 1_000, 0, 0, 7.0),
        ],
    )
    store = TelemetryStore(data_dir, hermes_home=root, include_all_profiles=False)
    try:
        diag = store.get_cost_diagnostics({"range": "7d"}, exclude_cron=True)
        assert diag["cronExcluded"]["sessions"] == 2
        assert diag["cronExcluded"]["costUsd"] == 12.0
    finally:
        store.close()


def test_t2_heartbeat_debounce_lossless_invalidation_partial_index_and_pagination_cache(
    tmp_path: Path, monkeypatch
) -> None:
    """T2 comprehensive verification:
    - EXPLAIN QUERY PLAN hits idx_events_non_heartbeat for full-board relevant event scans
    - Heartbeat events + last_heartbeat_at updates keep snap, board, ledger, and workflow caches 100% warm
    - Real mutations to tasks.status, task_runs.outcome/metadata, task_links (same count), and non-heartbeat events invalidate immediately
    - Relative range (7d) pagination hits workflow list cache; new state.db write invalidates immediately
    - Dedicated _ledger_cache is NOT evicted when >32 distinct queries fill _analytics_cache
    """
    import dashboard.agent_monitor_core.diagnostics_analytics as da
    import dashboard.agent_monitor_core.kanban_evidence as ke

    root = tmp_path / "hermes"
    data_dir = tmp_path / "data"
    now_s = int(time.time()) - 120

    _create_state(
        root / "state.db",
        [
            ("s1", "kanban", "S1", now_s, 3, 10_000, 1_000, 80_000, 0, 2.0),
            ("s2", "kanban", "S2", now_s + 10, 3, 10_000, 1_000, 80_000, 0, 3.0),
            ("s3", "kanban", "S3", now_s + 20, 3, 10_000, 1_000, 80_000, 0, 4.0),
        ],
    )

    kb = root / "kanban" / "boards" / "demo" / "kanban.db"
    kb.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(str(kb))
    con.executescript(
        """
        CREATE TABLE tasks (
            id TEXT PRIMARY KEY,
            title TEXT,
            status TEXT,
            assignee TEXT,
            created_by TEXT,
            workflow_template_id TEXT,
            session_id TEXT,
            workspace_path TEXT,
            created_at INTEGER,
            started_at INTEGER,
            completed_at INTEGER,
            last_heartbeat_at INTEGER,
            consecutive_failures INTEGER DEFAULT 0,
            block_recurrences INTEGER DEFAULT 0,
            project_id TEXT DEFAULT ''
        );
        CREATE TABLE task_links (parent_id TEXT, child_id TEXT);
        CREATE TABLE task_runs (
            id INTEGER PRIMARY KEY,
            task_id TEXT,
            profile TEXT,
            step_key TEXT,
            status TEXT,
            outcome TEXT,
            started_at INTEGER,
            ended_at INTEGER,
            last_heartbeat_at INTEGER,
            summary TEXT,
            metadata TEXT,
            error TEXT
        );
        CREATE TABLE task_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            task_id TEXT,
            run_id INTEGER,
            kind TEXT,
            payload TEXT,
            created_at INTEGER
        );
        CREATE INDEX idx_events_non_heartbeat ON task_events(task_id, id) WHERE kind != 'heartbeat';
        """
    )
    con.executemany(
        "INSERT INTO tasks VALUES (?, ?, ?, ?, ?, '', '', '', ?, ?, ?, ?, 0, 0, 'proj_alpha')",
        [
            ("t1", "Task One", "in_progress", "default", "pm", now_s, now_s, 0, now_s),
            ("t2", "Task Two", "done", "default", "pm", now_s + 10, now_s + 10, now_s + 20, now_s + 10),
            ("t3", "Task Three", "done", "default", "pm", now_s + 20, now_s + 20, now_s + 30, now_s + 20),
        ],
    )
    con.execute("INSERT INTO task_links VALUES ('t1', 't2')")
    con.executemany(
        "INSERT INTO task_runs VALUES (?, ?, 'default', 'impl', ?, ?, ?, ?, ?, ?, ?, '')",
        [
            (1, "t1", "running", "", now_s, now_s + 10, now_s + 5, "Initial summary", json.dumps({"worker_session_id": "s1"})),
            (2, "t2", "done", "completed", now_s + 10, now_s + 20, now_s + 15, "Done two", json.dumps({"worker_session_id": "s2"})),
            (3, "t3", "done", "completed", now_s + 20, now_s + 30, now_s + 25, "Done three", json.dumps({"worker_session_id": "s3"})),
        ],
    )
    con.executemany(
        "INSERT INTO task_events (task_id, run_id, kind, payload, created_at) VALUES (?, ?, ?, ?, ?)",
        [
            ("t1", 1, "owner_admitted", json.dumps({"db": str(root / "state.db"), "session_id": "s1"}), now_s),
            ("t2", 2, "owner_admitted", json.dumps({"db": str(root / "state.db"), "session_id": "s2"}), now_s + 10),
            ("t3", 3, "owner_admitted", json.dumps({"db": str(root / "state.db"), "session_id": "s3"}), now_s + 20),
        ],
    )
    con.commit()

    # 1. Verify EXPLAIN QUERY PLAN uses partial index idx_events_non_heartbeat
    plan_rows = con.execute(
        f"EXPLAIN QUERY PLAN SELECT id, task_id, run_id, kind, payload, created_at FROM task_events WHERE kind != 'heartbeat' AND kind IN ({ke._RELEVANT_KINDS_SQL})"
    ).fetchall()
    assert any("idx_events_non_heartbeat" in str(r) for r in plan_rows), f"Missing partial index: {plan_rows}"
    con.close()

    store = TelemetryStore(data_dir, hermes_home=root, include_all_profiles=False)
    try:
        # Warm up snapshot, ledger, and workflows cache
        snap1 = store._get_snapshot(include_all_profiles=False)
        ledger1 = da._get_or_build_ledger(store, snap1, include_all_profiles=False)
        wf_p1 = store.get_workflows({"range": "7d", "limit": 1, "offset": 0})
        assert wf_p1["total"] == 2  # (t1->t2) and (t3)

        # Spy on full board reload, ledger rebuild, and workflow aggregation
        board_reloads = 0
        orig_read_once = ke._read_board_evidence_once

        def _spy_read_once(*args, **kwargs):
            nonlocal board_reloads
            board_reloads += 1
            return orig_read_once(*args, **kwargs)

        ledger_rebuilds = 0
        orig_build_ledger = da.build_attribution_ledger

        def _spy_build_ledger(*args, **kwargs):
            nonlocal ledger_rebuilds
            ledger_rebuilds += 1
            return orig_build_ledger(*args, **kwargs)

        agg_calls = 0
        orig_agg = da._aggregate_workflow_metrics

        def _spy_agg(*args, **kwargs):
            nonlocal agg_calls
            agg_calls += 1
            return orig_agg(*args, **kwargs)

        monkeypatch.setattr(ke, "_read_board_evidence_once", _spy_read_once)
        monkeypatch.setattr(da, "build_attribution_ledger", _spy_build_ledger)
        monkeypatch.setattr(da, "_aggregate_workflow_metrics", _spy_agg)

        # 2. Pure heartbeat burst + last_heartbeat_at updates MUST NOT bust snap, board, ledger, or workflow caches!
        con_hb = sqlite3.connect(str(kb))
        for i in range(5):
            con_hb.execute(
                "INSERT INTO task_events (task_id, run_id, kind, payload, created_at) VALUES ('t1', 1, 'heartbeat', '{\"ok\":true}', ?)",
                (now_s + 50 + i,),
            )
        con_hb.execute("UPDATE tasks SET last_heartbeat_at = ? WHERE id = 't1'", (now_s + 99,))
        con_hb.execute("UPDATE task_runs SET last_heartbeat_at = ? WHERE id = 1", (now_s + 99,))
        con_hb.commit()
        con_hb.close()

        snap2 = store._get_snapshot(include_all_profiles=False)
        assert snap2 is snap1
        assert snap2["snapshotKey"] == snap1["snapshotKey"]

        ledger2 = da._get_or_build_ledger(store, snap2, include_all_profiles=False)
        assert ledger2 is ledger1
        assert board_reloads == 0
        assert ledger_rebuilds == 0

        # 3. Relative range (7d) pagination hits workflow list cache with 0 re-aggregations!
        wf_p2 = store.get_workflows({"range": "7d", "limit": 1, "offset": 1})
        assert wf_p2["total"] == 2
        assert len(wf_p2["workflows"]) == 1
        assert wf_p2["workflows"][0]["rootTaskId"] != wf_p1["workflows"][0]["rootTaskId"]
        assert agg_calls == 0

        # 4. Dedicated _ledger_cache survives >35 distinct queries filling _analytics_cache
        for idx in range(40):
            store.get_workflows({"range": "7d", "q": f"nonexistent_query_{idx}"})
        ledger_after_flood = da._get_or_build_ledger(store, snap2, include_all_profiles=False)
        assert ledger_after_flood is ledger1
        assert ledger_rebuilds == 0

        # 5a. Real mutation: tasks.status change (without changing completed_at) MUST invalidate immediately!
        con_m1 = sqlite3.connect(str(kb))
        con_m1.execute("UPDATE tasks SET status = 'review' WHERE id = 't1'")
        con_m1.commit()
        con_m1.close()
        wf_m1 = store.get_workflows({"range": "7d", "limit": 10, "offset": 0})
        t1_item = next(w for w in wf_m1["workflows"] if w["rootTaskId"] == "t1")
        assert t1_item["status"] == "review"
        assert board_reloads >= 1 and ledger_rebuilds >= 1

        # 5b. Real mutation: task_runs.outcome & metadata update MUST invalidate immediately!
        prev_rebuilds = ledger_rebuilds
        con_m2 = sqlite3.connect(str(kb))
        con_m2.execute(
            "UPDATE task_runs SET status = 'ready', outcome = 'changes_requested', metadata = ? WHERE id = 1",
            (json.dumps({"worker_session_id": "s1", "note": "updated"}),),
        )
        con_m2.commit()
        con_m2.close()
        wf_m2 = store.get_workflows({"range": "7d", "limit": 10, "offset": 0})
        t1_m2 = next(w for w in wf_m2["workflows"] if w["rootTaskId"] == "t1")
        assert t1_m2["rejectionCount"] == 1
        assert ledger_rebuilds > prev_rebuilds

        # 5c. Real mutation: replace task_links (delete 1 + insert 1 keeping COUNT(*) == 1!) MUST invalidate immediately!
        prev_rebuilds = ledger_rebuilds
        con_m3 = sqlite3.connect(str(kb))
        con_m3.execute("DELETE FROM task_links WHERE parent_id = 't1' AND child_id = 't2'")
        con_m3.execute("INSERT INTO task_links VALUES ('t1', 't3')")
        con_m3.commit()
        con_m3.close()
        det_m3 = store.get_workflow_detail(source_key="", board="demo", task_id="t1", raw_filters={"range": "7d"})
        assert det_m3 is not None
        assert {t["taskId"] for t in det_m3["tasks"]} == {"t1", "t3"}
        assert ledger_rebuilds > prev_rebuilds

        # 5d. Real mutation: new non-heartbeat task_events row MUST invalidate immediately!
        prev_rebuilds = ledger_rebuilds
        con_m4 = sqlite3.connect(str(kb))
        con_m4.execute(
            "INSERT INTO task_events (task_id, run_id, kind, payload, created_at) VALUES ('t3', 3, 'changes_requested', '{\"reason\":\"fix me\"}', ?)",
            (now_s + 35,),
        )
        con_m4.commit()
        con_m4.close()
        wf_m4 = store.get_workflows({"range": "7d", "limit": 10, "offset": 0})
        t3_m4 = next(w for w in wf_m4["workflows"] if w["rootTaskId"] == "t1")
        assert t3_m4["rejectionCount"] == 2
        assert ledger_rebuilds > prev_rebuilds

        # 5e. Real mutation: new state.db session write MUST invalidate workflow cache immediately!
        prev_agg = agg_calls
        con_st = sqlite3.connect(str(root / "state.db"))
        con_st.execute(
            """
            INSERT INTO sessions (
                id, parent_session_id, source, model, billing_provider, billing_base_url,
                title, started_at, ended_at, last_activity_at, message_count, tool_call_count,
                api_call_count, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens,
                reasoning_tokens, cwd, git_repo_root, project_id, estimated_cost_usd, actual_cost_usd
            ) VALUES ('s4', NULL, 'cli', 'claude-sonnet-4-5', 'anthropic', '', 'New Session',
                ?, ?, ?, 2, 0, 2, 1000, 100, 0, 0, 0, '', '', '', 1.0, 1.0)
            """,
            (now_s + 40, now_s + 50, now_s + 50),
        )
        con_st.execute(
            """
            INSERT INTO session_model_usage (
                session_id, model, billing_provider, billing_base_url, billing_mode, task,
                api_call_count, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens,
                reasoning_tokens, estimated_cost_usd, actual_cost_usd, first_seen, last_seen
            ) VALUES ('s4', 'claude-sonnet-4-5', 'anthropic', '', '', '', 2, 1000, 100, 0, 0, 0, 1.0, 1.0, ?, ?)
            """,
            (now_s + 40, now_s + 50),
        )
        con_st.commit()
        con_st.close()
        store.get_workflows({"range": "7d", "limit": 10, "offset": 0})
        assert agg_calls > prev_agg

        # 5f. Real mutation: tasks.project_id change MUST invalidate snap & board contentStamp immediately!
        snap_before_pid = store._get_snapshot(include_all_profiles=False)
        con_pid = sqlite3.connect(str(kb))
        con_pid.execute("UPDATE tasks SET project_id = 'proj_beta' WHERE id = 't1'")
        con_pid.commit()
        con_pid.close()
        snap_after_pid = store._get_snapshot(include_all_profiles=False)
        assert snap_after_pid is not snap_before_pid
        assert snap_after_pid["snapshotKey"] != snap_before_pid["snapshotKey"]

        # 6. Degraded task_events (NULL id + BLOB payload) still match compute_kanban_content_stamp bit-for-bit!
        from dashboard.agent_monitor_core.sqlite_utils import compute_kanban_content_stamp
        kb_deg = root / "kanban" / "boards" / "degraded_ev" / "kanban.db"
        kb_deg.parent.mkdir(parents=True, exist_ok=True)
        c_deg = sqlite3.connect(str(kb_deg))
        c_deg.executescript(
            """
            CREATE TABLE tasks (id TEXT PRIMARY KEY, title TEXT, status TEXT, created_at INTEGER);
            CREATE TABLE task_runs (id INTEGER PRIMARY KEY, task_id TEXT, status TEXT, outcome TEXT, started_at INTEGER);
            CREATE TABLE task_events (id INTEGER, task_id TEXT, run_id INTEGER, kind TEXT, payload BLOB, created_at INTEGER);
            """
        )
        c_deg.execute("INSERT INTO tasks VALUES ('td1', 'Deg', 'done', ?)", (now_s,))
        c_deg.execute("INSERT INTO task_runs VALUES (1, 'td1', 'done', 'completed', ?)", (now_s,))
        c_deg.execute("INSERT INTO task_events VALUES (NULL, 'td1', 1, 'claimed', ?, ?)", (b'{"source_status":"todo"}', now_s))
        c_deg.execute("INSERT INTO task_events VALUES (5, 'td1', 1, 'review_requested', ?, ?)", (b'{"summary":"ok"}', now_s + 5))
        c_deg.commit()
        c_deg.close()
        deg_src = {"sourceKey": "root:board:degraded_ev", "board": "degraded_ev", "path": kb_deg, "realPath": str(kb_deg)}
        deg_loaded = ke._read_board_evidence_once(deg_src)
        deg_standalone = compute_kanban_content_stamp(
            kb_deg, include_events=True, relevant_event_kinds_sql=ke._RELEVANT_KINDS_SQL
        )
        assert deg_loaded["contentStamp"] == deg_standalone
    finally:
        store.close()
