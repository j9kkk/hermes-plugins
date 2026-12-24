"""Thin compatibility facade for raw Hermes source fingerprinting & refresh.

All telemetry analytics are now read directly from Hermes's native SQLite
databases (``state.db``, ``projects.db``, ``kanban.db``) via ``RawHermesReader``
without duplicating rows into a secondary SQLite ledger.
"""
from __future__ import annotations

import hashlib
import os
from pathlib import Path
from typing import Any, Optional

from .raw_reader import discover_hermes_state_dbs, discover_kanban_boards
from .store import TelemetryStore


def compute_source_fingerprint(hermes_home: Path) -> str:
    """Fast stat-only fingerprint across all Hermes state.db / projects.db / kanban.db files."""
    entries: list[str] = []
    candidates: list[Path] = [hermes_home / "state.db", hermes_home / "projects.db"]
    for _, p in discover_hermes_state_dbs(hermes_home):
        candidates.append(p)
        candidates.append(p.parent / "projects.db")
    for _, p in discover_kanban_boards(hermes_home):
        candidates.append(p)

    seen: set[Path] = set()
    for path in candidates:
        if path in seen:
            continue
        seen.add(path)
        for target in (path, Path(f"{path}-wal")):
            try:
                st = target.stat()
                entries.append(f"{target}:{st.st_mtime_ns}:{st.st_size}")
            except OSError:
                pass
    entries.sort()
    return hashlib.sha1("\n".join(entries).encode("utf-8")).hexdigest()


def sync_all_hermes_data(
    store: TelemetryStore,
    *,
    hermes_home: Optional[str | Path] = None,
    project_aliases: Optional[dict[str, str]] = None,
    ignored_workspaces: Optional[list[str] | set[str]] = None,
    force_full: bool = False,
) -> dict[str, Any]:
    """Refresh the in-memory Source-of-Truth reader over raw Hermes databases."""
    if hermes_home:
        root = Path(hermes_home).expanduser()
        if root != store.reader.hermes_home:
            store.reader.hermes_home = root
            store.reader.invalidate()
    ignored_list = list(ignored_workspaces) if ignored_workspaces is not None else None
    return store.refresh_sources(
        project_aliases=project_aliases,
        ignored_workspaces=ignored_list,
        force_full=force_full,
    )


def import_kanban_boards(
    store: TelemetryStore,
    *,
    hermes_home: Optional[str | Path] = None,
    force_full: bool = False,
) -> dict[str, Any]:
    out = sync_all_hermes_data(store, hermes_home=hermes_home, force_full=force_full)
    return {
        "ok": bool(out.get("ok")),
        "boards": (out.get("diagnostics") or {}).get("kanbanBoards", []),
        "tasks": int(out.get("kanbanTasks") or 0),
        "durationMs": out.get("durationMs", 0),
    }


def import_hermes_history(
    store: TelemetryStore,
    *,
    hermes_home: Optional[str | Path] = None,
    db_path: Optional[str | Path] = None,
    project_aliases: Optional[dict[str, str]] = None,
    ignored_workspaces: Optional[list[str] | set[str]] = None,
    force_full: bool = False,
) -> dict[str, Any]:
    del db_path
    root = Path(hermes_home or os.getenv("HERMES_HOME") or (Path.home() / ".hermes")).expanduser()
    return sync_all_hermes_data(
        store,
        hermes_home=root,
        project_aliases=project_aliases,
        ignored_workspaces=ignored_workspaces,
        force_full=force_full,
    )
