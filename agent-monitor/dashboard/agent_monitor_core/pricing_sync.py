"""Zero-dependency pricing & FX synchronization engine for Agent Monitor.

Network boundary & safety policy:
  - **Zero background or startup network calls**: every fetch function is invoked
    strictly on explicit operator action via ``POST /pricing/sync/*``.
  - **Layer 0 (zero network)**: reads Hermes's own local disk cache
    (``~/.hermes/cache/openrouter_model_metadata.json``) strictly read-only.
  - **Layer 1 (explicit online sync)**: uses Python standard library ``urllib.request``
    with strict HTTPS enforcement, DNS-resolved SSRF protection (blocking loopback,
    private, link-local, reserved, and multicast IPs on initial URLs and redirects),
    response size limits (15 MB), and tight timeouts.
"""
from __future__ import annotations

import copy
import http.client
import ipaddress
import json
import math
import re
import socket
import ssl
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Mapping, Optional

from .paths import safe_float
from .pricing import PricingEngine
from .pricing_catalog import DEFAULT_PRICING_CONFIG, RATE_FIELDS
from .pricing_normalize import (
    DATED_SUFFIX_RE,
    _extract_bare_model,
    _strip_model_suffixes,
    canonicalize_model,
    resolve_vendor,
)

_USER_AGENT = "Hermes-Agent-Monitor/1.7 (pricing-sync; +https://github.com/j9kkk/hermes-plugins)"
_MAX_RESPONSE_BYTES = 15 * 1024 * 1024  # 15 MiB hard cap
_FX_TIMEOUT_SEC = 5.0
_CATALOG_TIMEOUT_SEC = 12.0
_FX_MIN_RATE = 1.0
_FX_MAX_RATE = 20.0
_RATE_FIELDS = RATE_FIELDS
_PREVIEW_CACHE_TTL_SEC = 600.0

_SKIP_VARIANT_RE = re.compile(r"(?::(?:free|beta|extended|nitro|floor|online|exacto)|/free)$", re.IGNORECASE)
_DATED_SUFFIX_RE = DATED_SUFFIX_RE

_BUILTIN_EXACT_ALIASES: dict[str, str] = {
    "deepseek-chat": "deepseek-v3",
    "deepseek-reasoner": "deepseek-r1",
    "deepseek-flash": "deepseek-v4.1-flash",
    "deepseek-v4-flash": "deepseek-v4.1-flash",
    "deepseek-v4-1-flash": "deepseek-v4.1-flash",
    "gemini-3.0-pro": "gemini-3-pro",
    "gemini-3.0-flash": "gemini-3-flash",
    "claude-opus-5": "claude-opus-5-5",
    "claude-sonnet-5": "claude-sonnet-5-5",
    "claude-opus-4": "claude-opus-4-1",
    "claude-opus-4-0": "claude-opus-4-1",
}

_VENDOR_DISPLAY: dict[str, str] = {
    "OPENAI": "OpenAI",
    "ANTHROPIC": "Anthropic",
    "GOOGLE": "Google",
    "DEEPSEEK": "DeepSeek",
    "QWEN": "Qwen",
    "MOONSHOT": "Moonshot",
    "XAI": "xAI",
    "MINIMAX": "MiniMax",
    "ZHIPU": "Zhipu",
    "XIAOMI": "Xiaomi",
    "META": "Meta",
    "MISTRAL": "Mistral",
    "COHERE": "Cohere",
    "BYTEDANCE": "ByteDance",
    "BAIDU": "Baidu",
    "TENCENT": "Tencent",
    "01AI": "01.AI",
    "STEPFUN": "StepFun",
    "PERPLEXITY": "Perplexity",
    "AMAZON": "Amazon",
    "NVIDIA": "Nvidia",
    "MICROSOFT": "Microsoft",
}

_MAINSTREAM_VENDORS = frozenset(
    {"OpenAI", "Anthropic", "Google", "DeepSeek", "Qwen", "Moonshot", "xAI", "MiniMax", "Zhipu", "Xiaomi"}
)

_MODELS_DEV_DIRECT_PROVIDERS = frozenset(
    {
        "openai",
        "anthropic",
        "google",
        "deepseek",
        "xai",
        "moonshotai",
        "alibaba",
        "dashscope",
        "zhipuai",
        "minimax",
        "xiaomi",
        "mistral",
        "cohere",
        "perplexity",
    }
)

_LITELLM_DIRECT_PROVIDERS = frozenset(
    {
        "openai",
        "anthropic",
        "gemini",
        "deepseek",
        "xai",
        "moonshot",
        "dashscope",
        "zhipuai",
        "minimax",
        "mistral",
        "cohere",
        "perplexity",
    }
)

FX_SOURCES: tuple[tuple[str, str, str], ...] = (
    ("frankfurter", "ECB (Frankfurter)", "https://api.frankfurter.dev/v1/latest?base=USD&symbols=CNY"),
    (
        "jsdelivr_currency",
        "Currency API (jsDelivr)",
        "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json",
    ),
    ("open_er_api", "ExchangeRate-API", "https://open.er-api.com/v6/latest/USD"),
)

CATALOG_SOURCE_URLS: dict[str, str] = {
    "models_dev": "https://models.dev/api.json",
    "openrouter": "https://openrouter.ai/api/v1/models",
    "litellm": "https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json",
}

VALID_CATALOG_SOURCES = frozenset({"hermes_cache", "models_dev", "openrouter", "litellm", "custom_url"})

_preview_cache_lock = threading.Lock()
_preview_cache: dict[tuple[str, str], tuple[float, str, dict[str, dict[str, Any]]]] = {}
_local_cache_lock = threading.Lock()
_local_cache_parsed: dict[str, tuple[int, int, str, dict[str, dict[str, Any]]]] = {}


