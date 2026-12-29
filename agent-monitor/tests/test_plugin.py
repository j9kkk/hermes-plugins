from __future__ import annotations

import asyncio
import importlib.util
import json
import os
import sqlite3
import sys
import threading
import time
from pathlib import Path

from fastapi import FastAPI

PLUGIN_DIR = Path(os.environ.get("AGENT_MONITOR_TEST_PLUGIN_DIR") or Path(__file__).resolve().parent.parent).resolve()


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
    assert (PLUGIN_DIR / "dashboard" / "__init__.py").is_file()
    assert (PLUGIN_DIR / "dashboard" / "_build_meta.py").is_file()
    assert (PLUGIN_DIR / "dashboard" / "agent_monitor_core" / "__init__.py").is_file()
    assert not (PLUGIN_DIR / "agent_monitor_core").exists(), "Obsolete root agent_monitor_core/ must not exist"
    assert (PLUGIN_DIR / "pyproject.toml").is_file()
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
    # When raw total_tokens (575) already equals input+output+cache_read+cache_write, reasoning is included in output (no double count)
    assert tok["total"] == 575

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
        "/settings",
        "/sessions/{session_id:path}",
    ):
        assert expected in paths
    assert "/admin/reset" not in paths
    assert "/admin/recalculate-costs" not in paths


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
    from dashboard.agent_monitor_core import TelemetryStore

    hermes_home = tmp_path / "hermes_home"
    data_dir = tmp_path / "monitor_data"
    _create_synthetic_hermes_home(hermes_home)

    store = TelemetryStore(data_dir, hermes_home=hermes_home)
    try:
        res = store.refresh_sources(force_full=True)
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

        # Cross-thread / cross-process approval gate via lightweight runtime.db
        ask_rec = store.runtime.create_approval({"status": "ASK", "title": "rm -rf /tmp/demo", "model": "claude-sonnet-4", "provider": "ANTHROPIC"})
        tid = ask_rec["id"]
        result_holder: dict = {}

        def _waiter():
            result_holder["out"] = store.runtime.wait_for_approval(tid, timeout_ms=3000, poll_interval=0.05)

        t = threading.Thread(target=_waiter)
        t.start()
        time.sleep(0.1)
        decided = store.decide_approval(tid, "approve", "ok")
        assert decided is not None
        assert decided["status"] == "DONE"
        t.join(timeout=3.0)
        assert result_holder["out"]["decision"] == "approve"
        assert not (data_dir / "telemetry.db").exists()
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
        assert health["mode"] == "direct-raw-readonly"

        code, q = await _call("GET", "/query", "range=all")
        assert code == 200
        assert q["kpis"]["totalTasks"] == 3
        assert q["approvalMode"] == "observe"

        code, settings_get = await _call("GET", "/settings")
        assert code == 200
        assert settings_get["ok"] is True
        assert settings_get["config"]["approval_mode"] == "observe"

        code, bad_settings = await _call("PUT", "/settings", body=json.dumps({"high_risk_patterns": ["[unclosed"]}).encode("utf-8"))
        assert code == 400

        code, ok_settings = await _call("PUT", "/settings", body=json.dumps({"approval_mode": "gate", "approval_timeout_ms": 18000}).encode("utf-8"))
        assert code == 200
        assert ok_settings["ok"] is True
        assert ok_settings["config"]["approval_mode"] == "gate"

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
    from dashboard.agent_monitor_core import TelemetryStore

    hermes_home = tmp_path / "hermes_home"
    data_dir = tmp_path / "monitor_data"
    _create_synthetic_hermes_home(hermes_home)

    store = TelemetryStore(data_dir, hermes_home=hermes_home)
    try:
        # Insert non-project sessions directly into raw state.db (home dir, profile dir, desktop chats)
        sdb = sqlite3.connect(hermes_home / "state.db")
        now_sec = time.time()
        for sid, src, cwd in (
            ("s-np-1", "cli", "/home/tester"),
            ("s-np-2", "desktop", "/home/tester/.hermes/profiles/pm"),
            ("s-np-3", "desktop", ""),
            ("s-np-4", "local", "/tmp/scratch"),
        ):
            sdb.execute(
                """
                INSERT INTO sessions VALUES (
                  ?, '', ?, '', 'Non-project chat',
                  'claude-sonnet-4', 'anthropic', ?, ?, ?, 'stop', 2, 0, 1,
                  2000, 500, 0, 0, 0, ?, '', '', 0.0, 0.0, ''
                )
                """,
                (sid, src, now_sec - 50, now_sec - 10, now_sec - 10, cwd),
            )
        sdb.commit()
        sdb.close()
        store.clear_cache()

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


