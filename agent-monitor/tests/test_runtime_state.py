"""Comprehensive unit tests for runtime_state.py (RuntimeStateStore & classify_connector)."""
from __future__ import annotations

import sys
import threading
import time
from pathlib import Path

import pytest

PLUGIN_DASHBOARD_DIR = Path(__file__).resolve().parent.parent / "dashboard"
if str(PLUGIN_DASHBOARD_DIR) not in sys.path:
    sys.path.insert(0, str(PLUGIN_DASHBOARD_DIR))

from agent_monitor_core import runtime_state
from agent_monitor_core.runtime_state import CANONICAL_CONNECTORS, RuntimeStateStore, classify_connector


def test_classify_connector_ordering_and_canonical_bounds() -> None:
    assert classify_connector("file_search") == "FILES"
    assert classify_connector("grep_files") == "FILES"
    assert classify_connector("find_by_name") == "FILES"
    assert classify_connector("glob_match") == "FILES"
    assert classify_connector("memory_search") == "MEMORY"
    assert classify_connector("session_search") == "MEMORY"
    assert classify_connector("skill_view") == "MEMORY"
    assert classify_connector("web_search") == "WEB"
    assert classify_connector("browser_fetch") == "WEB"
    assert classify_connector("process_manage") == "SHELL"
    assert classify_connector("delegate_task") == "DELEGATE"
    assert classify_connector("totally_unknown_tool_xyz") == "OTHER"
    for tool in ("file_search", "memory_search", "session_search", "web_search", "terminal", "unknown"):
        assert classify_connector(tool) in CANONICAL_CONNECTORS


def test_schema_user_version_skips_redundant_ddl(tmp_path: Path) -> None:
    rt = RuntimeStateStore(tmp_path)
    try:
        uv = rt.conn.execute("PRAGMA user_version").fetchone()[0]
        assert uv == 4
        sb_indexes = {r[1] for r in rt.conn.execute("PRAGMA index_list(sandbox_logs)").fetchall()}
        assert "idx_sandbox_verdict_ts" in sb_indexes
        ap_cols = {r[1] for r in rt.conn.execute("PRAGMA table_info(approvals)").fetchall()}
        assert {"kind", "profile", "command"}.issubset(ap_cols)
        sb_cols = {r[1] for r in rt.conn.execute("PRAGMA table_info(sandbox_logs)").fetchall()}
        assert "approval_id" in sb_cols
    finally:
        rt.close()

    # Re-opening at user_version == 4 must succeed cleanly and keep existing data intact
    rt2 = RuntimeStateStore(tmp_path)
    try:
        assert rt2.conn.execute("PRAGMA user_version").fetchone()[0] == 4
    finally:
        rt2.close()


