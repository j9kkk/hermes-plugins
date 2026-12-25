"""Model ID normalization, vendor resolution, and local-inference detection."""
from __future__ import annotations

import re
from typing import Any, Mapping, Optional

from .paths import safe_float
from .pricing_catalog import DEFAULT_PRICING_CONFIG

_BEDROCK_PREFIX_RE = re.compile(r"^(?:us|eu|ap|global|ca|sa|me|af)\.[a-z0-9_-]+\.")
_BEDROCK_VERSION_RE = re.compile(r"-v\d+:\d+$")
_SUFFIX_RE_TAG = re.compile(r"-(?:high|medium|low|thinking|preview|latest|pay|sg|cn|us|eu)$")
_SUFFIX_RE_FAST = re.compile(r"-fast$")
DATED_SUFFIX_RE = re.compile(r"-(?:20\d{2}-\d{2}-\d{2}|20\d{6}|\d{4})$")
_SUFFIX_RE_DATE = DATED_SUFFIX_RE
_O_MODEL_RE = re.compile(r"(?:^|/)o[134](?:-|$)")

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
        "tgi",
        "koboldcpp",
        "localai",
        "local",
    }
)

_LOCAL_INFERENCE_PORTS = frozenset({11434, 1234})
_LOCAL_HOSTS = frozenset({"localhost", "127.0.0.1", "::1", "0.0.0.0"})
_URL_HOST_PORT_RE = re.compile(
    r"^(?:[a-zA-Z][a-zA-Z0-9+.-]*://)?(?:[^/@]+@)?(\[[^\]]+\]|[^/:?#]+)(?::(\d+))?(?:[/?#]|$)"
)
_URL_HOST_RE = _URL_HOST_PORT_RE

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


def _parse_base_url_host_port(base_url: Any) -> tuple[str, Optional[int]]:
    raw = str(base_url or "").strip()
    if not raw:
        return "", None
    m = _URL_HOST_PORT_RE.match(raw)
    if not m:
        return "", None
    host = m.group(1).strip("[]").lower().rstrip(".")
    port: Optional[int] = None
    if m.group(2):
        try:
            p = int(m.group(2))
            if 1 <= p <= 65535:
                port = p
        except ValueError:
            port = None
    return host, port


def _is_local_host(host: str) -> bool:
    if not host:
        return False
    return (
        host in _LOCAL_HOSTS
        or host.startswith("127.")
        or host.endswith(".local")
        or host == "host.docker.internal"
    )


def _is_private_lan_host(host: str) -> bool:
    if not host:
        return False
    if host.startswith(("10.", "192.168.")):
        return True
    if host.startswith("172."):
        parts = host.split(".")
        if len(parts) == 4 and parts[1].isdigit() and 16 <= int(parts[1]) <= 31:
            return True
    return False


def _is_local_base_url(base_url: Any) -> bool:
    host, _ = _parse_base_url_host_port(base_url)
    return _is_local_host(host)


def _is_proprietary_cloud_model(raw_model: Any) -> bool:
    m_low = str(raw_model or "").strip().lower()
    if not m_low:
        return False
    bare = _extract_bare_model(m_low)
    if not bare:
        return False
    if bare.startswith(("claude-", "gpt-", "chatgpt-", "gemini-", "grok-")):
        return True
    if _O_MODEL_RE.search(bare):
        return True
    return False


def is_local_inference(
    raw_model: Any = "",
    billing_provider: Any = "",
    billing_base_url: Any = "",
    actual_cost_usd: Any = 0.0,
) -> bool:
    """Determine whether a request ran on zero-cost local inference rather than a paid cloud/proxy endpoint."""
    m_low = str(raw_model or "").strip().lower()
    bp_low = str(billing_provider or "").strip().lower()

    # 1. Explicit local runtime providers / prefixes always stay LOCAL ($0.00),
    #    even if a stale raw actual_cost_usd was persisted.
    if bp_low in _LOCAL_ENGINES:
        return True
    if "/" in m_low:
        prefix = m_low.split("/", 1)[0].strip()
        if prefix in _LOCAL_ENGINES:
            return True
    if ":" in m_low:
        colon_prefix = m_low.split(":", 1)[0].strip()
        if colon_prefix in _LOCAL_ENGINES:
            return True

    host, port = _parse_base_url_host_port(billing_base_url)
    if not host:
        return False

    # 2. Explicit Ollama (11434) / LM Studio (1234) endpoints on localhost or private LAN are always LOCAL.
    if (_is_local_host(host) or _is_private_lan_host(host)) and port in _LOCAL_INFERENCE_PORTS:
        return True

    # 3. For ambiguous local/proxy endpoints (e.g. LiteLLM :4000, OneAPI :3000, SSH tunnels :8080),
    #    respect real billed actual_cost_usd and known proprietary cloud models.
    if safe_float(actual_cost_usd, 0.0) > 0.0:
        return False

    if _is_local_host(host):
        if _is_proprietary_cloud_model(m_low):
            return False
        return True

    return False


def _extract_bare_model(m_low: str) -> str:
    """Strip provider/proxy/Bedrock namespaces and trailing quantization/variant tags without losing the model ID."""
    bare = m_low.rsplit("/", 1)[-1] if "/" in m_low else m_low
    bare = _BEDROCK_VERSION_RE.sub("", bare)
    if ":" in bare:
        parts = bare.split(":")
        head = parts[0].strip()
        if head in _VENDOR_ALIASES or head in _LOCAL_ENGINES or head in _PROXY_PREFIXES:
            bare = parts[1].strip() if len(parts) > 1 else head
        else:
            bare = head
    bare = _BEDROCK_PREFIX_RE.sub("", bare)
    if "." in bare:
        dot_head, dot_tail = bare.split(".", 1)
        if dot_head in _VENDOR_ALIASES and dot_tail:
            bare = dot_tail
    return bare


