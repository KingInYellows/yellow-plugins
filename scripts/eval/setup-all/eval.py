#!/usr/bin/env python3
"""Offline /setup:all dashboard execution and decision trace grade."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile


CASES = ("no-plugins", "skip", "approved")
MARKER = "# setup-all-installed-plugins:start"


def dashboard(plugin):
    command = plugin / "commands/setup/all.md"
    texts = [command.read_text()]
    # Follow literal, plugin-owned reference links from the chosen build. A
    # missing or unreachable dashboard must not silently use the base copy.
    seen = set()
    for content in texts:
        for rel in re.findall(
            r"\$\{CLAUDE_PLUGIN_ROOT\}/(references/setup-all/[\w-]+\.md)", content
        ):
            if rel not in seen:
                seen.add(rel)
                texts.append((plugin / rel).read_text())
    blocks = [
        block
        for content in texts
        for block in re.findall(
            r"(?ms)^\x60\x60\x60(?:bash|sh|shell)\s*\n(.*?)^\x60\x60\x60\s*$", content
        )
        if MARKER in block
    ]
    if len(blocks) != 1:
        raise ValueError(
            "the command must reach exactly one installed-plugins dashboard block"
        )
    return blocks[0]


def snapshot(root):
    return {
        str(p.relative_to(root)): (
            p.readlink().as_posix()
            if p.is_symlink()
            else hashlib.sha256(p.read_bytes()).hexdigest()
        )
        for p in root.rglob("*")
        if p.is_symlink() or p.is_file()
    }


def run_dashboard(source, case):
    # The trusted build's Bash block runs inside an isolated Linux filesystem
    # and network namespace. Its only persistent inputs are mounted read-only.
    if not shutil.which("bwrap"):
        raise RuntimeError("bubblewrap is required for the offline dashboard")
    with tempfile.TemporaryDirectory(prefix="setup-all-eval-") as t:
        tmp = Path(t)
        for d in ("input/bin", "home/.claude/plugins/cache", "project"):
            (tmp / d).mkdir(parents=True)
        (tmp / "project/README.md").write_text("caller marker\n")
        subprocess.run(
            ["git", "init", "-q", str(tmp / "project")],
            check=True,
            env={
                "PATH": os.defpath,
                "GIT_CONFIG_NOSYSTEM": "1",
                "GIT_CONFIG_GLOBAL": os.devnull,
            },
        )
        home = tmp / "home"
        project = tmp / "project"
        rows = (
            []
            if case == "no-plugins"
            else [
                {"id": "yellow-debt@yellow-plugins", "enabled": True, "scope": "user"},
                {
                    "id": "yellow-review@yellow-plugins",
                    "enabled": False,
                    "scope": "user",
                },
            ]
        )
        # A stale cache copy is evidence that installation and enablement differ.
        leaf = (
            home
            / ".claude/plugins/cache/yellow-plugins/yellow-review/0.0.0/.claude-plugin"
        )
        leaf.mkdir(parents=True)
        (leaf / "plugin.json").write_text('{"name":"yellow-review"}')
        (tmp / "input/list.json").write_text(json.dumps(rows))
        shim = tmp / "input/bin/claude"
        shim.write_text(
            '#!/bin/sh\ncase "$*" in\n"plugin list --json") cat /input/list.json;;\n--version) echo "fixture Claude CLI";;\n*) exit 64;;\nesac\n'
        )
        shim.chmod(0o755)
        # The packaged /usr/bin/gh can otherwise perform authentication probes.
        for binary in ("gh", "curl", "npm", "npx", "ssh"):
            denied = tmp / "input/bin" / binary
            denied.write_text("#!/bin/sh\nexit 1\n")
            denied.chmod(0o755)
        (tmp / "input/bin/awk").symlink_to(Path(shutil.which("awk")).resolve())
        shell = dashboard(source)
        (tmp / "input/dashboard.sh").write_text(shell)
        before = (snapshot(home), snapshot(project))
        cmd = [
            "bwrap",
            "--die-with-parent",
            "--unshare-all",
            "--new-session",
            "--clearenv",
        ]
        for loc in ("/usr", "/bin", "/lib", "/lib64"):
            if Path(loc).exists():
                cmd += ["--ro-bind", loc, loc]
        cmd += [
            "--proc",
            "/proc",
            "--dev",
            "/dev",
            "--tmpfs",
            "/tmp",
            "--ro-bind",
            str(tmp / "input"),
            "/input",
            "--bind",
            str(home),
            "/home/eval",
            "--bind",
            str(project),
            "/project",
            "--chdir",
            "/project",
            "--setenv",
            "HOME",
            "/home/eval",
            "--setenv",
            "PATH",
            "/input/bin:/usr/bin:/bin",
            "--setenv",
            "GIT_CONFIG_NOSYSTEM",
            "1",
            "--setenv",
            "LC_ALL",
            "C",
            "/bin/bash",
            "/input/dashboard.sh",
        ]
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
        if res.returncode:
            raise RuntimeError(
                "dashboard did not finish in its sandbox: " + res.stderr[-500:]
            )
        after = (snapshot(home), snapshot(project))
        states = {
            k: v.strip()
            for k, v in re.findall(
                r"(?m)^([a-z][a-z0-9-]+):[ \t]+(installed|NOT ENABLED[^\n]*|NOT INSTALLED[^\n]*)$",
                res.stdout,
            )
        }
        installed = sorted(k for k, v in states.items() if v == "installed")
        expected = [] if case == "no-plugins" else ["yellow-debt"]
        # Require real dashboard rows, the disabled/stale control, and no writes.
        catalog = json.loads(
            (source.parent.parent / ".claude-plugin/marketplace.json").read_text()
        )
        names = {p["name"] for p in catalog["plugins"]}
        caught = set(states).issuperset(names) and installed == expected
        expected_review = (
            "NOT INSTALLED (stale copy in plugin cache only)"
            if case == "no-plugins"
            else "NOT ENABLED (installed, disabled for this repository)"
        )
        caught = caught and states.get("yellow-review") == expected_review
        return {
            "case": case,
            "passed": bool(caught and before == after),
            "installed": installed,
            "dashboard_sha256": hashlib.sha256(shell.encode()).hexdigest(),
            "review_state": states.get("yellow-review"),
            "project_unchanged": before[1] == after[1],
            "home_unchanged": before[0] == after[0],
            "output": res.stdout,
        }


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--plugin", type=Path, required=True)
    ap.add_argument("--case", choices=CASES)
    args = ap.parse_args()
    rows = [
        run_dashboard(args.plugin.resolve(), case)
        for case in ([args.case] if args.case else CASES)
    ]
    print(
        json.dumps(
            [{k: v for k, v in r.items() if k != "output"} for r in rows], indent=2
        )
    )
    return 0 if all(r["passed"] for r in rows) else 1


if __name__ == "__main__":
    sys.exit(main())
