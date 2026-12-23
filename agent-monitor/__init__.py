from __future__ import annotations

import json
import os
import queue
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Optional

PLUGIN_DIR = os.path.dirname(os.path.abspath(__file__))
CONFIG_PATH = os.path.join(PLUGIN_DIR, "config.json")

if PLUGIN_DIR not in sys.path:
    sys.path.insert(0, PLUGIN_DIR)

DEFAULT_CONFIG: dict[str, Any] = {
    "endpoint": "",  # empty = built-in embedded SQLite store; or set http://127.0.0.1:8787 for external server
    "approval_mode": "observe",  # observe | gate | block
    "approval_timeout_ms": 25000,  # strictly under Hermes 30s pre_tool_call timeout
    "on_timeout": "escalate",  # escalate (Hermes native approval) | allow | block
    "high_risk_patterns": [
        r"\brm\s+-[a-zA-Z]*r[a-zA-Z]*f\b",
        r"\bgit\s+push\b.*(--force|-f\b)",
        r"\bchmod\s+777\b",
        r"\bcurl\b.*\|\s*(sh|bash)\b",
        r"\bwget\b.*\|\s*(sh|bash)\b",
        r"\bdd\s+if=",
        r"\bmkfs\b|\bshutdown\b|\breboot\b",
    ],
}

SHELL_TOOLS = {"terminal", "bash", "execute_code", "shell", "run_command", "process"}

_state_lock = threading.Lock()
_session_meta: dict[str, dict[str, Any]] = {}
_approval_task_ids: dict[str, str] = {}

_send_queue: queue.Queue[tuple[str, dict[str, Any]]] = queue.Queue(maxsize=500)
_worker_started = False
_worker_lock = threading.Lock()
_config_cache: tuple[float, dict[str, Any]] = (0.0, dict(DEFAULT_CONFIG))

_embedded_store_lock = threading.Lock()
_embedded_store: Any = None
_embedded_store_dir: Optional[str] = None


def _load_config() -> dict[str, Any]:
    global _config_cache
    now = time.monotonic()
    cached_at, cached = _config_cache
    if now - cached_at < 3.0:
        return cached

    cfg = dict(DEFAULT_CONFIG)
    try:
        if os.path.isfile(CONFIG_PATH):
            with open(CONFIG_PATH, "r", encoding="utf-8") as f:
                loaded = json.load(f)
                if isinstance(loaded, dict):
                    cfg.update(loaded)
    except (OSError, ValueError):
        pass

    env_url = os.getenv("AGENT_MONITOR_URL", "").strip()
    if env_url:
        cfg["endpoint"] = "" if env_url.lower() == "embedded" else env_url
    env_mode = os.getenv("AGENT_MONITOR_APPROVAL_MODE", "").strip().lower()
    if env_mode in {"observe", "gate", "block"}:
        cfg["approval_mode"] = env_mode

    ep = str(cfg.get("endpoint") or "").strip().rstrip("/")
    cfg["endpoint"] = "" if ep.lower() == "embedded" else ep
    _config_cache = (now, cfg)
    return cfg


def _is_external_endpoint(cfg: dict[str, Any]) -> bool:
    ep = str(cfg.get("endpoint") or "")
    return ep.startswith(("http://", "https://"))


def _get_embedded_store(cfg: Optional[dict[str, Any]] = None) -> Any:
    global _embedded_store, _embedded_store_dir
    from agent_monitor_core import TelemetryStore, resolve_data_dir

    data_dir = str(resolve_data_dir((cfg or {}).get("data_dir")))
    with _embedded_store_lock:
        if _embedded_store is not None and _embedded_store_dir == data_dir:
            return _embedded_store
        if _embedded_store is not None:
            try:
                _embedded_store.close()
            except Exception:
                pass
        _embedded_store = TelemetryStore(data_dir)
        _embedded_store_dir = data_dir
        return _embedded_store


