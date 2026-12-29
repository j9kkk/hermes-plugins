#!/usr/bin/env bash
# Zero-restart local development build & hot-reload helper for Hermes Agent Monitor.
# Builds Desktop/Web UI + _build_meta.py, validates syntax & desktop admission rules,
# clears stale __pycache__, reconciles desktop halves with .hermes-package.json,
# and invokes Hermes's native activate_plugin_now(in_process=False) across all enabled profiles.
# Never restarts hermes-gateway.service or hermes-dashboard.service.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
PLUGIN_SRC="$REPO_ROOT/agent-monitor"

# shellcheck source=scripts/dev/lib-hermes.sh
source "$SCRIPT_DIR/lib-hermes.sh"

require_cmd node ">=18 required to build UI bundles"
HERMES_PY_BIN="$(resolve_hermes_python)"

echo "[dev-reload 1/5] Building deterministic UI bundles & dashboard/_build_meta.py..."
node "$PLUGIN_SRC/scripts/build-ui.mjs"

echo "[dev-reload 2/5] Running Python syntax & Hermes desktop admission checks..."
"$HERMES_PY_BIN" -I -B -m compileall -q "$PLUGIN_SRC"
run_desktop_admission_lint "$PLUGIN_SRC" "$HERMES_PY_BIN"

echo "[dev-reload 3/5] Clearing stale __pycache__ & ensuring dev symlinks..."
find "$PLUGIN_SRC" -type d -name "__pycache__" -exec rm -rf {} + 2>/dev/null || true

ensure_link() {
  local target_home="$1"
  local dst="$target_home/plugins/agent-monitor"
  mkdir -p "$target_home/plugins"
  if [ -L "$dst" ]; then
    local cur
    cur="$(readlink -f "$dst" || true)"
    if [ "$cur" = "$(readlink -f "$PLUGIN_SRC")" ]; then
      return 0
    fi
    rm -f "$dst"
  elif [ -d "$dst" ]; then
    rm -rf "$dst"
  fi
  ln -s "$PLUGIN_SRC" "$dst"
}

ensure_link "$HERMES_HOME_DIR"
if [ -d "$HERMES_HOME_DIR/profiles" ]; then
  for pdir in "$HERMES_HOME_DIR/profiles"/*; do
    [ -d "$pdir" ] || continue
    ensure_link "$pdir"
  done
fi

echo "[dev-reload 4/5] Reconciling local desktop half (.hermes-package.json)..."
reconcile_desktop_halves "$HERMES_PY_BIN"

echo "[dev-reload 5/5] Triggering zero-restart hot-activation across profiles..."
activate_all_profiles "$HERMES_PY_BIN"

"$HERMES_PY_BIN" -I -B - "$PLUGIN_SRC" "$HERMES_AGENT_DIR" <<'PY'
import importlib.util
import sys
from pathlib import Path

pdir = Path(sys.argv[1])
if Path(sys.argv[2]).is_dir():
    sys.path.insert(0, sys.argv[2])
    import hermes_bootstrap  # noqa: F401
spec = importlib.util.spec_from_file_location("hermes_dashboard_plugin_dev_summary", pdir / "dashboard/plugin_api.py")
mod = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = mod
spec.loader.exec_module(mod)
print(
    f"[dev-reload DONE] v{mod._EFFECTIVE_PLUGIN_VERSION} · "
    f"DESKTOP_UI={mod.SERVER_DESKTOP_UI_BUILD} · WEB_UI={mod.SERVER_WEB_UI_BUILD} · BACKEND={mod.BACKEND_BUILD}"
)
PY
echo "[dev-reload TIP] On remote Windows Hermes Desktop, run: pwsh scripts/dev/dev-sync-windows.ps1 -RemoteHost <user@host> -Watch"
