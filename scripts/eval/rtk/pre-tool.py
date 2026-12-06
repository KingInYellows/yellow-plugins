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


def filter_event():
    state = json.loads((root / "window.json").read_text())
    if not (state["start"] <= time.time() < state["end"]):
        return
    event = json.load(sys.stdin)
    if Path(event.get("cwd", "")).resolve() != Path(state["checkout"]):
        return
    inputs = event.get("tool_input") or {}
    command = inputs.get("command")
    if event.get("tool_name") != "Bash" or command not in allow:
        return
    session = event.get("session_id")
    if not isinstance(session, str) or not session:
        return
    key = hashlib.sha256(session.encode()).hexdigest()
    arm = "control" if int(key[-1], 16) % 2 else "rtk"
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
        return
    out = json.loads(result.stdout)["hookSpecificOutput"]
    if out.get("updatedInput", {}).get("command") != "rtk " + command:
        return
    # Enroll only an eligible request whose native handler agreed to rewrite.
    # Store a hash and time solely to match observed usage by workflow.
    stamp = time.time()
    if stamp < state["control_from"] or stamp >= state["end"]:
        return
    with sqlite3.connect(root / "run" / "arms.sqlite3", timeout=0.15) as db:
        db.execute(
            "CREATE TABLE IF NOT EXISTS events (session TEXT, seen REAL, arm TEXT)"
        )
        db.execute("INSERT INTO events VALUES (?, ?, ?)", (key, stamp, arm))
    if arm == "control":
        return
    out["updatedInput"] = {
        **inputs,
        "command": shlex.quote(str(root / "run-filter")) + " " + command,
    }
    print(json.dumps({"hookSpecificOutput": out}))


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
