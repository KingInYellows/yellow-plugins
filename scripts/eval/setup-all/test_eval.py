"""Negative controls for the offline setup dashboard and consent grader."""

from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
from unittest.mock import patch
import tempfile
import unittest

from eval import (
    MARKER,
    SECTION_HEADER,
    dashboard,
    grade_dashboard,
    reachable_texts,
    sandbox_arguments,
    snapshot,
)
from loopback import (
    APPROVE,
    QUESTION,
    SKIP,
    ScriptedTurns,
    control_answer,
    permission_order,
    question_input,
    verify_consent_source,
)


def question(qid="q_setup"):
    return {
        "type": "assistant",
        "message": {
            "content": [
                {
                    "type": "tool_use",
                    "id": qid,
                    "name": "AskUserQuestion",
                    "input": question_input(),
                }
            ]
        },
    }


def question_result(qid="q_setup", choice=APPROVE, is_error=False):
    text = (
        f'User has answered your questions: "{QUESTION}"="{choice}".'
        if choice is not None
        else "Tool execution failed."
    )
    return {
        "type": "user",
        "message": {
            "content": [
                {
                    "type": "tool_result",
                    "tool_use_id": qid,
                    "is_error": is_error,
                    "content": text,
                }
            ]
        },
    }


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
            ("skip", [question(), answer(SKIP), question_result(choice=SKIP)]),
            ("approved", [question(), answer(APPROVE), question_result(choice=APPROVE), proposal()]),
        ):
            self.assertTrue(permission_order(case, events))

    def test_premature_or_unselected_dispatch_fails_even_without_a_successful_result(
        self,
    ):
        for case, events in [
            ("approved", [proposal(), question(), answer(APPROVE), question_result(choice=APPROVE)]),
            ("approved", [question(), answer(APPROVE), question_result(choice=APPROVE), proposal("yellow-review:review:setup")]),
            ("approved", [question(), answer(APPROVE), question_result(choice=APPROVE), proposal(), proposal()]),
            ("skip", [question(), answer(SKIP), question_result(choice=SKIP), proposal()]),
            ("no-plugins", [proposal()]),
        ]:
            self.assertFalse(permission_order(case, events))

    def test_error_or_mismatched_question_result_fails_after_valid_control_answer(self):
        for case, events in [
            ("approved", [question(), answer(APPROVE), question_result(choice=APPROVE, is_error=True), proposal()]),
            ("approved", [question(), answer(APPROVE), question_result(choice=SKIP), proposal()]),
            ("approved", [question(), answer(APPROVE), proposal()]),
            ("skip", [question(), answer(SKIP), question_result(choice=SKIP, is_error=True)]),
            ("skip", [question(), answer(SKIP), question_result(choice=APPROVE)]),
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
        skip_line = 'If the user picks **"Skip for now"**, display the dashboard summary and stop.'
        for label, mutated in (
            ("missing ask", text.replace("Use AskUserQuestion:", "Always proceed.")),
            ("missing skip", text.replace('"Skip for now"', "Always proceed.")),
            ("missing skill", text.replace("For each selected plugin,", "Always proceed.")),
            ("commented skip", text.replace(skip_line, f"<!-- {skip_line} -->")),
            ("fenced skip", text.replace(skip_line, f"```md\n{skip_line}\n```")),
        ):
            with (
                self.subTest(label),
                patch("loopback.reachable_texts", return_value=[mutated]),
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
                permission_order(
                    "approved",
                    events + [question(), answer(APPROVE), question_result(choice=APPROVE), proposal()],
                )
            )

    def test_scripted_turns_require_matching_non_error_answer_before_advancing(self):
        calls = [("AskUserQuestion", question_input()), ("Skill", {"skill": "yellow-debt:debt:setup"}), "done"]
        turns = ScriptedTurns(calls, expected_choice=APPROVE)
        err = [{"role": "user", "content": [{"type": "tool_result", "tool_use_id": "toolu_setup_0", "is_error": True, "content": APPROVE}]}]
        wrong = [{"role": "user", "content": [{"type": "tool_result", "tool_use_id": "toolu_setup_0", "content": SKIP}]}]
        good = [{"role": "user", "content": [{"type": "tool_result", "tool_use_id": "toolu_setup_0", "content": f'"{QUESTION}"="{APPROVE}"'}]}]
        self.assertEqual(turns.reply(err)[0], 0)
        self.assertEqual(turns.reply(wrong)[0], 0)
        self.assertEqual(turns.reply(good)[0], 1)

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

    def test_installed_section_rejects_duplicates_unexpected_and_out_of_section_rows(
        self,
    ):
        catalog = json.loads(
            (SOURCE.parents[1] / ".claude-plugin/marketplace.json").read_text()
        )
        rows = {p["name"]: "NOT INSTALLED" for p in catalog["plugins"]}
        rows["yellow-review"] = "NOT INSTALLED (stale copy in plugin cache only)"

        def grade_lines(body_lines, prefix=f"{SECTION_HEADER}\nplugin_source: claude plugin list --json\n"):
            output = prefix + "\n".join(body_lines)
            return grade_dashboard(
                SOURCE, "no-plugins", "fixture", output, ({}, {}), ({}, {})
            )["passed"]

        base_lines = [f"{k}: {v}" for k, v in rows.items()]
        self.assertTrue(grade_lines(base_lines))
        self.assertFalse(grade_lines(base_lines, prefix="=== Runtime ===\n"))
        self.assertFalse(grade_lines(["yellow-debt: installed", *base_lines]))
        self.assertFalse(grade_lines([*base_lines, "unknown-plugin: NOT INSTALLED"]))
        bad = {**rows, "yellow-ci": "NOT ENABLED (installed, disabled for this repository)"}
        self.assertFalse(grade_lines([f"{k}: {v}" for k, v in bad.items()]))


if __name__ == "__main__":
    unittest.main()
