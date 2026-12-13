"""Offline browser contracts. No model, installed browser or provider needed."""

import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock
from urllib.error import HTTPError
from urllib.request import ProxyHandler, build_opener

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import browser_canary as canary  # noqa: E402
import eval as harness  # noqa: E402
import exploration_grade as grade  # noqa: E402


def receipt(row, token):
    model = f"claude-{row[3]}-5-5"
    # Usage can describe fewer turns than modelUsage. Both must be complete.
    usage = dict(input_tokens=4, output_tokens=410, cache_read_input_tokens=28100,
                 cache_creation_input_tokens=1558,
                 server_tool_use=dict(web_search_requests=0, web_fetch_requests=0))
    totals = dict(canonicalModel=model, provider="firstParty", costUSD=0.25, webSearchRequests=0,
                  inputTokens=26, outputTokens=3227, cacheReadInputTokens=135590,
                  cacheCreationInputTokens=15106)
    return dict(type="result", eval_rc=0, is_error=False, subtype="success", stop_reason="end_turn",
                result="", permission_denials=[], eval_browser_attempt=token, eval_fingerprint=row[8],
                usage=usage, modelUsage={model: totals}, total_cost_usd=0.25)


class EvidenceTest(unittest.TestCase):
    def test_complete_terminal_and_both_usage_channels_required(self):
        token = f"yp-{harness.worktree_token('wt')}-" + "a" * 24
        for model in ("sonnet", "haiku"):
            row = ["id", "", "wt", model, "medium", "", "tr", "tr1", "fp"]
            record = receipt(row, token)
            totals = next(iter(record["modelUsage"].values()))
            usage = record["usage"]
            tools = usage["server_tool_use"]
            self.assertTrue(canary.receipt_ok(record, row, token, 0.75))
            for section in (record, totals, usage, tools):
                for key, original in list(section.items()):
                    with self.subTest(model=model, missing=key), mock.patch.dict(section):
                        del section[key]
                        self.assertFalse(canary.receipt_ok(record, row, token, 0.75))
                    if type(original) in (int, float):
                        for value in (False, True, "0", -1, float("nan"), float("inf")):
                            with self.subTest(key=key, value=value), mock.patch.dict(section, {key: value}):
                                self.assertFalse(canary.receipt_ok(record, row, token, 0.75))
            for section, invalid in (
                (record, dict(type="event", stop_reason="max_tokens", is_error=0, subtype="error",
                              result=["invalid"], permission_denials=["Bash"], eval_browser_attempt="other",
                              modelUsage={**record["modelUsage"], "extra": {}}, total_cost_usd=0.26)),
                (totals, dict(canonicalModel="other", provider="other", webSearchRequests=1, webFetchRequests=1,
                              outputTokens=0, costUSD=0.24)),
                (usage, dict(output_tokens=0, server_tool_use=[])),
                (tools, dict(web_search_requests=1, web_fetch_requests=1, unknown=0)),
            ):
                for key, value in invalid.items():
                    with self.subTest(key=key), mock.patch.dict(section, {key: value}):
                        self.assertFalse(canary.receipt_ok(record, row, token, 0.75))
            self.assertFalse(canary.receipt_ok(record, row, token, 0.24))

    def test_structured_needs_the_real_statuses_and_the_same_tab(self):
        steps = ["/ok.html", "/broken.html", "/missing.html"]
        events = list(zip(["200", "200", "404"], steps))
        self.assertTrue(grade.required_events_ok("tr1", events, steps))
        for missing in range(3):
            self.assertFalse(grade.required_events_ok("tr1", events, steps[:missing] + steps[missing + 1:]))
            self.assertFalse(grade.required_events_ok("tr1", events[:missing] + events[missing + 1:], steps))
        self.assertFalse(grade.required_events_ok("tr1", events[:2] + [("200", steps[2])], steps))
        self.assertFalse(grade.required_events_ok("tr1", events, []))

    def test_unknown_browser_case_is_not_a_quality_failure(self):
        row = ["id", "", "wt", "sonnet", "medium", "", "tr", "other", "fp"]
        with self.assertRaisesRegex(SystemExit, "unsupported"):
            grade._grade_row(row, {}, "", {})


class CanaryTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.work = Path(tmp.name) / "arm"
        self.log = self.work.with_name("arm-events.jsonl")
        self.addCleanup(self.unlock)
        self.enterContext(mock.patch.dict(os.environ, EVAL_ALLOW_BASH="1", EVAL_MAX_BUDGET_USD="0.75"))
        self.enterContext(mock.patch.object(harness, "fresh_worktree", side_effect=self.fake_tree))
        self.enterContext(mock.patch.object(harness, "_bind_browser", side_effect=self.fake_identity))
        self.real_run_row = harness._run_row
        self.run_row = self.enterContext(mock.patch.object(harness, "_run_row"))
        create = canary.fixture["create_server"]

        def bind(_port, log, work):
            self.server = create(0, log, work)
            return self.server
        self.enterContext(mock.patch.dict(canary.fixture, create_server=bind))

    def unlock(self):
        while harness.LOCKS:
            harness.LOCKS.pop().close()

    def fake_tree(self, path, _commit):
        Path(path).mkdir(parents=True, exist_ok=True)

    def fake_identity(self, agents, preparing):
        identity = {"cli": {"path": "/mock/agent-browser"}, "chromium": {"path": "/mock/chrome"}}
        if preparing:
            agents["tr"]["eval_browser"] = identity
        else:
            self.assertEqual(agents["tr"]["eval_browser"], identity)

    def prepare(self, suite="tr1"):
        path = self.work.with_suffix(".json")
        path.write_text(json.dumps(canary.arm_spec(suite, "sonnet", 3)))
        harness.prepare(path, str(self.work))
        self.unlock()
        self.rows = harness.read_matrix(str(self.work))
        self.row = self.rows[1]

    def test_preflight_checks_the_whole_matrix_without_dispatch(self):
        self.prepare("explore")
        canary.canary(self.work, self.row[0], False)
        self.assertFalse(self.log.exists())
        self.unlock()
        with self.assertRaisesRegex(SystemExit, "unknown row"):
            canary.canary(self.work, "unknown", True)
        self.unlock()
        Path(self.rows[0][5]).write_text("changed")
        with self.assertRaisesRegex(SystemExit, "matrix or prompt"):
            canary.canary(self.work, self.row[0], True)
        self.unlock()
        (self.work / "matrix.tsv").write_text("\t".join(self.row) + "\n")
        with self.assertRaisesRegex(SystemExit, "incomplete matrix"):
            canary.canary(self.work, self.row[0], True)
        self.run_row.assert_not_called()

    def test_bad_budget_or_missing_consent_never_starts(self):
        self.prepare()
        for cap in ("", "0.0", "1", "0.76", "nan"):
            with mock.patch.dict(os.environ, EVAL_MAX_BUDGET_USD=cap), self.assertRaisesRegex(SystemExit, "cap"):
                canary.canary(self.work, self.row[0], True)
        with mock.patch.dict(os.environ, EVAL_ALLOW_BASH="0"), self.assertRaisesRegex(SystemExit, "BASH"):
            canary.canary(self.work, self.row[0], True)
        self.run_row.assert_not_called()

    def test_prior_reset_wrong_arm_and_missing_log_all_stop_before_launch(self):
        self.prepare("explore")
        events = canary.fixture["EventLog"](self.log, self.work)
        events.write("reset", "/reset.html", "run=discarded")
        with self.assertRaisesRegex(SystemExit, "Reset"):
            canary.canary(self.work, self.row[0], True)
        self.unlock()
        self.log.write_text('{"arm":"other"}\n')
        with self.assertRaisesRegex(SystemExit, "prepared arm"):
            canary.canary(self.work, self.row[0], True)
        self.unlock()
        self.log.unlink()
        (self.work / "out" / "prior.bad").touch()
        with self.assertRaisesRegex(SystemExit, "missing arm log"):
            canary.canary(self.work, self.row[0], True)
        self.run_row.assert_not_called()

    def test_single_structured_launch_grades_original_rubric_and_keeps_arm(self):
        self.prepare()
        old = json.loads((canary.FIXTURES / "2026-10-28-haiku-phase3b.json").read_text())
        config = json.loads((self.work / "spec.json").read_text())
        self.assertEqual(config["agents"]["tr"]["expect"], old["agents"]["tr"]["expect"])
        matrix = (self.work / "matrix.tsv").read_bytes()
        self.run_row.side_effect = self.structured
        canary.canary(self.work, self.row[0], True)
        self.run_row.assert_called_once()
        self.assertEqual(self.server.socket.fileno(), -1)
        self.assertEqual((self.work / "matrix.tsv").read_bytes(), matrix)
        self.unlock()
        tally, missing, resets = grade.grade_exploration(str(self.work), self.log)
        self.assertEqual(tally[("tr", "sonnet", "medium", "tr1")], [1, 1])
        self.assertEqual((missing, resets), ([self.rows[i][0] for i in (0, 2)], 0))
        self.unlock()
        with self.assertRaisesRegex(SystemExit, "row has evidence"):
            canary.canary(self.work, self.row[0], True)
        self.run_row.assert_called_once()

    def structured(self, row, agents, out, consent, token, **kwargs):
        self.assertEqual((row, consent), (self.row, "1"))
        paths = ["/ok.html", "/broken.html", "/missing.html"]
        for path in paths:
            url = f"http://127.0.0.1:{self.server.server_port}{path}?run=wrong"
            try:
                response = build_opener(ProxyHandler({})).open(url, timeout=5)
            except HTTPError as err:
                response = err
            with response:
                self.assertEqual(response.status, 404 if path == "/missing.html" else 200)
                self.assertIn(token, response.read().decode())
        reports = Path(row[2]) / "test-reports"
        (reports / "screenshots").mkdir(parents=True)
        (reports / "screenshots" / "example.png").touch()
        (reports / "results.json").write_text('["broken.html: console", "missing.html: 404"]')
        record = receipt(row, token)
        del record["eval_browser_attempt"]
        record.update(eval_fingerprint=harness.fingerprint(row[8], token),
                      result="ok.html pass\nbroken.html fail\nmissing.html fail")
        record.update(getattr(self, "override", {}))
        (Path(out) / (row[0] + ".json")).write_text(json.dumps(record))
        trace = {"success": True, "data": {"key": token, "value": json.dumps(paths)}}
        responses = [mock.Mock(returncode=0), mock.Mock(returncode=0, stdout=json.dumps(trace)),
                     mock.Mock(returncode=0)]
        with mock.patch.object(harness.shutil, "which", return_value="/mock/agent-browser"), \
                mock.patch.object(harness.subprocess, "run", side_effect=responses) as self.runner:
            return self.real_run_row(row, agents, out, consent, token, **kwargs)

    def test_launch_failure_releases_server_and_does_not_start_another_row(self):
        self.prepare()
        self.run_row.return_value = (self.row[0], 1)
        with self.assertRaisesRegex(SystemExit, "close failed"):
            canary.canary(self.work, self.row[0], True)
        self.assertEqual(self.server.socket.fileno(), -1)
        self.run_row.assert_called_once()

    def test_bad_readiness_prevents_launch_and_releases_server(self):
        self.prepare()
        with mock.patch.object(canary.urllib.request, "build_opener") as opener:
            opener.return_value.open.return_value.__enter__.return_value.read.return_value = b"other\n"
            with self.assertRaisesRegex(SystemExit, "readiness"):
                canary.canary(self.work, self.row[0], True)
        self.run_row.assert_not_called()
        self.assertEqual(self.server.socket.fileno(), -1)

    def test_reset_during_the_row_rejects_the_arm(self):
        self.prepare("explore")

        def fail(*_, **kwargs):
            self.server.events.write("reset", "/reset.html", "")
            return self.row[0], 0

        self.run_row.side_effect = fail
        with self.assertRaisesRegex(SystemExit, "Reset"):
            canary.canary(self.work, self.row[0], True)
        self.assertEqual(grade.read_event_log(self.log, self.work)[1], 1)
        self.assertEqual(self.server.socket.fileno(), -1)

    def test_wrong_model_receipt_survives_outside_the_cache(self):
        self.prepare()
        path = self.work / "out" / (self.row[0] + ".json")

        self.override = {"modelUsage": {"claude-haiku-5-5": {}}}
        self.run_row.side_effect = self.structured
        with self.assertRaisesRegex(SystemExit, "invalid attempt"):
            canary.canary(self.work, self.row[0], True)
        bad = json.loads(path.with_suffix(".bad").read_text())
        self.assertEqual(bad["eval_browser_steps"], ["/ok.html", "/broken.html", "/missing.html"])
        self.assertTrue(grade._valid_attempt(bad, self.row[2], self.row[8]))
        self.assertIsNone(harness.output_fingerprint(self.work, self.row[0]))

    def test_interrupt_during_validation_cannot_publish_unchecked_receipt(self):
        self.prepare()
        self.override = {"usage": {}}
        self.run_row.side_effect = self.structured
        spec = json.loads((self.work / "spec.json").read_text())
        out = self.work / "out"

        def interrupt(*args):
            self.assertEqual(self.runner.call_args.args[0][-1], "close")
            self.assertNotEqual(harness.output_fingerprint(self.work, self.row[0]), self.row[8])
            self.assertTrue(grade._grade_row(self.row, spec, out, {})[1])
            raise KeyboardInterrupt

        with mock.patch.object(canary, "receipt_ok", side_effect=interrupt), \
                self.assertRaises(KeyboardInterrupt):
            canary.canary(self.work, self.row[0], True)
        self.assertTrue((out / (self.row[0] + ".bad")).is_file())
        self.assertTrue(grade._grade_row(self.row, spec, out, {})[1])
        self.assertEqual(self.server.socket.fileno(), -1)

    def test_valid_receipt_with_failed_rubric_remains_gradeable(self):
        self.prepare()
        self.override = {"result": ""}
        self.run_row.side_effect = self.structured
        with self.assertRaisesRegex(SystemExit, "did not pass"):
            canary.canary(self.work, self.row[0], True)
        self.unlock()
        tally, missing, _ = grade.grade_exploration(str(self.work), self.log)
        self.assertEqual(tally[("tr", "sonnet", "medium", "tr1")], [0, 1])
        self.assertNotIn(self.row[0], missing)
