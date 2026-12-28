"""Shared read-only SQLite connection, stat-stamping, and Hermes DB discovery helpers."""
from __future__ import annotations

import hashlib
import sqlite3
from pathlib import Path
from typing import Any, Optional
from urllib.parse import quote as _url_quote

from .paths import canonical_profile_name_for_dir, detect_active_profile_name, resolve_hermes_root, safe_int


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


_KANBAN_TASKS_STAMP_COLS: tuple[tuple[str, str], ...] = (
    ("id", "''"),
    ("title", "''"),
    ("status", "'todo'"),
    ("assignee", "''"),
    ("created_by", "''"),
    ("workflow_template_id", "''"),
    ("session_id", "''"),
    ("workspace_path", "''"),
    ("created_at", "0"),
    ("started_at", "0"),
    ("completed_at", "0"),
    ("consecutive_failures", "0"),
    ("block_recurrences", "0"),
    ("project_id", "''"),
)

_KANBAN_RUNS_STAMP_COLS: tuple[tuple[str, str], ...] = (
    ("id", "NULL"),
    ("task_id", "''"),
    ("profile", "''"),
    ("step_key", "''"),
    ("status", "''"),
    ("outcome", "''"),
    ("started_at", "0"),
    ("ended_at", "0"),
    ("summary", "''"),
    ("metadata", "''"),
    ("error", "''"),
)


def _hash_rows_list(h: "hashlib._Hash", rows: list[tuple[Any, ...]]) -> None:
    h.update(repr(rows).encode("utf-8", errors="surrogateescape"))
    h.update(b"\x1e")


def hash_kanban_core_rows(
    task_rows: Optional[list[tuple[Any, ...]]],
    link_rows: Optional[list[tuple[Any, ...]]],
    run_rows: Optional[list[tuple[Any, ...]]],
    *,
    has_run_id: bool = False,
) -> str:
    """Single source of truth for hashing Kanban core tables (tasks, task_links, task_runs)."""
    h_core = hashlib.blake2b(digest_size=16)
    if task_rows is not None:
        h_core.update(b"T:")
        _hash_rows_list(h_core, task_rows)
    if link_rows is not None:
        h_core.update(b"L:")
        _hash_rows_list(h_core, link_rows)
    if run_rows is not None:
        h_core.update(b"R:")
        h_core.update(b"HAS_ID=1;" if has_run_id else b"HAS_ID=0;")
        _hash_rows_list(h_core, run_rows)
    return h_core.hexdigest()


def compute_kanban_events_sig_from_conn(
    conn: sqlite3.Connection,
    tables: set[str],
    *,
    relevant_event_kinds_sql: str = "",
) -> tuple[Any, ...]:
    """Compute the lightweight non-heartbeat event signature for a Kanban DB."""
    if "task_events" not in tables:
        return ("no_events",)
    te_cols = {c["name"] for c in conn.execute("PRAGMA table_info(task_events)").fetchall()}
    if "kind" not in te_cols or ("task_id" not in te_cols and "run_id" not in te_cols):
        return ("no_events",)
    where_parts = ["kind != 'heartbeat'"]
    if relevant_event_kinds_sql:
        where_parts.append(f"kind IN ({relevant_event_kinds_sql})")
    where_sql = " AND ".join(where_parts)
    schema_sig = ("run_id" in te_cols, "task_id" in te_cols, "payload" in te_cols, "created_at" in te_cols)
    if "id" in te_cols and "payload" in te_cols:
        agg = conn.execute(
            f"""
            SELECT COUNT(*),
                   COALESCE(MIN(id), 0),
                   COALESCE(MAX(id), 0),
                   COALESCE(SUM(id), 0),
                   COALESCE(SUM(LENGTH(CAST(payload AS TEXT))), 0)
            FROM task_events
            WHERE {where_sql}
            """
        ).fetchone()
        return (
            "ev_agg_v1",
            schema_sig,
            safe_int(agg[0], 0),
            safe_int(agg[1], 0),
            safe_int(agg[2], 0),
            safe_int(agg[3], 0),
            safe_int(agg[4], 0),
        )
    h_ev = hashlib.blake2b(digest_size=16)
    ev_cols = [
        name if name in te_cols else f"{default_expr} AS {name}"
        for name, default_expr in (
            ("id", "0"),
            ("task_id", "''"),
            ("run_id", "NULL"),
            ("kind", "''"),
            ("payload", "''"),
            ("created_at", "0"),
        )
    ]
    cur = conn.cursor()
    cur.row_factory = None
    _hash_rows_list(
        h_ev,
        cur.execute(f"SELECT {', '.join(ev_cols)} FROM task_events WHERE {where_sql} ORDER BY rowid").fetchall(),
    )
    return ("ev_hash_v1", schema_sig, h_ev.hexdigest())


