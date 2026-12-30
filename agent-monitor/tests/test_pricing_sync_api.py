"""Unit & API tests for pricing_sync.py (online sources + SSRF + Diff) & FastAPI endpoints."""
from __future__ import annotations

import json
import sqlite3
import sys
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

PLUGIN_ROOT = Path(__file__).resolve().parent.parent
if str(PLUGIN_ROOT) not in sys.path:
    sys.path.insert(0, str(PLUGIN_ROOT))

from dashboard.agent_monitor_core.pricing import PricingEngine  # noqa: E402
from dashboard.agent_monitor_core.pricing_sync import (  # noqa: E402
    VALID_CATALOG_SOURCES,
    SyncValidationError,
    clear_preview_cache,
    compute_catalog_diff,
    fetch_catalog_source,
    fetch_live_fx,
    parse_custom_catalog_payload,
    parse_litellm_payload,
    parse_models_dev_payload,
    parse_openrouter_payload,
    validate_public_https_url,
)


def _sample_models_dev_catalog() -> dict[str, dict[str, object]]:
    return parse_models_dev_payload(
        {
            "deepseek": {
                "name": "DeepSeek",
                "models": {
                    "deepseek-v3": {
                        "name": "DeepSeek V3",
                        "cost": {"input": 0.25, "output": 0.38, "cache_read": 0.025, "cache_write": 0.25},
                    },
                },
            },
            "openai": {
                "name": "OpenAI",
                "models": {
                    "gpt-6.2-cyber": {
                        "name": "GPT-6.2 Cyber",
                        "cost": {"input": 40.0, "output": 200.0, "cache_read": 2.0, "cache_write": 50.0},
                    },
                },
            },
        }
    )


def _create_minimal_state_db(hermes_home: Path) -> None:
    db_path = hermes_home / "state.db"
    conn = sqlite3.connect(str(db_path))
    conn.executescript(
        """
        CREATE TABLE sessions (
            id TEXT PRIMARY KEY,
            source TEXT,
            model TEXT,
            billing_provider TEXT,
            billing_base_url TEXT,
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
            cost_status TEXT
        );
        CREATE TABLE messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id TEXT,
            role TEXT,
            content TEXT,
            tool_calls TEXT,
            tool_name TEXT,
            timestamp REAL,
            token_count INTEGER
        );
        """
    )
    conn.execute(
        """
        INSERT INTO sessions (
            id, source, model, billing_provider, billing_base_url, title,
            started_at, ended_at, message_count, tool_call_count,
            input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, reasoning_tokens
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            "sess-1",
            "cli",
            "deepseek-v3",
            "openrouter",
            "https://openrouter.ai/api/v1",
            "Test Priced Session",
            1798100000.0,
            1798100100.0,
            4,
            1,
            100000,
            20000,
            50000,
            0,
            0,
        ),
    )
    conn.execute(
        """
        INSERT INTO sessions (
            id, source, model, billing_provider, billing_base_url, title,
            started_at, ended_at, message_count, tool_call_count,
            input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, reasoning_tokens
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            "sess-2",
            "cli",
            "openai/gpt-6.2-cyber",
            "myrelay",
            "https://relay.example.com/v1",
            "Test Unpriced Session",
            1798100200.0,
            1798100300.0,
            2,
            0,
            50000,
            10000,
            0,
            0,
            0,
        ),
    )
    conn.commit()
    conn.close()


def test_hermes_cache_removed_and_openrouter_skips_free_and_negative():
    clear_preview_cache()
    assert VALID_CATALOG_SOURCES == frozenset({"models_dev", "openrouter", "litellm", "custom_url"})
    with pytest.raises(SyncValidationError, match="Unsupported catalog source"):
        fetch_catalog_source("hermes_cache")

    models = parse_openrouter_payload(
        {
            "data": [
                {
                    "id": "deepseek/deepseek-chat",
                    "name": "DeepSeek: DeepSeek V3",
                    "pricing": {
                        "prompt": "0.00000025",
                        "completion": "0.00000038",
                        "input_cache_read": "0.000000025",
                        "input_cache_write": "0.00000025",
                    },
                },
                {
                    "id": "deepseek/deepseek-chat:free",
                    "name": "DeepSeek V3 Free",
                    "pricing": {"prompt": "0", "completion": "0"},
                },
                {
                    "id": "openai/gpt-6.2-cyber",
                    "name": "OpenAI: GPT-6.2 Cyber",
                    "pricing": {
                        "prompt": "0.00004",
                        "completion": "0.0002",
                        "input_cache_read": "0.000002",
                        "input_cache_write": "0.00005",
                    },
                },
                {
                    "id": "vendor/dynamic-negative",
                    "name": "Dynamic Sentinel",
                    "pricing": {"prompt": "-1", "completion": "-1"},
                },
            ]
        }
    )
    assert "deepseek-v3" in models
    assert models["deepseek-v3"]["input"] == 0.25
    assert models["deepseek-v3"]["output"] == 0.38
    assert models["deepseek-v3"]["cacheRead"] == 0.025
    assert "gpt-6.2-cyber" in models
    assert models["gpt-6.2-cyber"]["provider"] == "OpenAI"
    assert models["gpt-6.2-cyber"]["input"] == 40.0
    assert models["gpt-6.2-cyber"]["output"] == 200.0
    assert "dynamic-negative" not in models


