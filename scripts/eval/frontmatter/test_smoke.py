import json
import os
from pathlib import Path
import tempfile
import threading
import unittest
from unittest import mock
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPConnection

import yaml

from frontmatter_checks import (
    ARGUMENT,
    FOLLOWUP,
    READ_MARKERS,
    WARMUP,
    check_followup_model,
    verify_profile_turn,
    verify_agent_outcome,
)
from smoke import (
    CHILD,
    MAX_BODY,
    RULE,
    SYSTEM_YAML,
    TARGET_COMMANDS,
    LocalServer,
    Messages,
    command_definition,
    command_frontmatter,
    command_source,
    init_isolated_repo,
    isolated_smoke,
    make_turn,
    run,
    write_command_variants,
)


class CommandDefinitionTest(unittest.TestCase):
    def test_child_identity_turn_count_and_project_rules_must_match(self):
        lead = {"child": False, "rule": True}
        child = {"child": True, "rule": True, "model": "haiku", "read_ok": True}
        handback = [{"is_error": False, "content": "fixture complete"}]
        for count, update, reason in (
            (2, {}, "child turns"),
            (3, {"rule": False}, "project rules"),
            (3, {"model": "sonnet"}, "wrong child model"),
        ):
            with self.subTest(count=count, change=update), self.assertRaisesRegex(RuntimeError, reason):
                verify_agent_outcome("control", 3, True, [lead, *([child] * (count-1)), {**child, **update}], handback)

    def test_command_must_run_once_with_its_argument_and_own_model(self):
        call = {"command": True, "argument": True, "model": "haiku"}
        for calls in ([], [call, call], [call, {**call, "argument": False}],
                      [{**call, "argument": False}, call], [{**call, "command": False}],
                      [{**call, "argument": False}], [{**call, "model": "opus"}]):
            with self.subTest(calls=calls):
                turn = mock.Mock(side_effect=[
                    ({"session_id": "s"}, [{"warmup": True, "child": False, "model": "opus"}]),
                    ({"session_id": "s", "num_turns": 1,
                      "result": "YELLOW_COMMAND_COMPLETE direct:ci:status"}, calls),
                    ({"session_id": "s"}, [{"followup": True, "child": False, "model": "haiku"}]),
                ])
                with self.assertRaisesRegex(RuntimeError, "ci:status direct"):
                    verify_profile_turn("ci:status", "haiku", "direct", turn)
                self.assertEqual(turn.call_count, 2)

    @mock.patch("smoke.install_fixture", side_effect=StopIteration)
    @mock.patch("smoke.make_cli")
    def test_smoke_checks_client_before_installing(self, make_cli, install):
        for version, error, message in (
            ("2.1.335", SystemExit, r"2\.1\.335.*older.*2\.1\.355"),
            ("unknown", SystemExit, r"version.*2\.1\.355"),
            ("2.1.355", StopIteration, ""),
            ("2.1.358", StopIteration, ""),
            ("2.1.1000", StopIteration, ""),
        ):
            with self.subTest(version=version), tempfile.TemporaryDirectory() as tmp:
                make_cli.return_value = mock.Mock(return_value=f"{version} (Claude Code)")
                install.reset_mock()
                with self.assertRaisesRegex(error, message):
                    run(Path(tmp), mock.Mock(key="fixture", server_port=0))
                make_cli.return_value.assert_called_once_with(["--version"])
                self.assertEqual(install.called, error is StopIteration)

    @mock.patch("smoke.subprocess.run")
    @mock.patch("smoke.shutil.which", return_value=None)
    def test_missing_isolation_does_not_run_host_cli(self, which, run):
        which.side_effect = lambda name: "/usr/bin/claude" if name == "claude" else None
        with self.assertRaisesRegex(SystemExit, "bubblewrap"):
            isolated_smoke()
        run.assert_not_called()

    @mock.patch("smoke.subprocess.run")
    @mock.patch("smoke.shutil.which", return_value="/usr/bin/claude")
    def test_host_import_does_not_substitute_for_system_yaml(self, _which, run):
        with tempfile.TemporaryDirectory() as tmp:
            package = Path(tmp) / "yaml"
            with mock.patch("smoke.SYSTEM_YAML", package):
                with self.assertRaisesRegex(SystemExit, "python3-yaml"):
                    isolated_smoke()
                package.symlink_to(yaml.__file__)
                with self.assertRaisesRegex(SystemExit, "python3-yaml"):
                    isolated_smoke()
        run.assert_not_called()

    @mock.patch("smoke.subprocess.run")
    @mock.patch("smoke.shutil.which", return_value="/usr/bin/claude")
    def test_launcher_restricts_python_to_the_mounted_distribution(self, _which, run):
        with mock.patch.object(Path, "is_file", return_value=True):
            isolated_smoke()
        args = run.call_args.args[0]
        self.assertEqual(args[args.index("PYTHONPATH") + 1], str(SYSTEM_YAML.parent.parent))
        self.assertIn("-S", args[args.index("/usr/bin/python3") + 1:])
        self.assertEqual(SYSTEM_YAML, Path("/usr/lib/python3/dist-packages/yaml/__init__.py"))
        mounts = [args[i+2] for i, arg in enumerate(args) if arg == "--ro-bind"]
        self.assertNotIn("/usr/local", mounts)
        self.assertNotIn(str(Path.home()), mounts)

    def test_warmup_requires_exactly_one_parent_request_on_opus(self):
        parent = {"warmup": True, "child": False, "model": "claude-opus-5-5"}
        noise = {**parent, "warmup": False}
        for rows in ([noise], [noise, {**parent, "model": "haiku"}],
                     [{**parent, "child": True}], [parent, parent]):
            turn = mock.Mock(side_effect=[({"session_id": "same"}, rows)])
            with self.subTest(rows=rows), self.assertRaisesRegex(RuntimeError, "parent warm-up"):
                verify_profile_turn("ci:status", "haiku", "forked", turn)
            turn.assert_called_once_with(WARMUP)

    def test_followup_matches_the_full_warmup_model(self):
        for profile, count in (("direct", 1), ("forked", 0)):
            for resumed in ("claude-opus-5-5", "claude-opus-4-6", "haiku"):
                turn = mock.Mock(side_effect=[
                    ({"session_id": "s"}, [
                        {"warmup": False, "child": False, "model": "haiku"},
                        {"warmup": True, "child": False, "model": "claude-opus-5-5"},
                    ]),
                    ({"session_id": "s", "num_turns": count,
                      "result": f"YELLOW_COMMAND_COMPLETE {profile}:ci:status"},
                     [{"command": True, "argument": True, "model": "haiku"}]),
                    ({"session_id": "s"}, [{"followup": True, "child": False, "model": resumed}]),
                ])
                with self.subTest(profile=profile, resumed=resumed):
                    if resumed == "claude-opus-5-5":
                        self.assertEqual(verify_profile_turn("ci:status", "haiku", profile, turn),
                                         (count, "haiku", resumed))
                    else:
                        with self.assertRaisesRegex(RuntimeError, "follow-up model"):
                            verify_profile_turn("ci:status", "haiku", profile, turn)

    def test_unrelated_opus_request_cannot_mask_a_model_switch(self):
        turn = mock.Mock(return_value=({"session_id": "same"}, [
            {"followup": False, "model": "opus", "child": False},
            {"followup": True, "model": "haiku", "child": False},
        ]))
        with self.assertRaisesRegex(RuntimeError, "follow-up model"):
            check_followup_model("ci:status", "forked", "opus", "same", turn)

    def test_fork_cannot_replace_the_original_session_even_if_opus_resumes(self):
        turn = mock.Mock(side_effect=[
            ({"session_id": "parent"}, [{"warmup": True, "child": False, "model": "opus"}]),
            ({"session_id": "replacement", "num_turns": 0},
             [{"command": True, "argument": True, "model": "haiku"}]),
            ({"session_id": "replacement"}, [{"followup": True, "child": False, "model": "opus"}]),
        ])
        with self.assertRaisesRegex(RuntimeError, "parent session"):
            verify_profile_turn("ci:status", "haiku", "forked", turn)
        self.assertEqual(turn.call_count, 2)

    def test_main_turn_count_and_model_match_each_profile(self):
        for profile, count in (("direct", 1), ("forked", 0)):
            for actual in (0, 1):
                turn = mock.Mock(side_effect=[
                    ({"session_id": "s"}, [{"warmup": True, "child": False, "model": "opus"}]),
                    ({"session_id": "s", "num_turns": actual,
                      "result": f"YELLOW_COMMAND_COMPLETE {profile}:ci:status"},
                     [{"command": True, "argument": True, "model": "haiku"}]),
                    ({"session_id": "s"}, [{"followup": True, "child": False, "model": "opus"}]),
                ])
                with self.subTest(profile=profile, turns=actual):
                    if actual == count:
                        result = verify_profile_turn("ci:status", "haiku", profile, turn)
                        self.assertEqual(result, (count, "haiku", "opus"))
                        self.assertEqual(turn.call_count, 3)
                    else:
                        with self.assertRaisesRegex(RuntimeError, "wrong main turn count"):
                            verify_profile_turn("ci:status", "haiku", profile, turn)

    def test_expected_request_and_turns_do_not_prove_a_foreground_handback(self):
        for text in ("Agent launched in background", "fixture complete", None,
                     "YELLOW_COMMAND_COMPLETE direct:ci:status",
                     "YELLOW_COMMAND_COMPLETE forked:debt:status"):
            with self.subTest(result=text):
                turn = mock.Mock(side_effect=[
                    ({"session_id": "parent"}, [{"warmup": True, "child": False, "model": "opus"}]),
                    ({"session_id": "parent", "num_turns": 0, "result": text},
                     [{"command": True, "argument": True, "model": "haiku"}]),
                    ({"session_id": "parent"}, [{"followup": True, "child": False, "model": "opus"}]),
                ])
                with self.assertRaisesRegex(RuntimeError, "missing command handback"):
                    verify_profile_turn("ci:status", "haiku", "forked", turn)
                self.assertEqual(turn.call_count, 2)

    def test_inventory_keeps_fields_after_an_embedded_delimiter(self):
        source = '---\ndescription: "Before --- after"\nmodel: sonnet\n---\n# Heading\n'
        metadata, body = command_frontmatter(source, "flat")
        self.assertEqual(metadata, {"description": "Before --- after", "model": "sonnet"})
        self.assertEqual(body, "# Heading\n")
        with self.assertRaisesRegex(RuntimeError, "missing frontmatter delimiter"):
            command_frontmatter(source.replace("\n---\n# Heading", "\n# Heading"), "flat")

    def test_pinned_command_inventory_stays_explicit(self):
        plugins = Path(__file__).resolve().parents[3] / "plugins"
        pinned = set()
        for source in plugins.glob("*/commands/**/*.md"):
            metadata, _ = command_frontmatter(source.read_text(encoding="utf-8"), source)
            if "model" in metadata:
                pinned.add(source.relative_to(plugins))
        self.assertEqual(pinned, {Path(p) for p in TARGET_COMMANDS.values()},
                         "Review the fixture scope when the command model inventory changes")

    def test_command_paths_are_independent_of_plugin_name_and_declared_name(self):
        sources = {
            "flat": "github-workflow/commands/flat.md",
            "a:deep:task": "yellow-core/commands/a/deep/task.md",
            "custom:status": "yellow-core/commands/check.md",
        }
        with tempfile.TemporaryDirectory() as tmp, mock.patch("smoke.TARGET_COMMANDS", sources):
            root = Path(tmp)
            for command, path in sources.items():
                source = root / "plugins" / path
                source.parent.mkdir(parents=True, exist_ok=True)
                name = "name: custom:status\n" if command == "custom:status" else ""
                source.write_text(f"---\n{name}model: haiku\nallowed-tools: [Read]\n---\n# Check\n")
            rows = write_command_variants(root / "market", root)
            self.assertEqual([row[0] for row in rows], list(sources))
            for kind in ("direct", "forked"):
                for path in sources.values():
                    self.assertTrue((root / "market" / kind / path.split("/", 1)[1]).is_file())
        for path in ("../commands/flat.md", "p/commands/../file.md", "/p/commands/root.md",
                     "p/agents/root.md", "p/commands/-option.md"):
            with self.subTest(path=path), self.assertRaisesRegex(RuntimeError, "fixture path"):
                command_source(path)

    def test_all_six_installed_command_pairs_come_from_the_real_sources(self):
        expected = {
            "ci:diagnose": "sonnet",
            "ci:setup-runner-targets": "sonnet",
            "ci:setup-self-hosted": "sonnet",
            "ci:status": "haiku",
            "debt:status": "haiku",
            "semgrep:status": "haiku",
        }
        repo = Path(__file__).resolve().parents[3]
        with tempfile.TemporaryDirectory() as tmp:
            market = Path(tmp)
            rows = write_command_variants(market, repo)
            self.assertEqual(len(rows), len(expected))
            self.assertEqual({name: model for name, model, _ in rows}, expected)
            for command, _, heading in rows:
                source = repo / "plugins" / TARGET_COMMANDS[command]
                path = Path(TARGET_COMMANDS[command].split("/", 1)[1])
                head, body = source.read_text(encoding="utf-8")[4:].split("\n---\n", 1)
                self.assertIn(heading, body.splitlines())
                for kind in ("direct", "forked"):
                    with self.subTest(command=command, profile=kind):
                        generated = (market / kind / path).read_text(encoding="utf-8")
                        self.assertTrue(generated.startswith("---\n"))
                        header, installed = generated[4:].split("\n---\n", 1)
                        metadata = yaml.safe_load(head)
                        if kind == "forked":
                            metadata.update(context="fork", background=False)
                        self.assertEqual(yaml.safe_load(header), metadata)
                        self.assertEqual(installed, body)

    def test_allowlists_parsed_fields_before_installing_a_definition(self):
        prefix = "---\nname: ci:status\nmodel: haiku\nallowed-tools: [Read]\n"
        close = "---\n# Status\n"
        meta, body = command_definition(prefix + close, "ci:status")
        self.assertEqual(meta["model"], "haiku")
        self.assertEqual(body, "# Status\n")
        for prose in ("Done! `field`", "Done!\n`field`", "Done!\n```sh\necho example\n```"):
            with self.subTest(prose=prose):
                self.assertTrue(command_definition(prefix + close + prose, "ci:status")[1].endswith(prose))
        for source in (
            prefix.replace("haiku", "opus") + close,
            prefix.replace("ci:status", "ci:other") + close,
            prefix.replace("[Read]", "Read") + close,
            prefix.replace("[Read]", "[Read, 3]") + close,
            prefix.replace("[Read]", "[Read, Bash(*)]") + close,
            prefix + "description: [text]\n" + close,
            prefix + "argument-hint: true\n" + close,
            prefix + 'description: "!\\u0060echo example\\u0060"\n' + close,
            prefix + 'argument-hint: "\\u0021`echo example`"\n' + close,
            prefix + close + "!`echo example`",
            prefix + close + "!\n```sh\necho example\n```",
            prefix + close + "```!\nfixture\n```",
            prefix + close + "  ~~~ !\nfixture\n~~~",
        ):
            with self.subTest(source=source), self.assertRaises(RuntimeError):
                command_definition(source, "ci:status")
        for forbidden in (
            '"hooks": {}',
            "hooks : {}",
            "context: fork",
            "background: true",
        ):
            with self.subTest(field=forbidden), self.assertRaises(RuntimeError):
                command_definition(prefix + forbidden + "\n" + close, "ci:status")