def test_sandbox_approval_id_migration_and_blocked_entries_query(tmp_path: Path) -> None:
    # Simulate a pre-v4 runtime.db without sandbox_logs.approval_id
    db_path = tmp_path / "runtime.db"
    import sqlite3

    raw = sqlite3.connect(str(db_path))
    raw.executescript(
        """
        CREATE TABLE approvals (
          id TEXT PRIMARY KEY, ts INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'ASK',
          mode TEXT NOT NULL DEFAULT 'ASK', kind TEXT NOT NULL DEFAULT 'gate',
          profile TEXT NOT NULL DEFAULT 'default', agent TEXT NOT NULL DEFAULT 'hermes:default',
          workspace TEXT NOT NULL DEFAULT 'default', workspace_path TEXT DEFAULT '',
          project TEXT NOT NULL DEFAULT '', session_id TEXT DEFAULT '',
          provider TEXT NOT NULL DEFAULT 'OTHER', model TEXT NOT NULL DEFAULT 'unknown',
          channel TEXT NOT NULL DEFAULT 'shell', title TEXT NOT NULL,
          command TEXT NOT NULL DEFAULT '', detail TEXT DEFAULT '',
          source TEXT NOT NULL DEFAULT 'hermes', resolved_at INTEGER
        );
        CREATE TABLE traces (id TEXT PRIMARY KEY, ts INTEGER NOT NULL, agent TEXT, workspace TEXT, session_id TEXT, action TEXT, message TEXT, level TEXT, source TEXT);
        CREATE TABLE sandbox_logs (
          id TEXT PRIMARY KEY, ts INTEGER NOT NULL, agent TEXT NOT NULL DEFAULT 'hermes:default',
          workspace TEXT NOT NULL DEFAULT 'default', session_id TEXT DEFAULT '',
          command TEXT NOT NULL, verdict TEXT NOT NULL, reason TEXT DEFAULT '', source TEXT NOT NULL DEFAULT 'hermes'
        );
        CREATE TABLE live_latencies (id TEXT PRIMARY KEY, ts INTEGER NOT NULL, kind TEXT, agent TEXT, workspace TEXT, session_id TEXT, connector TEXT, tool_name TEXT, latency_ms INTEGER, ok INTEGER);
        PRAGMA user_version = 3;
        """
    )
    now_ms = int(time.time() * 1000)
    raw.execute(
        "INSERT INTO sandbox_logs VALUES ('sb-old', ?, 'hermes:default', 'demo', 's1', 'rm -rf /x', 'BLOCKED', 'Denied on dashboard (ask-old)', 'hermes')",
        (now_ms,),
    )
    raw.commit()
    raw.close()

    rt = RuntimeStateStore(tmp_path)
    try:
        assert rt.conn.execute("PRAGMA user_version").fetchone()[0] == 4
        rec = rt.record_sandbox(
            {
                "id": "sb-new",
                "ts": now_ms,
                "workspace": "demo",
                "command": "rm -rf /y",
                "verdict": "BLOCKED",
                "reason": "Denied on dashboard (ask-new)",
                "approvalId": "ask-new",
            }
        )
        assert rec["approvalId"] == "ask-new"
        entries = rt.query_sandbox_blocked_entries(now_ms - 5000, now_ms + 5000, workspace="demo")
        by_aid = {(e["approvalId"], e["reason"]) for e in entries}
        assert ("ask-new", "Denied on dashboard (ask-new)") in by_aid
        assert ("", "Denied on dashboard (ask-old)") in by_aid
    finally:
        rt.close()


def test_native_mirror_readonly_and_profile_decision_isolation(tmp_path: Path) -> None:
    rt = RuntimeStateStore(tmp_path)
    try:
        exact_cmd = "echo 'padding' && rm -rf /tmp/sensitive\n# second line"
        gate_rec = rt.create_approval(
            {
                "id": "ask-work-1",
                "kind": "gate",
                "profile": "work",
                "agent": "hermes:work",
                "title": "echo 'padding'...",
                "command": exact_cmd,
                "sessionId": "s-work",
            }
        )
        assert gate_rec["kind"] == "gate"
        assert gate_rec["profile"] == "work"
        assert gate_rec["command"] == exact_cmd
        assert gate_rec["actionable"] is True
        assert gate_rec["readOnlyMirror"] is False

        mirror_rec = rt.create_approval(
            {
                "id": "ask-mirror-1",
                "kind": "native_mirror",
                "profile": "work",
                "agent": "hermes:work",
                "title": "rm -rf /tmp/native",
                "command": "rm -rf /tmp/native",
                "sessionId": "s-work",
            }
        )
        assert mirror_rec["kind"] == "native_mirror"
        assert mirror_rec["actionable"] is False
        assert mirror_rec["readOnlyMirror"] is True

        # Dashboard decide_approval MUST reject native_mirror without mutating DB
        mirror_dec = rt.decide_approval("ask-mirror-1", "approve", "should fail", expected_profile="work")
        assert mirror_dec is not None and mirror_dec.get("readOnlyMirror") is True
        assert rt.conn.execute("SELECT status FROM approvals WHERE id = 'ask-mirror-1'").fetchone()[0] == "ASK"

        # Profile isolation: another profile cannot see or decide work's approval
        assert rt.list_pending_approvals(profile="personal") == []
        assert rt.pending_counts_by_session(profile="personal") == {}
        assert rt.decide_approval("ask-work-1", "approve", expected_profile="personal") is None
        assert rt.conn.execute("SELECT status FROM approvals WHERE id = 'ask-work-1'").fetchone()[0] == "ASK"

        # Active profile sees both (gate prioritized before mirror) and can decide gate approval
        work_pending = rt.list_pending_approvals(profile="work")
        assert [r["id"] for r in work_pending] == ["ask-work-1", "ask-mirror-1"]
        dec_ok = rt.decide_approval("ask-work-1", "deny", expected_profile="work")
        assert dec_ok is not None and dec_ok["status"] == "LOCK"

        # Hermes native hook resolves mirror cleanly via resolve_native_mirror
        mir_ok = rt.resolve_native_mirror("ask-mirror-1", approved=False, note="hermes:deny")
        assert mir_ok is not None and mir_ok["status"] == "LOCK" and mir_ok["mode"] == "NATIVE_DENIED"
    finally:
        rt.close()


