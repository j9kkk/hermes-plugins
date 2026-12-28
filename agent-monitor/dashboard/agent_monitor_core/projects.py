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

from .paths import (
    DRIVE_ROOT_RE,
    KANBAN_PATH_RE,
    NON_PROJECT_NAMES,
    PROJ_PATH_RE,
    WT_PATH_RE,
    canonicalize_kebab,
    clean_posix_path,
    is_non_project_path,
    resolve_active_profile_home,
)
from .sqlite_utils import (
    discover_kanban_boards,
    discover_profile_homes,
    is_allowed_base_path,
    is_root_home,
    open_readonly_sqlite,
    table_exists,
)


def _normalize_aliases(aliases: Optional[dict[str, str]]) -> dict[str, str]:
    out: dict[str, str] = {}
    if not aliases:
        return out
    for raw_k, raw_v in aliases.items():
        k_kebab = canonicalize_kebab(raw_k, max_len=48)
        v_kebab = canonicalize_kebab(raw_v, max_len=48)
        if not k_kebab or not v_kebab:
            continue
        out[k_kebab.replace("-", "")] = v_kebab
    return out


def _normalize_ignored_names(ignored_names: Optional[set[str] | list[str]]) -> set[str]:
    out: set[str] = set()
    if not ignored_names:
        return out
    for item in ignored_names:
        kebab = canonicalize_kebab(item, max_len=48)
        if kebab:
            out.add(kebab)
    return out


def canonicalize_project_key(raw: Any, aliases: Optional[dict[str, str]] = None) -> str:
    kebab = canonicalize_kebab(raw, max_len=48)
    if not kebab:
        return ""
    if kebab.startswith("~"):
        return kebab
    compact = kebab.replace("-", "")
    if aliases:
        mapped = aliases.get(compact)
        if mapped is None:
            for ak, av in aliases.items():
                if canonicalize_kebab(ak, max_len=48).replace("-", "") == compact:
                    mapped = av
                    break
        if mapped is not None:
            norm_val = canonicalize_kebab(mapped, max_len=48)
            return norm_val or str(mapped).strip()[:48]
    return kebab


def extract_project_from_path(
    raw_path: Any = "",
    *,
    aliases: Optional[dict[str, str]] = None,
    ignored_names: Optional[set[str]] = None,
) -> str:
    clean = clean_posix_path(raw_path)
    if not clean or clean == "/" or DRIVE_ROOT_RE.match(clean):
        return ""

    km = KANBAN_PATH_RE.search(clean)
    if km:
        key = canonicalize_project_key(km.group(1), aliases=aliases)
        return "" if (key in NON_PROJECT_NAMES or (ignored_names and key in ignored_names)) else key

    if is_non_project_path(clean):
        return ""

    wm = WT_PATH_RE.search(clean)
    if wm:
        key = canonicalize_project_key(wm.group(1), aliases=aliases)
        return "" if (key in NON_PROJECT_NAMES or (ignored_names and key in ignored_names)) else key

    pm = PROJ_PATH_RE.search(clean)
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


