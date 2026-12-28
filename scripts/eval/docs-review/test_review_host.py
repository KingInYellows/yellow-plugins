"""Check the scripted replay's inputs without starting a CLI or server."""

import unittest
from unittest.mock import patch

from loopback import PLUGIN, check_command, drive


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
