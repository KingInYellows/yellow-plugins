#!/usr/bin/python3
"""Execute one approved rewrite; preserve a delayed command after expiry."""

import json
import os
from pathlib import Path
import sqlite3
import sys
import time

p = Path(__file__).resolve().parent
ALLOWED = (
    ["git", "status"],
    ["git", "diff", "--stat"],
    ["git", "log", "--oneline", "-5"],
    ["git", "log", "--oneline", "-10"],
    ["ls"],
)


def _parse_argv(raw):
    if "--" in raw:
        sep = raw.index("--")
        meta, argv = raw[:sep], raw[sep + 1 :]
        opts = {meta[i]: meta[i + 1] for i in range(0, len(meta) - 1, 2)}
        return (
            opts.get("--arm", "rtk"),
            opts.get("--session", ""),
            opts.get("--tool-use-id", ""),
            argv,
        )
    return "rtk", "", "", raw


def _record_execution(session_hash, tool_use_id, assigned_arm, executed_arm):
    if not session_hash:
        return
    try:
        db_dir = p / "run"
        db_dir.mkdir(parents=True, exist_ok=True)
        with sqlite3.connect(db_dir / "arms.sqlite3", timeout=0.15) as db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS executions "
                "(session TEXT, tool_use_id TEXT, seen REAL, assigned_arm TEXT, executed_arm TEXT)"
            )
            db.execute(
                "INSERT INTO executions VALUES (?, ?, ?, ?, ?)",
                (session_hash, tool_use_id, time.time(), assigned_arm, executed_arm),
            )
    except (OSError, sqlite3.Error):
        pass


def _is_window_active(window):
    return (
        Path.cwd() == Path(window["checkout"])
        and window["start"] <= time.time() < window["end"]
    )


def main():
    assigned_arm, session_hash, tool_use_id, argv = _parse_argv(sys.argv[1:])
    if argv not in ALLOWED or assigned_arm not in ("control", "rtk"):
        raise SystemExit("unregistered command")
    window = json.loads((p / "window.json").read_bytes())
    in_window = _is_window_active(window)
    if assigned_arm == "control" or not in_window:
        executed_arm = "control" if assigned_arm == "control" else "fallback"
        _record_execution(session_hash, tool_use_id, assigned_arm, executed_arm)
        os.execvp(argv[0], argv)
    _record_execution(session_hash, tool_use_id, assigned_arm, "rtk")
    os.environ.update(
        RTK_TELEMETRY_DISABLED="1",
        RTK_DB_PATH=str(p / "run/history.sqlite3"),
        RTK_SUPPRESS_HOOK_WARNING="1",
        RTK_RECALL="0",
    )
    os.execv(p / "bin/rtk", ["rtk", *argv])


if __name__ == "__main__":
    main()
