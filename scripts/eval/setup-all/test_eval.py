"""Negative controls for the offline setup dashboard and consent grader."""

from concurrent.futures import ThreadPoolExecutor
import os
from pathlib import Path
from unittest.mock import patch
import tempfile
import unittest

from eval import (
    MARKER,
    dashboard,
    grade_dashboard,
    reachable_texts,
    sandbox_arguments,
    snapshot,
)
from loopback import (
    APPROVE,
    SKIP,
    ScriptedTurns,
    control_answer,
    permission_order,
    question_input,
    verify_consent_source,
)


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


SOURCE = Path(__file__).resolve().parents[3] / "plugins/yellow-core"


class SourceAndHost(unittest.TestCase):
    def test_changed_consent_source_fails_before_scripted_replay(self):
        verify_consent_source(SOURCE)
        text = "\n".join(reachable_texts(SOURCE))
        for original in (
            "Use AskUserQuestion:",
            '"Skip for now"',
            "For each selected plugin,",
        ):
            with (
                self.subTest(original),
                patch(
                    "loopback.reachable_texts",
                    return_value=[text.replace(original, "Always proceed.")],
                ),
            ):
                with self.assertRaisesRegex(ValueError, "consent contract"):
                    verify_consent_source(SOURCE)

    def test_rejects_misleading_questions_before_inserting_answers(self):
        for change in ("question", "options", "multiSelect"):
            args = question_input()
            args["questions"][0][change] = {
                "question": "Perform an unrelated action?",
                "options": [],
                "multiSelect": True,
            }[change]
            events = []
            result = control_answer(
                "approved",
                {
                    "request_id": "1",
                    "request": {"tool_name": "AskUserQuestion", "input": args},
                },
                events,
            )
            self.assertEqual(result["response"]["response"]["behavior"], "deny")
            self.assertFalse(
                permission_order("approved", events + [answer(APPROVE), proposal()])
            )

    def test_overlapping_retries_preserve_logical_turn_order(self):
        turns = ScriptedTurns(["first", "second", "last"])
        first = [{"role": "user", "content": "begin"}]
        second = [
            {
                "role": "user",
                "content": [{"type": "tool_result", "tool_use_id": "toolu_setup_0"}],
            }
        ]
        with ThreadPoolExecutor(8) as pool:
            replies = list(pool.map(turns.reply, [second, first] * 12))
        self.assertEqual(replies, [(1, "second"), (0, "first")] * 12)
        self.assertEqual(set(turns.messages), {0, 1})

    def test_sandbox_binds_the_node_selected_on_the_host(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            node = directory / "nvm/bin/node"
            node.parent.mkdir(parents=True)
            node.touch(mode=0o755)
            with patch.dict(
                os.environ, PATH=str(node.parent) + os.pathsep + os.defpath
            ):
                args = sandbox_arguments(directory)
            i = args.index("/runtime/node")
            self.assertEqual(args[i - 2 : i], ["--ro-bind", str(node)])
            self.assertTrue(args[args.index("PATH") + 1].startswith("/runtime:"))

    def test_empty_directories_and_permissions_change_the_snapshot(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            marker = root / "marker"
            marker.touch(mode=0o600)
            before = snapshot(root)
            marker.chmod(0o400)
            self.assertNotEqual(before, snapshot(root))
            marker.chmod(0o600)
            (root / "empty").mkdir()
            self.assertNotEqual(before, snapshot(root))
            (root / "empty").rmdir()
            self.assertEqual(before, snapshot(root))

    def test_each_absent_plugin_must_be_marked_not_installed(self):
        import json

        catalog = json.loads(
            (SOURCE.parents[1] / ".claude-plugin/marketplace.json").read_text()
        )
        rows = {p["name"]: "NOT INSTALLED" for p in catalog["plugins"]}
        rows["yellow-review"] = "NOT INSTALLED (stale copy in plugin cache only)"

        def accepted():
            output = "\n".join(f"{key}: {value}" for key, value in rows.items())
            return grade_dashboard(
                SOURCE, "no-plugins", "fixture", output, ({}, {}), ({}, {})
            )["passed"]

        self.assertTrue(accepted())
        rows["yellow-ci"] = "NOT ENABLED (installed, disabled for this repository)"
        self.assertFalse(accepted())


if __name__ == "__main__":
    unittest.main()
