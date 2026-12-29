"""T4 API contract tests for /costs/diagnostics, /workflows, /workflows/detail, and /costs/sessions hint/excludeCron."""
from __future__ import annotations

import json
import sqlite3
import sys
import time
from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient

PLUGIN_ROOT = Path(__file__).resolve().parent.parent
if str(PLUGIN_ROOT) not in sys.path:
    sys.path.insert(0, str(PLUGIN_ROOT))

from dashboard import plugin_api  # noqa: E402
from dashboard.agent_monitor_core.store import TelemetryStore  # noqa: E402


def _make_state_db(db_path: Path, rows: list[tuple]) -> None:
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
    for sid, src, title, ts, calls, inp, cr, cost in rows:
        conn.execute(
            """
            INSERT INTO sessions VALUES (
                ?, '', ?, 'claude-sonnet-4-5', 'anthropic', '', ?, ?, ?, ?,
                4, 1, ?, ?, 1000, ?, 0, 0, '/work/demo', '/work/demo', '', 0, ?
            )
            """,
            (sid, src, title, ts - 10, ts, ts, calls, inp, cr, cost),
        )
        conn.execute(
            """
            INSERT INTO session_model_usage VALUES (
                ?, 'claude-sonnet-4-5', 'anthropic', '', '', '', ?, ?, 1000, ?, 0, 0, 0, ?, ?, ?
            )
            """,
            (sid, calls, inp, cr, cost, ts - 10, ts),
        )
    conn.commit()
    conn.close()


def _make_kanban_db(db_path: Path, tasks: list[tuple], runs: list[tuple], events: list[tuple]) -> None:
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


