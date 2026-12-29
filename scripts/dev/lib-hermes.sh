#!/usr/bin/env bash
# Shared shell helpers for Hermes Agent Monitor dev, install, test, and release scripts.
# Repo-only under scripts/dev/ (kept strictly outside any published plugin directory).

HERMES_HOME_DIR="${HERMES_HOME:-$HOME/.hermes}"
HERMES_AGENT_DIR="$HERMES_HOME_DIR/hermes-agent"

require_cmd() {
  local cmd="$1"
  local hint="${2:-}"
  if ! command -v "$cmd" >/dev/null 2>&1; then
    if [ -n "$hint" ]; then
      echo "ERROR: Required command '$cmd' not found on PATH ($hint)." >&2
    else
      echo "ERROR: Required command '$cmd' not found on PATH." >&2
    fi
    return 1
  fi
}

resolve_latest_executable() {
  local matches=()
  local p
  shopt -s nullglob
  for p in "$@"; do
    [ -x "$p" ] && matches+=("$p")
  done
  shopt -u nullglob
  if [ "${#matches[@]}" -eq 0 ]; then
    return 0
  fi
  printf '%s\n' "${matches[@]}" | sort -V | tail -n 1
}

resolve_hermes_python() {
  local py_bin
  py_bin="$(resolve_latest_executable "$HERMES_HOME_DIR"/tools/python-*/bin/python3)"
  if [ -z "$py_bin" ] || [ ! -x "$py_bin" ]; then
    py_bin="$(command -v python3 || true)"
  fi
  if [ -z "$py_bin" ] || [ ! -x "$py_bin" ]; then
    echo "ERROR: 'python3' executable not found (checked $HERMES_HOME_DIR/tools/python-* and PATH)." >&2
    return 1
  fi
  printf '%s\n' "$py_bin"
}

resolve_uv_bin() {
  local uv_bin
  uv_bin="$(resolve_latest_executable "$HERMES_HOME_DIR"/tools/uv-*/uv)"
  if [ -z "$uv_bin" ] || [ ! -x "$uv_bin" ]; then
    uv_bin="$(command -v uv || true)"
  fi
  if [ -n "$uv_bin" ] && [ -x "$uv_bin" ]; then
    printf '%s\n' "$uv_bin"
  fi
}

run_desktop_admission_lint() {
  local plugin_dir="$1"
  local py_bin="${2:-$(resolve_hermes_python)}"
  if [ ! -f "$HERMES_AGENT_DIR/hermes_cli/plugin_validate_desktop.py" ]; then
    echo "SKIP: plugin_validate_desktop.py not found"
    return 0
  fi
  "$py_bin" -I -B - "$plugin_dir" "$HERMES_AGENT_DIR" <<'PY'
import sys
from pathlib import Path

plugin_dir, hermes_root = Path(sys.argv[1]), sys.argv[2]
sys.path.insert(0, hermes_root)
from hermes_cli.plugin_validate_desktop import desktop_review_findings, desktop_surface_hits

errors = desktop_surface_hits(plugin_dir)
warnings = desktop_surface_hits(plugin_dir, desktop_review_findings)
if errors:
    print("ERROR: desktop admission lint failed:", errors, file=sys.stderr)
    sys.exit(1)
if warnings:
    print("WARN: desktop review cues:", warnings)
else:
    print("OK: desktop admission lint passed (0 errors, 0 review warnings)")
PY
}

reconcile_desktop_halves() {
  local py_bin="${1:-$(resolve_hermes_python)}"
  if [ ! -d "$HERMES_AGENT_DIR" ]; then
    echo "SKIP: $HERMES_AGENT_DIR not found"
    return 0
  fi
  "$py_bin" -I -B - "$HERMES_HOME_DIR" "$HERMES_AGENT_DIR" <<'PY'
import shutil
import sys
from pathlib import Path

hermes_root = Path(sys.argv[1])
sys.path.insert(0, sys.argv[2])
import hermes_bootstrap  # noqa: F401
from hermes_cli.desktop_plugin_halves import reconcile_desktop_halves_report

app_root = hermes_root / "desktop-plugins"
legacy_dir = app_root / "agent-monitor"
if legacy_dir.exists() and not legacy_dir.is_symlink() and not (legacy_dir / ".hermes-package.json").exists():
    shutil.rmtree(legacy_dir)

report = reconcile_desktop_halves_report(hermes_root, app_root)
marker = app_root / "agent-monitor" / ".hermes-package.json"
print(
    f"Reconciled desktop halves: touched={report.get('touched', [])}, "
    f"refused={report.get('refused', [])}, marker={marker.is_file()}"
)
PY
}

