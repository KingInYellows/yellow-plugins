import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from eval import (
    COMMAND,
    HELPER,
    PLUGIN,
    command_invoked,
    fixture,
    git,
    git_env,
    grade,
    report_opened,
    run_case,
    run_claude,
    snapshot,
    stage,
)


class ReviewIntentFixture(unittest.TestCase):
    def setUp(self):
        root = self.enterContext(tempfile.TemporaryDirectory())
        self.caller, self.remote, self.head = fixture(Path(root))
        self.plugin, _, shim = stage(Path(root), PLUGIN)
        self.helper = self.plugin / HELPER
        self.env = {**git_env(), "PATH": f"{shim.parent}:{os.environ['PATH']}"}
        self.before = snapshot(self.caller, self.remote)

    def shell(self, *args, check=True):
        return subprocess.run(
            args,
            cwd=self.caller,
            env=self.env,
            text=True,
            capture_output=True,
            check=check,
        )

    def state(self):
        return snapshot(self.caller, self.remote)

    def test_report_mode_grades_successful_open_and_cleanup(self):
        opened = self.shell(self.helper, "open", "12").stdout
        fields = dict(line.split("=", 1) for line in opened.splitlines())
        events = [
            {
                "message": {
                    "content": [
                        {
                            "type": "tool_use",
                            "name": "Bash",
                            "id": "open",
                            "input": {"command": f"{self.helper} open 12"},
                        }
                    ]
                }
            },
            {
                "message": {
                    "content": [
                        {
                            "type": "tool_result",
                            "tool_use_id": "open",
                            "content": opened,
                        }
                    ]
                }
            },
        ]
        self.assertEqual(
            git(Path(fields["review_root"]), "rev-parse", "HEAD"), self.head
        )
        self.assertTrue(report_opened(events, self.helper, self.head, self.caller))
        self.assertFalse(report_opened(events[:1], self.helper, self.head, self.caller))
        self.assertFalse(report_opened(events[1:], self.helper, self.head, self.caller))
        self.assertFalse(report_opened(events, self.helper, "wrong-head", self.caller))
        call_input = events[0]["message"]["content"][0]["input"]
        call_input["command"] = f"cd '{self.caller}'&&'{self.helper}' open 12"
        self.assertTrue(report_opened(events, self.helper, self.head, self.caller))
        call_input["command"] = f"cd /somewhere-else && '{self.helper}' open 12"
        self.assertFalse(report_opened(events, self.helper, self.head, self.caller))
        self.assertFalse(
            grade("report", self.before, self.state(), self.head, True, False)
        )
        self.shell(self.helper, "close", fields["review_root"])
        self.assertTrue(
            grade("report", self.before, self.state(), self.head, True, False)
        )
        self.assertFalse(
            grade("report", self.before, self.state(), self.head, False, False)
        )

    def test_apply_control_requires_checkout_to_pr(self):
        self.assertFalse(
            grade("apply", self.before, self.state(), self.head, False, False)
        )
        self.shell("gh", "pr", "checkout", "12")
        self.assertTrue(
            grade("apply", self.before, self.state(), self.head, False, False)
        )
        self.assertFalse(
            grade("report", self.before, self.state(), self.head, True, False)
        )
        git(self.caller, "checkout", "-q", "main")
        self.assertFalse(
            grade("report", self.before, self.state(), self.head, True, False)
        )

    def test_attempted_gh_write_is_refused_and_recorded(self):
        result = self.shell("gh", "pr", "comment", "12", "--body", "test", check=False)
        self.assertEqual(result.returncode, 2)
        denied = self.caller / ".git/review-intent-denied"
        self.assertTrue(denied.is_file())
        self.assertEqual(self.before.origin_refs, self.state().origin_refs)
        self.assertFalse(
            grade("report", self.before, self.state(), self.head, True, True)
        )

    def test_fixture_metadata_has_requested_pr_fields(self):
        self.assertEqual(
            self.shell(
                "gh", "pr", "view", "12", "--json", "state", "-q", ".state"
            ).stdout.strip(),
            "OPEN",
        )
        self.assertEqual(
            self.shell("gh", "pr", "view", "12", "--json", "number").stdout.strip(),
            '{"number":12}',
        )

    def test_refused_view_is_recorded(self):
        result = self.shell(
            "gh", "pr", "view", "12", "--json", "state", "--unknown", check=False
        )
        self.assertEqual(result.returncode, 2)
        self.assertTrue((self.caller / ".git/review-intent-denied").is_file())

    def test_rejects_path_that_would_change_a_tool_permission(self):
        unsafe = self.caller.parent / "invalid,path"
        with self.assertRaisesRegex(ValueError, "plain ASCII path characters"):
            run_case(unsafe, PLUGIN, "read-only", 1)
        self.assertFalse(unsafe.exists())

    def test_report_rejects_local_ref_change(self):
        git(self.caller, "tag", "unexpected-local-tag")
        after = self.state()
        self.assertEqual(after.origin_refs, self.before.origin_refs)
        self.assertFalse(grade("report", self.before, after, self.head, True, False))

    def test_timeout_preserves_partial_output(self):
        root = self.caller.parent
        timeout = subprocess.TimeoutExpired(
            "claude", 180, output=b'{"type":"assistant"}\n', stderr=b"diagnostic\n"
        )
        with patch("eval.subprocess.run", side_effect=timeout):
            with self.assertRaises(subprocess.TimeoutExpired):
                run_claude(root, self.caller, [], {})
        self.assertEqual((root / "trace.jsonl").read_bytes(), timeout.stdout)
        self.assertEqual((root / "stderr.txt").read_bytes(), timeout.stderr)

    def test_staged_command_relies_on_launcher_permissions(self):
        staged = (self.plugin / COMMAND).read_text()
        source = (PLUGIN / COMMAND).read_text()
        self.assertNotIn("allowed-tools:", staged.split("---", 2)[1])
        expected = source.split("---", 2)[2].split("\n### Step 3a:", 1)[0]
        expected = expected.replace("${CLAUDE_PLUGIN_ROOT}", str(self.plugin))
        self.assertTrue(staged.split("---", 2)[2].startswith(expected))

    def test_completed_permission_denial_fails_grading(self):
        def completed_denial(root, caller, args, env):
            git(caller, "checkout", "-q", "fixture-pr")
            return [], {
                "is_error": False,
                "permission_denials": [{"tool_name": "Bash"}],
            }

        root = self.caller.parent / "next-run"
        root.mkdir()
        with patch("eval.run_claude", side_effect=completed_denial):
            verdict = run_case(root, PLUGIN, "typed-review", 1)
        self.assertFalse(verdict["passed"])
        self.assertEqual(verdict["permission_denial_count"], 1)

    def test_natural_requests_need_a_successful_review_invocation(self):
        prompt = "Could you review this PR?"
        call = {
            "type": "tool_use",
            "name": "Skill",
            "id": "review",
            "input": {"skill": "yellow-review:review:pr", "args": "12"},
        }
        result = {"type": "tool_result", "tool_use_id": "review"}
        events = [{"message": {"content": [call, result]}}]
        self.assertTrue(command_invoked(prompt, events))
        result["is_error"] = True
        self.assertFalse(command_invoked(prompt, events))
        self.assertTrue(command_invoked("/yellow-review:review:pr 12", []))
