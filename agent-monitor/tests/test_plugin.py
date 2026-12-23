from __future__ import annotations

import importlib.util
import json
from pathlib import Path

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
    # Hermes CanonicalUsage sends input_tokens (uncached) AND prompt_tokens (input + cache)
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

    # 100% cache hit (input_tokens == 0) must not fall back to prompt_tokens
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

    # Raw OpenAI-style usage without input_tokens subtracts cache from prompt_tokens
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