def test_project_resolution_arbitrary_git_repo_and_windows_paths(tmp_path: Path):
    if str(PLUGIN_DIR) not in sys.path:
        sys.path.insert(0, str(PLUGIN_DIR))
    from dashboard.agent_monitor_core import TelemetryStore, normalize_workspace
    from dashboard.agent_monitor_core.projects import extract_project_from_git_root, is_non_project_path

    # Windows home & temp paths must not be classified as projects
    assert is_non_project_path("C:/Users/alice") is True
    assert is_non_project_path("C:/Users/alice/AppData/Local/Temp/foo") is True
    assert normalize_workspace("C:\\Users\\alice") == "~home"
    assert extract_project_from_git_root("C:\\Users\\alice\\custom-folder\\my-saas") == "my-saas"
    assert extract_project_from_git_root("/Users/alice/code/billing-service") == "billing-service"

    # External user with no projects.db, only state.db sessions in ~/code and D:\custom
    hermes_home = tmp_path / "ext_hermes"
    hermes_home.mkdir(parents=True, exist_ok=True)
    now_sec = time.time()
    sdb = sqlite3.connect(hermes_home / "state.db")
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
        """
    )
    sdb.execute(
        """
        INSERT INTO sessions VALUES (
          's-ext-1', '', 'cli', 'Code repo', 'Fix auth',
          'gpt-5', 'openai', ?, ?, ?, 'stop', 4, 2, 2,
          5000, 1000, 10000, 0, 0, '/Users/alice/my-custom-dir/saas-web/packages/api',
          '/Users/alice/my-custom-dir/saas-web', 'main', 0.0, 0.0, ''
        )
        """,
        (now_sec - 60, now_sec - 10, now_sec - 10),
    )
    sdb.execute(
        """
        INSERT INTO sessions VALUES (
          's-ext-2', '', 'cli', 'Win repo', 'Build win',
          'claude-sonnet-4-5', 'anthropic', ?, ?, ?, 'stop', 4, 2, 2,
          4000, 1000, 8000, 0, 0, 'C:\\Users\\bob\\dev\\win-agent',
          'C:\\Users\\bob\\dev\\win-agent', 'main', 0.0, 0.0, ''
        )
        """,
        (now_sec - 50, now_sec - 5, now_sec - 5),
    )
    sdb.commit()
    sdb.close()

    store = TelemetryStore(tmp_path / "ext_data", hermes_home=hermes_home)
    try:
        res = store.refresh_sources(force_full=True)
        assert res["ok"] is True
        facets = store.get_facets({"range": "all"})
        proj_keys = {p["value"] for p in facets["projects"]}
        assert "saas-web" in proj_keys
        assert "win-agent" in proj_keys

        proj_costs = store.get_project_costs({"range": "all"})
        assert {p["project"] for p in proj_costs["projects"]} == {"saas-web", "win-agent"}
        assert all(p["costUsd"] > 0 for p in proj_costs["projects"])
    finally:
        store.close()


def test_config_precedence_env_over_hermes_settings_and_no_config_json(tmp_path: Path, monkeypatch):
    if str(PLUGIN_DIR) not in sys.path:
        sys.path.insert(0, str(PLUGIN_DIR))
    from dashboard.agent_monitor_core.config import load_effective_config

    assert not (PLUGIN_DIR / "config.json").exists(), "Legacy config.json must be removed"

    class FakeCtx:
        def __init__(self, values: dict):
            self._values = values

        def get_config(self, key: str, default=None):
            return self._values.get(key, default)

    monkeypatch.setenv("HERMES_HOME", str(tmp_path / "hermes_home"))
    monkeypatch.delenv("AGENT_MONITOR_APPROVAL_MODE", raising=False)
    monkeypatch.delenv("AGENT_MONITOR_DATA_DIR", raising=False)

    # Hermes native settings override built-in defaults
    ctx = FakeCtx({"approval_mode": "gate", "approval_timeout_ms": 18000, "retention_days": 60})
    cfg = load_effective_config(ctx=ctx)
    assert "endpoint" not in cfg
    assert cfg["approval_mode"] == "gate"
    assert cfg["approval_timeout_ms"] == 18000
    assert cfg["retention_days"] == 60

    # Env vars override Hermes native settings
    monkeypatch.setenv("AGENT_MONITOR_APPROVAL_MODE", "block")
    monkeypatch.setenv("AGENT_MONITOR_DATA_DIR", str(tmp_path / "custom_dir"))
    cfg_env = load_effective_config(ctx=ctx)
    assert cfg_env["approval_mode"] == "block"
    assert cfg_env["data_dir"] == str(tmp_path / "custom_dir")


def test_recalculate_costs_preserves_unmatched_model_cost(tmp_path: Path):
    if str(PLUGIN_DIR) not in sys.path:
        sys.path.insert(0, str(PLUGIN_DIR))
    from dashboard.agent_monitor_core import TelemetryStore

    hermes_home = tmp_path / "recalc_hermes"
    hermes_home.mkdir()
    now_sec = time.time()
    sdb = sqlite3.connect(hermes_home / "state.db")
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
        """
    )
    sdb.execute(
        "INSERT INTO sessions VALUES ('s-rc','','cli','','Recalc','gpt-5','openai',?,?,?,'stop',2,0,2,0,0,0,0,0,'','','',0,0,'')",
        (now_sec - 60, now_sec - 10, now_sec - 10),
    )
    sdb.execute(
        "INSERT INTO session_model_usage VALUES ('s-rc','acme/unlisted-proprietary-model-v9','custom','',1,1000,500,0,0,0,0.42,0.0,?,?)",
        (now_sec - 50, now_sec - 40),
    )
    sdb.execute(
        "INSERT INTO session_model_usage VALUES ('s-rc','gpt-5','openai','',1,1000000,0,0,0,0,0.0,0.0,?,?)",
        (now_sec - 30, now_sec - 20),
    )
    sdb.commit()
    sdb.close()

    store = TelemetryStore(tmp_path / "recalc_data", hermes_home=hermes_home)
    try:
        out = store.recalculate_all_costs()
        assert out["ok"] is True
        assert out["updated"] == 2
        summary = store.get_cost_summary({"range": "all"})
        by_m = {m["model"]: m["costUsd"] for m in summary["byModel"]}
        assert abs(by_m["unlisted-proprietary-model-v9"] - 0.42) < 1e-4
        assert by_m["gpt-5"] > 1.0
    finally:
        store.close()


def test_mainstream_models_pricing_coverage(tmp_path: Path):
    if str(PLUGIN_DIR) not in sys.path:
        sys.path.insert(0, str(PLUGIN_DIR))
    from dashboard.agent_monitor_core.pricing import PricingEngine

    engine = PricingEngine(tmp_path / "pricing_data")
    for model_id in (
        "claude-sonnet-4-5",
        "claude-haiku-4-5",
        "claude-3-5-sonnet",
        "gpt-5",
        "gpt-5-mini",
        "gpt-4o",
        "gpt-4.1-mini",
        "o3",
        "o4-mini",
        "gemini-2.5-pro",
        "gemini-2.5-flash",
        "gemini-3-pro",
        "deepseek-v3",
        "deepseek-r1",
        "qwen3-coder",
        "kimi-k2",
        "grok-4",
    ):
        rate = engine.resolve_rate(model_id)
        assert rate["matched"] is True, f"Model {model_id} was not matched in pricing catalog"
        assert rate["input"] > 0 and rate["output"] > 0


