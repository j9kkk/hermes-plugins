"""Hermes Agent Monitor lifecycle hook plugin (100% embedded SQLite WAL)."""
from __future__ import annotations

import os
import queue
import re
import sys
import threading
import time
from collections import OrderedDict
from typing import Any, Optional

PLUGIN_DIR = os.path.dirname(os.path.abspath(__file__))

if PLUGIN_DIR not in sys.path:
    sys.path.insert(0, PLUGIN_DIR)

from agent_monitor_core.config import DEFAULT_PLUGIN_CONFIG, load_effective_config  # noqa: E402

SHELL_TOOLS = {"terminal", "bash", "execute_code", "shell", "run_command", "process"}
_MAX_SESSION_META = 500
_MAX_APPROVAL_MAP = 200

_state_lock = threading.Lock()
_session_meta: OrderedDict[str, dict[str, Any]] = OrderedDict()
_approval_task_ids: OrderedDict[str, str] = OrderedDict()
_plugin_ctx: Any = None

_send_queue: queue.Queue[tuple[str, dict[str, Any]]] = queue.Queue(maxsize=500)
_worker_started = False
_worker_lock = threading.Lock()
_config_cache: tuple[float, dict[str, Any]] = (0.0, dict(DEFAULT_PLUGIN_CONFIG))

_embedded_store_lock = threading.Lock()
_embedded_store: Any = None
_embedded_store_dir: Optional[str] = None


def _load_config() -> dict[str, Any]:
    global _config_cache
    now = time.monotonic()
    cached_at, cached = _config_cache
    if now - cached_at < 3.0:
        return cached
    cfg = load_effective_config(PLUGIN_DIR, ctx=_plugin_ctx)
    _config_cache = (now, cfg)
    return cfg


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


def _put_session_meta(sid: str, data: dict[str, Any]) -> None:
    if not sid:
        return
    with _state_lock:
        _session_meta[sid] = data
        _session_meta.move_to_end(sid)
        while len(_session_meta) > _MAX_SESSION_META:
            _session_meta.popitem(last=False)


def _get_session_meta(sid: str) -> dict[str, Any]:
    if not sid:
        return {}
    with _state_lock:
        meta = _session_meta.get(sid)
        if meta is not None:
            _session_meta.move_to_end(sid)
            return dict(meta)
        return {}


def _put_approval_id(pattern_key: str, task_id: str) -> None:
    if not pattern_key or not task_id:
        return
    with _state_lock:
        _approval_task_ids[pattern_key] = task_id
        _approval_task_ids.move_to_end(pattern_key)
        while len(_approval_task_ids) > _MAX_APPROVAL_MAP:
            _approval_task_ids.popitem(last=False)


def _write_embedded(kind: str, payload: dict[str, Any], cfg: Optional[dict[str, Any]] = None) -> Optional[dict[str, Any]]:
    try:
        store = _get_embedded_store(cfg or _load_config())
        if kind == "task":
            return {"ok": True, "record": store.ingest_task(payload)}
        if kind == "trace":
            return {"ok": True, "record": store.ingest_trace(payload)}
        if kind == "sandbox":
            return {"ok": True, "record": store.ingest_sandbox(payload)}
        if kind == "connector":
            return {"ok": True, "record": store.ingest_connector(payload)}
        if kind == "decision":
            updated = store.decide_approval(
                str(payload.get("taskId") or ""),
                str(payload.get("decision") or "approve"),
                str(payload.get("note") or ""),
            )
            return {"ok": updated is not None, "task": updated}
        if kind == "expire":
            updated = store.expire_approval(
                str(payload.get("taskId") or ""),
                str(payload.get("outcome") or "escalate"),
                str(payload.get("note") or ""),
            )
            return {"ok": updated is not None, "task": updated}
    except Exception:
        return None
    return None


def _ensure_worker() -> None:
    global _worker_started
    if _worker_started:
        return
    with _worker_lock:
        if _worker_started:
            return
        t = threading.Thread(target=_sender_loop, name="agent-monitor-writer", daemon=True)
        t.start()
        _worker_started = True


def _sender_loop() -> None:
    while True:
        kind, payload = _send_queue.get()
        try:
            _write_embedded(kind, payload)
        except Exception:
            pass
        finally:
            _send_queue.task_done()


def _broadcast_event(event: str, payload: Optional[dict[str, Any]] = None, *, force: bool = False) -> None:
    try:
        from agent_monitor_core.events import emit_plugin_event

        emit_plugin_event(event, payload, force=force)
    except Exception:
        pass


