"""T1 regression tests: cross-profile isolation, kanban/state cache fallback, symlink boundaries, stable sourceKeys, and composite identity."""
from __future__ import annotations

import os
import sqlite3
import sys
import threading
import time
from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient

PLUGIN_ROOT = Path(__file__).resolve().parent.parent
if str(PLUGIN_ROOT) not in sys.path:
    sys.path.insert(0, str(PLUGIN_ROOT))

from dashboard import plugin_api  # noqa: E402
from dashboard.agent_monitor_core.sqlite_utils import (  # noqa: E402
    discover_kanban_board_sources,
    discover_kanban_boards,
)
from dashboard.agent_monitor_core.store import TelemetryStore  # noqa: E402


def _create_projects_db(db_path: Path, pid: str, slug: str, name: str) -> None:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path))
    conn.executescript(
        """
        CREATE TABLE projects (
            id TEXT PRIMARY KEY, slug TEXT, name TEXT,
            board_slug TEXT, primary_path TEXT, archived INTEGER DEFAULT 0
        );
        """
    )
    conn.execute("INSERT INTO projects VALUES (?, ?, ?, ?, '', 0)", (pid, slug, name, slug))
    conn.commit()
    conn.close()


def _create_state_db(
    db_path: Path,
    *,
    sid: str,
    model: str,
    input_tokens: int,
    output_tokens: int,
    tool_name: str,
    ts: float,
    parent_session_id: str = "",
    cwd: str = "",
    git_repo_root: str = "",
    project_id: str = "",
    extra_sessions: list[tuple[str, str, str, str, str]] | None = None,
) -> None:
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
        CREATE TABLE messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT, role TEXT,
            content TEXT, tool_name TEXT, timestamp REAL
        );
        """
    )
    conn.execute(
        """
        INSERT INTO sessions VALUES (
            ?, ?, 'cli', ?, 'deepseek', '', ?, ?, ?, ?, 4, 1, 2, ?, ?, 0, 0, 0,
            ?, ?, ?, 0, 0
        )
        """,
        (
            sid,
            parent_session_id,
            model,
            f"Session {sid} ({tool_name})",
            ts - 60,
            ts,
            ts,
            input_tokens,
            output_tokens,
            cwd,
            git_repo_root,
            project_id,
        ),
    )
    conn.execute(
        """
        INSERT INTO session_model_usage VALUES (
            ?, ?, 'deepseek', '', '', '', 2, ?, ?, 0, 0, 0, 0, 0, ?, ?
        )
        """,
        (sid, model, input_tokens, output_tokens, ts - 60, ts),
    )
    conn.execute(
        "INSERT INTO messages (session_id, role, content, tool_name, timestamp) VALUES (?, 'assistant', '', ?, ?)",
        (sid, tool_name, ts),
    )
    for esid, ep_sid, ecwd, egit, eproj in extra_sessions or ():
        conn.execute(
            """
            INSERT INTO sessions VALUES (
                ?, ?, 'cli', ?, 'deepseek', '', ?, ?, ?, ?, 2, 0, 1, 1000, 100, 0, 0, 0,
                ?, ?, ?, 0, 0
            )
            """,
            (esid, ep_sid, model, f"Extra {esid}", ts - 120, ts - 60, ts - 60, ecwd, egit, eproj),
        )
    conn.commit()
    conn.close()


def _create_kanban_db(db_path: Path, task_id: str, title: str, sid: str, assignee: str = "default") -> None:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    if db_path.exists():
        db_path.unlink()
    conn = sqlite3.connect(str(db_path))
    conn.executescript(
        """
        CREATE TABLE tasks (
            id TEXT PRIMARY KEY, title TEXT, status TEXT, assignee TEXT,
            workflow_template_id TEXT, session_id TEXT, workspace_path TEXT,
            created_at REAL, started_at REAL, completed_at REAL
        );
        CREATE TABLE task_links (parent_id TEXT, child_id TEXT);
        """
    )
    conn.execute(
        "INSERT INTO tasks VALUES (?, ?, 'done', ?, '', ?, '', 100, 100, 200)",
        (task_id, title, assignee, sid),
    )
    conn.commit()
    conn.close()


def test_kanban_and_state_cache_fallback_and_concurrent_toggles(tmp_path: Path):
    """Cross-path read failures never leak another source's cache; same-path transient failure retains its own cache."""
    root = tmp_path / "hermes_root"
    active_prof = root / "profiles" / "coder"
    data_dir = tmp_path / "am_data"
    now = time.time()

    _create_state_db(
        root / "state.db",
        sid="s-root",
        model="deepseek-v3",
        input_tokens=100_000,
        output_tokens=20_000,
        tool_name="terminal",
        ts=now,
    )
    _create_state_db(
        active_prof / "state.db",
        sid="s-coder",
        model="deepseek-v3",
        input_tokens=50_000,
        output_tokens=10_000,
        tool_name="read_file",
        ts=now,
    )

    root_kb = root / "kanban" / "boards" / "shared-board" / "kanban.db"
    prof_kb = active_prof / "kanban" / "boards" / "shared-board" / "kanban.db"
    _create_kanban_db(root_kb, "t_root_secret", "Root Secret Task", "s-root")
    _create_kanban_db(prof_kb, "t_coder_local", "Coder Local Task", "s-coder", assignee="coder")

    store = TelemetryStore(data_dir, hermes_home=active_prof, include_all_profiles=True)
    try:
        # 1. Concurrent toggle sanity check
        errors: list[Exception] = []

        def _worker(flag: bool) -> None:
            try:
                for _ in range(25):
                    s = store._get_snapshot(include_all_profiles=flag)
                    tids = {t["task_id"] for t in s["kanbanTasks"]}
                    if not flag:
                        assert "t_root_secret" not in tids
            except Exception as exc:
                errors.append(exc)

        t1 = threading.Thread(target=_worker, args=(True,))
        t2 = threading.Thread(target=_worker, args=(False,))
        t1.start()
        t2.start()
        t1.join()
        t2.join()
        assert not errors

        # 2. Explicitly re-warm root board cache, then corrupt active profile board (order-independent!)
        snap_all = store._get_snapshot(include_all_profiles=True)
        assert "t_root_secret" in {t["task_id"] for t in snap_all["kanbanTasks"]}

        prof_kb.write_bytes(b"NOT A VALID SQLITE DATABASE FILE")
        snap_isolated = store._get_snapshot(include_all_profiles=False)
        assert {t["task_id"] for t in snap_isolated["kanbanTasks"]} == set()

        # 3. Same-path transient read failure DOES retain its own cached tasks safely
        _create_kanban_db(prof_kb, "t_coder_fresh", "Coder Fresh Task", "s-coder", assignee="coder")
        snap_ok = store._get_snapshot(include_all_profiles=False)
        assert {t["task_id"] for t in snap_ok["kanbanTasks"]} == {"t_coder_fresh"}
        prof_kb.write_bytes(b"CORRUPT_TRANSIENT")
        same_path_fb = store.reader._read_kanban_db("shared-board", prof_kb)
        assert same_path_fb["readOk"] is False
        assert {t["task_id"] for t in same_path_fb["tasks"]} == {"t_coder_fresh"}

        # 4. Direct _read_stage1_profile cross-path read-failure check
        pricing_ver, pricing_cfg = store.pricing.get_readonly_snapshot()
        models = pricing_cfg.get("models") or {}
        good_root = store.reader._read_stage1_profile("default", root / "state.db", pricing_ver, models)
        assert good_root["readOk"] is True
        corrupt_other = tmp_path / "other_state.db"
        corrupt_other.write_bytes(b"CORRUPT")
        bad_other = store.reader._read_stage1_profile("default", corrupt_other, pricing_ver, models)
        assert bad_other["readOk"] is False
        assert bad_other["sessions"] == []
    finally:
        store.close()


