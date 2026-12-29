"""Comprehensive unit tests for plugin lifecycle hooks (__init__.py)."""
from __future__ import annotations

import importlib.util
import queue
import sys
import time
from pathlib import Path
from typing import Any

import pytest

PLUGIN_DIR = Path(__file__).resolve().parent.parent
PLUGIN_DASHBOARD_DIR = PLUGIN_DIR / "dashboard"
if str(PLUGIN_DASHBOARD_DIR) not in sys.path:
    sys.path.insert(0, str(PLUGIN_DASHBOARD_DIR))

from agent_monitor_core.config import save_user_settings


def _load_hooks_module(mod_name: str = "agent_monitor_hooks_under_test") -> Any:
    spec = importlib.util.spec_from_file_location(mod_name, PLUGIN_DIR / "__init__.py")
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    sys.modules[mod_name] = mod
    spec.loader.exec_module(mod)
    return mod


@pytest.fixture()
def hooks_mod(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Any:
    monkeypatch.setenv("AGENT_MONITOR_DATA_DIR", str(tmp_path))
    monkeypatch.delenv("AGENT_MONITOR_APPROVAL_MODE", raising=False)
    mod = _load_hooks_module(f"am_hooks_{tmp_path.name}")
    registered: dict[str, Any] = {}
    unload_cbs: list[Any] = []

    class _FakeCtx:
        def register_hook(self, name: str, fn: Any) -> None:
            registered[name] = fn

        def on_unload(self, cb: Any) -> None:
            unload_cbs.append(cb)

        def get_config(self, key: str, default: Any = None) -> Any:
            return default

    mod.register(_FakeCtx())
    assert set(registered.keys()) == set(mod.HOOKS.keys())
    assert len(unload_cbs) == 1
    try:
        yield mod
    finally:
        mod._teardown()
        sys.modules.pop(mod.__name__, None)
        sys.modules.pop(f"{mod.__name__}_core", None)


def test_approval_choice_classification_negation_safety(hooks_mod: Any) -> None:
    for pos in ("allow", "allow_once", "allow-session", "approve", "APPROVED", "yes", "once", "always", "session"):
        assert hooks_mod._classify_approval_choice(pos) is True, pos
    for neg in (
        "",
        "deny",
        "denied",
        "disallow",
        "disallowed",
        "deny_session",
        "reject_once",
        "unapproved",
        "block",
        "cancel",
        "no",
        "refuse",
        "allow_no",
        "unknown_token",
    ):
        assert hooks_mod._classify_approval_choice(neg) is False, neg


def test_extract_shell_command_and_tool_result_heuristics(hooks_mod: Any) -> None:
    assert hooks_mod._extract_shell_command("process_manage", {"argv": ["rm", "-rf", "/tmp/foo"]}) == "rm -rf /tmp/foo"
    assert hooks_mod._extract_shell_command("bash", {"cmd": ["git", "push", "--force"]}) == "git push --force"
    assert hooks_mod._extract_shell_command("read_file", {"command": "rm -rf /"}) is None

    assert hooks_mod._is_tool_result_ok({"ok": False}) is False
    assert hooks_mod._is_tool_result_ok({"is_error": True}) is False
    assert hooks_mod._is_tool_result_ok({"error": "boom"}) is False
    assert hooks_mod._is_tool_result_ok({"ok": True, "error": ""}) is True
    assert hooks_mod._is_tool_result_ok("Error: command failed") is False
    assert hooks_mod._is_tool_result_ok("Traceback (most recent call last):\n...") is False
    assert hooks_mod._is_tool_result_ok("Errors were resolved successfully.") is True


def test_extract_tokens_avoids_reasoning_double_count(hooks_mod: Any) -> None:
    # Hermes canonical payload without explicit total_tokens: output_tokens already includes reasoning_tokens
    tok_canonical = hooks_mod._extract_tokens({
        "input_tokens": 1000,
        "output_tokens": 500,
        "cache_read_tokens": 200,
        "cache_write_tokens": 50,
        "reasoning_tokens": 300,
    })
    assert tok_canonical["total"] == 1750
    assert tok_canonical["reasoning"] == 300

    # Provider whose output_tokens (500) already includes reasoning_tokens (300), total_tokens = 1500
    tok = hooks_mod._extract_tokens({
        "input_tokens": 1000,
        "output_tokens": 500,
        "reasoning_tokens": 300,
        "total_tokens": 1500,
    })
    assert tok["total"] == 1500

    # Legacy provider whose output_tokens excludes reasoning_tokens (explicit total = 1800)
    tok2 = hooks_mod._extract_tokens({
        "input_tokens": 1000,
        "output_tokens": 500,
        "reasoning_tokens": 300,
        "total_tokens": 1800,
    })
    assert tok2["total"] == 1800

    # Total-only fallback payload
    tok_fb = hooks_mod._extract_tokens({"total_tokens": 900})
    assert tok_fb["total"] == 900


def test_pre_tool_call_observe_and_block_modes(hooks_mod: Any, tmp_path: Path) -> None:
    # Default observe mode: allows high-risk command (returns None)
    assert hooks_mod._pre_tool_call(tool_name="bash", args={"command": "rm -rf /tmp/test"}, session_id="s1") is None

    # Switch to block mode via settings.json — mtime-aware _load_config picks it up immediately (< 3s TTL!)
    save_user_settings({"approval_mode": "block"}, data_dir=tmp_path)
    res = hooks_mod._pre_tool_call(tool_name="bash", args={"command": "rm -rf /tmp/test"}, session_id="s1")
    assert isinstance(res, dict) and res["action"] == "block"

    # Cross-line script with 'rm' in comment and '-r'/'-f' on different lines must NOT false-positive
    safe_script = "# rm old cache\ngrep -r foo .\ntail -f app.log"
    assert hooks_mod._pre_tool_call(tool_name="execute_code", args={"script": safe_script}, session_id="s1") is None


def test_post_tool_call_read_vs_write_classification(hooks_mod: Any) -> None:
    hooks_mod._post_tool_call(tool_name="list_dir", args={}, duration_ms=12, session_id="s-rw", result="ok")
    hooks_mod._post_tool_call(tool_name="glob_files", args={}, duration_ms=15, session_id="s-rw", result="ok")
    hooks_mod._post_tool_call(tool_name="write_file", args={}, duration_ms=20, session_id="s-rw", result="ok")
    if hooks_mod._worker_queue is not None:
        hooks_mod._worker_queue.join()
    with hooks_mod._use_runtime_store() as rt:
        rows = rt.conn.execute("SELECT action, message FROM traces WHERE session_id = 's-rw'").fetchall()
        by_msg = {r["message"]: r["action"] for r in rows}
        assert any("list_dir" in m and a == "read" for m, a in by_msg.items())
        assert any("glob_files" in m and a == "read" for m, a in by_msg.items())
        assert any("write_file" in m and a == "write" for m, a in by_msg.items())


def test_gate_mode_honors_boundary_operator_deny_and_fails_safe_on_db_error(
    hooks_mod: Any, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    save_user_settings(
        {"approval_mode": "gate", "on_timeout": "allow", "approval_timeout_ms": 2000},
        data_dir=tmp_path,
    )

    # Case 1: wait_for_approval times out, but operator denied right at the boundary before expire_approval ran
    def _timeout_after_late_deny(self: Any, task_id: str, timeout_ms: int = 2000, poll_interval: float = 0.2) -> dict[str, Any]:
        self.decide_approval(task_id, "deny", "late operator deny")
        return {"taskId": task_id, "decision": "timeout", "resolvedAt": int(time.time() * 1000)}

    monkeypatch.setattr(hooks_mod.RuntimeStateStore, "wait_for_approval", _timeout_after_late_deny)
    res_deny = hooks_mod._pre_tool_call(tool_name="bash", args={"command": "rm -rf /tmp/boundary"}, session_id="s-gate")
    assert isinstance(res_deny, dict) and res_deny["action"] == "block"

    # Case 2: wait_for_approval raises DB exception under on_timeout=allow -> MUST fail safe (escalate with full preview + exact rule_key, NEVER allow!)
    def _boom_wait(self: Any, task_id: str, timeout_ms: int = 2000, poll_interval: float = 0.2) -> dict[str, Any]:
        raise RuntimeError("sqlite busy")

    monkeypatch.setattr(hooks_mod.RuntimeStateStore, "wait_for_approval", _boom_wait)
    dberr_cmd = "echo '" + ("wait-error-prefix-" * 7) + "'\nrm -rf /tmp/dberr-tail"
    res_err = hooks_mod._pre_tool_call(tool_name="bash", args={"command": dberr_cmd}, session_id="s-gate")
    assert isinstance(res_err, dict) and res_err["action"] == "approve"
    assert dberr_cmd in res_err["message"]
    assert res_err.get("rule_key") == hooks_mod._exact_action_rule_key("bash", dberr_cmd)

    # Case 3: Genuine timeout with on_timeout=allow records sandbox audit log
    def _pure_timeout(self: Any, task_id: str, timeout_ms: int = 2000, poll_interval: float = 0.2) -> dict[str, Any]:
        return {"taskId": task_id, "decision": "timeout", "resolvedAt": int(time.time() * 1000)}

    monkeypatch.setattr(hooks_mod.RuntimeStateStore, "wait_for_approval", _pure_timeout)
    res_allow = hooks_mod._pre_tool_call(tool_name="bash", args={"command": "rm -rf /tmp/oktimeout"}, session_id="s-gate")
    assert res_allow is None
    # Drain background queue and verify sandbox audit row exists
    if hooks_mod._worker_queue is not None:
        hooks_mod._worker_queue.join()
    with hooks_mod._use_runtime_store() as rt:
        rows = rt.conn.execute("SELECT reason FROM sandbox_logs WHERE command LIKE '%oktimeout%'").fetchall()
        assert len(rows) >= 1 and "timed out" in rows[0]["reason"].lower()


def test_native_approval_session_isolation_and_sync_commit_before_broadcast(
    hooks_mod: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    observed_status_at_broadcast: list[str] = []

    def _spy_broadcast(event: str, payload: Any = None, *, force: bool = False) -> None:
        if event == "approval.decided" and isinstance(payload, dict) and payload.get("taskId"):
            with hooks_mod._use_runtime_store() as rt:
                row = rt.conn.execute("SELECT status FROM approvals WHERE id = ?", (payload["taskId"],)).fetchone()
                observed_status_at_broadcast.append(row["status"] if row else "MISSING")

    monkeypatch.setattr(hooks_mod, "_broadcast_event", _spy_broadcast)

    # Two concurrent sessions trigger the exact same pattern_key
    hooks_mod._pre_approval_request(command="rm -rf /a", pattern_key="rm_rf", session_id="sess-A")
    hooks_mod._pre_approval_request(command="rm -rf /b", pattern_key="rm_rf", session_id="sess-B")

    # Native mirrors MUST be marked kind='native_mirror' and refuse dashboard decide_approval()
    with hooks_mod._use_runtime_store() as rt:
        mirror_rows = rt.conn.execute("SELECT id, kind, command FROM approvals ORDER BY session_id").fetchall()
        assert len(mirror_rows) == 2
        assert all(r["kind"] == "native_mirror" for r in mirror_rows)
        refused = rt.decide_approval(mirror_rows[0]["id"], "approve")
        assert refused is not None and refused.get("readOnlyMirror") is True

    # Resolve only sess-A with deny_session (must classify as DENY and NOT resolve sess-B)
    hooks_mod._post_approval_response(command="rm -rf /a", pattern_key="rm_rf", session_id="sess-A", choice="deny_session")
    assert observed_status_at_broadcast == ["LOCK"], "Decision must be committed to runtime.db BEFORE broadcast"

    with hooks_mod._use_runtime_store() as rt:
        rows = {r["session_id"]: r["status"] for r in rt.conn.execute("SELECT session_id, status FROM approvals").fetchall()}
        assert rows["sess-A"] == "LOCK"
        assert rows["sess-B"] == "ASK"


def test_gate_mode_stores_exact_command_and_declines_unpreviewable_or_invalid_inputs(
    hooks_mod: Any, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import re

    save_user_settings({"approval_mode": "gate", "on_timeout": "escalate", "approval_timeout_ms": 2000}, data_dir=tmp_path)

    # 1. Multi-line >120-char command with destructive tail must be stored 100% verbatim in approvals.command
    long_cmd = "echo '" + ("harmless-prefix-" * 8) + "'\nrm -rf /tmp/exact-tail-check"
    captured_cmds: list[str] = []

    def _capture_and_approve(self: Any, task_id: str, timeout_ms: int = 2000, poll_interval: float = 0.2) -> dict[str, Any]:
        row = self.conn.execute("SELECT kind, command FROM approvals WHERE id = ?", (task_id,)).fetchone()
        assert row is not None and row["kind"] == "gate"
        captured_cmds.append(row["command"])
        return {"taskId": task_id, "decision": "approve", "resolvedAt": int(time.time() * 1000)}

    monkeypatch.setattr(hooks_mod.RuntimeStateStore, "wait_for_approval", _capture_and_approve)
    res_ok = hooks_mod._pre_tool_call(tool_name="bash", args={"command": long_cmd}, session_id="s-exact")
    assert res_ok is None
    assert captured_cmds == [long_cmd]

    # 2. Timeout escalation MUST include the complete verbatim command + command-specific SHA-256 rule_key (never abbreviated!)
    def _pure_timeout(self: Any, task_id: str, timeout_ms: int = 2000, poll_interval: float = 0.2) -> dict[str, Any]:
        return {"taskId": task_id, "decision": "timeout", "resolvedAt": int(time.time() * 1000)}

    monkeypatch.setattr(hooks_mod.RuntimeStateStore, "wait_for_approval", _pure_timeout)
    res_timeout_a = hooks_mod._pre_tool_call(tool_name="bash", args={"command": long_cmd}, session_id="s-timeout")
    assert isinstance(res_timeout_a, dict) and res_timeout_a["action"] == "approve"
    assert long_cmd in res_timeout_a["message"]
    assert "…" not in res_timeout_a["message"]
    rk_a = res_timeout_a.get("rule_key", "")
    assert re.fullmatch(r"agent-monitor:bash:[0-9a-f]{24}", rk_a)

    # Distinct command or distinct workdir MUST produce distinct rule_keys; same (tool, cmd) is deterministic
    other_cmd = long_cmd + " --extra"
    res_timeout_b = hooks_mod._pre_tool_call(tool_name="bash", args={"command": other_cmd}, session_id="s-timeout")
    assert isinstance(res_timeout_b, dict) and res_timeout_b["action"] == "approve"
    assert other_cmd in res_timeout_b["message"]
    assert res_timeout_b["rule_key"] != rk_a

    res_timeout_wd = hooks_mod._pre_tool_call(
        tool_name="bash",
        args={"command": long_cmd, "workdir": "/srv/prod"},
        session_id="s-timeout",
    )
    assert isinstance(res_timeout_wd, dict) and res_timeout_wd["action"] == "approve"
    assert long_cmd in res_timeout_wd["message"]
    assert "/srv/prod" in res_timeout_wd["message"]
    assert res_timeout_wd["rule_key"] != rk_a

    # 3. Store-unavailable fallback MUST ALSO show full verbatim preview + exact rule_key
    orig_write = hooks_mod._write_runtime
    monkeypatch.setattr(hooks_mod, "_write_runtime", lambda *a, **kw: None)
    try:
        res_unavail = hooks_mod._pre_tool_call(tool_name="terminal", args={"command": long_cmd}, session_id="s-unavail")
    finally:
        monkeypatch.setattr(hooks_mod, "_write_runtime", orig_write)
    assert isinstance(res_unavail, dict) and res_unavail["action"] == "approve"
    assert long_cmd in res_unavail["message"]
    assert re.fullmatch(r"agent-monitor:terminal:[0-9a-f]{24}", res_unavail.get("rule_key", ""))
    assert res_unavail["rule_key"] != rk_a

    # 4. Oversized (>16384 chars) and control/CR/C1/bidi/zero-width commands MUST decline fail-closed (action == "block")
    huge_cmd = ("echo safe && " * 1500) + "rm -rf /tmp/huge"
    unpreviewable_cmds = [
        huge_cmd,
        "echo hi\x1b[2J && rm -rf /tmp/spoof",
        "echo safe\rrm -rf /tmp/cr-spoof",
        "\rrm -rf /tmp/leading-cr",
        "echo hi\x9b2J && rm -rf /tmp/c1-csi",
        "echo \u202e && rm -rf /tmp/bidi",
        "echo \u200b && rm -rf /tmp/zwsp",
    ]
    for bad_cmd in unpreviewable_cmds:
        res_bad = hooks_mod._pre_tool_call(tool_name="bash", args={"command": bad_cmd}, session_id="s-bad")
        assert isinstance(res_bad, dict) and res_bad["action"] == "block", f"Expected block for {bad_cmd!r}, got {res_bad!r}"
        assert "rule_key" not in res_bad

    # 5. Malformed / invalid shell inputs MUST decline fail-closed in gate mode (never bypass or drop argv elements!)
    invalid_inputs: list[tuple[str, Any]] = [
        ("bash", {"command": ""}),
        ("bash", {"command": "   \t\n "}),
        ("bash", {"command": None}),
        ("bash", {"command": {"nested": "rm -rf /"}}),
        ("bash", {"command": 12345}),
        ("bash", {"command": True}),
        ("bash", {"command": "echo hi\x00 && rm -rf /"}),
        ("bash", {"argv": ["rm", "-rf", {"bad": 1}]}),
        ("bash", {"argv": [True, "/tmp/x"]}),
        ("bash", {"argv": []}),
        ("bash", {}),
        ("bash", "rm -rf /"),
        ("bash", {"command": "rm -rf /tmp/wd", "workdir": "\x1b[2J/tmp"}),
        ("bash", {"command": "rm -rf /tmp/wd", "cwd": {"bad": 1}}),
    ]
    for tool, bad_args in invalid_inputs:
        res_inv = hooks_mod._pre_tool_call(tool_name=tool, args=bad_args, session_id="s-inv")
        assert isinstance(res_inv, dict) and res_inv["action"] == "block", (
            f"Expected block for {tool}({bad_args!r}), got {res_inv!r}"
        )

    # Non-command process_manage action remains allowed (not falsely treated as invalid command)
    assert hooks_mod._pre_tool_call(tool_name="process_manage", args={"action": "list"}, session_id="s-pm") is None

    # Direct fallback helper MUST decline empty/None/oversized/control inputs fail-closed
    for empty_or_bad in ("", "   ", None, huge_cmd, "echo \x1b[31mred"):
        fb = hooks_mod._build_native_approval_fallback("bash", empty_or_bad, "Fallback test.")
        assert fb["action"] == "block" and "rule_key" not in fb


def test_queue_overflow_and_clean_teardown_without_db_storm(hooks_mod: Any) -> None:
    # Fill queue past maxsize and confirm _emit never raises queue.Full
    for i in range(600):
        hooks_mod._emit("trace", {"agent": "hermes:default", "workspace": "w", "action": "plan", "message": f"m{i}"})
    assert not hasattr(hooks_mod, "_get_runtime_store")
    hooks_mod._teardown()
    assert hooks_mod._unloaded is True
    assert hooks_mod._worker_thread is None
    assert hooks_mod._runtime_holder is None


def test_two_profiles_on_one_gateway_hooks_isolation(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Two profiles sharing ONE gateway process must isolate guard settings, audit rows, and approvals
    via context-local hermes_constants.get_hermes_home() instead of process-wide HERMES_HOME."""
    import contextvars
    import sqlite3
    import types

    launch_home = tmp_path / ".hermes"
    alpha_home = launch_home / "profiles" / "alpha"
    beta_home = launch_home / "profiles" / "beta"
    for d in (launch_home, alpha_home, beta_home):
        d.mkdir(parents=True, exist_ok=True)

    # Process HERMES_HOME stays pinned to launch_home the entire time
    monkeypatch.setenv("HERMES_HOME", str(launch_home))
    monkeypatch.delenv("AGENT_MONITOR_DATA_DIR", raising=False)
    monkeypatch.delenv("AGENT_MONITOR_APPROVAL_MODE", raising=False)

    cv_home: contextvars.ContextVar[Path] = contextvars.ContextVar("gw_hooks_home", default=launch_home)
    fake_hc = types.ModuleType("hermes_constants")
    fake_hc.get_hermes_home = lambda: cv_home.get()  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "hermes_constants", fake_hc)

    # Configure distinct guard policies per profile:
    # - launch: observe (default)
    # - alpha: block
    # - beta: gate
    save_user_settings({"approval_mode": "block"}, data_dir=alpha_home / "agent-monitor")
    save_user_settings({"approval_mode": "gate", "approval_timeout_ms": 2000}, data_dir=beta_home / "agent-monitor")

    mod = _load_hooks_module(f"am_gw_hooks_{tmp_path.name}")

    class _LaunchCtx:
        def register_hook(self, name: str, fn: Any) -> None:
            pass

        def on_unload(self, cb: Any) -> None:
            pass

        def get_config(self, key: str, default: Any = None) -> Any:
            # Launch profile ctx says observe; must NOT bleed into alpha or beta!
            if key == "approval_mode":
                return "observe"
            return default

    # Register ONCE under the launch profile (just like a single multi-profile Hermes gateway)
    mod.register(_LaunchCtx())
    try:
        # 1. Profile alpha executes high-risk command -> MUST block using alpha's settings & write ONLY to alpha runtime.db
        tok_a = cv_home.set(alpha_home)
        try:
            mod._on_session_start(session_id="shared-sid", model="gpt-5", provider="openai", platform="cli")
            res_a = mod._pre_tool_call(tool_name="bash", args={"command": "rm -rf /tmp/alpha-only"}, session_id="shared-sid")
            assert isinstance(res_a, dict) and res_a["action"] == "block"
        finally:
            cv_home.reset(tok_a)

        # 2. Profile beta executes high-risk command under gate mode -> writes ONLY to beta runtime.db
        beta_gate_ids: list[str] = []

        def _approve_beta(self: Any, task_id: str, timeout_ms: int = 2000, poll_interval: float = 0.2) -> dict[str, Any]:
            assert self.data_dir == beta_home / "agent-monitor"
            beta_gate_ids.append(task_id)
            return {"taskId": task_id, "decision": "approve", "resolvedAt": int(time.time() * 1000)}

        monkeypatch.setattr(mod.RuntimeStateStore, "wait_for_approval", _approve_beta)
        tok_b = cv_home.set(beta_home)
        try:
            mod._on_session_start(session_id="shared-sid", model="claude-sonnet-4", provider="anthropic", platform="cli")
            res_b = mod._pre_tool_call(tool_name="bash", args={"command": "rm -rf /tmp/beta-only"}, session_id="shared-sid")
            assert res_b is None
        finally:
            cv_home.reset(tok_b)

        # Drain background writer queue
        if mod._worker_queue is not None:
            mod._worker_queue.join()

        assert len(beta_gate_ids) == 1

        # Verify launch profile's runtime.db was NEVER created!
        assert not (launch_home / "agent-monitor" / "runtime.db").exists()

        # Verify alpha's runtime.db has ONLY alpha's rows and zero beta rows
        ca = sqlite3.connect(str(alpha_home / "agent-monitor" / "runtime.db"))
        a_sb = [r[0] for r in ca.execute("SELECT command FROM sandbox_logs").fetchall()]
        a_ap = ca.execute("SELECT COUNT(*) FROM approvals").fetchone()[0]
        ca.close()
        assert any("alpha-only" in c for c in a_sb)
        assert not any("beta-only" in c for c in a_sb)
        assert a_ap == 0

        # Verify beta's runtime.db has ONLY beta's approval & sandbox rows and zero alpha rows
        cb = sqlite3.connect(str(beta_home / "agent-monitor" / "runtime.db"))
        b_sb = [r[0] for r in cb.execute("SELECT command FROM sandbox_logs").fetchall()]
        b_ap = cb.execute("SELECT profile, command FROM approvals").fetchall()
        cb.close()
        assert any("beta-only" in c for c in b_sb)
        assert not any("alpha-only" in c for c in b_sb)
        assert b_ap == [("beta", "rm -rf /tmp/beta-only")]
    finally:
        mod._teardown()
        sys.modules.pop(mod.__name__, None)
        sys.modules.pop(f"{mod.__name__}_core", None)
