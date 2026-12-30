"""Unit tests for T1: PricingEngine v2 layered storage, v1 migration, resets & validation."""
from __future__ import annotations

import json
import math
import sys
import threading
from pathlib import Path

import pytest

PLUGIN_ROOT = Path(__file__).resolve().parent.parent
if str(PLUGIN_ROOT) not in sys.path:
    sys.path.insert(0, str(PLUGIN_ROOT))

from dashboard.agent_monitor_core.pricing import (  # noqa: E402
    DEFAULT_PRICING_CONFIG,
    PricingEngine,
    canonicalize_model,
    is_local_inference,
    resolve_vendor,
)


def test_fresh_init_writes_v2_without_freezing_builtins(tmp_path: Path):
    engine = PricingEngine(tmp_path)
    raw = json.loads((tmp_path / "pricing.json").read_text(encoding="utf-8"))
    assert raw["schemaVersion"] == 2
    assert raw["userOverrides"] == {}
    assert raw["customModels"] == {}
    assert raw["channelMultipliers"] == {}

    cfg = engine.get_config()
    assert cfg["schemaVersion"] == 2
    assert cfg["usdToCny"] == DEFAULT_PRICING_CONFIG["usdToCny"]
    assert cfg["fxMeta"]["source"] == "builtin"
    assert "deepseek-v3" in cfg["models"]
    assert cfg["modelMeta"]["deepseek-v3"]["origin"] == "builtin"
    assert cfg["modelMeta"]["deepseek-v3"]["isBuiltin"] is True
    assert "hasTiers" not in cfg["modelMeta"]["gemini-4-argon"]
    assert "tiers" not in cfg["modelMeta"]["gemini-4-argon"]
    assert "xiaomi" in cfg["channelMultipliers"]


def test_legacy_v1_migration_unfreezes_untouched_builtins(tmp_path: Path):
    v1_models = json.loads(json.dumps(DEFAULT_PRICING_CONFIG["models"]))
    # Modify one built-in model and add one custom model
    v1_models["deepseek-v3"]["input"] = 0.20
    v1_models["my-private-model"] = {
        "provider": "Internal",
        "input": 1.1,
        "output": 3.3,
        "cacheRead": 0.1,
        "cacheWrite": 1.1,
        "note": "private v1",
    }
    v1_payload = {
        "version": "2026-12-official-v2",
        "usdToCny": 7.42,
        "channelMultipliers": {
            "official": 1.0,
            "openrouter": 0.85,
            "myproxy": 0.6,
        },
        "models": v1_models,
    }
    (tmp_path / "pricing.json").write_text(json.dumps(v1_payload), encoding="utf-8")

    engine = PricingEngine(tmp_path)
    state = engine.get_persisted_state()
    assert state["schemaVersion"] == 2
    assert state["usdToCny"] == 7.42
    assert state["fxMeta"]["manual"] is True
    # Only modified built-in model enters userOverrides; all other 48 untouched models stay unfrozen!
    assert list(state["userOverrides"].keys()) == ["deepseek-v3"]
    assert state["userOverrides"]["deepseek-v3"]["input"] == 0.20
    assert list(state["customModels"].keys()) == ["my-private-model"]
    assert state["channelMultipliers"] == {"openrouter": 0.85, "myproxy": 0.6}

    cfg = engine.get_config()
    assert cfg["modelMeta"]["deepseek-v3"]["origin"] == "override"
    assert cfg["modelMeta"]["deepseek-r1"]["origin"] == "builtin"
    assert cfg["modelMeta"]["my-private-model"]["origin"] == "custom"
    assert cfg["channelMultipliers"]["openrouter"] == 0.85
    assert cfg["channelMultipliers"]["myproxy"] == 0.6


def test_fx_only_update_does_not_freeze_builtins_even_when_legacy_full_models_sent(tmp_path: Path):
    engine = PricingEngine(tmp_path)
    cfg = engine.get_config()
    engine.update_config({
        "usdToCny": 7.18,
        "channelMultipliers": cfg["channelMultipliers"],
        "models": cfg["models"],
    })
    raw = json.loads((tmp_path / "pricing.json").read_text(encoding="utf-8"))
    assert raw["usdToCny"] == 7.18
    assert raw["fxMeta"]["source"] == "manual"
    assert raw["userOverrides"] == {}
    assert raw["customModels"] == {}
    assert raw["channelMultipliers"] == {}


def test_reset_delete_models_channels_and_validation(tmp_path: Path):
    engine = PricingEngine(tmp_path)

    # Override built-in + add custom model + add custom channel
    engine.update_config({
        "channelMultipliers": {"oneapi": 0.5, "openrouter": 0.9},
        "models": {
            "deepseek-v3": {"input": 0.11, "output": 0.22},
            "qwen3-max-custom": {
                "provider": "Qwen",
                "input": 0.8,
                "output": 2.4,
                "cacheRead": 0.08,
                "cacheWrite": 0.8,
                "note": "custom test",
            },
        },
    })
    cfg = engine.get_config()
    assert cfg["models"]["deepseek-v3"]["input"] == 0.11
    assert cfg["modelMeta"]["deepseek-v3"]["origin"] == "override"
    assert cfg["modelMeta"]["qwen3-max-custom"]["origin"] == "custom"
    assert cfg["channelMultipliers"]["oneapi"] == 0.5

    # Cannot delete built-in model
    with pytest.raises(ValueError, match="Cannot delete built-in model"):
        engine.update_config({"deleteModels": ["deepseek-v3"]})

    # Reset built-in model & delete custom model & delete custom channel
    cfg2 = engine.update_config({
        "resetModels": ["deepseek-v3"],
        "deleteModels": ["qwen3-max-custom"],
        "deleteChannels": ["oneapi", "openrouter"],
    })
    assert cfg2["models"]["deepseek-v3"]["input"] == DEFAULT_PRICING_CONFIG["models"]["deepseek-v3"]["input"]
    assert cfg2["modelMeta"]["deepseek-v3"]["origin"] == "builtin"
    assert "qwen3-max-custom" not in cfg2["models"]
    assert "oneapi" not in cfg2["channelMultipliers"]
    assert cfg2["channelMultipliers"]["openrouter"] == 1.0

    # Strict validation rejects negative / NaN / Inf / bool
    for bad in (
        {"usdToCny": 0},
        {"usdToCny": -1},
        {"usdToCny": float("nan")},
        {"usdToCny": float("inf")},
        {"usdToCny": True},
        {"channelMultipliers": {"official": -0.1}},
        {"models": {"deepseek-v3": {"input": -5}}},
        {"models": {"deepseek-v3": {"output": float("inf")}}},
    ):
        with pytest.raises(ValueError):
            engine.update_config(bad)