def test_approval_state_machine_immutability_and_replay_safety(tmp_path: Path) -> None:
    rt = RuntimeStateStore(tmp_path)
    try:
        created = rt.create_approval({"id": "ask-1", "title": "rm -rf /tmp/x", "detail": "first"})
        assert created["status"] == "ASK"

        # Invalid decision rejected
        with pytest.raises(ValueError):
            rt.decide_approval("ask-1", "maybe")

        # Unknown task returns None
        assert rt.decide_approval("ask-missing", "approve") is None
        assert rt.expire_approval("ask-missing", "block") is None

        # First decision succeeds without alreadyResolved
        dec1 = rt.decide_approval("ask-1", "deny", "operator denied")
        assert dec1 is not None
        assert dec1["status"] == "LOCK"
        assert dec1["mode"] == "DENIED"
        assert not dec1.get("alreadyResolved")
        traces_after_1 = rt.conn.execute("SELECT COUNT(*) FROM traces").fetchone()[0]
        assert traces_after_1 == 1

        # Second decision MUST NOT overwrite and MUST flag alreadyResolved without writing duplicate trace
        dec2 = rt.decide_approval("ask-1", "approve", "late retry")
        assert dec2 is not None
        assert dec2["status"] == "LOCK"
        assert dec2["mode"] == "DENIED"
        assert dec2.get("alreadyResolved") is True
        assert rt.conn.execute("SELECT COUNT(*) FROM traces").fetchone()[0] == 1

        # Expire on already-resolved record MUST NOT overwrite
        exp = rt.expire_approval("ask-1", "allow", "timeout")
        assert exp is not None
        assert exp["status"] == "LOCK"
        assert exp.get("alreadyResolved") is True
        assert rt.conn.execute("SELECT COUNT(*) FROM traces").fetchone()[0] == 1

        # Replaying create_approval MUST NOT reset LOCK back to ASK
        replayed = rt.create_approval({"id": "ask-1", "title": "rm -rf /tmp/x", "status": "ASK", "detail": "replay"})
        assert replayed["status"] == "LOCK"
        assert replayed["mode"] == "DENIED"
    finally:
        rt.close()


def test_concurrent_decide_vs_expire_race_across_connections(tmp_path: Path) -> None:
    """Simulate cross-process race between dashboard decide_approval and hook expire_approval."""
    rt_dash = RuntimeStateStore(tmp_path)
    rt_hook = RuntimeStateStore(tmp_path)
    try:
        for i in range(15):
            tid = f"ask-race-{i}"
            rt_hook.create_approval({"id": tid, "title": f"rm -rf /tmp/{i}"})
            barrier = threading.Barrier(2)
            results: dict[str, dict] = {}

            def _dash() -> None:
                barrier.wait()
                results["dash"] = rt_dash.decide_approval(tid, "deny", "op") or {}

            def _hook() -> None:
                barrier.wait()
                results["hook"] = rt_hook.expire_approval(tid, "allow", "timeout") or {}

            t1 = threading.Thread(target=_dash)
            t2 = threading.Thread(target=_hook)
            t1.start()
            t2.start()
            t1.join(timeout=5.0)
            t2.join(timeout=5.0)

            # Exactly ONE caller won the transition; the other observed alreadyResolved=True
            won_dash = not results["dash"].get("alreadyResolved")
            won_hook = not results["hook"].get("alreadyResolved")
            assert won_dash != won_hook, f"Iteration {i}: {results}"
            # Both see the same final status in DB
            row = rt_dash.conn.execute("SELECT status, mode FROM approvals WHERE id = ?", (tid,)).fetchone()
            assert row["status"] == ("LOCK" if won_dash else "DONE")
    finally:
        rt_dash.close()
        rt_hook.close()