def compute_kanban_content_stamp_from_conn(
    conn: sqlite3.Connection,
    *,
    include_events: bool = True,
    relevant_event_kinds_sql: str = "",
) -> tuple[Any, ...]:
    """Compute a lossless content fingerprint over read Kanban columns, excluding heartbeat fields.

    Excludes ``last_heartbeat_at``, ``claim_lock``, ``claim_expires``, ``worker_pid``,
    and ``heartbeat`` events so high-frequency worker heartbeats never invalidate
    snapshot, ledger, or workflow query caches, while ANY real change to tasks,
    runs, links, or relevant events invalidates immediately.
    """
    tables = {
        r["name"]
        for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
    }
    cur = conn.cursor()
    cur.row_factory = None

    task_rows: Optional[list[tuple[Any, ...]]] = None
    if "tasks" in tables:
        t_cols = {c["name"] for c in conn.execute("PRAGMA table_info(tasks)").fetchall()}
        if "id" in t_cols:
            sel = ", ".join(
                name if name in t_cols else f"{default_expr} AS {name}"
                for name, default_expr in _KANBAN_TASKS_STAMP_COLS
            )
            task_rows = cur.execute(f"SELECT {sel} FROM tasks ORDER BY id").fetchall()

    link_rows: Optional[list[tuple[Any, ...]]] = None
    if "task_links" in tables:
        tl_cols = {c["name"] for c in conn.execute("PRAGMA table_info(task_links)").fetchall()}
        if "parent_id" in tl_cols and "child_id" in tl_cols:
            link_rows = cur.execute(
                "SELECT parent_id, child_id FROM task_links ORDER BY parent_id, child_id"
            ).fetchall()

    run_rows: Optional[list[tuple[Any, ...]]] = None
    has_run_id = False
    if "task_runs" in tables:
        tr_cols = {c["name"] for c in conn.execute("PRAGMA table_info(task_runs)").fetchall()}
        if "task_id" in tr_cols:
            has_run_id = "id" in tr_cols
            sel_parts: list[str] = []
            for name, default_expr in _KANBAN_RUNS_STAMP_COLS:
                if name in ("summary", "error") and name in tr_cols:
                    sel_parts.append(f"SUBSTR({name}, 1, 1024), LENGTH({name})")
                elif name in tr_cols:
                    sel_parts.append(name)
                else:
                    sel_parts.append(f"{default_expr} AS {name}")
            run_rows = cur.execute(f"SELECT {', '.join(sel_parts)} FROM task_runs ORDER BY rowid").fetchall()

    core_digest = hash_kanban_core_rows(task_rows, link_rows, run_rows, has_run_id=has_run_id)
    if not include_events:
        return ("kb_core_v1", core_digest)

    events_sig = compute_kanban_events_sig_from_conn(
        conn,
        tables,
        relevant_event_kinds_sql=relevant_event_kinds_sql,
    )
    return ("kb_full_v1", core_digest, events_sig)


def compute_kanban_content_stamp(
    db_path: Path,
    *,
    include_events: bool = True,
    relevant_event_kinds_sql: str = "",
) -> Optional[tuple[Any, ...]]:
    """Open *db_path* read-only and compute a stable content fingerprint, returning None if unstable/unreadable."""
    stamp_before = stat_sqlite_pair(db_path)
    conn = open_readonly_sqlite(db_path)
    if conn is None:
        return None
    try:
        conn.execute("BEGIN DEFERRED")
        cs = compute_kanban_content_stamp_from_conn(
            conn,
            include_events=include_events,
            relevant_event_kinds_sql=relevant_event_kinds_sql,
        )
        conn.execute("COMMIT")
    except sqlite3.Error:
        try:
            conn.execute("ROLLBACK")
        except sqlite3.Error:
            pass
        return None
    finally:
        conn.close()
    stamp_after = stat_sqlite_pair(db_path)
    if stamp_after != stamp_before:
        return None
    return cs