def test_live_hooks_profile_agent_and_runtime_events(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("HERMES_HOME", str(tmp_path / "profiles" / "devops"))
    monkeypatch.setenv("AGENT_MONITOR_DATA_DIR", str(tmp_path / "hook_data"))
    monkeypatch.delenv("AGENT_MONITOR_URL", raising=False)

    mod = _load_module("agent_monitor_hooks_profile_test", PLUGIN_DIR / "__init__.py")
    captured: list[tuple[str, dict]] = []
    monkeypatch.setattr(mod, "_emit", lambda kind, payload, **kw: captured.append((kind, payload)))
    monkeypatch.setattr(mod, "_write_runtime", lambda kind, payload, cfg=None, **kw: captured.append((kind, payload)) or {"record": {"id": "ask-test-1"}})

    mod._on_session_start(session_id="s-prof-1", model="gpt-5", provider="openai", platform="cli")
    mod._post_auxiliary_call(
        session_id="s-prof-1",
        aux_task="title",
        model="gpt-5-mini",
        provider="openai",
        usage={"input_tokens": 200, "output_tokens": 20, "cache_read_tokens": 50},
        api_duration=0.4,
    )
    mod._post_tool_call(session_id="s-prof-1", tool_name="read_file", args={}, duration_ms=15, result="ok")
    mod._pre_approval_request(session_id="s-prof-1", command="rm -rf /tmp/x", surface="cli")

    assert all(p.get("agent") == "hermes:devops" for _, p in captured)
    # Hooks must NOT duplicate historical task rows; they emit latency/trace/approval only
    assert not any(kind == "task" for kind, _ in captured)
    lat_events = [p for kind, p in captured if kind == "latency"]
    assert len(lat_events) == 2

    ask_events = [p for kind, p in captured if kind == "approval" and p.get("status") == "ASK"]
    assert len(ask_events) == 1
    assert ask_events[0]["provider"] == "OPENAI"
    assert ask_events[0]["model"] == "gpt-5"


def test_no_personal_hardcodes_in_core():
    forbidden = ("nebulashell", "iphotoer", "dotamoment", "shapedesigner", "Open Design/namespaces", "t3-scratch")
    for py_file in (PLUGIN_DIR / "dashboard" / "agent_monitor_core").glob("*.py"):
        text = py_file.read_text(encoding="utf-8")
        for token in forbidden:
            assert token not in text, f"Found personal hardcode {token!r} in {py_file.name}"


def test_v160_live_pulse_kanban_and_session_badges_api(tmp_path: Path, monkeypatch):
    if str(PLUGIN_DIR) not in sys.path:
        sys.path.insert(0, str(PLUGIN_DIR))

    hermes_home = tmp_path / "hermes_v160"
    data_dir = tmp_path / "monitor_v160"
    _create_synthetic_hermes_home(hermes_home)

    monkeypatch.setenv("HERMES_HOME", str(hermes_home))
    monkeypatch.setenv("AGENT_MONITOR_DATA_DIR", str(data_dir))
    monkeypatch.delenv("AGENT_MONITOR_URL", raising=False)

    api = _load_module("agent_monitor_v160_api_test", PLUGIN_DIR / "dashboard" / "plugin_api.py")
    paths = {getattr(r, "path", "") for r in api.router.routes}
    for ep in ("/live-pulse", "/badges/kanban", "/badges/sessions"):
        assert ep in paths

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

    async def _run():
        code, pulse = await _call("GET", "/live-pulse", "sessionId=sess-root-1")
        assert code == 200
        assert pulse["ok"] is True
        assert pulse["today"]["costUsd"] > 0
        assert pulse["today"]["apiCalls"] == 3
        assert pulse["session"] is not None
        assert pulse["session"]["sessionId"] == "sess-root-1"
        assert pulse["session"]["costUsd"] > 0
        assert pulse["uiPrefs"]["showStatusbarChip"] is True
        assert pulse["uiPrefs"]["showKanbanBadges"] is True
        assert pulse["uiPrefs"]["showSessionBadges"] is True

        code, kb = await _call("GET", "/badges/kanban")
        assert code == 200
        assert kb["ok"] is True
        assert "t_root" in kb["tasks"]
        assert kb["tasks"]["t_root"]["chainCostUsd"] > 0

        code, sb = await _call("GET", "/badges/sessions", "limit=50")
        assert code == 200
        assert sb["ok"] is True
        assert "sess-root-1" in sb["sessions"]
        assert sb["sessions"]["sess-root-1"]["costUsd"] > 0

    asyncio.run(_run())


def test_event_bridge_throttling_and_immediate_approvals(monkeypatch):
    if str(PLUGIN_DIR) not in sys.path:
        sys.path.insert(0, str(PLUGIN_DIR))
    from dashboard.agent_monitor_core import events

    events.reset_throttle_state()
    emitted: list[tuple[str, str, dict]] = []

    import hermes_cli.plugin_events as pe

    monkeypatch.setattr(pe, "broadcast_plugin_event", lambda pid, ev, payload=None: emitted.append((pid, ev, dict(payload or {}))))

    # Throttled telemetry event: first goes through, immediate second is suppressed
    assert events.emit_plugin_event("telemetry.updated", {"n": 1}, min_interval_sec=5.0) is True
    assert events.emit_plugin_event("telemetry.updated", {"n": 2}, min_interval_sec=5.0) is False

    # Critical approval events bypass throttling every time
    assert events.emit_plugin_event("approval.pending", {"taskId": "TASK #1"}) is True
    assert events.emit_plugin_event("approval.pending", {"taskId": "TASK #2"}) is True
    assert events.emit_plugin_event("approval.decided", {"taskId": "TASK #1", "decision": "approve"}) is True

    assert [ev for _, ev, _ in emitted] == [
        "telemetry.updated",
        "approval.pending",
        "approval.pending",
        "approval.decided",
    ]
    assert all(pid == "agent-monitor" for pid, _, _ in emitted)


def test_v170_dynamic_vendors_and_zero_telemetry_db(tmp_path: Path):
    if str(PLUGIN_DIR) not in sys.path:
        sys.path.insert(0, str(PLUGIN_DIR))
    from dashboard import agent_monitor_core
    from dashboard.agent_monitor_core import TelemetryStore, resolve_vendor

    # Deprecated legacy modules/aliases must stay removed
    assert not (PLUGIN_DIR / "dashboard" / "agent_monitor_core" / "importers.py").exists()
    assert not hasattr(agent_monitor_core, "sync_all_hermes_data")
    assert not hasattr(agent_monitor_core, "normalize_provider")

    # Dynamic original vendor resolution (proxy names never hijack model vendor; local base_url wins)
    assert resolve_vendor("deepseek-v3", "deepseek") == "DEEPSEEK"
    assert resolve_vendor("deepseek-flash", "custom-proxy", "https://proxy.example.com/v1") == "DEEPSEEK"
    assert resolve_vendor("gpt-6.3-astra", "custom-proxy", "https://proxy.example.com/v1") == "OPENAI"
    assert resolve_vendor("qwen3-coder", "openrouter") == "QWEN"
    assert resolve_vendor("cn:minimax-m3-pay", "custom") == "MINIMAX"
    assert resolve_vendor("glm-5.3-flash", "deepseek") == "ZHIPU"
    assert resolve_vendor("mimo-v2.6-pro", "custom") == "XIAOMI"
    assert resolve_vendor("gemma-3-27b", "ollama", "http://127.0.0.1:11434/v1") == "LOCAL"
    assert resolve_vendor("llama3.2", "ollama") == "LOCAL"
    assert resolve_vendor("claude-sonnet-4-5", "anthropic") == "ANTHROPIC"
    assert resolve_vendor("gpt-5", "openai") == "OPENAI"
    assert resolve_vendor("gemini-2.5-pro", "google") == "GOOGLE"

    # Two independent store instances writing approvals concurrently to runtime.db never collide
    data_dir = tmp_path / "mp_data"
    s1 = TelemetryStore(data_dir, hermes_home=tmp_path / "empty_hermes")
    s2 = TelemetryStore(data_dir, hermes_home=tmp_path / "empty_hermes")
    try:
        r1 = s1.runtime.create_approval({"title": "proc-1 cmd", "model": "gpt-5", "provider": "OPENAI"})
        r2 = s2.runtime.create_approval({"title": "proc-2 cmd", "model": "gpt-5", "provider": "OPENAI"})
        assert r1["id"] != r2["id"]
        assert not (data_dir / "telemetry.db").exists()
        assert (data_dir / "runtime.db").is_file()
    finally:
        s1.close()
        s2.close()


def test_v170_raw_smu_full_pk_no_collision_and_no_tools_duplication(tmp_path: Path):
    if str(PLUGIN_DIR) not in sys.path:
        sys.path.insert(0, str(PLUGIN_DIR))
    from dashboard.agent_monitor_core import TelemetryStore

    hermes_home = tmp_path / "hermes_pk"
    hermes_home.mkdir()
    now_sec = time.time()
    sdb = sqlite3.connect(hermes_home / "state.db")
    sdb.executescript(
        """
        CREATE TABLE sessions (
          id TEXT PRIMARY KEY, parent_session_id TEXT, source TEXT, display_name TEXT, title TEXT,
          model TEXT, billing_provider TEXT, billing_base_url TEXT, billing_mode TEXT,
          started_at REAL, ended_at REAL, last_activity_at REAL, end_reason TEXT,
          message_count INTEGER, tool_call_count INTEGER, api_call_count INTEGER,
          input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER,
          cache_write_tokens INTEGER, reasoning_tokens INTEGER, cwd TEXT, git_repo_root TEXT,
          git_branch TEXT, estimated_cost_usd REAL, actual_cost_usd REAL, project_id TEXT
        );
        CREATE TABLE session_model_usage (
          session_id TEXT, model TEXT, billing_provider TEXT, billing_base_url TEXT,
          billing_mode TEXT, task TEXT, api_call_count INTEGER,
          input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER,
          cache_write_tokens INTEGER, reasoning_tokens INTEGER, estimated_cost_usd REAL,
          actual_cost_usd REAL, first_seen REAL, last_seen REAL
        );
        """
    )
    # Multi-model session with 5 tools + 2 SMU rows differing ONLY by trailing slash in billing_base_url
    sdb.execute(
        "INSERT INTO sessions VALUES ('s-pk','','cli','','PK Test','deepseek-flash','custom','https://p.example/v1','',?,?,?,'stop',6,5,5,0,0,0,0,0,'','','',0,0,'')",
        (now_sec - 120, now_sec - 10, now_sec - 10),
    )
    # 0-call empty session must NOT inflate totalTasks
    sdb.execute(
        "INSERT INTO sessions VALUES ('s-zero','','cron','','Empty','deepseek-flash','custom','','',?,?,?,'stop',0,0,0,0,0,0,0,0,'','','',0,0,'')",
        (now_sec - 100, now_sec - 100, now_sec - 100),
    )
    sdb.execute(
        "INSERT INTO session_model_usage VALUES ('s-pk','deepseek-flash','custom','https://p.example/v1','','',2,100000,10000,0,0,0,0,0,?,?)",
        (now_sec - 90, now_sec - 50),
    )
    sdb.execute(
        "INSERT INTO session_model_usage VALUES ('s-pk','deepseek-flash','custom','https://p.example/v1/','','',3,200000,20000,0,0,0,0,0,?,?)",
        (now_sec - 40, now_sec - 10),
    )
    sdb.commit()
    sdb.close()

    store = TelemetryStore(tmp_path / "pk_data", hermes_home=hermes_home)
    try:
        q = store.query({"range": "all"})
        assert q["kpis"]["totalTasks"] == 5
        assert q["kpis"]["totalTokens"] == 330000
        assert q["kpis"]["avgLatencyMs"] is None
        assert q["kpis"]["connAvgLatencyMs"] is None
        assert [p["name"] for p in q["providerMix"]] == ["DEEPSEEK"]
    finally:
        store.close()


def test_v161_expire_approval_ttl_cache_and_pruning(tmp_path: Path):
    if str(PLUGIN_DIR) not in sys.path:
        sys.path.insert(0, str(PLUGIN_DIR))
    from dashboard.agent_monitor_core import TelemetryStore

    hermes_home = tmp_path / "ttl_hermes"
    _create_synthetic_hermes_home(hermes_home)
    store = TelemetryStore(tmp_path / "ttl_data", hermes_home=hermes_home)
    try:
        # 1. Active ASK resolves cleanly via expire_approval()
        a1 = store.runtime.create_approval({"status": "ASK", "title": "rm -rf /tmp/a1", "model": "gpt-5", "provider": "OPENAI"})
        expired = store.runtime.expire_approval(a1["id"], outcome="escalate", note="timeout")
        assert expired is not None and expired["status"] == "TIMEOUT"

        # 2. Stale ASK older than 15m TTL must NOT appear in live pulse pendingApprovals
        old_ts = int(time.time() * 1000) - 30 * 60_000
        store.runtime.create_approval({"status": "ASK", "ts": old_ts, "title": "stale ask", "model": "gpt-5", "provider": "OPENAI"})
        pulse = store.get_live_pulse()
        assert pulse["pendingApprovals"] == []

        # 3. Badge & kanban chain cache hits when raw DB & runtime.db unchanged and invalidates on write
        b1 = store.get_session_row_badges(limit=50)
        b2 = store.get_session_row_badges(limit=50)
        assert b1 is b2
        kb1 = store.get_kanban_card_badges()
        kb2 = store.get_kanban_card_badges()
        assert kb1 is kb2
        k1 = store.get_kanban_chain_costs({"range": "7d"})
        k2 = store.get_kanban_chain_costs({"range": "7d"})
        assert k1["chains"] == k2["chains"] and k1["totalChainCostUsd"] == k2["totalChainCostUsd"]
        store.runtime.create_approval({"status": "ASK", "sessionId": "s-new-cache", "model": "gpt-5", "provider": "OPENAI"})
        b3 = store.get_session_row_badges(limit=50)
        assert b3 is not b1 and "s-new-cache" in b3["sessions"]

        # 4. Retention pruning deletes old runtime traces without touching raw Hermes history
        very_old = int(time.time() * 1000) - 120 * 86_400_000
        store.runtime.record_trace({"id": "old-trace", "ts": very_old, "action": "done", "message": "old"})
        pruned = store.prune_old_records(retention_days=90)
        assert pruned["pruned"]["traces"] == 1
        assert store.query({"range": "all"})["kpis"]["totalTasks"] == 3
    finally:
        store.close()


def test_zero_network_and_zero_os_hardware_probes(tmp_path: Path):
    import ast

    forbidden_modules = {
        "urllib",
        "urllib.request",
        "urllib.parse",
        "http",
        "http.client",
        "httpx",
        "requests",
        "aiohttp",
        "ctypes",
        "platform",
    }
    # pricing_sync.py is the sole opt-in operator-triggered sync module and may use stdlib urllib/http.client (pinned-IP SSRF) only.
    # sqlite_utils.py may import pure string-encoding helper urllib.parse (never urllib.request / http.client).
    sync_allowed_stdlib = {"urllib", "urllib.request", "urllib.parse", "urllib.error", "http", "http.client"}
    parse_only_stdlib = {"urllib", "urllib.parse"}
    py_files = [
        PLUGIN_DIR / "__init__.py",
        PLUGIN_DIR / "dashboard" / "__init__.py",
        PLUGIN_DIR / "dashboard" / "_build_meta.py",
        PLUGIN_DIR / "dashboard" / "plugin_api.py",
        *sorted((PLUGIN_DIR / "dashboard" / "agent_monitor_core").glob("*.py")),
    ]
    for path in py_files:
        if path.name == "pricing_sync.py":
            file_forbidden = forbidden_modules - sync_allowed_stdlib
        elif path.name == "sqlite_utils.py":
            file_forbidden = forbidden_modules - parse_only_stdlib
        else:
            file_forbidden = forbidden_modules
        tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    root_mod = alias.name.split(".")[0]
                    assert alias.name not in file_forbidden and root_mod not in file_forbidden, (
                        f"Forbidden import {alias.name!r} in {path.name}"
                    )
            elif isinstance(node, ast.ImportFrom) and node.module:
                root_mod = node.module.split(".")[0]
                assert node.module not in file_forbidden and root_mod not in file_forbidden, (
                    f"Forbidden from-import {node.module!r} in {path.name}"
                )

    if str(PLUGIN_DIR) not in sys.path:
        sys.path.insert(0, str(PLUGIN_DIR))
    from dashboard.agent_monitor_core import TelemetryStore

    store = TelemetryStore(tmp_path / "clean_store", hermes_home=tmp_path / "empty_hermes")
    try:
        q = store.query({"range": "all"})
        assert "ollama" not in q
        assert set(q["host"].keys()) == {"hostname"}
    finally:
        store.close()


def test_v171_pricing_local_zero_and_edge_models(tmp_path: Path):
    if str(PLUGIN_DIR) not in sys.path:
        sys.path.insert(0, str(PLUGIN_DIR))
    from dashboard.agent_monitor_core.pricing import PricingEngine, resolve_vendor

    engine = PricingEngine(tmp_path / "pricing_v171")

    # 1. Explicit LOCAL inference endpoints must always resolve to LOCAL and $0.00 cost + $0.00 cache savings;
    #    proprietary cloud models routed through ambiguous localhost reverse proxies preserve true cloud vendor.
    local_cases = [
        ("claude-sonnet-4-5", "custom", "http://localhost:11434/v1"),
        ("llama3.2", "custom", "http://127.0.0.1:8000/v1"),
        ("deepseek-v3", "custom", "http://[::1]:1234/v1"),
        ("qwen3-coder", "custom", "http://host.docker.internal:11434/v1"),
        ("qwen3:32b", "custom", "http://workstation.local:8080/v1"),
        ("ollama/qwen3-coder:32b", "custom", ""),
        ("llama3.2", "lmstudio", ""),
    ]
    for model_id, bprov, burl in local_cases:
        assert resolve_vendor(model_id, bprov, burl) == "LOCAL", f"Expected LOCAL for {model_id} @ {burl}"
        cost = engine.calculate_cost(
            model=model_id,
            billing_provider=bprov,
            billing_base_url=burl,
            input_tokens=1_000_000,
            output_tokens=500_000,
            cache_read_tokens=2_000_000,
        )
        assert cost["isLocal"] is True
        assert cost["costUsd"] == 0.0
        assert cost["cacheSavingsUsd"] == 0.0
    assert resolve_vendor("gpt-5", "custom", "http://127.0.0.1:8000/v1") == "OPENAI"
    assert resolve_vendor("gemini-2.5-pro", "custom", "http://workstation.local:8080/v1") == "GOOGLE"

    # 2. grok-4-fast must not be hijacked by grok-4
    grok_fast = engine.resolve_rate("grok-4-fast")
    assert grok_fast["matched"] is True
    assert grok_fast["canonical"] == "grok-4-fast"
    assert grok_fast["input"] == 0.20 and grok_fast["output"] == 0.50
    grok_cost = engine.calculate_cost(model="grok-4-fast", input_tokens=1_000_000, output_tokens=1_000_000)
    assert abs(grok_cost["costUsd"] - 0.70) < 1e-6

    # 3. Colon tags (:32b, :free) strip cleanly to base catalog models
    qwen_tag = engine.resolve_rate("qwen3-coder:32b")
    assert qwen_tag["matched"] is True
    assert qwen_tag["canonical"] == "qwen3-coder"
    assert abs((qwen_tag["input"] + qwen_tag["output"]) - 1.50) < 1e-6

    ds_free = engine.resolve_rate("deepseek-r1:free")
    assert ds_free["matched"] is True
    assert ds_free["canonical"] == "deepseek-r1"
    assert abs((ds_free["input"] + ds_free["output"]) - 2.74) < 1e-6


def test_v171_bounded_connectors_zero_smu_and_cross_profile_sid_isolation(tmp_path: Path):
    if str(PLUGIN_DIR) not in sys.path:
        sys.path.insert(0, str(PLUGIN_DIR))
    from dashboard.agent_monitor_core import CANONICAL_CONNECTORS, TelemetryStore, classify_connector

    # 1. classify_connector is strictly bounded to the 18 canonical connectors
    assert len(CANONICAL_CONNECTORS) == 18
    for tool_name in (
        "terminal",
        "read_file",
        "web_search",
        "memory",
        "delegate_task",
        "mcp_custom_xyz_tool",
        "completely_unknown_plugin_tool_999",
        "random_vendor_api_v2",
        "",
    ):
        c = classify_connector(tool_name)
        assert c in CANONICAL_CONNECTORS, f"{tool_name!r} mapped outside canonical set: {c!r}"

    # 2. Synthetic multi-profile Hermes home:
    #    - 0-token/0-call/0-cost SMU ghost row must be filtered
    #    - LOCAL billing_base_url overrides stale raw actual_cost_usd to $0.00
    #    - Same sid ('dup-1') in 'default' (project alpha) and 'research' (project beta) must stay isolated
    #    - Child session in 'research' referencing parent 'only-in-alpha' inherits 'alpha' across profiles
    hermes_home = tmp_path / "hermes_v171"
    hermes_home.mkdir(parents=True, exist_ok=True)
    now_sec = time.time()

    pdb = sqlite3.connect(hermes_home / "projects.db")
    pdb.executescript(
        """
        CREATE TABLE projects (
          id TEXT PRIMARY KEY, slug TEXT, name TEXT, board_slug TEXT, primary_path TEXT, archived INTEGER
        );
        CREATE TABLE project_folders (project_id TEXT, path TEXT);
        CREATE TABLE project_agents (project_id TEXT, profile TEXT);
        """
    )
    pdb.execute("INSERT INTO projects VALUES ('p_a', 'alpha', 'Alpha', 'alpha', '/work/alpha', 0)")
    pdb.execute("INSERT INTO projects VALUES ('p_b', 'beta', 'Beta', 'beta', '/work/beta', 0)")
    pdb.commit()
    pdb.close()

    schema = """
        CREATE TABLE sessions (
          id TEXT PRIMARY KEY, parent_session_id TEXT, source TEXT, display_name TEXT, title TEXT,
          model TEXT, billing_provider TEXT, billing_base_url TEXT, billing_mode TEXT,
          started_at REAL, ended_at REAL, last_activity_at REAL, end_reason TEXT,
          message_count INTEGER, tool_call_count INTEGER, api_call_count INTEGER,
          input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER,
          cache_write_tokens INTEGER, reasoning_tokens INTEGER, cwd TEXT, git_repo_root TEXT,
          git_branch TEXT, estimated_cost_usd REAL, actual_cost_usd REAL, project_id TEXT
        );
        CREATE TABLE session_model_usage (
          session_id TEXT, model TEXT, billing_provider TEXT, billing_base_url TEXT,
          billing_mode TEXT, task TEXT, api_call_count INTEGER,
          input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER,
          cache_write_tokens INTEGER, reasoning_tokens INTEGER, estimated_cost_usd REAL,
          actual_cost_usd REAL, first_seen REAL, last_seen REAL
        );
        CREATE TABLE messages (
          id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT, tool_name TEXT,
          timestamp REAL, effect_disposition TEXT
        );
    """

    # default profile state.db
    sdb_def = sqlite3.connect(hermes_home / "state.db")
    sdb_def.executescript(schema)
    sdb_def.execute(
        "INSERT INTO sessions VALUES ('dup-1','','cli','','Alpha Dup','gpt-5','openai','','',?,?,?,'stop',4,2,1,10000,1000,0,0,0,'/work/alpha','','',0,0,'p_a')",
        (now_sec - 120, now_sec - 20, now_sec - 20),
    )
    sdb_def.execute(
        "INSERT INTO sessions VALUES ('only-in-alpha','','cli','','Alpha Root','gpt-5','openai','','',?,?,?,'stop',2,1,1,5000,500,0,0,0,'/work/alpha','','',0,0,'p_a')",
        (now_sec - 110, now_sec - 15, now_sec - 15),
    )
    # Valid SMU row for dup-1 + 0-token/0-call/0-cost ghost SMU row + LOCAL row with stale actual_cost_usd=9.99
    sdb_def.execute(
        "INSERT INTO session_model_usage VALUES ('dup-1','gpt-5','openai','','','',1,10000,1000,0,0,0,0,0,?,?)",
        (now_sec - 100, now_sec - 20),
    )
    sdb_def.execute(
        "INSERT INTO session_model_usage VALUES ('dup-1','gpt-5-mini','openai','','','ghost',0,0,0,0,0,0,0,0,?,?)",
        (now_sec - 90, now_sec - 80),
    )
    sdb_def.execute(
        "INSERT INTO session_model_usage VALUES ('dup-1','gpt-5','custom','http://127.0.0.1:11434/v1','','local',1,20000,5000,0,0,0,9.99,9.99,?,?)",
        (now_sec - 70, now_sec - 25),
    )
    sdb_def.execute(
        "INSERT INTO session_model_usage VALUES ('only-in-alpha','gpt-5','openai','','','',1,5000,500,0,0,0,0,0,?,?)",
        (now_sec - 105, now_sec - 15),
    )
    for tname in ("terminal", "read_file", "unknown_exotic_tool_abc"):
        sdb_def.execute(
            "INSERT INTO messages (session_id, tool_name, timestamp, effect_disposition) VALUES ('dup-1', ?, ?, 'allowed')",
            (tname, now_sec - 30),
        )
    sdb_def.commit()
    sdb_def.close()

    # research profile state.db with colliding 'dup-1' (project beta) + cross-profile child of 'only-in-alpha'
    prof_dir = hermes_home / "profiles" / "research"
    prof_dir.mkdir(parents=True, exist_ok=True)
    sdb_res = sqlite3.connect(prof_dir / "state.db")
    sdb_res.executescript(schema)
    sdb_res.execute(
        "INSERT INTO sessions VALUES ('dup-1','','cli','','Beta Dup','gpt-5','openai','','',?,?,?,'stop',2,0,1,8000,800,0,0,0,'/work/beta','','',0,0,'p_b')",
        (now_sec - 95, now_sec - 12, now_sec - 12),
    )
    sdb_res.execute(
        "INSERT INTO sessions VALUES ('child-of-a','only-in-alpha','subagent','','Child Inherit','gpt-5','openai','','',?,?,?,'stop',2,0,1,4000,400,0,0,0,'','','',0,0,'')",
        (now_sec - 85, now_sec - 10, now_sec - 10),
    )
    sdb_res.execute(
        "INSERT INTO session_model_usage VALUES ('dup-1','gpt-5','openai','','','',1,8000,800,0,0,0,0,0,?,?)",
        (now_sec - 90, now_sec - 12),
    )
    sdb_res.execute(
        "INSERT INTO session_model_usage VALUES ('child-of-a','gpt-5','openai','','','',1,4000,400,0,0,0,0,0,?,?)",
        (now_sec - 80, now_sec - 10),
    )
    sdb_res.commit()
    sdb_res.close()

    store = TelemetryStore(tmp_path / "data_v171", hermes_home=hermes_home)
    try:
        # Default (include_all_profiles=False) reads ONLY the active profile ('default' -> 3 real records)
        snap_default = store.reader.get_snapshot()
        assert len(snap_default["usageRecords"]) == 3
        assert {r["profile"] for r in snap_default["usageRecords"]} == {"default"}

        # Opt-in (include_all_profiles=True) aggregates across profiles
        snap = store.reader.get_snapshot(include_all_profiles=True)
        records = snap["usageRecords"]
        # Ghost 0-call/0-token SMU row must be filtered out (6 raw rows -> 5 real records)
        assert len(records) == 5
        assert all(not (r["apiCalls"] == 0 and r["tokens"] == 0 and r["costUsd"] == 0.0) for r in records)

        # LOCAL record must have $0.00 cost despite raw actual_cost_usd=9.99
        local_recs = [r for r in records if r["provider"] == "LOCAL"]
        assert len(local_recs) == 1
        assert local_recs[0]["costUsd"] == 0.0
        assert local_recs[0]["cacheSavingsUsd"] == 0.0

        # Cross-profile same-sid isolation & ancestor inheritance
        proj_by_prof_sid = {(r["profile"], r["sessionId"]): r["project"] for r in records}
        assert proj_by_prof_sid[("default", "dup-1")] == "alpha"
        assert proj_by_prof_sid[("research", "dup-1")] == "beta"
        assert proj_by_prof_sid[("research", "child-of-a")] == "alpha"

        # Bounded connector KPIs
        q = store.query({"range": "all"}, include_all_profiles=True)
        assert q["kpis"]["totalConnectors"] == 18
        assert q["kpis"]["activeApps"] == 3
        assert q["kpis"]["activeApps"] <= q["kpis"]["totalConnectors"]
    finally:
        store.close()


def test_v171_approval_safety_and_api_version_handshake(tmp_path: Path, monkeypatch):
    if str(PLUGIN_DIR) not in sys.path:
        sys.path.insert(0, str(PLUGIN_DIR))
    import pytest
    from dashboard.agent_monitor_core import API_VERSION, PLUGIN_VERSION, TelemetryStore

    plugin_manifest = _load_plugin_manifest()
    expected_version = plugin_manifest["version"]
    assert API_VERSION == 2
    assert PLUGIN_VERSION == expected_version

    hermes_home = tmp_path / "hermes_handshake"
    data_dir = tmp_path / "data_handshake"
    _create_synthetic_hermes_home(hermes_home)

    # 1. Store-level approval safety: invalid decision raises ValueError; timeout never approves
    store = TelemetryStore(data_dir, hermes_home=hermes_home)
    try:
        ask = store.runtime.create_approval({"status": "ASK", "title": "rm -rf /tmp/z", "model": "gpt-5", "provider": "OPENAI"})
        tid = ask["id"]
        with pytest.raises(ValueError):
            store.decide_approval(tid, "maybe")

        # Waiting past deadline returns 'timeout', never 'approve'
        waited = store.runtime.wait_for_approval(tid, timeout_ms=200, poll_interval=0.05)
        assert waited["decision"] == "timeout"

        # Expired TIMEOUT status also returns 'timeout' from wait_for_approval
        store.runtime.expire_approval(tid, outcome="escalate", note="expired")
        waited_after_expire = store.runtime.wait_for_approval(tid, timeout_ms=500, poll_interval=0.05)
        assert waited_after_expire["decision"] == "timeout"
    finally:
        store.close()

    # 2. HTTP-level handshake (apiVersion: 2 / pluginVersion) & 400 on invalid approval decision
    monkeypatch.setenv("HERMES_HOME", str(hermes_home))
    monkeypatch.setenv("AGENT_MONITOR_DATA_DIR", str(data_dir))
    monkeypatch.delenv("AGENT_MONITOR_URL", raising=False)

    api = _load_module("agent_monitor_v171_api_test", PLUGIN_DIR / "dashboard" / "plugin_api.py")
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

    async def _run():
        for ep, query in (
            ("/health", ""),
            ("/query", "range=all"),
            ("/live-pulse", ""),
            ("/settings", ""),
        ):
            code, data = await _call("GET", ep, query)
            assert code == 200, f"{ep} returned {code}: {data}"
            assert data.get("apiVersion") == 2, f"{ep} missing apiVersion=2"
            assert data.get("pluginVersion") == expected_version, f"{ep} pluginVersion mismatch: {data.get('pluginVersion')}"

        code, put_res = await _call("PUT", "/settings", body=json.dumps({"approval_mode": "observe"}).encode("utf-8"))
        assert code == 200
        assert put_res.get("apiVersion") == 2
        assert put_res.get("pluginVersion") == expected_version

        # Invalid approval decision returns HTTP 400
        code, bad_dec = await _call(
            "POST",
            "/approvals/nonexistent-task/decision",
            body=json.dumps({"decision": "auto_yes"}).encode("utf-8"),
        )
        assert code == 400
        assert bad_dec.get("ok") is False

    asyncio.run(_run())


def test_hot_reload_digest_module_tracking_and_same_second_meta(tmp_path: Path):
    import os
    import re
    import shutil
    import pytest

    plugins_revision = pytest.importorskip("hermes_cli.plugins_revision")
    remount_mod = pytest.importorskip("hermes_cli.web_server_plugin_remount")
    source_digest = plugins_revision.source_digest
    api_module_names = remount_mod.api_module_names

    pdir = tmp_path / "agent_monitor_hot"
    shutil.copytree(PLUGIN_DIR, pdir, ignore=shutil.ignore_patterns("__pycache__", "*.pyc", "tests"))
    dash = pdir / "dashboard"
    mod_name = "hermes_dashboard_plugin_am_hot_test"

    def _mount():
        spec = importlib.util.spec_from_file_location(mod_name, dash / "plugin_api.py")
        assert spec and spec.loader
        mod = importlib.util.module_from_spec(spec)
        sys.modules[mod_name] = mod
        spec.loader.exec_module(mod)
        return mod

    def _evict():
        for name in api_module_names("am_hot_test", dash):
            sys.modules.pop(name, None)

    saved_core_modules = {
        k: sys.modules.pop(k)
        for k in list(sys.modules)
        if k == "agent_monitor_core" or k.startswith("agent_monitor_core.")
    }

    try:
        m1 = _mount()
        tracked = api_module_names("am_hot_test", dash)
        assert mod_name in tracked
        assert f"{mod_name}_core" in tracked
        assert len(tracked) >= 10
        assert not any(k == "agent_monitor_core" or k.startswith("agent_monitor_core.") for k in sys.modules)

        d1 = source_digest(dash)
        u1, b1 = m1.SERVER_UI_BUILD, m1.BACKEND_BUILD
        assert re.fullmatch(r"[0-9a-f]{12}", u1)
        assert re.fullmatch(r"[0-9a-f]{12}", b1)

        # Same-second, fixed-size _build_meta.py update must bypass .pyc caching and update SERVER_UI_BUILD only
        meta_path = dash / "_build_meta.py"
        st_before = meta_path.stat()
        new_ui_build = "000000000000" if u1 != "000000000000" else "ffffffffffff"
        meta_path.write_text(meta_path.read_text(encoding="utf-8").replace(u1, new_ui_build, 1), encoding="utf-8")
        os.utime(meta_path, (st_before.st_atime, st_before.st_mtime))
        assert meta_path.stat().st_size == st_before.st_size

        _evict()
        m2 = _mount()
        d2 = source_digest(dash)
        assert d2 != d1
        assert m2.SERVER_UI_BUILD == new_ui_build
        assert m2.BACKEND_BUILD == b1

        # Core edit under dashboard/agent_monitor_core updates BACKEND_BUILD & source_digest without changing SERVER_UI_BUILD
        paths_py = dash / "agent_monitor_core" / "paths.py"
        paths_py.write_text(paths_py.read_text(encoding="utf-8") + "\n# hot reload test\n", encoding="utf-8")
        _evict()
        m3 = _mount()
        assert source_digest(dash) != d2
        assert m3.BACKEND_BUILD != b1
        assert m3.SERVER_UI_BUILD == new_ui_build
    finally:
        _evict()
        sys.modules.update(saved_core_modules)


def test_hot_reload_rollback_on_syntax_error(tmp_path: Path):
    import shutil
    import pytest

    pdir = tmp_path / "agent_monitor_rollback"
    shutil.copytree(PLUGIN_DIR, pdir, ignore=shutil.ignore_patterns("__pycache__", "*.pyc", "tests"))
    dash = pdir / "dashboard"

    # Mount a healthy baseline first
    good_name = "hermes_dashboard_plugin_am_rb_good"
    spec_good = importlib.util.spec_from_file_location(good_name, dash / "plugin_api.py")
    assert spec_good and spec_good.loader
    good_mod = importlib.util.module_from_spec(spec_good)
    sys.modules[good_name] = good_mod
    spec_good.loader.exec_module(good_mod)

    # Inject SyntaxError into core and attempt staged load under a new name
    (dash / "agent_monitor_core" / "paths.py").write_text("def broken(:\n", encoding="utf-8")
    bad_name = "hermes_dashboard_plugin_am_rb_bad"
    try:
        spec_bad = importlib.util.spec_from_file_location(bad_name, dash / "plugin_api.py")
        assert spec_bad and spec_bad.loader
        bad_mod = importlib.util.module_from_spec(spec_bad)
        sys.modules[bad_name] = bad_mod
        with pytest.raises(SyntaxError):
            spec_bad.loader.exec_module(bad_mod)
        # Failed staged load must not leave leaked core submodules behind
        assert not any(k == f"{bad_name}_core" or k.startswith(f"{bad_name}_core.") for k in sys.modules)
        # Healthy module remains completely functional
        assert good_mod.API_VERSION == 2
    finally:
        for k in list(sys.modules):
            if k.startswith(good_name) or k.startswith(bad_name):
                sys.modules.pop(k, None)


def test_on_unload_teardown_and_inflight_gate_survival(tmp_path: Path):
    data_dir = tmp_path / "unload_data"
    mod = _load_module("agent_monitor_unload_test", PLUGIN_DIR / "__init__.py")
    unload_cbs: list = []

    class DummyCtx:
        def register_hook(self, name: str, fn):
            assert callable(fn)

        def on_unload(self, cb):
            unload_cbs.append(cb)

    mod.register(DummyCtx())
    assert len(unload_cbs) == 1

    # Start background writer and verify clean thread shutdown on unload
    mod._emit("trace", {"id": "t-unload-1", "action": "done", "message": "ok"})
    time.sleep(0.05)

    # Hold an in-flight runtime store (simulating 26s gate wait_for_approval) across teardown
    gate_started = threading.Event()
    release_gate = threading.Event()
    gate_result: dict = {}

    def _inflight_gate():
        with mod._use_runtime_store({"data_dir": str(data_dir)}) as rt:
            ask = rt.create_approval({"status": "ASK", "title": "rm -rf /tmp/gate", "model": "gpt-5", "provider": "OPENAI"})
            gate_result["tid"] = ask["id"]
            gate_started.set()
            release_gate.wait(timeout=3.0)
            gate_result["out"] = rt.wait_for_approval(ask["id"], timeout_ms=2000, poll_interval=0.05)

    t = threading.Thread(target=_inflight_gate)
    t.start()
    assert gate_started.wait(timeout=3.0)

    # Unload while gate approval is still in-flight
    unload_cbs[0]()
    assert mod._unloaded is True
    assert mod._runtime_holder is None

    # Approve via a separate store connection; in-flight waiter must still complete cleanly
    from dashboard.agent_monitor_core.runtime_state import RuntimeStateStore

    other = RuntimeStateStore(str(data_dir))
    try:
        other.decide_approval(gate_result["tid"], "approve", "ok")
    finally:
        other.close()

    release_gate.set()
    t.join(timeout=3.0)
    assert gate_result["out"]["decision"] == "approve"

    # Post-unload temporary store must close deterministically and not repopulate global holder
    h = mod._acquire_runtime_holder({"data_dir": str(data_dir)})
    assert h.retired is True and mod._runtime_holder is None
    mod._release_runtime_holder(h)
    assert h.closed is True

    # No lingering writer thread from this module
    alive_writers = [th for th in threading.enumerate() if th.name == "agent-monitor-writer" and th.is_alive()]
    assert len(alive_writers) == 0


def test_runtime_meta_endpoints_match_build_meta(tmp_path: Path, monkeypatch):
    import ast
    import re

    hermes_home = tmp_path / "hermes_meta"
    data_dir = tmp_path / "data_meta"
    _create_synthetic_hermes_home(hermes_home)
    monkeypatch.setenv("HERMES_HOME", str(hermes_home))
    monkeypatch.setenv("AGENT_MONITOR_DATA_DIR", str(data_dir))
    monkeypatch.delenv("AGENT_MONITOR_URL", raising=False)

    meta_tree = ast.parse((PLUGIN_DIR / "dashboard" / "_build_meta.py").read_text(encoding="utf-8"))
    meta_vals = {
        n.targets[0].id: ast.literal_eval(n.value)
        for n in meta_tree.body
        if isinstance(n, ast.Assign) and len(n.targets) == 1 and isinstance(n.targets[0], ast.Name)
    }
    expected_ver = meta_vals["PLUGIN_VERSION"]
    expected_ui_build = meta_vals["SERVER_UI_BUILD"]
    assert re.fullmatch(r"[0-9a-f]{12}", expected_ui_build)

    api = _load_module("hermes_dashboard_plugin_meta_ep_test", PLUGIN_DIR / "dashboard" / "plugin_api.py")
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

    async def _run():
        checks = [
            ("GET", "/health", "", b""),
            ("GET", "/live-pulse", "", b""),
            ("GET", "/query", "range=all", b""),
            ("GET", "/settings", "", b""),
            ("PUT", "/settings", "", json.dumps({"approval_mode": "observe"}).encode("utf-8")),
        ]
        for method, ep, qs, body in checks:
            code, data = await _call(method, ep, qs, body)
            assert code == 200, f"{method} {ep} failed: {code} {data}"
            assert data["pluginVersion"] == expected_ver
            assert data["apiVersion"] == 2
            assert re.fullmatch(r"[0-9a-f]{12}", data["backendBuild"])
            assert data["serverUiBuild"] == expected_ui_build
            assert isinstance(data["loadedAt"], int) and data["loadedAt"] > 0

    try:
        asyncio.run(_run())
    finally:
        for k in list(sys.modules):
            if k.startswith("hermes_dashboard_plugin_meta_ep_test"):
                sys.modules.pop(k, None)


def test_v182_two_profiles_on_one_gateway_isolation(tmp_path: Path, monkeypatch):
    """Two profiles sharing one gateway isolate settings, audit logs, and approvals via get_hermes_home()."""
    import contextvars
    import types

    launch_home = tmp_path / ".hermes"
    alpha_home = launch_home / "profiles" / "alpha"
    beta_home = launch_home / "profiles" / "beta"
    _create_synthetic_hermes_home(alpha_home)
    _create_synthetic_hermes_home(beta_home)
    launch_home.mkdir(parents=True, exist_ok=True)

    monkeypatch.setenv("HERMES_HOME", str(launch_home))
    monkeypatch.delenv("AGENT_MONITOR_DATA_DIR", raising=False)
    monkeypatch.delenv("AGENT_MONITOR_APPROVAL_MODE", raising=False)

    cv_home: contextvars.ContextVar[Path] = contextvars.ContextVar("pub_gw_home", default=launch_home)
    fake_hc = types.ModuleType("hermes_constants")
    fake_hc.get_hermes_home = lambda: cv_home.get()  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "hermes_constants", fake_hc)

    api = _load_module("hermes_dashboard_plugin_two_prof_gw_test", PLUGIN_DIR / "dashboard" / "plugin_api.py")
    hooks = _load_module("hermes_hooks_two_prof_gw_test", PLUGIN_DIR / "__init__.py")
    app = FastAPI()

    @app.middleware("http")
    async def _bind_profile(request, call_next):
        prof = request.headers.get("x-prof", "default")
        target = alpha_home if prof == "alpha" else beta_home if prof == "beta" else launch_home
        tok = cv_home.set(target)
        try:
            return await call_next(request)
        finally:
            cv_home.reset(tok)

    app.include_router(api.router)

    class _DummyCtx:
        def register_hook(self, name, fn):
            pass

        def on_unload(self, cb):
            pass

        def get_config(self, key, default=None):
            return default

    hooks.register(_DummyCtx())

    async def _call(method: str, path: str, prof: str, body: bytes = b"") -> tuple[int, dict]:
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
            "query_string": b"",
            "headers": [
                (b"content-type", b"application/json"),
                (b"x-prof", prof.encode("utf-8")),
            ],
            "client": ("127.0.0.1", 12345),
            "server": ("127.0.0.1", 9119),
        }
        await app(scope, receive, send)
        raw = b"".join(chunks).decode("utf-8")
        return status_holder[0], json.loads(raw) if raw else {}

    async def _run():
        # Alpha sets block mode; beta remains observe
        code, set_a = await _call("PUT", "/settings", "alpha", json.dumps({"approval_mode": "block"}).encode("utf-8"))
        assert code == 200 and set_a["config"]["approval_mode"] == "block"
        code, set_b = await _call("GET", "/settings", "beta")
        assert code == 200 and set_b["config"]["approval_mode"] == "observe"

        # Hooks under alpha block and log ONLY to alpha; hooks under beta observe and log ONLY to beta
        tok_a = cv_home.set(alpha_home)
        try:
            res_a = hooks._pre_tool_call(tool_name="bash", args={"command": "rm -rf /tmp/a-gw"}, session_id="s1")
            assert isinstance(res_a, dict) and res_a["action"] == "block"
        finally:
            cv_home.reset(tok_a)

        tok_b = cv_home.set(beta_home)
        try:
            res_b = hooks._pre_tool_call(tool_name="bash", args={"command": "rm -rf /tmp/b-gw"}, session_id="s1")
            assert res_b is None
        finally:
            cv_home.reset(tok_b)

        if hooks._worker_queue is not None:
            hooks._worker_queue.join()

        assert not (launch_home / "agent-monitor").exists()
        code, ha = await _call("GET", "/health", "alpha")
        code2, hb = await _call("GET", "/health", "beta")
        assert code == 200 and ha["activeProfile"] == "alpha"
        assert code2 == 200 and hb["activeProfile"] == "beta"

    try:
        asyncio.run(_run())
    finally:
        hooks._teardown()
        api.shutdown()
        for k in list(sys.modules):
            if k.startswith(("hermes_dashboard_plugin_two_prof_gw_test", "hermes_hooks_two_prof_gw_test")):
                sys.modules.pop(k, None)