class SyncValidationError(ValueError):
    """Raised on invalid client sync parameters or blocked SSRF/unsafe URLs (HTTP 400)."""


class UpstreamFetchError(RuntimeError):
    """Raised when an upstream network/DNS/HTTP/size/parse error occurs (HTTP 502)."""


def _format_byte_limit(max_bytes: int) -> str:
    if max_bytes >= 1024 * 1024 and max_bytes % (1024 * 1024) == 0:
        return f"{max_bytes // (1024 * 1024)}MB"
    if max_bytes >= 1024:
        return f"{max_bytes // 1024}KB"
    return f"{max_bytes}B"


def _iso_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _display_vendor(raw_model: str, raw_provider: str = "") -> str:
    resolved = resolve_vendor(raw_model, raw_provider)
    if resolved in _VENDOR_DISPLAY:
        return _VENDOR_DISPLAY[resolved]
    if resolved and resolved not in ("OTHER", "LOCAL"):
        return resolved.title()
    clean = str(raw_provider or "").strip()
    if clean:
        up = clean.upper()
        if up in _VENDOR_DISPLAY:
            return _VENDOR_DISPLAY[up]
        return clean[:24]
    return "Other"


def _is_forbidden_ip(ip_str: str) -> bool:
    try:
        ip = ipaddress.ip_address(ip_str.strip("[]"))
    except ValueError:
        return True
    if isinstance(ip, ipaddress.IPv6Address):
        if ip.ipv4_mapped is not None and _is_forbidden_ip(str(ip.ipv4_mapped)):
            return True
        if ip.sixtofour is not None and _is_forbidden_ip(str(ip.sixtofour)):
            return True
        if ip.teredo is not None:
            for addr in ip.teredo:
                if _is_forbidden_ip(str(addr)):
                    return True
    return bool(
        (not ip.is_global)
        or ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
        or getattr(ip, "is_site_local", False)
    )


def _resolve_dns_bounded(
    lookup_fn: Callable[..., Any],
    host: str,
    port: int,
    timeout: Optional[float] = None,
) -> Any:
    if timeout is None:
        return lookup_fn(host, port, type=socket.SOCK_STREAM)
    if timeout <= 0:
        raise UpstreamFetchError(f"DNS lookup for '{host}' timed out")
    result: dict[str, Any] = {}
    done = threading.Event()

    def _worker() -> None:
        try:
            result["infos"] = lookup_fn(host, port, type=socket.SOCK_STREAM)
        except BaseException as exc:
            result["error"] = exc
        finally:
            done.set()

    t = threading.Thread(target=_worker, name="am-dns-resolve", daemon=True)
    t.start()
    if not done.wait(timeout):
        raise UpstreamFetchError(f"DNS lookup for '{host}' timed out after {timeout:.1f}s")
    if "error" in result:
        raise result["error"]
    return result.get("infos")


def _url_host_port(url: str) -> tuple[str, int]:
    parts = urllib.parse.urlsplit(url)
    host = (parts.hostname or "").strip("[]").lower().rstrip(".")
    port = parts.port if parts.port is not None else 443
    return host, port


def _validate_and_resolve_public_https_url(
    url: str,
    *,
    resolver: Optional[Callable[..., Any]] = None,
    timeout: Optional[float] = None,
) -> tuple[str, list[str]]:
    """Strictly validate *url* as a public HTTPS endpoint and return ``(validated_url, pinned_ips)``."""
    raw_in = str(url or "")
    if any(ord(ch) < 32 or ord(ch) == 127 for ch in raw_in):
        raise SyncValidationError("URL contains forbidden control characters")
    raw = raw_in.strip(" ")
    if not raw or len(raw) > 2048:
        raise SyncValidationError("URL must be a non-empty HTTPS URL")
    parts = urllib.parse.urlsplit(raw)
    if parts.scheme.lower() != "https":
        raise SyncValidationError("Only https:// URLs are allowed")
    if parts.username is not None or parts.password is not None:
        raise SyncValidationError("Credentials in URL are not allowed")
    try:
        raw_port = parts.port
    except ValueError as exc:
        raise SyncValidationError(f"Invalid URL port: {exc}") from exc
    if raw_port is not None and (raw_port <= 0 or raw_port > 65535):
        raise SyncValidationError(f"Invalid URL port: {raw_port}")

    host = (parts.hostname or "").strip("[]").lower().rstrip(".")
    if not host:
        raise SyncValidationError("URL hostname is missing")
    if (
        host in ("localhost", "localhost.localdomain", "host.docker.internal")
        or host.endswith(".local")
        or host.endswith(".internal")
        or host.endswith(".localhost")
    ):
        raise SyncValidationError(f"Blocked local/internal host: {host}")

    # Direct IP literal check before DNS lookup
    try:
        ip_obj = ipaddress.ip_address(host)
    except ValueError:
        ip_obj = None
    if ip_obj is not None and _is_forbidden_ip(str(ip_obj)):
        raise SyncValidationError(f"Blocked non-public IP address: {host}")

    port = raw_port if raw_port is not None else 443
    lookup_fn = resolver or socket.getaddrinfo
    try:
        infos = _resolve_dns_bounded(lookup_fn, host, port, timeout=timeout)
    except UpstreamFetchError:
        raise
    except OSError as exc:
        raise UpstreamFetchError(f"Cannot resolve host '{host}': {exc}") from exc

    if not infos:
        raise UpstreamFetchError(f"Host '{host}' resolved to no addresses")

    pinned_ips: list[str] = []
    seen_ips: set[str] = set()
    for info in infos:
        sockaddr = info[4]
        ip_text = sockaddr[0] if isinstance(sockaddr, (tuple, list)) and sockaddr else ""
        ip_clean = str(ip_text or "").strip("[]")
        if not ip_clean or _is_forbidden_ip(ip_clean):
            raise SyncValidationError(f"Blocked non-public resolved address for host '{host}'")
        if ip_clean not in seen_ips:
            seen_ips.add(ip_clean)
            pinned_ips.append(ip_clean)

    return raw, pinned_ips