def test_kanban_discovery_stable_sourcekeys_and_bidirectional_symlink_boundaries(tmp_path: Path):
    """sourceKey is unique & invariant across active profiles; both profile->root and root->profile symlinks are blocked."""
    root = tmp_path / "hermes_root"
    prof_a = root / "profiles" / "alpha"
    prof_b = root / "profiles" / "beta"
    data_dir = tmp_path / "am_data"

    _create_kanban_db(root / "kanban.db", "t_root_def", "Root Default DB", "s1")
    _create_kanban_db(root / "kanban" / "boards" / "default" / "kanban.db", "t_root_bdef", "Root Named Default", "s1")
    _create_kanban_db(root / "kanban" / "boards" / "Alpha" / "kanban.db", "t_root_A", "Root Alpha Upper", "s1")
    _create_kanban_db(root / "kanban" / "boards" / "alpha" / "kanban.db", "t_root_a", "Root Alpha Lower", "s1")

    _create_kanban_db(prof_a / "kanban.db", "t_a_def", "Alpha Default DB", "s2")
    _create_kanban_db(prof_b / "kanban.db", "t_b_def", "Beta Default DB", "s3")

    # Cross-active-profile sourceKey stability & uniqueness
    src_from_root = discover_kanban_board_sources(root, include_all_profiles=False)
    src_from_a_all = discover_kanban_board_sources(prof_a, include_all_profiles=True)
    src_from_b_all = discover_kanban_board_sources(prof_b, include_all_profiles=True)
    src_from_a_iso = discover_kanban_board_sources(prof_a, include_all_profiles=False)
    src_from_b_iso = discover_kanban_board_sources(prof_b, include_all_profiles=False)

    root_def_key_root = next(s["sourceKey"] for s in src_from_root if s["isDefaultBoard"])
    root_def_key_a = next(s["sourceKey"] for s in src_from_a_all if s["scope"] == "root" and s["isDefaultBoard"])
    root_def_key_b = next(s["sourceKey"] for s in src_from_b_all if s["scope"] == "root" and s["isDefaultBoard"])
    assert root_def_key_root == root_def_key_a == root_def_key_b == "root:default-db"

    a_def_key = src_from_a_iso[0]["sourceKey"]
    b_def_key = src_from_b_iso[0]["sourceKey"]
    assert a_def_key == "profile:alpha:default-db"
    assert b_def_key == "profile:beta:default-db"
    assert a_def_key != b_def_key

    all_keys = [s["sourceKey"] for s in src_from_a_all]
    assert len(all_keys) == len(set(all_keys)) == 5
    assert set(all_keys) == {
        "root:default-db",
        "root:board:default",
        "root:board:Alpha",
        "root:board:alpha",
        "profile:alpha:default-db",
    }

    # Forward symlink escape: profile/kanban -> root/kanban blocked when isolated
    sym_prof = root / "profiles" / "symlinked"
    sym_prof.mkdir(parents=True)
    os.symlink(str(root / "kanban"), str(sym_prof / "kanban"))
    assert discover_kanban_board_sources(sym_prof, include_all_profiles=False) == []
    assert discover_kanban_boards(sym_prof, include_all_profiles=False) == []

    # Reverse symlink escape: isolated root/kanban -> profiles/worker/kanban MUST also be blocked!
    root2 = tmp_path / "hermes_root2"
    worker = root2 / "profiles" / "worker"
    _create_kanban_db(worker / "kanban" / "boards" / "secret" / "kanban.db", "t_worker_secret", "Worker Secret", "sw")
    os.symlink(str(worker / "kanban"), str(root2 / "kanban"))
    assert discover_kanban_board_sources(root2, include_all_profiles=False) == []
    assert discover_kanban_boards(root2, include_all_profiles=False) == []

    store2 = TelemetryStore(data_dir, hermes_home=root2, include_all_profiles=False)
    try:
        assert store2._get_snapshot(include_all_profiles=False)["kanbanTasks"] == []
    finally:
        store2.close()