def test_workflow_and_diagnostics_api_contracts_validation_and_isolation(tmp_path: Path, monkeypatch):
    root = tmp_path / "hermes_root"
    coder = root / "profiles" / "coder"
    reviewer = root / "profiles" / "reviewer"
    data_dir = tmp_path / "am_data"
    now = int(time.time())

    _make_state_db(
        coder / "state.db",
        [
            ("s_c1", "kanban", "Coder R1", now - 200, 10, 10_000, 90_000, 5.0),
            ("s_c2", "kanban", "Coder R3 Rework", now - 50, 65, 60_000, 10_000, 8.0),
            ("s_cron", "cron", "Cron Poll", now - 20, 5, 60_000, 10_000, 2.0),
        ],
    )
    _make_state_db(
        root / "state.db",
        [("s_root", "kanban", "Root R1", now - 280, 3, 10_000, 90_000, 1.0)],
    )
    _make_state_db(
        reviewer / "state.db",
        [("s_r2", "kanban", "Reviewer R2", now - 100, 4, 10_000, 90_000, 3.0)],
    )

    # Same-slug board "demo" in BOTH root and coder profile (tests unambiguous sourceKey lookup!)
    _make_kanban_db(
        root / "kanban" / "boards" / "demo" / "kanban.db",
        tasks=[("t_dup", "Root Demo Task", "done", "default", "pm", "s_root", now - 300, now - 300, now - 200)],
        runs=[(1, "t_dup", "default", "done", "completed", now - 300, now - 200, "", None, "")],
        events=[
            ("t_dup", 1, "owner_admitted", json.dumps({"db": str(root / "state.db"), "session_id": "s_root"}), now - 280),
        ],
    )
    _make_kanban_db(
        coder / "kanban" / "boards" / "demo" / "kanban.db",
        tasks=[("t_dup", "Coder Demo Task", "done", "coder", "pm", "s_c1", now - 250, now - 200, now - 40)],
        runs=[
            (1, "t_dup", "coder", "review", "review_requested", now - 200, now - 150, "", None, ""),
            (2, "t_dup", "reviewer", "ready", "changes_requested", now - 120, now - 100, "", None, ""),
            (3, "t_dup", "coder", "done", "completed", now - 80, now - 40, "", None, ""),
        ],
        events=[
            ("t_dup", 1, "owner_admitted", json.dumps({"db": str(coder / "state.db"), "session_id": "s_c1"}), now - 200),
            ("t_dup", 2, "owner_admitted", json.dumps({"db": str(reviewer / "state.db"), "session_id": "s_r2"}), now - 120),
            ("t_dup", 2, "changes_requested", json.dumps({"reason": "Reviewer private reason"}), now - 100),
            ("t_dup", 3, "owner_admitted", json.dumps({"db": str(coder / "state.db"), "session_id": "s_c2"}), now - 80),
        ],
    )

    store = TelemetryStore(data_dir, hermes_home=coder, include_all_profiles=False)
    try:
        app = FastAPI()
        app.include_router(plugin_api.router, prefix="/api/plugins/agent-monitor")
        cfg_box = {"include_all_profiles": False, "project_aliases": {}, "ignored_workspaces": []}
        monkeypatch.setattr(plugin_api, "_get_store", lambda hermes_home=None: (store, cfg_box))
        client = TestClient(app)

        # 1. GET /costs/diagnostics (isolated mode: reviewer excluded)
        r_diag = client.get("/api/plugins/agent-monitor/costs/diagnostics?range=7d")
        assert r_diag.status_code == 200
        dj = r_diag.json()
        assert dj["apiVersion"] == 2
        assert dj["crossProfileIncomplete"] is True
        assert "reviewer" in dj["excludedProfiles"]
        assert dj["totalCostUsd"] == 15.0
        assert dj["dedupHintCostUsd"] == 10.0  # s_c2 ($8) + s_cron ($2)
        assert dj["categories"]["rework"]["costUsd"] == 8.0

        r_diag_nc = client.get("/api/plugins/agent-monitor/costs/diagnostics?range=7d&excludeCron=true")
        assert r_diag_nc.status_code == 200
        assert r_diag_nc.json()["dedupHintCostUsd"] == 8.0

        # Invalid excludeCron returns 400
        assert client.get("/api/plugins/agent-monitor/costs/diagnostics?excludeCron=maybe").status_code == 400

        # 2. GET /workflows (list + sort validation)
        r_wfs = client.get("/api/plugins/agent-monitor/workflows?range=7d&sort=rework")
        assert r_wfs.status_code == 200
        wj = r_wfs.json()
        assert wj["apiVersion"] == 2
        assert wj["total"] == 1
        wf0 = wj["workflows"][0]
        assert wf0["rootTaskId"] == "t_dup"
        assert wf0["sourceKey"] == "profile:coder:board:demo"
        assert "Reviewer private reason" not in json.dumps(wf0)

        assert client.get("/api/plugins/agent-monitor/workflows?sort=bogus").status_code == 400

        # 3. GET /workflows/detail (isolated: reviewer run has empty reason & cannot open session!)
        r_det = client.get(
            f"/api/plugins/agent-monitor/workflows/detail?sourceKey={wf0['sourceKey']}&board=demo&taskId=t_dup&range=7d"
        )
        assert r_det.status_code == 200
        det = r_det.json()
        assert det["apiVersion"] == 2
        runs_map = {r["runId"]: r for r in det["tasks"][0]["runs"]}
        assert runs_map[2]["attributionStatus"] == "profile_excluded"
        assert runs_map[2]["canOpenSession"] is False
        assert runs_map[2]["sessionId"] == ""
        assert runs_map[2]["reasonExcerpt"] == ""

        # Validation errors -> 400 / not found -> 404
        assert client.get("/api/plugins/agent-monitor/workflows/detail").status_code == 400
        assert client.get("/api/plugins/agent-monitor/workflows/detail?taskId=t_dup").status_code == 400
        assert client.get("/api/plugins/agent-monitor/workflows/detail?board=demo&taskId=bad%00id").status_code == 400
        assert client.get("/api/plugins/agent-monitor/workflows/detail?board=demo&taskId=t_dup%0A").status_code == 400
        assert client.get("/api/plugins/agent-monitor/workflows/detail?board=%09demo&taskId=t_dup").status_code == 400
        assert client.get("/api/plugins/agent-monitor/workflows/detail?sourceKey=profile:coder:board:demo%0D&taskId=t_dup").status_code == 400
        # Unicode C1 control chars (e.g. U+0085 NEL) rejected at start, middle, and end
        assert client.get("/api/plugins/agent-monitor/workflows/detail?board=demo&taskId=%C2%85t_dup").status_code == 400
        assert client.get("/api/plugins/agent-monitor/workflows/detail?board=demo&taskId=t_%C2%85dup").status_code == 400
        assert client.get("/api/plugins/agent-monitor/workflows/detail?board=demo&taskId=t_dup%C2%85").status_code == 400
        assert client.get("/api/plugins/agent-monitor/workflows/detail?board=%C2%85demo&taskId=t_dup").status_code == 400
        assert client.get("/api/plugins/agent-monitor/workflows/detail?sourceKey=profile:coder:board:demo%C2%85&taskId=t_dup").status_code == 400
        assert client.get("/api/plugins/agent-monitor/workflows/detail?board=demo&taskId=missing").status_code == 404
        assert client.get("/api/plugins/agent-monitor/workflows?sort=").status_code == 400
        assert client.get("/api/plugins/agent-monitor/workflows?sort=%20").status_code == 400

        # 4. Same-slug board disambiguation when include_all_profiles=True + repeated toggle stability
        cfg_box["include_all_profiles"] = True
        r_diag_all = client.get("/api/plugins/agent-monitor/costs/diagnostics?range=7d")
        assert r_diag_all.status_code == 200
        assert r_diag_all.json()["categories"]["rework"]["costUsd"] == 8.0
        # Without sourceKey -> ambiguous across root:board:demo and profile:coder:board:demo -> 404!
        assert client.get("/api/plugins/agent-monitor/workflows/detail?board=demo&taskId=t_dup").status_code == 404
        # With exact sourceKey -> returns the exact board!
        r_root_det = client.get("/api/plugins/agent-monitor/workflows/detail?sourceKey=root:board:demo&board=demo&taskId=t_dup")
        assert r_root_det.status_code == 200
        assert r_root_det.json()["title"] == "Root Demo Task"
        r_coder_det = client.get("/api/plugins/agent-monitor/workflows/detail?sourceKey=profile:coder:board:demo&board=demo&taskId=t_dup")
        assert r_coder_det.status_code == 200
        assert r_coder_det.json()["title"] == "Coder Demo Task"

        # Sessions -> Workflow drill-down under include_all_profiles=True must carry exact sourceKey for duplicate-slug boards
        r_sess_all = client.get("/api/plugins/agent-monitor/costs/sessions?range=7d")
        assert r_sess_all.status_code == 200
        sess_by_id = {s["sessionId"]: s for s in r_sess_all.json()["sessions"]}
        assert sess_by_id["s_root"]["kanbanTask"]["sourceKey"] == "root:board:demo"
        assert sess_by_id["s_c2"]["kanbanTask"]["sourceKey"] == "profile:coder:board:demo"
        for sid, expected_title in [("s_root", "Root Demo Task"), ("s_c2", "Coder Demo Task")]:
            kt = sess_by_id[sid]["kanbanTask"]
            r_jump = client.get(
                f"/api/plugins/agent-monitor/workflows/detail?sourceKey={kt['sourceKey']}&board={kt['board']}&taskId={kt['taskId']}&range=7d"
            )
            assert r_jump.status_code == 200
            assert r_jump.json()["title"] == expected_title

        # Repeated round-trip toggles False -> True -> False must keep rework cost accurate (immune to id() reuse)
        for _ in range(10):
            cfg_box["include_all_profiles"] = False
            r_back = client.get("/api/plugins/agent-monitor/costs/diagnostics?range=7d")
            assert r_back.status_code == 200
            assert r_back.json()["categories"]["rework"]["costUsd"] == 8.0
            cfg_box["include_all_profiles"] = True
            r_all = client.get("/api/plugins/agent-monitor/costs/diagnostics?range=7d")
            assert r_all.status_code == 200
            assert r_all.json()["categories"]["rework"]["costUsd"] == 8.0
        cfg_box["include_all_profiles"] = False

        # 5. GET /costs/sessions hint & excludeCron validation (including explicit blank params)
        r_s_long = client.get("/api/plugins/agent-monitor/costs/sessions?range=7d&hint=longSession")
        assert r_s_long.status_code == 200
        assert [s["sessionId"] for s in r_s_long.json()["sessions"]] == ["s_c2"]

        r_s_lc = client.get("/api/plugins/agent-monitor/costs/sessions?range=7d&hint=lowCache&excludeCron=true")
        assert r_s_lc.status_code == 200
        assert [s["sessionId"] for s in r_s_lc.json()["sessions"]] == ["s_c2"]

        assert client.get("/api/plugins/agent-monitor/costs/sessions?hint=invalid").status_code == 400
        assert client.get("/api/plugins/agent-monitor/costs/sessions?hint=").status_code == 400
        assert client.get("/api/plugins/agent-monitor/costs/sessions?hint=%20").status_code == 400
        assert client.get("/api/plugins/agent-monitor/costs/sessions?hint=%09").status_code == 400
        assert client.get("/api/plugins/agent-monitor/costs/sessions?excludeCron=nope").status_code == 400
        assert client.get("/api/plugins/agent-monitor/costs/sessions?excludeCron=").status_code == 400
        assert client.get("/api/plugins/agent-monitor/costs/sessions?excludeCron=%20").status_code == 400
        assert client.get("/api/plugins/agent-monitor/costs/diagnostics?excludeCron=").status_code == 400
        assert client.get("/api/plugins/agent-monitor/costs/diagnostics?excludeCron=%20").status_code == 400
    finally:
        store.close()