def validate_public_https_url(
    url: str,
    *,
    resolver: Optional[Callable[..., Any]] = None,
) -> str:
    """Strictly validate that *url* is a public HTTPS endpoint (SSRF protection)."""
    validated_url, _ = _validate_and_resolve_public_https_url(url, resolver=resolver)
    return validated_url


class _BlockedHTTPHandler(urllib.request.HTTPHandler):
    def http_open(self, req: urllib.request.Request) -> Any:
        raise SyncValidationError("Only https:// URLs are allowed")


class _PinnedHTTPSConnection(http.client.HTTPSConnection):
    """HTTPSConnection that connects directly to pre-validated public IPs with TLS SNI verification."""

    def __init__(
        self,
        host: str,
        port: Optional[int] = None,
        *,
        pinned_by_host_port: Mapping[tuple[str, int], list[str]],
        deadline: Optional[float] = None,
        **kwargs: Any,
    ) -> None:
        super().__init__(host, port=port, **kwargs)
        self._pinned_by_host_port = pinned_by_host_port
        self._deadline = deadline

    def connect(self) -> None:
        norm_host = str(self.host or "").strip("[]").lower().rstrip(".")
        norm_port = int(self.port or 443)
        pinned_ips = self._pinned_by_host_port.get((norm_host, norm_port))
        if not pinned_ips:
            raise SyncValidationError(f"Refused unpinned HTTPS connection to {norm_host}:{norm_port}")

        last_exc: Optional[OSError] = None
        sock: Optional[socket.socket] = None
        for ip_addr in pinned_ips:
            conn_timeout = self.timeout
            if self._deadline is not None:
                rem = self._deadline - time.monotonic()
                if rem <= 0:
                    raise UpstreamFetchError("Request timed out before connecting")
                if conn_timeout is None or conn_timeout is socket._GLOBAL_DEFAULT_TIMEOUT:
                    conn_timeout = rem
                else:
                    conn_timeout = min(float(conn_timeout), rem)
            try:
                sock = socket.create_connection(
                    (ip_addr, norm_port),
                    timeout=conn_timeout,
                    source_address=self.source_address,
                )
                break
            except OSError as exc:
                last_exc = exc

        if sock is None:
            raise last_exc or OSError(f"Failed to connect to pinned IPs for {norm_host}:{norm_port}")

        try:
            if self._tunnel_host:
                sock.close()
                raise SyncValidationError("HTTP CONNECT tunnel is not permitted")
            self.sock = self._context.wrap_socket(sock, server_hostname=norm_host)
        except Exception:
            try:
                sock.close()
            except OSError:
                pass
            raise


class _PinnedHTTPSHandler(urllib.request.HTTPSHandler):
    def __init__(
        self,
        pinned_by_host_port: Mapping[tuple[str, int], list[str]],
        *,
        deadline: Optional[float] = None,
        context: Optional[ssl.SSLContext] = None,
    ) -> None:
        ctx = context if context is not None else ssl.create_default_context()
        super().__init__(context=ctx)
        self._pinned_by_host_port = pinned_by_host_port
        self._deadline = deadline

    def https_open(self, req: urllib.request.Request) -> Any:
        host_port = _url_host_port(req.full_url)
        if host_port not in self._pinned_by_host_port:
            raise SyncValidationError(f"Refused unpinned HTTPS request to {host_port[0]}:{host_port[1]}")

        def _conn_factory(host: str, **kwargs: Any) -> _PinnedHTTPSConnection:
            return _PinnedHTTPSConnection(
                host,
                pinned_by_host_port=self._pinned_by_host_port,
                deadline=self._deadline,
                **kwargs,
            )

        return self.do_open(_conn_factory, req, context=self._context)


