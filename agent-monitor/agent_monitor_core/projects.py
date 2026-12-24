"""Cross-profile Hermes Project discovery and canonicalization.

Discovers registered Hermes projects across ``~/.hermes/projects.db``,
``~/.hermes/profiles/*/projects.db``, and ``~/.hermes/kanban/boards/*/kanban.db``
using read-only SQLite connections.
"""
from __future__ import annotations

import os
import re
import sqlite3
from pathlib import Path
from typing import Any, Optional

NON_PROJECT_NAMES: frozenset[str] = frozenset(
    {
        "",
        "default",
        "~home",
        "~tmp",
        ".hermes",
        "hermes",
        "desktop",
        "local",
        "cli",
        "tui",
        "gui",
        "cron",
        "bot_room",
        "bot-room",
        "oneshot",
        "subagent",
        "gateway",
        "feishu",
        "weixin",
        "wechat",
        "slack",
        "telegram",
        "discord",
        "qqbot",
        "agent",
        "unknown",
        "project",
        "projects",
        "work",
        "workspace",
        "workspaces",
        "repo",
        "repos",
        "code",
        "dev",
        "src",
        "git",
        "github",
        "gitlab",
    }
)

_CAMEL_1 = re.compile(r"([a-z0-9])([A-Z])")
_CAMEL_2 = re.compile(r"([A-Z]+)([A-Z][a-z])")
_SEP_RE = re.compile(r"[\s_]+")
_DASH_RE = re.compile(r"-+")
_TMP_RE = re.compile(
    r"^(?:(?:[a-zA-Z]:)?/(?:private/)?tmp(?:/|$)|/var/folders(?:/|$)|[a-zA-Z]:/(?:Windows/)?Temp(?:/|$)|.*/AppData/Local/Temp(?:/|$))",
    re.IGNORECASE,
)
_HOME_RE = re.compile(r"^(?:[a-zA-Z]:)?/(?:home|Users)/[^/]+$", re.IGNORECASE)
_PROJ_ROOT_RE = re.compile(
    r"^(?:[a-zA-Z]:)?/(?:home|Users)/[^/]+/(?:project|projects|work|workspace|workspaces|repo|repos|code|dev|src|git|github|gitlab)$",
    re.IGNORECASE,
)
_HERMES_DIR_RE = re.compile(r"/\.hermes(/profiles/[^/]+)?(/cache/.*)?$", re.IGNORECASE)
_HERMES_PROFILE_RE = re.compile(r"/\.hermes/profiles/[^/]+(/.*)?$", re.IGNORECASE)
_KANBAN_PATH_RE = re.compile(r"/kanban/boards/([^/]+)(?:/|$)", re.IGNORECASE)
_PROJ_PATH_RE = re.compile(
    r"/(?:project|projects|work|workspace|workspaces|repo|repos|code|dev|src|git|github|gitlab)/([^/]+)(?:/.*)?$",
    re.IGNORECASE,
)
_WT_PATH_RE = re.compile(r"/([^/]+)/\.?worktrees/[^/]+(?:/.*)?$", re.IGNORECASE)
_DRIVE_ROOT_RE = re.compile(r"^[a-zA-Z]:/?$")


def canonicalize_project_key(raw: Any, aliases: Optional[dict[str, str]] = None) -> str:
    s = str(raw or "").strip()
    if not s:
        return ""
    if s.startswith("~"):
        return s.lower()
    kebab = _CAMEL_1.sub(r"\1-\2", s)
    kebab = _CAMEL_2.sub(r"\1-\2", kebab)
    kebab = _SEP_RE.sub("-", kebab)
    kebab = _DASH_RE.sub("-", kebab).strip("-").lower()
    compact = kebab.replace("-", "")
    if aliases and compact in aliases:
        return str(aliases[compact])[:48]
    return (kebab or "")[:48]


def clean_posix_path(raw_path: Any = "") -> str:
    return str(raw_path or "").strip().replace("\\", "/").rstrip("/")


def is_non_project_path(clean: str) -> bool:
    if not clean or clean == "/" or _DRIVE_ROOT_RE.match(clean):
        return True
    if _TMP_RE.search(clean):
        return True
    if _HOME_RE.search(clean):
        return True
    if _PROJ_ROOT_RE.search(clean):
        return True
    if _HERMES_DIR_RE.search(clean):
        return True
    if _HERMES_PROFILE_RE.search(clean):
        return True
    return False


