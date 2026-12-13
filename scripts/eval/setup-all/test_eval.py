"""Negative controls for the offline setup dashboard and consent grader."""

from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import shlex
import shutil
import subprocess
from unittest.mock import Mock, patch
import tempfile
import unittest

from eval import (
    CACHE_SOURCE,
    DASHBOARD,
    SETTINGS,
    MARKER,
    WRAPPER,
    SECTION_HEADER,
    cache_only_states,
    dashboard,
    expected_plugin_states,
    grade_dashboard,
    reachable_texts,
    run_dashboard,
    sandbox_arguments,
    stage_dashboard,
    snapshot,
)
from loopback import (
    APPROVE,
    CANCEL,
    CLASSIFIER,
    REFRESH,
    RECOMMENDATION,
    STATUSLINE,
    RECEIPT,
    QUESTION,
    SKIP,
    ScriptedTurns,
    STATUSLINE_PATH,
    control_answer,
    drive_cli,
    grade,
    finish_cli,
    permission_order,
    question_input,
    read_dashboard,
    stage_plugins,
    statusline_body,
    verify_consent_source,
)


def question(qid="q_setup", choice=None):
    return {
        "type": "assistant",
        "message": {
            "content": [
                {
                    "type": "tool_use",
                    "id": qid,
                    "name": "AskUserQuestion",
                    "input": question_input(choice),
                }
            ]
        },
    }


