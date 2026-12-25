"""Shared time-range parsing, filter normalization, cache-hit math, and typed contracts."""
from __future__ import annotations

import math
import re
import time
from typing import Any, Optional, TypedDict

from .paths import safe_float, safe_int

DEFAULT_CONNECTORS: tuple[str, ...] = ("SHELL", "FILES", "GITHUB", "WEB", "MEMORY", "KANBAN", "DELEGATE")
HEATMAP_COLS = 18
SERIES_POINTS = 36
MAX_QUERY_CACHE = 16
MAX_ANALYTICS_CACHE = 32
MAX_HUD_CACHE = 32
MAX_SESSION_BADGE_CACHE = 8

KANBAN_TASK_WS_RE = re.compile(r"/kanban/boards/([^/]+)/workspaces/(t_[0-9a-f]+)", re.IGNORECASE)


class BoundsDict(TypedDict, total=False):
    minTs: Optional[int]
    maxTs: Optional[int]


class FilterDict(TypedDict):
    mode: str
    range: str
    from_: int
    to: int


def now_ms() -> int:
    return int(time.time() * 1000)


def compute_cache_hit_pct(
    input_tokens: int,
    cache_read_tokens: int,
    cache_write_tokens: int,
) -> float:
    """Unified Prompt Cache Hit Rate (Contract C4): cacheRead / (input + cacheRead + cacheWrite)."""
    prompt_tokens = input_tokens + cache_read_tokens + cache_write_tokens
    return round((cache_read_tokens / prompt_tokens) * 100.0, 1) if prompt_tokens > 0 else 0.0


def compute_z_risk(total_calls: int, asked_count: int, blocked_count: int) -> float:
    """Normalized [0.00, 0.99] risk score: 0.00 when idle/clean, >= 0.55 when ask/block share is high."""
    if total_calls <= 0 and asked_count <= 0 and blocked_count <= 0:
        return 0.0
    events = max(1, total_calls + asked_count + blocked_count)
    ask_ratio = asked_count / events
    block_ratio = blocked_count / events
    return round(min(0.99, ask_ratio * 0.75 + block_ratio * 1.25), 2)


def parse_time_range(
    range_name: Any = "live",
    from_param: Any = None,
    to_param: Any = None,
    db_bounds: Optional[dict[str, Any]] = None,
) -> dict[str, Any]:
    now = now_ms()
    parsed_from = safe_float(from_param, float("nan")) if from_param not in (None, "") else float("nan")
    parsed_to = safe_float(to_param, float("nan")) if to_param not in (None, "") else float("nan")

    if math.isfinite(parsed_from) and math.isfinite(parsed_to) and parsed_to > parsed_from:
        return {
            "mode": "history",
            "range": "custom",
            "from": int(parsed_from),
            "to": int(parsed_to),
        }

    r = str(range_name or "live").lower()
    durations = {
        "live": 15 * 60_000,
        "15m": 15 * 60_000,
        "1h": 60 * 60_000,
        "6h": 6 * 60 * 60_000,
        "24h": 24 * 60 * 60_000,
        "7d": 7 * 24 * 60 * 60_000,
        "30d": 30 * 24 * 60 * 60_000,
    }

    if r == "all":
        min_ts = int(db_bounds["minTs"]) if (db_bounds and db_bounds.get("minTs")) else now - 30 * 24 * 60 * 60_000
        max_ts = max(now, int(db_bounds["maxTs"]) if (db_bounds and db_bounds.get("maxTs")) else now)
        return {
            "mode": "history",
            "range": "all",
            "from": min(min_ts, max_ts - 60_000),
            "to": max_ts,
        }

    dur = durations.get(r, durations["live"])
    return {
        "mode": "live" if r == "live" else "history",
        "range": r if r in durations else "live",
        "from": now - dur,
        "to": now,
    }


def resolve_filters(
    raw_filters: Optional[dict[str, Any]],
    default_range: str,
    bounds: Optional[dict[str, Any]],
) -> dict[str, Any]:
    rf = raw_filters or {}
    tr = parse_time_range(rf.get("range") or default_range, rf.get("from"), rf.get("to"), bounds)
    return {
        "mode": tr["mode"],
        "range": tr["range"],
        "from": tr["from"],
        "to": tr["to"],
        "workspace": str(rf.get("workspace") or "").strip(),
        "agent": str(rf.get("agent") or "").strip(),
        "provider": str(rf.get("provider") or "").strip().upper(),
        "model": str(rf.get("model") or "").strip(),
        "status": str(rf.get("status") or "").strip().upper(),
        "q": str(rf.get("q") or "").strip(),
        "limit": min(200, max(1, safe_int(rf.get("limit"), 40) if rf.get("limit") not in (None, "") else 40)),
        "offset": max(0, safe_int(rf.get("offset"), 0) if rf.get("offset") not in (None, "") else 0),
    }


def filter_usage(records: list[dict[str, Any]], f: dict[str, Any]) -> list[dict[str, Any]]:
    t_from = f["from"]
    t_to = f["to"]
    ws = f["workspace"]
    agent = f["agent"]
    prov = f["provider"]
    model = f["model"]
    status = f["status"]
    q = f["q"].lower()

    out: list[dict[str, Any]] = []
    for r in records:
        ts = r["ts"]
        if ts < t_from or ts > t_to:
            continue
        if ws and r["workspace"] != ws and r["project"] != ws:
            continue
        if agent and r["agent"] != agent:
            continue
        if prov and r["provider"].upper() != prov:
            continue
        if model and r["model"] != model and r["canonicalModel"] != model:
            continue
        if status and r["status"].upper() != status:
            continue
        if q:
            hay = (
                f"{r['title']} {r['detail']} {r['model']} {r['canonicalModel']} "
                f"{r['workspace']} {r['channel']} {r['provider']} {r['id']}"
            ).lower()
            if q not in hay:
                continue
        out.append(r)
    return out


def filter_time_bucket(filters: dict[str, Any], step_sec: int = 2) -> tuple[Any, ...]:
    if filters["range"] == "all":
        return ("all", 0)
    if filters["range"] == "custom":
        return ("custom", filters["from"], filters["to"])
    return (filters["range"], int(time.monotonic() // max(1, step_sec)))