def test_parse_online_source_schemas():
    or_models = parse_openrouter_payload(
        {
            "data": [
                {
                    "id": "anthropic/claude-sonnet-5.5",
                    "name": "Anthropic: Claude Sonnet 5.5",
                    "pricing": {"prompt": "0.000002", "completion": "0.00001", "input_cache_read": "0.0000001"},
                }
            ]
        }
    )
    assert or_models["claude-sonnet-5-5"]["input"] == 2.0
    assert or_models["claude-sonnet-5-5"]["output"] == 10.0
    assert or_models["claude-sonnet-5-5"]["cacheRead"] == 0.1

    md_models = parse_models_dev_payload(
        {
            "openrouter": {
                "name": "OpenRouter",
                "models": {"deepseek-v3": {"name": "OR DS", "cost": {"input": 0.99, "output": 1.99}}},
            },
            "deepseek": {
                "name": "DeepSeek",
                "models": {
                    "deepseek-v3": {
                        "name": "DeepSeek V3",
                        "cost": {"input": 0.27, "output": 0.41, "cache_read": 0.027, "cache_write": 0.27},
                    }
                },
            },
        }
    )
    # Direct vendor wins over aggregator
    assert md_models["deepseek-v3"]["input"] == 0.27
    assert md_models["deepseek-v3"]["provider"] == "DeepSeek"

    ll_models = parse_litellm_payload(
        {
            "sample_spec": {"input_cost_per_token": 0.1, "output_cost_per_token": 0.2},
            "text-embedding-3-large": {
                "mode": "embedding",
                "input_cost_per_token": 0.00000013,
                "output_cost_per_token": 0,
            },
            "gpt-5": {
                "mode": "chat",
                "litellm_provider": "openai",
                "input_cost_per_token": 0.00000125,
                "output_cost_per_token": 0.00001,
                "cache_read_input_token_cost": 0.000000125,
            },
        }
    )
    assert "sample_spec" not in ll_models
    assert "text-embedding-3-large" not in ll_models
    assert ll_models["gpt-5"]["input"] == 1.25
    assert ll_models["gpt-5"]["cacheRead"] == 0.125

    cust = parse_custom_catalog_payload(
        {"models": {"my-model": {"provider": "CustomCo", "input": 0.5, "output": 1.5}}},
        custom_url="https://example.com/prices.json",
    )
    assert cust["my-model"]["input"] == 0.5
    assert cust["my-model"]["sourceUrl"] == "https://example.com/prices.json"


def test_fx_three_source_fallback_and_bounds():
    calls: list[str] = []

    def flaky_fetcher(url: str, timeout: float):
        calls.append(url)
        if "frankfurter" in url:
            raise TimeoutError("timed out")
        if "jsdelivr" in url:
            return {"usd": {"cny": 99.9}}  # out of bounds -> rejected
        return {"rates": {"CNY": 7.18234}}

    res = fetch_live_fx(fetcher=flaky_fetcher)
    assert res["ok"] is True
    assert res["source"] == "open_er_api"
    assert res["usdToCny"] == 7.1823
    assert len(calls) == 3
    assert len(res["attempts"]) == 3
    assert res["attempts"][0]["ok"] is False
    assert res["attempts"][1]["ok"] is False
    assert res["attempts"][2]["ok"] is True

    # Boolean value must be rejected
    res_bad = fetch_live_fx(fetcher=lambda u, t: {"rates": {"CNY": True}, "usd": {"cny": True}})
    assert res_bad["ok"] is False


def test_ssrf_url_validation_blocks_unsafe_targets():
    public_resolver = lambda host, port, type=0: [(2, 1, 6, "", ("93.184.216.34", port))]
    private_resolver = lambda host, port, type=0: [(2, 1, 6, "", ("10.0.0.5", port))]
    loopback_resolver = lambda host, port, type=0: [(2, 1, 6, "", ("127.0.0.1", port))]
    metadata_resolver = lambda host, port, type=0: [(2, 1, 6, "", ("169.254.169.254", port))]

    assert validate_public_https_url("https://example.com/pricing.json", resolver=public_resolver) == "https://example.com/pricing.json"

    for bad_url, resv in (
        ("http://example.com/p.json", public_resolver),
        ("file:///etc/passwd", public_resolver),
        ("https://localhost/p.json", public_resolver),
        ("https://127.0.0.1/p.json", public_resolver),
        ("https://192.168.1.10/p.json", public_resolver),
        ("https://169.254.169.254/latest/meta-data", public_resolver),
        ("https://internal.local/p.json", public_resolver),
        ("https://user:pass@example.com/p.json", public_resolver),
        ("https://rebind.example.com/p.json", private_resolver),
        ("https://rebind.example.com/p.json", loopback_resolver),
        ("https://rebind.example.com/p.json", metadata_resolver),
    ):
        with pytest.raises(ValueError):
            validate_public_https_url(bad_url, resolver=resv)


def test_compute_catalog_diff_respects_user_locks(tmp_path: Path):
    engine = PricingEngine(tmp_path)
    engine.update_config(
        {
            "models": {
                "deepseek-v3": {"input": 0.19},
                "zero-base-model": {
                    "provider": "Custom",
                    "input": 0.0,
                    "output": 1.0,
                    "cacheRead": 0.0,
                    "cacheWrite": 0.0,
                },
            }
        }
    )

    fetched = {
        "deepseek-v3": {"provider": "DeepSeek", "input": 0.25, "output": 0.42, "cacheRead": 0.028, "cacheWrite": 0.28},
        "deepseek-r1": {"provider": "DeepSeek", "input": 0.50, "output": 2.19, "cacheRead": 0.07, "cacheWrite": 0.55},
        "mimo-v2.6-pro": {"provider": "Xiaomi", "input": 0.435, "output": 0.87, "cacheRead": 0.002, "cacheWrite": 0.435},
        "zero-base-model": {"provider": "Custom", "input": 0.5, "output": 1.0, "cacheRead": 0.05, "cacheWrite": 0.5},
        "gpt-6.2-cyber": {"provider": "OpenAI", "input": 40.0, "output": 200.0, "cacheRead": 2.0, "cacheWrite": 50.0},
    }
    diff = compute_catalog_diff(
        engine,
        fetched,
        used_keys={"deepseek-r1"},
        unmatched_keys={"gpt-6.2-cyber"},
    )
    locked_map = {x["key"]: x for x in diff["lockedByUser"]}
    assert set(locked_map.keys()) == {"deepseek-v3", "zero-base-model"}
    assert locked_map["deepseek-v3"]["cacheReadDeltaPct"] == 0.0
    assert locked_map["deepseek-v3"]["cacheWriteDeltaPct"] == 0.0
    # old == 0 -> new > 0 returns None for deltaPct
    assert locked_map["zero-base-model"]["inputDeltaPct"] is None
    assert locked_map["zero-base-model"]["outputDeltaPct"] == 0.0
    assert locked_map["zero-base-model"]["cacheReadDeltaPct"] is None
    assert locked_map["zero-base-model"]["cacheWriteDeltaPct"] is None

    upd_map = {x["key"]: x for x in diff["updated"]}
    assert set(upd_map.keys()) == {"deepseek-r1", "mimo-v2.6-pro"}
    assert upd_map["deepseek-r1"]["isUsed"] is True
    assert upd_map["deepseek-r1"]["cacheReadDeltaPct"] == -50.0
    assert upd_map["deepseek-r1"]["cacheWriteDeltaPct"] == 0.0
    # Cache-only change still enters updated with exact cacheReadDeltaPct
    assert upd_map["mimo-v2.6-pro"]["inputDeltaPct"] == 0.0
    assert upd_map["mimo-v2.6-pro"]["outputDeltaPct"] == 0.0
    assert upd_map["mimo-v2.6-pro"]["cacheReadDeltaPct"] == -50.0
    assert upd_map["mimo-v2.6-pro"]["cacheWriteDeltaPct"] == 0.0

    assert [x["key"] for x in diff["added"]] == ["gpt-6.2-cyber"]
    assert diff["added"][0]["isUnmatched"] is True


