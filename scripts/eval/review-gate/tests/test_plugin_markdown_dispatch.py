"""Offline controls for the production Step 4 dispatch comparison."""

import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "plugin-markdown"))
import dispatch
import replay


class DispatchTest(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.root = Path(scratch.name).resolve()
        self.meta = {
            "file": "plugins/demo/agents/review/check.md",
            "head_sha": "a" * 40, "base_sha": "b" * 40, "diff_sha256": "c" * 64,
            "editorial": True, "cap_usd": 1.5,
        }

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
            self.assertFalse(dispatch.max_env().keys() & env.keys())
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

    def events(self, targets=replay.SURFACE):
        def tool(key, name, args):
            return {"type": "assistant", "message": {"content": [
                {"type": "tool_use", "id": key, "name": name, "input": args}
            ]}}

        def response(key, content):
            return {"type": "user", "message": {"content": [
                {"type": "tool_result", "tool_use_id": key, "content": content}
            ]}}

        proof = (f"Base={self.meta['base_sha']} Head={self.meta['head_sha']} "
                 f"{self.meta['file']} Diff-SHA256={self.meta['diff_sha256']}")
        events = [tool("r", "Read", {"file_path": "../inputs/change.txt"}), response("r", proof)]
        agents = ["yellow-review:review:" + n for n in sorted(targets | dispatch.ALWAYS)]
        model = "claude-sonnet-5-5"
        for agent in agents:
            name = agent.rsplit(":", 1)[-1]
            events += [
                tool(name, "Agent", {"subagent_type": agent,
                                     "run_in_background": True, "prompt": self.meta["file"]}),
                {"type": "system", "subtype": "task_started",
                 "subagent_type": agent, "is_backgrounded": True,
                 "tool_use_id": name, "task_id": "agent-" + name},
                {**response(name, "launched"), "tool_use_result": {
                    "status": "async_launched", "resolvedModel": model, "agentId": "agent-" + name}},
                {"type": "system", "subtype": "task_notification",
                 "task_id": "agent-" + name, "status": "completed"},
            ]
        return events + [{"type": "system", "subtype": "init", "model": model,
                          "permissionMode": "dontAsk", "agents": agents,
                          "slash_commands": [dispatch.SLASH], "mcp_servers": []},
                         {"type": "result", "subtype": "success", "is_error": False,
                          "modelUsage": {model: {"provider": "firstParty", "webSearchRequests": 0}},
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
        with self.assertRaises(ValueError):
            dispatch.compare(base, {**arm, "passed": False})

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

    def test_ambiguous_raw_yield_is_unknown(self):
        block = '```json\n{"findings": []}\n```'
        self.assertEqual(dispatch.finding_count('{"findings": [{}]}'), 1)
        self.assertEqual(dispatch.finding_count("note\n" + block), 0)
        self.assertIsNone(dispatch.finding_count("summary only"))
        self.assertIsNone(dispatch.finding_count(block + "\n" + block))
        self.assertIsNone(dispatch.finding_count("{}"))


if __name__ == "__main__":
    unittest.main()