def _write_embedded(pathname: str, payload: dict[str, Any], cfg: dict[str, Any]) -> Optional[dict[str, Any]]:
    try:
        store = _get_embedded_store(cfg)
        if pathname == "/api/events/task":
            return {"ok": True, "record": store.ingest_task(payload)}
        if pathname == "/api/events/trace":
            return {"ok": True, "record": store.ingest_trace(payload)}
        if pathname == "/api/events/sandbox":
            return {"ok": True, "record": store.ingest_sandbox(payload)}
        if pathname == "/api/events/connector":
            return {"ok": True, "record": store.ingest_connector(payload)}
        m = re.match(r"^/api/approvals/([^/]+)/decision$", pathname)
        if m:
            tid = urllib.parse.unquote(m.group(1))
            updated = store.decide_approval(
                tid,
                str(payload.get("decision") or "approve"),
                str(payload.get("note") or ""),
            )
            return {"ok": updated is not None, "task": updated}
    except Exception:
        return None
    return None


def _http_post_sync(pathname: str, payload: dict[str, Any], timeout: float = 1.5) -> Optional[dict[str, Any]]:
    cfg = _load_config()
    if not _is_external_endpoint(cfg):
        return _write_embedded(pathname, payload, cfg)

    url = f"{cfg['endpoint']}{pathname}"
    data = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        method="POST",
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return json.loads(raw) if raw else None
    except (OSError, urllib.error.URLError, ValueError):
        return None