class _SafeRedirectHandler(urllib.request.HTTPRedirectHandler):
    max_redirections = 5
    max_repeats = 2

    def __init__(
        self,
        resolver: Optional[Callable[..., Any]] = None,
        *,
        pinned_by_host_port: Optional[dict[tuple[str, int], list[str]]] = None,
        deadline: Optional[float] = None,
    ) -> None:
        super().__init__()
        self._resolver = resolver
        self._pinned_by_host_port = pinned_by_host_port
        self._deadline = deadline

    @staticmethod
    def _close_fp(fp: Any) -> None:
        if fp is not None:
            try:
                fp.close()
            except Exception:
                pass

    def _remaining_timeout(self) -> Optional[float]:
        if self._deadline is None:
            return None
        rem = self._deadline - time.monotonic()
        if rem <= 0:
            raise UpstreamFetchError("Request timed out during redirect")
        return rem

    def _record_pinned(self, url: str, pinned_ips: list[str]) -> None:
        if self._pinned_by_host_port is not None:
            self._pinned_by_host_port[_url_host_port(url)] = list(pinned_ips)

    def redirect_request(self, req: Any, fp: Any, code: int, msg: str, headers: Any, newurl: str) -> Any:
        try:
            rem = self._remaining_timeout()
            validated, pinned_ips = _validate_and_resolve_public_https_url(
                newurl, resolver=self._resolver, timeout=rem
            )
            self._record_pinned(validated, pinned_ips)
        except Exception:
            self._close_fp(fp)
            raise
        return super().redirect_request(req, fp, code, msg, headers, validated)

    def http_error_302(self, req: Any, fp: Any, code: int, msg: str, headers: Any) -> Any:
        if "location" in headers:
            raw_loc = headers["location"]
        elif "uri" in headers:
            raw_loc = headers["uri"]
        else:
            return None

        visited: dict[str, int] = dict(getattr(req, "redirect_dict", None) or {})
        total_hops = sum(visited.values())
        if total_hops >= self.max_redirections:
            self._close_fp(fp)
            raise UpstreamFetchError(f"Too many redirects (limit {self.max_redirections})")

        # Strip optional HTTP header whitespace only after rejecting embedded control chars via validator
        if any(ord(ch) < 32 or ord(ch) == 127 for ch in str(raw_loc or "")):
            self._close_fp(fp)
            raise SyncValidationError("Redirect location contains forbidden control characters")
        joined = urllib.parse.urljoin(req.full_url, str(raw_loc).strip(" "))
        try:
            rem = self._remaining_timeout()
            validated_url, pinned_ips = _validate_and_resolve_public_https_url(
                joined, resolver=self._resolver, timeout=rem
            )
            self._record_pinned(validated_url, pinned_ips)
        except Exception:
            self._close_fp(fp)
            raise

        if visited.get(validated_url, 0) >= self.max_repeats or validated_url == req.full_url:
            self._close_fp(fp)
            raise UpstreamFetchError(f"Redirect loop detected for {validated_url}")

        # Drain only a tiny bounded prefix (avoid unbounded fp.read() on malicious 30x responses)
        if fp is not None:
            try:
                fp.read(4096)
            except Exception:
                pass
            self._close_fp(fp)

        new_req = super().redirect_request(req, fp, code, msg, headers, validated_url)
        if not new_req:
            return None
        visited[validated_url] = visited.get(validated_url, 0) + 1
        new_req.redirect_dict = visited
        req_timeout = getattr(req, "timeout", socket._GLOBAL_DEFAULT_TIMEOUT)
        if self._deadline is not None:
            rem_open = self._remaining_timeout()
            if rem_open is not None:
                req_timeout = (
                    rem_open
                    if req_timeout is None or req_timeout is socket._GLOBAL_DEFAULT_TIMEOUT
                    else min(float(req_timeout), rem_open)
                )
        return self.parent.open(new_req, timeout=req_timeout)

    http_error_301 = http_error_303 = http_error_307 = http_error_308 = http_error_302


def _set_response_socket_timeout(resp: Any, remaining: float) -> None:
    try:
        fp = getattr(resp, "fp", None)
        raw = getattr(fp, "raw", None)
        sock = getattr(raw, "_sock", None)
        if sock is not None and hasattr(sock, "settimeout"):
            sock.settimeout(max(0.05, remaining))
    except Exception:
        pass


def _http_get_json(
    url: str,
    *,
    timeout: float = 10.0,
    max_bytes: int = _MAX_RESPONSE_BYTES,
    validate_ssrf: bool = True,
    resolver: Optional[Callable[..., Any]] = None,
    opener: Optional[Any] = None,
    pre_resolved_ips: Optional[list[str]] = None,
) -> Any:
    total_timeout = max(0.1, float(timeout))
    deadline = time.monotonic() + total_timeout
    pinned_by_host_port: dict[tuple[str, int], list[str]] = {}

    if validate_ssrf:
        rem = deadline - time.monotonic()
        target_url, pinned_ips = _validate_and_resolve_public_https_url(
            url, resolver=resolver, timeout=rem
        )
        pinned_by_host_port[_url_host_port(target_url)] = pinned_ips
    else:
        target_url = url
        if pre_resolved_ips is not None:
            pinned_by_host_port[_url_host_port(target_url)] = list(pre_resolved_ips)

    req = urllib.request.Request(
        target_url,
        headers={
            "User-Agent": _USER_AGENT,
            "Accept": "application/json",
        },
        method="GET",
    )
    if opener is not None:
        active_opener = opener
    elif validate_ssrf or pre_resolved_ips is not None:
        active_opener = urllib.request.build_opener(
            urllib.request.ProxyHandler({}),
            _BlockedHTTPHandler(),
            _PinnedHTTPSHandler(pinned_by_host_port, deadline=deadline),
            _SafeRedirectHandler(
                resolver=resolver,
                pinned_by_host_port=pinned_by_host_port,
                deadline=deadline,
            ),
        )
    else:
        active_opener = urllib.request.build_opener(
            urllib.request.ProxyHandler({}),
            _SafeRedirectHandler(resolver=resolver, deadline=deadline),
        )

    try:
        open_timeout = deadline - time.monotonic()
        if open_timeout <= 0:
            raise UpstreamFetchError(f"Request to {url} timed out")
        with active_opener.open(req, timeout=open_timeout) as resp:
            chunks: list[bytes] = []
            total = 0
            while True:
                rem_read = deadline - time.monotonic()
                if rem_read <= 0:
                    raise UpstreamFetchError(f"Request to {url} timed out while reading response")
                _set_response_socket_timeout(resp, rem_read)
                chunk = resp.read(65536)
                if not chunk:
                    break
                total += len(chunk)
                if total > max_bytes:
                    raise UpstreamFetchError(f"Response exceeded {_format_byte_limit(max_bytes)} size limit")
                chunks.append(chunk)
    except (SyncValidationError, UpstreamFetchError):
        raise
    except Exception as exc:
        raise UpstreamFetchError(f"Request to {url} failed: {exc}") from exc

    raw_bytes = b"".join(chunks)
    try:
        return json.loads(raw_bytes.decode("utf-8"))
    except (UnicodeDecodeError, ValueError) as exc:
        raise UpstreamFetchError(f"Invalid JSON payload from {url}: {exc}") from exc