def test_legacy_pricing_json_with_tiers_clear_tiers_and_hermes_cache_loads_cleanly(tmp_path: Path):
    """Legacy disk pricing.json containing old tiers/clearTiers/hermes_cache loads cleanly without error."""
    legacy_payload = {
        "schemaVersion": 2,
        "version": DEFAULT_PRICING_CONFIG["version"],
        "usdToCny": 7.12,
        "fxMeta": {"source": "manual", "updatedAt": "2026-12-20T00:00:00Z", "manual": True},
        "channelMultipliers": {},
        "syncedCatalog": {
            "source": "hermes_cache",
            "updatedAt": "2026-12-20T00:00:00Z",
            "models": {
                "deepseek-r1": {
                    "provider": "DeepSeek",
                    "input": 0.50,
                    "output": 2.00,
                    "cacheRead": 0.10,
                    "cacheWrite": 0.50,
                    "syncedFrom": "hermes_cache",
                    "clearTiers": True,
                }
            },
        },
        "userOverrides": {
            "gemini-4-argon": {
                "provider": "Google",
                "input": 3.5,
                "output": 18.0,
                "cacheRead": 0.15,
                "cacheWrite": 3.5,
                "note": "legacy flat",
                "clearTiers": True,
                "tiers": [{"effectiveFrom": "2026-01-01", "input": 2.0, "output": 10.0}],
            }
        },
        "customModels": {},
    }
    (tmp_path / "pricing.json").write_text(json.dumps(legacy_payload), encoding="utf-8")

    engine = PricingEngine(tmp_path)
    cfg = engine.get_config()
    assert cfg["syncMeta"]["source"] == "hermes_cache"
    assert cfg["models"]["deepseek-r1"]["input"] == 0.50
    assert cfg["models"]["gemini-4-argon"]["input"] == 3.5
    assert "hasTiers" not in cfg["modelMeta"]["gemini-4-argon"]
    assert "tiers" not in cfg["modelMeta"]["gemini-4-argon"]
    assert "tiers" not in cfg["models"]["gemini-4-argon"]
    assert "clearTiers" not in cfg["models"]["gemini-4-argon"]

    # Reset restores flat builtin rate ($4/$20) cleanly
    cfg_rst = engine.update_config({"resetModels": ["gemini-4-argon"]})
    assert cfg_rst["models"]["gemini-4-argon"]["input"] == 4.0
    assert cfg_rst["models"]["gemini-4-argon"]["output"] == 20.0
    assert "hasTiers" not in cfg_rst["modelMeta"]["gemini-4-argon"]


def test_apply_synced_catalog_respects_user_locks_and_reset_all(tmp_path: Path):
    engine = PricingEngine(tmp_path)
    engine.update_config({
        "models": {
            "deepseek-v3": {"input": 0.19},
            "my-custom": {"provider": "Mine", "input": 1.0, "output": 2.0, "cacheRead": 0.1, "cacheWrite": 1.0},
        }
    })

    res = engine.apply_synced_catalog(
        source="models_dev",
        updated_at="2026-12-25T10:00:00Z",
        models={
            "deepseek-v3": {"provider": "DeepSeek", "input": 0.25, "output": 0.40, "cacheRead": 0.02, "cacheWrite": 0.25},
            "deepseek-r1": {"provider": "DeepSeek", "input": 0.50, "output": 2.00, "cacheRead": 0.10, "cacheWrite": 0.50},
            "brand-new-model": {"provider": "OpenAI", "input": 1.5, "output": 6.0, "cacheRead": 0.15, "cacheWrite": 1.5},
            "my-custom": {"provider": "Synced", "input": 9.9, "output": 9.9, "cacheRead": 0.0, "cacheWrite": 0.0},
        },
        overwrite_locked=False,
    )
    assert res["applied"] == 2
    assert res["skippedLocked"] == 2
    cfg = res["config"]
    assert cfg["models"]["deepseek-v3"]["input"] == 0.19  # user override untouched
    assert cfg["models"]["my-custom"]["input"] == 1.0  # custom model untouched
    assert cfg["models"]["deepseek-r1"]["input"] == 0.50  # synced applied
    assert cfg["modelMeta"]["deepseek-r1"]["origin"] == "synced"
    assert cfg["modelMeta"]["brand-new-model"]["origin"] == "synced"
    assert cfg["syncMeta"]["source"] == "models_dev"
    assert cfg["syncMeta"]["modelCount"] == 2

    # overwrite_locked=True updates custom too
    res2 = engine.apply_synced_catalog(
        source="openrouter",
        updated_at="2026-12-25T11:00:00Z",
        models={"my-custom": {"provider": "Synced", "input": 9.9, "output": 9.9, "cacheRead": 0.0, "cacheWrite": 0.0}},
        overwrite_locked=True,
    )
    assert res2["applied"] == 1
    assert res2["config"]["models"]["my-custom"]["input"] == 9.9
    assert res2["config"]["modelMeta"]["my-custom"]["origin"] == "synced"

    # resetAll restores everything
    cfg_reset = engine.update_config({"resetAll": True})
    assert cfg_reset["usdToCny"] == DEFAULT_PRICING_CONFIG["usdToCny"]
    assert "brand-new-model" not in cfg_reset["models"]
    assert "my-custom" not in cfg_reset["models"]
    assert cfg_reset["modelMeta"]["deepseek-v3"]["origin"] == "builtin"
    assert cfg_reset["syncMeta"]["modelCount"] == 0


