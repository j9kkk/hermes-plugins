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
    assert cfg["modelMeta"]["gemini-4-argon"]["hasTiers"] is True
    assert len(cfg["modelMeta"]["gemini-4-argon"]["tiers"]) == 2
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


def test_tiered_model_note_edit_preserves_tiers_and_price_edit_clears_tiers(tmp_path: Path):
    engine = PricingEngine(tmp_path)
    # Editing only note preserves tiers
    cfg1 = engine.update_config({
        "models": {"gemini-4-argon": {"note": "custom note only", "clearTiers": False}}
    })
    assert cfg1["modelMeta"]["gemini-4-argon"]["hasTiers"] is True

    # Editing input clears tiers
    cfg2 = engine.update_config({
        "models": {"gemini-4-argon": {"input": 3.5, "output": 18.0}}
    })
    assert cfg2["modelMeta"]["gemini-4-argon"]["hasTiers"] is False

    # Reset restores tiers
    cfg3 = engine.update_config({"resetModels": ["gemini-4-argon"]})
    assert cfg3["modelMeta"]["gemini-4-argon"]["hasTiers"] is True


def test_apply_synced_catalog_respects_user_locks_and_reset_all(tmp_path: Path):
    engine = PricingEngine(tmp_path)
    engine.update_config({
        "models": {
            "deepseek-v3": {"input": 0.19},
            "my-custom": {"provider": "Mine", "input": 1.0, "output": 2.0, "cacheRead": 0.1, "cacheWrite": 1.0},
        }
    })

    res = engine.apply_synced_catalog(
        source="hermes_cache",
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
    assert cfg["syncMeta"]["source"] == "hermes_cache"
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


def test_tiers_clearing_cache_rates_and_explicit_clear_tiers(tmp_path: Path):
    engine = PricingEngine(tmp_path)

    # 1. Explicit clearTiers: True without changing numeric rates clears tiers and persists across reload
    cfg1 = engine.update_config({"models": {"gemini-4-argon": {"note": "flat", "clearTiers": True}}})
    assert cfg1["modelMeta"]["gemini-4-argon"]["hasTiers"] is False
    engine_reloaded = PricingEngine(tmp_path)
    assert engine_reloaded.get_config()["modelMeta"]["gemini-4-argon"]["hasTiers"] is False

    # Reset back to tiered builtin
    cfg_rst = engine_reloaded.update_config({"resetModels": ["gemini-4-argon"]})
    assert cfg_rst["modelMeta"]["gemini-4-argon"]["hasTiers"] is True

    # 2. Modifying cacheRead on a tiered model clears tiers and is honored by resolve_rate()
    cfg2 = engine_reloaded.update_config({"models": {"gemini-4-argon": {"cacheRead": 0.05}}})
    assert cfg2["modelMeta"]["gemini-4-argon"]["hasTiers"] is False
    rate = engine_reloaded.resolve_rate("gemini-4-argon")
    assert rate["cacheRead"] == 0.05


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
        source="hermes_cache",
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
    assert res_skip["config"]["syncMeta"]["source"] == "hermes_cache"
    assert res_skip["config"]["modelMeta"]["deepseek-r1"]["syncedFrom"] == "hermes_cache"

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


def test_phase2_version_fx_rate_readonly_snapshot_and_preparsed_tiers(tmp_path: Path):
    engine = PricingEngine(tmp_path)
    v0 = engine.get_version()
    assert isinstance(v0, tuple) and len(v0) == 2
    assert engine.get_fx_rate() == DEFAULT_PRICING_CONFIG["usdToCny"]

    v_snap, ro_cfg = engine.get_readonly_snapshot()
    assert v_snap == v0
    assert "gemini-4-argon" in ro_cfg["models"]
    # Internal pre-parsed tiers are populated and never leak private keys into public config
    assert "gemini-4-argon" in engine._parsed_tiers
    assert "_parsedTiers" not in ro_cfg["models"]["gemini-4-argon"]

    # Pre-parsed tiers select exact intro vs Dec 2026 rates
    nov_ms = 1793491200_000.0  # 2026-11-01T00:00:00Z
    dec_ms = 1796947200_000.0  # 2026-12-11T00:00:00Z
    r_nov = engine.resolve_rate("gemini-4-argon", ts_ms=nov_ms)
    r_dec = engine.resolve_rate("gemini-4-argon", ts_ms=dec_ms)
    assert r_nov["input"] == 2.0 and r_nov["output"] == 10.0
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
