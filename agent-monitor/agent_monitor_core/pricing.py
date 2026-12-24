"""Official per-1M token USD pricing engine for Agent Monitor.

Supports date-tiered official pricing, channel discount multipliers, canonical
model ID normalization, and persistent user edits in ``pricing.json``.
"""
from __future__ import annotations

import copy
import json
import math
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

DEFAULT_PRICING_CONFIG: dict[str, Any] = {
    "version": "2026-12-official-v2",
    "usdToCny": 7.25,
    "channelMultipliers": {
        "official": 1.0,
        "custom": 1.0,
        "openrouter": 1.0,
        "deepseek": 1.0,
        "openai": 1.0,
        "anthropic": 1.0,
        "google": 1.0,
        "xai": 1.0,
        "moonshot": 1.0,
        "qwen": 1.0,
        "zhipu": 1.0,
        "minimax": 1.0,
    },
    "models": {
        "deepseek-v4.1-flash": {
            "provider": "DeepSeek",
            "input": 0.15,
            "output": 0.60,
            "cacheRead": 0.003,
            "cacheWrite": 0.15,
            "note": "DeepSeek V4.1 Flash / deepseek-flash (off-peak list)",
            "sourceUrl": "https://api-docs.deepseek.com/quick_start/pricing",
        },
        "deepseek-v4-pro": {
            "provider": "DeepSeek",
            "input": 0.66,
            "output": 1.98,
            "cacheRead": 0.022,
            "cacheWrite": 0.66,
            "note": "DeepSeek V4 Pro (off-peak list)",
            "sourceUrl": "https://api-docs.deepseek.com/quick_start/pricing",
        },
        "deepseek-v3": {
            "provider": "DeepSeek",
            "input": 0.28,
            "output": 0.42,
            "cacheRead": 0.028,
            "cacheWrite": 0.28,
            "note": "DeepSeek V3 / deepseek-chat official list",
            "sourceUrl": "https://api-docs.deepseek.com/quick_start/pricing",
        },
        "deepseek-r1": {
            "provider": "DeepSeek",
            "input": 0.55,
            "output": 2.19,
            "cacheRead": 0.14,
            "cacheWrite": 0.55,
            "note": "DeepSeek R1 / deepseek-reasoner official list",
            "sourceUrl": "https://api-docs.deepseek.com/quick_start/pricing",
        },
        "gemini-4-neon": {
            "provider": "Google",
            "input": 3.00,
            "output": 15.00,
            "cacheRead": 0.15,
            "cacheWrite": 3.00,
            "note": "Gemini 4 Neon official list",
            "sourceUrl": "https://ai.google.dev/gemini-api/docs/pricing",
        },
        "gemini-4-hydrogen": {
            "provider": "Google",
            "input": 1.50,
            "output": 7.50,
            "cacheRead": 0.075,
            "cacheWrite": 1.50,
            "note": "Gemini 4 Hydrogen official list",
            "sourceUrl": "https://ai.google.dev/gemini-api/docs/pricing",
        },
        "gemini-4-argon": {
            "provider": "Google",
            "input": 4.00,
            "output": 20.00,
            "cacheRead": 0.20,
            "cacheWrite": 4.00,
            "tiers": [
                {"effectiveFrom": "2026-01-01", "input": 2.00, "output": 10.00, "cacheRead": 0.10, "cacheWrite": 2.00},
                {"effectiveFrom": "2026-12-01", "input": 4.00, "output": 20.00, "cacheRead": 0.20, "cacheWrite": 4.00},
            ],
            "note": "Gemini 4 Argon ($2/$10 intro thru Nov 2026, $4/$20 from Dec 1)",
            "sourceUrl": "https://ai.google.dev/gemini-api/docs/pricing",
        },
        "gemini-4-carbon": {
            "provider": "Google",
            "input": 4.00,
            "output": 20.00,
            "cacheRead": 0.20,
            "cacheWrite": 4.00,
            "tiers": [
                {"effectiveFrom": "2026-01-01", "input": 2.00, "output": 10.00, "cacheRead": 0.10, "cacheWrite": 2.00},
                {"effectiveFrom": "2026-12-01", "input": 4.00, "output": 20.00, "cacheRead": 0.20, "cacheWrite": 4.00},
            ],
            "note": "Gemini 4 Carbon ($2/$10 intro thru Nov 2026, $4/$20 from Dec 1)",
            "sourceUrl": "https://ai.google.dev/gemini-api/docs/pricing",
        },
        "gemini-3.8-flash": {
            "provider": "Google",
            "input": 0.75,
            "output": 3.75,
            "cacheRead": 0.075,
            "cacheWrite": 0.75,
            "note": "Gemini 3.8 Flash official list",
            "sourceUrl": "https://ai.google.dev/gemini-api/docs/pricing",
        },
        "gemini-3.6-flash": {
            "provider": "Google",
            "input": 1.50,
            "output": 7.50,
            "cacheRead": 0.15,
            "cacheWrite": 1.50,
            "note": "Gemini 3.6 Flash official list",
            "sourceUrl": "https://ai.google.dev/gemini-api/docs/pricing",
        },
        "gemini-3-pro": {
            "provider": "Google",
            "input": 2.00,
            "output": 12.00,
            "cacheRead": 0.20,
            "cacheWrite": 2.00,
            "note": "Gemini 3 Pro official list",
            "sourceUrl": "https://ai.google.dev/gemini-api/docs/pricing",
        },
        "gemini-3-flash": {
            "provider": "Google",
            "input": 0.50,
            "output": 3.00,
            "cacheRead": 0.05,
            "cacheWrite": 0.50,
            "note": "Gemini 3 Flash official list",
            "sourceUrl": "https://ai.google.dev/gemini-api/docs/pricing",
        },
        "gemini-2.5-pro": {
            "provider": "Google",
            "input": 1.25,
            "output": 10.00,
            "cacheRead": 0.125,
            "cacheWrite": 1.25,
            "note": "Gemini 2.5 Pro official list (<=200k context)",
            "sourceUrl": "https://ai.google.dev/gemini-api/docs/pricing",
        },
        "gemini-2.5-flash": {
            "provider": "Google",
            "input": 0.30,
            "output": 2.50,
            "cacheRead": 0.03,
            "cacheWrite": 0.30,
            "note": "Gemini 2.5 Flash official list",
            "sourceUrl": "https://ai.google.dev/gemini-api/docs/pricing",
        },
        "gemini-2.5-flash-lite": {
            "provider": "Google",
            "input": 0.10,
            "output": 0.40,
            "cacheRead": 0.01,
            "cacheWrite": 0.10,
            "note": "Gemini 2.5 Flash-Lite official list",
            "sourceUrl": "https://ai.google.dev/gemini-api/docs/pricing",
        },
        "gemini-2.0-flash": {
            "provider": "Google",
            "input": 0.10,
            "output": 0.40,
            "cacheRead": 0.025,
            "cacheWrite": 0.10,
            "note": "Gemini 2.0 Flash official list",
            "sourceUrl": "https://ai.google.dev/gemini-api/docs/pricing",
        },
        "gpt-6.3-astra": {
            "provider": "OpenAI",
            "input": 8.00,
            "output": 40.00,
            "cacheRead": 0.40,
            "cacheWrite": 10.00,
            "note": "GPT-6.3 / 6.2 Astra standard tier",
            "sourceUrl": "https://developers.openai.com/api/docs/models/gpt-6.2-astra",
        },
        "gpt-6.2-sol": {
            "provider": "OpenAI",
            "input": 2.00,
            "output": 10.00,
            "cacheRead": 0.10,
            "cacheWrite": 2.50,
            "note": "GPT-6.2 Sol standard tier (cached 0.05x)",
            "sourceUrl": "https://developers.openai.com/api/docs/models/gpt-6.2-sol",
        },
        "gpt-6-luna": {
            "provider": "OpenAI",
            "input": 0.10,
            "output": 0.50,
            "cacheRead": 0.01,
            "cacheWrite": 0.125,
            "note": "GPT-6 Luna standard tier",
            "sourceUrl": "https://developers.openai.com/api/docs/models/gpt-6-luna",
        },
        "gpt-5": {
            "provider": "OpenAI",
            "input": 1.25,
            "output": 10.00,
            "cacheRead": 0.125,
            "cacheWrite": 1.25,
            "note": "GPT-5 / 5.x / 5-Codex standard tier",
            "sourceUrl": "https://openai.com/api/pricing/",
        },
        "gpt-5-mini": {
            "provider": "OpenAI",
            "input": 0.25,
            "output": 2.00,
            "cacheRead": 0.025,
            "cacheWrite": 0.25,
            "note": "GPT-5 Mini standard tier",
            "sourceUrl": "https://openai.com/api/pricing/",
        },
        "gpt-5-nano": {
            "provider": "OpenAI",
            "input": 0.05,
            "output": 0.40,
            "cacheRead": 0.005,
            "cacheWrite": 0.05,
            "note": "GPT-5 Nano standard tier",
            "sourceUrl": "https://openai.com/api/pricing/",
        },
        "gpt-4.1": {
            "provider": "OpenAI",
            "input": 2.00,
            "output": 8.00,
            "cacheRead": 0.50,
            "cacheWrite": 2.00,
            "note": "GPT-4.1 official list",
            "sourceUrl": "https://openai.com/api/pricing/",
        },
        "gpt-4.1-mini": {
            "provider": "OpenAI",
            "input": 0.40,
            "output": 1.60,
            "cacheRead": 0.10,
            "cacheWrite": 0.40,
            "note": "GPT-4.1 Mini official list",
            "sourceUrl": "https://openai.com/api/pricing/",
        },
        "gpt-4.1-nano": {
            "provider": "OpenAI",
            "input": 0.10,
            "output": 0.40,
            "cacheRead": 0.025,
            "cacheWrite": 0.10,
            "note": "GPT-4.1 Nano official list",
            "sourceUrl": "https://openai.com/api/pricing/",
        },
        "gpt-4o": {
            "provider": "OpenAI",
            "input": 2.50,
            "output": 10.00,
            "cacheRead": 1.25,
            "cacheWrite": 2.50,
            "note": "GPT-4o official list",
            "sourceUrl": "https://openai.com/api/pricing/",
        },
        "gpt-4o-mini": {
            "provider": "OpenAI",
            "input": 0.15,
            "output": 0.60,
            "cacheRead": 0.075,
            "cacheWrite": 0.15,
            "note": "GPT-4o Mini official list",
            "sourceUrl": "https://openai.com/api/pricing/",
        },
        "o3": {
            "provider": "OpenAI",
            "input": 2.00,
            "output": 8.00,
            "cacheRead": 0.50,
            "cacheWrite": 2.00,
            "note": "OpenAI o3 reasoning model",
            "sourceUrl": "https://openai.com/api/pricing/",
        },
        "o3-mini": {
            "provider": "OpenAI",
            "input": 1.10,
            "output": 4.40,
            "cacheRead": 0.55,
            "cacheWrite": 1.10,
            "note": "OpenAI o3-mini reasoning model",
            "sourceUrl": "https://openai.com/api/pricing/",
        },
        "o4-mini": {
            "provider": "OpenAI",
            "input": 1.10,
            "output": 4.40,
            "cacheRead": 0.275,
            "cacheWrite": 1.10,
            "note": "OpenAI o4-mini reasoning model",
            "sourceUrl": "https://openai.com/api/pricing/",
        },
        "gpt-image-2.6": {
            "provider": "OpenAI",
            "input": 5.00,
            "output": 30.00,
            "cacheRead": 1.25,
            "cacheWrite": 5.00,
            "note": "GPT Image 2.6 Flare/Sunburst token pricing",
            "sourceUrl": "https://openai.com/api/pricing/",
        },
        "claude-opus-5-5": {
            "provider": "Anthropic",
            "input": 4.00,
            "output": 20.00,
            "cacheRead": 0.20,
            "cacheWrite": 5.00,
            "note": "Claude Opus 5.5 (cache read 0.05x)",
            "sourceUrl": "https://platform.claude.com/docs/en/about-claude/pricing",
        },
        "claude-sonnet-5-5": {
            "provider": "Anthropic",
            "input": 2.00,
            "output": 10.00,
            "cacheRead": 0.10,
            "cacheWrite": 2.50,
            "note": "Claude Sonnet 5.5 / 5 official list",
            "sourceUrl": "https://platform.claude.com/docs/en/about-claude/pricing",
        },
        "claude-opus-4-8": {
            "provider": "Anthropic",
            "input": 5.00,
            "output": 25.00,
            "cacheRead": 0.50,
            "cacheWrite": 6.25,
            "note": "Claude Opus 4.8 / 4.5-4.7 official list",
            "sourceUrl": "https://platform.claude.com/docs/en/about-claude/pricing",
        },
        "claude-opus-4-1": {
            "provider": "Anthropic",
            "input": 15.00,
            "output": 75.00,
            "cacheRead": 1.50,
            "cacheWrite": 18.75,
            "note": "Claude Opus 4 / 4.1 official list",
            "sourceUrl": "https://platform.claude.com/docs/en/about-claude/pricing",
        },
        "claude-sonnet-4-5": {
            "provider": "Anthropic",
            "input": 3.00,
            "output": 15.00,
            "cacheRead": 0.30,
            "cacheWrite": 3.75,
            "note": "Claude Sonnet 4.5 / 4.6 official list",
            "sourceUrl": "https://platform.claude.com/docs/en/about-claude/pricing",
        },
        "claude-sonnet-4": {
            "provider": "Anthropic",
            "input": 3.00,
            "output": 15.00,
            "cacheRead": 0.30,
            "cacheWrite": 3.75,
            "note": "Claude Sonnet 4.x official list",
            "sourceUrl": "https://platform.claude.com/docs/en/about-claude/pricing",
        },
        "claude-haiku-4-5": {
            "provider": "Anthropic",
            "input": 1.00,
            "output": 5.00,
            "cacheRead": 0.10,
            "cacheWrite": 1.25,
            "note": "Claude Haiku 4.5 official list",
            "sourceUrl": "https://platform.claude.com/docs/en/about-claude/pricing",
        },
        "claude-3-7-sonnet": {
            "provider": "Anthropic",
            "input": 3.00,
            "output": 15.00,
            "cacheRead": 0.30,
            "cacheWrite": 3.75,
            "note": "Claude 3.7 Sonnet official list",
            "sourceUrl": "https://platform.claude.com/docs/en/about-claude/pricing",
        },
        "claude-3-5-sonnet": {
            "provider": "Anthropic",
            "input": 3.00,
            "output": 15.00,
            "cacheRead": 0.30,
            "cacheWrite": 3.75,
            "note": "Claude 3.5 Sonnet official list",
            "sourceUrl": "https://platform.claude.com/docs/en/about-claude/pricing",
        },
        "claude-3-5-haiku": {
            "provider": "Anthropic",
            "input": 0.80,
            "output": 4.00,
            "cacheRead": 0.08,
            "cacheWrite": 1.00,
            "note": "Claude 3.5 Haiku official list",
            "sourceUrl": "https://platform.claude.com/docs/en/about-claude/pricing",
        },
        "qwen3-coder": {
            "provider": "Qwen",
            "input": 0.30,
            "output": 1.20,
            "cacheRead": 0.06,
            "cacheWrite": 0.30,
            "note": "Qwen3 Coder / Max reference list",
            "sourceUrl": "https://www.alibabacloud.com/help/en/model-studio/",
        },
        "kimi-k2": {
            "provider": "Moonshot",
            "input": 0.60,
            "output": 2.50,
            "cacheRead": 0.15,
            "cacheWrite": 0.60,
            "note": "Kimi K2 / K2.5 official list",
            "sourceUrl": "https://platform.moonshot.ai/",
        },
        "grok-4": {
            "provider": "xAI",
            "input": 3.00,
            "output": 15.00,
            "cacheRead": 0.75,
            "cacheWrite": 3.00,
            "note": "Grok 4 / 3 official list",
            "sourceUrl": "https://docs.x.ai/docs/models",
        },
        "grok-4-fast": {
            "provider": "xAI",
            "input": 0.20,
            "output": 0.50,
            "cacheRead": 0.05,
            "cacheWrite": 0.20,
            "note": "Grok 4 Fast / 3 Mini official list",
            "sourceUrl": "https://docs.x.ai/docs/models",
        },
        "minimax-m3": {
            "provider": "MiniMax",
            "input": 0.30,
            "output": 1.20,
            "cacheRead": 0.06,
            "cacheWrite": 0.30,
            "note": "MiniMax M3 / M2 official list",
            "sourceUrl": "https://platform.minimaxi.com/",
        },
        "glm-5.3-flash": {
            "provider": "Zhipu",
            "input": 0.15,
            "output": 0.50,
            "cacheRead": 0.03,
            "cacheWrite": 0.15,
            "note": "GLM-5.3 Flash official list",
            "sourceUrl": "https://open.bigmodel.cn/",
        },
        "glm-4.7": {
            "provider": "Zhipu",
            "input": 0.50,
            "output": 2.00,
            "cacheRead": 0.10,
            "cacheWrite": 0.50,
            "note": "GLM-4.5 / 4.6 / 4.7 official list",
            "sourceUrl": "https://open.bigmodel.cn/",
        },
        "mimo-v2.6-pro": {
            "provider": "Xiaomi",
            "input": 0.435,
            "output": 0.87,
            "cacheRead": 0.004,
            "cacheWrite": 0.435,
            "note": "Xiaomi MiMo V2.6 Pro official list",
            "sourceUrl": "https://platform.xiaomimimo.com/",
        },
    },
}

