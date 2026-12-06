"""Exercise the pinned RTK Bash hook, the installed wrapper and its control."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import shlex
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time
import unittest

from finish import finish
from retire import retire

HERE = Path(__file__).resolve().parent
RTK = None


class Profile(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="rtk-eval-")
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.repo = self.root / "checkout"
        self.repo.mkdir()
        (self.root / "run").mkdir()
        (self.root / "bin").mkdir()
        (self.root / "bin/rtk").symlink_to(RTK)
        for source, target in (
            ("pre-tool.py", "pre-tool"),
            ("run-filter.py", "run-filter"),
        ):
            shutil.copy2(HERE / source, self.root / target)
            (self.root / target).chmod(0o700)
        self.window = {
            "checkout": str(self.repo),
            "start": 1,
            "control_from": 1,
            "end": time.time() + 300,
            "created_settings_file": True,
        }
        self.window_file = self.root / "window.json"
        self.window_file.write_text(json.dumps(self.window))
        self.env = {
            **os.environ,
            "RTK_TELEMETRY_DISABLED": "1",
            "GIT_CONFIG_GLOBAL": os.devnull,
            "GIT_CONFIG_NOSYSTEM": "1",
            "GIT_CONFIG_COUNT": "0",
            "RTK_DB_PATH": str(self.root / "fixture.db"),
            "RTK_SUPPRESS_HOOK_WARNING": "1",
            "RTK_RECALL": "0",
        }
        self.assertEqual(self.command([str(RTK), "--version"]).strip(), "rtk 1.3.0")
        status = self.command([str(RTK), "telemetry", "status"])
        self.assertIn("RTK_TELEMETRY_DISABLED=1 (blocked)", status)
        self.command(["git", "init", "-q"])
        self.command(["git", "config", "--local", "status.showUntrackedFiles", "all"])
        for i in range(1, 13):
            (self.repo / "tracked.txt").write_text(f"{i}\n")
            self.command(["git", "add", "--", "tracked.txt"])
            self.command(
                [
                    "git",
                    "-c",
                    "core.hooksPath=/dev/null",
                    "-c",
                    "commit.gpgsign=false",
                    "-c",
                    "user.name=Fixture",
                    "-c",
                    "user.email=fixture@example.invalid",
                    "commit",
                    "-qm",
                    f"fixture-{i:02}",
                ]
            )
        (self.repo / "tracked.txt").write_text("changed\n")
        (self.repo / "new file").write_text("new\n")
        self.session = {
            int(hashlib.sha256(str(i).encode()).hexdigest()[-1], 16) % 2: str(i)
            for i in range(20)
        }

    def command(self, argv):
        return subprocess.check_output(argv, cwd=self.repo, env=self.env, text=True)

    def hook(self, command, arm, **overrides):
        event = {
            "cwd": str(self.repo),
            "session_id": self.session[arm],
            "tool_name": "Bash",
            "tool_input": {
                "command": command,
                "timeout": 5000,
                "description": "fixture",
            },
            **overrides,
        }
        raw = subprocess.check_output(
            [self.root / "pre-tool"],
            input=json.dumps(event),
            cwd=self.repo,
            env=self.env,
            text=True,
        )
        return json.loads(raw)["hookSpecificOutput"]["updatedInput"] if raw else None

    def test_five_commands_preserve_task_results(self):
        for command in (
            "git status",
            "git diff --stat",
            "git log --oneline -5",
            "git log --oneline -10",
            "ls",
        ):
            with self.subTest(command=command):
                self.assertIsNone(self.hook(command, 1))
                update = self.hook(command, 0)
                self.assertIsNotNone(update)
                self.assertEqual(
                    (update["description"], update["timeout"]), ("fixture", 5000)
                )
                args = shlex.split(update["command"])
                self.assertEqual(
                    args, [str(self.root / "run-filter"), *command.split()]
                )
                plain, compact = self.command(command.split()), self.command(args)
                if command == "git status":
                    for out in (plain, compact):
                        self.assertIn("tracked.txt", out)
                        self.assertIn("new file", out)
                    self.assertIn(" M tracked.txt", compact)
                    self.assertIn('?? "new file"', compact)
                elif command == "ls":
                    self.assertEqual(set(plain.splitlines()), set(compact.splitlines()))
                else:
                    self.assertEqual(plain.splitlines(), compact.splitlines())
        with sqlite3.connect(self.root / "run/arms.sqlite3") as db:
            self.assertEqual(
                dict(db.execute("SELECT arm,count(*) FROM events GROUP BY arm")),
                {"control": 5, "rtk": 5},
            )

    def test_bypasses_and_expiry(self):
        for cmd in (
            "git status --porcelain",
            "git status --porcelain=v1 -z",
            "git diff --name-status",
            "gh pr list --json number",
            "bats --tap fixture.bats",
            "git status | cat",
            "ls extra",
            "ls && ls",
        ):
            self.assertIsNone(self.hook(cmd, 0))
        self.assertIsNone(self.hook("git status", 0, cwd=str(self.root)))
        self.assertIsNone(self.hook("git status", 0, session_id=""))
        self.window["end"] = 2
        self.window_file.write_text(json.dumps(self.window))
        self.assertIsNone(self.hook("git status", 0))
        self.assertFalse((self.root / "run/arms.sqlite3").exists())

    def test_capture_failure_retires_first_and_persists_unavailable(self):
        self.window.update(end=2, node="/this/fixture/has/no/node")
        self.window_file.write_text(json.dumps(self.window))
        f = self.repo / ".claude/settings.local.json"
        f.parent.mkdir()
        f.write_text(
            json.dumps(
                {
                    "hooks": {
                        "PreToolUse": [
                            {
                                "matcher": "Bash",
                                "hooks": [
                                    {
                                        "type": "command",
                                        "command": str(self.root / "pre-tool"),
                                        "timeout": 2,
                                    }
                                ],
                            }
                        ]
                    }
                }
            )
        )
        (self.root / "r0.1.md").write_text("fixture")
        self.assertEqual(finish(self.root, True), 1)
        self.assertFalse(f.exists())
        result = json.loads(
            (self.root / "evidence/day-seven/workflows.json").read_text()
        )
        self.assertEqual(result["status"], "unavailable")

    def test_retirement_preserves_edits_and_is_idempotent(self):
        f = self.repo / ".claude/settings.local.json"
        f.parent.mkdir()
        mine = {
            "matcher": "Bash",
            "hooks": [
                {
                    "type": "command",
                    "command": str(self.root / "pre-tool"),
                    "timeout": 2,
                }
            ],
        }
        other = {
            "matcher": "Read",
            "hooks": [{"type": "command", "command": "echo keep"}],
        }
        self.window.update(end=2)
        self.window_file.write_text(json.dumps(self.window))
        for before, after in (
            ({"hooks": {"PreToolUse": [mine]}}, None),
            (
                {
                    "permissions": {"allow": ["Read"]},
                    "hooks": {"PreToolUse": [other, mine]},
                },
                {"permissions": {"allow": ["Read"]}, "hooks": {"PreToolUse": [other]}},
            ),
            ({"hooks": {"PreToolUse": [other]}}, {"hooks": {"PreToolUse": [other]}}),
        ):
            f.write_text(json.dumps(before))
            for _ in range(2):
                retire(self.root)
                self.assertEqual(
                    json.loads(f.read_bytes()) if f.exists() else None, after
                )


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--rtk", type=Path, required=True)
    RTK = cli.parse_args().rtk.resolve(strict=True)
    unittest.main(argv=[sys.argv[0]])