def extract_project_from_path(
    raw_path: Any = "",
    *,
    aliases: Optional[dict[str, str]] = None,
    ignored_names: Optional[set[str]] = None,
) -> str:
    clean = clean_posix_path(raw_path)
    if not clean or clean == "/" or _DRIVE_ROOT_RE.match(clean):
        return ""

    km = _KANBAN_PATH_RE.search(clean)
    if km:
        key = canonicalize_project_key(km.group(1), aliases=aliases)
        return "" if (key in NON_PROJECT_NAMES or (ignored_names and key in ignored_names)) else key

    if is_non_project_path(clean):
        return ""

    wm = _WT_PATH_RE.search(clean)
    if wm:
        key = canonicalize_project_key(wm.group(1), aliases=aliases)
        return "" if (key in NON_PROJECT_NAMES or (ignored_names and key in ignored_names)) else key

    pm = _PROJ_PATH_RE.search(clean)
    if pm:
        key = canonicalize_project_key(pm.group(1), aliases=aliases)
        return "" if (key in NON_PROJECT_NAMES or (ignored_names and key in ignored_names)) else key

    return ""


def extract_project_from_git_root(
    raw_path: Any = "",
    *,
    aliases: Optional[dict[str, str]] = None,
    ignored_names: Optional[set[str]] = None,
) -> str:
    """Resolve a project key from an explicit Git repository root path anywhere on disk."""
    clean = clean_posix_path(raw_path)
    if not clean or is_non_project_path(clean):
        return ""

    from_structured = extract_project_from_path(clean, aliases=aliases, ignored_names=ignored_names)
    if from_structured:
        return from_structured

    parts = [p for p in clean.split("/") if p and not re.fullmatch(r"[a-zA-Z]:", p)]
    if not parts:
        return ""
    base = parts[-1]
    if base.startswith("."):
        return ""
    key = canonicalize_project_key(base, aliases=aliases)
    if not key or key in NON_PROJECT_NAMES or key.startswith(("~", ".")) or (ignored_names and key in ignored_names):
        return ""
    return key


def _open_readonly_sqlite(db_path: Path) -> Optional[sqlite3.Connection]:
    try:
        uri = f"{db_path.resolve().as_uri()}?mode=ro"
        conn = sqlite3.connect(uri, uri=True, timeout=2.0)
        conn.row_factory = sqlite3.Row
        return conn
    except (OSError, sqlite3.Error):
        return None


def _table_exists(conn: sqlite3.Connection, table_name: str) -> bool:
    row = conn.execute(
        "SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ?",
        (table_name,),
    ).fetchone()
    return row is not None


def _discover_profile_homes(hermes_home: Path) -> list[tuple[str, Path]]:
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


