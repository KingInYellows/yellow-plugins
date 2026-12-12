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

from smoke import (
    CHILD,
    MAX_BODY,
    READ_MARKERS,
    RULE,
    LocalServer,
    _check_followup_model,
    _write_command_variants,
    command_definition,
    init_isolated_repo,
    isolated_smoke,
    verify_agent_outcome,
)


class CommandDefinitionTest(unittest.TestCase):
    @mock.patch("smoke.subprocess.run")
    @mock.patch("smoke.shutil.which", return_value=None)
    def test_missing_isolation_does_not_run_host_cli(self, which, run):
        which.side_effect = lambda name: "/usr/bin/claude" if name == "claude" else None
        with self.assertRaisesRegex(SystemExit, "bubblewrap"):
            isolated_smoke()
        run.assert_not_called()

    def test_unrelated_opus_request_cannot_mask_a_model_switch(self):
        turn = mock.Mock(return_value=({"session_id": "same"}, [
            {"followup": False, "model": "opus", "child": False},
            {"followup": True, "model": "haiku", "child": False},
        ]))
        with self.assertRaisesRegex(RuntimeError, "follow-up model"):
            _check_followup_model("ci:status", "forked", 0, "haiku", "same", turn)

    def test_direct_followup_must_retain_the_command_model(self):
        turn = mock.Mock(return_value=({"session_id": "same"}, [
            {"followup": False, "model": "haiku", "child": False},
            {"followup": True, "model": "opus", "child": False},
        ]))
        with self.assertRaisesRegex(RuntimeError, "follow-up model"):
            _check_followup_model("ci:status", "direct", 1, "haiku", "same", turn)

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
            rows = _write_command_variants(market, repo)
            self.assertEqual(len(rows), len(expected))
            self.assertEqual({name: model for name, model, _ in rows}, expected)
            for command, _, heading in rows:
                namespace, name = command.split(":")
                path = Path("commands", namespace, name + ".md")
                source = repo / "plugins" / f"yellow-{namespace}" / path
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

    def post(self, request, **headers):
        conn = HTTPConnection(*self.server.server_address, timeout=3)
        try:
            conn.request("POST", "/v1/messages", json.dumps(request), headers)
            response = conn.getresponse()
            return response.status, response.read()
        finally:
            conn.close()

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
