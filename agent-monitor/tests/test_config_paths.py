"""Comprehensive unit tests for config.py and paths.py."""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import pytest

PLUGIN_DASHBOARD_DIR = Path(__file__).resolve().parent.parent / "dashboard"
if str(PLUGIN_DASHBOARD_DIR) not in sys.path:
    sys.path.insert(0, str(PLUGIN_DASHBOARD_DIR))

from agent_monitor_core.config import (
    DEFAULT_HIGH_RISK_PATTERNS,
    _normalize_bool,
    _parse_strict_int,
    load_effective_config,
    save_user_settings,
)
from agent_monitor_core.paths import (
    detect_active_profile_name,
    normalize_workspace,
    resolve_active_profile_home,
    resolve_data_dir,
    resolve_hermes_root,
    safe_float,
    safe_int,
    sanitize_session_title,
)


def test_save_user_settings_does_not_bake_env_or_hermes_defaults(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AGENT_MONITOR_APPROVAL_MODE", "block")
    updated = save_user_settings({"show_statusbar_chip": False}, data_dir=tmp_path)
    # Effective config reflects active ENV override
    assert updated["approval_mode"] == "block"
    assert updated["show_statusbar_chip"] is False

    # Persisted settings.json contains ONLY explicit user override, NOT ENV approval_mode
    persisted = json.loads((tmp_path / "settings.json").read_text(encoding="utf-8"))
    assert persisted == {"show_statusbar_chip": False}
    assert "approval_mode" not in persisted

    # Once ENV is unset, approval_mode reverts cleanly to default observe
    monkeypatch.delenv("AGENT_MONITOR_APPROVAL_MODE", raising=False)
    reloaded = load_effective_config(data_dir=tmp_path)
    assert reloaded["approval_mode"] == "observe"
    assert reloaded["show_statusbar_chip"] is False


def test_config_redos_and_empty_patterns_under_gate_block_rejected(tmp_path: Path) -> None:
    # All built-in default patterns pass validation
    saved = save_user_settings({"high_risk_patterns": list(DEFAULT_HIGH_RISK_PATTERNS)}, data_dir=tmp_path)
    assert len(saved["high_risk_patterns"]) == len(DEFAULT_HIGH_RISK_PATTERNS)

    # Catastrophic backtracking / nested quantifier patterns rejected
    for bad in ("(a+)+$", "(.*a){2,}", "(a|aa)+", "x" * 301, r".*.*.*.*.*.*.*"):
        with pytest.raises(ValueError):
            save_user_settings({"high_risk_patterns": [bad]}, data_dir=tmp_path)

    # Too many patterns (>64) rejected
    with pytest.raises(ValueError):
        save_user_settings({"high_risk_patterns": [f"cmd_{i}" for i in range(65)]}, data_dir=tmp_path)

    # Empty patterns rejected under gate and block
    for strict_mode in ("gate", "block"):
        with pytest.raises(ValueError, match="cannot be empty"):
            save_user_settings({"approval_mode": strict_mode, "high_risk_patterns": []}, data_dir=tmp_path)

    # Empty patterns allowed under observe, then switching to gate fails
    save_user_settings({"approval_mode": "observe", "high_risk_patterns": []}, data_dir=tmp_path)
    with pytest.raises(ValueError, match="cannot be empty"):
        save_user_settings({"approval_mode": "gate"}, data_dir=tmp_path)


def test_config_strict_int_bool_and_kebab_normalization(tmp_path: Path) -> None:
    assert _normalize_bool("", default=False) is False
    assert _normalize_bool("   ", default=True) is True
    assert _normalize_bool("false", default=True) is False
    assert _normalize_bool("true", default=False) is True

    assert _parse_strict_int(5000, "approval_timeout_ms", 2000, 26000) == 5000
    assert _parse_strict_int("5000", "approval_timeout_ms", 2000, 26000) == 5000
    with pytest.raises(ValueError):
        _parse_strict_int(2500.7, "approval_timeout_ms", 2000, 26000)
    with pytest.raises(ValueError):
        _parse_strict_int(True, "approval_timeout_ms", 2000, 26000)

    cfg = save_user_settings(
        {
            "ignored_workspaces": ["My_Scratch", "TestWorkspace", "my-scratch"],
            "project_aliases": {"My_Alias": "Canonical_Project"},
        },
        data_dir=tmp_path,
    )
    assert cfg["ignored_workspaces"] == ["my-scratch", "test-workspace"]
    assert cfg["project_aliases"] == {"myalias": "canonical-project"}


def test_paths_root_bigint_precedence_and_safe_title_regex(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    assert normalize_workspace("/root") == "~home"
    assert normalize_workspace("/home/alice") == "~home"
    assert normalize_workspace("/Users/bob") == "~home"

    # Large integers > 2**53 keep exact precision
    big = (1 << 60) + 12345
    assert safe_int(big) == big
    assert safe_int(str(big)) == big
    assert safe_int(True, 7) == 7
    assert safe_float(float("nan"), 1.5) == 1.5
    assert safe_float(float("inf"), 1.5) == 1.5

    # resolve_active_profile_home prefers context-local hermes_constants.get_hermes_home() over process HERMES_HOME
    import contextvars
    import types

    cv_home: contextvars.ContextVar[Path] = contextvars.ContextVar("test_hermes_home")
    fake_hc = types.ModuleType("hermes_constants")
    fake_hc.get_hermes_home = lambda: cv_home.get()  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "hermes_constants", fake_hc)

    launch_home = tmp_path / ".hermes"
    alpha_home = launch_home / "profiles" / "alpha"
    beta_home = launch_home / "profiles" / "beta"
    monkeypatch.setenv("HERMES_HOME", str(launch_home))
    monkeypatch.delenv("AGENT_MONITOR_DATA_DIR", raising=False)

    tok_a = cv_home.set(alpha_home)
    try:
        assert resolve_active_profile_home() == alpha_home
        assert detect_active_profile_name() == "alpha"
        assert resolve_data_dir() == alpha_home / "agent-monitor"
        assert resolve_hermes_root() == launch_home
    finally:
        cv_home.reset(tok_a)

    tok_b = cv_home.set(beta_home)
    try:
        assert resolve_active_profile_home() == beta_home
        assert detect_active_profile_name() == "beta"
        assert resolve_data_dir() == beta_home / "agent-monitor"
    finally:
        cv_home.reset(tok_b)
    monkeypatch.delitem(sys.modules, "hermes_constants", raising=False)

    # Fallback when running outside Hermes host process (HERMES_HOME env var)
    prof_home = tmp_path / ".hermes" / "profiles" / "work"
    monkeypatch.setenv("HERMES_HOME", str(prof_home))
    monkeypatch.delenv("AGENT_MONITOR_DATA_DIR", raising=False)
    assert resolve_active_profile_home() == prof_home
    assert detect_active_profile_name() == "work"
    assert resolve_hermes_root() == tmp_path / ".hermes"
    assert resolve_data_dir() == prof_home / "agent-monitor"

    # Default profile resolves to ~/.hermes/agent-monitor
    root_home = tmp_path / ".hermes"
    monkeypatch.setenv("HERMES_HOME", str(root_home))
    assert detect_active_profile_name() == "default"
    assert resolve_data_dir() == root_home / "agent-monitor"

    # include_all_profiles defaults to False and is opt-in per profile settings.json
    cfg_default = load_effective_config(data_dir=tmp_path / "p1")
    assert cfg_default["include_all_profiles"] is False
    cfg_optin = save_user_settings({"include_all_profiles": True}, data_dir=tmp_path / "p1")
    assert cfg_optin["include_all_profiles"] is True
    assert load_effective_config(data_dir=tmp_path / "p2")["include_all_profiles"] is False

    # resolve_data_dir honors AGENT_MONITOR_DATA_DIR over config.yaml data_dir
    env_dir = tmp_path / "env-dir"
    yaml_dir = tmp_path / "yaml-dir"
    monkeypatch.setenv("AGENT_MONITOR_DATA_DIR", str(env_dir))
    assert resolve_data_dir(str(yaml_dir)) == env_dir
    monkeypatch.delenv("AGENT_MONITOR_DATA_DIR", raising=False)
    assert resolve_data_dir(str(yaml_dir)) == yaml_dir

    # Mismatched tags are NOT stripped; matched system tags ARE stripped
    assert sanitize_session_title("<system>x</system> Real title") == "Real title"
    assert "secret" in sanitize_session_title("<system>secret</developer> Real title")

    # Pathological unclosed tags + long non-matching attachment strings stay linear-time (< 0.2s)
    t0 = time.monotonic()
    evil = "<system>" * 500 + ("a" * 3000)
    out = sanitize_session_title(evil)
    assert (time.monotonic() - t0) < 0.2
    assert len(out) <= 100


def test_events_throttle_does_not_burn_window_on_failure(monkeypatch: pytest.MonkeyPatch) -> None:
    import types
    from agent_monitor_core import events

    events.reset_throttle_state()
    calls: list[tuple] = []
    fake_mod = types.ModuleType("hermes_cli.plugin_events")

    def _flaky(pid: str, evt: str, payload: dict) -> None:
        calls.append((pid, evt, payload))
        if len(calls) == 1:
            raise RuntimeError("transient bus failure")

    fake_mod.broadcast_plugin_event = _flaky
    monkeypatch.setitem(sys.modules, "hermes_cli.plugin_events", fake_mod)
    try:
        assert events.emit_plugin_event("telemetry.updated", {"n": 1}, min_interval_sec=10.0) is False
        assert events.emit_plugin_event("telemetry.updated", {"n": 2}, min_interval_sec=10.0) is True
        assert events.emit_plugin_event("telemetry.updated", {"n": 3}, min_interval_sec=10.0) is False
        # Immediate events bypass throttling
        assert events.emit_plugin_event("approval.pending", {"id": "a1"}, min_interval_sec=10.0) is True
    finally:
        events.reset_throttle_state()