class ProjectRegistry:
    def __init__(
        self,
        hermes_home: Path,
        profile_names: set[str],
        projects_by_key: dict[str, dict[str, Any]],
        by_project_id: dict[str, str],
        by_board_slug: dict[str, str],
        folder_entries: list[tuple[str, str, str]],
        aliases: Optional[dict[str, str]] = None,
        ignored_names: Optional[set[str]] = None,
    ) -> None:
        self.hermes_home = hermes_home
        self.profile_names = profile_names
        self.projects_by_key = projects_by_key
        self.by_project_id = by_project_id
        self.by_board_slug = by_board_slug
        self.folder_entries = folder_entries
        self.aliases = dict(aliases or {})
        self.ignored_names = set(ignored_names or ())

    def is_non_project_name(self, name: Any) -> bool:
        key = canonicalize_project_key(name, aliases=self.aliases)
        if not key:
            return True
        if key in NON_PROJECT_NAMES or key in self.ignored_names:
            return True
        if key.startswith("~") or key.startswith("."):
            return True
        if key in self.profile_names and key not in self.projects_by_key:
            return True
        return False

    def resolve_project_id(self, project_id: Any) -> str:
        pid = str(project_id or "").strip()
        return self.by_project_id.get(pid, "") if pid else ""

    def resolve_board(self, board_slug: Any) -> str:
        b = str(board_slug or "").strip().lower()
        if not b:
            return ""
        return self.by_board_slug.get(b) or canonicalize_project_key(b, aliases=self.aliases)

    def resolve_folder_path(self, raw_path: Any) -> str:
        clean = clean_posix_path(raw_path)
        if not clean or clean == "/":
            return ""
        lower = clean.lower()
        for prefix, prefix_lower, project_key in self.folder_entries:
            if (
                clean == prefix
                or clean.startswith(prefix + "/")
                or lower == prefix_lower
                or lower.startswith(prefix_lower + "/")
            ):
                return project_key
        return ""

    def resolve_project(
        self,
        *,
        project_id: str = "",
        workspace_path: str = "",
        git_repo_root: str = "",
        board: str = "",
    ) -> str:
        from_pid = self.resolve_project_id(project_id)
        if from_pid and not self.is_non_project_name(from_pid):
            return from_pid

        from_folder = self.resolve_folder_path(git_repo_root) or self.resolve_folder_path(workspace_path)
        if from_folder and not self.is_non_project_name(from_folder):
            return from_folder

        from_path = extract_project_from_path(
            workspace_path, aliases=self.aliases, ignored_names=self.ignored_names
        )
        if from_path and not self.is_non_project_name(from_path):
            return from_path

        if git_repo_root:
            from_git = extract_project_from_git_root(
                git_repo_root, aliases=self.aliases, ignored_names=self.ignored_names
            )
            if from_git and not self.is_non_project_name(from_git):
                return from_git

        if board:
            from_board = self.resolve_board(board)
            if from_board and not self.is_non_project_name(from_board):
                return from_board

        return ""

    def list_projects(self) -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = []
        for p in self.projects_by_key.values():
            out.append(
                {
                    "projectKey": p["projectKey"],
                    "displayName": p["displayName"],
                    "primaryPath": p["primaryPath"],
                    "boardSlugs": sorted(p["boardSlugs"]),
                    "projectIds": sorted(p["projectIds"]),
                    "folders": sorted(p["folders"]),
                    "profiles": sorted(p["profiles"]),
                    "archived": p["archived"],
                }
            )
        return out