def _extract_fx_rate(source_id: str, payload: Any) -> float:
    if not isinstance(payload, Mapping):
        raise ValueError("FX response is not a JSON object")
    if source_id in ("frankfurter", "open_er_api"):
        rates = payload.get("rates")
        if not isinstance(rates, Mapping) or "CNY" not in rates:
            raise ValueError("Missing rates.CNY field")
        raw_val = rates["CNY"]
    elif source_id == "jsdelivr_currency":
        usd_map = payload.get("usd")
        if not isinstance(usd_map, Mapping) or "cny" not in usd_map:
            raise ValueError("Missing usd.cny field")
        raw_val = usd_map["cny"]
    else:
        raise ValueError(f"Unknown FX source '{source_id}'")

    if isinstance(raw_val, bool):
        raise ValueError("FX rate must be a number, not boolean")
    val = float(raw_val)

    if not math.isfinite(val) or val < _FX_MIN_RATE or val > _FX_MAX_RATE:
        raise ValueError(f"FX rate {val} out of sanity bounds [{_FX_MIN_RATE}, {_FX_MAX_RATE}]")
    return round(val, 4)


def fetch_live_fx(
    *,
    timeout: float = _FX_TIMEOUT_SEC,
    fetcher: Optional[Callable[[str, float], Any]] = None,
) -> dict[str, Any]:
    """Fetch latest USD->CNY exchange rate with 3-source ordered fallback."""
    attempts: list[dict[str, Any]] = []
    for source_id, label, url in FX_SOURCES:
        t0 = time.perf_counter()
        try:
            payload = (
                fetcher(url, timeout)
                if fetcher is not None
                else _http_get_json(url, timeout=timeout, max_bytes=512 * 1024)
            )
            rate = _extract_fx_rate(source_id, payload)
            elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 1)
            attempts.append({"source": source_id, "label": label, "ok": True, "durationMs": elapsed_ms})
            return {
                "ok": True,
                "usdToCny": rate,
                "source": source_id,
                "sourceLabel": label,
                "updatedAt": _iso_now(),
                "attempts": attempts,
            }
        except Exception as exc:
            elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 1)
            attempts.append(
                {"source": source_id, "label": label, "ok": False, "error": str(exc), "durationMs": elapsed_ms}
            )

    summary = "; ".join(f"{a['source']}: {a.get('error', 'failed')}" for a in attempts)
    return {
        "ok": False,
        "error": f"All FX sources failed ({summary})",
        "attempts": attempts,
    }


def _per_token_to_per_million(raw_val: Any) -> Optional[float]:
    if raw_val is None or isinstance(raw_val, bool):
        return None
    try:
        num = float(raw_val)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(num) or num < 0:
        return None
    per_m = round(num * 1_000_000.0, 6)
    if per_m > 100000.0:
        return None
    return per_m


def _per_million_rate(raw_val: Any) -> Optional[float]:
    if raw_val is None or isinstance(raw_val, bool):
        return None
    try:
        num = float(raw_val)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(num) or num < 0 or num > 100000.0:
        return None
    return round(num, 6)


def _merge_candidate(
    out: dict[str, tuple[int, dict[str, Any]]],
    raw_id: str,
    entry: dict[str, Any],
    base_score: int,
) -> None:
    if not raw_id or _SKIP_VARIANT_RE.search(raw_id):
        return
    raw_low = raw_id.strip().lower()
    bare = _extract_bare_model(raw_low)
    stripped = _strip_model_suffixes(bare) if bare else ""
    if not stripped or stripped == "unknown":
        return

    builtin_models = DEFAULT_PRICING_CONFIG["models"]
    if stripped in builtin_models:
        mk = stripped
    elif stripped in _BUILTIN_EXACT_ALIASES:
        mk = _BUILTIN_EXACT_ALIASES[stripped]
    elif stripped.replace(".", "-") in builtin_models:
        mk = stripped.replace(".", "-")
    else:
        mk = stripped

    if not mk or mk == "unknown" or len(mk) > 96:
        return
    score = base_score
    bare_raw = raw_low.rsplit("/", 1)[-1]
    if bare_raw == mk:
        score += 40
    if not _DATED_SUFFIX_RE.search(bare_raw):
        score += 15
    if entry["input"] > 0 or entry["output"] > 0:
        score += 20
    if entry.get("_hasExplicitCache"):
        score += 10
    prev = out.get(mk)
    if prev is None or score > prev[0]:
        clean = {k: v for k, v in entry.items() if not k.startswith("_")}
        out[mk] = (score, clean)


def _parse_openrouter_pricing_entry(
    raw_id: str,
    item: Mapping[str, Any],
    *,
    note_prefix: str,
    source_url: str = "",
) -> Optional[dict[str, Any]]:
    pricing = item.get("pricing")
    if not isinstance(pricing, Mapping):
        return None
    inp = _per_token_to_per_million(pricing.get("prompt"))
    outp = _per_token_to_per_million(pricing.get("completion"))
    if inp is None or outp is None:
        return None
    cr = _per_token_to_per_million(pricing.get("input_cache_read"))
    cw = _per_token_to_per_million(pricing.get("input_cache_write"))
    has_cache = cr is not None or cw is not None
    if cr is None:
        cr = round(inp * 0.1, 6)
    if cw is None:
        cw = inp

    name = str(item.get("name") or "").strip()
    note = f"{name} ({note_prefix})" if name else f"{raw_id} ({note_prefix})"
    res: dict[str, Any] = {
        "provider": _display_vendor(raw_id),
        "input": inp,
        "output": outp,
        "cacheRead": cr,
        "cacheWrite": cw,
        "note": note[:180],
        "_hasExplicitCache": has_cache,
    }
    if source_url:
        res["sourceUrl"] = source_url
    return res