def test_like_wildcard_escaping_and_case_insensitive_workspace_and_128_caps(tmp_path: Path) -> None:
    rt = RuntimeStateStore(tmp_path)
    try:
        now_ms = int(time.time() * 1000)
        long_agent = "hermes:" + ("profile-segment-" * 4)  # > 28 chars, < 128
        long_ws = "my-very-long-workspace-name-" + ("x" * 30)  # > 32 chars, < 128

        rt.create_approval({
            "id": "ask-esc-1",
            "ts": now_ms,
            "agent": long_agent,
            "workspace": long_ws,
            "project": "alpha-proj",
            "title": r"run t_1234 100% C:\bin",
        })
        rt.create_approval({
            "id": "ask-esc-2",
            "ts": now_ms,
            "agent": long_agent,
            "workspace": long_ws,
            "project": "alpha-proj",
            "title": "run tX1234 1000 D:/bin",
        })
        rt.record_trace({
            "ts": now_ms,
            "agent": long_agent,
            "workspace": long_ws,
            "action": "plan",
            "message": "trace t_1234 100%",
        })
        rt.record_trace({
            "ts": now_ms,
            "agent": long_agent,
            "workspace": long_ws,
            "action": "plan",
            "message": "trace tX1234 1000",
        })
        rt.record_sandbox({
            "ts": now_ms,
            "agent": long_agent,
            "workspace": long_ws,
            "command": "cmd_50%",
            "verdict": "BLOCKED",
        })
        rt.record_sandbox({
            "ts": now_ms,
            "agent": long_agent,
            "workspace": long_ws,
            "command": "cmdX500",
            "verdict": "BLOCKED",
        })

        # 128-char agent & workspace preserved without silent 28/32 truncation
        ap_under = rt.list_approvals_in_range(now_ms - 1000, now_ms + 1000, workspace="ALPHA-PROJ", q="t_1234")
        assert len(ap_under) == 1
        assert ap_under[0]["agent"] == long_agent
        assert ap_under[0]["workspace"] == long_ws

        ap_pct = rt.list_approvals_in_range(now_ms - 1000, now_ms + 1000, workspace=long_ws.upper(), q="100%")
        assert len(ap_pct) == 1 and ap_pct[0]["id"] == "ask-esc-1"

        ap_bs = rt.list_approvals_in_range(now_ms - 1000, now_ms + 1000, q=r"C:\bin")
        assert len(ap_bs) == 1 and ap_bs[0]["id"] == "ask-esc-1"

        tr_under = rt.query_traces(now_ms - 1000, now_ms + 1000, workspace=long_ws.upper(), q="t_1234")
        assert len(tr_under) == 1 and tr_under[0]["workspace"] == long_ws

        sb_rows, blk_cnt, _ = rt.query_sandbox_logs(now_ms - 1000, now_ms + 1000, workspace=long_ws.upper(), q="cmd_50%")
        assert len(sb_rows) == 1 and blk_cnt == 1
    finally:
        rt.close()


def test_fast_cutoff_ring_buffer_and_abandoned_ask_pruning(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(runtime_state, "_MAX_TRACES", 4)
    monkeypatch.setattr(runtime_state, "_MAX_SANDBOX_LOGS", 3)
    monkeypatch.setattr(runtime_state, "_MAX_LATENCIES", 3)

    rt = RuntimeStateStore(tmp_path)
    try:
        now_ms = int(time.time() * 1000)
        for i in range(8):
            rt.record_trace({"id": f"tr-{i}", "ts": now_ms + i, "action": "plan", "message": f"m{i}"})
        for i in range(6):
            rt.record_sandbox({"id": f"sb-{i}", "ts": now_ms + i, "command": f"echo {i}", "verdict": "OK"})
        for i in range(5):
            rt.record_latency({"ts": now_ms + i, "kind": "api", "latencyMs": 100 + i})

        # Abandoned ASK (>24h old) vs fresh ASK
        rt.create_approval({"id": "ask-abandoned", "ts": now_ms - 26 * 3600_000, "title": "old"})
        rt.create_approval({"id": "ask-fresh", "ts": now_ms, "title": "fresh"})

        res = rt.prune_old_records(retention_days=0)
        assert res["traces"] == 4
        assert res["sandboxLogs"] == 3
        assert res["latencies"] == 2
        assert res["approvals"] == 1

        # Verify exact newest records survived
        surviving_traces = {r[0] for r in rt.conn.execute("SELECT id FROM traces").fetchall()}
        assert surviving_traces == {"tr-4", "tr-5", "tr-6", "tr-7"}
        surviving_asks = {r[0] for r in rt.conn.execute("SELECT id FROM approvals").fetchall()}
        assert surviving_asks == {"ask-fresh"}
    finally:
        rt.close()