_SUFFIX_RE_1 = re.compile(r"-(high|medium|low|thinking|fast|pay|sg|cn|us|eu|n|w|d)$")
_SUFFIX_RE_DATE = re.compile(r"-(1017|1214|20\d{6})$")
_SUFFIX_RE_2 = re.compile(r"-(high|medium|low|pay|sg)$")
_O_MODEL_RE = re.compile(r"\bo[134](-|\b)")

_LOCAL_ENGINES = frozenset(
    {
        "ollama",
        "lmstudio",
        "lm-studio",
        "vllm",
        "llama.cpp",
        "llamacpp",
        "mlx",
        "mlx-lm",
        "sglang",
        "koboldcpp",
        "localai",
        "local",
    }
)

_LOCAL_HOSTS = frozenset({"localhost", "127.0.0.1", "::1", "0.0.0.0"})
_URL_HOST_RE = re.compile(r"^(?:[a-zA-Z][a-zA-Z0-9+.-]*://)?(?:[^/@]+@)?(\[[^\]]+\]|[^/:?#]+)")

_PROXY_PREFIXES = frozenset(
    {
        "cb",
        "cbcn",
        "alicn",
        "cn",
        "sg",
        "us",
        "eu",
        "hk",
        "jp",
        "openrouter",
        "custom",
        "proxy",
        "api",
        "models",
        "model",
        "v1",
        "default",
        "official",
        "gateway",
        "litellm",
        "oneapi",
        "newapi",
    }
)

