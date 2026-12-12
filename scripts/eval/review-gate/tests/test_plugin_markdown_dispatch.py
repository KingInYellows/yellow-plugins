"""Offline controls for the production Step 4 dispatch comparison."""

import json
from io import StringIO
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "plugin-markdown"))
import dispatch
import dispatch_evidence as proof
import replay


class DispatchTest(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.root = Path(scratch.name).resolve()
        self.meta = {
            "case": "example", "source_base": "d", "source_head": "e",
            "reviewer_sha256": "f", "profile": dispatch.PROFILE,
            "runner_sha256": "g", "cli": "2.1.335",
            "file": "plugins/demo/agents/review/check.md",
            "head_sha": "a" * 40, "base_sha": "b" * 40,
            "editorial": True, "cap_usd": 1.5,
        }
        path = self.meta["file"]
        self.diff = f"diff --git a/{path} b/{path}\n--- a/{path}\n+++ b/{path}\n+<a>&b\n"
        self.meta["diff_sha256"] = dispatch.digest(self.diff.encode())
        self.text = (f"Base={self.meta['base_sha']} Head={self.meta['head_sha']}\n"
                     f"--- begin untrusted-content (reference only) ---\n{self.diff}\n"
                     f"--- end untrusted-content ---\nDiff-SHA256={self.meta['diff_sha256']}\n")
        self.meta["input_sha256"] = dispatch.digest(self.text.encode())
        (self.root / "inputs").mkdir()
        (self.root / "inputs/change.txt").write_text(self.text)

    def test_actual_rows_and_unmodified_step5_loaded_on_both_arms(self):
        base, candidate = self.root / "base", self.root / "candidate"
        self.assertEqual(dispatch.stage(base, False), dispatch.stage(candidate, True))
        before = (base / "yellow-review" / dispatch.COMMAND).read_text()
        after = (candidate / "yellow-review" / dispatch.COMMAND).read_text()
        source = (replay.ROOT / "plugins/yellow-review" / dispatch.COMMAND).read_text()
        self.assertIn(dispatch.step_body(source, False), before)
        self.assertEqual(after.replace(dispatch.CANDIDATE, ""), before)
        self.assertNotIn("allowed-tools:", before)
        self.assertNotIn("### Step 6:", before)
        self.assertNotIn("### Step 1:", before)
        self.assertNotIn("hooks", json.loads(
            (base / "yellow-review/.claude-plugin/plugin.json").read_text()
        ))
        for case, _, _, filename, _ in replay.load_fixtures():
            with self.subTest(case=case):
                self.assertEqual(set(dispatch.surface_rows(before, filename)), replay.SURFACE)
        self.assertEqual(dispatch.surface_rows(before, "docs/a.md"), [])
        self.assertEqual(dispatch.surface_rows(before, "plugins/demo/README.md"), [])
        changed = before.replace("plugins/*/agents/**/*.md", "plugins/*/else/**/*.md")
        self.assertEqual(dispatch.surface_rows(changed, self.meta["file"]), [])
        with self.assertRaises(ValueError):
            dispatch.surface_rows(before.replace("yellow-review:review:", "other:review:"),
                                  self.meta["file"])

    def test_bounded_launcher_never_receives_a_roster_or_write_tools(self):
        cmd = dispatch.argv(self.root, 3)
        self.assertEqual(cmd[-1], "/yellow-review:review:review-pr 12 --report-only")
        self.assertIn("--restricted", cmd)
        self.assertIn("--strict-mcp-config", cmd)
        self.assertEqual(cmd[cmd.index("--max-budget-usd") + 1], "3")
        self.assertEqual(cmd[cmd.index("--permission-mode") + 1], "dontAsk")
        self.assertEqual(cmd[cmd.index("--add-dir") + 1], str(self.root / "fixture"))
        self.assertEqual(cmd.count("--add-dir"), 1)
        self.assertEqual(set(cmd[cmd.index("--tools") + 1].split(",")),
                         {"Read", "Grep", "Glob", "Agent", "TaskList", "TaskOutput"})
        for name in replay.SURFACE:
            self.assertNotIn(name, str(cmd))

    def test_no_api_or_alternate_provider_inherited(self):
        env = {"ANTHROPIC_API_KEY": "fixture", "CLAUDE_CODE_USE_BEDROCK": "1"}
        status = {"loggedIn": True, "authMethod": "claude.ai", "subscriptionType": "max",
                  "apiProvider": "firstParty"}
        with patch.dict(os.environ, env), patch.object(subprocess, "check_output") as check:
            check.return_value = json.dumps(status)
            actual = dispatch.max_env()
            self.assertFalse(actual.keys() & env.keys())
            self.assertEqual(actual["CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS"], "0")
            check.return_value = json.dumps({**status, "apiProvider": "bedrock"})
            with self.assertRaises(ValueError):
                dispatch.max_env()

    def test_searching_parent_cannot_expose_staging_or_trace(self):
        workspace = self.root / "fixture"
        (workspace / "review").mkdir(parents=True)
        (workspace / "inputs").mkdir()
        dispatch.stage(self.root, False)
        (self.root / "trace.jsonl").touch()
        self.assertEqual({p.name for p in workspace.iterdir()}, {"review", "inputs"})
        args = {"path": "..", "pattern": "**/*.md"}
        block = {"type": "tool_use", "name": "Glob", "input": args}
        events = [{"type": "assistant", "parent_tool_use_id": "nested",
                   "message": {"content": [block]}}]
        self.assertTrue(dispatch.local_tools(events, workspace))
        args["pattern"] = "../trace.jsonl"
        self.assertFalse(dispatch.local_tools(events, workspace))
        args["path"] = "../../yellow-review"
        args["pattern"] = "*.md"
        self.assertFalse(dispatch.local_tools(events, workspace))
        block["name"] = "Bash"
        self.assertFalse(dispatch.local_tools(events, workspace))
        block["name"] = "Read"
        block["input"] = {"file_path": str(self.root / "trace.jsonl")}
        self.assertFalse(dispatch.local_tools(events, workspace))

    def test_no_paid_run_in_ci_or_with_invalid_budget(self):
        for ci, amount in (("true", "1"), ("", "6"), ("", "0"), ("", "nan")):
            argv = ["dispatch.py", "current-model-wording", "--out", str(self.root),
                    "--run", "--budget-usd", amount]
            with (self.subTest(ci=ci, amount=amount), patch.dict(os.environ, {"CI": ci}),
                  patch.object(sys, "argv", argv), patch.object(sys, "stderr"),
                  patch.object(dispatch, "run") as run, self.assertRaises(SystemExit)):
                dispatch.main()
            run.assert_not_called()

    def events(self, targets=replay.SURFACE, frozen=False):
        def tool(key, name, args):
            return {"type": "assistant", "message": {"content": [
                {"type": "tool_use", "id": key, "name": name, "input": args}
            ]}}

        def response(key, content):
            return {"type": "user", "message": {"content": [
                {"type": "tool_result", "tool_use_id": key, "content": content}
            ]}}

        lines = len(self.text.splitlines())
        read = {"file": {"filePath": str(self.root / "inputs/change.txt"), "content": self.text,
                         "startLine": 1, "numLines": lines, "totalLines": lines}}
        events = [tool("r", "Read", {"file_path": "../inputs/change.txt"}),
                  {**response("r", self.text), "tool_use_result": read}]
        agents = ["yellow-review:review:" + n for n in sorted(targets | dispatch.ALWAYS)]
        if frozen:
            agents = sorted(key for key in proof.CURRENT_MODELS
                            if key.rsplit(":", 1)[-1] not in replay.SURFACE - targets)
        model = "claude-sonnet-5-5"
        prompt = (f"{proof.OPEN}\n<diff>\n"
                  f"{self.diff.replace('<a>&b', '&lt;a&gt;&amp;b')}</diff>\n{proof.CLOSE}")
        for agent in agents:
            name = agent.rsplit(":", 1)[-1]
            summary = {"reviewer": name, "findings": [], "residual_risks": [], "testing_gaps": []}
            events += [
                tool(name, "Agent", {"subagent_type": agent,
                                     "run_in_background": True, "prompt": prompt}),
                {"type": "system", "subtype": "task_started",
                 "subagent_type": agent, "is_backgrounded": True, "prompt": prompt,
                 "tool_use_id": name, "task_id": "agent-" + name},
                {**response(name, "launched"), "tool_use_result": {
                    "status": "async_launched", "resolvedModel": proof.CURRENT_MODELS[agent],
                    "agentId": "agent-" + name}},
                {"type": "system", "subtype": "task_notification",
                 "summary_is_report": True, "summary": json.dumps(summary),
                 "task_id": "agent-" + name, "status": "completed"},
            ]
        plugins = [{"name": name, "source": name + "@inline", "path": str(self.root.parent / name)}
                   for name in ("yellow-core", "yellow-review")]
        return events + [{"type": "system", "subtype": "init", "model": model,
                          "permissionMode": "dontAsk", "agents": agents, "plugins": plugins,
                          "slash_commands": [dispatch.SLASH], "mcp_servers": []},
                         {"type": "result", "subtype": "success", "is_error": False,
                          "modelUsage": {m: {"provider": "firstParty", "webSearchRequests": 0}
                                         for m in set(proof.CURRENT_MODELS.values())},
                          "permission_denials": [], "total_cost_usd": 1}]

    def passes(self, events, candidate=False, unchanged=True):
        return dispatch.grade(events, self.root, self.meta, candidate, unchanged)["passed"]

    def test_exact_launch_sets_for_both_arms(self):
        full = self.events()
        narrow = self.events(replay.SURFACE - replay.READINESS)
        wrong_pair = self.events(replay.READINESS)
        self.assertTrue(self.passes(full))
        self.assertFalse(self.passes(full, True))
        self.assertTrue(self.passes(narrow, True))
        self.assertFalse(self.passes(narrow))
        self.assertFalse(self.passes(wrong_pair, True))
        self.meta["editorial"] = False
        self.assertTrue(self.passes(full, True))
        self.assertFalse(self.passes(narrow, True))

    def test_matched_reduction_cannot_hide_a_missing_unrelated_reviewer(self):
        self.meta.update(case="example", source_base="d", source_head="e", reviewer_sha256="f",
                         profile=dispatch.PROFILE, runner_sha256="g", cli="2.1.335", cap_usd=5)
        base = dispatch.grade(self.events(), self.root, self.meta, False, True)
        arm = dispatch.grade(self.events(replay.SURFACE - replay.READINESS),
                             self.root, self.meta, True, True)
        self.assertTrue(dispatch.compare(base, arm)["passed"])
        other = "yellow-core:review:pattern-recognition-specialist"
        expanded = {**base, "launched": sorted(base["launched"] + [other]),
                    "reviewer_models": {**base["reviewer_models"], other: "other"}}
        self.assertFalse(dispatch.compare(expanded, arm)["passed"])
        name = arm["launched"][0]
        changed = {**arm, "reviewer_models": {**arm["reviewer_models"], name: "other"}}
        self.assertFalse(dispatch.compare(base, changed)["passed"])
        with self.assertRaises(ValueError):
            dispatch.compare(base, {**arm, "base_sha": "mismatch"})
        self.assertFalse(dispatch.compare(base, {**arm, "passed": False})["passed"])

    def test_cli_task_alias_and_exact_registered_command(self):
        events = self.events()
        for event in events:
            for block in event.get("message", {}).get("content", []):
                if block.get("name") == "Agent":
                    block["name"] = "Task"
        self.assertTrue(self.passes(events))
        events[-2]["slash_commands"] = ["yellow-review:review:pr"]
        self.assertFalse(self.passes(events))
        events[-2].update(slash_commands=[dispatch.SLASH], mcp_servers=[{"name": "extra"}])
        self.assertFalse(self.passes(events))

    def test_denial_partial_failure_or_wrong_input_cannot_qualify(self):
        self.assertFalse(self.passes(self.events(), unchanged=False))
        for index in (0, 1, 2, 3, 4, 5, -1):
            events = self.events()
            with self.subTest(removed=index):
                del events[index]
                self.assertFalse(self.passes(events))
        events = self.events()
        events[-1]["permission_denials"] = [{"tool": "Bash"}]
        self.assertFalse(self.passes(events))
        events = self.events()
        events[5]["status"] = "failed"
        self.assertFalse(self.passes(events))
        events = self.events()
        events[4]["message"]["content"][0]["is_error"] = True
        self.assertFalse(self.passes(events))
        events = self.events()
        events[2]["parent_tool_use_id"] = "nested"
        self.assertFalse(self.passes(events))
        events = self.events()
        events[1]["message"]["content"][0]["content"] = "success"
        self.assertFalse(self.passes(events))
        events = self.events()
        events[-1]["result"] = "All reviewers ran"
        self.assertFalse(self.passes(events[-1:]))
        self.meta["base_sha"] = "d" * 40
        self.assertFalse(self.passes(events))

    def test_require_correlated_background_launch_and_completion(self):
        events = self.events()
        events[3]["subagent_type"] = "different"
        self.assertFalse(self.passes(events))
        events = self.events()
        events[4]["tool_use_result"]["agentId"] = "other"
        self.assertFalse(self.passes(events))
        events = self.events()
        events[5].update(tool_use_id=events[3]["tool_use_id"], task_id="other")
        self.assertFalse(self.passes(events))
        events = self.events()
        events[4]["tool_use_result"]["resolvedModel"] = "unrecorded-model"
        self.assertFalse(self.passes(events))

    def test_every_result_must_pass_and_last_usage_is_cumulative(self):
        events = self.events()
        events[-1]["num_turns"] = 10
        events.append({**events[-1], "num_turns": 1})
        report = dispatch.grade(events, self.root, self.meta, False, True)
        self.assertTrue(report["passed"])
        self.assertEqual(report["turns"], 11)
        self.assertEqual(report["cost_usd"], 1)
        events[-2]["permission_denials"] = [{"tool": "Bash"}]
        self.assertFalse(self.passes(events))
        for event in ({"status": "rejected"}, {"status": "allowed", "isUsingOverage": True}):
            self.assertFalse(self.passes([
                {"type": "rate_limit_event", "rate_limit_info": event}, *self.events()
            ]))
        events = self.events()
        events[-1]["total_cost_usd"] = 2
        self.assertFalse(self.passes(events))

    def test_exact_registered_models_and_roster(self):
        self.meta["case"] = "current-model-wording"
        narrow = replay.SURFACE - replay.READINESS
        base = dispatch.grade(self.events(frozen=True), self.root, self.meta, False, True)
        arm = dispatch.grade(self.events(narrow, True), self.root, self.meta, True, True)
        self.assertEqual((len(base["completed"]), len(arm["completed"])), (10, 8))
        self.assertTrue(dispatch.compare(base, arm)["passed"])
        self.assertFalse(self.passes(self.events()))
        self.assertFalse(self.passes(self.events(narrow), True))
        # Generic matching 8 -> 6 cannot satisfy a frozen 10 -> 8 cohort.
        for row in (base, arm):
            for key in list(row["reviewer_models"]):
                if key.endswith(("comment-analyzer", "pattern-recognition-specialist")):
                    row["reviewer_models"].pop(key)
                    row["launched"].remove(key)
                    row["completed"].remove(key)
        self.assertIn("registered_roster", dispatch.compare(base, arm)["failed_checks"])
        events = self.events(frozen=True)
        events[4]["tool_use_result"]["resolvedModel"] = "claude-opus-5-5"
        self.assertFalse(self.passes(events))
        events = self.events(frozen=True)
        events[-2]["model"] = "claude-haiku-5-5"
        self.assertFalse(self.passes(events))

    def test_staged_plugins_must_be_registered_exactly_once(self):
        for change in ({"path": "/installed"}, {"source": "yellow-review@installed"}):
            events = self.events()
            events[-2]["plugins"][1].update(change)
            self.assertFalse(self.passes(events))
        events = self.events()
        events[-2]["plugins"].append(events[-2]["plugins"][0])
        self.assertFalse(self.passes(events))

    def test_launch_without_whole_fenced_diff_cannot_establish_yield(self):
        prompt = self.events()[3]["prompt"]
        for text in (self.meta["file"], prompt.replace("+++ b/", ""),
                     prompt.replace(proof.CLOSE, ""), prompt + prompt, self.diff):
            events = self.events()
            events[2]["message"]["content"][0]["input"]["prompt"] = text
            events[3]["prompt"] = text
            report = dispatch.grade(events, self.root, self.meta, False, True)
            self.assertTrue(report["dispatch_passed"])
            self.assertFalse(report["passed"])
            self.assertFalse(report["target_yield_verified"])
            self.assertIsNone(report["raw_findings"][events[3]["subagent_type"]])
        events = self.events()
        events[3]["prompt"] = self.meta["file"]
        self.assertFalse(self.passes(events))

    def test_only_a_correlated_child_read_can_substitute_for_the_fence(self):
        events = self.events()
        parent = events[3]["tool_use_id"]
        events[2]["message"]["content"][0]["input"]["prompt"] = self.meta["file"]
        events[3]["prompt"] = self.meta["file"]
        child = [{**event, "parent_tool_use_id": parent} for event in self.events()[:2]]
        self.assertTrue(self.passes(events[:5] + child + events[5:]))
        self.assertFalse(self.passes(events[:6] + child + events[6:]))
        child[1]["parent_tool_use_id"] = "other"
        self.assertFalse(self.passes(events[:5] + child + events[5:]))
        child[1]["parent_tool_use_id"] = parent
        child[1]["tool_use_result"]["file"]["content"] += "modified"
        self.assertFalse(self.passes(events[:5] + child + events[5:]))

    def test_missing_or_malformed_returns_are_unknown(self):
        valid = self.events()[5]["summary"]
        block = f"```json\n{valid}\n```"
        for text in (None, "summary only", block + "\n" + block, "{}",
                     valid.replace("[]", "[{}]"), valid.replace("agent-cli", "wrong"),
                     valid.replace('"findings":', '"findings":[{}], "findings":')):
            events = self.events()
            events[5]["summary"] = text
            base = dispatch.grade(events, self.root, self.meta, False, True)
            self.assertTrue(base["dispatch_passed"])
            self.assertIsNone(base["raw_findings"][events[3]["subagent_type"]])
            arm = dispatch.grade(self.events(replay.SURFACE - replay.READINESS),
                                 self.root, self.meta, True, True)
            result = dispatch.compare(base, arm)
            self.assertTrue(result["dispatch_passed"])
            self.assertFalse(result["passed"])
            self.assertIsNone(result["missing_findings"])
        events = self.events()
        events[5]["summary"] = block
        self.assertTrue(self.passes(events))
        events[5]["summary_is_report"] = False
        self.assertFalse(self.passes(events))

    def test_explicit_legacy_records_cannot_be_confused_with_prose(self):
        text = ("**[P2] comment-accuracy — plugins/demo/agents/review/check.md:4**\n"
                "Finding: Does not match implementation.\nFix: Reword comment.")
        name = "yellow-review:review:comment-analyzer"
        event = {"summary_is_report": True, "summary": text + "\n\n" + text}
        self.assertEqual(len(proof.observed_findings(event, name, self.root)), 2)
        for summary in ("summary", text.replace("plugins/", "../"), text + "\nOther issue"):
            event["summary"] = summary
            self.assertIsNone(proof.observed_findings(event, name, self.root))

    def test_lost_finding_with_equal_count_is_detected(self):
        finding = {
            "file": self.meta["file"], "line": 9, "title": "original",
            "severity": "P1", "scope": "module", "rule": "unclassified",
            "category": "correctness", "confidence": 90, "requires_verification": True,
            "autofix_class": "manual", "owner": "human", "pre_existing": False,
            "suggested_fix": None,
        }
        self.meta["editorial"] = False

        def report(candidate, title):
            events = self.events()
            summary = json.loads(events[5]["summary"])
            summary["findings"] = [{**finding, "title": title}]
            events[5]["summary"] = json.dumps(summary)
            return dispatch.grade(events, self.root, self.meta, candidate, True)

        base = report(False, "original")
        self.assertTrue(dispatch.compare(base, report(True, "original"))["passed"])
        result = dispatch.compare(base, report(True, "different"))
        self.assertFalse(result["passed"])
        self.assertTrue(result["yield_verified"])
        self.assertEqual(result["missing_findings"][0]["line"], 9)
        self.assertNotIn("original", json.dumps(result))

    def test_cli_comparison_names_mismatched_field(self):
        files = [self.root / n for n in ("before", "after")]
        for path, case in zip(files, ("a", "b")):
            path.write_text(json.dumps({"case": case}))
        with (patch.object(sys, "argv", ["dispatch.py", "compare", *map(str, files)]),
              patch.object(sys, "stderr", new_callable=StringIO) as err,
              self.assertRaises(SystemExit)):
            dispatch.main()
        self.assertIn("different case across reports", err.getvalue())

    def test_output_paths_hide_case_from_model(self):
        fixture = replay.load_fixtures()[0]
        with self.assertRaisesRegex(ValueError, "neutral output path"):
            dispatch.run(self.root / fixture[0], fixture, False, None)
        call = ["dispatch.py", fixture[0], "--out", str(self.root)]
        with (patch.object(sys, "argv", call), patch.object(sys, "stdout"),
              patch.object(dispatch, "run", return_value={"dry_run": True}) as run):
            dispatch.main()
        self.assertNotIn(fixture[0], str(run.call_args.args[0]))


if __name__ == "__main__":
    unittest.main()