def _is_within_dir(path: Path, allowed_root: Path) -> bool:
    """Return True iff *path* resolves inside (or equal to) *allowed_root*."""
    try:
        path.resolve().relative_to(allowed_root.resolve())
        return True
    except (OSError, ValueError):
        return False


def is_root_home(base: Path) -> bool:
    """Return True when *base* is a Hermes root directory (not a ``/profiles/<name>`` dir)."""
    clean = str(Path(base).expanduser()).replace("\\", "/").rstrip("/")
    unwrapped = str(resolve_hermes_root(base)).replace("\\", "/").rstrip("/")
    return clean == unwrapped


_is_root_home = is_root_home


def is_valid_profile_dir(prof_dir: Path) -> bool:
    """Return True iff *prof_dir* is either a real root dir or a non-escaping directory inside ``<root>/profiles``."""
    base = Path(prof_dir).expanduser()
    if is_root_home(base):
        return True
    root = resolve_hermes_root(base)
    profiles_dir = root / "profiles"
    try:
        resolved_base = base.resolve()
        resolved_root = root.resolve()
        resolved_profiles = profiles_dir.resolve()
    except OSError:
        return False
    # Reject symlinking <root>/profiles outside <root>, or aliasing profiles/a -> profiles/b
    if not _is_within_dir(resolved_profiles, resolved_root):
        return False
    if resolved_base == resolved_root or resolved_base == resolved_profiles:
        return False
    if base.is_symlink() or resolved_base.parent != resolved_profiles or resolved_base.name != base.name:
        return False
    return True


def is_allowed_base_path(path: Path, base: Path, *, exclude_profiles_subdir: bool) -> bool:
    """Return True iff *base* is valid, *path* stays within *base*, and (for root) does not enter ``profiles/*``."""
    if not is_valid_profile_dir(base):
        return False
    if not _is_within_dir(path, base):
        return False
    if exclude_profiles_subdir:
        profiles_dir = base / "profiles"
        if profiles_dir.exists() and _is_within_dir(path, profiles_dir):
            return False
    return True


_is_allowed_base_path = is_allowed_base_path


def _encode_key_segment(raw: str) -> str:
    """Injective URL-style key-segment encoding (preserves exact case, whitespace, ``%``, ``:``)."""
    return _url_quote(str(raw), safe="-._~")


def _owner_source_id(base: Path) -> tuple[str, str]:
    """Return stable ``(scope, owner_id)`` independent of which profile is currently active.

    - Root ``~/.hermes`` -> ``("root", "root")``
    - ``~/.hermes/profiles/<dir>`` -> ``("profile", "profile:<encoded_profile_id>")``
    """
    if is_root_home(base):
        return "root", "root"
    prof_id = detect_active_profile_name(base)
    return "profile", f"profile:{_encode_key_segment(prof_id)}"