def load_hermes_project_registry(
    hermes_home: Optional[str | Path] = None,
    *,
    aliases: Optional[dict[str, str]] = None,
    ignored_names: Optional[set[str] | list[str]] = None,
) -> ProjectRegistry:
    root = Path(hermes_home or os.getenv("HERMES_HOME") or (Path.home() / ".hermes")).expanduser()
    profile_homes = _discover_profile_homes(root)
    profile_names = {p.lower() for p, _ in profile_homes}
    alias_map = dict(aliases or {})
    ignored_set = {str(x).strip().lower() for x in (ignored_names or ()) if str(x).strip()}

    projects_by_key: dict[str, dict[str, Any]] = {}
    by_project_id: dict[str, str] = {}
    by_board_slug: dict[str, str] = {}
    folder_entries: list[tuple[str, str, str]] = []

    def ensure_project(project_key: str, **seed: Any) -> Optional[dict[str, Any]]:
        if not project_key:
            return None
        entry = projects_by_key.get(project_key)
        if entry is None:
            entry = {
                "projectKey": project_key,
                "displayName": seed.get("displayName") or project_key,
                "primaryPath": seed.get("primaryPath") or "",
                "boardSlugs": set(),
                "projectIds": set(),
                "folders": set(),
                "profiles": set(),
                "archived": bool(seed.get("archived")),
            }
            projects_by_key[project_key] = entry
        else:
            if seed.get("displayName") and entry["displayName"] == project_key:
                entry["displayName"] = seed["displayName"]
            if seed.get("primaryPath") and not entry["primaryPath"]:
                entry["primaryPath"] = seed["primaryPath"]
            if seed.get("archived") is False:
                entry["archived"] = False
        return entry

    def add_folder(entry: dict[str, Any], raw_folder: Any) -> None:
        clean = clean_posix_path(raw_folder)
        if not clean or clean == "/" or is_non_project_path(clean):
            return
        if clean not in entry["folders"]:
            entry["folders"].add(clean)
            folder_entries.append((clean, clean.lower(), entry["projectKey"]))

    for profile, prof_dir in profile_homes:
        db_path = prof_dir / "projects.db"
        if not db_path.is_file():
            continue
        conn = _open_readonly_sqlite(db_path)
        if conn is None:
            continue
        try:
            if not _table_exists(conn, "projects"):
                continue
            rows = conn.execute(
                "SELECT id, slug, name, board_slug, primary_path, archived FROM projects"
            ).fetchall()

            folders_by_pid: dict[str, list[str]] = {}
            if _table_exists(conn, "project_folders"):
                for f in conn.execute("SELECT project_id, path FROM project_folders").fetchall():
                    if f["project_id"] and f["path"]:
                        folders_by_pid.setdefault(str(f["project_id"]), []).append(str(f["path"]))

            agents_by_pid: dict[str, list[str]] = {}
            if _table_exists(conn, "project_agents"):
                for a in conn.execute("SELECT project_id, profile FROM project_agents").fetchall():
                    if a["project_id"] and a["profile"]:
                        agents_by_pid.setdefault(str(a["project_id"]), []).append(str(a["profile"]).lower())

            for r in rows:
                path_key = extract_project_from_path(
                    r["primary_path"] or "", aliases=alias_map, ignored_names=ignored_set
                )
                slug_key = canonicalize_project_key(r["slug"] or r["name"] or "", aliases=alias_map)
                project_key = path_key or slug_key
                if (
                    not project_key
                    or project_key in NON_PROJECT_NAMES
                    or project_key in ignored_set
                    or project_key in profile_names
                ):
                    continue
                entry = ensure_project(
                    project_key,
                    displayName=str(r["name"] or "").strip() or project_key,
                    primaryPath=clean_posix_path(r["primary_path"] or ""),
                    archived=bool(r["archived"]),
                )
                assert entry is not None
                entry["profiles"].add(profile.lower())
                pid_str = str(r["id"] or "")
                for ap in agents_by_pid.get(pid_str, []):
                    entry["profiles"].add(ap)
                if pid_str:
                    entry["projectIds"].add(pid_str)
                    by_project_id[pid_str] = project_key
                if r["board_slug"]:
                    b = str(r["board_slug"]).strip().lower()
                    if b:
                        entry["boardSlugs"].add(b)
                        by_board_slug[b] = project_key
                if r["slug"]:
                    sl = str(r["slug"]).strip().lower()
                    if sl:
                        by_board_slug[sl] = project_key
                add_folder(entry, r["primary_path"])
                for fp in folders_by_pid.get(pid_str, []):
                    add_folder(entry, fp)
        except sqlite3.Error:
            pass
        finally:
            conn.close()

    boards_dir = root / "kanban" / "boards"
    if boards_dir.is_dir():
        try:
            board_ents = sorted(boards_dir.iterdir(), key=lambda p: p.name)
        except OSError:
            board_ents = []
        for ent in board_ents:
            if not ent.is_dir():
                continue
            kb_path = ent / "kanban.db"
            if not kb_path.is_file():
                continue
            board_slug = ent.name.lower()
            project_key = by_board_slug.get(board_slug) or canonicalize_project_key(board_slug, aliases=alias_map)
            if (
                not project_key
                or project_key in NON_PROJECT_NAMES
                or project_key in ignored_set
                or project_key in profile_names
            ):
                continue
            entry = ensure_project(project_key, displayName=project_key)
            assert entry is not None
            entry["boardSlugs"].add(board_slug)
            by_board_slug[board_slug] = project_key

            conn = _open_readonly_sqlite(kb_path)
            if conn is None:
                continue
            try:
                if _table_exists(conn, "tasks"):
                    cols = {c["name"] for c in conn.execute("PRAGMA table_info(tasks)").fetchall()}
                    if "project_id" in cols:
                        for row in conn.execute(
                            "SELECT DISTINCT project_id FROM tasks WHERE project_id IS NOT NULL AND project_id != ''"
                        ).fetchall():
                            pid = str(row["project_id"] or "").strip()
                            if pid and pid not in by_project_id:
                                by_project_id[pid] = project_key
                                entry["projectIds"].add(pid)
            except sqlite3.Error:
                pass
            finally:
                conn.close()

    folder_entries.sort(key=lambda item: len(item[0]), reverse=True)
    return ProjectRegistry(
        hermes_home=root,
        profile_names=profile_names,
        projects_by_key=projects_by_key,
        by_project_id=by_project_id,
        by_board_slug=by_board_slug,
        folder_entries=folder_entries,
        aliases=alias_map,
        ignored_names=ignored_set,
    )