def _parse_hermes_local_cache_readonly(hermes_home: str | Path) -> tuple[dict[str, dict[str, Any]], str]:
    """Read-only stat-cached parse of Hermes's local OpenRouter metadata disk cache."""
    cache_path = Path(hermes_home).expanduser() / "cache" / "openrouter_model_metadata.json"
    path_key = str(cache_path)
    if not cache_path.is_file():
        with _local_cache_lock:
            _local_cache_parsed.pop(path_key, None)
        raise FileNotFoundError(f"Hermes local model cache not found at {cache_path}")

    st = cache_path.stat()
    mtime_ns = st.st_mtime_ns
    size_bytes = st.st_size
    with _local_cache_lock:
        hit = _local_cache_parsed.get(path_key)
        if hit is not None and hit[0] == mtime_ns and hit[1] == size_bytes:
            return hit[3], hit[2]

    updated_at = datetime.fromtimestamp(st.st_mtime, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    raw = json.loads(cache_path.read_text(encoding="utf-8-sig"))
    if not isinstance(raw, Mapping):
        raise ValueError("Hermes local model cache is not a JSON object")

    ranked: dict[str, tuple[int, dict[str, Any]]] = {}
    for raw_id, item in raw.items():
        if not isinstance(item, Mapping):
            continue
        parsed = _parse_openrouter_pricing_entry(
            str(raw_id), item, note_prefix="Hermes local cache"
        )
        if parsed is None:
            continue
        base_score = 20 if "/" in str(raw_id) else 10
        _merge_candidate(ranked, str(raw_id), parsed, base_score)

    models = {mk: data for mk, (_, data) in ranked.items()}
    with _local_cache_lock:
        if len(_local_cache_parsed) >= 8:
            _local_cache_parsed.clear()
        _local_cache_parsed[path_key] = (mtime_ns, size_bytes, updated_at, models)
    return models, updated_at


def parse_hermes_local_cache(hermes_home: str | Path) -> tuple[dict[str, dict[str, Any]], str]:
    """Read-only parse of Hermes's local OpenRouter metadata disk cache (zero network)."""
    models, updated_at = _parse_hermes_local_cache_readonly(hermes_home)
    return copy.deepcopy(models), updated_at


def lookup_local_cache_suggestions(
    hermes_home: str | Path,
    canonical_keys: list[str] | set[str],
) -> dict[str, dict[str, Any]]:
    """Best-effort zero-network pricing lookup for unmatched models from Hermes local cache."""
    targets = {str(k or "").strip().lower() for k in canonical_keys if str(k or "").strip()}
    if not targets:
        return {}
    try:
        catalog, _ = _parse_hermes_local_cache_readonly(hermes_home)
    except Exception:
        return {}
    return {k: dict(catalog[k]) for k in targets if k in catalog}


def get_local_cache_info(hermes_home: str | Path) -> dict[str, Any]:
    cache_path = Path(hermes_home).expanduser() / "cache" / "openrouter_model_metadata.json"
    try:
        if cache_path.is_file():
            st = cache_path.stat()
            return {
                "available": True,
                "path": str(cache_path),
                "updatedAt": datetime.fromtimestamp(st.st_mtime, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "sizeBytes": int(st.st_size),
            }
    except OSError:
        pass
    return {"available": False, "path": str(cache_path), "updatedAt": "", "sizeBytes": 0}


def parse_openrouter_payload(
    payload: Any,
    *,
    source_url: str = "https://openrouter.ai/models",
    note_prefix: str = "OpenRouter",
) -> dict[str, dict[str, Any]]:
    items = payload.get("data") if isinstance(payload, Mapping) else None
    if not isinstance(items, list):
        raise UpstreamFetchError("OpenRouter payload missing 'data' list")
    ranked: dict[str, tuple[int, dict[str, Any]]] = {}
    for item in items:
        if not isinstance(item, Mapping):
            continue
        raw_id = str(item.get("id") or "").strip()
        if not raw_id:
            continue
        parsed = _parse_openrouter_pricing_entry(
            raw_id,
            item,
            note_prefix=note_prefix,
            source_url=source_url,
        )
        if parsed is None:
            continue
        _merge_candidate(ranked, raw_id, parsed, 20)
    return {mk: data for mk, (_, data) in ranked.items()}


def parse_models_dev_payload(payload: Any) -> dict[str, dict[str, Any]]:
    if not isinstance(payload, Mapping):
        raise UpstreamFetchError("Models.dev payload must be a JSON object")
    ranked: dict[str, tuple[int, dict[str, Any]]] = {}
    for prov_id, prov_block in payload.items():
        if not isinstance(prov_block, Mapping):
            continue
        models_map = prov_block.get("models")
        if not isinstance(models_map, Mapping):
            continue
        prov_low = str(prov_id or "").strip().lower()
        prov_name = str(prov_block.get("name") or prov_id or "").strip()
        base_score = 50 if prov_low in _MODELS_DEV_DIRECT_PROVIDERS else 10
        for raw_id, item in models_map.items():
            if not isinstance(item, Mapping):
                continue
            cost = item.get("cost")
            if not isinstance(cost, Mapping):
                continue
            inp = _per_million_rate(cost.get("input"))
            outp = _per_million_rate(cost.get("output"))
            if inp is None or outp is None:
                continue
            cr = _per_million_rate(cost.get("cache_read"))
            cw = _per_million_rate(cost.get("cache_write"))
            has_cache = cr is not None or cw is not None
            if cr is None:
                cr = round(inp * 0.1, 6)
            if cw is None:
                cw = inp
            name = str(item.get("name") or raw_id).strip()
            entry = {
                "provider": _display_vendor(str(raw_id), prov_name),
                "input": inp,
                "output": outp,
                "cacheRead": cr,
                "cacheWrite": cw,
                "note": f"{name} (models.dev)"[:180],
                "sourceUrl": "https://models.dev",
                "_hasExplicitCache": has_cache,
            }
            _merge_candidate(ranked, str(raw_id), entry, base_score)
    return {mk: data for mk, (_, data) in ranked.items()}


def parse_litellm_payload(payload: Any) -> dict[str, dict[str, Any]]:
    if not isinstance(payload, Mapping):
        raise UpstreamFetchError("LiteLLM payload must be a JSON object")
    ranked: dict[str, tuple[int, dict[str, Any]]] = {}
    for raw_id, item in payload.items():
        if raw_id == "sample_spec" or not isinstance(item, Mapping):
            continue
        mode = str(item.get("mode") or "").strip().lower()
        if mode and mode not in ("chat", "responses", "completion"):
            continue
        inp = _per_token_to_per_million(item.get("input_cost_per_token"))
        outp = _per_token_to_per_million(item.get("output_cost_per_token"))
        if inp is None or outp is None:
            continue
        cr = _per_token_to_per_million(item.get("cache_read_input_token_cost"))
        cw = _per_token_to_per_million(item.get("cache_creation_input_token_cost"))
        has_cache = cr is not None or cw is not None
        if cr is None:
            cr = round(inp * 0.1, 6)
        if cw is None:
            cw = inp
        litellm_prov = str(item.get("litellm_provider") or "").strip().lower()
        base_score = 50 if litellm_prov in _LITELLM_DIRECT_PROVIDERS else 10
        entry = {
            "provider": _display_vendor(str(raw_id), litellm_prov),
            "input": inp,
            "output": outp,
            "cacheRead": cr,
            "cacheWrite": cw,
            "note": f"{raw_id} (LiteLLM)"[:180],
            "sourceUrl": "https://models.litellm.ai",
            "_hasExplicitCache": has_cache,
        }
        _merge_candidate(ranked, str(raw_id), entry, base_score)
    return {mk: data for mk, (_, data) in ranked.items()}


def parse_custom_catalog_payload(payload: Any, custom_url: str = "") -> dict[str, dict[str, Any]]:
    if not isinstance(payload, Mapping):
        raise UpstreamFetchError("Custom pricing payload must be a JSON object")
    if isinstance(payload.get("data"), list):
        return parse_openrouter_payload(
            payload,
            source_url=custom_url or "https://openrouter.ai/models",
            note_prefix="custom sync" if custom_url else "OpenRouter",
        )
    models_obj = payload.get("models") if isinstance(payload.get("models"), Mapping) else payload
    ranked: dict[str, tuple[int, dict[str, Any]]] = {}
    for raw_id, item in models_obj.items():
        if raw_id == "sample_spec" or not isinstance(item, Mapping):
            continue
        if "input_cost_per_token" in item or "output_cost_per_token" in item:
            mode = str(item.get("mode") or "").strip().lower()
            if mode and mode not in ("chat", "responses", "completion"):
                continue
            inp = _per_token_to_per_million(item.get("input_cost_per_token"))
            outp = _per_token_to_per_million(item.get("output_cost_per_token"))
            cr = _per_token_to_per_million(item.get("cache_read_input_token_cost"))
            cw = _per_token_to_per_million(item.get("cache_creation_input_token_cost"))
        else:
            inp = _per_million_rate(item.get("input"))
            outp = _per_million_rate(item.get("output"))
            cr = _per_million_rate(item.get("cacheRead"))
            cw = _per_million_rate(item.get("cacheWrite"))
        if inp is None or outp is None:
            continue
        has_cache = cr is not None or cw is not None
        if cr is None:
            cr = round(inp * 0.1, 6)
        if cw is None:
            cw = inp
        entry: dict[str, Any] = {
            "provider": str(item.get("provider") or _display_vendor(str(raw_id))).strip() or "Custom",
            "input": inp,
            "output": outp,
            "cacheRead": cr,
            "cacheWrite": cw,
            "note": str(item.get("note") or f"{raw_id} (custom sync)").strip()[:180],
            "_hasExplicitCache": has_cache,
        }
        su = str(item.get("sourceUrl") or custom_url or "").strip()
        if su:
            entry["sourceUrl"] = su
        _merge_candidate(ranked, str(raw_id), entry, 30)
    if not ranked:
        raise UpstreamFetchError("No valid model pricing entries found in custom catalog")
    return {mk: data for mk, (_, data) in ranked.items()}


def fetch_catalog_source(
    source: str,
    *,
    hermes_home: str | Path,
    custom_url: str = "",
    timeout: float = _CATALOG_TIMEOUT_SEC,
    fetcher: Optional[Callable[[str, float], Any]] = None,
    resolver: Optional[Callable[..., Any]] = None,
    use_cache: bool = False,
) -> tuple[dict[str, dict[str, Any]], str]:
    """Fetch & normalize pricing models from the selected source."""
    src = str(source or "").strip().lower()
    if src not in VALID_CATALOG_SOURCES:
        raise SyncValidationError(
            f"Unsupported catalog source '{source}'; expected one of {sorted(VALID_CATALOG_SOURCES)}"
        )

    if src == "hermes_cache":
        # Local disk read is fast (~5ms) and always fresh; skip in-memory cache so file edits/removals apply immediately
        return parse_hermes_local_cache(hermes_home)

    validated_custom_url = ""
    pinned_custom_ips: Optional[list[str]] = None
    if src == "custom_url":
        # Pass raw custom_url BEFORE stripping so control chars (\n, \r, \t, \x0b) are rejected
        validated_custom_url, pinned_custom_ips = _validate_and_resolve_public_https_url(
            str(custom_url or ""),
            resolver=resolver,
            timeout=timeout,
        )

    cache_key = (src, validated_custom_url if src == "custom_url" else "")

    if use_cache:
        with _preview_cache_lock:
            cached = _preview_cache.get(cache_key)
            if cached is not None and (time.monotonic() - cached[0]) <= _PREVIEW_CACHE_TTL_SEC:
                return copy.deepcopy(cached[2]), cached[1]

    if src == "custom_url":
        payload = (
            fetcher(validated_custom_url, timeout)
            if fetcher is not None
            else _http_get_json(
                validated_custom_url,
                timeout=timeout,
                validate_ssrf=False,
                resolver=resolver,
                pre_resolved_ips=pinned_custom_ips,
            )
        )
        models = parse_custom_catalog_payload(payload, custom_url=validated_custom_url)
        updated_at = _iso_now()
    else:
        url = CATALOG_SOURCE_URLS[src]
        payload = (
            fetcher(url, timeout)
            if fetcher is not None
            else _http_get_json(url, timeout=timeout, validate_ssrf=True, resolver=resolver)
        )
        if src == "openrouter":
            models = parse_openrouter_payload(payload)
        elif src == "models_dev":
            models = parse_models_dev_payload(payload)
        elif src == "litellm":
            models = parse_litellm_payload(payload)
        else:  # pragma: no cover
            raise SyncValidationError(f"Unsupported catalog source '{src}'")
        updated_at = _iso_now()

    with _preview_cache_lock:
        if len(_preview_cache) >= 16:
            oldest_key = min(_preview_cache.items(), key=lambda kv: kv[1][0])[0]
            _preview_cache.pop(oldest_key, None)
        _preview_cache[cache_key] = (time.monotonic(), updated_at, copy.deepcopy(models))

    return models, updated_at


def _rates_equal(a: Mapping[str, Any], b: Mapping[str, Any], tol: float = 1e-6) -> bool:
    return all(abs(safe_float(a.get(f), 0.0) - safe_float(b.get(f), 0.0)) <= tol for f in _RATE_FIELDS)


def _pct_delta(old_val: float, new_val: float) -> Optional[float]:
    if old_val <= 0:
        return None
    return round(((new_val - old_val) / old_val) * 100.0, 1)


def compute_catalog_diff(
    engine: PricingEngine,
    fetched_models: Mapping[str, Mapping[str, Any]],
    *,
    used_keys: Optional[set[str]] = None,
    unmatched_keys: Optional[set[str]] = None,
    max_added: int = 400,
) -> dict[str, Any]:
    """Compare *fetched_models* against current effective pricing and classify diff buckets."""
    cfg = engine.get_config()
    persisted = engine.get_persisted_state()
    current_models = cfg.get("models") or {}
    model_meta = cfg.get("modelMeta") or {}
    locked_keys = set((persisted.get("userOverrides") or {}).keys()) | set(
        (persisted.get("customModels") or {}).keys()
    )
    used_set = used_keys or set()
    unmatched_set = unmatched_keys or set()

    updated: list[dict[str, Any]] = []
    added: list[dict[str, Any]] = []
    locked_by_user: list[dict[str, Any]] = []
    unchanged_count = 0

    for mk, proposed in fetched_models.items():
        if mk not in current_models:
            added.append(
                {
                    "key": mk,
                    "provider": str(proposed.get("provider") or "Other"),
                    "proposed": dict(proposed),
                    "origin": "new",
                    "locked": False,
                    "isUsed": mk in used_set,
                    "isUnmatched": mk in unmatched_set,
                }
            )
            continue

        cur = current_models[mk]
        if _rates_equal(cur, proposed):
            unchanged_count += 1
            continue

        cur_summary = {
            "provider": str(cur.get("provider") or "Other"),
            "input": safe_float(cur.get("input"), 0.0),
            "output": safe_float(cur.get("output"), 0.0),
            "cacheRead": safe_float(cur.get("cacheRead"), 0.0),
            "cacheWrite": safe_float(cur.get("cacheWrite"), 0.0),
            "note": str(cur.get("note") or ""),
        }
        item = {
            "key": mk,
            "provider": str(cur.get("provider") or proposed.get("provider") or "Other"),
            "current": cur_summary,
            "proposed": dict(proposed),
            "origin": str((model_meta.get(mk) or {}).get("origin") or "builtin"),
            "locked": mk in locked_keys,
            "isUsed": mk in used_set,
            "isUnmatched": mk in unmatched_set,
            "inputDeltaPct": _pct_delta(cur_summary["input"], safe_float(proposed.get("input"), 0.0)),
            "outputDeltaPct": _pct_delta(cur_summary["output"], safe_float(proposed.get("output"), 0.0)),
        }
        if mk in locked_keys:
            locked_by_user.append(item)
        else:
            updated.append(item)

    updated.sort(key=lambda x: (not x["isUsed"], x["provider"].lower(), x["key"]))
    locked_by_user.sort(key=lambda x: (not x["isUsed"], x["provider"].lower(), x["key"]))
    added.sort(
        key=lambda x: (
            not x["isUnmatched"],
            not x["isUsed"],
            x["provider"] not in _MAINSTREAM_VENDORS,
            x["provider"].lower(),
            x["key"],
        )
    )

    total_added = len(added)
    truncated_added = max(0, total_added - max_added)
    if truncated_added > 0:
        added = added[:max_added]

    return {
        "updated": updated,
        "added": added,
        "lockedByUser": locked_by_user,
        "unchangedCount": unchanged_count,
        "summary": {
            "fetchedCount": len(fetched_models),
            "updatedCount": len(updated),
            "addedCount": total_added,
            "addedShown": len(added),
            "addedTruncated": truncated_added,
            "lockedCount": len(locked_by_user),
            "unchangedCount": unchanged_count,
        },
    }


def clear_preview_cache() -> None:
    with _preview_cache_lock:
        _preview_cache.clear()
    with _local_cache_lock:
        _local_cache_parsed.clear()
