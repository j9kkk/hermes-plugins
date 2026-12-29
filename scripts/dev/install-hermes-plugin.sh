#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
PLUGIN_SRC="$REPO_ROOT/agent-monitor"

# shellcheck source=scripts/dev/lib-hermes.sh
source "$SCRIPT_DIR/lib-hermes.sh"

HERMES_PY_BIN="$(resolve_hermes_python)"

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

install_into_dir() {
  local target_home="$1"
  local profile_label="$2"
  local dst="$target_home/plugins/agent-monitor"

  mkdir -p "$target_home/plugins"
  if [ -L "$dst" ] || [ -d "$dst" ]; then
    rm -rf "$dst"
  fi
  ln -s "$PLUGIN_SRC" "$dst"
  echo "[agent-monitor] Linked ($profile_label): $dst -> $PLUGIN_SRC"

  if command -v hermes >/dev/null 2>&1; then
    enable_on_profile "$profile_label"
    echo "[agent-monitor] Enabled on profile: $profile_label"
  fi
}

install_into_dir "$HERMES_HOME_DIR" "default"

if [ -d "$HERMES_HOME_DIR/profiles" ]; then
  for pdir in "$HERMES_HOME_DIR/profiles"/*; do
    [ -d "$pdir" ] || continue
    pname="$(basename "$pdir")"
    install_into_dir "$pdir" "$pname"
  done
fi

reconcile_desktop_halves "$HERMES_PY_BIN"
activate_all_profiles "$HERMES_PY_BIN"

echo "[agent-monitor] Done installing & hot-activating across default + all Hermes profiles (no Gateway restart required)."