def test_fastapi_pricing_and_sync_endpoints(tmp_path: Path, monkeypatch):
    clear_preview_cache()
    hermes_home = tmp_path / "hermes_home"
    data_dir = tmp_path / "am_data"
    hermes_home.mkdir()
    data_dir.mkdir()
    _create_minimal_state_db(hermes_home)

    monkeypatch.setenv("HERMES_HOME", str(hermes_home))
    monkeypatch.setenv("AGENT_MONITOR_DATA_DIR", str(data_dir))

    import dashboard.plugin_api as api_mod

    # Reset singleton store so it picks up isolated test directories
    api_mod._store_instance = None
    api_mod._store_data_dir = None
    api_mod._store_hermes_root = None

    sample_models = _sample_models_dev_catalog()
    captured_sources: list[str] = []
    orig_fetch_catalog = api_mod.fetch_catalog_source

    def _mock_fetch_catalog(source: str, **kwargs):
        captured_sources.append(source)
        if source == "custom_url":
            return orig_fetch_catalog(source, **kwargs)
        return sample_models, "2026-12-30T00:00:00Z"

    monkeypatch.setattr(api_mod, "fetch_catalog_source", _mock_fetch_catalog)

    app = FastAPI()
    app.include_router(api_mod.router)
    client = TestClient(app)

    # 1. GET /pricing returns usageStats & syncSources without localCache or suggestedRate
    r = client.get("/pricing")
    assert r.status_code == 200
    body = r.json()
    assert body["schemaVersion"] == 2
    assert "localCache" not in body
    assert body["syncSources"] == ["custom_url", "litellm", "models_dev", "openrouter"]
    assert "deepseek-v3" in body["usageStats"]["byModel"]
    assert "myrelay" in body["usageStats"]["observedChannels"]
    unmatched = body["usageStats"]["unmatchedModels"]
    assert len(unmatched) == 1
    assert unmatched[0]["canonicalModel"] == "gpt-6.2-cyber"
    assert "suggestedRate" not in unmatched[0]

    # 2. POST /pricing/sync/catalog rejects removed hermes_cache with HTTP 400
    r_bad_src = client.post("/pricing/sync/catalog", json={"source": "hermes_cache", "apply": False})
    assert r_bad_src.status_code == 400

    # 3. POST /pricing/sync/catalog omitting source (or empty string) defaults to models_dev
    r_prev = client.post("/pricing/sync/catalog", json={"apply": False})
    assert r_prev.status_code == 200
    prev = r_prev.json()
    assert prev["dryRun"] is True
    assert prev["source"] == "models_dev"
    assert captured_sources[-1] == "models_dev"
    assert any(x["key"] == "gpt-6.2-cyber" for x in prev["diff"]["added"])
    ds_upd = next(x for x in prev["diff"]["updated"] if x["key"] == "deepseek-v3")
    assert "cacheReadDeltaPct" in ds_upd and "cacheWriteDeltaPct" in ds_upd

    r_empty_src = client.post("/pricing/sync/catalog", json={"source": "", "apply": False})
    assert r_empty_src.status_code == 200
    assert r_empty_src.json()["source"] == "models_dev"

    # 4. Lock deepseek-v3 via PUT /pricing, then apply catalog sync selecting both deepseek-v3 & gpt-6.2-cyber
    r_put = client.put("/pricing", json={"models": {"deepseek-v3": {"input": 0.17}}})
    assert r_put.status_code == 200

    r_apply = client.post(
        "/pricing/sync/catalog",
        json={"source": "models_dev", "apply": True, "selectedKeys": ["deepseek-v3", "gpt-6.2-cyber"]},
    )
    assert r_apply.status_code == 200
    applied = r_apply.json()
    assert applied["applied"] == 1
    assert applied["skippedLocked"] == 1
    assert applied["config"]["models"]["deepseek-v3"]["input"] == 0.17  # locked preserved!
    assert applied["config"]["models"]["gpt-6.2-cyber"]["input"] == 40.0
    assert applied["config"]["usageStats"]["unmatchedModels"] == []  # now priced!

    # 5. SSRF blocked on custom_url (delegated to real api_mod.fetch_catalog_source)
    r_ssrf = client.post(
        "/pricing/sync/catalog",
        json={"source": "custom_url", "customUrl": "http://127.0.0.1:8080/p.json", "apply": False},
    )
    assert r_ssrf.status_code == 400

    # 6. Mocked FX sync dry-run and apply
    monkeypatch.setattr(
        api_mod,
        "fetch_live_fx",
        lambda: {
            "ok": True,
            "usdToCny": 7.1234,
            "source": "frankfurter",
            "sourceLabel": "ECB (Frankfurter)",
            "updatedAt": "2026-12-25T12:00:00Z",
            "attempts": [{"source": "frankfurter", "ok": True}],
        },
    )
    r_fx_dry = client.post("/pricing/sync/fx", json={"apply": False})
    assert r_fx_dry.status_code == 200
    assert r_fx_dry.json()["dryRun"] is True
    assert r_fx_dry.json()["usdToCny"] == 7.1234

    r_fx_apply = client.post("/pricing/sync/fx", json={"apply": True})
    assert r_fx_apply.status_code == 200
    fx_applied = r_fx_apply.json()
    assert fx_applied["dryRun"] is False
    assert fx_applied["config"]["usdToCny"] == 7.1234
    assert fx_applied["config"]["fxMeta"]["source"] == "frankfurter"

    # 7. GET /pricing/export returns portable v2 state
    r_exp = client.get("/pricing/export")
    assert r_exp.status_code == 200
    exp = r_exp.json()
    assert exp["schemaVersion"] == 2
    assert "deepseek-v3" in exp["userOverrides"]
    assert "gpt-6.2-cyber" in exp["syncedCatalog"]["models"]

    # 8. Contract C3: mutating routes enforce Content-Type: application/json (415) & strict booleans (400)
    r_415_missing = client.post("/pricing/sync/fx")
    assert r_415_missing.status_code == 415
    r_415_plain = client.post(
        "/admin/import/hermes",
        content="{}",
        headers={"Content-Type": "text/plain"},
    )
    assert r_415_plain.status_code == 415
    # Empty body with application/json is valid on POST /admin/import/hermes & POST /pricing/sync/fx
    r_empty_imp = client.post("/admin/import/hermes", headers={"Content-Type": "application/json"})
    assert r_empty_imp.status_code == 200
    r_empty_fx = client.post("/pricing/sync/fx", headers={"Content-Type": "application/json"})
    assert r_empty_fx.status_code == 200
    # Strict boolean rejects string "false" with HTTP 400
    r_bad_bool = client.post(
        "/pricing/sync/catalog",
        json={"source": "models_dev", "apply": "false"},
    )
    assert r_bad_bool.status_code == 400