def test_import_export_and_concurrent_writes(tmp_path: Path):
    engine = PricingEngine(tmp_path)
    engine.update_config({"usdToCny": 7.15, "models": {"custom-a": {"provider": "X", "input": 1.0, "output": 2.0, "cacheRead": 0.1, "cacheWrite": 1.0}}})
    exported = engine.get_persisted_state()

    engine2 = PricingEngine(tmp_path / "second")
    imported = engine2.update_config({"importPayload": exported})
    assert imported["usdToCny"] == 7.15
    assert "custom-a" in imported["models"]

    # Concurrent thread safety smoke test
    errors: list[Exception] = []

    def worker(idx: int) -> None:
        try:
            for j in range(5):
                engine.update_config({"usdToCny": 7.0 + (idx * 0.01) + (j * 0.001)})
                _ = engine.get_state_snapshot()
        except Exception as exc:  # pragma: no cover
            errors.append(exc)

    threads = [threading.Thread(target=worker, args=(i,)) for i in range(4)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert errors == []
    assert math.isfinite(engine.get_config()["usdToCny"])


def test_consecutive_partial_updates_preserve_prior_overrides(tmp_path: Path):
    engine = PricingEngine(tmp_path)
    engine.update_config({"models": {"deepseek-v3": {"input": 0.15}}})
    cfg = engine.update_config({"models": {"deepseek-v3": {"output": 0.30}}})
    assert cfg["models"]["deepseek-v3"]["input"] == 0.15
    assert cfg["models"]["deepseek-v3"]["output"] == 0.30
    assert cfg["modelMeta"]["deepseek-v3"]["origin"] == "override"

    # Submitting a single field equal to default must NOT drop the other overridden fields
    default_out = DEFAULT_PRICING_CONFIG["models"]["deepseek-v3"]["output"]
    cfg2 = engine.update_config({"models": {"deepseek-v3": {"output": default_out}}})
    assert cfg2["models"]["deepseek-v3"]["input"] == 0.15
    assert cfg2["models"]["deepseek-v3"]["output"] == default_out
    assert cfg2["modelMeta"]["deepseek-v3"]["origin"] == "override"

    # Submitting the remaining overridden field back to default unfreezes back to builtin
    default_in = DEFAULT_PRICING_CONFIG["models"]["deepseek-v3"]["input"]
    cfg3 = engine.update_config({"models": {"deepseek-v3": {"input": default_in}}})
    assert cfg3["modelMeta"]["deepseek-v3"]["origin"] == "builtin"


def test_cache_rate_override_persists_and_honored_by_resolve_rate(tmp_path: Path):
    engine = PricingEngine(tmp_path)

    # Modifying cacheRead persists across reload and is honored by resolve_rate()
    cfg1 = engine.update_config({"models": {"gemini-4-argon": {"cacheRead": 0.05}}})
    assert cfg1["models"]["gemini-4-argon"]["cacheRead"] == 0.05
    engine_reloaded = PricingEngine(tmp_path)
    rate = engine_reloaded.resolve_rate("gemini-4-argon")
    assert rate["cacheRead"] == 0.05
    assert rate["input"] == 4.0

    # Reset restores builtin cacheRead
    cfg_rst = engine_reloaded.update_config({"resetModels": ["gemini-4-argon"]})
    assert cfg_rst["models"]["gemini-4-argon"]["cacheRead"] == 0.20


def test_source_url_meta_sync_zero_applied_reset_fx_channels_and_bad_import(tmp_path: Path):
    engine = PricingEngine(tmp_path)
    cfg = engine.update_config({
        "usdToCny": 7.55,
        "channelMultipliers": {"openrouter": 0.8, "myproxy": 0.7},
        "models": {"deepseek-v3": {"sourceUrl": "https://example.com/new"}},
    })
    assert cfg["modelMeta"]["deepseek-v3"]["sourceUrl"] == "https://example.com/new"

    # resetFx and resetChannels individually
    cfg_fx = engine.update_config({"resetFx": True})
    assert cfg_fx["usdToCny"] == DEFAULT_PRICING_CONFIG["usdToCny"]
    assert cfg_fx["fxMeta"]["source"] == "builtin"
    assert cfg_fx["channelMultipliers"]["myproxy"] == 0.7

    cfg_ch = engine.update_config({"resetChannels": True})
    assert "myproxy" not in cfg_ch["channelMultipliers"]
    assert cfg_ch["channelMultipliers"]["openrouter"] == 1.0

    # Sync applied == 0 must not overwrite previous syncedCatalog source/updatedAt
    engine.apply_synced_catalog(
        source="models_dev",
        updated_at="2026-12-25T09:00:00Z",
        models={"deepseek-r1": {"provider": "DeepSeek", "input": 0.51, "output": 2.01, "cacheRead": 0.1, "cacheWrite": 0.51}},
    )
    res_skip = engine.apply_synced_catalog(
        source="openrouter",
        updated_at="2026-12-25T10:00:00Z",
        models={"deepseek-v3": {"provider": "DeepSeek", "input": 0.25, "output": 0.40, "cacheRead": 0.02, "cacheWrite": 0.25}},
        overwrite_locked=False,
    )
    assert res_skip["applied"] == 0
    assert res_skip["skippedLocked"] == 1
    assert res_skip["config"]["syncMeta"]["source"] == "models_dev"
    assert res_skip["config"]["modelMeta"]["deepseek-r1"]["syncedFrom"] == "models_dev"

    # Invalid importPayload must raise ValueError without mutating state
    with pytest.raises(ValueError):
        engine.update_config({"importPayload": {"schemaVersion": 2, "usdToCny": -5}})
    with pytest.raises(ValueError):
        engine.update_config({"importPayload": {"schemaVersion": 2, "customModels": {"bad": {"input": "not-a-num"}}}})
    assert engine.get_config()["usdToCny"] == DEFAULT_PRICING_CONFIG["usdToCny"]


def test_exact_bare_custom_and_synced_model_billing_and_canonical_tightening(tmp_path: Path):
    engine = PricingEngine(tmp_path)
    engine.update_config(
        {
            "models": {
                "qwen3-max-custom": {
                    "provider": "Qwen",
                    "input": 1.6,
                    "output": 6.4,
                    "cacheRead": 0.16,
                    "cacheWrite": 1.6,
                },
                "gpt-5-pro": {
                    "provider": "OpenAI",
                    "input": 15.0,
                    "output": 120.0,
                    "cacheRead": 1.5,
                    "cacheWrite": 15.0,
                },
                "glm-4-flash": {
                    "provider": "Zhipu",
                    "input": 0.02,
                    "output": 0.08,
                    "cacheRead": 0.002,
                    "cacheWrite": 0.02,
                },
                "claude-opus-4-9": {
                    "provider": "Anthropic",
                    "input": 6.0,
                    "output": 30.0,
                    "cacheRead": 0.6,
                    "cacheWrite": 7.5,
                },
            }
        }
    )

    # Exact/bare lookup beats broad family canonicalization and returns exact matched_key as canonical
    for raw_model, expected_key, expected_in in (
        ("qwen/qwen3-max-custom", "qwen3-max-custom", 1.6),
        ("openai/gpt-5-pro-2025-10-01", "gpt-5-pro", 15.0),
        ("zhipu/glm-4-flash", "glm-4-flash", 0.02),
        ("anthropic/claude-opus-4-9-20260601", "claude-opus-4-9", 6.0),
    ):
        rate = engine.resolve_rate(raw_model)
        assert rate["matched"] is True
        assert rate["canonical"] == expected_key
        assert rate["input"] == expected_in

    # Tightened canonicalize_model rules do not collapse distinct tiers onto wrong families
    assert canonicalize_model("qwen/qwen3-coder-plus") == "qwen3-coder"
    assert canonicalize_model("qwen/qwen3-max") == "qwen3-max"
    assert canonicalize_model("qwen/qwen3-235b-a22b") == "qwen3-235b-a22b"
    assert canonicalize_model("openai/gpt-5-pro") == "gpt-5-pro"
    assert canonicalize_model("openai/gpt-5-realtime") == "gpt-5-realtime"
    assert canonicalize_model("openai/gpt-5-mini-2025-08-07") == "gpt-5-mini"
    assert canonicalize_model("openai/gpt-5-nano") == "gpt-5-nano"
    assert canonicalize_model("openai/gpt-5.2-codex") == "gpt-5"
    assert canonicalize_model("zhipu/glm-4-flash") == "glm-4-flash"
    assert canonicalize_model("zhipu/glm-4.6") == "glm-4.7"
    assert canonicalize_model("openai/gpt-4o-realtime-preview") == "gpt-4o-realtime"
    assert canonicalize_model("openai/gpt-4o-audio-preview") == "gpt-4o-audio"
    assert canonicalize_model("anthropic/claude-opus-4-9") == "claude-opus-4-8"
    assert canonicalize_model("anthropic/claude-opus-4-1") == "claude-opus-4-1"
    # Single-letter suffixes like -d/-n/-w are NOT stripped
    assert canonicalize_model("custom/my-model-d") == "my-model-d"
    assert canonicalize_model("anthropic/claude-sonnet-4-5-20250929-thinking-sg") == "claude-sonnet-4-5"


def test_local_proxy_vs_ollama_bedrock_and_o_model_regex(tmp_path: Path):
    engine = PricingEngine(tmp_path)

    # 1. Paid local proxy (actual_cost_usd > 0) must NEVER be zeroed as LOCAL
    assert is_local_inference("deepseek-v3", "custom", "http://127.0.0.1:4000/v1", actual_cost_usd=0.05) is False
    assert resolve_vendor("deepseek-v3", "custom", "http://127.0.0.1:4000/v1", actual_cost_usd=0.05) == "DEEPSEEK"

    # 2. Cloud-only models via localhost proxy port resolve to true cloud vendor
    assert is_local_inference("claude-sonnet-4-5", "custom", "http://127.0.0.1:4000/v1") is False
    assert resolve_vendor("claude-sonnet-4-5", "custom", "http://127.0.0.1:4000/v1") == "ANTHROPIC"
    r_proxy = engine.resolve_rate("claude-sonnet-4-5", billing_provider="custom", billing_base_url="http://127.0.0.1:4000/v1")
    assert r_proxy["isLocal"] is False
    assert r_proxy["input"] == 3.0

    assert resolve_vendor("gpt-5", "litellm", "http://localhost:8080/v1") == "OPENAI"
    assert resolve_vendor("gemini-2.5-pro", "oneapi", "http://127.0.0.1:3000/v1") == "GOOGLE"

    # 3. Ollama (11434), LM Studio (1234), explicit local runtimes & LAN IPs stay LOCAL
    assert is_local_inference("llama3:8b", "ollama", "http://127.0.0.1:11434/v1") is True
    assert is_local_inference("qwen3:32b", "ollama", "http://192.168.1.50:11434/v1") is True
    assert is_local_inference("qwen3:32b", "", "http://192.168.1.50:11434/v1") is True
    assert is_local_inference("mistral-7b", "lmstudio", "http://127.0.0.1:1234/v1") is True
    assert is_local_inference("llama-3.1-8b", "tgi", "http://10.0.0.12:8000/v1") is True
    assert resolve_vendor("ollama/qwen3:8b", "", "") == "LOCAL"

    # 4. Bedrock cross-region IDs strip region+vendor prefix and -vN:M version tag
    assert canonicalize_model("us.anthropic.claude-sonnet-4-5-20250929-v1:0") == "claude-sonnet-4-5"
    assert canonicalize_model("eu.anthropic.claude-opus-4-5-20251101-v1:0") == "claude-opus-4-8"
    assert canonicalize_model("bedrock/us.anthropic.claude-sonnet-4-5-20250929-v1:0") == "claude-sonnet-4-5"
    assert resolve_vendor("us.anthropic.claude-sonnet-4-5-20250929-v1:0") == "ANTHROPIC"
    r_br = engine.resolve_rate("us.anthropic.claude-sonnet-4-5-20250929-v1:0")
    assert r_br["matched"] is True
    assert r_br["canonical"] == "claude-sonnet-4-5"

    # 5. _O_MODEL_RE is anchored & runs after explicit brands
    assert resolve_vendor("qwen-o3-preview") == "QWEN"
    assert resolve_vendor("custom-o3-variant") == "OTHER"
    assert resolve_vendor("o3-mini") == "OPENAI"
    assert resolve_vendor("openai/o4-mini") == "OPENAI"


def test_corrupt_pricing_json_backup_and_user_overrides_beat_custom_models(tmp_path: Path):
    # 1. Corrupt pricing.json is NOT masked on load and is backed up before overwrite
    corrupt_dir = tmp_path / "corrupt_case"
    corrupt_dir.mkdir()
    pfile = corrupt_dir / "pricing.json"
    corrupt_bytes = "{broken json!!!"
    pfile.write_text(corrupt_bytes, encoding="utf-8")

    engine = PricingEngine(corrupt_dir)
    assert engine._mtime_ns == -1
    assert engine._corrupt_on_disk is True
    # Subsequent update backs up corrupt file before writing valid JSON
    engine.update_config({"usdToCny": 7.11})
    backups = list(corrupt_dir.glob("pricing.json.corrupt.*.bak"))
    assert len(backups) == 1
    assert backups[0].read_text(encoding="utf-8") == corrupt_bytes
    assert json.loads(pfile.read_text(encoding="utf-8"))["usdToCny"] == 7.11

    # 2. userOverrides always beats customModels on overlapping keys
    overlap_dir = tmp_path / "overlap_case"
    overlap_dir.mkdir()
    (overlap_dir / "pricing.json").write_text(
        json.dumps(
            {
                "schemaVersion": 2,
                "syncedCatalog": {
                    "source": "openrouter",
                    "updatedAt": "2026-12-25T00:00:00Z",
                    "models": {
                        "my-synced-model": {
                            "provider": "OpenAI",
                            "input": 1.0,
                            "output": 2.0,
                            "cacheRead": 0.1,
                            "cacheWrite": 1.0,
                        }
                    },
                },
                "userOverrides": {
                    "deepseek-v3": {"provider": "DeepSeek", "input": 0.12, "output": 0.24, "cacheRead": 0.01, "cacheWrite": 0.12},
                    "my-synced-model": {"provider": "OpenAI", "input": 3.33, "output": 6.66, "cacheRead": 0.3, "cacheWrite": 3.33},
                },
                "customModels": {
                    "deepseek-v3": {"provider": "DeepSeek", "input": 9.99, "output": 9.99, "cacheRead": 0.9, "cacheWrite": 9.99},
                    "my-synced-model": {"provider": "Custom", "input": 8.88, "output": 8.88, "cacheRead": 0.8, "cacheWrite": 8.88},
                },
            }
        ),
        encoding="utf-8",
    )
    eng2 = PricingEngine(overlap_dir)
    cfg = eng2.get_config()
    assert cfg["models"]["deepseek-v3"]["input"] == 0.12
    assert cfg["modelMeta"]["deepseek-v3"]["origin"] == "override"
    assert cfg["models"]["my-synced-model"]["input"] == 3.33
    assert cfg["modelMeta"]["my-synced-model"]["origin"] == "override"


def test_phase2_version_fx_rate_readonly_snapshot_and_flat_rates(tmp_path: Path):
    engine = PricingEngine(tmp_path)
    v0 = engine.get_version()
    assert isinstance(v0, tuple) and len(v0) == 2
    assert engine.get_fx_rate() == DEFAULT_PRICING_CONFIG["usdToCny"]

    v_snap, ro_cfg = engine.get_readonly_snapshot()
    assert v_snap == v0
    assert "gemini-4-argon" in ro_cfg["models"]
    assert not hasattr(engine, "_parsed_tiers")
    assert "tiers" not in ro_cfg["models"]["gemini-4-argon"]

    # Flat pricing applies consistently across historical and current timestamps while preserving ts_ms/ts signature
    nov_ms = 1793491200_000.0  # 2026-11-01T00:00:00Z
    dec_ms = 1796947200_000.0  # 2026-12-11T00:00:00Z
    r_nov = engine.resolve_rate("gemini-4-argon", ts_ms=nov_ms)
    r_dec = engine.resolve_rate("gemini-4-argon", ts_ms=dec_ms)
    assert r_nov["input"] == 4.0 and r_nov["output"] == 20.0
    assert r_dec["input"] == 4.0 and r_dec["output"] == 20.0

    # Updating FX bumps write_gen version and updates get_fx_rate()
    engine.update_config({"usdToCny": 7.05})
    v1 = engine.get_version()
    assert v1[1] > v0[1]
    assert engine.get_fx_rate() == 7.05


def test_default_fx_is_7_and_builtin_fx_follows_default_across_load_and_import(tmp_path: Path):
    assert DEFAULT_PRICING_CONFIG["usdToCny"] == 7.0

    # 1. Existing persisted pricing.json with old builtin 7.25 migrates cleanly to 7.0
    disk_dir = tmp_path / "builtin_disk"
    disk_dir.mkdir()
    (disk_dir / "pricing.json").write_text(
        json.dumps(
            {
                "schemaVersion": 2,
                "version": DEFAULT_PRICING_CONFIG["version"],
                "usdToCny": 7.25,
                "fxMeta": {"source": "builtin", "updatedAt": "", "manual": False},
                "channelMultipliers": {},
                "syncedCatalog": {"source": "", "updatedAt": "", "models": {}},
                "userOverrides": {},
                "customModels": {},
            }
        ),
        encoding="utf-8",
    )
    eng_disk = PricingEngine(disk_dir)
    assert eng_disk.get_fx_rate() == 7.0
    assert eng_disk.get_config()["usdToCny"] == 7.0
    assert eng_disk.get_config()["fxMeta"]["source"] == "builtin"

    # 2. Strict importPayload with old builtin 7.25 also normalizes to 7.0 immediately and persists consistently
    imp_dir = tmp_path / "builtin_import"
    imp_dir.mkdir()
    eng_imp = PricingEngine(imp_dir)
    imported = eng_imp.update_config(
        {
            "importPayload": {
                "schemaVersion": 2,
                "usdToCny": 7.25,
                "fxMeta": {"source": "builtin", "updatedAt": "", "manual": False},
                "channelMultipliers": {},
                "userOverrides": {},
                "customModels": {},
            }
        }
    )
    assert imported["usdToCny"] == 7.0
    assert imported["fxMeta"]["source"] == "builtin"
    eng_imp_reloaded = PricingEngine(imp_dir)
    assert eng_imp_reloaded.get_fx_rate() == 7.0

    # 3. Manual or live-synced FX rates are preserved untouched on both load and import
    manual_dir = tmp_path / "manual_preserve"
    manual_dir.mkdir()
    (manual_dir / "pricing.json").write_text(
        json.dumps(
            {
                "schemaVersion": 2,
                "usdToCny": 7.18,
                "fxMeta": {"source": "manual", "updatedAt": "", "manual": True},
            }
        ),
        encoding="utf-8",
    )
    assert PricingEngine(manual_dir).get_fx_rate() == 7.18

    synced_dir = tmp_path / "synced_preserve"
    synced_dir.mkdir()
    (synced_dir / "pricing.json").write_text(
        json.dumps(
            {
                "schemaVersion": 2,
                "usdToCny": 6.68,
                "fxMeta": {"source": "frankfurter", "updatedAt": "2026-12-28", "manual": False},
            }
        ),
        encoding="utf-8",
    )
    eng_synced = PricingEngine(synced_dir)
    assert eng_synced.get_fx_rate() == 6.68
    assert eng_synced.get_config()["fxMeta"]["source"] == "frankfurter"


def test_four_bucket_reasoning_subset_billing_and_raw_reader_contract(tmp_path: Path):
    """T1 AC: reasoning_tokens is a subset of output_tokens (no double-billing or total inflation),
    reasoning > output flags reasoningAnomaly without fabricating tokens, aux rows never inherit
    main-loop route, and cost_status='included' / confirmed actual / hermes_estimate map cleanly."""
    import sqlite3
    import time

    from dashboard.agent_monitor_core.raw_reader import RawHermesReader

    data_dir = tmp_path / "data"
    hermes_home = tmp_path / "hermes"
    hermes_home.mkdir()
    engine = PricingEngine(data_dir)

    # 1. PricingEngine.calculate_cost: reasoning_tokens must NOT be added to output_tokens
    # gemini-4-neon rates: input=$3, output=$15, cacheRead=$0.15, cacheWrite=$3
    c1 = engine.calculate_cost(
        model="gemini-4-neon",
        input_tokens=400_000,
        output_tokens=100_000,
        cache_read_tokens=1_000_000,
        cache_write_tokens=50_000,
        reasoning_tokens=60_000,
    )
    # Expected: (0.4*3 + 0.1*15 + 1.0*0.15 + 0.05*3) = 1.2 + 1.5 + 0.15 + 0.15 = 3.00 USD
    assert c1["matched"] is True
    assert c1["costUsd"] == pytest.approx(3.0, abs=1e-6)
    # Cache savings: 1.0M * (3.0 - 0.15) = 2.85 USD
    assert c1["cacheSavingsUsd"] == pytest.approx(2.85, abs=1e-6)

    # reasoning > output still strictly bills stored output_tokens (no fabrication)
    c_anom = engine.calculate_cost(
        model="gemini-4-neon",
        input_tokens=0,
        output_tokens=10_000,
        reasoning_tokens=40_000,
    )
    assert c_anom["costUsd"] == pytest.approx(0.15, abs=1e-6)

    # Zero 4-bucket fallback_total_tokens still splits 80/20 even if reasoning_tokens is non-zero
    c_fb = engine.calculate_cost(
        model="gemini-4-neon",
        input_tokens=0,
        output_tokens=0,
        cache_read_tokens=0,
        cache_write_tokens=0,
        reasoning_tokens=5_000,
        fallback_total_tokens=100_000,
    )
    # 80k * $3/1M + 20k * $15/1M = 0.24 + 0.30 = 0.54 USD
    assert c_fb["costUsd"] == pytest.approx(0.54, abs=1e-6)

    # 2. RawHermesReader contract across all pricing sources, aux route isolation, and reasoningAnomaly
    now_s = time.time()
    db_path = hermes_home / "state.db"
    conn = sqlite3.connect(str(db_path))
    conn.executescript(
        """
        CREATE TABLE sessions (
            id TEXT PRIMARY KEY, parent_session_id TEXT, source TEXT, display_name TEXT,
            title TEXT, model TEXT, billing_provider TEXT, billing_base_url TEXT,
            billing_mode TEXT, started_at REAL, ended_at REAL, last_activity_at REAL,
            end_reason TEXT, message_count INTEGER, tool_call_count INTEGER, api_call_count INTEGER,
            input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER,
            cache_write_tokens INTEGER, reasoning_tokens INTEGER, cwd TEXT,
            git_repo_root TEXT, git_branch TEXT, estimated_cost_usd REAL,
            actual_cost_usd REAL, cost_status TEXT, cost_source TEXT, project_id TEXT
        );
        CREATE TABLE session_model_usage (
            session_id TEXT, model TEXT, billing_provider TEXT, billing_base_url TEXT,
            billing_mode TEXT, task TEXT, api_call_count INTEGER,
            input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER,
            cache_write_tokens INTEGER, reasoning_tokens INTEGER,
            estimated_cost_usd REAL, actual_cost_usd REAL,
            cost_status TEXT, cost_source TEXT, first_seen REAL, last_seen REAL
        );
        """
    )
    conn.execute(
        """INSERT INTO sessions VALUES (
            'sess-t1', '', 'local', '', 'Main Session', 'gemini-4-neon', 'custom',
            'https://proxy.example/v1', '', ?, NULL, ?, '', 10, 2, 10,
            400000, 100000, 1000000, 50000, 60000, '/home/user', '', '', 0.0, 0.0, 'unknown', 'none', ''
        )""",
        (now_s - 60, now_s),
    )
    # Main catalog row with cache_write + reasoning
    conn.execute(
        """INSERT INTO session_model_usage VALUES (
            'sess-t1', 'gemini-4-neon', 'custom', 'https://proxy.example/v1', '', '', 10,
            400000, 100000, 1000000, 50000, 60000, 0.0, 0.0, 'unknown', 'none', ?, ?
        )""",
        (now_s - 60, now_s),
    )
    # Aux row with missing model/route: MUST NOT inherit main loop's gemini-4-neon / custom / proxy url
    conn.execute(
        """INSERT INTO session_model_usage VALUES (
            'sess-t1', '', '', '', '', 'vision', 2,
            10000, 2000, 0, 0, 1000, 0.0, 0.0, '', '', ?, ?
        )""",
        (now_s - 50, now_s - 50),
    )
    # Subscription-included row: cost_status='included' must be $0 and costPriced=True, pricingSource='included'
    conn.execute(
        """INSERT INTO session_model_usage VALUES (
            'sess-t1', 'gemini-4-neon', 'nous', '', 'subscription_included', 'compression', 1,
            50000, 5000, 0, 0, 2000, 0.0, 0.0, 'included', 'none', ?, ?
        )""",
        (now_s - 40, now_s - 40),
    )
    # Legacy anomaly row (reasoning > output): strictly bills output, flags reasoningAnomaly=True
    conn.execute(
        """INSERT INTO session_model_usage VALUES (
            'sess-t1', 'gemini-4-neon', 'custom', 'https://proxy.example/v1', '', 'approval', 1,
            1000, 10000, 0, 0, 40000, 0.0, 0.0, 'unknown', 'none', ?, ?
        )""",
        (now_s - 30, now_s - 30),
    )
    # Uncatalogued model with positive actual_cost_usd: pricingSource='actual', costPriced=True, pricingMatched=False
    conn.execute(
        """INSERT INTO session_model_usage VALUES (
            'sess-t1', 'vendor/mystery-paid-model', 'openrouter', '', '', 'title_generation', 1,
            1000, 500, 0, 0, 100, 0.0, 0.0123, 'actual', 'provider_cost_api', ?, ?
        )""",
        (now_s - 20, now_s - 20),
    )
    # Uncatalogued model with positive estimated_cost_usd only: pricingSource='hermes_estimate', costPriced=True
    conn.execute(
        """INSERT INTO session_model_usage VALUES (
            'sess-t1', 'vendor/mystery-est-model', 'openrouter', '', '', 'side_question', 1,
            2000, 500, 0, 0, 0, 0.0045, 0.0, 'estimated', 'official_docs_snapshot', ?, ?
        )""",
        (now_s - 10, now_s - 10),
    )
    # Confirmed $0 actual cost (provider free tier): must NOT fabricate cache savings or catalog price
    conn.execute(
        """INSERT INTO session_model_usage VALUES (
            'sess-t1', 'gemini-4-neon', 'openrouter', '', '', 'free_tier_task', 1,
            10000, 2000, 50000, 0, 500, 0.0, 0.0, 'actual', 'provider_cost_api', ?, ?
        )""",
        (now_s - 5, now_s - 5),
    )
    # Session-fallback row with billing_mode='subscription_included' (no SMU row)
    conn.execute(
        """INSERT INTO sessions VALUES (
            'sess-t1-fallback-incl', '', 'local', '', 'Included Fallback', 'gemini-4-neon', 'nous',
            '', 'subscription_included', ?, NULL, ?, '', 2, 0, 2,
            20000, 5000, 0, 0, 2000, '/home/user', '', '', 0.0, 0.0, '', '', ''
        )""",
        (now_s - 15, now_s - 15),
    )
    # Mid-session billing-mode switch: session row holds subscription_included + included,
    # while the same session has BOTH a subscription_included main SMU row AND a pay-as-you-go (billing_mode='')
    # main SMU row + a local Ollama row + an included row with positive overage actual_cost_usd +
    # a corrupt NULL actual_cost_usd row with cost_status='actual'.
    conn.execute(
        """INSERT INTO sessions VALUES (
            'sess-t1-switch', '', 'local', '', 'Switched Route Session', 'gemini-4-neon', 'nous',
            'http://127.0.0.1:11434/v1', 'subscription_included', ?, NULL, ?, '', 8, 0, 8,
            100000, 20000, 0, 0, 0, '/home/user', '', '', 0.0, 0.0, 'included', 'none', ''
        )""",
        (now_s - 25, now_s - 1),
    )
    # 1) Included main SMU row
    conn.execute(
        """INSERT INTO session_model_usage VALUES (
            'sess-t1-switch', 'gemini-4-neon', 'nous', '', 'subscription_included', '', 3,
            50000, 10000, 0, 0, 0, 0.0, 0.0, 'included', 'none', ?, ?
        )""",
        (now_s - 25, now_s - 20),
    )
    # 2) Pay-as-you-go main SMU row (same model & provider, billing_mode='', billing_base_url='', cost_status=''):
    #    MUST NOT inherit sessions.billing_mode='subscription_included', sessions.cost_status='included',
    #    or sessions.billing_base_url='http://127.0.0.1:11434/v1', and MUST get a distinct rec_id!
    conn.execute(
        """INSERT INTO session_model_usage VALUES (
            'sess-t1-switch', 'gemini-4-neon', 'nous', '', '', '', 2,
            100000, 10000, 0, 0, 0, 0.0, 0.0, '', '', ?, ?
        )""",
        (now_s - 18, now_s - 10),
    )
    # 3) Local Ollama row: pricingSource='local', costPriced=True, costUsd=0.0
    conn.execute(
        """INSERT INTO session_model_usage VALUES (
            'sess-t1-switch', 'qwen3:32b', 'ollama', 'http://127.0.0.1:11434/v1', '', '', 1,
            30000, 5000, 0, 0, 0, 0.0, 0.0, 'unknown', 'none', ?, ?
        )""",
        (now_s - 9, now_s - 9),
    )
    # 4) Included row WITH positive overage actual_cost_usd > 0 -> must take actual
    conn.execute(
        """INSERT INTO session_model_usage VALUES (
            'sess-t1-switch', 'gemini-4-neon', 'nous', '', 'subscription_included', 'overage_task', 1,
            20000, 2000, 0, 0, 0, 0.0, 0.42, 'included', 'provider_cost_api', ?, ?
        )""",
        (now_s - 8, now_s - 8),
    )
    # 5) Corrupt NULL actual_cost_usd with cost_status='actual': MUST NOT be treated as confirmed $0 actual
    conn.execute(
        """INSERT INTO session_model_usage VALUES (
            'sess-t1-switch', 'gemini-4-neon', 'openrouter', '', '', 'null_actual_task', 1,
            100000, 0, 0, 0, 0, 0.0, NULL, 'actual', 'provider_cost_api', ?, ?
        )""",
        (now_s - 7, now_s - 7),
    )
    conn.commit()
    conn.close()

    reader = RawHermesReader(hermes_home, engine)
    snap = reader.get_snapshot(include_all_profiles=False)
    by_key = {(r["sessionId"], r["taskTag"]): r for r in snap["usageRecords"] if r["sessionId"] != "sess-t1-switch"}

    main_r = by_key[("sess-t1", "")]
    assert main_r["tokens"] == 400_000 + 100_000 + 1_000_000 + 50_000  # 1,550,000 (NO +60,000 reasoning)
    assert main_r["costUsd"] == pytest.approx(3.0, abs=1e-6)
    assert main_r["pricingSource"] == "catalog"
    assert main_r["costPriced"] is True
    assert main_r["reasoningAnomaly"] is False

    aux_unknown = by_key[("sess-t1", "vision")]
    assert aux_unknown["model"] == "unknown"
    assert aux_unknown["billingProvider"] == ""
    assert aux_unknown["billingBaseUrl"] == ""
    assert aux_unknown["tokens"] == 12_000
    assert aux_unknown["costUsd"] == 0.0
    assert aux_unknown["pricingSource"] == "unpriced"
    assert aux_unknown["costPriced"] is False

    incl = by_key[("sess-t1", "compression")]
    assert incl["costUsd"] == 0.0
    assert incl["pricingSource"] == "included"
    assert incl["costPriced"] is True

    anom = by_key[("sess-t1", "approval")]
    assert anom["tokens"] == 11_000  # 1000 + 10000, NOT +40000
    assert anom["reasoningAnomaly"] is True
    assert anom["costUsd"] == pytest.approx((1000 * 3.0 + 10000 * 15.0) / 1_000_000.0, abs=1e-6)

    paid = by_key[("sess-t1", "title_generation")]
    assert paid["costUsd"] == pytest.approx(0.0123, abs=1e-6)
    assert paid["pricingMatched"] is False
    assert paid["pricingSource"] == "actual"
    assert paid["costPriced"] is True

    est = by_key[("sess-t1", "side_question")]
    assert est["costUsd"] == pytest.approx(0.0045, abs=1e-6)
    assert est["pricingMatched"] is False
    assert est["pricingSource"] == "hermes_estimate"
    assert est["costPriced"] is True

    free_actual = by_key[("sess-t1", "free_tier_task")]
    assert free_actual["costUsd"] == 0.0
    assert free_actual["cacheSavingsUsd"] == 0.0
    assert free_actual["pricingSource"] == "actual"
    assert free_actual["costPriced"] is True

    fb_incl = by_key[("sess-t1-fallback-incl", "")]
    assert fb_incl["costUsd"] == 0.0
    assert fb_incl["pricingSource"] == "included"
    assert fb_incl["costPriced"] is True
    assert fb_incl["tokens"] == 25_000

    # Verify switched-route session: all 5 SMU rows kept distinct IDs and accurate pricingSources
    sw_rows = [r for r in snap["usageRecords"] if r["sessionId"] == "sess-t1-switch"]
    assert len(sw_rows) == 5
    assert len({r["id"] for r in sw_rows}) == 5  # zero PK rec_id collisions!

    sw_main_rows = [r for r in sw_rows if r["taskTag"] == "" and r["model"] == "gemini-4-neon"]
    assert len(sw_main_rows) == 2
    by_src = {r["pricingSource"]: r for r in sw_main_rows}
    assert set(by_src.keys()) == {"included", "catalog"}
    assert by_src["included"]["costUsd"] == 0.0
    assert by_src["included"]["costPriced"] is True
    # Pay-as-you-go row: 100k*$3 + 10k*$15 = $0.45 (not zeroed by sessions.billing_mode or localhost URL!)
    assert by_src["catalog"]["costUsd"] == pytest.approx(0.45, abs=1e-6)
    assert by_src["catalog"]["billingBaseUrl"] == ""
    assert by_src["catalog"]["costPriced"] is True

    sw_local = next(r for r in sw_rows if r["model"] == "qwen3:32b")
    assert sw_local["provider"] == "LOCAL"
    assert sw_local["pricingSource"] == "local"
    assert sw_local["costPriced"] is True
    assert sw_local["costUsd"] == 0.0

    sw_overage = next(r for r in sw_rows if r["taskTag"] == "overage_task")
    assert sw_overage["pricingSource"] == "actual"
    assert sw_overage["costUsd"] == pytest.approx(0.42, abs=1e-6)
    assert sw_overage["costPriced"] is True

    sw_null_actual = next(r for r in sw_rows if r["taskTag"] == "null_actual_task")
    # NULL actual_cost_usd must NOT trigger confirmed $0 actual; falls through to catalog ($0.30)
    assert sw_null_actual["pricingSource"] == "catalog"
    assert sw_null_actual["costUsd"] == pytest.approx(0.30, abs=1e-6)