def test_profile_identity_consistency_for_default_and_reserved_prefix_and_case_collision(tmp_path: Path, monkeypatch):
    """root vs profiles/default vs profiles/profile:default AND Alpha vs alpha have collision-free stable identities."""
    root = tmp_path / "hermes_root"
    prof_default = root / "profiles" / "default"
    prof_prefixed = root / "profiles" / "profile:default"
    prof_upper = root / "profiles" / "Alpha"
    prof_lower = root / "profiles" / "alpha"
    data_dir = tmp_path / "am_data"
    now = time.time()

    _create_state_db(root / "state.db", sid="shared-sid", model="deepseek-v3", input_tokens=50_000, output_tokens=5_000, tool_name="web_search", ts=now)
    _create_state_db(prof_default / "state.db", sid="shared-sid", model="deepseek-v3", input_tokens=75_000, output_tokens=7_500, tool_name="memory", ts=now)
    _create_state_db(prof_prefixed / "state.db", sid="shared-sid", model="deepseek-v3", input_tokens=85_000, output_tokens=8_500, tool_name="github", ts=now)
    _create_state_db(prof_upper / "state.db", sid="shared-sid", model="deepseek-v3", input_tokens=100_000, output_tokens=10_000, tool_name="read_file", ts=now)
    _create_state_db(prof_lower / "state.db", sid="shared-sid", model="deepseek-v3", input_tokens=200_000, output_tokens=20_000, tool_name="terminal", ts=now)

    # Stability across include_all_profiles=False vs True when active_home is profiles/default
    store_pdef = TelemetryStore(data_dir / "pdef", hermes_home=prof_default, include_all_profiles=False)
    try:
        assert store_pdef.active_profile == "profile:default"
        iso = store_pdef.get_session_detail("shared-sid", profile="profile:default", include_all_profiles=False)
        all_p = store_pdef.get_session_detail("shared-sid", profile="profile:default", include_all_profiles=True)
        all_root = store_pdef.get_session_detail("shared-sid", profile="default", include_all_profiles=True)
        all_esc = store_pdef.get_session_detail("shared-sid", profile="profile:profile:default", include_all_profiles=True)

        assert iso is not None and iso["totalInputTokens"] == 75_000
        assert all_p is not None and all_p["totalInputTokens"] == 75_000
        assert all_root is not None and all_root["totalInputTokens"] == 50_000
        assert all_esc is not None and all_esc["totalInputTokens"] == 85_000
        assert store_pdef.get_session_detail("shared-sid", profile="default", include_all_profiles=False) is None
    finally:
        store_pdef.close()

    store = TelemetryStore(data_dir / "root", hermes_home=root, include_all_profiles=True)
    try:
        d_upper = store.get_session_detail("shared-sid", profile="Alpha", include_all_profiles=True)
        d_lower = store.get_session_detail("shared-sid", profile="alpha", include_all_profiles=True)
        d_ambig = store.get_session_detail("shared-sid", profile="ALPHA", include_all_profiles=True)
        assert d_upper is not None and d_upper["totalInputTokens"] == 100_000
        assert [c["action"] for c in d_upper["connectorCalls"]] == ["read_file"]
        assert d_lower is not None and d_lower["totalInputTokens"] == 200_000
        assert [c["action"] for c in d_lower["connectorCalls"]] == ["terminal"]
        assert d_ambig is None

        # Explicit invalid profiles never degrade
        snap = store._get_snapshot(include_all_profiles=True)
        assert store.get_session_detail("shared-sid", profile="", include_all_profiles=True) is None
        assert store.get_session_detail("shared-sid", profile="   ", include_all_profiles=True) is None
        assert store.get_session_detail("shared-sid", profile="hermes:", include_all_profiles=True) is None
        assert store.reader.query_session_tools(snap, "shared-sid", limit=10, profile="hermes:") == []
        assert store.reader.query_session_tools(snap, "shared-sid", limit=10, profile="ALPHA") == []

        app = FastAPI()
        app.include_router(plugin_api.router, prefix="/api/plugins/agent-monitor")
        cfg = {"include_all_profiles": True, "project_aliases": {}, "ignored_workspaces": []}
        monkeypatch.setattr(plugin_api, "_get_store", lambda hermes_home=None: (store, cfg))

        client = TestClient(app)
        # Primary `sessionProfile` query param (avoids Hermes gateway-reserved `?profile=`)
        assert client.get("/api/plugins/agent-monitor/sessions/shared-sid?sessionProfile=").status_code == 400
        assert client.get("/api/plugins/agent-monitor/sessions/shared-sid?sessionProfile=%20%20").status_code == 400
        assert client.get("/api/plugins/agent-monitor/sessions/shared-sid?sessionProfile=hermes:").status_code == 400
        assert client.get("/api/plugins/agent-monitor/sessions/shared-sid?sessionProfile=ALPHA").status_code == 404
        r_sp_upper = client.get("/api/plugins/agent-monitor/sessions/shared-sid?sessionProfile=Alpha")
        assert r_sp_upper.status_code == 200 and r_sp_upper.json()["totalInputTokens"] == 100_000
        r_sp_lower = client.get("/api/plugins/agent-monitor/sessions/shared-sid?sessionProfile=alpha")
        assert r_sp_lower.status_code == 200 and r_sp_lower.json()["totalInputTokens"] == 200_000
        r_sp_esc = client.get("/api/plugins/agent-monitor/sessions/shared-sid?sessionProfile=profile:profile:default")
        assert r_sp_esc.status_code == 200 and r_sp_esc.json()["totalInputTokens"] == 85_000
        # `sessionProfile` takes precedence if legacy `profile` is also present in query string
        r_prec = client.get("/api/plugins/agent-monitor/sessions/shared-sid?sessionProfile=alpha&profile=Alpha")
        assert r_prec.status_code == 200 and r_prec.json()["totalInputTokens"] == 200_000
        # Legacy `?profile=` fallback remains supported for backwards compatibility
        assert client.get("/api/plugins/agent-monitor/sessions/shared-sid?profile=").status_code == 400
        assert client.get("/api/plugins/agent-monitor/sessions/shared-sid?profile=%20%20").status_code == 400
        assert client.get("/api/plugins/agent-monitor/sessions/shared-sid?profile=hermes:").status_code == 400
        assert client.get("/api/plugins/agent-monitor/sessions/shared-sid?profile=ALPHA").status_code == 404
        r_esc = client.get("/api/plugins/agent-monitor/sessions/shared-sid?profile=profile:profile:default")
        assert r_esc.status_code == 200 and r_esc.json()["totalInputTokens"] == 85_000
    finally:
        store.close()