_VENDOR_ALIASES: dict[str, str] = {
    "anthropic": "ANTHROPIC",
    "claude": "ANTHROPIC",
    "openai": "OPENAI",
    "gpt": "OPENAI",
    "google": "GOOGLE",
    "gemini": "GOOGLE",
    "deepseek": "DEEPSEEK",
    "qwen": "QWEN",
    "alibaba": "QWEN",
    "dashscope": "QWEN",
    "moonshot": "MOONSHOT",
    "moonshotai": "MOONSHOT",
    "kimi": "MOONSHOT",
    "xai": "XAI",
    "x-ai": "XAI",
    "grok": "XAI",
    "minimax": "MINIMAX",
    "minimaxi": "MINIMAX",
    "zhipu": "ZHIPU",
    "zhipuai": "ZHIPU",
    "z-ai": "ZHIPU",
    "bigmodel": "ZHIPU",
    "glm": "ZHIPU",
    "xiaomi": "XIAOMI",
    "mimo": "XIAOMI",
    "meta": "META",
    "meta-llama": "META",
    "mistral": "MISTRAL",
    "mistralai": "MISTRAL",
    "cohere": "COHERE",
    "bytedance": "BYTEDANCE",
    "doubao": "BYTEDANCE",
    "volcengine": "BYTEDANCE",
    "baidu": "BAIDU",
    "tencent": "TENCENT",
    "01-ai": "01AI",
    "01ai": "01AI",
    "stepfun": "STEPFUN",
    "perplexity": "PERPLEXITY",
    "amazon": "AMAZON",
    "bedrock": "AMAZON",
    "nvidia": "NVIDIA",
    "microsoft": "MICROSOFT",
}


