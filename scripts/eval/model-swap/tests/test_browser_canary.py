"""Offline browser contracts. No model, installed browser or provider needed."""

import json
import os
import socket
import sys
import tempfile
import threading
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
    model = {"sonnet": "claude-sonnet-5-6", "haiku": "claude-haiku-5-5"}[row[3]]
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
    def assert_required_fields(self, record, row, token, section):
        for key, original in list(section.items()):
            with self.subTest(model=row[3], missing=key), mock.patch.dict(section):
                del section[key]
                self.assertFalse(canary.receipt_ok(record, row, token, 0.75))
            if isinstance(original, (int, float)) and not isinstance(original, bool):
                for value in (False, True, 0.0, "0", -1, float("nan"), float("inf")):
                    with self.subTest(key=key, value=value), mock.patch.dict(section, {key: value}):
                        self.assertFalse(canary.receipt_ok(record, row, token, 0.75))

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
                self.assert_required_fields(record, row, token, section)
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

    def test_optional_client_diagnostics_cannot_contradict_success(self):
        token = f"yp-{harness.worktree_token('wt')}-" + "a" * 24
        row = ["id", "", "wt", "sonnet", "medium", "", "tr", "tr1", "fp"]
        record = receipt(row, token)
        self.assertTrue(canary.receipt_ok(record, row, token, 0.75))
        record.update(terminal_reason="completed", api_error_status=None, safety_stops=0)
        self.assertTrue(canary.receipt_ok(record, row, token, 0.75))
        for invalid in (dict(terminal_reason="failed"), dict(api_error_status=429),
                        dict(safety_stops=1), dict(safety_stops=False)):
            with self.subTest(invalid=invalid):
                self.assertFalse(canary.receipt_ok({**record, **invalid}, row, token, 0.75))
        del record["modelUsage"]["claude-sonnet-5-6"]["provider"]
        self.assertFalse(canary.receipt_ok(record, row, token, 0.75))

    def test_each_arm_accepts_only_its_registered_model(self):
        token = f"yp-{harness.worktree_token('wt')}-" + "a" * 24
        for alias, wrong in (("sonnet", "claude-sonnet-5-5"), ("haiku", "claude-haiku-5-6"),
                             ("sonnet", "claude-haiku-5-5"), ("haiku", "claude-sonnet-5-6")):
            row = ["id", "", "wt", alias, "medium", "", "tr", "tr1", "fp"]
            record = receipt(row, token)
            observed = next(iter(record["modelUsage"].values()))
            record["modelUsage"] = {wrong: dict(observed, canonicalModel=wrong)}
            with self.subTest(alias=alias, observed=wrong):
                self.assertFalse(canary.receipt_ok(record, row, token, 0.75))

    def test_repetitions_must_be_positive_integers(self):
        for reps in (True, False, 0, -1, "1", 1.0):
            with self.subTest(reps=reps), self.assertRaisesRegex(SystemExit, "rep count"):
                canary.arm_spec("explore", "sonnet", reps)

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

    def test_generic_run_cannot_launch_a_canary_even_with_a_stripped_spec_marker(self):
        self.prepare("explore")
        path = self.work / "spec.json"
        spec = json.loads(path.read_text())
        for remove in (False, True):
            if remove:
                spec["agents"]["tr"].pop("browser_protocol", None)
                path.write_text(json.dumps(spec))
            with self.subTest(remove=remove), mock.patch.object(harness, "_refresh_isolated_trees") as refresh:
                with self.assertRaisesRegex(SystemExit, "browser_canary"):
                    harness.run(str(self.work), 1, False)
                refresh.assert_not_called()
            self.unlock()
        self.run_row.assert_not_called()

    def test_matching_legacy_exploration_arm_has_distinct_inputs_and_fingerprints(self):
        self.prepare("explore")
        path = self.work / "spec.json"
        spec = json.loads(path.read_text())
        legacy = json.loads((canary.FIXTURES / "2026-12-06-exploration.json").read_text())
        legacy["configs"] = spec["configs"]
        legacy_path = self.work.with_suffix(".json")
        legacy_path.write_text(json.dumps(legacy))
        harness.prepare(legacy_path, str(self.work))
        self.unlock()
        rows = harness.read_matrix(str(self.work))
        self.assertEqual([r[:8] for r in rows], [r[:8] for r in self.rows])
        self.assertTrue(all(a[8] != b[8] for a, b in zip(rows, self.rows)))
        self.assertNotEqual(spec["eval_inputs"], json.loads(path.read_text())["eval_inputs"])
        with self.assertRaisesRegex(SystemExit, "unsupported"):
            canary.canary(self.work, self.row[0], True)
        self.run_row.assert_not_called()
        self.unlock()
        self.run_row.side_effect = lambda row, *args: (row[0], 0)
        harness.run(str(self.work), 1, False)
        self.assertEqual(self.run_row.call_count, len(rows))

    def test_canary_bindings_reject_stale_inputs_and_generic_grading(self):
        self.prepare("explore")
        path = self.work / "spec.json"
        spec = json.loads(path.read_text())
        self.assertEqual(spec["agents"]["tr"]["browser_protocol"], harness.BROWSER_PROTOCOL)
        self.assertTrue(self.row[8].startswith(harness.BROWSER_PROTOCOL + ":"))
        with self.assertRaisesRegex(SystemExit, "browser_canary"):
            self.real_run_row(self.row, spec["agents"], str(self.work / "out"), "1")
        with self.assertRaisesRegex(SystemExit, "exploration_grade"):
            harness.grade(str(self.work))
        self.unlock()
        spec["eval_inputs"] = "stale"
        path.write_text(json.dumps(spec))
        canary.fixture["EventLog"](self.log, self.work)
        with mock.patch.object(harness, "_bind_browser") as bind, \
                self.assertRaisesRegex(SystemExit, "stale canary inputs"):
            grade.grade_exploration(str(self.work), self.log)
        bind.assert_not_called()
        self.unlock()
        with self.assertRaisesRegex(SystemExit, "changed since prepare"):
            canary.canary(self.work, self.row[0], False)
        self.run_row.assert_not_called()

    def test_offline_grading_rejects_a_changed_rubric(self):
        self.prepare()
        canary.fixture["EventLog"](self.log, self.work)
        path = self.work / "spec.json"
        spec = json.loads(path.read_text())
        spec["agents"]["tr"]["expect"]["tr1"]["reply"] = ".*"
        path.write_text(json.dumps(spec))
        with mock.patch.object(harness, "_bind_browser") as bind, self.assertRaises(SystemExit):
            grade.grade_exploration(str(self.work), self.log)
        bind.assert_not_called()

    def test_runner_change_invalidates_launch_and_offline_grading(self):
        self.prepare()
        canary.fixture["EventLog"](self.log, self.work)
        changed = self.work / "changed.py"
        changed.write_text("# different runner")
        original = harness.fixture_files

        def files(rel):
            return [str(changed)] if rel.endswith("/model-swap/eval.py") else original(rel)

        with mock.patch.object(harness, "fixture_files", side_effect=files):
            with self.assertRaisesRegex(SystemExit, "matrix or prompt"):
                canary.canary(self.work, self.row[0], False)
            self.unlock()
            with self.assertRaisesRegex(SystemExit, "stale canary inputs"):
                grade.grade_exploration(str(self.work), self.log)

    def test_runner_is_part_of_both_registered_arms(self):
        for suite in ("tr1", "explore"):
            agent = canary.arm_spec(suite, "sonnet", 1)["agents"]["tr"]
            self.assertIn("scripts/eval/model-swap/eval.py", agent["fixtures"])

    def test_prior_reset_wrong_arm_and_missing_log_all_stop_before_launch(self):
        self.prepare("explore")
        events = canary.fixture["EventLog"](self.log, self.work)
        clean = self.log.read_bytes()
        events.write("reset", "/reset.html", "run=discarded")
        with self.assertRaisesRegex(SystemExit, "Reset"):
            canary.canary(self.work, self.row[0], True)
        self.unlock()
        self.log.write_bytes(clean)
        with self.assertRaisesRegex(SystemExit, "Reset"):
            canary.canary(self.work, self.row[0], True)
        self.unlock()
        self.assertEqual(grade.grade_exploration(str(self.work), self.log), ({}, [], 1))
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

    def test_archiving_a_failed_receipt_does_not_permit_a_missing_log(self):
        self.prepare()
        (self.work / "prompts" / "discarded.attempt.txt").touch()
        with self.assertRaisesRegex(SystemExit, "missing arm log"):
            canary.canary(self.work, self.row[0], True)
        self.run_row.assert_not_called()

    def test_lost_log_during_tree_refresh_cannot_restart_an_arm(self):
        self.prepare()
        canary.fixture["EventLog"](self.log, self.work).write("200", "/ok.html", "run=old")
        refresh = harness._refresh_isolated_trees

        def lose_log(*args):
            result = refresh(*args)
            self.log.unlink()
            return result

        self.run_row.return_value = (self.row[0], 1)
        with mock.patch.object(harness, "_refresh_isolated_trees", side_effect=lose_log), \
                self.assertRaisesRegex(SystemExit, "prior arm log"):
            canary.canary(self.work, self.row[0], True)
        self.run_row.assert_not_called()
        self.assertFalse(self.log.exists())

    def test_replacing_prior_events_during_launch_prevents_publication(self):
        self.prepare()
        events = canary.fixture["EventLog"](self.log, self.work)
        header = self.log.read_bytes()
        events.write("200", "/ok.html", "run=old")

        def replace_log(*args, **kwargs):
            self.log.write_bytes(header)
            return self.structured(*args, **kwargs)

        self.run_row.side_effect = replace_log
        with self.assertRaisesRegex(SystemExit, "prior arm log"):
            canary.canary(self.work, self.row[0], True)
        self.assertIsNone(harness.output_fingerprint(self.work, self.row[0]))
        self.assertTrue((self.work / "out" / (self.row[0] + ".bad")).is_file())

    def test_single_structured_launch_grades_original_rubric_and_keeps_arm(self):
        self.prepare()
        canary.fixture["EventLog"](self.log, self.work).write("200", "/ok.html", "run=old")
        prior = self.log.read_bytes()
        old = json.loads((canary.FIXTURES / "2026-10-28-haiku-phase3b.json").read_text())
        config = json.loads((self.work / "spec.json").read_text())
        self.assertEqual(config["agents"]["tr"]["expect"], old["agents"]["tr"]["expect"])
        matrix = (self.work / "matrix.tsv").read_bytes()
        self.run_row.side_effect = self.structured
        canary.canary(self.work, self.row[0], True)
        self.run_row.assert_called_once()
        self.assertEqual(self.server.socket.fileno(), -1)
        self.assertEqual((self.work / "matrix.tsv").read_bytes(), matrix)
        self.assertTrue(self.log.read_bytes().startswith(prior))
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
        return self.capture(row, agents, out, consent, token, paths, **kwargs)

    def capture(self, row, agents, out, consent, token, paths, **kwargs):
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

    def test_regrade_requires_qualified_and_still_valid_receipt_without_a_browser(self):
        self.prepare()
        self.run_row.side_effect = self.structured
        canary.canary(self.work, self.row[0], True)
        self.unlock()
        path = self.work / "out" / (self.row[0] + ".json")
        record = json.loads(path.read_text())
        proof = record.pop("eval_canary")
        marked = dict(record, eval_canary=proof)
        invalid = [record, dict(marked, modelUsage={}), dict(marked, usage={}),
                   dict(marked, total_cost_usd=0.7)]
        for change in (dict(protocol="old"), dict(inputs="old"), dict(attempt="other"), dict(budget_usd=0.24)):
            invalid.append(dict(record, eval_canary={**proof, **change}))
        for i, bad in enumerate(invalid):
            path.write_text(json.dumps(bad))
            with self.subTest(case=i), mock.patch.object(harness, "_bind_browser") as bind:
                tally, missing, _ = grade.grade_exploration(str(self.work), self.log)
                bind.assert_not_called()
                self.assertIn(self.row[0], missing)
                self.assertFalse(tally)
            self.unlock()

    def test_delayed_http_reset_is_drained_before_publication(self):
        self.prepare("explore")
        admitted = threading.Event()
        closing = threading.Event()
        server_type = canary.fixture["ThreadingHTTPServer"]
        close = server_type.server_close

        def release(server):
            closing.set()
            close(server)

        def delayed_reset(row, agents, out, consent, token, **kwargs):
            write = self.server.events.write

            def delay(*args):
                admitted.set()
                if closing.wait(5):
                    write(*args)

            self.server.events.write = delay
            self.client = socket.create_connection(self.server.server_address, timeout=5)
            self.addCleanup(self.client.close)
            self.client.sendall(b"GET /reset.html?run=discarded HTTP/1.0\r\n\r\n")
            self.assertTrue(admitted.wait(5))
            return self.capture(row, agents, out, consent, token, ["/quiet.html"], **kwargs)

        self.run_row.side_effect = delayed_reset
        with mock.patch.object(server_type, "server_close", release), \
                self.assertRaisesRegex(SystemExit, "Reset"):
            canary.canary(self.work, self.row[0], True)
        self.assertIn(b"200 OK", self.client.recv(1024))
        self.assertEqual(grade.read_event_log(self.log, self.work)[1], 1)
        self.assertIsNone(harness.output_fingerprint(self.work, self.row[0]))
        self.assertFalse(self.server.daemon_threads)

    def test_incomplete_request_has_a_finite_socket_timeout(self):
        self.prepare("explore")

        def idle(*args, **kwargs):
            handler = self.server.RequestHandlerClass
            self.assertTrue(0 < handler.timeout <= 5)
            with mock.patch.object(handler, "timeout", 0.15), \
                    socket.create_connection(self.server.server_address, timeout=3) as client:
                client.sendall(b"GET /quiet.html HTTP/1.0\r\n")
                self.assertEqual(client.recv(10), b"")
            return self.row[0], 1

        self.run_row.side_effect = idle
        with self.assertRaisesRegex(SystemExit, "close failed"):
            canary.canary(self.work, self.row[0], True)
        self.assertEqual(self.server.socket.fileno(), -1)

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
