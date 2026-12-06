#!/usr/bin/python3
"""Execute one approved rewrite; preserve a delayed command after expiry."""

import json
import os
from pathlib import Path
import sys
import time

p = Path(__file__).resolve().parent
argv = sys.argv[1:]
allowed = (
    ["git", "status"],
    ["git", "diff", "--stat"],
    ["git", "log", "--oneline", "-5"],
    ["git", "log", "--oneline", "-10"],
    ["ls"],
)
if argv not in allowed:
    raise SystemExit("unregistered command")
window = json.loads((p / "window.json").read_bytes())
if (
    Path.cwd() != Path(window["checkout"])
    or not window["start"] <= time.time() < window["end"]
):
    os.execvp(argv[0], argv)
os.environ.update(
    RTK_TELEMETRY_DISABLED="1",
    RTK_DB_PATH=str(p / "run/history.sqlite3"),
    RTK_SUPPRESS_HOOK_WARNING="1",
    RTK_RECALL="0",
)
os.execv(p / "bin/rtk", ["rtk", *argv])