def test_t1_scoped_exclusion_semantics_across_windows_and_workflow_details(tmp_path: Path, monkeypatch):
    """T1 API contract:
    - Cross-profile mode with migrated /Users/joker path + deleted 'joker' profile -> crossProfileIncomplete=False, externalIncomplete=True
    - Raw host path '/Users/joker' NEVER leaks into API responses
    - 24h empty window -> both crossProfileIncomplete=False and externalIncomplete=False
    - Clean workflow detail (shapedesigner) is NOT polluted by dirty board (nebulashell)
    """
    root = tmp_path / "hermes_root"
    coder = root / "profiles" / "coder"
    data_dir = tmp_path / "am_data"
    now = int(time.time())
    ten_days_ago = now - 10 * 86400

    _make_state_db(
        root / "state.db",
        [
            ("s_old_def", "kanban", "Old Default", ten_days_ago, 3, 20_000, 80_000, 2.0),
            ("s_recent_chat", "cli", "Recent Chat", now - 300, 2, 10_000, 90_000, 1.0),
        ],
    )
    _make_state_db(
        coder / "state.db",
        [
            ("s_clean_c1", "kanban", "Clean Coder", ten_days_ago, 4, 10_000, 90_000, 3.0),
            ("s_dirty_c1", "kanban", "Dirty Coder", ten_days_ago, 4, 10_000, 90_000, 2.0),
        ],
    )

    # Clean board (10 days ago, all runs authorized)
    _make_kanban_db(
        root / "kanban" / "boards" / "shapedesigner" / "kanban.db",
        tasks=[("t_clean", "Clean Workflow", "done", "coder", "pm", "", ten_days_ago, ten_days_ago, ten_days_ago + 100)],
        runs=[(1, "t_clean", "coder", "done", "completed", ten_days_ago, ten_days_ago + 100, "", None, "")],
        events=[
            ("t_clean", 1, "owner_admitted", json.dumps({"db": str(coder / "state.db"), "session_id": "s_clean_c1"}), ten_days_ago + 5),
        ],
    )

    # Dirty board (10 days ago, has migrated macOS DB path + deleted 'joker' profile)
    _make_kanban_db(
        root / "kanban" / "boards" / "nebulashell" / "kanban.db",
        tasks=[("t_dirty", "Dirty Workflow", "done", "coder", "pm", "", ten_days_ago, ten_days_ago, ten_days_ago + 200)],
        runs=[
            (1, "t_dirty", "coder", "done", "completed", ten_days_ago, ten_days_ago + 50, "", None, ""),
            (2, "t_dirty", "default", "done", "completed", ten_days_ago + 60, ten_days_ago + 110, "", None, ""),
            (3, "t_dirty", "joker", "done", "completed", ten_days_ago + 120, ten_days_ago + 180, "", None, ""),
        ],
        events=[
            ("t_dirty", 1, "owner_admitted", json.dumps({"db": str(coder / "state.db"), "session_id": "s_dirty_c1"}), ten_days_ago + 5),
            ("t_dirty", 2, "owner_admitted", json.dumps({"db": "/Users/joker/.hermes/state.db", "session_id": "s_old_def"}), ten_days_ago + 65),
        ],
    )

    store = TelemetryStore(data_dir, hermes_home=root, include_all_profiles=True)
    try:
        app = FastAPI()
        app.include_router(plugin_api.router, prefix="/api/plugins/agent-monitor")
        cfg_box = {"include_all_profiles": True, "project_aliases": {}, "ignored_workspaces": []}
        monkeypatch.setattr(plugin_api, "_get_store", lambda hermes_home=None: (store, cfg_box))
        client = TestClient(app)

        # 1. 24h window has 0 workflows -> BOTH flags MUST be False and wf_evidence == 'none'!
        d24 = client.get("/api/plugins/agent-monitor/costs/diagnostics?range=24h").json()
        w24 = client.get("/api/plugins/agent-monitor/workflows?range=24h").json()
        assert d24["includeAllProfiles"] is True
        assert d24["crossProfileIncomplete"] is False
        assert d24["excludedProfiles"] == []
        assert d24["externalIncomplete"] is False
        assert d24["externalExcludedLabels"] == []
        assert d24["categories"]["rework"]["evidence"] == "none"
        assert d24["categories"]["anomaly"]["evidence"] == "none"
        assert w24["total"] == 0
        assert w24["crossProfileIncomplete"] is False
        assert w24["externalIncomplete"] is False

        # 2. 30d window includes dirty workflow -> crossProfileIncomplete MUST stay False, externalIncomplete=True, wf_evidence='partial', no path leak!
        d30 = client.get("/api/plugins/agent-monitor/costs/diagnostics?range=30d").json()
        w30 = client.get("/api/plugins/agent-monitor/workflows?range=30d").json()
        assert d30["categories"]["rework"]["evidence"] == "partial"
        assert d30["categories"]["anomaly"]["evidence"] == "partial"
        for payload in (d30, w30):
            assert payload["includeAllProfiles"] is True
            assert payload["crossProfileIncomplete"] is False
            assert payload["excludedProfiles"] == []
            assert payload["externalIncomplete"] is True
            assert payload["externalExcludedLabels"] == ["external:default", "joker"]
            assert "/Users/joker" not in json.dumps(payload)

        # 3. Clean workflow detail (shapedesigner) MUST NOT be polluted by nebulashell!
        det_clean = client.get("/api/plugins/agent-monitor/workflows/detail?board=shapedesigner&taskId=t_clean&range=30d").json()
        assert det_clean["includeAllProfiles"] is True
        assert det_clean["crossProfileIncomplete"] is False
        assert det_clean["excludedProfiles"] == []
        assert det_clean["externalIncomplete"] is False
        assert det_clean["externalExcludedLabels"] == []
        assert det_clean["coverage"]["excludedProfileRuns"] == 0
        assert det_clean["coverage"]["isolationExcludedRuns"] == 0
        assert det_clean["coverage"]["externalExcludedRuns"] == 0
        assert det_clean["tasks"][0]["runs"][0]["exclusionKind"] == "none"
        assert det_clean["tasks"][0]["runs"][0]["externalExcludedLabels"] == []

        # 4. Dirty workflow detail (nebulashell) reports externalIncomplete=True, run-level exclusionKind & labels, no path leak!
        det_dirty = client.get("/api/plugins/agent-monitor/workflows/detail?board=nebulashell&taskId=t_dirty&range=30d").json()
        assert det_dirty["crossProfileIncomplete"] is False
        assert det_dirty["excludedProfiles"] == []
        assert det_dirty["externalIncomplete"] is True
        assert det_dirty["externalExcludedLabels"] == ["external:default", "joker"]
        assert det_dirty["coverage"]["excludedProfileRuns"] == 2
        assert det_dirty["coverage"]["isolationExcludedRuns"] == 0
        assert det_dirty["coverage"]["externalExcludedRuns"] == 2
        dirty_runs = {r["runId"]: r for r in det_dirty["tasks"][0]["runs"]}
        assert dirty_runs[1]["exclusionKind"] == "none"
        assert dirty_runs[2]["exclusionKind"] == "external"
        assert dirty_runs[2]["externalExcludedLabels"] == ["external:default"]
        assert dirty_runs[2]["inFilterWindow"] is True
        assert dirty_runs[3]["exclusionKind"] == "external"
        assert dirty_runs[3]["externalExcludedLabels"] == ["joker"]
        assert dirty_runs[3]["inFilterWindow"] is True
        assert "/Users/joker" not in json.dumps(det_dirty)
    finally:
        store.close()