def _is_local_base_url(base_url: Any) -> bool:
    raw = str(base_url or "").strip()
    if not raw:
        return False
    m = _URL_HOST_RE.match(raw)
    if not m:
        return False
    host = m.group(1).strip("[]").lower()
    if not host:
        return False
    return host in _LOCAL_HOSTS or host.endswith(".local")


def _normalize_vendor_label(raw: Any) -> str:
    s = str(raw or "").strip()
    if not s:
        return ""
    low = s.lower()
    if low in _VENDOR_ALIASES:
        return _VENDOR_ALIASES[low]
    if low in ("other", "custom", "unknown", "hermes"):
        return ""
    cleaned = re.sub(r"[^a-zA-Z0-9_-]+", "", s).upper()
    return cleaned[:16]


def resolve_vendor(
    model: Any = "",
    billing_provider: Any = "",
    billing_base_url: Any = "",
    pricing_models: Optional[dict[str, Any]] = None,
) -> str:
    """Resolve the true original model vendor from raw Hermes fields.

    Strict source-of-truth priority:
      1. Local inference endpoint (``billing_base_url`` loopback/local or explicit local engine) -> ``LOCAL``
      2. Authoritative ``pricing_models`` registry entry for ``canonicalize_model(model)``
      3. Brand detection strictly from ``model`` (never hijacked by proxy ``billing_provider`` names)
      4. Explicit vendor namespace in ``model`` (e.g. ``mistralai/mistral-large``)
      5. Direct known vendor in ``billing_provider`` (ignoring proxy/custom names)
      6. ``OTHER``
    """
    raw_model = str(model or "").strip()
    m_low = raw_model.lower()
    bp_low = str(billing_provider or "").strip().lower()

    # 1. Explicit local deployment signal from raw base_url / engine / prefix
    if _is_local_base_url(billing_base_url):
        return "LOCAL"
    if bp_low in _LOCAL_ENGINES:
        return "LOCAL"
    if "/" in m_low:
        prefix = m_low.split("/", 1)[0].strip()
        if prefix in _LOCAL_ENGINES:
            return "LOCAL"

    # Strip proxy/region prefixes when analyzing the bare model identifier
    bare = m_low.rsplit("/", 1)[-1]
    if ":" in bare:
        bare = bare.rsplit(":", 1)[-1]

    # 2. Authoritative pricing catalog mapping (covers user custom models too)
    canonical = canonicalize_model(raw_model)
    catalog = pricing_models if pricing_models is not None else DEFAULT_PRICING_CONFIG["models"]
    entry = catalog.get(canonical) or catalog.get(bare)
    if isinstance(entry, dict):
        v = _normalize_vendor_label(entry.get("provider"))
        if v:
            return v

    # 3. Direct brand detection from bare model name
    if any(k in bare for k in ("claude", "sonnet", "opus", "haiku")):
        return "ANTHROPIC"
    if any(k in bare for k in ("gpt", "chatgpt", "codex")) or _O_MODEL_RE.search(bare):
        return "OPENAI"
    if any(k in bare for k in ("gemini", "gemma", "veo")):
        return "GOOGLE"
    if "deepseek" in bare:
        return "DEEPSEEK"
    if bare.startswith(("qwen", "qwq")) or "qwen" in bare:
        return "QWEN"
    if bare.startswith(("kimi", "moonshot")) or "kimi" in bare:
        return "MOONSHOT"
    if bare.startswith("grok") or "grok" in bare:
        return "XAI"
    if bare.startswith(("minimax", "abab")) or "minimax" in bare:
        return "MINIMAX"
    if bare.startswith(("glm", "chatglm", "cogview")):
        return "ZHIPU"
    if bare.startswith("mimo") or "mimo-" in bare:
        return "XIAOMI"
    if bare.startswith(("llama", "meta-llama")):
        return "META"
    if bare.startswith(("mistral", "mixtral", "codestral", "devstral", "pixtral")):
        return "MISTRAL"
    if bare.startswith(("command-r", "cohere")):
        return "COHERE"
    if bare.startswith(("doubao", "seed-")):
        return "BYTEDANCE"
    if bare.startswith("ernie"):
        return "BAIDU"
    if bare.startswith("hunyuan"):
        return "TENCENT"
    if bare.startswith("yi-"):
        return "01AI"
    if bare.startswith("step-"):
        return "STEPFUN"

    # 4. Vendor namespace prefix before '/' in model (excluding proxy/region tags)
    if "/" in m_low:
        ns = m_low.split("/", 1)[0].strip()
        if ns and ns not in _PROXY_PREFIXES:
            if ns in _VENDOR_ALIASES:
                return _VENDOR_ALIASES[ns]
            v = _normalize_vendor_label(ns)
            if v:
                return v

    # 5. Fallback to billing_provider ONLY if it is a known direct model vendor
    if bp_low and bp_low not in _PROXY_PREFIXES and bp_low in _VENDOR_ALIASES:
        return _VENDOR_ALIASES[bp_low]

    return "OTHER"