activate_single_profile() {
  local target_home="$1"
  local label="$2"
  local py_bin="$3"
  [ -e "$target_home/plugins/agent-monitor" ] || return 0
  HERMES_HOME="$target_home" "$py_bin" -I -B - "$HERMES_AGENT_DIR" "$label" <<'PY'
import sys

sys.path.insert(0, sys.argv[1])
label = sys.argv[2]
import hermes_bootstrap  # noqa: F401
from hermes_cli.plugins_activation import activate_plugin_now

res = activate_plugin_now("agent-monitor", in_process=False)
act = res.get("activation") or {}
live_apis = (act.get("live_now") or {}).get("dashboard_apis") or []
failed_apis = act.get("dashboard_api_failed") or []
backend_err = res.get("backend_error")
print(
    f"  [{label}] gateway_reloaded={res.get('gateway_reloaded')} "
    f"restart_required={res.get('restart_required')} "
    f"dashboard_apis={live_apis} failed={failed_apis}"
)
if backend_err:
    print(f"ERROR: [{label}] backend_error={backend_err}", file=sys.stderr)
if failed_apis:
    print(f"ERROR: [{label}] dashboard_api_failed={failed_apis}", file=sys.stderr)
if backend_err or failed_apis:
    sys.exit(1)
PY
}

activate_all_profiles() {
  local py_bin="${1:-$(resolve_hermes_python)}"
  if [ ! -d "$HERMES_AGENT_DIR" ]; then
    echo "SKIP: $HERMES_AGENT_DIR not found"
    return 0
  fi
  local rc=0
  activate_single_profile "$HERMES_HOME_DIR" "default" "$py_bin" || rc=1
  if [ -d "$HERMES_HOME_DIR/profiles" ]; then
    local pdir
    for pdir in "$HERMES_HOME_DIR/profiles"/*; do
      [ -d "$pdir" ] || continue
      activate_single_profile "$pdir" "$(basename "$pdir")" "$py_bin" || rc=1
    done
  fi
  return "$rc"
}

run_repo_pytest() {
  local project_dir="$1"
  shift
  local py_bin
  py_bin="$(resolve_hermes_python)"
  local uv_bin
  uv_bin="$(resolve_uv_bin)"
  if [ ! -d "$project_dir/tests" ]; then
    echo "ERROR: Test directory $project_dir/tests not found." >&2
    return 1
  fi
  local pytest_args=("$@")
  if [ "${#pytest_args[@]}" -eq 0 ]; then
    pytest_args=("-q" "$project_dir/tests")
  fi
  if [ -n "$uv_bin" ] && [ -x "$uv_bin" ]; then
    (
      cd "$project_dir" && \
      UV_CACHE_DIR="$HERMES_HOME_DIR/cache/uv" \
      "$uv_bin" run --no-project --python "$py_bin" --with pytest --with fastapi --with httpx --with pyyaml -- \
      env PYTHONPATH="$HERMES_AGENT_DIR${PYTHONPATH:+:$PYTHONPATH}" pytest "${pytest_args[@]}"
    )
  elif command -v pytest >/dev/null 2>&1; then
    (
      cd "$project_dir" && \
      PYTHONPATH="$HERMES_AGENT_DIR${PYTHONPATH:+:$PYTHONPATH}" pytest "${pytest_args[@]}"
    )
  else
    echo "ERROR: Neither Hermes uv nor pytest was found; cannot run Python test suite." >&2
    return 1
  fi
}