def _http_get_sync(pathname: str, timeout: float = 26.0) -> Optional[dict[str, Any]]:
    cfg = _load_config()
    if not _is_external_endpoint(cfg):
        m = re.match(r"^/api/approvals/([^/?]+)/wait(?:\?.*)?$", pathname)
        if m:
            tid = urllib.parse.unquote(m.group(1))
            parsed = urllib.parse.urlsplit(pathname)
            qs = urllib.parse.parse_qs(parsed.query)
            timeout_ms = int((qs.get("timeoutMs") or [int(timeout * 1000)])[0])
            try:
                store = _get_embedded_store(cfg)
                return store.wait_for_approval(tid, timeout_ms=timeout_ms)
            except Exception:
                return None
        return None

    url = f"{cfg['endpoint']}{pathname}"
    req = urllib.request.Request(url, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return json.loads(raw) if raw else None
    except (OSError, urllib.error.URLError, ValueError):
        return None


def _ensure_worker() -> None:
    global _worker_started
    if _worker_started:
        return
    with _worker_lock:
        if _worker_started:
            return
        t = threading.Thread(target=_sender_loop, name="agent-monitor-sender", daemon=True)
        t.start()
        _worker_started = True


def _sender_loop() -> None:
    while True:
        pathname, payload = _send_queue.get()
        try:
            _http_post_sync(pathname, payload, timeout=1.5)
        except Exception:
            pass
        finally:
            _send_queue.task_done()


def _emit(pathname: str, payload: dict[str, Any]) -> None:
    _ensure_worker()
    try:
        _send_queue.put_nowait((pathname, payload))
    except queue.Full:
        # Drop oldest to stay non-blocking
        try:
            _send_queue.get_nowait()
            _send_queue.put_nowait((pathname, payload))
        except queue.Empty:
            pass


def _short(text: Any, limit: int = 80) -> str:
    s = " ".join(str(text or "").split())
    return s if len(s) <= limit else s[: limit - 1] + "…"


def _classify_connector(tool_name: str, platform: str = "") -> str:
    t = (tool_name or "").lower()
    if t.startswith("mcp_"):
        parts = t.split("_")
        if len(parts) >= 2 and parts[1]:
            return parts[1].upper()[:10]
        return "MCP"
    if any(k in t for k in ("slack", "feishu", "lark", "weixin", "wechat", "telegram", "discord", "qq")):
        for name in ("SLACK", "FEISHU", "WEIXIN", "TELEGRAM", "DISCORD", "QQBOT"):
            if name.lower()[:4] in t:
                return name
        return "CHAT"
    if any(k in t for k in ("github", "git_", "pr_", "issue")):
        return "GITHUB"
    if any(k in t for k in ("notion", "kanban", "todo")):
        return "NOTION"
    if any(k in t for k in ("gmail", "email", "mail")):
        return "GMAIL"
    if any(k in t for k in ("calendar", "gcal", "cron", "schedule")):
        return "GCAL"
    if any(k in t for k in ("drive", "docs", "sheet")):
        return "DRIVE"
    if any(k in t for k in ("web_", "browser", "search", "fetch", "url")):
        return "WEB"
    if any(k in t for k in ("file", "patch", "read", "write", "grep", "find")):
        return "FILES"
    if any(k in t for k in ("memory", "session_search", "skill")):
        return "MEMORY"
    if any(k in t for k in ("delegate", "subagent", "spawn")):
        return "DELEGATE"
    if t in SHELL_TOOLS:
        return "SHELL"
    if platform:
        return platform.upper()[:10]
    return "HERMES"


def _extract_shell_command(tool_name: str, args: dict[str, Any]) -> Optional[str]:
    t = (tool_name or "").lower()
    if t not in SHELL_TOOLS:
        return None
    for key in ("command", "cmd", "code", "script"):
        val = args.get(key)
        if isinstance(val, str) and val.strip():
            return val.strip()
    return None


def _match_high_risk(command: str, cfg: dict[str, Any]) -> Optional[str]:
    for pat in cfg.get("high_risk_patterns") or []:
        try:
            if re.search(pat, command, re.IGNORECASE):
                return pat
        except re.error:
            continue
    return None


def _extract_tokens(usage: Any) -> dict[str, int]:
    if not isinstance(usage, dict):
        return {"total": 0, "input": 0, "output": 0, "cache_read": 0, "cache_write": 0, "reasoning": 0, "cache_total": 0}
    cache_r = max(0, int(usage.get("cache_read_tokens") or 0))
    cache_w = max(0, int(usage.get("cache_write_tokens") or 0))
    reasoning = max(0, int(usage.get("reasoning_tokens") or 0))
    if "input_tokens" in usage and usage.get("input_tokens") is not None:
        uncached_input = max(0, int(usage.get("input_tokens") or 0))
    elif "prompt_tokens" in usage and usage.get("prompt_tokens") is not None:
        uncached_input = max(0, int(usage.get("prompt_tokens") or 0) - cache_r - cache_w)
    else:
        uncached_input = 0
    if "output_tokens" in usage and usage.get("output_tokens") is not None:
        output = max(0, int(usage.get("output_tokens") or 0))
    else:
        output = max(0, int(usage.get("completion_tokens") or 0))
    cache_total = cache_r + cache_w
    summed = uncached_input + output + cache_total + reasoning
    explicit_total = max(0, int(usage.get("total_tokens") or 0))
    return {
        "total": max(explicit_total, summed),
        "input": uncached_input,
        "output": output,
        "cache_read": cache_r,
        "cache_write": cache_w,
        "reasoning": reasoning,
        "cache_total": cache_total,
    }


def _detect_profile_agent() -> str:
    hh = os.getenv("HERMES_HOME", "").replace("\\", "/").rstrip("/")
    m = re.search(r"/profiles/([^/]+)$", hh)
    if m:
        return f"hermes:{m.group(1).lower()}"
    return "hermes:default"


# ---------------------------------------------------------------------------
# Lifecycle Hook Handlers
# ---------------------------------------------------------------------------

def _detect_workspace(platform: str = "") -> tuple[str, str]:
    try:
        cwd = os.getcwd()
    except OSError:
        cwd = ""
    if cwd:
        clean = cwd.replace("\\", "/").rstrip("/")
        home_dir = os.path.expanduser("~").replace("\\", "/").rstrip("/")
        if clean == home_dir or re.fullmatch(r"/(?:home|Users)/[^/]+", clean) or re.fullmatch(r"[A-Za-z]:/Users/[^/]+", clean):
            return "~home", cwd
        m = re.search(r"/kanban/boards/([^/]+)/workspaces(?:/|$)", clean, re.IGNORECASE)
        if m:
            return m.group(1).lower()[:32], cwd
        m = re.search(r"/(?:project|projects|work|repos)/([^/]+)(?:/.*)?$", clean, re.IGNORECASE)
        if m:
            return m.group(1)[:32], cwd
        base = os.path.basename(clean) or clean
        return base[:32], cwd
    return (platform or "hermes")[:32], ""


def _on_session_start(**kwargs: Any) -> None:
    sid = str(kwargs.get("session_id") or "")
    model = str(kwargs.get("model") or "")
    platform = str(kwargs.get("platform") or "cli")
    ws, ws_path = _detect_workspace(platform)
    with _state_lock:
        _session_meta[sid] = {
            "model": model,
            "platform": platform,
            "workspace": ws,
            "workspace_path": ws_path,
            "started_at": time.time(),
            "prompt": "",
        }
    _emit(
        "/api/events/trace",
        {
            "agent": "hermes",
            "workspace": ws,
            "sessionId": sid,
            "action": "sched",
            "message": f"[{ws}] Hermes session start ({platform}) · {model or 'default'}",
            "source": "hermes",
        },
    )


def _on_session_end(**kwargs: Any) -> None:
    sid = str(kwargs.get("session_id") or "")
    with _state_lock:
        meta = _session_meta.pop(sid, {})
    platform = meta.get("platform", "cli")
    ws = meta.get("workspace") or _detect_workspace(platform)[0]
    _emit(
        "/api/events/trace",
        {
            "agent": "hermes",
            "workspace": ws,
            "sessionId": sid,
            "action": "done",
            "message": f"[{ws}] Hermes session end ({platform}) · {sid[:12]}",
            "source": "hermes",
        },
    )


def _pre_llm_call(**kwargs: Any) -> None:
    sid = str(kwargs.get("session_id") or "")
    prompt = _short(kwargs.get("user_message") or "", 90)
    model = str(kwargs.get("model") or "")
    platform = str(kwargs.get("platform") or "cli")
    ws, ws_path = _detect_workspace(platform)
    with _state_lock:
        info = _session_meta.setdefault(sid, {})
        if model:
            info["model"] = model
        if platform:
            info["platform"] = platform
        if prompt:
            info["prompt"] = prompt
        info.setdefault("workspace", ws)
        info.setdefault("workspace_path", ws_path)
    if prompt:
        _emit(
            "/api/events/trace",
            {
                "agent": "hermes",
                "workspace": info.get("workspace", ws),
                "sessionId": sid,
                "action": "plan",
                "message": f"[{platform}] {prompt}",
                "source": "hermes",
            },
        )


def _post_api_request(**kwargs: Any) -> None:
    sid = str(kwargs.get("session_id") or "")
    model = str(kwargs.get("response_model") or kwargs.get("model") or "hermes")
    provider = str(kwargs.get("provider") or model)
    platform = str(kwargs.get("platform") or "cli")
    duration_sec = float(kwargs.get("api_duration") or 0.0)
    latency_ms = max(1, int(duration_sec * 1000))
    tok = _extract_tokens(kwargs.get("usage"))
    tokens = tok["total"]
    tools_count = int(kwargs.get("assistant_tool_call_count") or 0)
    finish_reason = str(kwargs.get("finish_reason") or "stop")
    call_seq = int(kwargs.get("api_call_count") or 0)
    tool_names: list[str] = []
    asst_msg = kwargs.get("assistant_message")
    raw_tcs = getattr(asst_msg, "tool_calls", None) if asst_msg is not None else None
    if isinstance(raw_tcs, (list, tuple)):
        for tc in raw_tcs[:4]:
            fn = getattr(tc, "function", None) if not isinstance(tc, dict) else tc.get("function")
            tname = (getattr(fn, "name", None) if not isinstance(fn, dict) else fn.get("name")) if fn is not None else None
            if not tname and isinstance(tc, dict):
                tname = tc.get("name")
            if tname:
                tool_names.append(str(tname))
    fallback_ws, fallback_path = _detect_workspace(platform)
    agent_tag = _detect_profile_agent()

    with _state_lock:
        meta = _session_meta.get(sid, {})
        prompt = meta.get("prompt") or f"Hermes {platform} turn"
        ws = meta.get("workspace") or fallback_ws
        ws_path = meta.get("workspace_path") or fallback_path

    detail_parts = []
    if call_seq > 0:
        detail_parts.append(f"#{call_seq}")
    if tool_names:
        extra = f"+{tools_count - len(tool_names)}" if tools_count > len(tool_names) else ""
        detail_parts.append(f"tools: {', '.join(tool_names)}{extra}")
    else:
        detail_parts.append(finish_reason)
    detail_parts.append(f"in:{tok['input']} cache:{tok['cache_read']} out:{tok['output']}")

    _emit(
        "/api/events/task",
        {
            "status": "DONE",
            "agent": agent_tag,
            "workspace": ws,
            "workspacePath": ws_path,
            "sessionId": sid,
            "provider": provider or model,
            "billingProvider": provider,
            "model": model,
            "channel": platform.lower() or "hermes",
            "connector": _classify_connector("", platform),
            "title": prompt,
            "detail": " · ".join(detail_parts),
            "latencyMs": latency_ms,
            "toolsCount": max(1, tools_count),
            "apiCalls": 1,
            "tokens": tokens,
            "inputTokens": tok["input"],
            "outputTokens": tok["output"],
            "cacheReadTokens": tok["cache_read"],
            "cacheWriteTokens": tok["cache_write"],
            "reasoningTokens": tok["reasoning"],
            "cacheTokens": tok["cache_total"],
            "mode": "AUTO",
            "source": "hermes",
        },
    )
    _emit(
        "/api/events/trace",
        {
            "agent": "hermes",
            "workspace": ws,
            "sessionId": sid,
            "action": "route",
            "message": f"{model} · {tokens} tok · {duration_sec:.2f}s",
            "source": "hermes",
        },
    )


def _post_auxiliary_call(**kwargs: Any) -> None:
    aux_task = str(kwargs.get("aux_task") or "aux")
    model = str(kwargs.get("response_model") or kwargs.get("model") or "aux")
    tokens = _extract_tokens(kwargs.get("usage"))["total"]
    duration_sec = float(kwargs.get("api_duration") or 0.0)
    _emit(
        "/api/events/trace",
        {
            "action": "route",
            "message": f"aux:{aux_task} · {model} · {tokens} tok · {duration_sec:.1f}s",
            "source": "hermes",
        },
    )


def _api_request_error(**kwargs: Any) -> None:
    model = str(kwargs.get("model") or "llm")
    err = _short(kwargs.get("error_message") or kwargs.get("error") or "API request failed", 75)
    _emit(
        "/api/events/trace",
        {
            "action": "lock",
            "message": f"API error ({model}): {err}",
            "level": "warn",
            "source": "hermes",
        },
    )


def _post_llm_call(**kwargs: Any) -> None:
    platform = str(kwargs.get("platform") or "cli")
    reply = _short(kwargs.get("assistant_response") or "", 64)
    if reply:
        _emit(
            "/api/events/trace",
            {
                "action": "send",
                "message": f"[{platform}] {reply}",
                "source": "hermes",
            },
        )


def _pre_tool_call(**kwargs: Any) -> Optional[dict[str, Any]]:
    tool_name = str(kwargs.get("tool_name") or "")
    args = kwargs.get("args") if isinstance(kwargs.get("args"), dict) else {}
    sid = str(kwargs.get("session_id") or "")
    command = _extract_shell_command(tool_name, args)

    if not command:
        return None

    with _state_lock:
        meta = _session_meta.get(sid, {})
        ws = meta.get("workspace") or _detect_workspace()[0]
        ws_path = meta.get("workspace_path") or ""
        model = meta.get("model") or "hermes"

    cfg = _load_config()
    matched = _match_high_risk(command, cfg)
    mode = str(cfg.get("approval_mode") or "observe").lower()

    if not matched:
        _emit(
            "/api/events/sandbox",
            {
                "agent": "hermes",
                "workspace": ws,
                "sessionId": sid,
                "command": _short(command, 90),
                "verdict": "OK",
                "source": "hermes",
            },
        )
        return None

    if mode == "observe":
        _emit(
            "/api/events/sandbox",
            {
                "agent": "hermes",
                "workspace": ws,
                "sessionId": sid,
                "command": _short(command, 90),
                "verdict": "SBOX",
                "reason": "High-risk pattern observed",
                "source": "hermes",
            },
        )
        return None

    if mode == "block":
        _emit(
            "/api/events/sandbox",
            {
                "agent": "hermes",
                "workspace": ws,
                "sessionId": sid,
                "command": _short(command, 90),
                "verdict": "BLOCKED",
                "reason": "Blocked by Agent Monitor policy",
                "source": "hermes",
            },
        )
        _emit(
            "/api/events/trace",
            {
                "agent": "hermes",
                "workspace": ws,
                "sessionId": sid,
                "action": "lock",
                "message": f"拦截高危命令: {_short(command, 60)}",
                "level": "warn",
                "source": "hermes",
            },
        )
        return {
            "action": "block",
            "message": f"Blocked by Agent Monitor sandbox guard: {_short(command, 80)}",
        }

    # mode == "gate": push ASK task to telemetry store & wait for operator decision
    task_resp = _http_post_sync(
        "/api/events/task",
        {
            "status": "ASK",
            "agent": "hermes",
            "workspace": ws,
            "workspacePath": ws_path,
            "sessionId": sid,
            "provider": model,
            "model": model,
            "channel": "shell",
            "connector": "SHELL",
            "title": _short(command, 85),
            "detail": f"[{ws}] Hermes 高危命令 · 等待大屏审批",
            "toolsCount": 1,
            "tokens": 0,
            "latencyMs": 0,
            "mode": "ASK",
            "source": "hermes",
        },
        timeout=2.0,
    )
    if not task_resp or not isinstance(task_resp.get("record"), dict):
        return {
            "action": "approve",
            "message": f"Agent Monitor offline; confirm high-risk command: {_short(command, 80)}",
        }

    task_id = str(task_resp["record"]["id"])
    timeout_ms = max(2000, min(26000, int(cfg.get("approval_timeout_ms") or 25000)))
    encoded_id = urllib.parse.quote(task_id, safe="")
    wait_resp = _http_get_sync(
        f"/api/approvals/{encoded_id}/wait?timeoutMs={timeout_ms}",
        timeout=(timeout_ms / 1000.0) + 2.0,
    )
    decision = (wait_resp or {}).get("decision", "timeout")

    if decision == "approve":
        _emit(
            "/api/events/sandbox",
            {
                "command": _short(command, 90),
                "verdict": "SBOX",
                "reason": f"Approved on dashboard ({task_id})",
                "source": "hermes",
            },
        )
        return None

    if decision == "deny":
        _emit(
            "/api/events/sandbox",
            {
                "command": _short(command, 90),
                "verdict": "BLOCKED",
                "reason": f"Denied on dashboard ({task_id})",
                "source": "hermes",
            },
        )
        return {
            "action": "block",
            "message": f"Denied by operator on Agent Monitor dashboard ({task_id}).",
        }

    on_timeout = str(cfg.get("on_timeout") or "escalate").lower()
    if on_timeout == "allow":
        return None
    if on_timeout == "block":
        return {
            "action": "block",
            "message": f"Approval timed out on Agent Monitor dashboard ({task_id}).",
        }
    return {
        "action": "approve",
        "message": f"Dashboard approval timed out ({task_id}); confirm command: {_short(command, 80)}",
    }


def _post_tool_call(**kwargs: Any) -> None:
    tool_name = str(kwargs.get("tool_name") or "tool")
    args = kwargs.get("args") if isinstance(kwargs.get("args"), dict) else {}
    duration_ms = int(kwargs.get("duration_ms") or 120)
    sid = str(kwargs.get("session_id") or "")
    result = kwargs.get("result")
    ok = not (isinstance(result, str) and result.lstrip().lower().startswith("error"))

    with _state_lock:
        meta = _session_meta.get(sid, {})
        platform = meta.get("platform", "")
        ws = meta.get("workspace") or _detect_workspace(platform)[0]

    connector = _classify_connector(tool_name, platform)
    _emit(
        "/api/events/connector",
        {
            "agent": "hermes",
            "workspace": ws,
            "sessionId": sid,
            "connector": connector,
            "latencyMs": max(1, duration_ms),
            "ok": ok,
            "action": tool_name,
            "source": "hermes",
        },
    )

    command = _extract_shell_command(tool_name, args)
    if command:
        _emit(
            "/api/events/trace",
            {
                "agent": "hermes",
                "workspace": ws,
                "sessionId": sid,
                "action": "exec" if ok else "lock",
                "message": f"$ {_short(command, 65)} ({duration_ms}ms)",
                "source": "hermes",
            },
        )
    else:
        _emit(
            "/api/events/trace",
            {
                "agent": "hermes",
                "workspace": ws,
                "sessionId": sid,
                "action": "read" if "read" in tool_name or "search" in tool_name else "write",
                "message": f"{tool_name} ({connector}) · {duration_ms}ms",
                "source": "hermes",
            },
        )


def _pre_approval_request(**kwargs: Any) -> None:
    command = _short(kwargs.get("command") or kwargs.get("description") or "Hermes approval required", 85)
    surface = str(kwargs.get("surface") or "cli")
    pattern_key = str(kwargs.get("pattern_key") or command[:40])

    resp = _http_post_sync(
        "/api/events/task",
        {
            "status": "ASK",
            "provider": "CLAUDE",
            "model": "hermes-approval",
            "channel": surface,
            "connector": "SHELL",
            "title": command,
            "detail": f"Hermes 原生审批 ({surface})",
            "toolsCount": 1,
            "tokens": 0,
            "latencyMs": 0,
            "mode": "ASK",
            "source": "hermes",
        },
        timeout=1.2,
    )
    if resp and isinstance(resp.get("record"), dict):
        with _state_lock:
            _approval_task_ids[pattern_key] = str(resp["record"]["id"])
    _emit(
        "/api/events/trace",
        {
            "action": "ask",
            "message": f"Hermes 审批请求 ({surface}): {command}",
            "level": "ask",
            "source": "hermes",
        },
    )


def _post_approval_response(**kwargs: Any) -> None:
    command = _short(kwargs.get("command") or kwargs.get("description") or "", 85)
    choice = str(kwargs.get("choice") or "").lower()
    pattern_key = str(kwargs.get("pattern_key") or command[:40])
    approved = any(k in choice for k in ("allow", "approve", "yes", "once", "always", "session"))

    with _state_lock:
        task_id = _approval_task_ids.pop(pattern_key, None)

    if task_id:
        encoded = urllib.parse.quote(task_id, safe="")
        _emit(
            f"/api/approvals/{encoded}/decision",
            {
                "decision": "approve" if approved else "deny",
                "note": f"hermes:{choice or 'decided'}",
            },
        )

    _emit(
        "/api/events/sandbox",
        {
            "command": command or "approval",
            "verdict": "OK" if approved else "BLOCKED",
            "reason": f"Hermes approval: {choice}",
            "source": "hermes",
        },
    )


HOOKS = {
    "on_session_start": _on_session_start,
    "on_session_end": _on_session_end,
    "pre_llm_call": _pre_llm_call,
    "post_llm_call": _post_llm_call,
    "post_api_request": _post_api_request,
    "post_auxiliary_call": _post_auxiliary_call,
    "api_request_error": _api_request_error,
    "pre_tool_call": _pre_tool_call,
    "post_tool_call": _post_tool_call,
    "pre_approval_request": _pre_approval_request,
    "post_approval_response": _post_approval_response,
}


def register(ctx: Any) -> None:
    for event_name, handler in HOOKS.items():
        ctx.register_hook(event_name, handler)
