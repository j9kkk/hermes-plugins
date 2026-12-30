"""Contract and security tests for dashboard/plugin_api.py via FastAPI TestClient."""
from __future__ import annotations

import importlib.util
import json
import sqlite3
import sys
import time
from pathlib import Path
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

PLUGIN_DASHBOARD_DIR = Path(__file__).resolve().parent.parent / "dashboard"


def _load_api_module(mod_name: str) -> Any:
    spec = importlib.util.spec_from_file_location(mod_name, PLUGIN_DASHBOARD_DIR / "plugin_api.py")
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    sys.modules[mod_name] = mod
    spec.loader.exec_module(mod)
    return mod


def _seed_minimal_state_db(hermes_home: Path) -> None:
    db_path = hermes_home / "state.db"
    conn = sqlite3.connect(str(db_path))
    now_sec = time.time()
    conn.executescript(
        """
        CREATE TABLE sessions (
            id TEXT PRIMARY KEY,
            source TEXT,
            model TEXT,
            title TEXT,
            started_at REAL,
            ended_at REAL,
            message_count INTEGER,
            tool_call_count INTEGER,
            input_tokens INTEGER,
            output_tokens INTEGER,
            cache_read_tokens INTEGER,
            cache_write_tokens INTEGER,
            reasoning_tokens INTEGER,
            estimated_cost_usd REAL,
            actual_cost_usd REAL,
            billing_provider TEXT,
            billing_base_url TEXT,
            billing_mode TEXT,
            cwd TEXT,
            project_id TEXT,
            parent_session_id TEXT
        );
        CREATE TABLE session_model_usage (
            session_id TEXT,
            model TEXT,
            billing_provider TEXT,
            billing_base_url TEXT,
            billing_mode TEXT,
            call_kind TEXT,
            call_count INTEGER,
            input_tokens INTEGER,
            output_tokens INTEGER,
            cache_read_tokens INTEGER,
            cache_write_tokens INTEGER,
            reasoning_tokens INTEGER,
            estimated_cost_usd REAL,
            actual_cost_usd REAL,
            last_used_at REAL
        );
        """
    )
    for i in range(3):
        sid = f"sess-api-{i}"
        conn.execute(
            """
            INSERT INTO sessions VALUES (
              ?, 'cli', 'deepseek-v3', ?, ?, ?, 4, 1, 1000, 200, 1000, 0, 0,
              0.001, 0.0, 'deepseek', 'https://api.deepseek.com', 'api', '/tmp/proj', '', ''
            )
            """,
            (sid, f"Session {i}", now_sec - 60, now_sec - 10),
        )
        conn.execute(
            """
            INSERT INTO session_model_usage VALUES (
              ?, 'deepseek-v3', 'deepseek', 'https://api.deepseek.com', 'api', 'main',
              2, 1000, 200, 1000, 0, 0, 0.001, 0.0, ?
            )
            """,
            (sid, now_sec - 10),
        )
    conn.commit()
    conn.close()


@pytest.fixture()
def api_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> tuple[Any, TestClient, Path]:
    hermes_home = tmp_path / "hermes"
    data_dir = tmp_path / "data"
    hermes_home.mkdir()
    data_dir.mkdir()
    _seed_minimal_state_db(hermes_home)

    monkeypatch.setenv("HERMES_HOME", str(hermes_home))
    monkeypatch.setenv("AGENT_MONITOR_DATA_DIR", str(data_dir))
    monkeypatch.delenv("AGENT_MONITOR_APPROVAL_MODE", raising=False)

    mod_name = f"plugin_api_contract_{tmp_path.name}"
    api_mod = _load_api_module(mod_name)
    app = FastAPI()
    app.include_router(api_mod.router)
    client = TestClient(app)
    try:
        yield api_mod, client, data_dir
    finally:
        api_mod.shutdown()
        for k in list(sys.modules):
            if k == mod_name or k.startswith(f"{mod_name}_core"):
                sys.modules.pop(k, None)


