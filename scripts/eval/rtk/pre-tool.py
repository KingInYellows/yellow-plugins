#!/usr/bin/python3
"""An expiring, project-local allowlist for the CLAUDE-325 observation."""

import hashlib
import json
import os
import shlex
import subprocess
import sqlite3
import sys
import time
from pathlib import Path

root = Path(__file__).resolve().parent
allow = {
    "git status",
    "git diff --stat",
    "git log --oneline -5",
    "git log --oneline -10",
    "ls",
}


def _has_valid_session(event, command):
    if event.get("tool_name") != "Bash" or command not in allow:
        return False
    session = event.get("session_id")
    return isinstance(session, str) and bool(session)


def _parse_eligible_event(state):
    event = json.load(sys.stdin)
    if Path(event.get("cwd", "")).resolve() != Path(state["checkout"]):
        return None
    inputs = event.get("tool_input") or {}
    command = inputs.get("command")
    if not _has_valid_session(event, command):
        return None
    return event, inputs, command, event["session_id"]


def _probe_rtk_rewrite(event, command):
    env = dict(
        os.environ,
        RTK_TELEMETRY_DISABLED="1",
        RTK_DB_PATH=str(root / "run" / "history.sqlite3"),
    )
    result = subprocess.run(
        [root / "bin" / "rtk", "hook", "claude"],
        input=json.dumps(event),
        capture_output=True,
        text=True,
        timeout=0.6,
        env=env,
    )
    if result.returncode or not result.stdout:
        return None
    out = json.loads(result.stdout)["hookSpecificOutput"]
    if out.get("updatedInput", {}).get("command") != "rtk " + command:
        return None
    return out


def _record_assignment(key, tool_use_id, stamp, arm):
    with sqlite3.connect(root / "run" / "arms.sqlite3", timeout=0.15) as db:
        db.execute(
            "CREATE TABLE IF NOT EXISTS assignments "
            "(session TEXT, tool_use_id TEXT, seen REAL, arm TEXT)"
        )
        db.execute(
            "INSERT INTO assignments VALUES (?, ?, ?, ?)",
            (key, tool_use_id, stamp, arm),
        )


def _wrapped_command(arm, key, tool_use_id, command):
    prefix = [
        shlex.quote(str(root / "run-filter")),
        "--arm",
        shlex.quote(arm),
        "--session",
        shlex.quote(key),
        "--tool-use-id",
        shlex.quote(tool_use_id),
        "--",
    ]
    return " ".join(prefix) + " " + command


def _in_window(state, now=None):
    t = time.time() if now is None else now
    return state["start"] <= t < state["end"]


def _in_control_window(state):
    stamp = time.time()
    return stamp if state["control_from"] <= stamp < state["end"] else None


def _emit_wrapped_output(event, inputs, command, key, arm, stamp):
    tool_use_id = str(event.get("tool_use_id") or "")
    _record_assignment(key, tool_use_id, stamp, arm)
    # Route both arms through run-filter so shell aliases and functions cannot
    # change control execution differently from treatment or expiry fallback.
    out_input = {
        **inputs,
        "command": _wrapped_command(arm, key, tool_use_id, command),
    }
    print(json.dumps({"hookSpecificOutput": {**event["hook_out"], "updatedInput": out_input}}))


def filter_event():
    state = json.loads((root / "window.json").read_text())
    if not _in_window(state):
        return
    parsed = _parse_eligible_event(state)
    if not parsed:
        return
    event, inputs, command, session = parsed
    key = hashlib.sha256(session.encode()).hexdigest()
    arm = "control" if int(key[-1], 16) % 2 else "rtk"
    out = _probe_rtk_rewrite(event, command)
    stamp = _in_control_window(state)
    if not out or stamp is None:
        return
    _emit_wrapped_output({**event, "hook_out": out}, inputs, command, key, arm, stamp)


if __name__ == "__main__":
    try:
        filter_event()
    except (
        OSError,
        ValueError,
        TypeError,
        KeyError,
        sqlite3.Error,
        subprocess.TimeoutExpired,
    ):
        pass
