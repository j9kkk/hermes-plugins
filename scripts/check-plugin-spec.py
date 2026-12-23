#!/usr/bin/env python3
"""Validate plugins in hermes-plugins against docs/PLUGIN_SPEC.md.

Checks:
  1. Required files: plugin.yaml, catalog.yaml, pyproject.toml, README.md, CHANGELOG.md, LICENSE, tests/
  2. plugin.yaml v2 fields & consistency with directory name and dashboard/manifest.json
  3. Cover banner: assets/banner.webp or assets/banner.png exists, width >= 800, 2:1 ratio (1.95..2.05)
  4. Screenshots: for UI plugins (desktop/ or dashboard/), 1..6 PNG/WebP/JPG files in assets/screenshots/
  5. README.md: embeds banner & screenshots via relative Markdown links, includes Disclosure section, no raw HTML tags
  6. catalog.yaml: valid Hermes Plugin Catalog schema, version/requires_hermes/capabilities match plugin.yaml,
     description includes Disclosure, image & screenshots map to existing assets files on GitHub raw URLs.

Usage:
  python3 scripts/check-plugin-spec.py                  # validate all plugins
  python3 scripts/check-plugin-spec.py agent-monitor    # validate one or more plugins
"""

from __future__ import annotations

import json
import re
import struct
import sys
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

REPO_ROOT = Path(__file__).resolve().parent.parent
ALLOWED_CATEGORIES = {
    "desktop",
    "memory",
    "platform",
    "web",
    "tools",
    "voice",
    "automation",
    "models",
    "general",
}
ALLOWED_TIERS = {"community", "verified", "official"}
ALLOWED_IMAGE_HOSTS = {"raw.githubusercontent.com", "github.com"}
SHA_RE = re.compile(r"^[0-9a-f]{40}$")
NAME_RE = re.compile(r"^[a-z0-9_-]{1,64}$")
RAW_HTML_RE = re.compile(r"<(img|script|iframe|div|span|table|details|summary|br)\b", re.IGNORECASE)


def load_yaml(path: Path) -> dict[str, Any]:
    text = path.read_text(encoding="utf-8")
    try:
        import yaml  # type: ignore

        data = yaml.safe_load(text)
    except ImportError:
        from ruamel.yaml import YAML  # type: ignore

        data = YAML(typ="safe").load(text)
    if not isinstance(data, dict):
        raise ValueError(f"{path} must parse to a YAML mapping")
    return data


def read_image_dimensions(path: Path) -> tuple[int, int]:
    """Read (width, height) from PNG or WebP binary headers using stdlib only."""
    data = path.read_bytes()
    # PNG: 8-byte signature + IHDR chunk (width, height at bytes 16..24)
    if len(data) >= 24 and data[:8] == b"\x89PNG\r\n\x1a\n":
        w, h = struct.unpack(">II", data[16:24])
        return int(w), int(h)
    # WebP: RIFF....WEBP
    if len(data) >= 30 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        chunk = data[12:16]
        if chunk == b"VP8X" and len(data) >= 30:
            w = 1 + int.from_bytes(data[24:27], "little")
            h = 1 + int.from_bytes(data[27:30], "little")
            return w, h
        if chunk == b"VP8L" and len(data) >= 25:
            bits = int.from_bytes(data[21:25], "little")
            w = 1 + (bits & 0x3FFF)
            h = 1 + ((bits >> 14) & 0x3FFF)
            return w, h
        if chunk == b"VP8 " and len(data) >= 30:
            w = struct.unpack("<H", data[26:28])[0] & 0x3FFF
            h = struct.unpack("<H", data[28:30])[0] & 0x3FFF
            return int(w), int(h)
    raise ValueError(f"Unsupported or unreadable image header: {path.name}")


def is_github_image_url(url: str) -> bool:
    parts = urlsplit(url)
    host = (parts.hostname or "").lower()
    return parts.scheme == "https" and (host in ALLOWED_IMAGE_HOSTS or host.endswith(".githubusercontent.com"))