_open_readonly_sqlite = open_readonly_sqlite
_table_exists = table_exists
_discover_profile_homes = discover_profile_homes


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
        read_ok: bool = True,
        by_profile_project_id: Optional[dict[tuple[str, str], str]] = None,
        exact_profile_names: Optional[set[str]] = None,
        by_board_project_id: Optional[dict[str, str]] = None,
        by_profile_board_slug: Optional[dict[tuple[str, str], str]] = None,
        ambiguous_board_slugs: Optional[set[str]] = None,
    ) -> None:
        self.hermes_home = hermes_home
        self.profile_names = profile_names
        self.exact_profile_names = set(exact_profile_names) if exact_profile_names is not None else set(profile_names)
        self.projects_by_key = projects_by_key
        self.by_project_id = by_project_id
        self.by_board_project_id = dict(by_board_project_id or {})
        self.by_profile_project_id = dict(by_profile_project_id or {})
        self.by_board_slug = by_board_slug
        self.by_profile_board_slug = dict(by_profile_board_slug or {})
        self.ambiguous_board_slugs = set(ambiguous_board_slugs or ())
        self.folder_entries = folder_entries
        self.aliases = _normalize_aliases(aliases)
        self.ignored_names = _normalize_ignored_names(ignored_names)
        self.read_ok = bool(read_ok)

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

    def resolve_project_id(self, project_id: Any, profile: str = "") -> str:
        pid = str(project_id or "").strip()
        if not pid:
            return ""
        prof_exact = str(profile or "")
        if prof_exact:
            hit = self.by_profile_project_id.get((prof_exact, pid))
            if hit:
                return hit
            if prof_exact in self.exact_profile_names:
                return self.by_board_project_id.get(pid, "")
            return self.by_project_id.get(pid, "")
        return self.by_project_id.get(pid, "")

    def resolve_board(self, board_slug: Any, profile: str = "") -> str:
        b = str(board_slug or "").strip().lower()
        if not b:
            return ""
        prof_exact = str(profile or "")
        if prof_exact:
            hit = self.by_profile_board_slug.get((prof_exact, b))
            if hit:
                return hit
        if b in self.ambiguous_board_slugs:
            return ""
        return self.by_board_slug.get(b) or canonicalize_project_key(b, aliases=self.aliases)

    def resolve_folder_path(self, raw_path: Any) -> str:
        raw_str = str(raw_path or "").strip()
        if not raw_str:
            return ""
        expanded = os.path.expanduser(raw_str) if raw_str.startswith("~") else raw_str
        clean = clean_posix_path(expanded)
        if not clean or clean == "/":
            return ""
        is_windows = os.name == "nt"
        lower = clean.lower() if is_windows else ""
        for prefix, prefix_lower, project_key in self.folder_entries:
            if clean == prefix or clean.startswith(prefix + "/"):
                return project_key
            if is_windows and (lower == prefix_lower or lower.startswith(prefix_lower + "/")):
                return project_key
        return ""

    def resolve_project(
        self,
        *,
        project_id: str = "",
        workspace_path: str = "",
        git_repo_root: str = "",
        board: str = "",
        profile: str = "",
    ) -> str:
        from_pid = self.resolve_project_id(project_id, profile=profile)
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
            from_board = self.resolve_board(board, profile=profile)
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
    include_all_profiles: bool = False,
) -> ProjectRegistry:
    root = resolve_active_profile_home(hermes_home)
    profile_homes = _discover_profile_homes(root, include_all_profiles=include_all_profiles)
    profile_names = {p.lower() for p, _ in profile_homes}
    exact_profile_names = {p for p, _ in profile_homes}
    alias_map = _normalize_aliases(aliases)
    ignored_set = _normalize_ignored_names(ignored_names)

    projects_by_key: dict[str, dict[str, Any]] = {}
    by_profile_project_id: dict[tuple[str, str], str] = {}
    pid_candidates: dict[str, set[str]] = {}
    board_pid_candidates: dict[str, set[str]] = {}
    by_profile_board_slug: dict[tuple[str, str], str] = {}
    board_slug_candidates: dict[str, set[str]] = {}
    folder_entries: list[tuple[str, str, str]] = []
    all_reads_ok = True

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
        raw_str = str(raw_folder or "").strip()
        if not raw_str:
            return
        expanded = os.path.expanduser(raw_str) if raw_str.startswith("~") else raw_str
        clean = clean_posix_path(expanded)
        if not clean or clean == "/" or is_non_project_path(clean):
            return
        if clean not in entry["folders"]:
            entry["folders"].add(clean)
            folder_entries.append((clean, clean.lower(), entry["projectKey"]))

    for profile, prof_dir in profile_homes:
        db_path = prof_dir / "projects.db"
        if not db_path.is_file() or not is_allowed_base_path(
            db_path,
            prof_dir,
            exclude_profiles_subdir=is_root_home(prof_dir),
        ):
            continue
        conn = _open_readonly_sqlite(db_path)
        if conn is None:
            all_reads_ok = False
            continue
        try:
            if not _table_exists(conn, "projects"):
                continue
            p_cols = {c["name"] for c in conn.execute("PRAGMA table_info(projects)").fetchall()}

            def _pcol(name: str, default_expr: str) -> str:
                return name if name in p_cols else f"{default_expr} AS {name}"

            rows = conn.execute(
                f"""
                SELECT {_pcol('id', "''")},
                       {_pcol('slug', "''")},
                       {_pcol('name', "''")},
                       {_pcol('board_slug', "''")},
                       {_pcol('primary_path', "''")},
                       {_pcol('archived', '0')}
                FROM projects
                """
            ).fetchall()

            folders_by_pid: dict[str, list[str]] = {}
            if _table_exists(conn, "project_folders"):
                pf_cols = {c["name"] for c in conn.execute("PRAGMA table_info(project_folders)").fetchall()}
                if "project_id" in pf_cols and "path" in pf_cols:
                    for f in conn.execute("SELECT project_id, path FROM project_folders").fetchall():
                        if f["project_id"] and f["path"]:
                            folders_by_pid.setdefault(str(f["project_id"]), []).append(str(f["path"]))

            agents_by_pid: dict[str, list[str]] = {}
            if _table_exists(conn, "project_agents"):
                pa_cols = {c["name"] for c in conn.execute("PRAGMA table_info(project_agents)").fetchall()}
                if "project_id" in pa_cols and "profile" in pa_cols:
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
                ):
                    continue
                entry = ensure_project(
                    project_key,
                    displayName=str(r["name"] or "").strip() or project_key,
                    primaryPath=clean_posix_path(
                        os.path.expanduser(str(r["primary_path"] or "").strip())
                        if str(r["primary_path"] or "").strip().startswith("~")
                        else (r["primary_path"] or "")
                    ),
                    archived=bool(r["archived"]),
                )
                assert entry is not None
                entry["profiles"].add(profile)
                pid_str = str(r["id"] or "")
                for ap in agents_by_pid.get(pid_str, []):
                    entry["profiles"].add(ap)
                if pid_str:
                    entry["projectIds"].add(pid_str)
                    by_profile_project_id[(profile, pid_str)] = project_key
                    pid_candidates.setdefault(pid_str, set()).add(project_key)
                if r["board_slug"]:
                    b = str(r["board_slug"]).strip().lower()
                    if b:
                        entry["boardSlugs"].add(b)
                        by_profile_board_slug[(profile, b)] = project_key
                        board_slug_candidates.setdefault(b, set()).add(project_key)
                if r["slug"]:
                    sl = str(r["slug"]).strip().lower()
                    if sl:
                        by_profile_board_slug.setdefault((profile, sl), project_key)
                        board_slug_candidates.setdefault(sl, set()).add(project_key)
                add_folder(entry, r["primary_path"])
                for fp in folders_by_pid.get(pid_str, []):
                    add_folder(entry, fp)
        except sqlite3.Error:
            all_reads_ok = False
        finally:
            conn.close()

    by_board_slug: dict[str, str] = {
        b: next(iter(keys)) for b, keys in board_slug_candidates.items() if len(keys) == 1
    }
    ambiguous_board_slugs: set[str] = {
        b for b, keys in board_slug_candidates.items() if len(keys) > 1
    }

    for board_slug, kb_path in discover_kanban_boards(root, include_all_profiles=include_all_profiles):
        if board_slug in ambiguous_board_slugs:
            project_key = canonicalize_project_key(board_slug, aliases=alias_map)
        else:
            project_key = by_board_slug.get(board_slug) or canonicalize_project_key(board_slug, aliases=alias_map)
        if (
            not project_key
            or project_key in NON_PROJECT_NAMES
            or project_key in ignored_set
        ):
            continue
        entry = ensure_project(project_key, displayName=project_key)
        assert entry is not None
        entry["boardSlugs"].add(board_slug)
        if board_slug not in ambiguous_board_slugs:
            by_board_slug.setdefault(board_slug, project_key)

        conn = _open_readonly_sqlite(kb_path)
        if conn is None:
            all_reads_ok = False
            continue
        try:
            if _table_exists(conn, "tasks"):
                cols = {c["name"] for c in conn.execute("PRAGMA table_info(tasks)").fetchall()}
                if "project_id" in cols:
                    for row in conn.execute(
                        "SELECT DISTINCT project_id FROM tasks WHERE project_id IS NOT NULL AND project_id != ''"
                    ).fetchall():
                        pid = str(row["project_id"] or "").strip()
                        if pid:
                            pid_candidates.setdefault(pid, set()).add(project_key)
                            board_pid_candidates.setdefault(pid, set()).add(project_key)
                            entry["projectIds"].add(pid)
        except sqlite3.Error:
            all_reads_ok = False
        finally:
            conn.close()

    by_project_id: dict[str, str] = {
        pid: next(iter(keys)) for pid, keys in pid_candidates.items() if len(keys) == 1
    }
    by_board_project_id: dict[str, str] = {
        pid: next(iter(keys)) for pid, keys in board_pid_candidates.items() if len(keys) == 1
    }
    folder_entries.sort(key=lambda item: len(item[0]), reverse=True)
    return ProjectRegistry(
        hermes_home=root,
        profile_names=profile_names,
        projects_by_key=projects_by_key,
        by_project_id=by_project_id,
        by_profile_project_id=by_profile_project_id,
        by_board_slug=by_board_slug,
        folder_entries=folder_entries,
        aliases=alias_map,
        ignored_names=ignored_set,
        read_ok=all_reads_ok,
        exact_profile_names=exact_profile_names,
        by_board_project_id=by_board_project_id,
        by_profile_board_slug=by_profile_board_slug,
        ambiguous_board_slugs=ambiguous_board_slugs,
    )