def test_project_attribution_isolation_case_collision_kanban_bare_sid_and_ambiguous_parent(tmp_path: Path):
    """Covers P1-3 (Alpha/alpha project_id), P1-4 (kanban bare SID), and P1-5 (ambiguous cross-profile parent)."""
    root = tmp_path / "hermes_root"
    prof_upper = root / "profiles" / "Alpha"
    prof_lower = root / "profiles" / "alpha"
    prof_worker = root / "profiles" / "worker"
    prof_a = root / "profiles" / "a"
    prof_b = root / "profiles" / "b"
    prof_c = root / "profiles" / "c"
    data_dir = tmp_path / "am_data"
    now = time.time()

    # 1. Alpha vs alpha with identical SID, parent SID, and project_id -> distinct private projects
    _create_projects_db(prof_upper / "projects.db", "pid-1", "upper-private", "Upper Private")
    _create_projects_db(prof_lower / "projects.db", "pid-1", "lower-private", "Lower Private")
    _create_state_db(
        prof_upper / "state.db",
        sid="case-sid",
        model="deepseek-v3",
        input_tokens=10_000,
        output_tokens=1_000,
        tool_name="read_file",
        ts=now,
        parent_session_id="case-parent",
        extra_sessions=[("case-parent", "", "", "", "pid-1")],
    )
    _create_state_db(
        prof_lower / "state.db",
        sid="case-sid",
        model="deepseek-v3",
        input_tokens=20_000,
        output_tokens=2_000,
        tool_name="terminal",
        ts=now,
        parent_session_id="case-parent",
        extra_sessions=[("case-parent", "", "", "", "pid-1")],
    )

    # 2. Root & worker share SID "kb-sid"; only root has board "root-private" linking "kb-sid"
    _create_state_db(root / "state.db", sid="kb-sid", model="deepseek-v3", input_tokens=10_000, output_tokens=1_000, tool_name="terminal", ts=now)
    _create_state_db(prof_worker / "state.db", sid="kb-sid", model="deepseek-v3", input_tokens=10_000, output_tokens=1_000, tool_name="read_file", ts=now)
    _create_kanban_db(root / "kanban" / "boards" / "root-private" / "kanban.db", "t_rp", "Root Private", "kb-sid", assignee="default")

    # 3. Ambiguous cross-profile parent: a references missing local parent "ambig-p" present in both b & c
    _create_state_db(prof_a / "state.db", sid="a-child", model="deepseek-v3", input_tokens=10_000, output_tokens=1_000, tool_name="read_file", ts=now, parent_session_id="ambig-p")
    _create_state_db(prof_b / "state.db", sid="ambig-p", model="deepseek-v3", input_tokens=10_000, output_tokens=1_000, tool_name="read_file", ts=now, cwd="/work/b-proj", git_repo_root="/work/b-proj")
    _create_state_db(prof_c / "state.db", sid="ambig-p", model="deepseek-v3", input_tokens=10_000, output_tokens=1_000, tool_name="read_file", ts=now, cwd="/work/c-proj", git_repo_root="/work/c-proj")

    store = TelemetryStore(data_dir, hermes_home=root, include_all_profiles=True)
    try:
        du = store.get_session_detail("case-sid", profile="Alpha", include_all_profiles=True)
        dl = store.get_session_detail("case-sid", profile="alpha", include_all_profiles=True)
        assert du is not None and du["tasks"][0]["project"] == "upper-private"
        assert dl is not None and dl["tasks"][0]["project"] == "lower-private"

        dw = store.get_session_detail("kb-sid", profile="worker", include_all_profiles=True)
        dr = store.get_session_detail("kb-sid", profile="default", include_all_profiles=True)
        assert dw is not None and dw["tasks"][0]["project"] == ""
        assert dr is not None and dr["tasks"][0]["project"] == "root-private"

        da = store.get_session_detail("a-child", profile="a", include_all_profiles=True)
        assert da is not None and da["tasks"][0]["project"] == ""
    finally:
        store.close()


