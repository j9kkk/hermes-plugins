"""Shared read-only SQLite connection, stat-stamping, and Hermes DB discovery helpers."""
from __future__ import annotations

import sqlite3
from pathlib import Path
from typing import Optional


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


def discover_profile_homes(hermes_home: Path) -> list[tuple[str, Path]]:
    """Return ``(profile_name, profile_dir)`` pairs for default + ``profiles/*``."""
    result: list[tuple[str, Path]] = [("default", hermes_home)]
    profiles_dir = hermes_home / "profiles"
    if profiles_dir.is_dir():
        try:
            for ent in sorted(profiles_dir.iterdir(), key=lambda p: p.name):
                if ent.is_dir() and not ent.name.startswith("."):
                    result.append((ent.name, ent))
        except OSError:
            pass
    return result


def discover_hermes_state_dbs(hermes_home: Path) -> list[tuple[str, Path]]:
    """Discover all ``state.db`` files across default and named Hermes profiles."""
    dbs: list[tuple[str, Path]] = []
    for prof_name, prof_dir in discover_profile_homes(hermes_home):
        state_db = prof_dir / "state.db"
        if state_db.is_file():
            dbs.append((prof_name, state_db))
    return dbs


def discover_kanban_boards(hermes_home: Path) -> list[tuple[str, Path]]:
    """Discover all ``kanban/boards/*/kanban.db`` files under *hermes_home*."""
    boards: list[tuple[str, Path]] = []
    boards_dir = hermes_home / "kanban" / "boards"
    if boards_dir.is_dir():
        try:
            for ent in sorted(boards_dir.iterdir(), key=lambda p: p.name):
                if not ent.is_dir():
                    continue
                kb_path = ent / "kanban.db"
                if kb_path.is_file():
                    boards.append((ent.name.lower(), kb_path))
        except OSError:
            pass
    return boards