def test_mutating_endpoints_enforce_json_content_type_415_and_size_limit_413(api_env: tuple[Any, TestClient, Path]) -> None:
    _, client, _ = api_env

    # All 6 mutating endpoints reject text/plain (CSRF simple-request defense) with 415
    assert client.put("/settings", content="{}", headers={"Content-Type": "text/plain"}).status_code == 415
    assert client.put("/pricing", content="{}", headers={"Content-Type": "text/plain"}).status_code == 415
    assert client.post("/pricing/sync/fx", content="{}", headers={"Content-Type": "text/plain"}).status_code == 415
    assert client.post("/pricing/sync/catalog", content="{}", headers={"Content-Type": "text/plain"}).status_code == 415
    assert client.post("/approvals/ask-1/decision", content="{}", headers={"Content-Type": "text/plain"}).status_code == 415
    assert client.post("/admin/import/hermes", content="{}", headers={"Content-Type": "text/plain"}).status_code == 415

    # Empty body WITH application/json succeeds on /admin/import/hermes
    ok_imp = client.post("/admin/import/hermes", content=b"", headers={"Content-Type": "application/json"})
    assert ok_imp.status_code == 200

    # Oversized >2 MiB body rejected with 413
    big = json.dumps({"note": "x" * (2 * 1024 * 1024 + 128)})
    r413 = client.put("/settings", content=big, headers={"Content-Type": "application/json"})
    assert r413.status_code == 413


def test_strict_booleans_and_path_note_validation_and_sanitized_errors(
    api_env: tuple[Any, TestClient, Path], monkeypatch: pytest.MonkeyPatch
) -> None:
    api_mod, client, _ = api_env

    # Strict bool rejects string "false" / "0"
    assert client.post("/pricing/sync/fx", json={"apply": "false"}).status_code == 400
    assert client.post("/pricing/sync/catalog", json={"source": "models_dev", "apply": "0"}).status_code == 400
    assert client.post("/pricing/sync/catalog", json={"source": "models_dev", "overwriteLocked": "true"}).status_code == 400

    # Control chars / excessive length on path IDs and note rejected with 400
    assert client.get(f"/sessions/{'a' * 260}").status_code == 400
    assert client.post("/approvals/ask-1/decision", json={"decision": "approve", "note": "bad\nline"}).status_code == 400
    assert client.post("/approvals/ask-1/decision", json={"decision": "approve", "note": "x" * 505}).status_code == 400

    # Removed hermes_cache source is rejected with 400 without leaking host paths
    r400 = client.post("/pricing/sync/catalog", json={"source": "hermes_cache", "apply": False})
    assert r400.status_code == 400
    assert "/hermes" not in r400.json()["error"]

    # Unexpected internal error returns sanitized 500 without traceback/path leakage
    def _boom(*args: Any, **kwargs: Any) -> Any:
        raise RuntimeError("/secret/internal/path/boom")

    store, _ = api_mod._get_store()
    monkeypatch.setattr(store, "get_facets", _boom)
    r500 = client.get("/facets")
    assert r500.status_code == 500
    assert r500.json() == {"ok": False, "error": "Internal server error"}