def test_live_pulse_does_not_retry_without_include_all_profiles_on_type_error(tmp_path: Path, monkeypatch):
    """TypeError inside get_live_pulse must NOT fall back to a call dropping include_all_profiles."""
    calls: list[dict[str, object]] = []

    class _FakeStore:
        data_dir = tmp_path
        hermes_home = tmp_path

        def get_live_pulse(
            self,
            session_id: str = "",
            *,
            tz_offset_min=None,
            project_aliases=None,
            ignored_workspaces=None,
            include_all_profiles=None,
        ):
            calls.append({"include_all_profiles": include_all_profiles, "tz_offset_min": tz_offset_min})
            raise TypeError("simulated internal TypeError")

    app = FastAPI()
    app.include_router(plugin_api.router, prefix="/api/plugins/agent-monitor")
    cfg = {"include_all_profiles": False, "project_aliases": {}, "ignored_workspaces": []}
    monkeypatch.setattr(plugin_api, "_get_store", lambda hermes_home=None: (_FakeStore(), cfg))
    monkeypatch.setattr(plugin_api, "_maybe_prune", lambda store, c: None)

    client = TestClient(app)
    resp = client.get("/api/plugins/agent-monitor/live-pulse")
    assert resp.status_code == 500
    assert len(calls) == 1
    assert calls[0]["include_all_profiles"] is False


