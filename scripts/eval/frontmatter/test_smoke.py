import json
import os
from pathlib import Path
import tempfile
import threading
import unittest
from unittest import mock
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPConnection

from smoke import (
    CHILD,
    MAX_BODY,
    LocalServer,
    command_definition,
    init_isolated_repo,
    verify_agent_outcome,
)


class CommandDefinitionTest(unittest.TestCase):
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
        self.server.fixture = "fixture.txt"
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
        request["messages"].append({"role": "user", "content": "Read result"})
        self.assertIn(b"toolu_read_2", self.post(request, **headers)[1])
        self.assertEqual(len(self.server.rows), 2)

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