def _emit(kind: str, payload: dict[str, Any]) -> None:
    _ensure_worker()
    try:
        _send_queue.put_nowait((kind, payload))
    except queue.Full:
        try:
            _send_queue.get_nowait()
            _send_queue.put_nowait((kind, payload))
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
            if re.search(pat, command, re.IGNORECASE | re.DOTALL):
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


def _extract_cost_usd(kwargs: dict[str, Any], usage: Any) -> float:
    for container in (kwargs, usage if isinstance(usage, dict) else {}):
        for key in ("actual_cost_usd", "cost_usd", "estimated_cost_usd", "cost"):
            val = container.get(key)
            if val is not None:
                try:
                    num = float(val)
                    if num > 0:
                        return num
                except (TypeError, ValueError):
                    pass
    return 0.0


def _detect_profile_agent() -> str:
    hh = os.getenv("HERMES_HOME", "").replace("\\", "/").rstrip("/")
    m = re.search(r"/profiles/([^/]+)$", hh)
    if m:
        return f"hermes:{m.group(1).lower()}"
    return "hermes:default"


def _detect_git_root_fast(cwd: str) -> str:
    if not cwd:
        return ""
    cur = os.path.abspath(cwd)
    for _ in range(8):
        if os.path.exists(os.path.join(cur, ".git")):
            return cur
        parent = os.path.dirname(cur)
        if parent == cur:
            break
        cur = parent
    return ""


def _detect_workspace(platform: str = "") -> tuple[str, str, str]:
    try:
        cwd = os.getcwd()
    except OSError:
        cwd = ""
    if cwd:
        clean = cwd.replace("\\", "/").rstrip("/")
        home_dir = os.path.expanduser("~").replace("\\", "/").rstrip("/")
        if clean == home_dir or re.fullmatch(r"(?:[A-Za-z]:)?/(?:home|Users)/[^/]+", clean, re.IGNORECASE):
            return "~home", cwd, ""
        cfg = _load_config()
        aliases = cfg.get("project_aliases") if isinstance(cfg.get("project_aliases"), dict) else None
        ignored = set(cfg.get("ignored_workspaces") or ())
        try:
            from agent_monitor_core.projects import extract_project_from_git_root, extract_project_from_path

            proj = extract_project_from_path(clean, aliases=aliases, ignored_names=ignored)
            if not proj:
                git_root = _detect_git_root_fast(cwd)
                if git_root:
                    proj = extract_project_from_git_root(git_root, aliases=aliases, ignored_names=ignored)
            if proj:
                return proj, cwd, proj
        except Exception:
            pass
        base = os.path.basename(clean) or clean
        return base[:32], cwd, ""
    return (platform or "hermes")[:32], "", ""


# ---------------------------------------------------------------------------
# Lifecycle Hook Handlers (11 Hermes Agent hooks)
# ---------------------------------------------------------------------------

def _on_session_start(**kwargs: Any) -> None:
    sid = str(kwargs.get("session_id") or "")
    model = str(kwargs.get("model") or "")
    platform = str(kwargs.get("platform") or "cli")
    agent_tag = _detect_profile_agent()
    ws, ws_path, proj = _detect_workspace(platform)
    _put_session_meta(
        sid,
        {
            "model": model,
            "provider": str(kwargs.get("provider") or model),
            "platform": platform,
            "workspace": ws,
            "workspace_path": ws_path,
            "project": proj,
            "started_at": time.time(),
            "prompt": "",
        },
    )
    _emit(
        "trace",
        {
            "agent": agent_tag,
            "workspace": ws,
            "sessionId": sid,
            "action": "sched",
            "message": f"[{ws}] Hermes session start ({platform}) · {model or 'default'}",
            "source": "hermes",
        },
    )


