#!/usr/bin/python3
"""Capture the frozen trial, with retirement ahead of any fallible export."""

import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

from compare import compare
from retire import retire


def write(path, value):
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as temp:
        json.dump(value, temp, indent=2)
        temp.write("\n")
    os.replace(temp.name, path)


def capture(argv, cwd, env):
    try:
        result = subprocess.run(
            argv, cwd=cwd, env=env, capture_output=True, check=True, timeout=90
        )
        return json.loads(result.stdout)
    except (ValueError, OSError, subprocess.SubprocessError) as exc:
        return {"status": "unavailable", "reason": type(exc).__name__}


def finish(p, final):
    window = json.loads((p / "window.json").read_text())
    if final:
        retire(p)
    checkout = Path(window["checkout"])
    db = p / "run/history.sqlite3"
    dest = p / "evidence" / ("day-seven" if final else "start")
    dest.mkdir(parents=True, exist_ok=True)
    env = dict(
        os.environ,
        RTK_DB_PATH=str(db),
        RTK_TELEMETRY_DISABLED="1",
        RTK_SUPPRESS_HOOK_WARNING="1",
    )
    gain = (
        capture([p / "bin/rtk", "gain", "--all", "--format", "json"], checkout, env)
        if db.exists()
        else {"observed_commands": 0, "reason": "fresh pilot database has no rows"}
    )
    node = window.get("node") or shutil.which("node") or "node"
    workflow_cli = [node, p / "workflows.js"]
    workflows = capture(workflow_cli, checkout, env)
    results = {"window.json": window, "gain.json": gain, "workflows.json": workflows}
    if not final:
        results["previous-seven-days.json"] = capture(
            [*workflow_cli, "--reference"], checkout, env
        )
    for name, value in results.items():
        write(dest / name, value)
    write(dest / "comparison.json", compare(p, dest))
    if final:
        write(
            dest / "decision.json",
            {
                "unrestricted": "Reject 1.3.0: machine output lost the last porcelain record.",
                "restricted": "Require eligible activity, matched concurrent arms and confirmation by task before distribution.",
            },
        )
    return int(any(value.get("status") == "unavailable" for value in results.values()))


if __name__ == "__main__":
    sys.exit(finish(Path(__file__).resolve().parent, "--final" in sys.argv))
