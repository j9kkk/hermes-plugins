"""Hermes Dashboard API bridge for Agent Telemetry Monitor & Cost Ledger.

Proxies Hermes Desktop's authenticated ``ctx.rest(...)`` requests (both local and
over SSH) to the local Agent Monitor service (default http://127.0.0.1:8787).
Uses Python stdlib + FastAPI APIRouter only.
"""
from __future__ import annotations

import asyncio
import json
import os
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Optional

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

router = APIRouter()

_DASHBOARD_DIR = os.path.dirname(os.path.abspath(__file__))
_CONFIG_PATH = os.path.join(os.path.dirname(_DASHBOARD_DIR), "config.json")


def _get_endpoint() -> str:
    env_url = os.getenv("AGENT_MONITOR_URL", "").strip()
    if env_url:
        return env_url.rstrip("/")
    try:
        if os.path.isfile(_CONFIG_PATH):
            with open(_CONFIG_PATH, "r", encoding="utf-8") as f:
                cfg = json.load(f)
                ep = str(cfg.get("endpoint") or "").strip()
                if ep:
                    return ep.rstrip("/")
    except (OSError, ValueError):
        pass
    return "http://127.0.0.1:8787"


def _forward_sync(
    method: str,
    api_path: str,
    query_string: str = "",
    body_bytes: Optional[bytes] = None,
    timeout: float = 25.0,
) -> tuple[int, Any]:
    base = _get_endpoint()
    qs = f"?{query_string}" if query_string else ""
    url = f"{base}{api_path}{qs}"
    headers = {"Accept": "application/json"}
    if body_bytes is not None:
        headers["Content-Type"] = "application/json"

    req = urllib.request.Request(
        url,
        data=body_bytes if method in ("POST", "PUT", "PATCH") else None,
        method=method,
        headers=headers,
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return resp.status, json.loads(raw) if raw else {"ok": True}
    except urllib.error.HTTPError as err:
        raw = err.read().decode("utf-8", errors="replace")
        try:
            payload = json.loads(raw)
        except ValueError:
            payload = {"ok": False, "error": raw or str(err)}
        return err.code, payload
    except (OSError, urllib.error.URLError) as err:
        return 503, {
            "ok": False,
            "offline": True,
            "endpoint": base,
            "error": f"Agent Monitor backend unreachable at {base}: {err}",
        }


async def _proxy(request: Request, api_path: str, timeout: float = 25.0) -> JSONResponse:
    method = request.method.upper()
    body = await request.body() if method in ("POST", "PUT", "PATCH") else None
    qs = request.url.query
    status, payload = await asyncio.to_thread(_forward_sync, method, api_path, qs, body, timeout)
    return JSONResponse(content=payload, status_code=status)


@router.get("/health")
async def get_health(request: Request) -> JSONResponse:
    return await _proxy(request, "/api/health", timeout=4.0)


@router.get("/dev/desktop-plugin")
async def get_dev_desktop_plugin(request: Request) -> JSONResponse:
    return await _proxy(request, "/api/dev/desktop-plugin", timeout=6.0)


@router.get("/query")
async def get_query(request: Request) -> JSONResponse:
    return await _proxy(request, "/api/query")


@router.get("/facets")
async def get_facets(request: Request) -> JSONResponse:
    return await _proxy(request, "/api/facets")


@router.get("/sessions/{session_id:path}")
async def get_session(session_id: str, request: Request) -> JSONResponse:
    encoded = urllib.parse.quote(session_id, safe="")
    return await _proxy(request, f"/api/sessions/{encoded}")


@router.get("/costs/summary")
async def get_costs_summary(request: Request) -> JSONResponse:
    return await _proxy(request, "/api/costs/summary")


@router.get("/costs/projects")
async def get_costs_projects(request: Request) -> JSONResponse:
    return await _proxy(request, "/api/costs/projects")


@router.get("/costs/profiles")
async def get_costs_profiles(request: Request) -> JSONResponse:
    return await _proxy(request, "/api/costs/profiles")


@router.get("/costs/kanban")
async def get_costs_kanban(request: Request) -> JSONResponse:
    return await _proxy(request, "/api/costs/kanban")


@router.get("/costs/sessions")
async def get_costs_sessions(request: Request) -> JSONResponse:
    return await _proxy(request, "/api/costs/sessions")


@router.get("/pricing")
async def get_pricing(request: Request) -> JSONResponse:
    return await _proxy(request, "/api/pricing")


@router.put("/pricing")
async def put_pricing(request: Request) -> JSONResponse:
    return await _proxy(request, "/api/pricing", timeout=40.0)


@router.post("/approvals/{task_id:path}/decision")
async def post_approval(task_id: str, request: Request) -> JSONResponse:
    encoded = urllib.parse.quote(task_id, safe="")
    return await _proxy(request, f"/api/approvals/{encoded}/decision")


@router.post("/admin/import/hermes")
async def post_import_hermes(request: Request) -> JSONResponse:
    return await _proxy(request, "/api/admin/import/hermes", timeout=60.0)


@router.post("/admin/recalculate-costs")
async def post_recalculate_costs(request: Request) -> JSONResponse:
    return await _proxy(request, "/api/admin/recalculate-costs", timeout=40.0)


@router.post("/admin/simulate/start")
async def post_sim_start(request: Request) -> JSONResponse:
    return await _proxy(request, "/api/admin/simulate/start")


@router.post("/admin/simulate/stop")
async def post_sim_stop(request: Request) -> JSONResponse:
    return await _proxy(request, "/api/admin/simulate/stop")


@router.post("/admin/reset")
async def post_reset(request: Request) -> JSONResponse:
    return await _proxy(request, "/api/admin/reset")