def test_plugin_api_passes_request_scoped_include_all_profiles(tmp_path: Path, monkeypatch):
    """Per-request cfg['include_all_profiles'] must be forwarded explicitly regardless of mutable store attribute."""
    root = tmp_path / "hermes_root"
    prof_a = root / "profiles" / "alpha"
    data_dir = tmp_path / "am_data"
    now = time.time()

    _create_state_db(root / "state.db", sid="s-root-only", model="deepseek-v3", input_tokens=200_000, output_tokens=20_000, tool_name="terminal", ts=now)
    _create_state_db(prof_a / "state.db", sid="s-alpha-only", model="deepseek-v3", input_tokens=50_000, output_tokens=5_000, tool_name="read_file", ts=now)

    store = TelemetryStore(data_dir, hermes_home=prof_a, include_all_profiles=True)
    try:
        app = FastAPI()
        app.include_router(plugin_api.router, prefix="/api/plugins/agent-monitor")
        cfg_isolated = {
            "include_all_profiles": False,
            "project_aliases": {},
            "ignored_workspaces": [],
        }
        monkeypatch.setattr(plugin_api, "_get_store", lambda hermes_home=None: (store, cfg_isolated))

        client = TestClient(app)
        resp = client.get("/api/plugins/agent-monitor/costs/sessions?range=all")
        assert resp.status_code == 200
        sids = {s["sessionId"] for s in resp.json()["sessions"]}
        assert sids == {"s-alpha-only"}
    finally:
        store.close()


