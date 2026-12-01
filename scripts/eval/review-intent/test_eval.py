import os
import subprocess
import tempfile
import unittest
from pathlib import Path

from eval import (
    HELPER,
    PLUGIN,
    command_invoked,
    fixture,
    git,
    git_env,
    grade,
    report_opened,
    snapshot,
    stage,
)


class ReviewIntentFixture(unittest.TestCase):
    def setUp(self):
        root = self.enterContext(tempfile.TemporaryDirectory())
        self.caller, self.remote, self.head = fixture(Path(root))
        plugin, _, shim = stage(Path(root), PLUGIN)
        self.helper = plugin / HELPER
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
        self.assertTrue(report_opened(events, self.helper, self.head))
        self.assertFalse(report_opened(events[:1], self.helper, self.head))
        self.assertFalse(report_opened(events[1:], self.helper, self.head))
        self.assertFalse(report_opened(events, self.helper, "wrong-head"))
        self.assertFalse(report_opened(events, Path("different-helper"), self.head))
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
        self.assertEqual(self.before.refs, self.state().refs)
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