def test_ssrf_cgnat_ipv6_mapped_trailing_dot_port_zero_and_redirect_and_size_limit():
    import io
    import urllib.request
    from dashboard.agent_monitor_core.pricing_sync import (
        SyncValidationError,
        UpstreamFetchError,
        _SafeRedirectHandler,
        _http_get_json,
        _is_forbidden_ip,
    )

    # RFC 6598 CGNAT / Alibaba metadata / IPv4-mapped IPv6 / site-local
    for bad_ip in (
        "100.64.0.1",
        "100.100.100.200",
        "::ffff:100.100.100.200",
        "::ffff:127.0.0.1",
        "fec0::1",
    ):
        assert _is_forbidden_ip(bad_ip) is True

    public_resolver = lambda host, port, type=0: [(2, 1, 6, "", ("93.184.216.34", port))]
    cgnat_resolver = lambda host, port, type=0: [(2, 1, 6, "", ("100.100.100.200", port))]
    mapped_loopback_resolver = lambda host, port, type=0: [(10, 1, 6, "", ("::ffff:127.0.0.1", port, 0, 0))]

    for bad_url, resv in (
        ("https://localhost./p.json", public_resolver),
        ("https://foo.local./p.json", public_resolver),
        ("https://foo.internal./p.json", public_resolver),
        ("https://@example.com/p.json", public_resolver),
        ("https://example.com:0/p.json", public_resolver),
        ("https://example.com/\r\nX-Injected: 1", public_resolver),
        ("https://meta.example.com/p.json", cgnat_resolver),
        ("https://v6map.example.com/p.json", mapped_loopback_resolver),
    ):
        with pytest.raises(SyncValidationError):
            validate_public_https_url(bad_url, resolver=resv)

    # DNS failure raises UpstreamFetchError (502), NOT SyncValidationError (400)
    def failing_dns(host, port, type=0):
        raise OSError("Name or service not known")

    with pytest.raises(UpstreamFetchError):
        validate_public_https_url("https://nonexistent.example.com/p.json", resolver=failing_dns)

    # Redirect handler blocks private/non-https redirects and closes fp
    class DummyFP:
        def __init__(self):
            self.closed = False

        def read(self, n=-1):
            return b"redirect body"

        def close(self):
            self.closed = True

    handler = _SafeRedirectHandler(resolver=public_resolver)
    req = urllib.request.Request("https://example.com/start")
    fp1 = DummyFP()
    with pytest.raises(SyncValidationError):
        handler.http_error_302(req, fp1, 302, "Found", {"location": "http://example.com/downgrade"})
    assert fp1.closed is True

    fp2 = DummyFP()
    with pytest.raises(SyncValidationError):
        handler.http_error_302(req, fp2, 302, "Found", {"location": "https://100.100.100.200/latest"})
    assert fp2.closed is True

    # Max response size enforcement + readable KB/MB message
    class OversizedResp:
        def __init__(self, payload: bytes):
            self._buf = io.BytesIO(payload)

        def read(self, n=-1):
            return self._buf.read(n)

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

    class DummyOpener:
        def __init__(self, payload: bytes):
            self._payload = payload

        def open(self, req, timeout=10.0):
            return OversizedResp(self._payload)

    with pytest.raises(UpstreamFetchError, match="512KB size limit"):
        _http_get_json(
            "https://example.com/fx.json",
            max_bytes=512 * 1024,
            validate_ssrf=False,
            opener=DummyOpener(b"x" * (600 * 1024)),
        )


def test_fx_rejects_nan_and_inf():
    res_nan = fetch_live_fx(fetcher=lambda u, t: {"rates": {"CNY": float("nan")}, "usd": {"cny": float("nan")}})
    assert res_nan["ok"] is False
    res_inf = fetch_live_fx(fetcher=lambda u, t: {"rates": {"CNY": float("inf")}, "usd": {"cny": float("inf")}})
    assert res_inf["ok"] is False


