#!/usr/bin/env bash
# Single-source-of-truth Python pytest runner for Hermes Agent Monitor.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
PLUGIN_DIR="$REPO_ROOT/agent-monitor"

# shellcheck source=scripts/dev/lib-hermes.sh
source "$SCRIPT_DIR/lib-hermes.sh"

run_repo_pytest "$PLUGIN_DIR" "$@"