def _on_session_end(**kwargs: Any) -> None:
    sid = str(kwargs.get("session_id") or "")
    agent_tag = _detect_profile_agent()
    with _state_lock:
        meta = _session_meta.pop(sid, {})
    platform = meta.get("platform", "cli")
    ws = meta.get("workspace") or _detect_workspace(platform)[0]
    _emit(
        "trace",
        {
            "agent": agent_tag,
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
    provider = str(kwargs.get("provider") or "")
    platform = str(kwargs.get("platform") or "cli")
    agent_tag = _detect_profile_agent()
    ws, ws_path, proj = _detect_workspace(platform)
    meta = _get_session_meta(sid)
    if model:
        meta["model"] = model
    if provider:
        meta["provider"] = provider
    if platform:
        meta["platform"] = platform
    if prompt:
        meta["prompt"] = prompt
    meta.setdefault("workspace", ws)
    meta.setdefault("workspace_path", ws_path)
    if proj and not meta.get("project"):
        meta["project"] = proj
    _put_session_meta(sid, meta)

    if prompt:
        _emit(
            "trace",
            {
                "agent": agent_tag,
                "workspace": meta.get("workspace", ws),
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
    usage = kwargs.get("usage")
    tok = _extract_tokens(usage)
    tokens = tok["total"]
    cost_usd = _extract_cost_usd(kwargs, usage)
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

    fallback_ws, fallback_path, fallback_proj = _detect_workspace(platform)
    agent_tag = _detect_profile_agent()
    meta = _get_session_meta(sid)
    if sid:
        if model:
            meta["model"] = model
        if provider:
            meta["provider"] = provider
        _put_session_meta(sid, meta)

    prompt = meta.get("prompt") or f"Hermes {platform} turn"
    ws = meta.get("workspace") or fallback_ws
    ws_path = meta.get("workspace_path") or fallback_path
    proj = meta.get("project") or fallback_proj

    detail_parts = []
    if call_seq > 0:
        detail_parts.append(f"#{call_seq}")
    if tool_names:
        extra = f"+{tools_count - len(tool_names)}" if tools_count > len(tool_names) else ""
        detail_parts.append(f"tools: {', '.join(tool_names)}{extra}")
    else:
        detail_parts.append(finish_reason)
    detail_parts.append(f"in:{tok['input']} cache:{tok['cache_read']} out:{tok['output']}")

    task_payload: dict[str, Any] = {
        "status": "DONE",
        "recordKind": "main",
        "agent": agent_tag,
        "workspace": ws,
        "workspacePath": ws_path,
        "project": proj,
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
    }
    if cost_usd > 0:
        task_payload["costUsd"] = cost_usd

    _emit("task", task_payload)
    _emit(
        "trace",
        {
            "agent": agent_tag,
            "workspace": ws,
            "sessionId": sid,
            "action": "route",
            "message": f"{model} · {tokens} tok · {duration_sec:.2f}s",
            "source": "hermes",
        },
    )
    _broadcast_event(
        "telemetry.updated",
        {
            "kind": "api_request",
            "sessionId": sid,
            "agent": agent_tag,
            "workspace": ws,
            "model": model,
            "tokens": tokens,
        },
    )


def _post_auxiliary_call(**kwargs: Any) -> None:
    sid = str(kwargs.get("session_id") or "")
    aux_task = str(kwargs.get("aux_task") or "aux")
    model = str(kwargs.get("response_model") or kwargs.get("model") or "aux")
    provider = str(kwargs.get("provider") or model)
    platform = str(kwargs.get("platform") or "cli")
    usage = kwargs.get("usage")
    tok = _extract_tokens(usage)
    tokens = tok["total"]
    cost_usd = _extract_cost_usd(kwargs, usage)
    duration_sec = float(kwargs.get("api_duration") or 0.0)
    latency_ms = max(1, int(duration_sec * 1000))
    agent_tag = _detect_profile_agent()
    fallback_ws, fallback_path, fallback_proj = _detect_workspace(platform)
    meta = _get_session_meta(sid)
    ws = meta.get("workspace") or fallback_ws
    ws_path = meta.get("workspace_path") or fallback_path
    proj = meta.get("project") or fallback_proj
    base_prompt = meta.get("prompt") or f"Hermes {platform}"

    if tokens > 0 or cost_usd > 0:
        aux_payload: dict[str, Any] = {
            "status": "DONE",
            "recordKind": "aux",
            "agent": agent_tag,
            "workspace": ws,
            "workspacePath": ws_path,
            "project": proj,
            "sessionId": sid,
            "provider": provider or model,
            "billingProvider": provider,
            "model": model,
            "channel": platform.lower() or "hermes",
            "connector": _classify_connector("", platform),
            "title": f"[aux:{aux_task}] {base_prompt}",
            "detail": f"aux:{aux_task} · in:{tok['input']} cache:{tok['cache_read']} out:{tok['output']}",
            "latencyMs": latency_ms,
            "toolsCount": 0,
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
        }
        if cost_usd > 0:
            aux_payload["costUsd"] = cost_usd
        _emit("task", aux_payload)
        _broadcast_event(
            "telemetry.updated",
            {
                "kind": "auxiliary_call",
                "sessionId": sid,
                "agent": agent_tag,
                "model": model,
                "tokens": tokens,
            },
        )

    _emit(
        "trace",
        {
            "agent": agent_tag,
            "workspace": ws,
            "sessionId": sid,
            "action": "route",
            "message": f"aux:{aux_task} · {model} · {tokens} tok · {duration_sec:.1f}s",
            "source": "hermes",
        },
    )


def _api_request_error(**kwargs: Any) -> None:
    sid = str(kwargs.get("session_id") or "")
    model = str(kwargs.get("model") or "llm")
    err = _short(kwargs.get("error_message") or kwargs.get("error") or "API request failed", 75)
    agent_tag = _detect_profile_agent()
    ws = _get_session_meta(sid).get("workspace") or _detect_workspace()[0]
    _emit(
        "trace",
        {
            "agent": agent_tag,
            "workspace": ws,
            "sessionId": sid,
            "action": "lock",
            "message": f"API error ({model}): {err}",
            "level": "warn",
            "source": "hermes",
        },
    )


def _post_llm_call(**kwargs: Any) -> None:
    sid = str(kwargs.get("session_id") or "")
    platform = str(kwargs.get("platform") or "cli")
    reply = _short(kwargs.get("assistant_response") or "", 64)
    if reply:
        agent_tag = _detect_profile_agent()
        ws = _get_session_meta(sid).get("workspace") or _detect_workspace(platform)[0]
        _emit(
            "trace",
            {
                "agent": agent_tag,
                "workspace": ws,
                "sessionId": sid,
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

    agent_tag = _detect_profile_agent()
    fallback_ws, fallback_path, fallback_proj = _detect_workspace()
    meta = _get_session_meta(sid)
    ws = meta.get("workspace") or fallback_ws
    ws_path = meta.get("workspace_path") or fallback_path
    proj = meta.get("project") or fallback_proj
    model = meta.get("model") or "hermes"
    provider = meta.get("provider") or model

    cfg = _load_config()
    matched = _match_high_risk(command, cfg)
    mode = str(cfg.get("approval_mode") or "observe").lower()

    if not matched:
        _emit(
            "sandbox",
            {
                "agent": agent_tag,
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
            "sandbox",
            {
                "agent": agent_tag,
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
            "sandbox",
            {
                "agent": agent_tag,
                "workspace": ws,
                "sessionId": sid,
                "command": _short(command, 90),
                "verdict": "BLOCKED",
                "reason": "Blocked by Agent Monitor policy",
                "source": "hermes",
            },
        )
        _emit(
            "trace",
            {
                "agent": agent_tag,
                "workspace": ws,
                "sessionId": sid,
                "action": "lock",
                "message": f"Blocked high-risk command: {_short(command, 60)}",
                "level": "warn",
                "source": "hermes",
            },
        )
        return {
            "action": "block",
            "message": f"Blocked by Agent Monitor command guard: {_short(command, 80)}",
        }

    # mode == "gate": write ASK task directly to embedded SQLite WAL and wait for decision
    task_resp = _write_embedded(
        "task",
        {
            "status": "ASK",
            "recordKind": "approval",
            "agent": agent_tag,
            "workspace": ws,
            "workspacePath": ws_path,
            "project": proj,
            "sessionId": sid,
            "provider": provider or model,
            "model": model,
            "channel": "shell",
            "connector": "SHELL",
            "title": _short(command, 85),
            "detail": f"[{ws}] High-risk command · awaiting dashboard approval",
            "toolsCount": 1,
            "tokens": 0,
            "latencyMs": 0,
            "mode": "ASK",
            "source": "hermes",
        },
        cfg,
    )
    if not task_resp or not isinstance(task_resp.get("record"), dict):
        return {
            "action": "approve",
            "message": f"Agent Monitor store unavailable; confirm high-risk command: {_short(command, 80)}",
        }

    task_id = str(task_resp["record"]["id"])
    _broadcast_event(
        "approval.pending",
        {
            "taskId": task_id,
            "title": _short(command, 85),
            "workspace": ws,
            "agent": agent_tag,
            "sessionId": sid,
        },
        force=True,
    )

    timeout_ms = max(2000, min(26000, int(cfg.get("approval_timeout_ms") or 25000)))
    try:
        store = _get_embedded_store(cfg)
        wait_resp = store.wait_for_approval(task_id, timeout_ms=timeout_ms)
    except Exception:
        wait_resp = None
    decision = (wait_resp or {}).get("decision", "timeout")

    if decision == "approve":
        _broadcast_event("approval.decided", {"taskId": task_id, "decision": "approve"}, force=True)
        _emit(
            "sandbox",
            {
                "agent": agent_tag,
                "workspace": ws,
                "sessionId": sid,
                "command": _short(command, 90),
                "verdict": "SBOX",
                "reason": f"Approved on dashboard ({task_id})",
                "source": "hermes",
            },
        )
        return None

    if decision == "deny":
        _broadcast_event("approval.decided", {"taskId": task_id, "decision": "deny"}, force=True)
        _emit(
            "sandbox",
            {
                "agent": agent_tag,
                "workspace": ws,
                "sessionId": sid,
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

    # Resolve timed-out ASK row immediately so no ghost pending alert remains stuck on screen.
    on_timeout = str(cfg.get("on_timeout") or "escalate").lower()
    _write_embedded(
        "expire",
        {"taskId": task_id, "outcome": on_timeout, "note": f"timeout:{on_timeout}"},
        cfg,
    )
    _broadcast_event("approval.decided", {"taskId": task_id, "decision": f"timeout:{on_timeout}"}, force=True)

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
    agent_tag = _detect_profile_agent()
    meta = _get_session_meta(sid)
    platform = meta.get("platform", "")
    ws = meta.get("workspace") or _detect_workspace(platform)[0]

    connector = _classify_connector(tool_name, platform)
    _emit(
        "connector",
        {
            "agent": agent_tag,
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
            "trace",
            {
                "agent": agent_tag,
                "workspace": ws,
                "sessionId": sid,
                "action": "exec" if ok else "lock",
                "message": f"$ {_short(command, 65)} ({duration_ms}ms)",
                "source": "hermes",
            },
        )
    else:
        _emit(
            "trace",
            {
                "agent": agent_tag,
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
    sid = str(kwargs.get("session_id") or kwargs.get("session_key") or "")
    agent_tag = _detect_profile_agent()
    fallback_ws, fallback_path, fallback_proj = _detect_workspace(surface)
    meta = _get_session_meta(sid)
    ws = meta.get("workspace") or fallback_ws
    ws_path = meta.get("workspace_path") or fallback_path
    proj = meta.get("project") or fallback_proj
    model = str(kwargs.get("model") or meta.get("model") or "hermes-approval")
    provider = str(kwargs.get("provider") or meta.get("provider") or model or "OTHER")

    resp = _write_embedded(
        "task",
        {
            "status": "ASK",
            "recordKind": "approval",
            "agent": agent_tag,
            "workspace": ws,
            "workspacePath": ws_path,
            "project": proj,
            "sessionId": sid,
            "provider": provider,
            "model": model,
            "channel": surface,
            "connector": "SHELL",
            "title": command,
            "detail": f"Hermes native approval ({surface})",
            "toolsCount": 1,
            "tokens": 0,
            "latencyMs": 0,
            "mode": "ASK",
            "source": "hermes",
        },
    )
    if resp and isinstance(resp.get("record"), dict):
        tid = str(resp["record"]["id"])
        _put_approval_id(pattern_key, tid)
        _broadcast_event(
            "approval.pending",
            {
                "taskId": tid,
                "title": command,
                "workspace": ws,
                "agent": agent_tag,
                "sessionId": sid,
                "surface": surface,
            },
            force=True,
        )
    _emit(
        "trace",
        {
            "agent": agent_tag,
            "workspace": ws,
            "sessionId": sid,
            "action": "ask",
            "message": f"Hermes approval requested ({surface}): {command}",
            "level": "ask",
            "source": "hermes",
        },
    )


def _post_approval_response(**kwargs: Any) -> None:
    command = _short(kwargs.get("command") or kwargs.get("description") or "", 85)
    choice = str(kwargs.get("choice") or "").lower()
    pattern_key = str(kwargs.get("pattern_key") or command[:40])
    sid = str(kwargs.get("session_id") or kwargs.get("session_key") or "")
    approved = any(k in choice for k in ("allow", "approve", "yes", "once", "always", "session"))
    agent_tag = _detect_profile_agent()

    with _state_lock:
        task_id = _approval_task_ids.pop(pattern_key, None)
    ws = _get_session_meta(sid).get("workspace") or _detect_workspace()[0]

    if task_id:
        _emit(
            "decision",
            {
                "taskId": task_id,
                "decision": "approve" if approved else "deny",
                "note": f"hermes:{choice or 'decided'}",
            },
        )
        _broadcast_event(
            "approval.decided",
            {"taskId": task_id, "decision": "approve" if approved else "deny"},
            force=True,
        )

    _emit(
        "sandbox",
        {
            "agent": agent_tag,
            "workspace": ws,
            "sessionId": sid,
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
    global _plugin_ctx, _config_cache
    _plugin_ctx = ctx
    _config_cache = (0.0, dict(DEFAULT_PLUGIN_CONFIG))
    for event_name, handler in HOOKS.items():
        ctx.register_hook(event_name, handler)