def _strip_model_suffixes(bare: str) -> str:
    """Iteratively strip trailing routing/thinking/date/fast tags while preserving model family identity."""
    s = bare
    for _ in range(4):
        prev = s
        s = _SUFFIX_RE_TAG.sub("", s)
        s = _SUFFIX_RE_DATE.sub("", s)
        if not s.startswith("grok-"):
            s = _SUFFIX_RE_FAST.sub("", s)
        if s == prev:
            break
    return s


def _lookup_catalog_key(
    raw_model: Any,
    models_catalog: Mapping[str, Any],
) -> tuple[str, Optional[dict[str, Any]]]:
    """Exact/bare model lookup before falling back to broad family canonicalization."""
    raw_lower = str(raw_model or "").strip().lower()
    if not raw_lower:
        return "unknown", None

    bare = _extract_bare_model(raw_lower)
    stripped = _strip_model_suffixes(bare) if bare else ""

    for cand in (raw_lower, bare, stripped):
        if cand:
            entry = models_catalog.get(cand)
            if isinstance(entry, dict):
                return cand, entry

    canonical = canonicalize_model(raw_model)
    entry = models_catalog.get(canonical)
    return canonical, (entry if isinstance(entry, dict) else None)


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
    pricing_models: Optional[Mapping[str, Any]] = None,
    *,
    actual_cost_usd: Any = 0.0,
) -> str:
    """Resolve the true original model vendor from raw Hermes fields."""
    raw_model = str(model or "").strip()
    m_low = raw_model.lower()
    bp_low = str(billing_provider or "").strip().lower()

    if is_local_inference(raw_model, billing_provider, billing_base_url, actual_cost_usd=actual_cost_usd):
        return "LOCAL"

    bare = _extract_bare_model(m_low)

    catalog = pricing_models if pricing_models is not None else DEFAULT_PRICING_CONFIG["models"]
    _, entry = _lookup_catalog_key(raw_model, catalog)
    if isinstance(entry, dict):
        v = _normalize_vendor_label(entry.get("provider"))
        if v:
            return v

    if any(k in bare for k in ("claude", "sonnet", "opus", "haiku")):
        return "ANTHROPIC"
    if any(k in bare for k in ("gpt", "chatgpt", "codex")):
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
    if _O_MODEL_RE.search(bare):
        return "OPENAI"

    if "/" in m_low:
        ns = m_low.split("/", 1)[0].strip()
        if ns and ns not in _PROXY_PREFIXES:
            if ns in _VENDOR_ALIASES:
                return _VENDOR_ALIASES[ns]
            v = _normalize_vendor_label(ns)
            if v:
                return v
    elif ":" in m_low:
        ns = m_low.split(":", 1)[0].strip()
        if ns and ns in _VENDOR_ALIASES:
            return _VENDOR_ALIASES[ns]

    if bp_low and bp_low not in _PROXY_PREFIXES and bp_low in _VENDOR_ALIASES:
        return _VENDOR_ALIASES[bp_low]

    return "OTHER"


def canonicalize_model(raw_model: Any = "") -> str:
    """Normalize proxy/provider/dated/tagged model IDs to canonical pricing keys."""
    s = str(raw_model or "").strip().lower()
    if not s:
        return "unknown"

    s = _extract_bare_model(s)
    if not s:
        return "unknown"

    s = _strip_model_suffixes(s)
    if not s:
        return "unknown"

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
    if re.match(r"^gpt-5(?:\.\d+)?-mini(?:[-.]|$)", s):
        return "gpt-5-mini"
    if re.match(r"^gpt-5(?:\.\d+)?-nano(?:[-.]|$)", s):
        return "gpt-5-nano"
    if (
        re.fullmatch(r"gpt-5(?:\.\d+)?", s)
        or re.match(r"^gpt-5(?:\.\d+)?-(?:codex|chat)(?:[-.]|$)", s)
    ):
        return "gpt-5"
    if s.startswith("gpt-image-2.6"):
        return "gpt-image-2.6"
    if s.startswith("gpt-4.1-mini"):
        return "gpt-4.1-mini"
    if s.startswith("gpt-4.1-nano"):
        return "gpt-4.1-nano"
    if s.startswith("gpt-4.1"):
        return "gpt-4.1"
    if (
        s.startswith("gpt-4o-realtime")
        or s.startswith("gpt-4o-audio")
        or s.startswith("gpt-4o-mini-realtime")
        or s.startswith("gpt-4o-mini-audio")
    ):
        return s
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
    if re.match(r"^claude-opus-4[-.][5-9](?:[-.]|$)", s):
        return "claude-opus-4-8"
    if s == "claude-opus-4" or re.match(r"^claude-opus-4[-.][01](?:[-.]|$)", s):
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

    if s.startswith("qwen3-coder") or s.startswith("qwen-3-coder") or s.startswith("qwen2.5-coder"):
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
    if s.startswith("glm-4") and "flash" not in s and "air" not in s:
        if re.match(r"^glm-4(?:\.[567])?(?:[-.]|$)", s):
            return "glm-4.7"
    if s.startswith("mimo-v2.6-pro") or s.startswith("mimo-v2"):
        return "mimo-v2.6-pro"

    return s
