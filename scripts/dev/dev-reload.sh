#!/usr/bin/env bash
# Zero-restart local development build & hot-reload helper for Hermes Agent Monitor.
# Builds Desktop/Web UI + _build_meta.py, validates syntax & desktop admission rules,
# syncs a clean REAL directory copy (never an external symlink, so Hermes Market
# uninstall/update and dashboard sys.modules remounting never break), reconciles
# desktop halves when targeting default, and triggers native activate_plugin_now().
# Never restarts hermes-gateway.service or hermes-dashboard.service.
#
# Usage:
#   bash scripts/dev/dev-reload.sh                   # build & sync to default profile (real dir)
#   bash scripts/dev/dev-reload.sh --profile dev     # build & sync only to ~/.hermes/profiles/dev
#   bash scripts/dev/dev-reload.sh --all-profiles    # build & sync to default + all profiles
#   bash scripts/dev/dev-reload.sh --clean           # remove dev copy from default (or --profile / --all-profiles)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
PLUGIN_SRC="$REPO_ROOT/agent-monitor"

# shellcheck source=scripts/dev/lib-hermes.sh
source "$SCRIPT_DIR/lib-hermes.sh"

usage() {
  cat <<'EOF'
Usage: bash scripts/dev/dev-reload.sh [options]

Options:
  --profile <name>   Target a specific Hermes profile (e.g. dev, default). Repeatable.
                     Default when omitted: default
  --all-profiles     Target default plus every profile under ~/.hermes/profiles/*
  --clean            Remove installed/synced agent-monitor copy from targeted profile(s)
                     and clear stale install metadata/config so Market install starts clean
  -h, --help         Show this help message
EOF
}

TARGET_PROFILES=()
ALL_PROFILES=0
DO_CLEAN=0

while [ "$#" -gt 0 ]; do
  case "$1" in
    --profile)
      if [ "$#" -lt 2 ] || [ -z "${2:-}" ] || [[ "${2:-}" == --* ]]; then
        echo "ERROR: --profile requires a profile name." >&2
        usage >&2
        exit 1
      fi
      TARGET_PROFILES+=("$2")
      shift 2
      ;;
    --all-profiles)
      ALL_PROFILES=1
      shift
      ;;
    --clean)
      DO_CLEAN=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "ERROR: Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

HERMES_PY_BIN="$(resolve_hermes_python)"

if [ "$ALL_PROFILES" = "1" ]; then
  mapfile -t TARGET_PROFILES < <(list_all_profile_names)
elif [ "${#TARGET_PROFILES[@]}" -eq 0 ]; then
  TARGET_PROFILES=("default")
fi

# Validate all target profiles upfront before mutating anything
TARGET_HOMES=()
INCLUDES_DEFAULT=0
for pname in "${TARGET_PROFILES[@]}"; do
  phome="$(resolve_profile_home "$pname")"
  TARGET_HOMES+=("$phome")
  if [ "$pname" = "default" ]; then
    INCLUDES_DEFAULT=1
  fi
done

if [ "$DO_CLEAN" = "1" ]; then
  echo "[dev-reload CLEAN] Removing agent-monitor from target profile(s): ${TARGET_PROFILES[*]}"
  for i in "${!TARGET_PROFILES[@]}"; do
    remove_plugin_from_profile "${TARGET_HOMES[$i]}" "${TARGET_PROFILES[$i]}" "$HERMES_PY_BIN"
  done
  if [ "$INCLUDES_DEFAULT" = "1" ]; then
    reconcile_desktop_halves "$HERMES_PY_BIN"
  fi
  if [ -d "$HERMES_AGENT_DIR" ]; then
    "$HERMES_PY_BIN" -I -B - "$HERMES_AGENT_DIR" <<'PY'
import sys
sys.path.insert(0, sys.argv[1])
import hermes_bootstrap  # noqa: F401
from hermes_cli.plugins_activation import reload_running_gateway
ans = reload_running_gateway()
print(f"Gateway reload nudge: {ans}")
PY
  fi
  echo "[dev-reload CLEAN DONE] Clean state restored. If switching from a different version, you may also run: systemctl --user restart hermes-dashboard.service"
  exit 0
fi

require_cmd node ">=18 required to build UI bundles"

echo "[dev-reload 1/5] Building deterministic UI bundles & dashboard/_build_meta.py..."
node "$PLUGIN_SRC/scripts/build-ui.mjs"

echo "[dev-reload 2/5] Running Python syntax & Hermes desktop admission checks..."
"$HERMES_PY_BIN" -I -B -m compileall -q "$PLUGIN_SRC"
run_desktop_admission_lint "$PLUGIN_SRC" "$HERMES_PY_BIN"

echo "[dev-reload 3/5] Syncing real plugin directory copy (no external symlinks) to: ${TARGET_PROFILES[*]}"
for i in "${!TARGET_PROFILES[@]}"; do
  pname="${TARGET_PROFILES[$i]}"
  phome="${TARGET_HOMES[$i]}"
  sync_plugin_dir "$PLUGIN_SRC" "$phome/plugins/agent-monitor" "$HERMES_PY_BIN"
done

echo "[dev-reload 4/5] Reconciling local desktop half (.hermes-package.json)..."
if [ "$INCLUDES_DEFAULT" = "1" ]; then
  reconcile_desktop_halves "$HERMES_PY_BIN"
else
  echo "  Skipping root desktop-plugins reconcile (default profile untouched; targeted: ${TARGET_PROFILES[*]})"
fi

echo "[dev-reload 5/5] Triggering zero-restart hot-activation on target profile(s)..."
if [ -d "$HERMES_AGENT_DIR" ]; then
  for i in "${!TARGET_PROFILES[@]}"; do
    activate_single_profile "${TARGET_HOMES[$i]}" "${TARGET_PROFILES[$i]}" "$HERMES_PY_BIN"
  done
else
  echo "SKIP: $HERMES_AGENT_DIR not found"
fi

"$HERMES_PY_BIN" -I -B - "$PLUGIN_SRC" "$HERMES_AGENT_DIR" <<'PY'
import ast
import importlib.util
import sys
from pathlib import Path

pdir = Path(sys.argv[1])
if Path(sys.argv[2]).is_dir():
    sys.path.insert(0, sys.argv[2])
    import hermes_bootstrap  # noqa: F401
try:
    spec = importlib.util.spec_from_file_location("hermes_dashboard_plugin_dev_summary", pdir / "dashboard/plugin_api.py")
    mod = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = mod
    spec.loader.exec_module(mod)
    print(
        f"[dev-reload DONE] v{mod._EFFECTIVE_PLUGIN_VERSION} · "
        f"DESKTOP_UI={mod.SERVER_DESKTOP_UI_BUILD} · WEB_UI={mod.SERVER_WEB_UI_BUILD} · BACKEND={mod.BACKEND_BUILD}"
    )
except Exception:
    meta = {}
    meta_file = pdir / "dashboard/_build_meta.py"
    if meta_file.is_file():
        tree = ast.parse(meta_file.read_text(encoding="utf-8"))
        for node in tree.body:
            if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
                try:
                    meta[node.targets[0].id] = ast.literal_eval(node.value)
                except Exception:
                    pass
    print(
        f"[dev-reload DONE] v{meta.get('PLUGIN_VERSION', '?')} · "
        f"DESKTOP_UI={meta.get('SERVER_DESKTOP_UI_BUILD', '?')} · WEB_UI={meta.get('SERVER_WEB_UI_BUILD', '?')}"
    )
PY
echo "[dev-reload TIP] Remote Windows Desktop: powershell -ExecutionPolicy Bypass -File .\scripts\dev\dev-sync-windows.ps1 -RemoteHost <user@host> -Watch"
if [ "$ALL_PROFILES" = "1" ]; then
  echo "[dev-reload TIP] Clean back for Market testing: bash scripts/dev/dev-reload.sh --clean --all-profiles"
else
  CLEAN_ARGS=""
  for pname in "${TARGET_PROFILES[@]}"; do
    CLEAN_ARGS+=" --profile $pname"
  done
  echo "[dev-reload TIP] Clean back for Market testing: bash scripts/dev/dev-reload.sh --clean$CLEAN_ARGS"
fi