def test_round3_adversarial_isolation_boundaries(tmp_path: Path, monkeypatch):
    """Covers all 9 Round-3 findings: symlinked profile dir, projects.db symlink, case-sensitive kanban/projects,
    4-level board owner derivation, multi-hop cross-profile parent, double hermes: prefix, whitespace dir injectivity,
    and unconditional include_all_profiles on /live-pulse."""
    root = tmp_path / "hermes_root"
    data_dir = tmp_path / "am_data"
    now = time.time()

    # 1. Symlinked active profile dir (profiles/escape -> root) must be rejected in isolated mode
    _create_state_db(root / "state.db", sid="s-root", model="deepseek-v3", input_tokens=10_000, output_tokens=1_000, tool_name="terminal", ts=now)
    _create_kanban_db(root / "kanban" / "boards" / "root-board" / "kanban.db", "t_rb", "Root Board", "s-root")
    _create_projects_db(root / "projects.db", "rp1", "root-secret", "Root Secret")
    (root / "profiles").mkdir(parents=True, exist_ok=True)
    esc_prof = root / "profiles" / "escape"
    os.symlink(str(root), str(esc_prof))
    assert discover_kanban_boards(esc_prof, include_all_profiles=False) == []
    assert discover_kanban_board_sources(esc_prof, include_all_profiles=False) == []
    st_esc = TelemetryStore(data_dir / "esc", hermes_home=esc_prof, include_all_profiles=False)
    try:
        snap_esc = st_esc._get_snapshot(include_all_profiles=False)
        assert snap_esc["usageRecords"] == []
        assert snap_esc["kanbanTasks"] == []
    finally:
        st_esc.close()

    # 2. Symlinked projects.db inside worker pointing to root/projects.db must be rejected in isolated mode
    w_prof = root / "profiles" / "worker"
    _create_state_db(w_prof / "state.db", sid="sw1", model="deepseek-v3", input_tokens=10_000, output_tokens=1_000, tool_name="read_file", ts=now, project_id="rp1")
    os.symlink(str(root / "projects.db"), str(w_prof / "projects.db"))
    st_w = TelemetryStore(data_dir / "w", hermes_home=w_prof, include_all_profiles=False)
    try:
        dw = st_w.get_session_detail("sw1", profile="worker", include_all_profiles=False)
        assert dw is not None and dw["tasks"][0]["project"] == ""
    finally:
        st_w.close()

    # 3. Unassigned board under worker2 derives owner=worker2 (not default!), and case-sensitive Alpha/alpha stay separate
    root2 = tmp_path / "hermes_root2"
    p_upper = root2 / "profiles" / "Alpha"
    p_lower = root2 / "profiles" / "alpha"
    p_space = root2 / "profiles" / " Alpha"
    p_hdef = root2 / "profiles" / "hermes:default"
    p_a = root2 / "profiles" / "a"
    p_b = root2 / "profiles" / "b"
    p_w2 = root2 / "profiles" / "worker2"

    _create_state_db(root2 / "state.db", sid="shared", model="deepseek-v3", input_tokens=100, output_tokens=10, tool_name="root_tool", ts=now)
    _create_projects_db(root2 / "projects.db", "p-root", "root-proj", "Root Proj")
    # Also register conflicting board_slug 'common' in root vs worker2
    pconn = sqlite3.connect(str(root2 / "projects.db"))
    pconn.execute("INSERT INTO projects VALUES ('pb-r', 'root-common', 'Root Common', 'common', '', 0)")
    pconn.commit()
    pconn.close()

    _create_projects_db(p_upper / "projects.db", "only-upper", "upper-only-proj", "Upper Only")
    _create_state_db(p_upper / "state.db", sid="shared", model="deepseek-v3", input_tokens=1200, output_tokens=10, tool_name="upper_tool", ts=now, project_id="only-upper")
    _create_state_db(p_lower / "state.db", sid="shared", model="deepseek-v3", input_tokens=2200, output_tokens=10, tool_name="lower_tool", ts=now, project_id="only-upper")
    _create_state_db(p_space / "state.db", sid="shared", model="deepseek-v3", input_tokens=3200, output_tokens=10, tool_name="space_tool", ts=now)
    _create_state_db(p_hdef / "state.db", sid="shared", model="deepseek-v3", input_tokens=999, output_tokens=10, tool_name="hdef_tool", ts=now)

    _create_kanban_db(p_upper / "kanban" / "boards" / "priv-alpha" / "kanban.db", "tu", "Upper Task", "shared", assignee="Alpha")
    _create_kanban_db(p_space / "kanban" / "boards" / "priv-alpha" / "kanban.db", "ts", "Space Task", "shared", assignee=" Alpha")

    # Worker2 unassigned board with shared sid + conflicting board_slug 'common'
    _create_state_db(p_w2 / "state.db", sid="shared", model="deepseek-v3", input_tokens=500, output_tokens=10, tool_name="w2_tool", ts=now)
    _create_projects_db(p_w2 / "projects.db", "pb-w", "worker-common", "Worker Common")
    pwc = sqlite3.connect(str(p_w2 / "projects.db"))
    pwc.execute("UPDATE projects SET board_slug='common' WHERE id='pb-w'")
    pwc.commit()
    pwc.close()
    _create_kanban_db(p_w2 / "kanban" / "boards" / "w2-priv" / "kanban.db", "tw2", "W2 Unassigned", "shared", assignee="")

    # Multi-hop cross-profile parent: a/child -> b/mid -> b/gp (with competing a/gp)
    _create_state_db(
        p_a / "state.db",
        sid="child",
        model="deepseek-v3",
        input_tokens=1000,
        output_tokens=10,
        tool_name="a_tool",
        ts=now,
        parent_session_id="mid",
        extra_sessions=[("gp", "", "/work/a-unrelated", "/work/a-unrelated", "")],
    )
    _create_state_db(
        p_b / "state.db",
        sid="mid",
        model="deepseek-v3",
        input_tokens=1000,
        output_tokens=10,
        tool_name="b_tool",
        ts=now,
        parent_session_id="gp",
        extra_sessions=[("gp", "", "/work/b-parent", "/work/b-parent", "")],
    )

    # Leading whitespace dir sourceKey injectivity
    k_upper = discover_kanban_board_sources(p_upper, include_all_profiles=False)[0]["sourceKey"]
    k_space = discover_kanban_board_sources(p_space, include_all_profiles=False)[0]["sourceKey"]
    assert k_upper != k_space

    # Isolated mode: active=Alpha must NOT match ?profile=alpha
    st_upper = TelemetryStore(data_dir / "upper", hermes_home=p_upper, include_all_profiles=False)
    try:
        assert st_upper.get_session_detail("shared", profile="Alpha", include_all_profiles=False) is not None
        assert st_upper.get_session_detail("shared", profile="alpha", include_all_profiles=False) is None
    finally:
        st_upper.close()

    st2 = TelemetryStore(data_dir / "r2", hermes_home=root2, include_all_profiles=True)
    try:
        # One-sided Alpha project_id does NOT leak to alpha; Alpha vs " Alpha" do NOT merge
        du = st2.get_session_detail("shared", profile="Alpha", include_all_profiles=True)
        dl = st2.get_session_detail("shared", profile="alpha", include_all_profiles=True)
        ds = st2.get_session_detail("shared", profile=" Alpha", include_all_profiles=True)
        assert du is not None and du["totalInputTokens"] == 1200 and du["tasks"][0]["project"] == "upper-only-proj"
        assert dl is not None and dl["totalInputTokens"] == 2200 and dl["tasks"][0]["project"] == ""
        assert ds is not None and ds["totalInputTokens"] == 3200

        # Double hermes: prefix: hermes:hermes:default returns hermes:default's own tools, NOT root's!
        dh = st2.get_session_detail("shared", profile="hermes:hermes:default", include_all_profiles=True)
        assert dh is not None and dh["totalInputTokens"] == 999
        assert [c["action"] for c in dh["connectorCalls"]] == ["hdef_tool"]

        # Unassigned board under active worker2 attributes to worker2, NOT default!
        st_w2 = TelemetryStore(data_dir / "w2", hermes_home=p_w2, include_all_profiles=True)
        try:
            dr = st_w2.get_session_detail("shared", profile="default", include_all_profiles=True)
            dw2 = st_w2.get_session_detail("shared", profile="worker2", include_all_profiles=True)
            assert dr is not None and dr["tasks"][0]["project"] == ""
            assert dw2 is not None and dw2["tasks"][0]["project"] == "w2-priv"
        finally:
            st_w2.close()

        # Board slug 'common' stays isolated per profile (no global overwrite)
        snap2 = st2._get_snapshot(include_all_profiles=True)
        reg2, _ = st2.reader._load_project_registry(None, None, (), include_all_profiles=True)
        assert reg2.resolve_board("common", profile="default") == "root-common"
        assert reg2.resolve_board("common", profile="worker2") == "worker-common"
        assert reg2.resolve_board("common") == ""

        # Multi-hop cross-profile parent: a/child -> b/mid -> b/gp inherits b-parent, NOT a-unrelated
        da = st2.get_session_detail("child", profile="a", include_all_profiles=True)
        assert da is not None and da["tasks"][0]["project"] == "b-parent"

        # /live-pulse must unconditionally pass include_all_profiles (fail safely if fake omits it)
        class _LegacyFakeNoIsolation:
            data_dir = tmp_path
            hermes_home = tmp_path

            def get_live_pulse(self, session_id: str = "", project_aliases=None, ignored_workspaces=None):
                return {"ok": True}

        app = FastAPI()
        app.include_router(plugin_api.router, prefix="/api/plugins/agent-monitor")
        cfg = {"include_all_profiles": False, "project_aliases": {}, "ignored_workspaces": []}
        monkeypatch.setattr(plugin_api, "_get_store", lambda hermes_home=None: (_LegacyFakeNoIsolation(), cfg))
        monkeypatch.setattr(plugin_api, "_maybe_prune", lambda store, c: None)
        assert TestClient(app).get("/api/plugins/agent-monitor/live-pulse").status_code == 500
    finally:
        st2.close()
