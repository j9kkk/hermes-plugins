"""T2 tests: KanbanEvidenceReader and workflow_attribution conservation, semantics, degradation, security, and performance."""
from __future__ import annotations

import json
import sqlite3
import sys
import time
from pathlib import Path

PLUGIN_ROOT = Path(__file__).resolve().parent.parent
if str(PLUGIN_ROOT) not in sys.path:
    sys.path.insert(0, str(PLUGIN_ROOT))

from dashboard.agent_monitor_core.kanban_evidence import KanbanEvidenceReader, sanitize_excerpt  # noqa: E402
from dashboard.agent_monitor_core.store import TelemetryStore  # noqa: E402
from dashboard.agent_monitor_core.workflow_attribution import (  # noqa: E402
    build_attribution_ledger,
    summarize_run_cost,
    summarize_task_costs,
)


def _init_state_db(db_path: Path, sessions: list[tuple]) -> None:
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
    for s in sessions:
        sid, psid, src, model, bp, base_url, title, start_ts, end_ts, calls, inp, outp, actual_cost = s
        conn.execute(
            """
            INSERT INTO sessions VALUES (
                ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 4, 1, ?, ?, ?, 0, 0, 0,
                '/work/demo', '/work/demo', '', 0, ?
            )
            """,
            (sid, psid, src, model, bp, base_url, title, start_ts, end_ts, end_ts, calls, inp, outp, actual_cost),
        )
        conn.execute(
            """
            INSERT INTO session_model_usage VALUES (
                ?, ?, ?, ?, '', '', ?, ?, ?, 0, 0, 0, 0, ?, ?, ?
            )
            """,
            (sid, model, bp, base_url, calls, inp, outp, actual_cost, start_ts, end_ts),
        )
    conn.commit()
    conn.close()