def test_v184_gate_fallback_exact_preview_rule_key_and_invalid_input(tmp_path: Path, monkeypatch):
    """Gate-mode fallbacks must show the full safe preview with an exact-action rule_key,
    or decline fail-closed on empty, oversized, control/bidi, or malformed shell inputs."""
    import re

    monkeypatch.setenv("AGENT_MONITOR_DATA_DIR", str(tmp_path))
    monkeypatch.delenv("AGENT_MONITOR_APPROVAL_MODE", raising=False)

    hooks = _load_module("hermes_hooks_v184_fallback_test", PLUGIN_DIR / "__init__.py")
    if str(PLUGIN_DIR / "dashboard") not in sys.path:
        sys.path.insert(0, str(PLUGIN_DIR / "dashboard"))
    from agent_monitor_core.config import save_user_settings

    class _DummyCtx:
        def register_hook(self, name, fn):
            pass

        def on_unload(self, cb):
            pass

        def get_config(self, key, default=None):
            return default

    save_user_settings({"approval_mode": "gate", "on_timeout": "escalate", "approval_timeout_ms": 2000}, data_dir=tmp_path)
    hooks.register(_DummyCtx())
    try:
        long_cmd = "echo '" + ("safe-prefix-" * 10) + "'\nrm -rf /tmp/v184-exact-tail"

        # 1. Timeout escalation: full verbatim command + exact-action SHA-256 rule_key
        monkeypatch.setattr(
            hooks.RuntimeStateStore,
            "wait_for_approval",
            lambda self, task_id, timeout_ms=2000, poll_interval=0.2: {
                "taskId": task_id,
                "decision": "timeout",
                "resolvedAt": int(time.time() * 1000),
            },
        )
        res_t1 = hooks._pre_tool_call(tool_name="terminal", args={"command": long_cmd}, session_id="s1")
        assert isinstance(res_t1, dict) and res_t1["action"] == "approve"
        assert long_cmd in res_t1["message"] and "…" not in res_t1["message"]
        assert re.fullmatch(r"agent-monitor:terminal:[0-9a-f]{24}", res_t1.get("rule_key", ""))

        res_t2 = hooks._pre_tool_call(tool_name="terminal", args={"command": long_cmd + " --v2"}, session_id="s1")
        assert isinstance(res_t2, dict) and res_t2["action"] == "approve"
        assert res_t2["rule_key"] != res_t1["rule_key"]

        # 2. Store unavailable: full verbatim command + exact-action rule_key
        orig_write = hooks._write_runtime
        monkeypatch.setattr(hooks, "_write_runtime", lambda *a, **kw: None)
        try:
            res_u = hooks._pre_tool_call(tool_name="terminal", args={"command": long_cmd}, session_id="s1")
        finally:
            monkeypatch.setattr(hooks, "_write_runtime", orig_write)
        assert isinstance(res_u, dict) and res_u["action"] == "approve"
        assert long_cmd in res_u["message"]
        assert res_u["rule_key"] == res_t1["rule_key"]

        # 3. Oversized, control/CR/C1/bidi, empty, and malformed inputs decline fail-closed (action == "block")
        huge_cmd = ("echo ok && " * 1600) + "rm -rf /tmp/huge"
        for bad_args in (
            {"command": huge_cmd},
            {"command": "echo hi\x1b[2J && rm -rf /tmp/esc"},
            {"command": "echo safe\rrm -rf /tmp/cr"},
            {"command": "echo \u202e && rm -rf /tmp/bidi"},
            {"command": ""},
            {"command": "   "},
            {"command": {"nested": "rm -rf /"}},
            {"argv": ["rm", "-rf", {"bad": 1}]},
            {},
        ):
            res_b = hooks._pre_tool_call(tool_name="terminal", args=bad_args, session_id="s1")
            assert isinstance(res_b, dict) and res_b["action"] == "block", f"Expected block for {bad_args!r}"
            assert "rule_key" not in res_b
    finally:
        hooks._teardown()
        for k in list(sys.modules):
            if k.startswith("hermes_hooks_v184_fallback_test"):
                sys.modules.pop(k, None)
