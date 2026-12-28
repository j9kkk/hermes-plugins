"""Shared read-only SQLite connection, stat-stamping, and Hermes DB discovery helpers."""
from __future__ import annotations

import sqlite3
from pathlib import Path
from typing import Optional

from .paths import detect_active_profile_name, resolve_hermes_root


def open_readonly_sqlite(db_path: Path) -> Optional[sqlite3.Connection]:
    """Open a SQLite database strictly in read-only mode (``?mode=ro``)."""
    try:
        uri = f"{db_path.resolve().as_uri()}?mode=ro"
        conn = sqlite3.connect(uri, uri=True, timeout=2.0)
        conn.row_factory = sqlite3.Row
        return conn
    except (OSError, sqlite3.Error):
        return None


def table_exists(conn: sqlite3.Connection, table_name: str) -> bool:
    row = conn.execute(
        "SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ?",
        (table_name,),
    ).fetchone()
    return row is not None


def stat_sqlite_pair(db_path: Path) -> tuple[int, int, int, int, int]:
    """Return exact 5-tuple ``(db_ino, db_mtime_ns, db_size, wal_mtime_ns, wal_size)``."""
    db_ino = 0
    db_mtime_ns = 0
    db_size = 0
    wal_mtime_ns = 0
    wal_size = 0
    try:
        st = db_path.stat()
        db_ino = st.st_ino
        db_mtime_ns = st.st_mtime_ns
        db_size = st.st_size
    except OSError:
        pass
    try:
        wst = Path(f"{db_path}-wal").stat()
        if wst.st_size > 0:
            wal_mtime_ns = wst.st_mtime_ns
            wal_size = wst.st_size
    except OSError:
        pass
    return (db_ino, db_mtime_ns, db_size, wal_mtime_ns, wal_size)


def discover_profile_homes(
    hermes_home: Path,
    *,
    include_all_profiles: bool = False,
) -> list[tuple[str, Path]]:
    """Return ``(profile_name, profile_dir)`` pairs.

    Defaults strictly to the active profile at *hermes_home*. Only when
    ``include_all_profiles=True`` (explicit operator opt-in) does discovery
    expand to root ``~/.hermes`` and sibling ``profiles/*``.
    """
    active_home = Path(hermes_home).expanduser()
    if not include_all_profiles:
        return [(detect_active_profile_name(active_home), active_home)]

    root = resolve_hermes_root(active_home)
    result: list[tuple[str, Path]] = [("default", root)]
    profiles_dir = root / "profiles"
    if profiles_dir.is_dir():
        try:
            for ent in sorted(profiles_dir.iterdir(), key=lambda p: p.name):
                if ent.is_dir() and not ent.name.startswith("."):
                    result.append((ent.name, ent))
        except OSError:
            pass
    return result


def discover_hermes_state_dbs(
    hermes_home: Path,
    *,
    include_all_profiles: bool = False,
) -> list[tuple[str, Path]]:
    """Discover ``state.db`` files for the active profile (or all profiles if opted in)."""
    dbs: list[tuple[str, Path]] = []
    for prof_name, prof_dir in discover_profile_homes(
        hermes_home,
        include_all_profiles=include_all_profiles,
    ):
        state_db = prof_dir / "state.db"
        if state_db.is_file():
            dbs.append((prof_name, state_db))
    return dbs


def discover_kanban_boards(
    hermes_home: Path,
    *,
    include_all_profiles: bool = False,
) -> list[tuple[str, Path]]:
    """Discover ``kanban/boards/*/kanban.db`` files under the active profile (or root if opted in)."""
    active_home = Path(hermes_home).expanduser()
    search_roots: list[Path] = [active_home]
    if include_all_profiles:
        root = resolve_hermes_root(active_home)
        if root != active_home:
            search_roots.insert(0, root)

    boards: list[tuple[str, Path]] = []
    seen_slugs: set[str] = set()
    for base in search_roots:
        boards_dir = base / "kanban" / "boards"
        if not boards_dir.is_dir():
            continue
        try:
            for ent in sorted(boards_dir.iterdir(), key=lambda p: p.name):
                if not ent.is_dir():
                    continue
                slug = ent.name.lower()
                if slug in seen_slugs:
                    continue
                kb_path = ent / "kanban.db"
                if kb_path.is_file():
                    seen_slugs.add(slug)
                    boards.append((slug, kb_path))
        except OSError:
            pass
    return boards