def canonicalize_model(raw_model: Any = "") -> str:
    """Normalize proxy/provider/dated model IDs to canonical pricing keys."""
    s = str(raw_model or "").strip().lower()
    if not s:
        return "unknown"

    if "/" in s:
        s = s.rsplit("/", 1)[-1]
    if ":" in s:
        s = s.rsplit(":", 1)[-1]

    s = _SUFFIX_RE_1.sub("", s)
    s = _SUFFIX_RE_DATE.sub("", s)
    s = _SUFFIX_RE_2.sub("", s)

    if (
        s in ("deepseek-flash", "deepseek-v4-flash")
        or s.startswith("deepseek-v4-1-flash")
        or s.startswith("deepseek-v4.1-flash")
    ):
        return "deepseek-v4.1-flash"
    if s.startswith("deepseek-v4-pro") or s.startswith("deepseek-v4.1-pro"):
        return "deepseek-v4-pro"
    if s.startswith("deepseek-r1") or s == "deepseek-reasoner":
        return "deepseek-r1"
    if s.startswith("deepseek-v3") or s == "deepseek-chat":
        return "deepseek-v3"

    if s.startswith("gemini-4-neon"):
        return "gemini-4-neon"
    if s.startswith("gemini-4-hydrogen"):
        return "gemini-4-hydrogen"
    if s.startswith("gemini-4-argon"):
        return "gemini-4-argon"
    if s.startswith("gemini-4-carbon"):
        return "gemini-4-carbon"
    if s.startswith("gemini-3.8-flash") or s.startswith("gemini-3.7-flash"):
        return "gemini-3.8-flash"
    if s.startswith("gemini-3.6-flash"):
        return "gemini-3.6-flash"
    if s.startswith("gemini-3-pro") or s.startswith("gemini-3.0-pro") or s.startswith("gemini-3.1-pro"):
        return "gemini-3-pro"
    if s.startswith("gemini-3-flash") or s.startswith("gemini-3.0-flash") or s.startswith("gemini-3.1-flash"):
        return "gemini-3-flash"
    if s.startswith("gemini-2.5-pro"):
        return "gemini-2.5-pro"
    if s.startswith("gemini-2.5-flash-lite"):
        return "gemini-2.5-flash-lite"
    if s.startswith("gemini-2.5-flash"):
        return "gemini-2.5-flash"
    if s.startswith("gemini-2.0-flash"):
        return "gemini-2.0-flash"

    if s.startswith("gpt-6.3-astra") or s.startswith("gpt-6.2-astra") or s.startswith("gpt-6-astra"):
        return "gpt-6.3-astra"
    if s.startswith("gpt-6.2-sol") or s.startswith("gpt-6.1-sol") or s.startswith("gpt-6-sol"):
        return "gpt-6.2-sol"
    if s.startswith("gpt-6-luna") or s.startswith("gpt-6.2-luna"):
        return "gpt-6-luna"
    if s.startswith("gpt-5-mini") or s.startswith("gpt-5.1-mini") or s.startswith("gpt-5.2-mini"):
        return "gpt-5-mini"
    if s.startswith("gpt-5-nano") or s.startswith("gpt-5.1-nano") or s.startswith("gpt-5.2-nano"):
        return "gpt-5-nano"
    if s.startswith("gpt-5"):
        return "gpt-5"
    if s.startswith("gpt-image-2.6"):
        return "gpt-image-2.6"
    if s.startswith("gpt-4.1-mini"):
        return "gpt-4.1-mini"
    if s.startswith("gpt-4.1-nano"):
        return "gpt-4.1-nano"
    if s.startswith("gpt-4.1"):
        return "gpt-4.1"
    if s.startswith("gpt-4o-mini"):
        return "gpt-4o-mini"
    if s.startswith("gpt-4o"):
        return "gpt-4o"
    if s.startswith("o3-mini"):
        return "o3-mini"
    if s == "o3" or s.startswith("o3-"):
        return "o3"
    if s.startswith("o4-mini"):
        return "o4-mini"

    if s.startswith("claude-opus-5-5") or s.startswith("claude-opus-5.5") or s == "claude-opus-5":
        return "claude-opus-5-5"
    if s.startswith("claude-sonnet-5-5") or s.startswith("claude-sonnet-5.5") or s == "claude-sonnet-5":
        return "claude-sonnet-5-5"
    if (
        s.startswith("claude-opus-4-8")
        or s.startswith("claude-opus-4-7")
        or s.startswith("claude-opus-4-6")
        or s.startswith("claude-opus-4-5")
        or s.startswith("claude-opus-4.8")
        or s.startswith("claude-opus-4.7")
        or s.startswith("claude-opus-4.6")
        or s.startswith("claude-opus-4.5")
    ):
        return "claude-opus-4-8"
    if s.startswith("claude-opus-4-1") or s.startswith("claude-opus-4.1") or s.startswith("claude-opus-4"):
        return "claude-opus-4-1"
    if (
        s.startswith("claude-sonnet-4-5")
        or s.startswith("claude-sonnet-4.5")
        or s.startswith("claude-sonnet-4-6")
        or s.startswith("claude-sonnet-4.6")
    ):
        return "claude-sonnet-4-5"
    if s.startswith("claude-sonnet-4"):
        return "claude-sonnet-4"
    if s.startswith("claude-haiku-4"):
        return "claude-haiku-4-5"
    if s.startswith("claude-3-7-sonnet") or s.startswith("claude-3.7-sonnet"):
        return "claude-3-7-sonnet"
    if s.startswith("claude-3-5-sonnet") or s.startswith("claude-3.5-sonnet"):
        return "claude-3-5-sonnet"
    if s.startswith("claude-3-5-haiku") or s.startswith("claude-3.5-haiku"):
        return "claude-3-5-haiku"

    if s.startswith("qwen3") or s.startswith("qwen-3") or s.startswith("qwen2.5-coder"):
        return "qwen3-coder"
    if s.startswith("kimi-k2") or s.startswith("moonshot-v1"):
        return "kimi-k2"
    if s.startswith("grok-4-fast") or s.startswith("grok-3-mini") or s.startswith("grok-code-fast"):
        return "grok-4-fast"
    if s.startswith("grok-4") or s.startswith("grok-3"):
        return "grok-4"

    if s.startswith("minimax-m3") or s.startswith("minimax-m2"):
        return "minimax-m3"
    if s.startswith("glm-5.3-flash") or s.startswith("glm-5-flash"):
        return "glm-5.3-flash"
    if s.startswith("glm-4"):
        return "glm-4.7"
    if s.startswith("mimo-v2.6-pro") or s.startswith("mimo-v2"):
        return "mimo-v2.6-pro"

    return s