def test_api_omitted_selected_keys_overwrite_locked_upstream_502_and_local_exclusion(tmp_path: Path, monkeypatch):
    clear_preview_cache()
    hermes_home = tmp_path / "hermes_home2"
    data_dir = tmp_path / "am_data2"
    hermes_home.mkdir()
    data_dir.mkdir()
    _create_minimal_state_db(hermes_home)

    # Insert a LOCAL ollama session into state.db
    conn = sqlite3.connect(str(hermes_home / "state.db"))
    conn.execute(
        """
        INSERT INTO sessions (
            id, source, model, billing_provider, billing_base_url, title,
            started_at, ended_at, message_count, tool_call_count,
            input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, reasoning_tokens
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            "sess-local",
            "cli",
            "ollama/llama3:8b",
            "ollama",
            "http://127.0.0.1:11434/v1",
            "Local Session",
            1798100400.0,
            1798100500.0,
            2,
            0,
            40000,
            5000,
            0,
            0,
            0,
        ),
    )
    conn.commit()
    conn.close()

    monkeypatch.setenv("HERMES_HOME", str(hermes_home))
    monkeypatch.setenv("AGENT_MONITOR_DATA_DIR", str(data_dir))

    import dashboard.plugin_api as api_mod
    from dashboard.agent_monitor_core.pricing_sync import UpstreamFetchError

    api_mod._store_instance = None
    api_mod._store_data_dir = None
    api_mod._store_hermes_root = None

    app = FastAPI()
    app.include_router(api_mod.router)
    client = TestClient(app)

    # 1. LOCAL model excluded from byModel, unmatchedModels, and observedChannels
    r_get = client.get("/pricing")
    assert r_get.status_code == 200
    stats = r_get.json()["usageStats"]
    assert "llama3" not in stats["byModel"]
    assert all(u["canonicalModel"] != "llama3" for u in stats["unmatchedModels"])
    assert "ollama" not in stats["observedChannels"]

    # 2. Lock deepseek-v3, then apply catalog sync WITHOUT selectedKeys and overwriteLocked=False
    sample_models = _sample_models_dev_catalog()
    monkeypatch.setattr(
        api_mod,
        "fetch_catalog_source",
        lambda source, **kwargs: (sample_models, "2026-12-30T00:00:00Z"),
    )
    client.put("/pricing", json={"models": {"deepseek-v3": {"input": 0.19}}})
    r_skip = client.post("/pricing/sync/catalog", json={"source": "models_dev", "apply": True, "overwriteLocked": False})
    assert r_skip.status_code == 200
    assert r_skip.json()["skippedLocked"] == 1
    assert r_skip.json()["config"]["models"]["deepseek-v3"]["input"] == 0.19

    # 3. Apply WITHOUT selectedKeys and overwriteLocked=True -> overwrites deepseek-v3!
    r_ow = client.post("/pricing/sync/catalog", json={"source": "models_dev", "apply": True, "overwriteLocked": True})
    assert r_ow.status_code == 200
    assert r_ow.json()["applied"] >= 1
    assert r_ow.json()["config"]["models"]["deepseek-v3"]["input"] == 0.25

    # 4. Upstream failure on built-in online source maps to HTTP 502 (not 400)
    def boom(*args, **kwargs):
        raise UpstreamFetchError("Upstream DNS/JSON error")

    monkeypatch.setattr(api_mod, "fetch_catalog_source", boom)
    r_502 = client.post("/pricing/sync/catalog", json={"source": "openrouter", "apply": False})
    assert r_502.status_code == 502


def test_redirect_max_hops_loop_and_trailing_control_chars():
    import urllib.request
    from dashboard.agent_monitor_core.pricing_sync import (
        SyncValidationError,
        UpstreamFetchError,
        _SafeRedirectHandler,
    )

    public_resolver = lambda host, port, type=0: [(2, 1, 6, "", ("93.184.216.34", port))]

    # Trailing control character rejected BEFORE strip
    with pytest.raises(SyncValidationError):
        validate_public_https_url("https://example.com/p.json\x0b", resolver=public_resolver)
    with pytest.raises(SyncValidationError):
        validate_public_https_url("https://example.com/p.json\n", resolver=public_resolver)

    class DummyFP:
        def __init__(self):
            self.closed = False

        def read(self, n=-1):
            return b"redir"

        def close(self):
            self.closed = True

    # Self-loop redirect blocked and fp closed
    handler = _SafeRedirectHandler(resolver=public_resolver)
    fp_loop = DummyFP()
    req_loop = urllib.request.Request("https://example.com/self")
    with pytest.raises(UpstreamFetchError, match="Redirect loop"):
        handler.http_error_302(req_loop, fp_loop, 302, "Found", {"location": "https://example.com/self"})
    assert fp_loop.closed is True

    # Exceeding max_redirections (5) blocked and fp closed (and validates DNS only once per hop)
    dns_calls = 0

    def counting_resolver(host, port, type=0):
        nonlocal dns_calls
        dns_calls += 1
        return [(2, 1, 6, "", ("93.184.216.34", port))]

    hop_handler = _SafeRedirectHandler(resolver=counting_resolver)
    hop_fps: list[DummyFP] = []

    class ChainParent:
        def __init__(self):
            self.step = 0

        def open(self, next_req, timeout=None):
            self.step += 1
            fp = DummyFP()
            hop_fps.append(fp)
            return hop_handler.http_error_302(
                next_req, fp, 302, "Found", {"location": f"https://example.com/hop/{self.step + 1}"}
            )

    hop_handler.add_parent(ChainParent())
    first_fp = DummyFP()
    hop_fps.append(first_fp)
    with pytest.raises(UpstreamFetchError, match="Too many redirects"):
        hop_handler.http_error_302(
            urllib.request.Request("https://example.com/hop/0"),
            first_fp,
            302,
            "Found",
            {"location": "https://example.com/hop/1"},
        )
    assert all(fp.closed for fp in hop_fps)
    # Exactly 5 hops validated (1 DNS call per hop; 6th hop rejected before DNS!)
    assert dns_calls == 5


def test_merge_candidate_preserves_bare_ids_and_custom_parser_parity():
    # OpenRouter sync preserves distinct models instead of collapsing them onto builtins
    or_models = parse_openrouter_payload(
        {
            "data": [
                {
                    "id": "qwen/qwen3-max",
                    "name": "Qwen3 Max",
                    "pricing": {"prompt": "0.0000016", "completion": "0.0000064"},
                },
                {
                    "id": "qwen/qwen3-235b-a22b",
                    "name": "Qwen3 235B",
                    "pricing": {"prompt": "0.0000004", "completion": "0.0000012"},
                },
                {
                    "id": "openai/gpt-5-pro",
                    "name": "GPT-5 Pro",
                    "pricing": {"prompt": "0.000015", "completion": "0.00012"},
                },
                {
                    "id": "anthropic/claude-opus-4-9",
                    "name": "Claude Opus 4.9",
                    "pricing": {"prompt": "0.000006", "completion": "0.00003"},
                },
                {
                    "id": "zhipu/glm-4-flash",
                    "name": "GLM-4 Flash",
                    "pricing": {"prompt": "0.00000002", "completion": "0.00000008"},
                },
            ]
        }
    )
    assert "qwen3-max" in or_models
    assert "qwen3-235b-a22b" in or_models
    assert "gpt-5-pro" in or_models
    assert "claude-opus-4-9" in or_models
    assert "glm-4-flash" in or_models
    assert "qwen3-coder" not in or_models
    assert "gpt-5" not in or_models

    # Custom catalog parser preserves custom_url for OpenRouter-format payloads
    cust_or = parse_custom_catalog_payload(
        {
            "data": [
                {
                    "id": "openai/gpt-5-pro",
                    "name": "GPT-5 Pro",
                    "pricing": {"prompt": "0.000015", "completion": "0.00012"},
                }
            ]
        },
        custom_url="https://prices.example.com/or.json",
    )
    assert cust_or["gpt-5-pro"]["sourceUrl"] == "https://prices.example.com/or.json"

    # Custom catalog parser skips sample_spec & non-chat modes for LiteLLM-format payloads
    cust_ll = parse_custom_catalog_payload(
        {
            "sample_spec": {"input_cost_per_token": 0.1, "output_cost_per_token": 0.2},
            "embed-v1": {"mode": "embedding", "input_cost_per_token": 0.000001, "output_cost_per_token": 0},
            "gpt-5-pro": {"mode": "chat", "input_cost_per_token": 0.000015, "output_cost_per_token": 0.00012},
        },
        custom_url="https://prices.example.com/litellm.json",
    )
    assert "sample_spec" not in cust_ll
    assert "embed-v1" not in cust_ll
    assert cust_ll["gpt-5-pro"]["input"] == 15.0
    assert cust_ll["gpt-5-pro"]["sourceUrl"] == "https://prices.example.com/litellm.json"


def test_ssrf_pinned_ip_proxy_bypass_raw_control_char_and_dns_timeout(tmp_path: Path, monkeypatch):
    import socket as _socket
    import time as _time
    import urllib.request
    from dashboard.agent_monitor_core.pricing_sync import (
        SyncValidationError,
        UpstreamFetchError,
        _PinnedHTTPSConnection,
        _PinnedHTTPSHandler,
        _SafeRedirectHandler,
        _http_get_json,
        _validate_and_resolve_public_https_url,
    )

    public_resolver = lambda host, port, type=0: [(2, 1, 6, "", ("93.184.216.34", port))]
    cdn_resolver = lambda host, port, type=0: [(2, 1, 6, "", ("93.184.216.35", port))]

    # 1. fetch_catalog_source rejects raw custom_url with trailing \n/\t BEFORE strip
    for raw_bad in ("https://example.com/p.json\n", "https://example.com/p.json\r", "\thttps://example.com/p.json"):
        with pytest.raises(SyncValidationError):
            fetch_catalog_source(
                "custom_url",
                custom_url=raw_bad,
                resolver=public_resolver,
                fetcher=lambda u, t: {"models": {}},
            )

    # 2. _PinnedHTTPSHandler refuses any unpinned host:port
    handler = _PinnedHTTPSHandler({("allowed.example.com", 443): ["93.184.216.34"]})
    with pytest.raises(SyncValidationError, match="unpinned"):
        handler.https_open(urllib.request.Request("https://other.example.com/p.json"))

    # 3. _PinnedHTTPSConnection dials pinned IP directly (no second DNS) with TLS SNI=orig_host
    dialed: list[tuple[str, int]] = []
    wrapped_sni: list[str] = []

    class FakeSock:
        def close(self):
            pass

    class FakeSSLContext:
        def wrap_socket(self, sock, server_hostname=None):
            wrapped_sni.append(str(server_hostname))
            return sock

    monkeypatch.setattr(
        _socket,
        "create_connection",
        lambda addr, timeout=None, source_address=None: (dialed.append(addr) or FakeSock()),
    )
    conn = _PinnedHTTPSConnection(
        "api.example.com",
        443,
        pinned_by_host_port={("api.example.com", 443): ["93.184.216.34"]},
        context=FakeSSLContext(),
    )
    conn.connect()
    assert dialed == [("93.184.216.34", 443)]
    assert wrapped_sni == ["api.example.com"]

    # 4. _SafeRedirectHandler populates pinned_by_host_port on cross-host redirects
    pinned_map: dict[tuple[str, int], list[str]] = {("origin.example.com", 443): ["93.184.216.34"]}
    redir_handler = _SafeRedirectHandler(resolver=cdn_resolver, pinned_by_host_port=pinned_map)
    next_req = redir_handler.redirect_request(
        urllib.request.Request("https://origin.example.com/a"),
        None,
        302,
        "Found",
        {},
        "https://cdn.example.com:8443/b",
    )
    assert next_req is not None
    assert pinned_map[("cdn.example.com", 8443)] == ["93.184.216.35"]

    # 5. _http_get_json builds opener with explicit ProxyHandler({}) blocking ambient HTTPS_PROXY
    monkeypatch.setenv("HTTPS_PROXY", "http://127.0.0.1:9999")
    captured_handlers: list[Any] = []
    orig_build_opener = urllib.request.build_opener

    class AbortOpen:
        def open(self, req, timeout=None):
            raise RuntimeError("stop-before-network")

    def spy_build_opener(*handlers):
        captured_handlers.extend(handlers)
        return AbortOpen()

    monkeypatch.setattr(urllib.request, "build_opener", spy_build_opener)
    with pytest.raises(UpstreamFetchError, match="stop-before-network"):
        _http_get_json("https://example.com/prices.json", resolver=public_resolver)
    monkeypatch.setattr(urllib.request, "build_opener", orig_build_opener)

    proxy_handlers = [h for h in captured_handlers if isinstance(h, urllib.request.ProxyHandler)]
    assert len(proxy_handlers) == 1
    assert proxy_handlers[0].proxies == {}
    assert any(isinstance(h, _PinnedHTTPSHandler) for h in captured_handlers)

    # 6. DNS timeout raises UpstreamFetchError without hanging
    def slow_dns(host, port, type=0):
        _time.sleep(1.5)
        return [(2, 1, 6, "", ("93.184.216.34", port))]

    with pytest.raises(UpstreamFetchError, match="timed out"):
        _validate_and_resolve_public_https_url("https://slow.example.com/p.json", resolver=slow_dns, timeout=0.05)


def test_raw_reader_projects_and_store_phase1_invariants(tmp_path: Path, monkeypatch):
    from dashboard.agent_monitor_core.raw_reader import RawHermesReader, _stat_sqlite_pair
    from dashboard.agent_monitor_core.store import TelemetryStore

    hermes_home = tmp_path / "hermes_p1"
    data_dir = tmp_path / "am_p1"
    hermes_home.mkdir()
    data_dir.mkdir()
    _create_minimal_state_db(hermes_home)

    # Add a paid localhost proxy session + messages with both sec & ms timestamps (no effect_disposition col)
    conn = sqlite3.connect(str(hermes_home / "state.db"))
    conn.execute(
        """
        INSERT INTO sessions (
            id, source, model, billing_provider, billing_base_url, title,
            started_at, ended_at, message_count, tool_call_count,
            input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, reasoning_tokens,
            actual_cost_usd
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            "sess-paid-proxy",
            "cli",
            "deepseek-v3",
            "custom",
            "http://127.0.0.1:4000/v1",
            "Paid Local Proxy Session",
            1798100500.0,
            1798100600.0,
            2,
            2,
            10000,
            2000,
            0,
            0,
            0,
            0.042,
        ),
    )
    conn.execute(
        "INSERT INTO messages (session_id, role, content, tool_name, timestamp) VALUES (?, 'tool', '', 'terminal', ?)",
        ("sess-1", 1798100050.0),
    )
    conn.execute(
        "INSERT INTO messages (session_id, role, content, tool_name, timestamp) VALUES (?, 'tool', '', 'read_file', ?)",
        ("sess-1", 1798100060000.0),  # millisecond timestamp!
    )
    conn.commit()
    conn.close()

    # 1. _stat_sqlite_pair returns 5-tuple (db_ino, db_mtime_ns, db_size, wal_mtime_ns, wal_size)
    st5 = _stat_sqlite_pair(hermes_home / "state.db")
    assert len(st5) == 5
    assert st5[0] > 0 and st5[2] > 0

    store = TelemetryStore(data_dir, hermes_home=hermes_home)
    try:
        snap = store.reader.get_snapshot()
        rec_map = {r["sessionId"]: r for r in snap["usageRecords"]}
        # Paid localhost proxy NOT zeroed as LOCAL
        assert rec_map["sess-paid-proxy"]["provider"] == "DEEPSEEK"
        assert rec_map["sess-paid-proxy"]["costUsd"] == 0.042

        # query_session_tools tolerates missing effect_disposition column
        tools = store.reader.query_session_tools(snap, "sess-1", limit=10)
        assert len(tools) == 2

        # query_tool_buckets normalizes both sec and ms timestamps (short & long windows)
        short_b = store.reader.query_tool_buckets(snap, from_ms=1798099000_000, to_ms=1798101000_000)
        assert sum(b["calls"] for b in short_b) == 2
        long_b = store.reader.query_tool_buckets(snap, from_ms=1700000000_000, to_ms=1800000000_000)
        assert sum(b["calls"] for b in long_b) == 2

        # Deletion resets long-window watermark cleanly
        conn = sqlite3.connect(str(hermes_home / "state.db"))
        conn.execute("DELETE FROM messages WHERE tool_name = 'read_file'")
        conn.commit()
        conn.close()
        snap2 = store.reader.get_snapshot()
        long_b2 = store.reader.query_tool_buckets(snap2, from_ms=1700000000_000, to_ms=1800000000_000)
        assert sum(b["calls"] for b in long_b2) == 1

        # Transient SQLite open error does NOT poison _snapshot_key
        fresh_reader = RawHermesReader(hermes_home, store.pricing)
        monkeypatch.setattr(
            "dashboard.agent_monitor_core.raw_reader._open_readonly_sqlite",
            lambda p: None,
        )
        bad_snap = fresh_reader.get_snapshot()
        assert bad_snap["usageRecords"] == []
        assert fresh_reader._snapshot_key is None

        # store.query() returns a shallow copy so caller mutation cannot corrupt _hud_cache
        q1 = store.query({"range": "all"})
        q1["injected"] = "mutated"
        q2 = store.query({"range": "all"})
        assert "injected" not in q2
    finally:
        store.close()


