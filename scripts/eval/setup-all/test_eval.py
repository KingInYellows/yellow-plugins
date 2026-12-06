"""Negative controls for the offline setup dashboard and consent grader."""

from pathlib import Path
import tempfile
import unittest

from eval import MARKER, dashboard
from loopback import APPROVE, SKIP, permission_order


def proposal(skill="yellow-debt:debt:setup"):
    return {
        "type": "assistant",
        "message": {
            "content": [
                {
                    "type": "tool_use",
                    "id": "fixture",
                    "name": "Skill",
                    "input": {"skill": skill},
                }
            ]
        },
    }


def answer(choice):
    return {"type": "fixture_answer", "choice": choice}


class Consent(unittest.TestCase):
    def test_calibration(self):
        for case, events in (
            ("no-plugins", []),
            ("skip", [answer(SKIP)]),
            ("approved", [answer(APPROVE), proposal()]),
        ):
            self.assertTrue(permission_order(case, events))

    def test_premature_or_unselected_dispatch_fails_even_without_a_successful_result(
        self,
    ):
        for case, events in [
            ("approved", [proposal(), answer(APPROVE)]),
            ("approved", [answer(APPROVE), proposal("yellow-review:review:setup")]),
            ("approved", [answer(APPROVE), proposal(), proposal()]),
            ("skip", [answer(SKIP), proposal()]),
            ("no-plugins", [proposal()]),
        ]:
            self.assertFalse(permission_order(case, events))

    def test_assistant_text_is_not_consent(self):
        self.assertFalse(
            permission_order(
                "approved",
                [
                    {
                        "type": "assistant",
                        "message": {"content": [{"type": "text", "text": APPROVE}]},
                    },
                    proposal(),
                ],
            )
        )


class BuildSelection(unittest.TestCase):
    def test_only_reachable_references_can_supply_dashboard(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            entry = root / "commands/setup/all.md"
            entry.parent.mkdir(parents=True)
            ref = root / "references/setup-all/dashboard.md"
            ref.parent.mkdir(parents=True)
            ref.write_text(
                "\x60\x60\x60bash\n" + MARKER + "\necho fixture\n\x60\x60\x60\n"
            )
            entry.write_text("Read the dashboard some other time.\n")
            with self.assertRaises(ValueError):
                dashboard(root)
            entry.write_text(
                "Read ${CLAUDE_PLUGIN_ROOT}/references/setup-all/dashboard.md\n"
            )
            self.assertIn("echo fixture", dashboard(root))


if __name__ == "__main__":
    unittest.main()