def test_split_build_meta_settings_shape_conflict_409_pagination_and_shutdown(
    api_env: tuple[Any, TestClient, Path]
) -> None:
    api_mod, client, _ = api_env

    # Contract C1: split build metadata on /health, /query, /live-pulse, /settings
    for ep in ("/health", "/query", "/live-pulse?tzOffsetMin=-480", "/settings"):
        resp = client.get(ep)
        assert resp.status_code == 200, (ep, resp.text)
        data = resp.json()
        assert "serverUiBuild" in data
        assert "serverDesktopUiBuild" in data
        assert "serverWebUiBuild" in data
        assert data["serverUiBuild"] == data["serverDesktopUiBuild"]

    # Contract C5: GET /settings and PUT /settings return consistent config.data_dir & settingsPath
    g_set = client.get("/settings").json()
    p_set = client.put("/settings", json={"show_session_badges": False}).json()
    assert g_set["config"]["data_dir"] == p_set["config"]["data_dir"]
    assert p_set["config"]["show_session_badges"] is False
    assert "settingsPath" in p_set

    # Contract C3: Approval 409 Conflict on second decision + 400 on native mirror + 404 on other profile
    store, _ = api_mod._get_store()
    store.runtime.create_approval({"id": "ask-conflict", "kind": "gate", "command": "rm -rf /tmp/c", "title": "rm -rf /tmp/c"})
    r1 = client.post("/approvals/ask-conflict/decision", json={"decision": "deny", "note": "first"})
    assert r1.status_code == 200 and r1.json()["task"]["status"] == "LOCK"
    r2 = client.post("/approvals/ask-conflict/decision", json={"decision": "approve", "note": "second"})
    assert r2.status_code == 409
    body2 = r2.json()
    assert body2["ok"] is False and body2["alreadyResolved"] is True
    assert body2["task"]["status"] == "LOCK"

    # Native mirror is strictly notification-only -> HTTP 400
    store.runtime.create_approval(
        {"id": "ask-mirror", "kind": "native_mirror", "command": "rm -rf /tmp/m", "title": "rm -rf /tmp/m"}
    )
    r_mir = client.post("/approvals/ask-mirror/decision", json={"decision": "approve"})
    assert r_mir.status_code == 400
    assert r_mir.json()["readOnlyMirror"] is True

    # Approval owned by another profile is invisible/non-decidable -> HTTP 404
    store.runtime.create_approval(
        {"id": "ask-other-prof", "kind": "gate", "profile": "other-prof", "command": "rm -rf /tmp/o", "title": "rm -rf /tmp/o"}
    )
    r_other = client.post("/approvals/ask-other-prof/decision", json={"decision": "approve"})
    assert r_other.status_code == 404

    # /health reports activeProfile & default includeAllProfiles=False; PUT /settings toggles opt-in immediately
    h1 = client.get("/health").json()
    assert h1["activeProfile"] == "default"
    assert h1["includeAllProfiles"] is False
    p_opt = client.put("/settings", json={"include_all_profiles": True}).json()
    assert p_opt["config"]["include_all_profiles"] is True
    assert p_opt["diagnostics"]["includeAllProfiles"] is True
    assert client.get("/health").json()["includeAllProfiles"] is True

    # Contract C2: /costs/sessions pagination forwards limit & offset and returns hasMore
    pg1 = client.get("/costs/sessions?limit=2&offset=0").json()
    assert pg1["total"] == 3 and len(pg1["sessions"]) == 2 and pg1["hasMore"] is True
    pg2 = client.get("/costs/sessions?limit=2&offset=2").json()
    assert pg2["total"] == 3 and len(pg2["sessions"]) == 1 and pg2["hasMore"] is False

    # Contract: /sessions/{id} forwards optional filter params (scope='filtered' + allTime + totalConnectorCalls)
    # Supports primary `sessionProfile` (avoids Hermes gateway-reserved `?profile=`) and legacy `profile` fallback
    first_sid = pg1["sessions"][0]["sessionId"]
    det_all = client.get(f"/sessions/{first_sid}?sessionProfile=hermes:default").json()
    assert det_all["scope"] == "all"
    assert "totalConnectorCalls" in det_all
    det_scoped = client.get(f"/sessions/{first_sid}?sessionProfile=hermes:default&range=24h").json()
    assert det_scoped["scope"] == "filtered"
    assert "allTime" in det_scoped
    assert det_scoped["totalApiCalls"] == det_all["totalApiCalls"]
    det_legacy = client.get(f"/sessions/{first_sid}?profile=hermes:default").json()
    assert det_legacy["scope"] == "all" and det_legacy["totalApiCalls"] == det_all["totalApiCalls"]

    # Non-mutating /query: cached dict inside store._hud_cache does not contain response-injected approvalMode
    q1 = client.get("/query").json()
    assert "approvalMode" in q1
    for cached in store._hud_cache.values():
        assert "approvalMode" not in cached

    # Explicit shutdown() closes store & resets globals cleanly
    api_mod.shutdown()
    assert api_mod._store_instance is None
    assert api_mod._cfg_cache_val is None


