from __future__ import annotations

import asyncio
import importlib.util
import json
import sqlite3
import sys
import threading
import time
from pathlib import Path

from fastapi import FastAPI

PLUGIN_DIR = Path(__file__).resolve().parent.parent


def _load_module(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _load_plugin_manifest() -> dict:
    try:
        from hermes_cli.agent_plugins import read_agent_plugin_manifest

        data, _ = read_agent_plugin_manifest(PLUGIN_DIR)
        return data
    except Exception:
        pass
    try:
        import yaml  # type: ignore

        return yaml.safe_load((PLUGIN_DIR / "plugin.yaml").read_text(encoding="utf-8"))
    except Exception:
        from ruamel.yaml import YAML  # type: ignore

        return YAML(typ="safe").load((PLUGIN_DIR / "plugin.yaml").read_text(encoding="utf-8"))


def test_manifests_are_consistent():
    plugin_manifest = _load_plugin_manifest()
    dash_manifest = json.loads((PLUGIN_DIR / "dashboard" / "manifest.json").read_text(encoding="utf-8"))

    assert plugin_manifest["name"] == "agent-monitor"
    assert dash_manifest["name"] == plugin_manifest["name"]
    assert dash_manifest["version"] == plugin_manifest["version"]
    assert (PLUGIN_DIR / "dashboard" / dash_manifest["api"]).is_file()
    assert (PLUGIN_DIR / "dashboard" / dash_manifest["entry"]).is_file()
    assert (PLUGIN_DIR / "desktop" / "plugin.js").is_file()
    assert (PLUGIN_DIR / "agent_monitor_core" / "__init__.py").is_file()
    assert plugin_manifest.get("manifest_version") == 2
    assert plugin_manifest.get("requires_hermes")
    assert (PLUGIN_DIR / "assets" / "banner.webp").is_file()
    shots = list((PLUGIN_DIR / "assets" / "screenshots").glob("*.png"))
    assert 1 <= len(shots) <= 6
    assert (PLUGIN_DIR / "catalog.yaml").is_file()
    assert (PLUGIN_DIR / "CHANGELOG.md").is_file()


def test_register_hooks_match_declared_manifest():
    plugin_manifest = _load_plugin_manifest()
    mod = _load_module("agent_monitor_plugin_test", PLUGIN_DIR / "__init__.py")

    registered: list[str] = []

    class DummyCtx:
        def register_hook(self, name: str, fn):
            assert callable(fn)
            registered.append(name)

    mod.register(DummyCtx())
    assert set(registered) == set(plugin_manifest["provides_hooks"])


def test_extract_tokens_handles_five_buckets():
    mod = _load_module("agent_monitor_tokens_test", PLUGIN_DIR / "__init__.py")
    tok = mod._extract_tokens(
        {
            "input_tokens": 100,
            "prompt_tokens": 525,
            "output_tokens": 50,
            "cache_read_tokens": 400,
            "cache_write_tokens": 25,
            "reasoning_tokens": 15,
            "total_tokens": 575,
        }
    )
    assert tok["input"] == 100
    assert tok["output"] == 50
    assert tok["cache_read"] == 400
    assert tok["cache_write"] == 25
    assert tok["cache_total"] == 425
    assert tok["reasoning"] == 15
    assert tok["total"] == 590

    full_hit = mod._extract_tokens(
        {
            "input_tokens": 0,
            "prompt_tokens": 1000,
            "output_tokens": 20,
            "cache_read_tokens": 1000,
            "cache_write_tokens": 0,
            "reasoning_tokens": 0,
        }
    )
    assert full_hit["input"] == 0
    assert full_hit["cache_read"] == 1000
    assert full_hit["total"] == 1020

    openai_raw = mod._extract_tokens(
        {
            "prompt_tokens": 1200,
            "completion_tokens": 50,
            "cache_read_tokens": 1000,
        }
    )
    assert openai_raw["input"] == 200
    assert openai_raw["output"] == 50
    assert openai_raw["cache_read"] == 1000
    assert openai_raw["total"] == 1250


def test_dashboard_api_exposes_router_and_routes():
    api = _load_module("agent_monitor_api_test", PLUGIN_DIR / "dashboard" / "plugin_api.py")
    paths = {getattr(r, "path", "") for r in api.router.routes}
    for expected in (
        "/health",
        "/query",
        "/facets",
        "/costs/summary",
        "/costs/projects",
        "/costs/profiles",
        "/costs/kanban",
        "/costs/sessions",
        "/pricing",
        "/sessions/{session_id:path}",
    ):
        assert expected in paths


def _create_synthetic_hermes_home(root: Path) -> None:
    root.mkdir(parents=True, exist_ok=True)
    now_sec = time.time()

    # 1. projects.db
    pdb = sqlite3.connect(root / "projects.db")
    pdb.executescript(
        """
        CREATE TABLE projects (
          id TEXT PRIMARY KEY, slug TEXT, name TEXT, board_slug TEXT, primary_path TEXT, archived INTEGER
        );
        CREATE TABLE project_folders (project_id TEXT, path TEXT);
        CREATE TABLE project_agents (project_id TEXT, profile TEXT);
        """
    )
    pdb.execute(
        "INSERT INTO projects VALUES ('p1', 'demo-app', 'Demo App', 'demo-app', '/work/demo-app', 0)"
    )
    pdb.execute("INSERT INTO project_folders VALUES ('p1', '/work/demo-app')")
    pdb.execute("INSERT INTO project_agents VALUES ('p1', 'default')")
    pdb.commit()
    pdb.close()

    # 2. state.db
    sdb = sqlite3.connect(root / "state.db")
    sdb.executescript(
        """
        CREATE TABLE sessions (
          id TEXT PRIMARY KEY, parent_session_id TEXT, source TEXT, display_name TEXT, title TEXT,
          model TEXT, billing_provider TEXT, started_at REAL, ended_at REAL, last_activity_at REAL,
          end_reason TEXT, message_count INTEGER, tool_call_count INTEGER, api_call_count INTEGER,
          input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER,
          cache_write_tokens INTEGER, reasoning_tokens INTEGER, cwd TEXT, git_repo_root TEXT,
          git_branch TEXT, estimated_cost_usd REAL, actual_cost_usd REAL, project_id TEXT
        );
        CREATE TABLE session_model_usage (
          session_id TEXT, model TEXT, billing_provider TEXT, task TEXT, api_call_count INTEGER,
          input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER,
          cache_write_tokens INTEGER, reasoning_tokens INTEGER, estimated_cost_usd REAL,
          actual_cost_usd REAL, first_seen REAL, last_seen REAL
        );
        CREATE TABLE messages (
          id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT, tool_name TEXT,
          timestamp REAL, effect_disposition TEXT
        );
        """
    )
    sdb.execute(
        """
        INSERT INTO sessions VALUES (
          'sess-root-1', '', 'desktop', 'Demo Session', 'Build demo feature',
          'claude-sonnet-4', 'anthropic', ?, ?, ?, 'stop', 12, 4, 3,
          10000, 2000, 50000, 1000, 0, '/work/demo-app', '/work/demo-app', 'main', 0.0, 0.0, 'p1'
        )
        """,
        (now_sec - 120, now_sec - 10, now_sec - 10),
    )
    sdb.execute(
        """
        INSERT INTO session_model_usage VALUES (
          'sess-root-1', 'claude-sonnet-4', 'anthropic', '', 3,
          10000, 2000, 50000, 1000, 0, 0.0, 0.0, ?, ?
        )
        """,
        (now_sec - 120, now_sec - 10),
    )
    sdb.execute(
        "INSERT INTO messages (session_id, tool_name, timestamp, effect_disposition) VALUES ('sess-root-1', 'terminal', ?, 'allowed')",
        (now_sec - 30,),
    )
    sdb.commit()
    sdb.close()

    # 3. kanban board
    kdir = root / "kanban" / "boards" / "demo-app"
    kdir.mkdir(parents=True, exist_ok=True)
    kdb = sqlite3.connect(kdir / "kanban.db")
    kdb.executescript(
        """
        CREATE TABLE tasks (
          id TEXT PRIMARY KEY, title TEXT, status TEXT, assignee TEXT, workflow_template_id TEXT,
          session_id TEXT, workspace_path TEXT, created_at REAL, started_at REAL, completed_at REAL,
          project_id TEXT
        );
        CREATE TABLE task_links (parent_id TEXT, child_id TEXT);
        CREATE TABLE task_runs (
          id INTEGER PRIMARY KEY, task_id TEXT, profile TEXT, step_key TEXT,
          status TEXT, started_at REAL, ended_at REAL, metadata TEXT
        );
        """
    )
    kdb.execute(
        "INSERT INTO tasks VALUES ('t_root', 'Ship v1', 'done', 'default', '', 'sess-root-1', '/work/demo-app', ?, ?, ?, 'p1')",
        (now_sec - 200, now_sec - 120, now_sec - 10),
    )
    kdb.commit()
    kdb.close()


def test_embedded_core_import_queries_and_approvals(tmp_path: Path):
    if str(PLUGIN_DIR) not in sys.path:
        sys.path.insert(0, str(PLUGIN_DIR))
    from agent_monitor_core import TelemetryStore, sync_all_hermes_data

    hermes_home = tmp_path / "hermes_home"
    data_dir = tmp_path / "monitor_data"
    _create_synthetic_hermes_home(hermes_home)

    store = TelemetryStore(data_dir)
    try:
        res = sync_all_hermes_data(store, hermes_home=hermes_home)
        assert res["ok"] is True
        assert res["importedTasks"] == 1
        assert res["importedApiCalls"] == 3
        assert res["kanbanTasks"] == 1

        q = store.query({"range": "all"})
        assert q["kpis"]["totalTasks"] == 3
        assert q["kpis"]["totalTokens"] == 63000
        assert q["kpis"]["totalCostUsd"] > 0
        assert q["funnel"]["tokens"]["cacheRead"] == 50000

        summary = store.get_cost_summary({"range": "all"})
        assert summary["totals"]["sessions"] == 1
        assert summary["totals"]["totalCostUsd"] > 0

        projects = store.get_project_costs({"range": "all"})
        assert len(projects["projects"]) == 1
        assert projects["projects"][0]["project"] == "demo-app"
        assert projects["projects"][0]["displayName"] == "Demo App"
        assert projects["projects"][0]["kanbanChains"] == 1

        profiles = store.get_profile_costs({"range": "all"})
        assert len(profiles["profiles"]) == 1
        assert profiles["profiles"][0]["profile"] == "default"

        kanban = store.get_kanban_chain_costs({"range": "all"})
        assert kanban["matchedChains"] == 1
        assert kanban["chains"][0]["taskId"] == "t_root"

        sessions = store.get_session_costs({"range": "all"})
        assert sessions["total"] == 1
        assert sessions["sessions"][0]["sessionId"] == "sess-root-1"

        detail = store.get_session_detail("sess-root-1")
        assert detail is not None
        assert detail["totalApiCalls"] == 3

        # Cross-thread / cross-process approval gate via SQLite WAL
        ask_rec = store.ingest_task({"status": "ASK", "title": "rm -rf /tmp/demo", "model": "claude-sonnet-4"})
        tid = ask_rec["id"]
        result_holder: dict = {}

        def _waiter():
            result_holder["out"] = store.wait_for_approval(tid, timeout_ms=3000, poll_interval=0.05)

        t = threading.Thread(target=_waiter)
        t.start()
        time.sleep(0.1)
        decided = store.decide_approval(tid, "approve", "ok")
        assert decided is not None
        assert decided["status"] == "DONE"
        t.join(timeout=3.0)
        assert result_holder["out"]["decision"] == "approve"
    finally:
        store.close()


def test_embedded_dashboard_api_works_without_external_server(tmp_path: Path, monkeypatch):
    hermes_home = tmp_path / "hermes_home"
    data_dir = tmp_path / "monitor_data"
    _create_synthetic_hermes_home(hermes_home)

    monkeypatch.setenv("HERMES_HOME", str(hermes_home))
    monkeypatch.setenv("AGENT_MONITOR_DATA_DIR", str(data_dir))
    monkeypatch.delenv("AGENT_MONITOR_URL", raising=False)

    api = _load_module("agent_monitor_embedded_api_test", PLUGIN_DIR / "dashboard" / "plugin_api.py")
    app = FastAPI()
    app.include_router(api.router)

    async def _call(method: str, path: str, query: str = "", body: bytes = b"") -> tuple[int, dict]:
        status_holder: list[int] = []
        chunks: list[bytes] = []

        async def receive():
            return {"type": "http.request", "body": body, "more_body": False}

        async def send(message):
            if message["type"] == "http.response.start":
                status_holder.append(message["status"])
            elif message["type"] == "http.response.body":
                chunks.append(message.get("body", b""))

        scope = {
            "type": "http",
            "asgi": {"version": "3.0"},
            "http_version": "1.1",
            "method": method,
            "scheme": "http",
            "path": path,
            "raw_path": path.encode("utf-8"),
            "query_string": query.encode("utf-8"),
            "headers": [(b"content-type", b"application/json")],
            "client": ("127.0.0.1", 12345),
            "server": ("127.0.0.1", 9119),
        }
        await app(scope, receive, send)
        raw = b"".join(chunks).decode("utf-8")
        return status_holder[0], json.loads(raw) if raw else {}

    async def _run_all():
        code, health = await _call("GET", "/health")
        assert code == 200
        assert health["ok"] is True
        assert health["mode"] == "embedded"

        code, q = await _call("GET", "/query", "range=all")
        assert code == 200
        assert q["kpis"]["totalTasks"] == 3

        code, facets = await _call("GET", "/facets", "range=all")
        assert code == 200
        assert facets["dbTotalTasks"] >= 1

        for ep in ("/costs/summary", "/costs/projects", "/costs/profiles", "/costs/kanban", "/costs/sessions"):
            code, payload = await _call("GET", ep, "range=all")
            assert code == 200, f"{ep} failed: {payload}"

        code, pricing = await _call("GET", "/pricing")
        assert code == 200
        assert pricing["usdToCny"] > 0

        code, updated = await _call("PUT", "/pricing", body=json.dumps({"usdToCny": 7.3}).encode("utf-8"))
        assert code == 200
        assert updated["ok"] is True
        assert updated["config"]["usdToCny"] == 7.3

    asyncio.run(_run_all())


def test_facets_and_top_workspaces_only_include_projects(tmp_path: Path):
    if str(PLUGIN_DIR) not in sys.path:
        sys.path.insert(0, str(PLUGIN_DIR))
    from agent_monitor_core import TelemetryStore, sync_all_hermes_data

    hermes_home = tmp_path / "hermes_home"
    data_dir = tmp_path / "monitor_data"
    _create_synthetic_hermes_home(hermes_home)

    store = TelemetryStore(data_dir)
    try:
        sync_all_hermes_data(store, hermes_home=hermes_home)
        # Ingest non-project tasks (home dir, profile dir, desktop/local chats)
        store.ingest_task({"workspacePath": "/home/tester", "channel": "cli", "model": "claude-sonnet-4", "tokens": 5000})
        store.ingest_task({"workspacePath": "/home/tester/.hermes/profiles/pm", "channel": "desktop", "model": "claude-sonnet-4", "tokens": 4000})
        store.ingest_task({"workspace": "desktop", "project": "desktop", "channel": "desktop", "model": "claude-sonnet-4", "tokens": 3000})
        store.ingest_task({"workspace": "~home", "project": "~home", "channel": "local", "model": "claude-sonnet-4", "tokens": 2000})

        facets = store.get_facets({"range": "all"})
        ws_values = [w["value"] for w in facets["workspaces"]]
        assert ws_values == ["demo-app"]
        assert facets["workspaces"][0]["displayName"] == "Demo App"
        assert [p["value"] for p in facets["projects"]] == ["demo-app"]

        q = store.query({"range": "all"})
        top_names = [w["name"] for w in q["funnel"]["topWorkspaces"]]
        assert top_names == ["demo-app"]
        assert q["funnel"]["topWorkspaces"][0]["displayName"] == "Demo App"
    finally:
        store.close()
