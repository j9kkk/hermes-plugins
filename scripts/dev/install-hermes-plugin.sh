#!/usr/bin/env bash
# Local real-directory installer & enabler for Hermes Agent Monitor.
# Copies runtime files into ~/.hermes[/profiles/<name>]/plugins/agent-monitor
# (never external symlinks, so Hermes Market uninstall/update and dashboard
# hot-remounting always stay compatible).
#
# Usage:
#   bash scripts/dev/install-hermes-plugin.sh                  # install & enable on default profile
#   bash scripts/dev/install-hermes-plugin.sh --profile dev    # install & enable only on profile 'dev'
#   bash scripts/dev/install-hermes-plugin.sh --all-profiles   # install & enable on default + all profiles
#   bash scripts/dev/install-hermes-plugin.sh --uninstall      # cleanly uninstall from default (or --profile / --all-profiles)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
PLUGIN_SRC="$REPO_ROOT/agent-monitor"

# shellcheck source=scripts/dev/lib-hermes.sh
source "$SCRIPT_DIR/lib-hermes.sh"

usage() {
  cat <<'EOF'
Usage: bash scripts/dev/install-hermes-plugin.sh [options]

Options:
  --profile <name>   Target a specific Hermes profile (e.g. dev, default). Repeatable.
                     Default when omitted: default
  --all-profiles     Target default plus every profile under ~/.hermes/profiles/*
  --uninstall        Cleanly remove agent-monitor from targeted profile(s)
  -h, --help         Show this help message
EOF
}

TARGET_PROFILES=()
ALL_PROFILES=0
DO_UNINSTALL=0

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
    --uninstall)
      DO_UNINSTALL=1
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

TARGET_HOMES=()
INCLUDES_DEFAULT=0
for pname in "${TARGET_PROFILES[@]}"; do
  phome="$(resolve_profile_home "$pname")"
  TARGET_HOMES+=("$phome")
  if [ "$pname" = "default" ]; then
    INCLUDES_DEFAULT=1
  fi
done

if [ "$DO_UNINSTALL" = "1" ]; then
  echo "[agent-monitor] Uninstalling from profile(s): ${TARGET_PROFILES[*]}"
  for i in "${!TARGET_PROFILES[@]}"; do
    remove_plugin_from_profile "${TARGET_HOMES[$i]}" "${TARGET_PROFILES[$i]}" "$HERMES_PY_BIN"
  done
  if [ "$INCLUDES_DEFAULT" = "1" ]; then
    reconcile_desktop_halves "$HERMES_PY_BIN"
  fi
  echo "[agent-monitor] Uninstall complete."
  exit 0
fi

if command -v node >/dev/null 2>&1 && [ -f "$PLUGIN_SRC/scripts/build-ui.mjs" ]; then
  echo "[agent-monitor] Building Desktop & Web UI bundles from ui-src/*.js..."
  node "$PLUGIN_SRC/scripts/build-ui.mjs"
fi

enable_on_profile() {
  local profile_label="$1"
  local out
  if [ "$profile_label" = "default" ]; then
    if ! out="$(hermes plugins enable agent-monitor 2>&1)"; then
      if printf '%s' "$out" | grep -qi "already enabled"; then
        return 0
      fi
      echo "ERROR: Failed to enable agent-monitor on profile '$profile_label': $out" >&2
      return 1
    fi
  else
    if ! out="$(hermes --profile "$profile_label" plugins enable agent-monitor 2>&1)"; then
      if printf '%s' "$out" | grep -qi "already enabled"; then
        return 0
      fi
      echo "ERROR: Failed to enable agent-monitor on profile '$profile_label': $out" >&2
      return 1
    fi
  fi
}

for i in "${!TARGET_PROFILES[@]}"; do
  pname="${TARGET_PROFILES[$i]}"
  phome="${TARGET_HOMES[$i]}"
  sync_plugin_dir "$PLUGIN_SRC" "$phome/plugins/agent-monitor" "$HERMES_PY_BIN"
  if command -v hermes >/dev/null 2>&1; then
    enable_on_profile "$pname"
    echo "[agent-monitor] Enabled on profile: $pname"
  fi
done

if [ "$INCLUDES_DEFAULT" = "1" ]; then
  reconcile_desktop_halves "$HERMES_PY_BIN"
fi

if [ -d "$HERMES_AGENT_DIR" ]; then
  for i in "${!TARGET_PROFILES[@]}"; do
    activate_single_profile "${TARGET_HOMES[$i]}" "${TARGET_PROFILES[$i]}" "$HERMES_PY_BIN"
  done
fi

echo "[agent-monitor] Done installing & hot-activating on profile(s): ${TARGET_PROFILES[*]} (real directory copy; Market-compatible, no Gateway restart required)."