def test_two_profiles_on_one_gateway_api_isolation(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """One FastAPI gateway router serving two profiles via context-local get_hermes_home()
    must isolate settings, analytics, and approval decisions even while process HERMES_HOME stays on launch."""
    import contextvars
    import types

    launch_home = tmp_path / ".hermes"
    alpha_home = launch_home / "profiles" / "alpha"
    beta_home = launch_home / "profiles" / "beta"
    for d in (launch_home, alpha_home, beta_home):
        d.mkdir(parents=True, exist_ok=True)

    _seed_minimal_state_db(alpha_home)
    _seed_minimal_state_db(beta_home)

    # Distinct session marker per profile so analytics responses are distinguishable
    for pdir, sid, title in ((alpha_home, "only-alpha-s", "Alpha Secret"), (beta_home, "only-beta-s", "Beta Secret")):
        conn = sqlite3.connect(str(pdir / "state.db"))
        now_sec = time.time()
        conn.execute(
            """
            INSERT INTO sessions VALUES (
              ?, 'cli', 'deepseek-v3', ?, ?, ?, 2, 1, 500, 100, 0, 0, 0,
              0.001, 0.0, 'deepseek', 'https://api.deepseek.com', 'api', '/tmp/proj', '', ''
            )
            """,
            (sid, title, now_sec - 30, now_sec - 5),
        )
        conn.commit()
        conn.close()

    monkeypatch.setenv("HERMES_HOME", str(launch_home))
    monkeypatch.delenv("AGENT_MONITOR_DATA_DIR", raising=False)
    monkeypatch.delenv("AGENT_MONITOR_APPROVAL_MODE", raising=False)

    cv_home: contextvars.ContextVar[Path] = contextvars.ContextVar("gw_api_home", default=launch_home)
    fake_hc = types.ModuleType("hermes_constants")
    fake_hc.get_hermes_home = lambda: cv_home.get()  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "hermes_constants", fake_hc)

    mod_name = f"plugin_api_gw_{tmp_path.name}"
    api_mod = _load_api_module(mod_name)
    app = FastAPI()

    # Simulate Hermes gateway binding context-local get_hermes_home() per incoming HTTP request
    @app.middleware("http")
    async def _bind_profile_middleware(request: Any, call_next: Any) -> Any:
        prof = request.headers.get("x-test-profile", "default")
        target = alpha_home if prof == "alpha" else beta_home if prof == "beta" else launch_home
        tok = cv_home.set(target)
        try:
            return await call_next(request)
        finally:
            cv_home.reset(tok)

    app.include_router(api_mod.router)
    client = TestClient(app)
    try:
        # 1. /health resolves active profile per request without mutating process HERMES_HOME
        ha = client.get("/health", headers={"x-test-profile": "alpha"}).json()
        hb = client.get("/health", headers={"x-test-profile": "beta"}).json()
        assert ha["activeProfile"] == "alpha"
        assert hb["activeProfile"] == "beta"
        assert ha["dbPath"] == str(alpha_home / "agent-monitor" / "runtime.db")
        assert hb["dbPath"] == str(beta_home / "agent-monitor" / "runtime.db")

        # 2. Settings isolation: alpha switches to block, beta stays observe
        pa = client.put("/settings", json={"approval_mode": "block"}, headers={"x-test-profile": "alpha"})
        assert pa.status_code == 200 and pa.json()["config"]["approval_mode"] == "block"
        gb = client.get("/settings", headers={"x-test-profile": "beta"}).json()
        assert gb["config"]["approval_mode"] == "observe"
        assert gb["settingsPath"] == str(beta_home / "agent-monitor" / "settings.json")

        # 3. Analytics isolation: alpha sees only-alpha-s, beta sees only-beta-s
        sa = {s["sessionId"] for s in client.get("/costs/sessions?limit=20", headers={"x-test-profile": "alpha"}).json()["sessions"]}
        sb = {s["sessionId"] for s in client.get("/costs/sessions?limit=20", headers={"x-test-profile": "beta"}).json()["sessions"]}
        assert "only-alpha-s" in sa and "only-beta-s" not in sa
        assert "only-beta-s" in sb and "only-alpha-s" not in sb

        # 4. Approval decision isolation: approval created in alpha's runtime.db is invisible & non-decidable from beta
        tok_a = cv_home.set(alpha_home)
        try:
            store_a, _ = api_mod._get_store()
            store_a.runtime.create_approval(
                {
                    "id": "ask-alpha-gw",
                    "kind": "gate",
                    "profile": "alpha",
                    "agent": "hermes:alpha",
                    "command": "rm -rf /tmp/alpha-gw",
                    "title": "rm -rf /tmp/alpha-gw",
                }
            )
        finally:
            cv_home.reset(tok_a)

        lp_b = client.get("/live-pulse", headers={"x-test-profile": "beta"}).json()
        assert lp_b["activeProfile"] == "beta"
        assert lp_b["pendingApprovals"] == []
        assert client.post("/approvals/ask-alpha-gw/decision", json={"decision": "approve"}, headers={"x-test-profile": "beta"}).status_code == 404

        lp_a = client.get("/live-pulse", headers={"x-test-profile": "alpha"}).json()
        assert lp_a["activeProfile"] == "alpha"
        assert [p["id"] for p in lp_a["pendingApprovals"]] == ["ask-alpha-gw"]
        dec_a = client.post("/approvals/ask-alpha-gw/decision", json={"decision": "deny"}, headers={"x-test-profile": "alpha"})
        assert dec_a.status_code == 200 and dec_a.json()["task"]["status"] == "LOCK"

        # Launch profile's agent-monitor store was never touched
        assert not (launch_home / "agent-monitor").exists()
    finally:
        api_mod.shutdown()
        for k in list(sys.modules):
            if k == mod_name or k.startswith(f"{mod_name}_core"):
                sys.modules.pop(k, None)
