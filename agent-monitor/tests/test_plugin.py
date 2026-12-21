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
            "output_tokens": 50,
            "cache_read_tokens": 400,
            "cache_write_tokens": 25,
            "reasoning_tokens": 15,
        }
    )
    assert tok["input"] == 100
    assert tok["output"] == 50
    assert tok["cache_read"] == 400
    assert tok["cache_write"] == 25
    assert tok["cache_total"] == 425
    assert tok["reasoning"] == 15
    assert tok["total"] == 590


def test_dashboard_api_exposes_router_and_routes():
    api = _load_module("agent_monitor_api_test", PLUGIN_DIR / "dashboard" / "plugin_api.py")
    paths = {getattr(r, "path", "") for r in api.router.routes}
    for expected in (
        "/health",
        "/query",
        "/facets",
        "/costs/summary",
        "/costs/projects",
        "/costs/kanban",
        "/costs/sessions",
        "/pricing",
        "/sessions/{session_id:path}",
    ):
        assert expected in paths