def _init_kanban_full(
    db_path: Path,
    *,
    tasks: list[tuple],
    links: list[tuple[str, str]] = (),
    runs: list[tuple] = (),
    events: list[tuple] = (),
    include_runs: bool = True,
    include_events: bool = True,
) -> None:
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
        """
    )
    if include_runs:
        conn.executescript(
            """
            CREATE TABLE task_runs (
                id INTEGER PRIMARY KEY, task_id TEXT, profile TEXT, step_key TEXT,
                status TEXT, outcome TEXT, started_at INTEGER, ended_at INTEGER,
                summary TEXT, metadata TEXT, error TEXT
            );
            """
        )
    if include_events:
        conn.executescript(
            """
            CREATE TABLE task_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT, task_id TEXT, run_id INTEGER,
                kind TEXT, payload TEXT, created_at INTEGER
            );
            CREATE INDEX idx_events_non_heartbeat ON task_events (task_id, kind) WHERE kind != 'heartbeat';
            """
        )
    for t in tasks:
        conn.execute("INSERT INTO tasks VALUES (?, ?, ?, ?, ?, '', ?, '', ?, ?, ?, 0, 0)", t)
    for pid, cid in links:
        conn.execute("INSERT INTO task_links VALUES (?, ?)", (pid, cid))
    if include_runs:
        for r in runs:
            conn.execute("INSERT INTO task_runs VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?)", r)
    if include_events:
        for ev in events:
            conn.execute("INSERT INTO task_events (task_id, run_id, kind, payload, created_at) VALUES (?, ?, ?, ?, ?)", ev)
    conn.commit()
    conn.close()


def test_attribution_conservation_rework_dual_axis_and_owner_admitted_recovery(tmp_path: Path):
    """Verifies:
    - Codex P0-4 example ($10 R1 + $2 R2 rejection + $5 R3 crash + $8 R4 rework + $2 R5 done = $27)
    - Mutually exclusive breakdown sums to exact $27 while overlapping postRejectionUsd == $15
    - Reviewer runs with metadata=NULL recover session via owner_admitted
    - Duplicate metadata + owner_admitted on R1 counted ONCE
    - Shared session across 2 runs conserves total cost (no double counting)
    - Delegation child stops propagation when directly bound to another run
    """
    root = tmp_path / "hermes_root"
    coder_db = root / "profiles" / "coder" / "state.db"
    rev_db = root / "profiles" / "reviewer" / "state.db"
    data_dir = tmp_path / "am_data"
    t0 = 1_700_000_000

    _init_state_db(
        coder_db,
        [
            # R1: $10, plus subagent s_r1_sub ($1) that is NOT directly bound -> inherited ($11 total? Keep R1=$9 + sub=$1 = $10!)
            ("s_r1", "", "kanban", "claude-sonnet-4-5", "anthropic", "", "R1 impl", t0 + 10, t0 + 20, 5, 1000, 200, 9.0),
            ("s_r1_sub", "s_r1", "subagent", "claude-sonnet-4-5", "anthropic", "", "R1 sub", t0 + 12, t0 + 18, 2, 200, 50, 1.0),
            # Child of s_r1 that IS directly bound to R3 ($5) -> MUST NOT inherit into R1!
            ("s_r3", "s_r1", "subagent", "claude-sonnet-4-5", "anthropic", "", "R3 crash", t0 + 40, t0 + 50, 3, 500, 100, 5.0),
            # R4: $8 rework
            ("s_r4", "", "kanban", "claude-sonnet-4-5", "anthropic", "", "R4 fix", t0 + 60, t0 + 80, 6, 800, 150, 8.0),
            # Shared session used by two runs on task t_shared ($10 total -> $5 + $5)
            ("s_shared", "", "kanban", "claude-sonnet-4-5", "anthropic", "", "Shared", t0 + 100, t0 + 120, 4, 400, 100, 10.0),
        ],
    )
    _init_state_db(
        rev_db,
        [
            # R2: $2 first review (changes_requested), metadata is NULL -> recovered by owner_admitted!
            ("s_r2", "", "kanban", "claude-sonnet-4-5", "anthropic", "", "R2 rev", t0 + 25, t0 + 35, 2, 300, 100, 2.0),
            # R5: $2 final review (completed), metadata is NULL -> recovered by owner_admitted!
            ("s_r5", "", "kanban", "claude-sonnet-4-5", "anthropic", "", "R5 rev", t0 + 85, t0 + 95, 2, 300, 100, 2.0),
        ],
    )

    kb_db = root / "kanban" / "boards" / "demo" / "kanban.db"
    _init_kanban_full(
        kb_db,
        tasks=[
            ("t_main", "Main Feature", "done", "reviewer", "pm", "", t0, t0 + 10, t0 + 95),
            ("t_shared", "Shared Session Task", "done", "coder", "pm", "", t0 + 99, t0 + 100, t0 + 120),
        ],
        runs=[
            (1, "t_main", "coder", "review", "review_requested", t0 + 10, t0 + 20, "v1", json.dumps({"worker_session_id": "s_r1"}), ""),
            (2, "t_main", "reviewer", "ready", "changes_requested", t0 + 25, t0 + 35, "", None, ""),
            (3, "t_main", "coder", "crashed", "crashed", t0 + 40, t0 + 50, "", None, "OOM with sk-1234567890abcdef1234"),
            (4, "t_main", "coder", "review", "review_requested", t0 + 60, t0 + 80, "v2", None, ""),
            (5, "t_main", "reviewer", "done", "completed", t0 + 85, t0 + 95, "LGTM", None, ""),
            # Two runs sharing s_shared
            (6, "t_shared", "coder", "review", "review_requested", t0 + 100, t0 + 110, "", None, ""),
            (7, "t_shared", "coder", "done", "completed", t0 + 111, t0 + 120, "", None, ""),
        ],
        events=[
            # R1 has BOTH metadata AND owner_admitted -> must count ONCE
            ("t_main", 1, "owner_admitted", json.dumps({"db": str(coder_db), "session_id": "s_r1"}), t0 + 10),
            # R2 has metadata=NULL -> recovered via owner_admitted; changes_requested event + run.outcome -> count 1 rejection!
            ("t_main", 2, "owner_admitted", json.dumps({"db": str(rev_db), "session_id": "s_r2"}), t0 + 25),
            ("t_main", 2, "claimed", json.dumps({"source_status": "review"}), t0 + 25),
            ("t_main", 2, "changes_requested", json.dumps({"reason": "Fix token=supersecret12345 in /home/alice/repo"}), t0 + 35),
            # R3 directly binds s_r3 (child of s_r1!)
            ("t_main", 3, "owner_admitted", json.dumps({"db": str(coder_db), "session_id": "s_r3"}), t0 + 40),
            ("t_main", 4, "owner_admitted", json.dumps({"db": str(coder_db), "session_id": "s_r4"}), t0 + 60),
            ("t_main", 5, "owner_admitted", json.dumps({"db": str(rev_db), "session_id": "s_r5"}), t0 + 85),
            # t_shared: both runs bind s_shared
            ("t_shared", 6, "owner_admitted", json.dumps({"db": str(coder_db), "session_id": "s_shared"}), t0 + 100),
            ("t_shared", 7, "owner_admitted", json.dumps({"db": str(coder_db), "session_id": "s_shared"}), t0 + 111),
        ],
    )

    store = TelemetryStore(data_dir, hermes_home=root, include_all_profiles=True)
    try:
        snap = store._get_snapshot(include_all_profiles=True)
        ev_reader = KanbanEvidenceReader(root)
        boards = ev_reader.load_all_boards(include_all_profiles=True)
        ledger = build_attribution_ledger(snap, boards)

        # Global conservation invariant: every allocated record weight sums to exactly 1.0
        for uid, allocs in ledger["recordAllocations"].items():
            assert abs(sum(w for _, w, _ in allocs) - 1.0) < 1e-9, f"conservation violated for {uid}"

        # Check t_main dual-axis breakdown ($12 initial + $10 reworkNormal + $5 failure = $27)
        skey = boards[0]["sourceKey"]
        tf_main = ledger["taskFacts"][(skey, "t_main")]
        assert tf_main["rejectionCount"] == 1  # outcome + event deduplicated!
        assert tf_main["failureRunCount"] == 1
        st_main = summarize_task_costs(tf_main)
        assert st_main["attributedCostUsd"] == 27.0
        assert st_main["breakdown"] == {
            "initialNormalUsd": 12.0,
            "reworkNormalUsd": 10.0,
            "failureUsd": 5.0,
            "blockedUsd": 0.0,
            "otherUsd": 0.0,
        }
        assert round(sum(st_main["breakdown"].values()), 4) == st_main["attributedCostUsd"]
        assert st_main["diagnostics"]["postRejectionUsd"] == 15.0
        assert st_main["diagnostics"]["failureDuringReworkUsd"] == 5.0
        assert st_main["evidence"] == "full"

        # Check sanitization of excerpts (secret & home path redacted)
        r2_fact = next(r for r in tf_main["runs"] if r["runId"] == 2)
        assert "supersecret12345" not in r2_fact["reasonExcerpt"]
        assert "/home/alice" not in r2_fact["reasonExcerpt"]
        assert "[REDACTED]" in r2_fact["reasonExcerpt"]
        r3_fact = next(r for r in tf_main["runs"] if r["runId"] == 3)
        assert "sk-1234567890" not in r3_fact["reasonExcerpt"]

        # Check t_shared conservation ($10 split cleanly across 2 runs -> $5 + $5, never $20!)
        tf_shared = ledger["taskFacts"][(skey, "t_shared")]
        st_shared = summarize_task_costs(tf_shared)
        assert st_shared["attributedCostUsd"] == 10.0
        assert st_shared["coverage"]["sharedRuns"] == 2
        assert st_shared["evidence"] == "partial"
    finally:
        store.close()


def test_decomposition_reverse_links_diamonds_cycles_and_1200_depth_chain(tmp_path: Path):
    """Verifies:
    - PM decomposed -> [A, B] with reversed task_links (A->PM, B->PM) puts PM as workflow root
    - Diamond DAG marks secondary leaf reference as sharedRef=True without duplicating taskIds
    - Pure cycle & self-loop terminate cleanly
    - 1,200-deep session delegation chain completes without RecursionError
    """
    root = tmp_path / "hermes_root"
    data_dir = tmp_path / "am_data"
    t0 = 1_700_000_000

    # Build a 1,200-deep delegation chain in state.db
    deep_sessions = []
    for i in range(1200):
        sid = f"d_{i:04d}"
        psid = f"d_{i - 1:04d}" if i > 0 else ""
        deep_sessions.append(
            (sid, psid, "subagent" if i > 0 else "kanban", "deepseek-v3", "deepseek", "", f"Depth {i}", t0 + i, t0 + i + 1, 1, 100, 10, 0.001)
        )
    _init_state_db(root / "state.db", deep_sessions)

    kb_db = root / "kanban" / "boards" / "graph" / "kanban.db"
    _init_kanban_full(
        kb_db,
        tasks=[
            # Reversed decomposition: PM -> [A, B] via decomposed event, while task_links has A->PM, B->PM
            ("t_pm", "PM Epic", "done", "default", "pm", "", t0, t0, t0 + 100),
            ("t_a", "Subtask A", "done", "default", "pm", "", t0 + 1, t0 + 1, t0 + 50),
            ("t_b", "Subtask B", "done", "default", "pm", "", t0 + 2, t0 + 2, t0 + 60),
            # Diamond DAG: d_root -> d_left, d_right -> d_leaf
            ("d_root", "Diamond Root", "done", "default", "pm", "", t0 + 200, t0 + 200, t0 + 300),
            ("d_left", "Diamond Left", "done", "default", "pm", "", t0 + 201, t0 + 201, t0 + 250),
            ("d_right", "Diamond Right", "done", "default", "pm", "", t0 + 202, t0 + 202, t0 + 260),
            ("d_leaf", "Diamond Leaf", "done", "default", "pm", "", t0 + 203, t0 + 203, t0 + 290),
            # Pure cycle + self loop
            ("c_1", "Cycle 1", "done", "default", "pm", "", t0 + 400, t0 + 400, t0 + 410),
            ("c_2", "Cycle 2", "done", "default", "pm", "", t0 + 401, t0 + 401, t0 + 411),
        ],
        links=[
            ("t_a", "t_pm"),
            ("t_b", "t_pm"),
            ("d_root", "d_left"),
            ("d_root", "d_right"),
            ("d_left", "d_leaf"),
            ("d_right", "d_leaf"),
            ("c_1", "c_2"),
            ("c_2", "c_1"),
            ("c_1", "c_1"),
        ],
        runs=[
            (1, "t_a", "default", "done", "completed", t0 + 1, t0 + 50, "", None, ""),
        ],
        events=[
            ("t_pm", None, "decomposed", json.dumps({"child_ids": ["t_a", "t_b"]}), t0 + 1),
            ("t_a", 1, "owner_admitted", json.dumps({"db": str(root / "state.db"), "session_id": "d_0000"}), t0 + 1),
        ],
    )

    store = TelemetryStore(data_dir, hermes_home=root, include_all_profiles=False)
    try:
        snap = store._get_snapshot(include_all_profiles=False)
        boards = KanbanEvidenceReader(root).load_all_boards(include_all_profiles=False)
        ledger = build_attribution_ledger(snap, boards)

        # 1,200-deep delegation chain aggregated without RecursionError!
        skey = boards[0]["sourceKey"]
        r1 = ledger["runFacts"][(skey, "t_a", 1)]
        rc1 = summarize_run_cost(r1)
        assert abs(rc1["costUsd"] - 1.2) < 1e-4

        wf_by_root = {w["rootTaskId"]: w for w in ledger["workflows"]}
        # PM is the root of the decomposed workflow, with A & B as children
        assert "t_pm" in wf_by_root
        pm_wf = wf_by_root["t_pm"]
        assert pm_wf["relationSource"] == "decomposed"
        assert set(pm_wf["taskIds"]) == {"t_pm", "t_a", "t_b"}
        assert pm_wf["treeRows"][0]["taskId"] == "t_pm"
        assert {r["taskId"] for r in pm_wf["treeRows"][1:]} == {"t_a", "t_b"}

        # Diamond DAG: d_leaf appears once primary and once sharedRef=True, taskIds unique
        d_wf = wf_by_root["d_root"]
        assert len(d_wf["taskIds"]) == 4
        leaf_rows = [r for r in d_wf["treeRows"] if r["taskId"] == "d_leaf"]
        assert len(leaf_rows) == 2
        assert sum(1 for r in leaf_rows if r["sharedRef"]) == 1

        # Pure cycle terminates cleanly with both nodes once
        c_wf = wf_by_root["c_1"]
        assert set(c_wf["taskIds"]) == {"c_1", "c_2"}
    finally:
        store.close()


def test_graceful_degradation_unauthorized_db_and_17k_event_performance(tmp_path: Path, monkeypatch):
    """Verifies:
    - Missing task_events / task_runs degrades cleanly to evidence='none'
    - owner_admitted.db pointing to unauthorized profile DB is NEVER opened and marks profile_excluded
    - 17,000-row task_events table (mostly heartbeat) cold scan completes < 200ms
    """
    root = tmp_path / "hermes_root"
    coder_prof = root / "profiles" / "coder"
    rev_prof = root / "profiles" / "reviewer"
    data_dir = tmp_path / "am_data"
    t0 = 1_700_000_000

    _init_state_db(coder_prof / "state.db", [("s_c1", "", "kanban", "deepseek-v3", "deepseek", "", "C1", t0, t0 + 10, 2, 1000, 100, 1.5)])
    _init_state_db(rev_prof / "state.db", [("s_r1", "", "kanban", "deepseek-v3", "deepseek", "", "R1", t0 + 12, t0 + 20, 2, 1000, 100, 2.5)])

    # 1. Minimal legacy DB without task_runs or task_events
    minimal_kb = coder_prof / "kanban" / "boards" / "legacy" / "kanban.db"
    _init_kanban_full(
        minimal_kb,
        tasks=[("t_leg", "Legacy Task", "done", "coder", "", "s_c1", t0, t0, t0 + 10)],
        include_runs=False,
        include_events=False,
    )

    # 2. Board with 17,000 events (16,997 heartbeats + 3 real events) including unauthorized reviewer DB ref
    big_kb = coder_prof / "kanban" / "boards" / "big" / "kanban.db"
    big_events = [("t_big", 1, "heartbeat", "{}", t0 + i) for i in range(16_997)]
    big_events.extend(
        [
            ("t_big", 1, "owner_admitted", json.dumps({"db": str(coder_prof / "state.db"), "session_id": "s_c1"}), t0 + 1),
            ("t_big", 2, "owner_admitted", json.dumps({"db": str(rev_prof / "state.db"), "session_id": "s_r1"}), t0 + 12),
            ("t_big", 2, "changes_requested", json.dumps({"reason": "needs fix"}), t0 + 20),
        ]
    )
    assert len(big_events) == 17_000
    _init_kanban_full(
        big_kb,
        tasks=[("t_big", "Big Board Task", "done", "reviewer", "pm", "", t0, t0, t0 + 30)],
        runs=[
            (1, "t_big", "coder", "review", "review_requested", t0 + 1, t0 + 10, "", None, ""),
            (2, "t_big", "reviewer", "ready", "changes_requested", t0 + 12, t0 + 20, "", None, ""),
        ],
        events=big_events,
    )

    # Guard: spy on sqlite3.connect to guarantee rev_prof/state.db is NEVER opened in isolated mode!
    opened_paths: list[str] = []
    real_connect = sqlite3.connect

    def _spy_connect(target, *args, **kwargs):
        opened_paths.append(str(target))
        return real_connect(target, *args, **kwargs)

    monkeypatch.setattr(sqlite3, "connect", _spy_connect)

    store = TelemetryStore(data_dir, hermes_home=coder_prof, include_all_profiles=False)
    try:
        snap = store._get_snapshot(include_all_profiles=False)
        ev_reader = KanbanEvidenceReader(coder_prof)
        t_start = time.perf_counter()
        boards = ev_reader.load_all_boards(include_all_profiles=False)
        elapsed_ms = (time.perf_counter() - t_start) * 1000.0
        assert elapsed_ms < 200.0, f"17k event table cold scan took {elapsed_ms:.1f}ms (>=200ms)"

        # Unauthorized reviewer state.db was NEVER opened!
        assert not any("reviewer" in p for p in opened_paths), f"Unauthorized DB opened: {opened_paths}"

        ledger = build_attribution_ledger(snap, boards)
        assert ledger["crossProfileIncomplete"] is True
        assert "reviewer" in ledger["excludedProfiles"]

        # Legacy board degrades cleanly to evidence='none'
        leg_board = next(b for b in boards if b["board"] == "legacy")
        assert leg_board["hasTaskRuns"] is False and leg_board["hasTaskEvents"] is False
        leg_stats = summarize_task_costs(ledger["taskFacts"][(leg_board["sourceKey"], "t_leg")])
        assert leg_stats["evidence"] == "none"

        # Big board run 2 is profile_excluded with costUsd=None and canOpenSession=False
        big_board = next(b for b in boards if b["board"] == "big")
        r2 = ledger["runFacts"][(big_board["sourceKey"], "t_big", 2)]
        assert r2["attributionStatus"] == "profile_excluded"
        assert r2["canOpenSession"] is False
        assert summarize_run_cost(r2)["costUsd"] is None
    finally:
        store.close()


def test_sanitize_excerpt_redacts_credentials_and_control_chars():
    raw = (
        'Error:\x00\x9b31m Bearer eyJhbGciOiJIUzI1NiJ9.abcdef123456\n'
        '{"password":1234, "client_secret":"secVal", "api_key": "demoKey123", "access_token":"abc", "secret":"a, \\"b\\", c"}\n'
        'access_token=example123456 key=my_secret_value_123 in /Users/bob/app and /root/.hermes/state.db'
    )
    clean = sanitize_excerpt(raw, limit=300)
    assert "\x00" not in clean and "\x9b" not in clean
    for leaked in (
        "eyJhbGciOi",
        "1234",
        "secVal",
        "demoKey123",
        '"abc"',
        '\\"b\\"',
        "example123456",
        "my_secret_value_123",
        "/Users/bob",
        "/root/.hermes",
    ):
        assert leaked not in clean, f"Secret/path leaked: {leaked} in {clean}"
    assert "[REDACTED]" in clean
    # Truncated unclosed JSON password also redacted
    long_unclosed = '{"password":"' + ("Z" * 5000)
    assert "ZZZZ" not in sanitize_excerpt(long_unclosed, limit=120)
    # Non-ASCII whitespace (NBSP) and long newline padding before a secret are also redacted
    nbsp_bearer = "Bearer\u00a0eyJhbGciOiJIUzI1NiJ9.abcdef123456"
    assert "eyJhbGciOi" not in sanitize_excerpt(nbsp_bearer, limit=120)
    padded_key = "a" + ("\n" * 1015) + "sk-1234567890123456"
    assert "sk-12345" not in sanitize_excerpt(padded_key, limit=120)


def test_t2_round3_unauth_edge_cases_orphan_runs_invalid_run_ids_and_task_rej_dedup(tmp_path: Path):
    """Regression suite for all 6 T2 Round-2 P1 findings."""
    root = tmp_path / "current"
    data_dir = tmp_path / "am_data"
    t0 = 1_700_000_000

    _init_state_db(
        root / "state.db",
        [
            ("s_one", "", "kanban", "claude-sonnet-4-5", "anthropic", "", "One", t0, t0 + 10, 2, 100, 10, 1.0),
            ("s_orphan_share", "", "kanban", "claude-sonnet-4-5", "anthropic", "", "Orph", t0, t0 + 10, 2, 100, 10, 1.0),
        ],
    )

    # 1. Mixed auth + unauth owner_admitted, missing SID with unauth db, orphan run, and duplicate run_id=NULL rejections
    kb = root / "kanban" / "boards" / "r3" / "kanban.db"
    _init_kanban_full(
        kb,
        tasks=[
            ("t_nosid_unauth", "No SID Unauth", "done", "default", "pm", "", t0, t0, t0 + 10),
            ("t_mixed_unauth", "Mixed Auth Unauth", "done", "default", "pm", "", t0, t0, t0 + 10),
            ("t_live_orphan", "Live Task", "done", "default", "pm", "", t0, t0, t0 + 10),
            ("t_dup_task_rej", "Dup Task Rej", "done", "default", "pm", "", t0, t0, t0 + 10),
        ],
        runs=[
            (1, "t_nosid_unauth", "default", "done", "completed", t0, t0 + 10, "", json.dumps({"worker_session_id": "s_one"}), ""),
            (2, "t_mixed_unauth", "default", "done", "completed", t0, t0 + 10, "", None, ""),
            (3, "t_live_orphan", "default", "done", "completed", t0, t0 + 10, "", None, ""),
            # Orphan run referencing deleted task!
            (4, "t_deleted_orphan", "default", "done", "completed", t0, t0 + 10, "", None, ""),
        ],
        events=[
            # Missing session_id + unauthorized DB -> MUST still exclude!
            ("t_nosid_unauth", 1, "owner_admitted", json.dumps({"db": str(tmp_path / "other" / "state.db")}), t0),
            # Both authorized AND unauthorized owner_admitted on same Run -> MUST invalidate all bindings!
            ("t_mixed_unauth", 2, "owner_admitted", json.dumps({"db": str(root / "state.db"), "session_id": "s_one"}), t0),
            ("t_mixed_unauth", 2, "owner_admitted", json.dumps({"db": str(tmp_path / "other" / "state.db"), "session_id": "s_one"}), t0 + 1),
            # Live task & deleted orphan task share s_orphan_share -> live task MUST keep full $1.00!
            ("t_live_orphan", 3, "owner_admitted", json.dumps({"db": str(root / "state.db"), "session_id": "s_orphan_share"}), t0),
            ("t_deleted_orphan", 4, "owner_admitted", json.dumps({"db": str(root / "state.db"), "session_id": "s_orphan_share"}), t0),
            # Duplicate identical run_id=NULL changes_requested -> count ONCE!
            ("t_dup_task_rej", None, "changes_requested", json.dumps({"reason": "same reason"}), t0 + 5),
            ("t_dup_task_rej", None, "changes_requested", json.dumps({"reason": "same reason"}), t0 + 5),
        ],
    )

    # 2. Board with invalid (NULL and non-numeric) task_runs.id -> skipped & degraded to evidence='none'
    kb_bad_id = root / "kanban" / "boards" / "badrunid" / "kanban.db"
    kb_bad_id.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(str(kb_bad_id))
    con.executescript(
        """
        CREATE TABLE tasks (id TEXT PRIMARY KEY, title TEXT, status TEXT, created_at INTEGER);
        CREATE TABLE task_runs (id TEXT, task_id TEXT, profile TEXT, status TEXT, outcome TEXT, started_at INTEGER, metadata TEXT);
        CREATE TABLE task_events (id INTEGER PRIMARY KEY, task_id TEXT, run_id INTEGER, kind TEXT, payload TEXT, created_at INTEGER);
        """
    )
    con.execute("INSERT INTO tasks VALUES ('t_bad', 'Bad IDs', 'done', ?)", (t0,))
    con.execute("INSERT INTO task_runs VALUES (NULL, 't_bad', 'default', 'done', 'completed', ?, ?)", (t0, json.dumps({"worker_session_id": "s_one"})))
    con.execute("INSERT INTO task_runs VALUES ('r1', 't_bad', 'default', 'done', 'completed', ?, ?)", (t0, json.dumps({"worker_session_id": "s_one"})))
    con.execute("INSERT INTO task_runs VALUES ('r2', 't_bad', 'default', 'done', 'completed', ?, ?)", (t0, json.dumps({"worker_session_id": "s_one"})))
    con.commit()
    con.close()

    # 3. Board whose task_events lacks run_id column, containing unauthorized owner_admitted -> MUST block metadata fallback!
    kb_no_ev_rid = root / "kanban" / "boards" / "noevrid" / "kanban.db"
    kb_no_ev_rid.parent.mkdir(parents=True, exist_ok=True)
    con2 = sqlite3.connect(str(kb_no_ev_rid))
    con2.executescript(
        """
        CREATE TABLE tasks (id TEXT PRIMARY KEY, title TEXT, status TEXT, created_at INTEGER);
        CREATE TABLE task_runs (id INTEGER PRIMARY KEY, task_id TEXT, profile TEXT, status TEXT, outcome TEXT, started_at INTEGER, metadata TEXT);
        CREATE TABLE task_events (id INTEGER PRIMARY KEY, task_id TEXT, kind TEXT, payload TEXT, created_at INTEGER);
        """
    )
    con2.execute("INSERT INTO tasks VALUES ('t_ner', 'No Ev RunID', 'done', ?)", (t0,))
    con2.execute("INSERT INTO task_runs VALUES (1, 't_ner', 'default', 'done', 'completed', ?, ?)", (t0, json.dumps({"worker_session_id": "s_one"})))
    con2.execute("INSERT INTO task_events VALUES (1, 't_ner', 'owner_admitted', ?, ?)", (json.dumps({"db": str(tmp_path / "other" / "state.db"), "session_id": "s_one"}), t0))
    con2.commit()
    con2.close()

    store = TelemetryStore(data_dir, hermes_home=root, include_all_profiles=False)
    try:
        snap = store._get_snapshot(include_all_profiles=False)
        boards = KanbanEvidenceReader(root).load_all_boards(include_all_profiles=False)
        ledger = build_attribution_ledger(snap, boards)

        b_r3 = next(b for b in boards if b["board"] == "r3")
        sk = b_r3["sourceKey"]
        for rid_t in (("t_nosid_unauth", 1), ("t_mixed_unauth", 2)):
            rf = ledger["runFacts"][(sk, rid_t[0], rid_t[1])]
            assert rf["attributionStatus"] == "profile_excluded"
            assert rf["canOpenSession"] is False
            assert summarize_run_cost(rf)["costUsd"] is None

        # Orphan run filtered out -> live task keeps full $1.00!
        st_live = summarize_task_costs(ledger["taskFacts"][(sk, "t_live_orphan")])
        assert st_live["attributedCostUsd"] == 1.0
        assert (sk, "t_deleted_orphan", 4) not in ledger["runFacts"]

        # Duplicate task-level rejection deduped to 1
        assert ledger["taskFacts"][(sk, "t_dup_task_rej")]["rejectionCount"] == 1

        # Invalid/NULL/text run IDs skipped & evidence='none'
        b_bad = next(b for b in boards if b["board"] == "badrunid")
        st_bad = summarize_task_costs(ledger["taskFacts"][(b_bad["sourceKey"], "t_bad")])
        assert st_bad["evidence"] == "none"
        assert st_bad["attributedCostUsd"] == 0.0

        # Missing task_events.run_id + unauthorized owner_admitted blocks metadata fallback!
        b_ner = next(b for b in boards if b["board"] == "noevrid")
        rf_ner = ledger["runFacts"][(b_ner["sourceKey"], "t_ner", 1)]
        assert rf_ner["attributionStatus"] == "profile_excluded"
        assert rf_ner["canOpenSession"] is False
        assert summarize_run_cost(rf_ner)["costUsd"] is None
    finally:
        store.close()


def test_t2_round2_conservation_unauthorized_db_missing_cols_task_level_rejection_and_multi_root(tmp_path: Path):
    """Regression suite for all T2 Round-1 findings (6 P1 + 1 P2)."""
    root = tmp_path / "current"
    data_dir = tmp_path / "am_data"
    t0 = 1_700_000_000

    # 1. Three tasks sharing $1.00 + 49 runs sharing $4.90 -> exact integer & weight conservation
    _init_state_db(
        root / "state.db",
        [
            ("s_three", "", "kanban", "claude-sonnet-4-5", "anthropic", "", "Three", t0, t0 + 10, 3, 300, 30, 1.0),
            ("s_49", "", "kanban", "claude-sonnet-4-5", "anthropic", "", "FortyNine", t0, t0 + 10, 49, 490, 49, 4.9),
            ("s_unauth_same_sid", "", "kanban", "claude-sonnet-4-5", "anthropic", "", "AuthSame", t0, t0 + 10, 2, 100, 10, 1.0),
            ("s_tr1", "", "kanban", "claude-sonnet-4-5", "anthropic", "", "TR1", t0, t0 + 10, 2, 100, 10, 1.0),
            ("s_tr2", "", "kanban", "claude-sonnet-4-5", "anthropic", "", "TR2", t0 + 20, t0 + 30, 2, 100, 10, 2.0),
        ],
    )

    runs_49 = [(100 + i, "t_49", "default", "done", "completed", t0 + i, t0 + i + 1, "", None, "") for i in range(49)]
    events_49 = [
        ("t_49", 100 + i, "owner_admitted", json.dumps({"db": str(root / "state.db"), "session_id": "s_49"}), t0 + i)
        for i in range(49)
    ]

    kb_main = root / "kanban" / "boards" / "conv" / "kanban.db"
    _init_kanban_full(
        kb_main,
        tasks=[
            ("t_s1", "Share 1", "done", "default", "pm", "", t0, t0, t0 + 10),
            ("t_s2", "Share 2", "done", "default", "pm", "", t0, t0, t0 + 10),
            ("t_s3", "Share 3", "done", "default", "pm", "", t0, t0, t0 + 10),
            ("t_49", "Share 49", "done", "default", "pm", "", t0, t0, t0 + 60),
            # Unauthorized previous/state.db with same inferred profile name 'default' AND same SID metadata!
            ("t_unauth", "Unauth Same Profile", "done", "default", "pm", "", t0, t0, t0 + 10),
            # Task-level (run_id=NULL) changes_requested dedup & rework stage transition
            ("t_dedup_rej", "Dedup Rej", "done", "default", "pm", "", t0, t0, t0 + 30),
            ("t_only_ev_rej", "Event-Only Rej", "done", "default", "pm", "", t0, t0, t0 + 30),
            # Multi-root dependency DAG: mr_a -> mr_c, mr_b -> mr_c
            ("mr_a", "Root A", "done", "default", "pm", "", t0 + 1, t0 + 1, t0 + 10),
            ("mr_b", "Root B", "done", "default", "pm", "", t0 + 2, t0 + 2, t0 + 10),
            ("mr_c", "Shared Child C", "done", "default", "pm", "", t0 + 3, t0 + 3, t0 + 10),
        ],
        links=[("mr_a", "mr_c"), ("mr_b", "mr_c")],
        runs=[
            (1, "t_s1", "default", "done", "completed", t0, t0 + 10, "", None, ""),
            (2, "t_s2", "default", "done", "completed", t0, t0 + 10, "", None, ""),
            (3, "t_s3", "default", "done", "completed", t0, t0 + 10, "", None, ""),
            (4, "t_unauth", "default", "done", "completed", t0, t0 + 10, "", json.dumps({"worker_session_id": "s_unauth_same_sid"}), ""),
            # t_dedup_rej: R5 has outcome=changes_requested AND task-level changes_requested at same ts -> count ONCE!
            (5, "t_dedup_rej", "default", "ready", "changes_requested", t0, t0 + 10, "", None, ""),
            # t_only_ev_rej: R6 normal, then task-level changes_requested at t0+15, then R7 crashed at t0+20 -> R7 is rework!
            (6, "t_only_ev_rej", "default", "review", "review_requested", t0, t0 + 10, "", None, ""),
            (7, "t_only_ev_rej", "default", "crashed", "crashed", t0 + 20, t0 + 30, "", None, ""),
            *runs_49,
        ],
        events=[
            ("t_s1", 1, "owner_admitted", json.dumps({"db": str(root / "state.db"), "session_id": "s_three"}), t0),
            ("t_s2", 2, "owner_admitted", json.dumps({"db": str(root / "state.db"), "session_id": "s_three"}), t0),
            ("t_s3", 3, "owner_admitted", json.dumps({"db": str(root / "state.db"), "session_id": "s_three"}), t0),
            ("t_unauth", 4, "owner_admitted", json.dumps({"db": str(tmp_path / "previous" / "state.db"), "session_id": "s_unauth_same_sid"}), t0),
            ("t_dedup_rej", None, "changes_requested", json.dumps({"reason": "dup"}), t0 + 10),
            ("t_only_ev_rej", 6, "owner_admitted", json.dumps({"db": str(root / "state.db"), "session_id": "s_tr1"}), t0),
            ("t_only_ev_rej", None, "changes_requested", json.dumps({"reason": "manual reject"}), t0 + 15),
            ("t_only_ev_rej", 7, "owner_admitted", json.dumps({"db": str(root / "state.db"), "session_id": "s_tr2"}), t0 + 20),
            *events_49,
        ],
    )

    # 2. Board missing ONLY task_events table -> evidence MUST degrade to 'none'
    kb_no_ev = root / "kanban" / "boards" / "noevents" / "kanban.db"
    _init_kanban_full(
        kb_no_ev,
        tasks=[("t_ne", "No Events", "done", "default", "pm", "", t0, t0, t0 + 10)],
        runs=[(1, "t_ne", "default", "done", "completed", t0, t0 + 10, "", json.dumps({"worker_session_id": "s_tr1"}), "")],
        include_runs=True,
        include_events=False,
    )

    # 3. Board whose task_runs lacks 'id' column -> MUST NOT fabricate duplicate run_id=0 rows!
    kb_no_id = root / "kanban" / "boards" / "norunid" / "kanban.db"
    kb_no_id.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(str(kb_no_id))
    con.executescript(
        """
        CREATE TABLE tasks (id TEXT PRIMARY KEY, title TEXT, status TEXT, created_at INTEGER);
        CREATE TABLE task_runs (task_id TEXT, profile TEXT, status TEXT, metadata TEXT);
        CREATE TABLE task_events (id INTEGER PRIMARY KEY, task_id TEXT, run_id INTEGER, kind TEXT, payload TEXT, created_at INTEGER);
        """
    )
    con.execute("INSERT INTO tasks VALUES ('t_nid', 'No Run ID', 'done', ?)", (t0,))
    con.execute("INSERT INTO task_runs VALUES ('t_nid', 'default', 'done', ?)", (json.dumps({"worker_session_id": "s_tr1"}),))
    con.execute("INSERT INTO task_runs VALUES ('t_nid', 'default', 'done', ?)", (json.dumps({"worker_session_id": "s_tr1"}),))
    con.commit()
    con.close()

    store = TelemetryStore(data_dir, hermes_home=root, include_all_profiles=False)
    try:
        snap = store._get_snapshot(include_all_profiles=False)
        boards = KanbanEvidenceReader(root).load_all_boards(include_all_profiles=False)
        ledger = build_attribution_ledger(snap, boards)

        # Strict float weight sum == 1.0 even for 49-way share!
        for uid, allocs in ledger["recordAllocations"].items():
            assert sum(w for _, w, _ in allocs) == 1.0

        b_conv = next(b for b in boards if b["board"] == "conv")
        skey = b_conv["sourceKey"]

        # Three tasks sharing $1.00 sum to EXACTLY $1.0000 (1_000_000 micro-dollar units)
        units_3 = [summarize_task_costs(ledger["taskFacts"][(skey, tid)])["attributedCostUnits"] for tid in ("t_s1", "t_s2", "t_s3")]
        assert sum(units_3) == 1_000_000
        assert round(sum(u / 1_000_000.0 for u in units_3), 4) == 1.0

        # Unauthorized previous/state.db MUST NOT fall back to metadata -> profile_excluded, costUsd=None, canOpenSession=False
        r_unauth = ledger["runFacts"][(skey, "t_unauth", 4)]
        assert r_unauth["attributionStatus"] == "profile_excluded"
        assert r_unauth["canOpenSession"] is False
        assert summarize_run_cost(r_unauth)["costUsd"] is None

        # Task-level changes_requested dedup & rework transition
        assert ledger["taskFacts"][(skey, "t_dedup_rej")]["rejectionCount"] == 1
        tf_ev_only = ledger["taskFacts"][(skey, "t_only_ev_rej")]
        assert tf_ev_only["rejectionCount"] == 1
        st_ev_only = summarize_task_costs(tf_ev_only)
        assert st_ev_only["diagnostics"]["postRejectionUsd"] == 2.0
        assert st_ev_only["diagnostics"]["failureDuringReworkUsd"] == 2.0

        # Multi-root DAG: mr_b is a depth-0 root (NOT child of mr_a) and shows sharedRef=True for mr_c
        mr_wf = next(w for w in ledger["workflows"] if "mr_a" in w["taskIds"])
        mr_b_row = next(r for r in mr_wf["treeRows"] if r["taskId"] == "mr_b")
        assert mr_b_row["depth"] == 0 and mr_b_row["parentTaskId"] is None
        mr_c_rows = [r for r in mr_wf["treeRows"] if r["taskId"] == "mr_c"]
        assert len(mr_c_rows) == 2 and sum(1 for r in mr_c_rows if r["sharedRef"]) == 1

        # Missing task_events degrades to evidence='none'
        b_ne = next(b for b in boards if b["board"] == "noevents")
        assert summarize_task_costs(ledger["taskFacts"][(b_ne["sourceKey"], "t_ne")])["evidence"] == "none"

        # Missing task_runs.id degrades to evidence='none' with 0 synthetic runs (no $2 double count!)
        b_nid = next(b for b in boards if b["board"] == "norunid")
        st_nid = summarize_task_costs(ledger["taskFacts"][(b_nid["sourceKey"], "t_nid")])
        assert st_nid["evidence"] == "none"
        assert st_nid["attributedCostUsd"] == 0.0
    finally:
        store.close()


def test_exclusion_semantics_isolation_vs_external_and_zero_sibling_probing(tmp_path: Path, monkeypatch):
    """T1: Split isolation-excluded vs external/migrated-excluded with zero sibling FS probing."""
    root = tmp_path / "hermes_root"
    coder_prof = root / "profiles" / "coder"
    rev_prof = root / "profiles" / "reviewer"
    data_dir = tmp_path / "am_data"
    t0 = 1_700_000_000

    _init_state_db(coder_prof / "state.db", [("s_c1", "", "kanban", "deepseek-v3", "deepseek", "", "C1", t0, t0 + 10, 2, 1000, 100, 1.5)])
    _init_state_db(rev_prof / "state.db", [("s_r1", "", "kanban", "deepseek-v3", "deepseek", "", "R1", t0 + 12, t0 + 20, 2, 1000, 100, 2.5)])
    _init_state_db(root / "state.db", [("s_d1", "", "kanban", "deepseek-v3", "deepseek", "", "D1", t0, t0 + 10, 2, 1000, 100, 1.0)])

    # Board 1 (coder profile): sibling reviewer run (isolation) + external DB run with run.profile='coder' (external!)
    kb_iso = coder_prof / "kanban" / "boards" / "alpha" / "kanban.db"
    _init_kanban_full(
        kb_iso,
        tasks=[
            ("t_iso", "Sibling Isolation Task", "done", "reviewer", "pm", "", t0, t0, t0 + 20),
            ("t_ext", "External DB Task", "done", "coder", "pm", "", t0, t0, t0 + 20),
        ],
        runs=[
            (1, "t_iso", "coder", "review", "review_requested", t0, t0 + 10, "", None, ""),
            (2, "t_iso", "reviewer", "ready", "changes_requested", t0 + 12, t0 + 20, "", None, ""),
            # External DB path /tmp/other/state.db with run.profile='coder' MUST be classified as external, NOT isolation!
            (3, "t_ext", "coder", "done", "completed", t0, t0 + 10, "", json.dumps({"worker_session_id": "s_c1"}), ""),
        ],
        events=[
            ("t_iso", 1, "owner_admitted", json.dumps({"db": str(coder_prof / "state.db"), "session_id": "s_c1"}), t0 + 1),
            ("t_iso", 2, "owner_admitted", json.dumps({"db": str(rev_prof / "state.db"), "session_id": "s_r1"}), t0 + 12),
            ("t_ext", 3, "owner_admitted", json.dumps({"db": "/tmp/other/state.db", "session_id": "s_c1"}), t0 + 1),
        ],
    )

    # Guard: spy on Path.iterdir & sqlite3.connect during isolated build_attribution_ledger
    iterdir_targets: list[str] = []
    real_iterdir = Path.iterdir

    def _spy_iterdir(self):
        iterdir_targets.append(str(self))
        return real_iterdir(self)

    opened_paths: list[str] = []
    real_connect = sqlite3.connect

    def _spy_connect(target, *args, **kwargs):
        opened_paths.append(str(target))
        return real_connect(target, *args, **kwargs)

    store = TelemetryStore(data_dir, hermes_home=coder_prof, include_all_profiles=False)
    try:
        monkeypatch.setattr(Path, "iterdir", _spy_iterdir)
        monkeypatch.setattr(sqlite3, "connect", _spy_connect)

        snap_iso = store._get_snapshot(include_all_profiles=False)
        boards_iso = KanbanEvidenceReader(coder_prof).load_all_boards(include_all_profiles=False)
        ledger_iso = build_attribution_ledger(snap_iso, boards_iso)

        # Zero unauthorized DB opens & zero probing of root/profiles directory in isolated mode!
        assert not any("reviewer" in p for p in opened_paths), f"Opened unauthorized DB: {opened_paths}"
        assert not any(Path(p) == root / "profiles" for p in iterdir_targets), f"Probed profiles dir: {iterdir_targets}"

        b_alpha = next(b for b in boards_iso if b["board"] == "alpha")
        sk = b_alpha["sourceKey"]

        # Sibling reviewer run -> isolation
        r_iso = ledger_iso["runFacts"][(sk, "t_iso", 2)]
        assert r_iso["attributionStatus"] == "profile_excluded"
        assert r_iso["exclusionKind"] == "isolation"
        assert r_iso["isolationExcludedProfiles"] == ["reviewer"]
        assert r_iso["externalExcludedLabels"] == []
        assert summarize_run_cost(r_iso)["costUsd"] is None
        assert r_iso["canOpenSession"] is False

        # External /tmp/other/state.db run (even with run.profile='coder') -> external, NEVER isolation!
        r_ext = ledger_iso["runFacts"][(sk, "t_ext", 3)]
        assert r_ext["attributionStatus"] == "profile_excluded"
        assert r_ext["exclusionKind"] == "external"
        assert r_ext["isolationExcludedProfiles"] == []
        assert r_ext["externalExcludedLabels"] == ["external:default"]
        assert summarize_run_cost(r_ext)["costUsd"] is None
        assert r_ext["canOpenSession"] is False

        assert ledger_iso["crossProfileIncomplete"] is True
        assert ledger_iso["excludedProfiles"] == ["reviewer"]
        assert ledger_iso["externalIncomplete"] is True
        assert ledger_iso["externalExcludedLabels"] == ["external:default"]

        # Now add a board under root with migrated macOS path & deleted profile 'joker' and test include_all=True
        monkeypatch.undo()
        kb_mig = root / "kanban" / "boards" / "legacyhost" / "kanban.db"
        _init_kanban_full(
            kb_mig,
            tasks=[("t_mig", "Migrated Task", "done", "default", "pm", "", t0, t0, t0 + 30)],
            runs=[
                (1, "t_mig", "default", "done", "completed", t0, t0 + 10, "", None, ""),
                (2, "t_mig", "joker", "done", "completed", t0 + 15, t0 + 25, "", None, ""),
            ],
            events=[
                ("t_mig", 1, "owner_admitted", json.dumps({"db": "/Users/joker/.hermes/state.db", "session_id": "s_d1"}), t0 + 1),
            ],
        )

        snap_all = store._get_snapshot(include_all_profiles=True)
        boards_all = KanbanEvidenceReader(coder_prof).load_all_boards(include_all_profiles=True)
        ledger_all = build_attribution_ledger(snap_all, boards_all)

        # In cross-profile mode, isolation is ALWAYS empty; migrated/deleted belong strictly to external!
        assert ledger_all["includeAllProfiles"] is True
        assert ledger_all["crossProfileIncomplete"] is False
        assert ledger_all["excludedProfiles"] == []
        assert ledger_all["externalIncomplete"] is True
        assert "external:default" in ledger_all["externalExcludedLabels"]
        assert "joker" in ledger_all["externalExcludedLabels"]
        assert all("/Users/" not in lbl and "joker/.hermes" not in lbl for lbl in ledger_all["externalExcludedLabels"])

        # Edge cases: trailing slash DB path extracts real dir name (not fallback), .hidden -> external, whitespace profile -> unresolved
        kb_edge = coder_prof / "kanban" / "boards" / "edges" / "kanban.db"
        _init_kanban_full(
            kb_edge,
            tasks=[
                ("t_slash", "Trailing Slash", "done", "coder", "pm", "", t0, t0, t0 + 10),
                ("t_dot", "Hidden Dir", "done", "coder", "pm", "", t0, t0, t0 + 10),
                ("t_wsprof", "Blank Profile", "done", "coder", "pm", "", t0, t0, t0 + 10),
            ],
            runs=[
                (1, "t_slash", "coder", "done", "completed", t0, t0 + 10, "", None, ""),
                (2, "t_dot", "coder", "done", "completed", t0, t0 + 10, "", None, ""),
                (3, "t_wsprof", "   ", "done", "completed", t0, t0 + 10, "", None, ""),
            ],
            events=[
                ("t_slash", 1, "owner_admitted", json.dumps({"db": str(rev_prof / "state.db") + "/", "session_id": "s_r1"}), t0 + 1),
                ("t_dot", 2, "owner_admitted", json.dumps({"db": str(root / "profiles" / ".hidden" / "state.db"), "session_id": "s_h1"}), t0 + 1),
            ],
        )
        snap_edge = store._get_snapshot(include_all_profiles=False)
        boards_edge = KanbanEvidenceReader(coder_prof).load_all_boards(include_all_profiles=False)
        ledger_edge = build_attribution_ledger(snap_edge, boards_edge)
        b_edge = next(b for b in boards_edge if b["board"] == "edges")
        sk_e = b_edge["sourceKey"]
        r_slash = ledger_edge["runFacts"][(sk_e, "t_slash", 1)]
        assert r_slash["exclusionKind"] == "isolation"
        assert r_slash["isolationExcludedProfiles"] == ["reviewer"]
        r_dot = ledger_edge["runFacts"][(sk_e, "t_dot", 2)]
        assert r_dot["exclusionKind"] == "external"
        assert r_dot["isolationExcludedProfiles"] == []
        r_wsprof = ledger_edge["runFacts"][(sk_e, "t_wsprof", 3)]
        assert r_wsprof["attributionStatus"] == "unresolved"
        assert r_wsprof["exclusionKind"] == "none"
    finally:
        store.close()


def test_t2_micro_dollar_four_bucket_split_cancelled_and_narrow_filter(tmp_path: Path):
    """T2 AC:
    1. Micro-dollar conservation prevents 500x $0.00004 rows from truncating to $0.00.
    2. Odd 4-bucket token split across shared runs preserves per-Run sum(4 buckets) == run.tokens
       AND cross-Run sum == original record.
    3. cancelled/canceled outcomes map to failure.
    4. Uncatalogued model with positive actual_cost_usd is NOT falsely downgraded to unpriced.
    5. Narrow provider/model filter excludes unrelated $0 workflows instead of leaking by timestamp.
    """
    import time

    root = tmp_path / "micro_root"
    data_dir = tmp_path / "micro_data"
    t0 = int(time.time()) - 120

    state_db = root / "state.db"
    state_db.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(state_db))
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
        """
    )
    conn.execute(
        "INSERT INTO sessions VALUES ('s_odd','','kanban','claude-sonnet-4-5','anthropic','','Odd Split',?,?,?,2,0,1,1,1,1,0,0,'','','',0,0.01)",
        (t0, t0 + 10, t0 + 10),
    )
    conn.execute(
        "INSERT INTO session_model_usage VALUES ('s_odd','claude-sonnet-4-5','anthropic','','','',1,1,1,1,0,0,0,0.01,?,?)",
        (t0, t0 + 10),
    )
    conn.execute(
        "INSERT INTO sessions VALUES ('s_micro','','kanban','deepseek-v3','deepseek','','Micro Rows',?,?,?,500,0,500,500,500,0,0,0,'','','',0,0.02)",
        (t0, t0 + 10, t0 + 10),
    )
    for idx in range(500):
        conn.execute(
            "INSERT INTO session_model_usage VALUES ('s_micro','deepseek-v3','deepseek','',?, '',1,1,1,0,0,0,0,0.00004,?,?)",
            (f"m{idx}", t0, t0 + 10),
        )
    conn.execute(
        "INSERT INTO sessions VALUES ('s_paid_unk','','kanban','vendor/custom-unknown-x','openrouter','','Paid Unknown',?,?,?,2,0,1,1000,200,0,0,0,'','','',0,1.25)",
        (t0, t0 + 10, t0 + 10),
    )
    conn.execute(
        "INSERT INTO session_model_usage VALUES ('s_paid_unk','vendor/custom-unknown-x','openrouter','','','',1,1000,200,0,0,0,0,1.25,?,?)",
        (t0, t0 + 10),
    )
    conn.execute(
        "INSERT INTO sessions VALUES ('s_cancel','','kanban','gpt-5','openai','','Cancelled Run',?,?,?,2,0,1,1000,200,0,0,0,'','','',0,0.50)",
        (t0, t0 + 10, t0 + 10),
    )
    conn.execute(
        "INSERT INTO session_model_usage VALUES ('s_cancel','gpt-5','openai','','','',1,1000,200,0,0,0,0,0.50,?,?)",
        (t0, t0 + 10),
    )
    conn.commit()
    conn.close()

    kb = root / "kanban" / "boards" / "micro" / "kanban.db"
    _init_kanban_full(
        kb,
        tasks=[
            ("t_odd1", "Odd 1", "done", "default", "pm", "", t0, t0, t0 + 10),
            ("t_odd2", "Odd 2", "done", "default", "pm", "", t0, t0, t0 + 10),
            ("t_micro", "Micro Task", "done", "default", "pm", "", t0, t0, t0 + 10),
            ("t_paid", "Paid Unknown Task", "done", "default", "pm", "", t0, t0, t0 + 10),
            ("t_cancel", "Cancelled Task", "failed", "default", "pm", "", t0, t0, t0 + 10),
        ],
        runs=[
            (1, "t_odd1", "default", "done", "completed", t0, t0 + 10, "", None, ""),
            (2, "t_odd2", "default", "done", "completed", t0, t0 + 10, "", None, ""),
            (3, "t_micro", "default", "done", "completed", t0, t0 + 10, "", None, ""),
            (4, "t_paid", "default", "done", "completed", t0, t0 + 10, "", None, ""),
            (5, "t_cancel", "default", "cancelled", "cancelled", t0, t0 + 10, "", None, ""),
        ],
        events=[
            ("t_odd1", 1, "owner_admitted", json.dumps({"db": str(state_db), "session_id": "s_odd"}), t0),
            ("t_odd2", 2, "owner_admitted", json.dumps({"db": str(state_db), "session_id": "s_odd"}), t0),
            ("t_micro", 3, "owner_admitted", json.dumps({"db": str(state_db), "session_id": "s_micro"}), t0),
            ("t_paid", 4, "owner_admitted", json.dumps({"db": str(state_db), "session_id": "s_paid_unk"}), t0),
            ("t_cancel", 5, "owner_admitted", json.dumps({"db": str(state_db), "session_id": "s_cancel"}), t0),
        ],
    )

    store = TelemetryStore(data_dir, hermes_home=root, include_all_profiles=False)
    try:
        # 1. Micro-dollar precision: $0.0200 conserved identically across Summary, Sessions, Diagnostics & Workflows
        summary = store.get_cost_summary({"range": "24h", "model": "deepseek-v3"})
        sess_c = store.get_session_costs({"range": "24h", "model": "deepseek-v3"})
        diag = store.get_cost_diagnostics({"range": "24h", "model": "deepseek-v3"})
        wfs = store.get_workflows({"range": "24h", "model": "deepseek-v3"})
        assert summary["totals"]["totalCostUsd"] == 0.02
        assert sess_c["sessions"][0]["directCostUsd"] == 0.02
        assert diag["totalCostUsd"] == 0.02
        # Narrow filter (model=deepseek-v3) MUST return ONLY t_micro (not unrelated $0 workflows!)
        assert wfs["total"] == 1
        assert wfs["workflows"][0]["rootTaskId"] == "t_micro"
        assert wfs["workflows"][0]["totalCostUsd"] == 0.02
        assert diag["evidenceSummary"]["totalChains"] == 1

        # 2. Odd 4-bucket token split conservation per Run AND across Runs
        snap = store._get_snapshot(include_all_profiles=False)
        boards = KanbanEvidenceReader(root).load_all_boards(include_all_profiles=False)
        ledger = build_attribution_ledger(snap, boards)
        sk = boards[0]["sourceKey"]
        r1 = summarize_run_cost(ledger["runFacts"][(sk, "t_odd1", 1)])
        r2 = summarize_run_cost(ledger["runFacts"][(sk, "t_odd2", 2)])
        assert r1["inputTokens"] + r1["cacheReadTokens"] + r1["cacheWriteTokens"] + r1["outputTokens"] == r1["tokens"]
        assert r2["inputTokens"] + r2["cacheReadTokens"] + r2["cacheWriteTokens"] + r2["outputTokens"] == r2["tokens"]
        assert r1["tokens"] + r2["tokens"] == 3

        # 3. Cancelled outcome classified as failure
        rf_cancel = ledger["runFacts"][(sk, "t_cancel", 5)]
        assert rf_cancel["resultAxis"] == "failure"

        # 4. Paid uncatalogued model NOT falsely downgraded to unpriced
        rf_paid = ledger["runFacts"][(sk, "t_paid", 4)]
        assert rf_paid["attributionStatus"] == "direct"
    finally:
        store.close()
