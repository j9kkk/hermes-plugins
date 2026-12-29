#!/usr/bin/env bash
# One-command validation, deterministic bundle build, UI & Python test gates,
# Hermes desktop-half reconciliation, zero-restart activation, spec/catalog
# validation, and optional git commit & push for agent-monitor inside hermes-plugins.
#
# Usage:
#   bash scripts/dev/release-plugin.sh                        # validate, test, reconcile locally
#   bash scripts/dev/release-plugin.sh --push "fix: ..."      # also git commit & push agent-monitor/
#   bash scripts/dev/release-plugin.sh --skip-tests           # bypass pytest & UI test suites (emergency use only)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
PLUGIN_DIR="$REPO_ROOT/agent-monitor"
DESKTOP_SRC="$PLUGIN_DIR/desktop/plugin.js"
WEB_DIST="$PLUGIN_DIR/dashboard/dist/index.js"

# shellcheck source=scripts/dev/lib-hermes.sh
source "$SCRIPT_DIR/lib-hermes.sh"

usage() {
  cat <<'EOF'
Usage: bash scripts/dev/release-plugin.sh [options]

Options:
  --push <message>   Commit agent-monitor/ changes in hermes-plugins and git push
  --skip-tests       Skip running pytest & JS UI test suites (not recommended)
  -h, --help         Show this help message
EOF
}

DO_PUSH=0
SKIP_TESTS=0
COMMIT_MSG=""

while [ "$#" -gt 0 ]; do
  case "$1" in
    --push)
      DO_PUSH=1
      if [ "$#" -lt 2 ] || [ -z "${2:-}" ] || [[ "${2:-}" == --* ]]; then
        echo "ERROR: --push requires a non-empty commit message." >&2
        usage >&2
        exit 1
      fi
      COMMIT_MSG="$2"
      shift 2
      ;;
    --skip-tests)
      SKIP_TESTS=1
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

require_cmd node ">=18 required to build UI bundles and run UI tests"
HERMES_PY_BIN="$(resolve_hermes_python)"

echo "[1/6] Building Desktop ESM, Web Dashboard IIFE & dashboard/_build_meta.py..."
node "$PLUGIN_DIR/scripts/build-ui.mjs"

echo "[2/6] Running Hermes official desktop surface admission lint..."
run_desktop_admission_lint "$PLUGIN_DIR" "$HERMES_PY_BIN"

echo "[3/6] Verifying generated Desktop & Web bundles & Python syntax..."
node --check "$DESKTOP_SRC"
node --check "$WEB_DIST"
"$HERMES_PY_BIN" -I -B -m compileall -q "$PLUGIN_DIR"

echo "[4/6] Running Python pytest & zero-dependency JS UI test suites..."
if [ "$SKIP_TESTS" = "1" ]; then
  echo "WARN: --skip-tests passed; skipping pytest and UI test suites."
else
  run_repo_pytest "$PLUGIN_DIR"
  node --test "$PLUGIN_DIR"/tests/ui/*.test.mjs
fi

echo "[5/6] Reconciling local Hermes plugin & Desktop half (zero-restart activation)..."
reconcile_desktop_halves "$HERMES_PY_BIN"
activate_all_profiles "$HERMES_PY_BIN"

echo "[6/6] Running plugin spec check, Hermes validator & optional push..."
if [ -f "$REPO_ROOT/scripts/check-plugin-spec.py" ]; then
  if [ -d "$HERMES_AGENT_DIR" ]; then
    "$HERMES_PY_BIN" -I -B -c 'import runpy, sys; sys.path.insert(0, sys.argv[1]); import hermes_bootstrap; sys.argv = sys.argv[2:]; runpy.run_path(sys.argv[0], run_name="__main__")' "$HERMES_AGENT_DIR" "$REPO_ROOT/scripts/check-plugin-spec.py" agent-monitor
  else
    "$HERMES_PY_BIN" "$REPO_ROOT/scripts/check-plugin-spec.py" agent-monitor
  fi
fi
if command -v hermes >/dev/null 2>&1; then
  hermes plugins validate "$PLUGIN_DIR"
fi

if [ "$DO_PUSH" = "1" ]; then
  OUTSIDE_DIRTY="$(git -C "$REPO_ROOT" status --porcelain -- . ':(exclude)agent-monitor' ':(exclude)agent-monitor/*')"
  if [ -n "$OUTSIDE_DIRTY" ]; then
    echo "ERROR: Refusing to --push: $REPO_ROOT has uncommitted changes outside agent-monitor/:" >&2
    printf '%s\n' "$OUTSIDE_DIRTY" >&2
    exit 1
  fi
  git -C "$REPO_ROOT" status -s
  git -C "$REPO_ROOT" add agent-monitor
  if git -C "$REPO_ROOT" diff --cached --quiet; then
    echo "No changes to commit in $REPO_ROOT"
  else
    git -C "$REPO_ROOT" commit -m "$COMMIT_MSG"
    git -C "$REPO_ROOT" push
    echo "Tip: generate pinned catalog entry for official Hermes Market PR with:"
    echo "  python3 $REPO_ROOT/scripts/gen-catalog-entry.py agent-monitor --out /tmp/agent-monitor.yaml"
    echo "Note: only create a git tag and GitHub Release AFTER the official catalog PR is merged."
  fi
else
  echo "Ready in $REPO_ROOT (pass --push \"msg\" to commit & push agent-monitor/):"
  git -C "$REPO_ROOT" status -s
fi