def _parse_iso_ms(val: Any) -> Optional[float]:
    s = str(val or "").strip()
    if not s:
        return None
    try:
        if len(s) == 10:
            dt = datetime.strptime(s, "%Y-%m-%d").replace(tzinfo=timezone.utc)
        else:
            dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
        return dt.timestamp() * 1000.0
    except ValueError:
        return None


def _safe_float(val: Any, default: float = 0.0) -> float:
    try:
        num = float(val)
        return num if math.isfinite(num) else default
    except (TypeError, ValueError):
        return default


class PricingEngine:
    def __init__(self, data_dir: str | Path) -> None:
        self.file_path = Path(data_dir) / "pricing.json"
        self._mtime_ns: int = -1
        self.config: dict[str, Any] = self._load()

    def _load(self) -> dict[str, Any]:
        base = copy.deepcopy(DEFAULT_PRICING_CONFIG)
        try:
            if self.file_path.is_file():
                st = self.file_path.stat()
                self._mtime_ns = st.st_mtime_ns
                parsed = json.loads(self.file_path.read_text(encoding="utf-8"))
                if isinstance(parsed, dict):
                    fx = _safe_float(parsed.get("usdToCny"), 0.0)
                    if fx > 0:
                        base["usdToCny"] = fx
                    cm = parsed.get("channelMultipliers")
                    if isinstance(cm, dict):
                        base["channelMultipliers"].update(cm)
                    models = parsed.get("models")
                    if isinstance(models, dict):
                        for k, v in models.items():
                            if isinstance(v, dict):
                                merged = dict(base["models"].get(k) or {})
                                merged.update(v)
                                base["models"][k] = merged
            else:
                self.file_path.parent.mkdir(parents=True, exist_ok=True)
                self.file_path.write_text(json.dumps(base, indent=2) + "\n", encoding="utf-8")
                self._mtime_ns = self.file_path.stat().st_mtime_ns
        except (OSError, ValueError):
            pass
        return base

    def _reload_if_changed(self) -> None:
        try:
            if self.file_path.is_file():
                mtime_ns = self.file_path.stat().st_mtime_ns
                if mtime_ns != self._mtime_ns:
                    self.config = self._load()
        except OSError:
            pass

    def get_config(self) -> dict[str, Any]:
        self._reload_if_changed()
        return self.config

    def update_config(self, patch: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        self._reload_if_changed()
        patch = patch or {}
        if "usdToCny" in patch:
            fx = _safe_float(patch.get("usdToCny"), -1.0)
            if fx > 0:
                self.config["usdToCny"] = fx
        cm = patch.get("channelMultipliers")
        if isinstance(cm, dict):
            for ch, val in cm.items():
                num = _safe_float(val, -1.0)
                if num >= 0:
                    self.config["channelMultipliers"][str(ch)] = num
        models = patch.get("models")
        if isinstance(models, dict):
            for model_key, entry in models.items():
                if not isinstance(entry, dict):
                    continue
                cur = self.config["models"].get(model_key) or {
                    "provider": "Custom",
                    "input": 0.0,
                    "output": 0.0,
                    "cacheRead": 0.0,
                    "cacheWrite": 0.0,
                }
                nxt = dict(cur)
                for field in ("input", "output", "cacheRead", "cacheWrite"):
                    if field in entry and entry[field] is not None:
                        num = _safe_float(entry[field], -1.0)
                        if num >= 0:
                            nxt[field] = num
                if isinstance(entry.get("provider"), str):
                    nxt["provider"] = entry["provider"]
                if isinstance(entry.get("note"), str):
                    nxt["note"] = entry["note"]
                if entry.get("clearTiers") is not False and (
                    "input" in entry or "output" in entry
                ):
                    nxt.pop("tiers", None)
                self.config["models"][str(model_key)] = nxt

        self.file_path.parent.mkdir(parents=True, exist_ok=True)
        self.file_path.write_text(json.dumps(self.config, indent=2) + "\n", encoding="utf-8")
        try:
            self._mtime_ns = self.file_path.stat().st_mtime_ns
        except OSError:
            pass
        return self.config

    def resolve_rate(
        self,
        raw_model: Any,
        ts_ms: Optional[float] = None,
        billing_provider: str = "",
        *,
        skip_reload: bool = False,
    ) -> dict[str, Any]:
        if not skip_reload:
            self._reload_if_changed()
        canonical = canonicalize_model(raw_model)
        entry = self.config["models"].get(canonical)
        if not entry:
            return {
                "canonical": canonical,
                "matched": False,
                "input": 0.0,
                "output": 0.0,
                "cacheRead": 0.0,
                "cacheWrite": 0.0,
                "multiplier": 1.0,
            }

        inp_default = _safe_float(entry.get("input"), 0.0)
        rate = {
            "input": inp_default,
            "output": _safe_float(entry.get("output"), 0.0),
            "cacheRead": _safe_float(entry.get("cacheRead"), inp_default * 0.1)
            if entry.get("cacheRead") is not None
            else inp_default * 0.1,
            "cacheWrite": _safe_float(entry.get("cacheWrite"), inp_default)
            if entry.get("cacheWrite") is not None
            else inp_default,
        }

        effective_ts = ts_ms if ts_ms else time.time() * 1000.0
        tiers = entry.get("tiers")
        if isinstance(tiers, list) and tiers and effective_ts:
            for tier in tiers:
                if not isinstance(tier, dict):
                    continue
                eff = _parse_iso_ms(tier.get("effectiveFrom"))
                if eff is not None and effective_ts >= eff:
                    rate = {
                        "input": _safe_float(tier.get("input"), rate["input"])
                        if tier.get("input") is not None
                        else rate["input"],
                        "output": _safe_float(tier.get("output"), rate["output"])
                        if tier.get("output") is not None
                        else rate["output"],
                        "cacheRead": _safe_float(tier.get("cacheRead"), rate["cacheRead"])
                        if tier.get("cacheRead") is not None
                        else rate["cacheRead"],
                        "cacheWrite": _safe_float(tier.get("cacheWrite"), rate["cacheWrite"])
                        if tier.get("cacheWrite") is not None
                        else rate["cacheWrite"],
                    }

        ch_key = str(billing_provider or "official").strip().lower()
        cm = self.config.get("channelMultipliers") or {}
        mult = _safe_float(cm.get(ch_key), 1.0) if ch_key in cm else 1.0

        return {
            "canonical": canonical,
            "matched": True,
            "provider": entry.get("provider") or "Other",
            "input": rate["input"],
            "output": rate["output"],
            "cacheRead": rate["cacheRead"],
            "cacheWrite": rate["cacheWrite"],
            "multiplier": mult,
        }

    def calculate_cost(
        self,
        *,
        model: Any,
        ts: Optional[float] = None,
        billing_provider: str = "",
        input_tokens: int = 0,
        output_tokens: int = 0,
        cache_read_tokens: int = 0,
        cache_write_tokens: int = 0,
        reasoning_tokens: int = 0,
        fallback_total_tokens: int = 0,
        skip_reload: bool = False,
    ) -> dict[str, Any]:
        r = self.resolve_rate(model, ts, billing_provider, skip_reload=skip_reload)
        if not r["matched"]:
            return {
                "canonicalModel": r["canonical"],
                "matched": False,
                "costUsd": 0.0,
                "cacheSavingsUsd": 0.0,
            }

        inp = max(0.0, _safe_float(input_tokens, 0.0))
        outp = max(0.0, _safe_float(output_tokens, 0.0))
        cr = max(0.0, _safe_float(cache_read_tokens, 0.0))
        cw = max(0.0, _safe_float(cache_write_tokens, 0.0))
        reas = max(0.0, _safe_float(reasoning_tokens, 0.0))
        fb = max(0.0, _safe_float(fallback_total_tokens, 0.0))

        if inp == 0 and outp == 0 and cr == 0 and cw == 0 and reas == 0 and fb > 0:
            inp = round(fb * 0.8)
            outp = max(0.0, fb - inp)

        raw_cost = (
            inp * r["input"]
            + (outp + reas) * r["output"]
            + cr * r["cacheRead"]
            + cw * r["cacheWrite"]
        ) / 1_000_000.0
        cost_usd = round(raw_cost * r["multiplier"], 6)

        savings_raw = (cr * max(0.0, r["input"] - r["cacheRead"])) / 1_000_000.0 if cr > 0 else 0.0
        cache_savings_usd = round(savings_raw * r["multiplier"], 6)

        return {
            "canonicalModel": r["canonical"],
            "matched": True,
            "costUsd": cost_usd,
            "cacheSavingsUsd": cache_savings_usd,
        }