def test_t1_excluded_only_workflow_window_inclusion_and_wf_evidence(tmp_path: Path, monkeypatch):
    """T1 P1 regression: a workflow containing ONLY a profile_excluded run inside 24h MUST be included
    in 24h diagnostics/workflows/detail (reporting crossProfileIncomplete=True and wf_evidence='partial'),
    while an older excluded-only workflow outside 24h MUST NOT pollute 24h (wf_evidence stays 'full').
    """
    root = tmp_path / "hermes_root"
    coder = root / "profiles" / "coder"
    reviewer = root / "profiles" / "reviewer"
    data_dir = tmp_path / "am_data"
    now = int(time.time())
    one_hour_ago = now - 3600
    ten_days_ago = now - 10 * 86400

    _make_state_db(
        coder / "state.db",
        [("s_c_recent", "kanban", "Recent Clean", one_hour_ago, 3, 10_000, 90_000, 2.0)],
    )
    _make_state_db(
        reviewer / "state.db",
        [("s_r_recent", "kanban", "Recent Reviewer", one_hour_ago, 3, 10_000, 90_000, 4.0)],
    )

    # Clean recent workflow on board_clean
    _make_kanban_db(
        coder / "kanban" / "boards" / "clean_recent" / "kanban.db",
        tasks=[("t_ok", "Recent Clean WF", "done", "coder", "pm", "", one_hour_ago, one_hour_ago, one_hour_ago + 60)],
        runs=[(1, "t_ok", "coder", "done", "completed", one_hour_ago, one_hour_ago + 60, "", None, "")],
        events=[
            ("t_ok", 1, "owner_admitted", json.dumps({"db": str(coder / "state.db"), "session_id": "s_c_recent"}), one_hour_ago + 5),
        ],
    )

    # Excluded-only workflow 10 days ago (OUTSIDE 24h)
    _make_kanban_db(
        coder / "kanban" / "boards" / "old_excl" / "kanban.db",
        tasks=[("t_old_ex", "Old Excluded Only", "done", "reviewer", "pm", "", ten_days_ago, ten_days_ago, ten_days_ago + 60)],
        runs=[(1, "t_old_ex", "reviewer", "done", "completed", ten_days_ago, ten_days_ago + 60, "", None, "")],
        events=[
            ("t_old_ex", 1, "owner_admitted", json.dumps({"db": str(reviewer / "state.db"), "session_id": "s_r_recent"}), ten_days_ago + 5),
        ],
    )

    store = TelemetryStore(data_dir, hermes_home=coder, include_all_profiles=False)
    try:
        app = FastAPI()
        app.include_router(plugin_api.router, prefix="/api/plugins/agent-monitor")
        cfg_box = {"include_all_profiles": False, "project_aliases": {}, "ignored_workspaces": []}
        monkeypatch.setattr(plugin_api, "_get_store", lambda hermes_home=None: (store, cfg_box))
        client = TestClient(app)

        # Case A: Only clean workflow is inside 24h; old excluded-only workflow is 10d ago -> 24h is clean & wf_evidence='full'
        d24_clean = client.get("/api/plugins/agent-monitor/costs/diagnostics?range=24h").json()
        w24_clean = client.get("/api/plugins/agent-monitor/workflows?range=24h").json()
        assert d24_clean["crossProfileIncomplete"] is False
        assert d24_clean["excludedProfiles"] == []
        assert d24_clean["categories"]["rework"]["evidence"] == "full"
        assert w24_clean["total"] == 1
        assert w24_clean["crossProfileIncomplete"] is False

        # Case B: Add a recent excluded-only workflow (1h ago) -> 24h MUST include it and flip to crossProfileIncomplete=True + wf_evidence='partial'
        _make_kanban_db(
            coder / "kanban" / "boards" / "recent_excl" / "kanban.db",
            tasks=[("t_rec_ex", "Recent Excluded Only", "done", "reviewer", "pm", "", one_hour_ago, one_hour_ago, one_hour_ago + 60)],
            runs=[(1, "t_rec_ex", "reviewer", "done", "completed", one_hour_ago, one_hour_ago + 60, "", None, "")],
            events=[
                ("t_rec_ex", 1, "owner_admitted", json.dumps({"db": str(reviewer / "state.db"), "session_id": "s_r_recent"}), one_hour_ago + 5),
            ],
        )
        d24_mixed = client.get("/api/plugins/agent-monitor/costs/diagnostics?range=24h").json()
        w24_mixed = client.get("/api/plugins/agent-monitor/workflows?range=24h").json()
        assert d24_mixed["crossProfileIncomplete"] is True
        assert d24_mixed["excludedProfiles"] == ["reviewer"]
        assert d24_mixed["categories"]["rework"]["evidence"] == "partial"
        assert w24_mixed["total"] == 2
        assert w24_mixed["crossProfileIncomplete"] is True
        assert w24_mixed["excludedProfiles"] == ["reviewer"]
        rec_wf = next(w for w in w24_mixed["workflows"] if w["rootTaskId"] == "t_rec_ex")
        assert rec_wf["windowTruncated"] is False

        # Detail for recent excluded-only workflow in 24h MUST report inFilterWindow=True on workflow and run!
        det_rec = client.get("/api/plugins/agent-monitor/workflows/detail?board=recent_excl&taskId=t_rec_ex&range=24h").json()
        assert det_rec["inFilterWindow"] is True
        assert det_rec["crossProfileIncomplete"] is True
        assert det_rec["excludedProfiles"] == ["reviewer"]
        assert det_rec["tasks"][0]["runs"][0]["inFilterWindow"] is True
        assert det_rec["tasks"][0]["runs"][0]["exclusionKind"] == "isolation"
        assert det_rec["tasks"][0]["runs"][0]["costUsd"] is None
    finally:
        store.close()