class MessagesTest(unittest.TestCase):
    def setUp(self):
        self.server = LocalServer()
        self.server.agent = "control"
        self.server.command = None
        self.server.fixtures = ("fixture-1.txt", "fixture-2.txt")
        self.worker = threading.Thread(target=self.server.serve_forever)
        self.worker.start()

    def tearDown(self):
        self.server.shutdown()
        self.worker.join()
        self.server.server_close()

    def post(self, request, path="/v1/messages", **headers):
        conn = HTTPConnection(*self.server.server_address, timeout=3)
        try:
            body = request if isinstance(request, bytes) else json.dumps(request)
            conn.request("POST", path, body, headers)
            response = conn.getresponse()
            return response.status, response.read()
        finally:
            conn.close()

    def test_only_the_expanded_user_prompt_can_receive_the_argument(self):
        heading = "# Recent CI Runs"
        self.server.command = heading
        self.server.command_reply = "YELLOW_COMMAND_COMPLETE forked:ci:status"
        for i, (label, payload, forwarded) in enumerate((
            ("invocation only", f"{heading}\nMissing argument", False),
            ("metadata only", f"{heading}\n<command-args>{ARGUMENT}</command-args>", False),
            ("similar argument", f"{heading}\n`{ARGUMENT}_extra`", False),
            ("in body", f"{heading}\nPass `{ARGUMENT}`", True),
            ("appended", f"<!-- source -->\n{heading}\nARGUMENTS: {ARGUMENT}", True),
        )):
            with self.subTest(label=label):
                messages = [
                    {"role": "assistant", "content": f"{heading}\nPass `{ARGUMENT}`"},
                    {"role": "user", "content": [
                        {"type": "text", "text": f"/direct:ci:ci:status {ARGUMENT}"},
                        {"type": "text", "text": payload},
                        {"type": "text", "text": f"<command-args>{ARGUMENT}</command-args>"},
                    ]},
                ]
                status, response = self.post(
                    {"model": "haiku", "messages": messages}, **{"x-api-key": self.server.key}
                )
                self.assertEqual(status, 200)
                self.assertEqual(self.server.command_reply.encode() in response, forwarded)
                self.assertTrue(self.server.rows[i]["command"])
                self.assertEqual(self.server.rows[i]["argument"], forwarded)

    def test_parent_markers_come_from_the_latest_user_prompt(self):
        for current, warmup, followup in (
            (WARMUP, True, False),
            ([{"type": "text", "text": FOLLOWUP}], False, True),
            ([{"type": "tool_result", "content": WARMUP}], False, False),
            ("Quoted: " + FOLLOWUP, False, False),
        ):
            messages = [{"role": "user", "content": WARMUP},
                        {"role": "assistant", "content": FOLLOWUP},
                        {"role": "user", "content": current}]
            status, _ = self.post({"model": "opus", "messages": messages},
                                  **{"x-api-key": self.server.key})
            self.assertEqual(status, 200)
            row = self.server.rows[-1]
            self.assertEqual((row["warmup"], row["followup"]), (warmup, followup))

    def test_checks_auth_and_length_before_reading_body(self):
        self.assertEqual(self.post({})[0], 403)
        self.assertEqual(
            self.post(
                {},
                **{"x-api-key": self.server.key, "Content-Length": str(MAX_BODY + 1)},
            )[0],
            413,
        )
        self.assertEqual(self.server.rows, [])

    def test_invalid_request_does_not_advance_the_fixture(self):
        headers = {"x-api-key": self.server.key}
        self.assertEqual(self.post({}, path="/other", **headers)[0], 404)
        self.assertEqual(self.post({}, **headers, **{"Content-Length": "abc"})[0], 413)
        for body in (b"{", {"model": "haiku"}, {"messages": []},
                     {"model": "haiku", "messages": [None]},
                     {"model": "haiku", "messages": [{"role": "user", "content": [4]}]},
                     {"model": "haiku", "messages": [{"role": "user", "content": [
                         {"type": "text", "text": 4}]}]},
                     {"model": "haiku", "messages": [], "tools": [1]}):
            with self.subTest(body=body):
                self.assertEqual(self.post(body, **headers)[0], 400)
        self.assertEqual(self.server.rows, [])

    def test_command_surfaces_handler_failure_without_echoing_the_request(self):
        def broken_cli(_args):
            status, _ = self.post({"model": "haiku", "messages": []},
                                  **{"x-api-key": self.server.key})
            self.assertEqual(status, 400)
            raise RuntimeError("opaque CLI failure")

        with mock.patch.object(Messages, "reply", side_effect=ValueError("private fixture value")):
            with self.assertRaisesRegex(RuntimeError, "^Messages fixture failed: ValueError$"):
                make_turn(broken_cli, self.server)("Warm up")
        self.assertEqual(self.server.rows, [])

    def test_concurrent_retries_replay_one_turn(self):
        headers = {"x-api-key": self.server.key}
        request = {"model": "haiku", "messages": [], "system": CHILD}
        with ThreadPoolExecutor(max_workers=2) as workers:
            responses = list(
                workers.map(lambda _: self.post(request, **headers), range(2))
            )
        self.assertEqual(responses[0], responses[1])
        self.assertEqual(responses[0][0], 200)
        self.assertIn(b"toolu_read_1", responses[0][1])
        self.assertEqual(len(self.server.rows), 1)
        request["messages"].append(self.read_result(1))
        self.assertIn(b"toolu_read_2", self.post(request, **headers)[1])
        self.assertEqual(len(self.server.rows), 2)

    @staticmethod
    def read_result(number, **changes):
        block = {
            "type": "tool_result",
            "tool_use_id": f"toolu_read_{number}",
            "content": [{"type": "text", "text": READ_MARKERS[number - 1]}],
        }
        block.update(changes)
        return {"role": "user", "content": [block]}

    def test_handback_requires_both_successful_matching_reads(self):
        headers = {"x-api-key": self.server.key}
        request = {"model": "haiku", "messages": [], "system": CHILD + RULE}
        self.assertIn(b"fixture-1.txt", self.post(request, **headers)[1])
        request["messages"].append(self.read_result(1))
        self.assertIn(b"fixture-2.txt", self.post(request, **headers)[1])
        request["messages"].append(self.read_result(2, content=READ_MARKERS[1]))
        request["messages"].append({"role": "system", "content": "budget"})
        self.assertIn(b"fixture complete", self.post(request, **headers)[1])
        handback = [{"is_error": False, "content": "fixture complete"}]
        lead = {"child": False, "rule": True}
        verify_agent_outcome("control", 3, True, [lead, *self.server.rows], handback)
        for changes in (
            {"is_error": True},
            {"content": "Permission denied"},
            {"content": READ_MARKERS[0]},
            {"tool_use_id": "toolu_read_1"},
        ):
            with self.subTest(changes=changes):
                self.server.reset_turn()
                request["messages"] = []
                self.post(request, **headers)
                request["messages"].append(self.read_result(1))
                self.post(request, **headers)
                request["messages"].append(self.read_result(2, **changes))
                self.assertIn(b"fixture read failed", self.post(request, **headers)[1])
                with self.assertRaisesRegex(RuntimeError, "failed Read"):
                    verify_agent_outcome("control", 3, True, [lead, *self.server.rows], handback)

    def test_distinguishes_cap_exhaustion_from_child_failure(self):
        headers = {"x-api-key": self.server.key}
        lead_sys = "rule: YELLOW_TEST_PROJECT_RULE_957E"
        parent = {"model": "opus", "system": lead_sys, "messages": [{"role": "user", "content": "Launch the test agent."}], "tools": [{"name": "Agent"}]}
        self.assertIn(b"toolu_delegate", self.post(parent, **headers)[1])
        child = {"model": "haiku", "messages": [], "system": CHILD + "\n" + lead_sys}
        self.assertIn(b"toolu_read_1", self.post(child, **headers)[1])
        parent_fail = {
            "model": "opus",
            "system": lead_sys,
            "messages": [
                {"role": "user", "content": "Launch the test agent."},
                {"role": "assistant", "content": [{"type": "tool_use", "id": "toolu_delegate", "name": "Agent", "input": {}}]},
                {"role": "user", "content": [{"type": "tool_result", "tool_use_id": "toolu_delegate", "is_error": True, "content": "Error reading fixture.txt"}]},
            ],
            "tools": [{"name": "Agent"}],
        }
        self.assertEqual(self.post(parent_fail, **headers)[0], 200)
        with self.assertRaises(RuntimeError) as err:
            verify_agent_outcome("cap", 1, True, self.server.rows, self.server.agent_results)
        self.assertIn("turn-limit exhaustion", str(err.exception))
        verify_agent_outcome("cap", 1, True, self.server.rows, [{"is_error": False, "content": "Error: Reached max turns (1)"}])
        limit = "NOTE: this agent stopped at its 1-turn limit before finishing."
        verify_agent_outcome("cap", 1, True, self.server.rows, [{"is_error": False, "content": limit}])
        with self.assertRaisesRegex(RuntimeError, "turn-limit exhaustion"):
            verify_agent_outcome("cap", 1, True, self.server.rows, [{"is_error": True, "content": limit}])
        self.assertRaises(RuntimeError, verify_agent_outcome, "control", 1, True, self.server.rows, [{"is_error": True, "content": "failed"}])

    def test_git_init_is_isolated_from_caller_environment(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            foreign = root / "foreign.git"
            foreign.mkdir()
            with mock.patch.dict(os.environ, {"GIT_DIR": str(foreign), "GIT_WORK_TREE": str(root)}):
                work = root / "workspace"
                work.mkdir()
                env = init_isolated_repo(root / "base", work)
            self.assertEqual(list(foreign.iterdir()), [])
            self.assertTrue((work / ".git").is_dir())
            self.assertNotIn("GIT_DIR", env)