def test_phase2_store_analytics_and_projects(tmp_path: Path, monkeypatch):
    import time as _time
    from dashboard.agent_monitor_core.projects import load_hermes_project_registry
    from dashboard.agent_monitor_core.store import TelemetryStore, compute_cache_hit_pct

    clear_preview_cache()
    hermes_home = tmp_path / "hermes_p2"
    data_dir = tmp_path / "am_p2"
    hermes_home.mkdir()
    data_dir.mkdir()

    # 1. Projects: (profile, pid) namespacing + registered project matching profile name + ignored kebab
    (hermes_home / "profiles" / "alpha").mkdir(parents=True)
    for prof_dir, pid, slug, path_str in (
        (hermes_home, "1", "alpha", "/tmp/work/alpha"),
        (hermes_home / "profiles" / "alpha", "1", "beta-app", "~/work/beta-app"),
    ):
        pconn = sqlite3.connect(str(prof_dir / "projects.db"))
        pconn.executescript(
            """
            CREATE TABLE projects (
                id TEXT PRIMARY KEY, slug TEXT, name TEXT,
                board_slug TEXT, primary_path TEXT, archived INTEGER DEFAULT 0
            );
            """
        )
        pconn.execute(
            "INSERT INTO projects (id, slug, name, board_slug, primary_path) VALUES (?, ?, ?, ?, ?)",
            (pid, slug, slug, slug, path_str),
        )
        pconn.commit()
        pconn.close()

    reg = load_hermes_project_registry(
        hermes_home, ignored_names=["Some Ignored"], include_all_profiles=True
    )
    assert "some-ignored" in reg.ignored_names
    # Registered project 'alpha' is NOT skipped even though profile 'alpha' exists!
    assert "alpha" in reg.projects_by_key
    # Ambiguous global pid '1' is isolated by profile
    assert reg.resolve_project(project_id="1", profile="default") == "alpha"
    assert reg.resolve_project(project_id="1", profile="alpha") == "beta-app"
    assert reg.resolve_project_id("1") == ""  # ambiguous globally

    # 3. Store analytics: unified cachePct, 15m buckets, pricedCoveragePct, reasoningTokens,
    #    Kanban cycles + q search + intermediate badges, session pagination hasMore, tzOffsetMin
    now_sec = _time.time()
    conn = sqlite3.connect(str(hermes_home / "state.db"))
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
    # Parent session with reasoning + cache read + aux-only SMU fallback check on sibling
    conn.execute(
        """
        INSERT INTO sessions VALUES (
            's-root', '', 'cli', 'deepseek-v3', 'deepseek', '', 'Root Build Task',
            ?, ?, ?, 10, 4, 5, 100000, 20000, 100000, 0, 5000, '/tmp/work/alpha', '/tmp/work/alpha', '1', 0, 0
        )
        """,
        (now_sec - 300, now_sec - 60, now_sec - 60),
    )
    conn.execute(
        """
        INSERT INTO session_model_usage VALUES (
            's-root', 'deepseek-v3', 'deepseek', '', '', '', 5,
            100000, 20000, 100000, 0, 5000, 0, 0, ?, ?
        )
        """,
        (now_sec - 300, now_sec - 60),
    )
    # Child session (subagent) + LOCAL free session for pricedCoveragePct
    conn.execute(
        """
        INSERT INTO sessions VALUES (
            's-child', 's-root', 'cli', 'ollama/llama3:8b', 'ollama', 'http://127.0.0.1:11434/v1', 'Local Subagent',
            ?, ?, ?, 4, 1, 2, 50000, 10000, 0, 0, 0, '/tmp/work/alpha', '/tmp/work/alpha', '1', 0, 0
        )
        """,
        (now_sec - 200, now_sec - 50, now_sec - 50),
    )
    # Session with ONLY aux SMU row -> main fallback must still be preserved!
    conn.execute(
        """
        INSERT INTO sessions VALUES (
            's-aux-only', '', 'cli', 'deepseek-v3', 'deepseek', '', 'Aux Only Main',
            ?, ?, ?, 6, 0, 3, 20000, 4000, 0, 0, 0, '/tmp/work/alpha', '/tmp/work/alpha', '1', 0, 0
        )
        """,
        (now_sec - 180, now_sec - 40, now_sec - 40),
    )
    conn.execute(
        """
        INSERT INTO session_model_usage VALUES (
            's-aux-only', 'deepseek-v3', 'deepseek', '', '', 'title', 1,
            1000, 200, 0, 0, 0, 0, 0, ?, ?
        )
        """,
        (now_sec - 180, now_sec - 40),
    )
    conn.commit()
    conn.close()

    # Kanban board with 3-level chain + cycle component
    kb_dir = hermes_home / "kanban" / "boards" / "alpha"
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
    kconn.execute("INSERT INTO tasks VALUES ('t_root', 'Epic Deploy', 'done', 'default', '', 's-root', '', 1, 1, 2)")
    kconn.execute("INSERT INTO tasks VALUES ('t_mid', 'Middle Step', 'done', 'default', '', '', '', 2, 2, 3)")
    kconn.execute("INSERT INTO tasks VALUES ('t_leaf', 'Leaf Step', 'done', 'default', '', 's-aux-only', '', 3, 3, 4)")
    kconn.execute("INSERT INTO tasks VALUES ('t_cyc1', 'Cycle Alpha', 'done', 'default', '', 's-aux-only', '', 4, 4, 5)")
    kconn.execute("INSERT INTO tasks VALUES ('t_cyc2', 'Cycle Beta', 'done', 'default', '', '', '', 5, 5, 6)")
    kconn.execute("INSERT INTO task_links VALUES ('t_root', 't_mid')")
    kconn.execute("INSERT INTO task_links VALUES ('t_mid', 't_leaf')")
    kconn.execute("INSERT INTO task_links VALUES ('t_cyc1', 't_cyc2')")
    kconn.execute("INSERT INTO task_links VALUES ('t_cyc2', 't_cyc1')")
    kconn.commit()
    kconn.close()

    store = TelemetryStore(data_dir, hermes_home=hermes_home)
    try:
        # Verify aux-only SMU fallback emitted both aux and main records (with hash6 suffix)
        snap = store.reader.get_snapshot()
        aux_recs = [r for r in snap["usageRecords"] if r["sessionId"] == "s-aux-only"]
        assert {r["recordKind"] for r in aux_recs} == {"aux", "main"}
        main_rec = next(r for r in aux_recs if r["recordKind"] == "main")
        assert main_rec["id"].startswith("raw-default-s-s-aux-only-")

        # Cost summary: 15m buckets have zero future buckets, pricedCoveragePct == 100.0 (LOCAL counts!),
        # byModel.outputTokens is pure output and reasoningTokens is explicit
        summary = store.get_cost_summary({"range": "15m"})
        assert all(b["ts"] <= summary["filters"]["to"] for b in summary["series"])
        assert summary["totals"]["pricedCoveragePct"] == 100.0
        ds_model = next(m for m in summary["byModel"] if m["model"] == "deepseek-v3")
        assert ds_model["outputTokens"] == 24200  # 20000 + 4000 + 200 (pure output, no reasoning)
        assert ds_model["reasoningTokens"] == 5000
        assert sum(m["outputTokens"] for m in summary["byModel"]) == summary["totals"]["outputTokens"]
        assert sum(m["reasoningTokens"] for m in summary["byModel"]) == summary["totals"]["reasoningTokens"]

        # Unified cachePct across HUD, live_pulse, session_row_badges, profile_costs, project_costs, session_costs
        expected_root_cache = compute_cache_hit_pct(100000, 100000, 0)
        assert expected_root_cache == 50.0
        sess_badges = store.get_session_row_badges()
        assert sess_badges["sessions"]["s-root"]["cachePct"] == 50.0
        pulse = store.get_live_pulse("s-root", tz_offset_min=-480)
        assert pulse["session"]["cacheHitPct"] == 50.0
        assert pulse["today"]["apiCalls"] > 0

        # Session costs pagination hasMore + unified cachePct
        sc_page1 = store.get_session_costs({"range": "all", "limit": 1, "offset": 0})
        assert sc_page1["total"] >= 3
        assert sc_page1["hasMore"] is True
        sc_all = store.get_session_costs({"range": "all", "limit": 50, "offset": 0})
        assert sc_all["hasMore"] is False
        s_root_cost = next(s for s in sc_all["sessions"] if s["sessionId"] == "s-root")
        assert s_root_cost["cachePct"] == 50.0
        assert s_root_cost["subagentCount"] == 1

        # Kanban chains: cycles are NOT dropped; q search matches task title & recomputes totals
        kb_all = store.get_kanban_chain_costs({"range": "all"})
        chain_ids = {c["taskId"] for c in kb_all["chains"]}
        assert "t_root" in chain_ids
        assert "t_cyc1" in chain_ids  # synthetic cycle root preserved!

        kb_q = store.get_kanban_chain_costs({"range": "all", "q": "Epic Deploy"})
        assert kb_q["matchedChains"] == 1
        assert kb_q["chains"][0]["taskId"] == "t_root"

        # Intermediate node 't_mid' gets recursive descendant chainCostUsd from 't_leaf'
        badges = store.get_kanban_card_badges()
        assert badges["tasks"]["t_mid"]["chainCostUsd"] > 0
        assert badges["tasks"]["t_mid"]["childCount"] == 1
        assert badges["tasks"]["t_mid"]["isChainRoot"] is True
    finally:
        store.close()
