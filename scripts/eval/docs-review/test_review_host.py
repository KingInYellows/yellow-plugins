"""Check the scripted replay's inputs without starting a CLI or server."""

import unittest
from unittest.mock import patch

from loopback import PLUGIN, check_command, drive, stopped


class ReviewHostTest(unittest.TestCase):
    source = (PLUGIN / "commands/docs/review.md").read_text()

    def test_command_matches_the_reviewed_script(self):
        self.assertFalse(check_command(self.source))

    def test_removing_timer_cleanup_invalidates_the_replay(self):
        changed = self.source.replace("stop the timer if it is still running", "")
        with self.assertRaisesRegex(ValueError, "Wait gate changed"):
            check_command(changed)

    def test_tools_must_be_declared_by_the_command(self):
        for tool in ("Read", "TaskStop", "Bash", "Agent"):
            changed = self.source.replace(f"  - {tool}\n", "")
            with self.subTest(tool=tool), self.assertRaisesRegex(ValueError, tool):
                check_command(changed)

    def test_equivalent_yaml_declares_the_same_tools(self):
        for form in ('  - "TaskStop"', "  - 'TaskStop'", "  - TaskStop  # stops the timer",
                     "  # stops the timer\n  - TaskStop"):
            with self.subTest(form=form):
                self.assertFalse(check_command(self.source.replace("  - TaskStop", form, 1)))
        with self.assertRaisesRegex(ValueError, "TaskStop"):
            check_command(self.source.replace("  - TaskStop", "  # - TaskStop", 1))

    def test_a_denied_stop_does_not_count(self):
        def messages(**stop):
            return [
                {"role": "user", "content": [{"type": "tool_result", "content": "with ID: t1",
                                              "tool_use_id": "toolu_lead_timer"}]},
                {"role": "assistant", "content": [{"type": "tool_use", "name": "TaskStop",
                                                   "id": "toolu_lead_stop_timer",
                                                   "input": {"task_id": "t1"}}]},
                {"role": "user", "content": [{"type": "tool_result", "content": "Stopped t1",
                                              "tool_use_id": "toolu_lead_stop_timer", **stop}]}]
        self.assertTrue(stopped(messages(), "timer"))
        self.assertFalse(stopped(messages(is_error=True), "timer"))
        self.assertFalse(stopped(messages()[:1], "timer"))

    @patch("review_host.subprocess.Popen")
    def test_session_grants_cover_only_synthetic_messages(self, popen):
        popen.return_value.stdout = []
        for case in ("deadline", "duplicate", "late-notice"):
            drive(PLUGIN, PLUGIN, case, 0, False)
            args = popen.call_args.args[0]
            if case == "deadline":
                self.assertNotIn("--allowedTools", args)
            else:
                self.assertEqual(args[args.index("--allowedTools") + 1], "SendMessage")