def validate_plugin(plugin_dir: Path) -> list[str]:
    errors: list[str] = []
    name = plugin_dir.name

    def err(msg: str) -> None:
        errors.append(f"[{name}] {msg}")

    if not NAME_RE.match(name):
        err(f"Directory name {name!r} must match [a-z0-9_-]{{1,64}}")

    # 1. Required files
    for rel in ("plugin.yaml", "catalog.yaml", "pyproject.toml", "README.md", "CHANGELOG.md", "LICENSE"):
        if not (plugin_dir / rel).is_file():
            err(f"Missing required file: {rel}")
    if not (plugin_dir / "tests").is_dir() or not list((plugin_dir / "tests").glob("test_*.py")):
        err("Missing tests/test_*.py unit tests")

    # 2. plugin.yaml checks
    manifest: dict[str, Any] = {}
    if (plugin_dir / "plugin.yaml").is_file():
        try:
            manifest = load_yaml(plugin_dir / "plugin.yaml")
        except Exception as exc:
            err(f"Failed to parse plugin.yaml: {exc}")
        else:
            if manifest.get("manifest_version") != 2:
                err("plugin.yaml must set manifest_version: 2")
            if manifest.get("name") != name:
                err(f"plugin.yaml name ({manifest.get('name')!r}) must match directory name ({name!r})")
            for req_key in ("version", "kind", "description", "author", "license", "homepage", "requires_hermes"):
                if not str(manifest.get(req_key) or "").strip():
                    err(f"plugin.yaml missing required field: {req_key}")
            if not isinstance(manifest.get("tags"), list) or not manifest["tags"]:
                err("plugin.yaml must declare at least one tag")

            dash_manifest_path = plugin_dir / "dashboard" / "manifest.json"
            if dash_manifest_path.is_file():
                try:
                    dm = json.loads(dash_manifest_path.read_text(encoding="utf-8"))
                    if dm.get("name") != manifest.get("name"):
                        err("dashboard/manifest.json name does not match plugin.yaml")
                    if str(dm.get("version")) != str(manifest.get("version")):
                        err("dashboard/manifest.json version does not match plugin.yaml")
                except Exception as exc:
                    err(f"Failed to parse dashboard/manifest.json: {exc}")

    # 3. Visual assets: cover banner (2:1) + screenshots (1..6 for UI plugins)
    assets_dir = plugin_dir / "assets"
    banner_candidates = [assets_dir / "banner.webp", assets_dir / "banner.png"]
    banner_path = next((p for p in banner_candidates if p.is_file()), None)
    if banner_path is None:
        err("Missing 2:1 cover banner: expected assets/banner.webp or assets/banner.png")
    else:
        try:
            bw, bh = read_image_dimensions(banner_path)
            ratio = bw / bh if bh else 0.0
            if bw < 800:
                err(f"{banner_path.name} width {bw}px is below recommended minimum 800px")
            if not (1.95 <= ratio <= 2.05):
                err(f"{banner_path.name} must be 2:1 aspect ratio (got {bw}x{bh}, ratio={ratio:.2f})")
            max_bytes = 600_000 if banner_path.suffix == ".webp" else 1_600_000
            if banner_path.stat().st_size > max_bytes:
                err(f"{banner_path.name} is too large ({banner_path.stat().st_size} bytes > {max_bytes})")
        except Exception as exc:
            err(f"Invalid banner image: {exc}")

    has_ui = (plugin_dir / "desktop" / "plugin.js").is_file() or (plugin_dir / "dashboard" / "manifest.json").is_file()
    shots_dir = assets_dir / "screenshots"
    shot_files = (
        sorted(p for p in shots_dir.iterdir() if p.is_file() and p.suffix.lower() in {".png", ".webp", ".jpg", ".jpeg"})
        if shots_dir.is_dir()
        else []
    )
    if has_ui and not shot_files:
        err("UI plugin must provide 1..6 screenshots under assets/screenshots/")
    if len(shot_files) > 6:
        err(f"Too many screenshots ({len(shot_files)} > 6 max allowed by Hermes Catalog)")
    for sf in shot_files:
        if sf.stat().st_size > 2_097_152:
            err(f"Screenshot {sf.name} exceeds 2 MiB ({sf.stat().st_size} bytes)")

    # 4. README.md checks
    readme_path = plugin_dir / "README.md"
    if readme_path.is_file():
        readme = readme_path.read_text(encoding="utf-8")
        if banner_path is not None and f"assets/{banner_path.name}" not in readme:
            err(f"README.md must embed the cover banner via relative path (assets/{banner_path.name})")
        if shot_files and not any(f"assets/screenshots/{sf.name}" in readme for sf in shot_files):
            err("README.md must reference at least one screenshot under assets/screenshots/")
        if not re.search(r"(disclosure|data.*permissions|数据.*权限|权限与披露|隐私与披露)", readme, re.IGNORECASE):
            err("README.md must include a Data & Permissions / Disclosure section (Admission Rule #13)")
        # Strip fenced code blocks before checking for raw HTML
        readme_no_code = re.sub(r"```[\s\S]*?```", "", readme)
        html_hit = RAW_HTML_RE.search(readme_no_code)
        if html_hit:
            err(f"README.md contains raw HTML tag <{html_hit.group(1)}>; Hermes Marketplace strips raw HTML")

    # 5. catalog.yaml checks
    catalog_path = plugin_dir / "catalog.yaml"
    if catalog_path.is_file():
        try:
            cat = load_yaml(catalog_path)
        except Exception as exc:
            err(f"Failed to parse catalog.yaml: {exc}")
        else:
            if cat.get("name") != name:
                err(f"catalog.yaml name ({cat.get('name')!r}) must match plugin name ({name!r})")
            if not str(cat.get("title") or "").strip():
                err("catalog.yaml must set a human-readable title")
            if not str(cat.get("repo") or "").startswith("https://"):
                err("catalog.yaml repo must be an https:// URL")
            if str(cat.get("subdir") or "").strip("/") != name:
                err(f"catalog.yaml subdir ({cat.get('subdir')!r}) must equal {name!r}")
            sha = str(cat.get("sha") or "").strip().lower()
            if not SHA_RE.match(sha):
                err("catalog.yaml sha must be a 40-char hex string (placeholder 0000... allowed before publish)")
            if manifest and str(cat.get("version") or "") != str(manifest.get("version") or ""):
                err("catalog.yaml version must match plugin.yaml version")
            if manifest and str(cat.get("requires_hermes") or "") != str(manifest.get("requires_hermes") or ""):
                err("catalog.yaml requires_hermes must match plugin.yaml requires_hermes")
            if str(cat.get("tier") or "") not in ALLOWED_TIERS:
                err(f"catalog.yaml tier must be one of {sorted(ALLOWED_TIERS)}")
            if str(cat.get("category") or "") not in ALLOWED_CATEGORIES:
                err(f"catalog.yaml category must be one of {sorted(ALLOWED_CATEGORIES)}")
            desc = str(cat.get("description") or "")
            if "disclosure" not in desc.lower():
                err("catalog.yaml description must include a 'Disclosure — ...' statement (Admission Rule #13)")
            if cat.get("readme") is not True:
                err("catalog.yaml must set readme: true")

            img = str(cat.get("image") or "").strip()
            if not img or not is_github_image_url(img):
                err("catalog.yaml image must be a GitHub-hosted https:// URL")
            elif banner_path is not None and not img.endswith(f"/{name}/assets/{banner_path.name}"):
                err(f"catalog.yaml image must point to /{name}/assets/{banner_path.name}")

            cat_shots = cat.get("screenshots")
            if has_ui:
                if not isinstance(cat_shots, list) or not (1 <= len(cat_shots) <= 6):
                    err("catalog.yaml screenshots must list 1..6 GitHub-hosted https:// image URLs")
                else:
                    for s in cat_shots:
                        if not isinstance(s, str) or not is_github_image_url(s):
                            err(f"catalog.yaml screenshot is not a GitHub-hosted https:// URL: {s!r}")
                        else:
                            fname = s.rsplit("/", 1)[-1]
                            if not (shots_dir / fname).is_file():
                                err(f"catalog.yaml screenshot references missing file: assets/screenshots/{fname}")

            caps = cat.get("capabilities")
            if not isinstance(caps, dict):
                err("catalog.yaml must declare capabilities mapping")
            elif manifest:
                for ck in ("provides_tools", "provides_hooks", "provides_middleware", "requires_env"):
                    if sorted(caps.get(ck) or []) != sorted(manifest.get(ck) or []):
                        err(f"catalog.yaml capabilities.{ck} does not match plugin.yaml {ck}")

    return errors


def discover_plugins(names: list[str]) -> list[Path]:
    if names:
        return [REPO_ROOT / n.strip("/") for n in names]
    return sorted(
        p for p in REPO_ROOT.iterdir()
        if p.is_dir() and not p.name.startswith(".") and (p / "plugin.yaml").is_file()
    )


def main(argv: list[str]) -> int:
    plugins = discover_plugins(argv[1:])
    if not plugins:
        print("No plugins found to validate.", file=sys.stderr)
        return 1

    all_errors: list[str] = []
    for p in plugins:
        if not p.is_dir():
            all_errors.append(f"Plugin directory not found: {p}")
            continue
        errs = validate_plugin(p)
        if errs:
            all_errors.extend(errs)
        else:
            print(f"OK: {p.name} passed plugin spec validation")

    if all_errors:
        print("\nPlugin specification check failed:", file=sys.stderr)
        for e in all_errors:
            print(f"  - {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