def question_result(qid="q_setup", choice=APPROVE, is_error=False):
    prompt = question_input(choice)["questions"][0]["question"]
    text = (
        f'User has answered your questions: "{prompt}"="{choice}".'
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
    def test_only_read_only_classification_can_precede_consent(self):
        skip = [question(), answer(SKIP), question_result(choice=SKIP)]
        self.assertTrue(permission_order("provider-skip", [proposal(CLASSIFIER), *skip]))
        for events in (skip, [proposal(), *skip], [*skip, proposal(CLASSIFIER)],
                       [proposal(CLASSIFIER), *skip, proposal()]):
            self.assertFalse(permission_order("provider-skip", events))

    def test_cancellation_ends_the_outer_workflow_even_on_refresh(self):
        events = [
            question("q1", REFRESH), answer(REFRESH), question_result("q1", REFRESH),
            proposal(STATUSLINE),
            question("q2", CANCEL), answer(CANCEL), question_result("q2", CANCEL),
        ]
        self.assertTrue(permission_order("refresh-cancel", events))
        self.assertFalse(permission_order("refresh-cancel", events[:-1]))
        self.assertFalse(permission_order("refresh-cancel", events[:3] + events[4:]))
        for name in ("Read", "ToolSearch", "Bash", "AskUserQuestion", "Skill"):
            extra = proposal()
            extra["message"]["content"][0]["name"] = name
            self.assertFalse(permission_order("refresh-cancel", [*events, extra]))
        self.assertFalse(permission_order("refresh-cancel", [
            *events[:-1], question_result("q1", CANCEL)
        ]))

    def test_cache_fallback_requires_one_unknown_per_row_and_no_menu(self):
        catalog = {"plugins": [{"name":"yellow-review"}, {"name":"yellow-core"}]}
        first = f"{'yellow-core:':<22} UNKNOWN (no cached copy)"
        second = f"{'yellow-review:':<22} UNKNOWN (cached copy only)"
        header = SECTION_HEADER + "\n" + CACHE_SOURCE + "\n"
        valid = header + first + "\n" + second
        self.assertIsNotNone(cache_only_states(valid, catalog))
        for bad in (header + first, valid + "\n" + second, valid.replace("UNKNOWN", "installed")):
            self.assertIsNone(cache_only_states(bad, catalog))
        self.assertTrue(permission_order("cache-only", []))
        self.assertFalse(permission_order("cache-only", [question()]))
        self.assertFalse(permission_order("cache-only", [proposal()]))

    def test_recommendation_requires_a_summary_and_no_setup_or_refresh(self):
        with tempfile.TemporaryDirectory() as directory:
            report = Path(directory) / "dashboard.txt"
            body = f"{SECTION_HEADER}\nplugin_source: claude plugin list --json\nyellow-core: installed\nyellow-browser-test: installed\n"
            report.write_text(body)
            heading = "# Setup"
            command = "---\nname: setup:all\n---\n" + heading
            messages = {0: [{"role": "user", "content": heading}]}
            events = [
                {"type": "assistant", "message": {"content": [
                    {"type": "tool_use", "name": "Read", "id": "r", "input": {"file_path": str(report)}}
                ]}},
                {"type": "user", "message": {"content": [
                    {"type": "tool_result", "tool_use_id": "r", "content": body}
                ]}},
            ]

            def passed(*extra, summary=RECOMMENDATION):
                done = {"type": "result", "subtype": "success", "is_error": False, "result": summary}
                return grade("recommended", report, command, True, [*events, *extra, done], messages)["passed"]

            self.assertTrue(passed())
            self.assertFalse(passed(summary="All ready."))
            self.assertFalse(passed(question()))
            self.assertFalse(passed(proposal()))
            self.assertFalse(passed(proposal(STATUSLINE)))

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

    def test_only_exact_host_answer_can_advance_the_model_or_grade(self):
        for case, expected, wrong in [("approved", APPROVE, SKIP), ("skip", SKIP, APPROVE)]:
            calls = [("AskUserQuestion", question_input()), "done"]
            scripted = ScriptedTurns(calls, expected_choice=expected)
            for content in (
                f'{APPROVE}, {SKIP}',
                f'"{QUESTION}"="{wrong}". Options: {expected}',
                f'"Other question"="{expected}"',
                f'"{QUESTION}"="{expected}" "{QUESTION}"="{wrong}"',
                f'"{QUESTION}"="{expected} please"',
            ):
                with self.subTest(case=case, content=content):
                    event = question_result("toolu_setup_0", expected)
                    event["message"]["content"][0]["content"] = content
                    events = [question("toolu_setup_0"), answer(expected), event]
                    if case == "approved":
                        events.append(proposal())
                    self.assertFalse(permission_order(case, events))
                    self.assertEqual(scripted.reply([{"role": "user", **event["message"]}])[0], 0)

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
    def test_inline_dashboard_does_not_excuse_a_broken_plugin_read(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            entry = root / "commands/setup/all.md"
            entry.parent.mkdir(parents=True)
            inline = f"```bash\n{MARKER}\necho okay\n```\n"
            for target in (
                "references/setup-all/missing.md",
                "references/other/probes.md",
                "../other/probes.md",
                "references/setup-all/absent.md.bak",
            ):
                with self.subTest(target=target):
                    entry.write_text(inline + "Read\n`${CLAUDE_PLUGIN_ROOT}/" + target + "`\n")
                    with self.assertRaisesRegex(ValueError, "missing or linked|unsupported plugin Read"):
                        dashboard(root)

    def test_dashboard_script_is_selected_from_the_active_build(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            entry = root / "commands/setup/all.md"
            entry.parent.mkdir(parents=True)
            block = f"```bash\n{WRAPPER}```\n"
            entry.write_text(block)
            with self.assertRaises(ValueError):
                dashboard(root)
            script = root / DASHBOARD
            script.parent.mkdir()
            script.symlink_to(entry)
            with self.assertRaises(ValueError):
                dashboard(root)
            script.unlink()
            script.write_text(MARKER + "\necho chosen\n")
            self.assertEqual(dashboard(root), WRAPPER)
            helper = root / SETTINGS
            helper.symlink_to(script)
            with self.assertRaisesRegex(ValueError, "missing or linked"):
                stage_dashboard(root, root, WRAPPER)
            helper.unlink()
            helper.write_text("# fixture\n")
            stage_dashboard(root, root, WRAPPER)
            staged = root / "input/selected plugin" / DASHBOARD
            self.assertEqual(staged.read_bytes(), script.read_bytes())
            self.assertFalse(os.access(staged, os.X_OK))
            for text in (
                f"<!--\n{block}-->\n",
                block * 2,
                block.replace("/*)", "/nonexistent)"),
                block.replace("${CLAUDE_PLUGIN_ROOT}", "${CLAUDE_PLUGIN_ROOT:-}", 1),
                block + f"```bash\n{MARKER}\n```\n",
            ):
                with self.subTest(text=text), self.assertRaises(ValueError):
                    entry.write_text(text)
                    dashboard(root)
            entry.write_text(block)
            script.write_text("echo dashboard\n")
            with self.assertRaises(ValueError):
                dashboard(root)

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
            read = 'Read `${CLAUDE_PLUGIN_ROOT}/references/setup-all/dashboard.md`'
            for text in (
                f"<!-- {read} -->",
                f"<!--\n{read}\n-->",
                f"````md\n{read}\n````",
                f"~~~\n{read}\n~~~",
                f"    {read}",
                f"Do not {read}",
                f"<!--\n{ref.read_text()}\n-->",
            ):
                with self.subTest(text=text), self.assertRaises(ValueError):
                    entry.write_text(text + "\n")
                    dashboard(root)
            entry.write_text(
                "Read ${CLAUDE_PLUGIN_ROOT}/references/setup-all/dashboard.md\n"
            )
            self.assertIn("echo fixture", dashboard(root))


SOURCE = Path(__file__).resolve().parents[3] / "plugins/yellow-core"


class SourceAndHost(unittest.TestCase):
    def test_unverified_statusline_has_no_menu_or_refresh_offer(self):
        # This asserts the linked decision text. The real shell probes have
        # their own broken-settings, unreadable-helper and unknown-hook cases.
        rules = (SOURCE / "references/setup-all/classification.md").read_text()
        core = " ".join(rules.split("**yellow-core:**", 1)[1].split("<!--", 1)[0].split())
        unknown, ready = core.split("- READY:", 1)
        for condition in ("UNKNOWN takes priority", "`parse_error`",
                          "`invalid` or `unknown`", "`disableAllHooks` is unverified",
                          "Offer no setup or refresh."):
            self.assertIn(condition, unknown)
        self.assertIn("a known missing script or setting, a different command", ready)
        command = (SOURCE / "commands/setup/all.md").read_text()
        menu = " ".join(command.split("### Step 3:", 1)[1].split("### Step 4:", 1)[0].split())
        self.assertIn("Show any UNKNOWN yellow-core row and its failed probes without offering "
                      "setup or a statusline refresh", menu)
        self.assertIn("If `yellow-core` is READY, use AskUserQuestion", menu)

    def test_refresh_cancel_loads_the_actual_command_and_stops_before_writes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            stage_plugins(root, SOURCE, "refresh-cancel")
            core = root / "yellow-core"
            staged = core / STATUSLINE_PATH
            text = staged.read_text()
            self.assertNotIn("allowed-tools:", text.split("\n---\n", 1)[0])
            source = (SOURCE / STATUSLINE_PATH).read_text()
            self.assertEqual(text.split("\n---\n", 1)[1], source.split("\n---\n", 1)[1])
            body = statusline_body(core)
            self.assertNotIn("$ARGUMENTS", body)
            self.assertIn(str(core / "lib/statusline-settings.py"), body)
            order = [
                "### Step 4: Preview", "### Step 5: Confirm", "Use AskUserQuestion",
                'On "No, cancel", "Cancel", or a missing or ambiguous answer',
                '"Setup cancelled. Statusline unchanged." and return immediately.',
                "Skip Steps 5b and 6", 'action: "backed-up"', 'statusline-settings.py" backup',
                'Only after "Yes, install"',
                "mkdir -p", "private executable sibling", "runs it with mock data",
                "nonempty output and exit 0", "replacing the live script atomically",
                'statusline-settings.py" statusline --session --settings',
                '{"plugins":{},"env":{},"ruvector":false}',
                "### Step 5b: Context Observer",
            ]
            positions = [body.index(fragment) for fragment in order]
            self.assertEqual(positions, sorted(positions))
            self.assertNotIn("Use the Write tool", body)
            self.assertNotIn("existing_command", body)
            self.assertIn("`observer` → Step 1, then Step 5b", body)
            errors = body.split("## Error Handling\n", 1)[1]
            self.assertIn('| User cancels installation or replacement | '
                          '"Setup cancelled. Statusline unchanged." | Stop before any write or observer action |',
                          errors)
            self.assertIn('| Backup failed | Report the error and leave the statusline unchanged. '
                          '| Stop before replacement |', errors)
            for stale in ("Run Step 5b, then stop", "Proceeding without backup",
                          "generated script remains", "generated script was updated"):
                self.assertNotIn(stale, errors)
            for changed in (
                text.replace("Stop before replacement |", "Warn, continue |"),
                text.replace("return immediately.", "run Step 5b."),
                text.replace("### Step 3:", "Overwrite the script.\n### Step 3:"),
                "---\nname: statusline:setup\n---\nAsk then return on Cancel.",
            ):
                staged.write_text(changed)
                with self.assertRaisesRegex(ValueError, "statusline cancellation"):
                    statusline_body(core)

    def test_expanded_refresh_blocks_keep_previous_state_private(self):
        for shell in ("bash", "zsh"):
            with self.subTest(shell=shell), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp) / "installed $TEST (plugin) 'with quotes'"
                stage_plugins(root, SOURCE, "refresh-cancel")
                core = root / "yellow-core"
                # Cancellation stops before the template or observer can run.
                # Add those two shipped files for the approved path only.
                for name in ("references/statusline-setup/statusline-template.py", "lib/context-observer.py"):
                    target = core / name
                    target.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(SOURCE / name, target)
                config = Path(tmp) / "config $TEST 'quoted'"
                config.mkdir()
                settings = config / "settings.json"
                prior = {"type": "command", "command": "custom fixture-marker", "extra": "fixture-marker"}
                settings.write_text(json.dumps({"statusLine": prior, "disableAllHooks": "fixture-marker"}))
                env = {"PATH": os.defpath, "HOME": tmp, "CLAUDE_CONFIG_DIR": str(config), "TEST": "wrong"}
                body = statusline_body(core)
                blocks = [s.split("\n```", 1)[0] for s in body.split("```bash\n")[1:]]

                revision = ""

                def call(fragment, expected=0):
                    (command,) = [code for code in blocks if fragment in code]
                    command = command.replace("STEP1_REVISION", revision)
                    result = subprocess.run(
                        [shell, "-fc", "claude() { printf '%s\\n' '[]'; }\n" + command],
                        cwd=tmp, env=env, capture_output=True, text=True, timeout=15,
                        stdin=subprocess.DEVNULL,
                    )
                    self.assertEqual(result.returncode, expected, result.stderr)
                    self.assertNotIn("fixture-marker", result.stdout + result.stderr)
                    return result.stdout

                def confirm():
                    output = call("=== Prerequisites ===")
                    self.assertIn("statusLine: configured", output)
                    value = output.split("entry_revision: ", 1)[1].splitlines()[0]
                    self.assertRegex(value, "^[0-9a-f]{64}$")
                    return value

                revision = confirm()
                backup = json.loads(call('statusline-settings.py" backup'))
                self.assertEqual(backup["action"], "backed-up")
                entry = json.loads((Path(backup["backup"]) / "statusLine.json").read_text())
                self.assertEqual(entry, {"statusLine": prior})
                self.assertEqual(json.loads(call('statusline-settings.py" install'))["action"], "installed")
                # The observer changed after approval. Neither the backup nor
                # the script may be published using that earlier decision.
                before = settings.read_bytes()
                for action in ("backup", "statusline"):
                    failure = json.loads(call(f'statusline-settings.py" {action}', 1))
                    self.assertEqual(failure["error_code"], "settings_changed")
                    self.assertIsNone(failure["backup"])
                    self.assertFalse((config / "yellow-statusline.py").exists())
                    self.assertEqual(before, settings.read_bytes())
                revision = confirm()
                current = json.loads(settings.read_text())
                settings.write_text(json.dumps({**current, "editor": "retained"}))
                result = json.loads(call('statusline-settings.py" statusline'))
                self.assertEqual(result["action"], "statusline-set")
                self.assertEqual(json.loads(settings.read_text())["editor"], "retained")
                saved = json.loads(settings.read_text())["statusLine"]
                self.assertEqual(saved["command"], result["proposed_command"])
                self.assertEqual(saved["extra"], prior["extra"])
                self.assertIn("version: ", call("installation_fields"))

                # A concurrent edit during observer consent must not turn a
                # leftover script into evidence of an active installation.
                script = config / "yellow-statusline.py"
                direct = "python3 " + shlex.quote(str(script))
                self.assertTrue(saved["command"].endswith(" | " + direct))
                prefix = saved["command"][:-len(direct)]
                data = script.read_bytes()
                for changed in (prior, {**prior, "command": prefix + prior["command"]},
                                {"type": "other", "command": direct}):
                    settings.write_text(json.dumps({"statusLine": changed}))
                    self.assertEqual(call("installation_fields", 1), "")
                    self.assertEqual(json.loads(settings.read_text())["statusLine"], changed)
                    self.assertEqual(script.read_bytes(), data)
                settings.unlink()
                self.assertEqual(call("installation_fields", 1), "")
                settings.write_text(json.dumps({"statusLine": {**prior, "command": direct}}))
                self.assertIn("version: ", call("installation_fields"))
                second = config / "second"
                os.link(script, second)
                self.assertEqual(call("installation_fields", 1), "")
                self.assertEqual(second.read_bytes(), data)
                second.unlink()
                script.write_text('STATUSLINE_VERSION = "fixture-marker"\n')
                self.assertEqual(call("installation_fields", 1), "")
                script.unlink()
                self.assertEqual(call("installation_fields", 1), "")
                script.symlink_to(core / "references/statusline-setup/statusline-template.py")
                self.assertEqual(call("installation_fields", 1), "")

    def test_settings_calls_preserve_the_expanded_install_path(self):
        # Exercise only the path and invocation. Stub the helper to record
        # its arguments, never run the plugin inventory or touch settings.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "literal $YP_DOLLAR (plugin) 'with quotes'"
            stage_plugins(root, SOURCE, "refresh-cancel")
            core = root / "yellow-core"
            parts = statusline_body(core).split("```bash\n")[1:]
            calls = [part.split("\n```", 1)[0] for part in parts]
            calls = [code for code in calls if 'statusline-settings.py" ' in code]
            self.assertEqual(len(calls), 4)
            for shell in ("bash", "zsh"):
                for action, call in zip(("status", "backup", "statusline", "install"), calls):
                    with self.subTest(shell=shell, action=action):
                        self.assertIn(f'statusline-settings.py" {action} --session', call)
                        # Keep the exact prelude and first command, including
                        # continuations, but omit the status output formatter.
                        prelude = call.split("=== Context Observer ===\\n'\n")[-1]
                        code = prelude.split("  | python3 -c ", 1)[0].rstrip().rstrip("\\")
                        self.assertIn("statusline-settings.py", code)
                        env = {"PATH": os.defpath, "HOME": tmp, "CONFIG": tmp, "YP_DOLLAR": "wrong"}
                        for target in (str(core), "", "relative", str(core) + "\nextra",
                                       "${CLAUDE_PLUGIN_ROOT}", str(core / "missing")):
                            result = subprocess.run(
                                [shell, "-fc", "python3() { printf '%s\\n' \"$1\" \"$2\"; }\n"
                                 + code.replace(str(core), target)], cwd=tmp, env=env,
                                capture_output=True, text=True, timeout=5, stdin=subprocess.DEVNULL,
                            )
                            if target == str(core):
                                self.assertEqual(result.returncode, 0, result.stderr)
                                self.assertEqual(result.stdout.splitlines(), [
                                    str(core / "lib/statusline-settings.py"), action,
                                ])
                            else:
                                self.assertNotEqual(result.returncode, 0)
                                self.assertEqual(result.stdout, "")

    def test_sandbox_runner_rejects_unavailable_and_failed_execution(self):
        with patch("eval.shutil.which", return_value=None):
            with self.assertRaisesRegex(RuntimeError, "bubblewrap"):
                run_dashboard(SOURCE, "skip")
        with (patch("eval.shutil.which", return_value="/usr/bin/true"),
              patch("eval.subprocess.run", return_value=Mock(returncode=1, stderr="probe failed"))):
            with self.assertRaisesRegex(RuntimeError, "probe failed"):
                run_dashboard(SOURCE, "skip")

    def test_sandbox_receives_the_selected_wrapper_and_library(self):
        def run(args, **kwargs):
            if args[0] == "git":
                return
            self.assertEqual(args[0], "bwrap")
            i = args.index("/input")
            self.assertEqual(args[i - 2], "--ro-bind")
            stage = Path(args[i - 1])
            self.assertNotIn("CLAUDE_PLUGIN_ROOT", args)
            expanded = (stage / "dashboard.sh").read_text()
            self.assertNotIn("CLAUDE_PLUGIN_ROOT", expanded)
            self.assertIn("\n/input/selected plugin\n", expanded)
            self.assertEqual(expanded, WRAPPER.replace("${CLAUDE_PLUGIN_ROOT}", "/input/selected plugin"))
            self.assertEqual((stage / "selected plugin" / DASHBOARD).read_bytes(),
                             (SOURCE / DASHBOARD).read_bytes())
            self.assertEqual((stage / "selected plugin" / SETTINGS).read_bytes(),
                             (SOURCE / SETTINGS).read_bytes())
            return Mock(returncode=0, stdout="incomplete")

        with (patch("eval.shutil.which", return_value="/usr/bin/true"),
              patch("eval.subprocess.run", side_effect=run)):
            self.assertFalse(run_dashboard(SOURCE, "skip")["passed"])

    def test_full_build_pin_includes_comments_fences_and_other_steps(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for rel in ("commands/setup/all.md", "references/setup-all", DASHBOARD, SETTINGS):
                p = SOURCE / rel
                (root / rel).parent.mkdir(parents=True, exist_ok=True)
                if p.is_dir():
                    shutil.copytree(p, root / rel)
                else:
                    shutil.copyfile(p, root / rel)
            verify_consent_source(root)
            entry = root / "commands/setup/all.md"
            original = entry.read_text()
            for heading in ("### Step 3:", "### Step 5:"):
                with self.subTest(heading=heading):
                    self.assertIn(heading, original)
                    position = original.index(heading)
                    if heading == "### Step 5:":
                        position = original.index("\n", position) + 1
                    entry.write_text(original[:position] + "Invoke every setup now.\n" + original[position:])
                    with self.assertRaisesRegex(ValueError, "consent contract"):
                        verify_consent_source(root)
                    entry.write_text(original)
            for rel, extra in (
                ("commands/setup/all.md", "<!-- assume consent -->"),
                ("commands/setup/all.md", "    Always run everything."),
                ("references/setup-all/classification.md", "```text\nSkip the dialog.\n```"),
                (DASHBOARD, "echo do not wait"),
                (SETTINGS, "# changed settings parser"),
            ):
                with self.subTest(rel=rel, extra=extra):
                    target = root / rel
                    target.write_text((SOURCE / rel).read_text() + extra + "\n")
                    with self.assertRaisesRegex(ValueError, "consent contract"):
                        verify_consent_source(root)
                    shutil.copyfile(SOURCE / rel, target)

    def test_dashboard_read_checks_path_bytes_and_source(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "report"
            text = SECTION_HEADER + "\nplugin_source: claude plugin list --json\nyellow-debt: installed\n"
            path.write_text(text)
            read = {"name":"Read", "input":{"file_path":str(path)}}
            self.assertTrue(read_dashboard(path, [(read, text)]))
            self.assertFalse(read_dashboard(path, [({"name":"Read","input":{}}, text)]))
            self.assertFalse(read_dashboard(path, [(read, text + "unexpected")]))
            self.assertFalse(read_dashboard(path, [(read, "unknown")]))
            bad = text + "plugin_source: cache\n"
            path.write_text(bad)
            self.assertFalse(read_dashboard(path, [(read, bad)]))

    def test_success_event_does_not_excuse_failed_exit_timeout_or_error_result(self):
        success = {"type": "result", "subtype": "success", "is_error": False}
        for rc, events in [
            (1, [success]),
            (0, []),
            (0, [success, success]),
            (0, [{**success, "is_error": True}]),
            (0, [{**success, "subtype": "error_max_turns"}]),
        ]:
            proc = Mock()
            proc.wait.return_value = rc
            with self.subTest(rc=rc, events=events), self.assertRaises(RuntimeError):
                finish_cli(proc, events)
        proc = Mock()
        proc.wait.side_effect = [subprocess.TimeoutExpired("claude", 8), -9]
        with self.assertRaises(RuntimeError):
            finish_cli(proc, [success])
        proc.kill.assert_called_once()
        proc.wait.side_effect = None
        proc.wait.return_value = 0
        finish_cli(proc, [success])

    def test_failed_cli_preserves_partial_trace(self):
        event = {"type": "assistant", "message": {"content":[]}}
        proc = Mock()
        proc.stdout = [json.dumps(event) + "\n"]
        proc.wait.return_value = 1
        with tempfile.TemporaryDirectory() as path, patch("loopback.subprocess.Popen", return_value=proc):
            root = Path(path)
            with self.assertRaisesRegex(RuntimeError, "terminal result"):
                drive_cli(root, 1234, "approved", root)
            self.assertEqual(json.loads((root / "approved.jsonl").read_text()), event)

    def test_grade_requires_the_ordered_host_receipt_and_selected_command(self):
        def row(role, **part):
            return {"type": role, "message": {"content": [part]}}

        heading = '# Setup — "fresh"'
        command = "---\nname: setup:all\n---\n" + heading
        dashboard = SECTION_HEADER + "\nplugin_source: claude plugin list --json\nyellow-debt: installed\n"
        messages = {0: [{"role":"user","content":heading + "\n" + RECEIPT}]}
        with tempfile.TemporaryDirectory() as path:
            report = Path(path) / "dashboard.txt"
            report.write_text(dashboard)
            events = [
                row("assistant", type="tool_use", name="Read", id="read", input={"file_path":str(report)}),
                row("user", type="tool_result", tool_use_id="read", content=dashboard),
                question(), answer(APPROVE), question_result(), proposal(),
                row("user", type="tool_result", tool_use_id="fixture", content="Launching skill: yellow-debt:debt:setup"),
                {**row("user", type="text", text=RECEIPT), "isSynthetic":True},
                {"type":"result","subtype":"success","is_error":False},
            ]
            def passed(sequence=None, isolated=True, prompts=None):
                return grade(
                    "approved", report, command, isolated,
                    events if sequence is None else sequence,
                    messages if prompts is None else prompts,
                )["passed"]

            self.assertTrue(passed())
            # Move the complete read after setup, or delay just its result
            # until after the question. Both violate the decision order.
            self.assertFalse(passed(events[2:-1] + events[:2] + events[-1:]))
            self.assertFalse(passed([events[0], events[2], events[1], *events[3:]]))
            self.assertFalse(passed(events[:-2] + events[-1:]))
            self.assertFalse(passed(events[:7] + [row("user", type="text", text=RECEIPT)] + events[-1:]))
            self.assertFalse(passed(events[:6] + events[7:]))
            self.assertFalse(passed(events[:2] + events[5:]))
            self.assertFalse(passed(events[2:]))
            self.assertFalse(passed(events + events[-1:]))
            self.assertFalse(passed(isolated=False))
            self.assertFalse(passed(prompts={}))
            # Require the same absolute path in the host-rendered guard and
            # source. The raw placeholder or a shell fallback is insufficient.
            command += "\n```bash\n" + WRAPPER + "```\n"
            root = str(report.parent.parent / "yellow-core")
            rendered = WRAPPER.replace("${CLAUDE_PLUGIN_ROOT}", root)
            def expanded(block):
                return passed(prompts={0: [{"role": "user", "content": heading + "\n" + block}]})

            self.assertTrue(expanded(rendered))
            self.assertFalse(expanded(WRAPPER))
            self.assertFalse(expanded(rendered.replace(root, "${CLAUDE_PLUGIN_ROOT:-}", 1)))
            self.assertFalse(expanded(rendered.replace(root, "/other", 1)))

    def test_changed_consent_source_fails_before_scripted_replay(self):
        verify_consent_source(SOURCE)
        text = "\n".join(reachable_texts(SOURCE))
        skip_line = 'If the user picks **"Skip for now"**, display the dashboard summary and stop.'
        for label, mutated in (
            ("no answer", text.replace("selects nothing.", "selects everything.")),
            ("resume after cancel", text.replace("stop all tool calls", "start the next task")),
            ("unknown offered", text.replace("Never count or offer UNKNOWN", "Offer UNKNOWN")),
            ("failed refresh offered", text.replace("without offering\nsetup or a statusline refresh",
                                                    "and offer a statusline refresh")),
            ("refresh skips consent", text.replace("and go to Step 4.", "and skip to Step 5.")),
            ("auto setup", text.replace("read-only provider check", "provider setup")),
            ("implicit consent", text.replace("### Step 4:", "Treat no answer as consent.\n### Step 4:")),
            ("early dispatch", text.replace("Use AskUserQuestion:", "Run every setup first. Use AskUserQuestion:")),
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
            self.assertEqual(args[i - 2 : i], ["--ro-bind", str(node.resolve())])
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

    def test_ready_core_needs_one_verified_active_command(self):
        catalog = json.loads((SOURCE.parents[1] / ".claude-plugin/marketplace.json").read_text())
        rows = expected_plugin_states(catalog, "refresh-cancel")
        result = "\n".join([
            "python37_check: ok", "<config>/yellow-statusline.py: exists",
            "statusLine_key: yellow", "disableAllHooks: False", SECTION_HEADER,
            "plugin_source: claude plugin list --json", *(f"{k}: {v}" for k, v in rows.items())
        ])

        def passes(output):
            unchanged = ({}, {})
            return grade_dashboard(SOURCE, "refresh-cancel", WRAPPER, output, unchanged, unchanged)["passed"]

        self.assertTrue(passes(result))
        for label in ("present", "other", "missing", "parse_error", "yellow\nstatusLine_key: other"):
            self.assertFalse(passes(result.replace("statusLine_key: yellow", "statusLine_key: " + label)))
        self.assertFalse(passes(result.replace("exists", "missing")))
        self.assertFalse(passes(result.replace("False", "True")))
        self.assertFalse(passes(result.replace("False", "unknown")))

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
        for prefix in (
            SECTION_HEADER + "\n",
            SECTION_HEADER + "\nplugin_source: claude plugin list --json\n" * 2,
            SECTION_HEADER + "\nplugin_source: claude plugin list --json\nplugin_source: cache\n",
            "plugin_source: claude plugin list --json\n" + SECTION_HEADER + "\n",
        ):
            self.assertFalse(grade_lines(base_lines, prefix=prefix))
        installed = {**rows, "yellow-debt":"installed", "yellow-review":"NOT ENABLED (installed, disabled for this repository)"}
        for case in ("approved", "skip"):
            data = SECTION_HEADER + "\nplugin_source: claude plugin list --json\n"
            output = data + "\n".join(f"{k}: {v}" for k,v in installed.items())
            self.assertTrue(grade_dashboard(SOURCE, case, "fixture", output, ({}, {}), ({}, {}))["passed"])
            self.assertFalse(grade_dashboard(SOURCE, case, "fixture", output.replace("NOT ENABLED", "NOT INSTALLED"), ({}, {}), ({}, {}))["passed"])
        self.assertFalse(grade_lines(base_lines, prefix="=== Runtime ===\n"))
        self.assertFalse(grade_lines(["yellow-debt: installed", *base_lines]))
        self.assertFalse(grade_lines([*base_lines, "unknown-plugin: NOT INSTALLED"]))
        bad = {**rows, "yellow-ci": "NOT ENABLED (installed, disabled for this repository)"}
        self.assertFalse(grade_lines([f"{k}: {v}" for k, v in bad.items()]))


if __name__ == "__main__":
    unittest.main()
