#!/usr/bin/env python3
"""Generate a pinned Hermes Plugin Catalog YAML entry ready for PR to NousResearch/hermes-agent.

Reads <plugin>/catalog.yaml and pins `sha`, `docs_url`, `image`, and `screenshots`
to the exact 40-character commit SHA (default: current HEAD of this repo).

Usage:
  python3 scripts/gen-catalog-entry.py agent-monitor
  python3 scripts/gen-catalog-entry.py agent-monitor --sha <40-hex> --out /tmp/agent-monitor.yaml
  python3 scripts/gen-catalog-entry.py agent-monitor --in-place
"""

from __future__ import annotations

import argparse
import re
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
SHA_RE = re.compile(r"^[0-9a-f]{40}$")
URL_SHA_RE = re.compile(r"(/[0-9a-f]{40}/)")


def resolve_head_sha() -> str:
    out = subprocess.check_output(
        ["git", "-C", str(REPO_ROOT), "rev-parse", "HEAD"],
        text=True,
    ).strip().lower()
    if not SHA_RE.match(out):
        raise RuntimeError(f"Unexpected git HEAD sha: {out!r}")
    return out


def pin_catalog_text(raw: str, sha: str) -> str:
    # Replace sha: "..." line
    pinned = re.sub(
        r'^(sha:\s*)(["\']?)[0-9a-fA-F]{40}\2',
        rf'\g<1>"{sha}"',
        raw,
        count=1,
        flags=re.MULTILINE,
    )
    # Replace /<40-hex>/ segments inside docs_url, image, screenshots URLs
    pinned = URL_SHA_RE.sub(f"/{sha}/", pinned)
    return pinned


def main() -> int:
    parser = argparse.ArgumentParser(description="Pin a plugin's catalog.yaml to a 40-char commit SHA.")
    parser.add_argument("plugin", help="Plugin directory name (e.g. agent-monitor)")
    parser.add_argument("--sha", default="", help="40-char hex commit SHA (default: repo HEAD)")
    parser.add_argument("--out", default="", help="Output file path (default: print to stdout)")
    parser.add_argument("--in-place", action="store_true", help="Update <plugin>/catalog.yaml in place")
    args = parser.parse_args()

    plugin_dir = REPO_ROOT / args.plugin.strip("/")
    cat_path = plugin_dir / "catalog.yaml"
    if not cat_path.is_file():
        print(f"ERROR: {cat_path} not found", file=sys.stderr)
        return 1

    sha = args.sha.strip().lower() if args.sha else resolve_head_sha()
    if not SHA_RE.match(sha):
        print(f"ERROR: --sha must be a 40-char lowercase hex SHA (got {sha!r})", file=sys.stderr)
        return 1

    pinned = pin_catalog_text(cat_path.read_text(encoding="utf-8"), sha)

    if args.in_place:
        cat_path.write_text(pinned, encoding="utf-8")
        print(f"Pinned {cat_path} -> {sha}", file=sys.stderr)
    elif args.out:
        out_path = Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(pinned, encoding="utf-8")
        print(f"Wrote pinned catalog entry -> {out_path} (sha={sha})", file=sys.stderr)
    else:
        sys.stdout.write(pinned)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