def discover_profile_homes(
    hermes_home: Path,
    *,
    include_all_profiles: bool = False,
) -> list[tuple[str, Path]]:
    """Return ``(profile_name, profile_dir)`` pairs.

    Defaults strictly to the active profile at *hermes_home* (empty if a symlinked profile escapes root).
    Only when ``include_all_profiles=True`` (explicit operator opt-in) does discovery
    expand to root ``~/.hermes`` and sibling ``profiles/*``.
    """
    active_home = Path(hermes_home).expanduser()
    if not include_all_profiles:
        if not is_valid_profile_dir(active_home):
            return []
        return [(detect_active_profile_name(active_home), active_home)]

    root = resolve_hermes_root(active_home)
    result: list[tuple[str, Path]] = [("default", root)]
    seen_real_dirs: set[str] = set()
    try:
        seen_real_dirs.add(str(root.resolve()))
    except OSError:
        seen_real_dirs.add(str(root))

    profiles_dir = root / "profiles"
    if profiles_dir.is_dir():
        try:
            for ent in sorted(profiles_dir.iterdir(), key=lambda p: p.name):
                if not ent.is_dir() or ent.name.startswith("."):
                    continue
                if not is_valid_profile_dir(ent):
                    continue
                try:
                    real_ent = str(ent.resolve())
                except OSError:
                    real_ent = str(ent)
                if real_ent in seen_real_dirs:
                    continue
                seen_real_dirs.add(real_ent)
                result.append((canonical_profile_name_for_dir(ent.name), ent))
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
        if state_db.is_file() and _is_allowed_base_path(
            state_db,
            prof_dir,
            exclude_profiles_subdir=_is_root_home(prof_dir),
        ):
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
        excl_profs = _is_root_home(base)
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
                if kb_path.is_file() and _is_allowed_base_path(
                    kb_path,
                    base,
                    exclude_profiles_subdir=excl_profs,
                ):
                    seen_slugs.add(slug)
                    boards.append((slug, kb_path))
        except OSError:
            pass
    return boards


def discover_kanban_board_sources(
    hermes_home: Path,
    *,
    include_all_profiles: bool = False,
) -> list[dict[str, Any]]:
    """Discover Kanban databases with stable, globally unique ``sourceKey`` identities.

    Strictly respects profile isolation and resolved real-path boundaries:
      - ``include_all_profiles=False`` inspects ONLY files inside ``active_home``
        (rejecting both profile->root symlinks AND root->profiles/* symlinks).
      - ``include_all_profiles=True`` inspects root ``~/.hermes`` (when distinct
        from ``active_home``) plus ``active_home``, deduplicating by resolved path.
      - ``sourceKey`` encodes the canonical owner (``root`` or
        ``profile:<encoded_profile_id>``) plus board kind (``default-db`` vs
        ``board:<encoded_exact_dir_name>``), so keys are invariant regardless of
        which profile is currently active and never collide across directories.
    """
    active_home = Path(hermes_home).expanduser()
    search_roots: list[Path] = []
    if include_all_profiles:
        root = resolve_hermes_root(active_home)
        if root != active_home:
            search_roots.append(root)
    search_roots.append(active_home)

    sources: list[dict[str, Any]] = []
    seen_real_paths: set[str] = set()

    def _register(
        base: Path,
        scope: str,
        owner_id: str,
        source_key: str,
        board_slug: str,
        kb_path: Path,
        *,
        is_default: bool,
        exclude_profiles_subdir: bool,
    ) -> None:
        if not kb_path.is_file():
            return
        if not _is_allowed_base_path(kb_path, base, exclude_profiles_subdir=exclude_profiles_subdir):
            return
        try:
            real_key = str(kb_path.resolve())
        except OSError:
            real_key = str(kb_path)
        if real_key in seen_real_paths:
            return
        seen_real_paths.add(real_key)
        sources.append(
            {
                "sourceKey": source_key,
                "ownerId": owner_id,
                "board": board_slug,
                "scope": scope,
                "isDefaultBoard": is_default,
                "path": kb_path,
                "realPath": real_key,
            }
        )

    for base in search_roots:
        scope, owner_id = _owner_source_id(base)
        excl_profs = scope == "root"
        _register(
            base,
            scope,
            owner_id,
            f"{owner_id}:default-db",
            "default",
            base / "kanban.db",
            is_default=True,
            exclude_profiles_subdir=excl_profs,
        )
        boards_dir = base / "kanban" / "boards"
        if not boards_dir.is_dir():
            continue
        try:
            for ent in sorted(boards_dir.iterdir(), key=lambda p: p.name):
                if not ent.is_dir():
                    continue
                dir_name = ent.name
                slug = dir_name.lower()
                _register(
                    base,
                    scope,
                    owner_id,
                    f"{owner_id}:board:{_encode_key_segment(dir_name)}",
                    slug,
                    ent / "kanban.db",
                    is_default=False,
                    exclude_profiles_subdir=excl_profs,
                )
        except OSError:
            pass

    return sources
