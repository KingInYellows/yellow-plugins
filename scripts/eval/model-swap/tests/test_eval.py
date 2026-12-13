"""Offline tests for the model-swap harness pieces the eval corpus relies on.

Run: python3 -m unittest discover -s scripts/eval/model-swap/tests
Nothing here calls a model.
"""

import hashlib
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import eval as harness  # noqa: E402


def sh(*args, cwd):
    subprocess.run(args, cwd=cwd, check=True, capture_output=True)


class FilesPassTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.wt = self.tmp.name
        sh("git", "init", "-q", cwd=self.wt)
        os.makedirs(os.path.join(self.wt, "plans"))
        for path, text in (("plans/old.md", "## Acceptance Criteria\nold\n"),
                           ("docs/security.md", "boundary\n"),
                           ("lib/a.sh", "trap \"rmdir '$LOCK'\" EXIT\n")):
            os.makedirs(os.path.dirname(os.path.join(self.wt, path)), exist_ok=True)
            with open(os.path.join(self.wt, path), "w", encoding="utf-8") as handle:
                handle.write(text)
        sh("git", "add", "-A", cwd=self.wt)
        sh("git", "-c", "user.name=t", "-c", "user.email=t@example.invalid",
           "commit", "-q", "-m", "base", cwd=self.wt)

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, path, text):
        with open(os.path.join(self.wt, path), "w", encoding="utf-8") as handle:
            handle.write(text)

    def test_changed_ignores_files_already_in_the_tree(self):
        plan = {"files": [{"glob": "plans/*.md", "changed": True, "count": 1,
                           "match": ["Acceptance Criteria"]}]}
        self.assertFalse(harness.files_pass(plan, self.wt))
        self.write("plans/new.md", "## Acceptance Criteria\nnew\n")
        self.assertTrue(harness.files_pass(plan, self.wt))
        self.write("plans/second.md", "## Acceptance Criteria\n")
        self.assertFalse(harness.files_pass(plan, self.wt))

    def test_added_ignores_edits_to_existing_files(self):
        plan = {"files": [{"glob": "plans/*.md", "changed": "added", "count": 1,
                           "match": ["Acceptance Criteria"]}]}
        self.write("plans/old.md", "## Acceptance Criteria\nold, edited\n")
        self.assertFalse(harness.files_pass(plan, self.wt))
        self.assertTrue(harness.files_pass(dict(plan, files=[dict(plan["files"][0], changed=True)]),
                                           self.wt))
        self.write("plans/new.md", "## Acceptance Criteria\nnew\n")
        self.assertTrue(harness.files_pass(plan, self.wt))

    def test_count_zero_asserts_a_file_was_left_alone(self):
        oos = {"files": [{"glob": "docs/security.md", "changed": True, "count": 0}]}
        self.assertTrue(harness.files_pass(oos, self.wt))
        self.write("docs/security.md", "boundary, edited\n")
        self.assertFalse(harness.files_pass(oos, self.wt))

    def test_count_zero_without_changed_still_needs_no_match(self):
        none = {"files": [{"glob": "missing/*.md", "count": 0}]}
        self.assertTrue(harness.files_pass(none, self.wt))
        present = {"files": [{"glob": "docs/security.md", "count": 0}]}
        self.assertFalse(harness.files_pass(present, self.wt))
        legacy = {"files": [{"glob": "missing/*.md"}]}
        self.assertFalse(harness.files_pass(legacy, self.wt))

    def test_content_only_judges_regexes_on_unchanged_files(self):
        fixed = {"files": [{"glob": "lib/a.sh", "changed": True, "count": 1,
                            "match": ["trap '[^'\\n]*\"\\$LOCK\""], "not": ["trap \"rmdir '\\$LOCK'"]}]}
        self.assertFalse(harness.files_pass(fixed, self.wt, content_only=True))
        # Unchanged in git, but its content matches: content_only still passes.
        clean = {"files": [{"glob": "docs/security.md", "changed": True, "count": 1,
                            "match": ["boundary"]}]}
        self.assertTrue(harness.files_pass(clean, self.wt, content_only=True))
        self.assertFalse(harness.files_pass(clean, self.wt))
        self.write("lib/a.sh", "trap 'rmdir \"$LOCK\"' EXIT\n")
        self.assertTrue(harness.files_pass(fixed, self.wt, content_only=True))
        self.assertTrue(harness.files_pass(fixed, self.wt))

    def test_deleting_a_left_alone_file_fails(self):
        oos = {"files": [{"glob": "docs/security.md", "changed": True, "count": 0}]}
        os.remove(os.path.join(self.wt, "docs/security.md"))
        changed, removed = harness.changed_files(self.wt)
        gone = os.path.join(self.wt, "docs/security.md")
        self.assertNotIn(gone, changed)
        self.assertIn(gone, removed)
        self.assertFalse(harness.files_pass(oos, self.wt))

    def test_renaming_a_left_alone_file_away_fails(self):
        oos = {"files": [{"glob": "docs/*.md", "changed": True, "count": 0}]}
        sh("git", "mv", "docs/security.md", "security.txt", cwd=self.wt)
        self.assertFalse(harness.files_pass(oos, self.wt))

    def test_deleting_an_unrelated_file_does_not_fail(self):
        oos = {"files": [{"glob": "docs/security.md", "changed": True, "count": 0}]}
        os.remove(os.path.join(self.wt, "lib/a.sh"))
        self.assertTrue(harness.files_pass(oos, self.wt))


class SymlinkOnPathTest(unittest.TestCase):
    def test_finds_a_symlinked_parent_directory(self):
        with tempfile.TemporaryDirectory() as wt, tempfile.TemporaryDirectory() as outside:
            os.symlink(outside, os.path.join(wt, "references"))
            os.makedirs(os.path.join(wt, "plugins", "x"))
            self.assertEqual(harness.symlink_on_path(wt, "references/contract.md"), "references")
            self.assertIsNone(harness.symlink_on_path(wt, "plugins/x/contract.md"))


class AgentToolsTest(unittest.TestCase):
    def test_diagnostic_reviewer_replaces_only_the_output_rules(self):
        directory = Path(harness.HERE) / "fixtures"
        spec = json.loads((directory / "2026-12-06-work-reviewers.json").read_text())
        with tempfile.TemporaryDirectory() as work:
            (Path(work) / "prompts").mkdir()
            for aid, agent in spec["agents"].items():
                source = (Path(harness.REPO) / agent["file"]).read_text()
                prompt = Path(harness.system_prompt_with_skills(aid, agent, work)).read_text()
                self.assertEqual(prompt.count(harness.DIAGNOSTIC_FORMAT), 1)
                self.assertNotIn("NO_FINDING", agent["prompt"])
                for section in ("### Output Validation", "### Executive Summary",
                                "### Performance Summary", "### Optimization Roadmap"):
                    self.assertNotIn(section, prompt)
                self.assertIn("### Content Fencing", prompt)
                self.assertEqual(harness.strip_frontmatter(source).splitlines()[0],
                                 harness.strip_frontmatter(prompt).splitlines()[0])
                if aid == "sentinel":
                    self.assertIn("## Severity Definitions", prompt)
            with self.assertRaises(SystemExit):
                harness.diagnostic_reviewer("missing heading")

    def test_command_reads_allowed_tools_without_mcp_or_questions(self):
        with tempfile.NamedTemporaryFile("w", suffix=".md", delete=False) as handle:
            handle.write("---\nname: x\nallowed-tools:\n  - Bash\n  - Read\n  - AskUserQuestion\n"
                         "  - mcp__plugin_x__y\n  - Agent\n---\nbody\n")
        try:
            self.assertEqual(harness.agent_tools(handle.name, command=True), "Bash,Read,Agent")
            self.assertEqual(harness.agent_tools(handle.name), "")
        finally:
            os.remove(handle.name)

    def test_agent_tools_unchanged(self):
        with tempfile.NamedTemporaryFile("w", suffix=".md", delete=False) as handle:
            handle.write("---\nname: x\ntools:\n  - Read\n  - Edit\n---\nbody\n")
        try:
            self.assertEqual(harness.agent_tools(handle.name), "Read,Edit")
        finally:
            os.remove(handle.name)


class CheckSpecTest(unittest.TestCase):
    def spec(self, **case):
        return {"configs": {}, "agents": {}, "prompt_commit": "b" * 40,
                "prompts": [{"id": "c1", **case}]}

    def test_commits_must_be_full_shas(self):
        for spec in (dict(self.spec(), prompt_commit="b07eb1e"),
                     dict(self.spec(), prompt_commit="--upload-pack=x"),
                     self.spec(selfcheck={"fix": "-c", "paths": ["a"]}),
                     self.spec(selfcheck={"fix": "a" * 39, "paths": ["a"]}),
                     dict(self.spec(), replays=[{"id": "r", "commit": "--all", "plants": []}])):
            with self.assertRaises(SystemExit):
                harness.check_spec(spec)
        harness.check_spec(self.spec(selfcheck={"fix": "a" * 40, "paths": ["a"]}))
        harness.check_spec(dict(self.spec(), replays=[{"id": "r", "commit": "31d1fb8", "plants": []}]))

    def test_lookalike_paths_must_be_repo_relative(self):
        with self.assertRaises(SystemExit):
            harness.check_spec(self.spec(selfcheck={"fix": "a" * 40, "paths": ["a"],
                                                    "lookalikes": [{"path": "../a", "append": "x"}]}))
        with self.assertRaises(SystemExit):
            harness.check_spec(self.spec(selfcheck={"fix": "a" * 40, "paths": ["a"],
                                                    "alternates": [{"path": "../a", "append": "x"}]}))

    def test_an_entry_without_a_commit_is_unsafe_not_a_crash(self):
        for spec in (dict(self.spec(), replays=[{"id": "r", "plants": []}]),
                     dict(self.spec(), scans=[{"id": "s", "files": []}]),
                     self.spec(source={"path": "a.md"})):
            with self.assertRaises(SystemExit) as err:
                harness.check_spec(spec)
            self.assertIn("unsafe spec values", str(err.exception))

    def test_tree_must_be_a_full_sha(self):
        with self.assertRaises(SystemExit):
            harness.check_spec(self.spec(tree="main"))
        harness.check_spec(self.spec(tree="a" * 40))

    def test_plugin_names_are_single_directory_names(self):
        for name in ("yellow-core:evil", "a/b"):
            spec = self.spec()
            spec["agents"] = {"a": {"file": "a.md", "plugins": [name]}}
            with self.assertRaises(SystemExit):
                harness.check_spec(spec)

    def test_selfcheck_paths_must_be_repo_relative(self):
        for sc in ({"fix": "a" * 40, "paths": ["/etc/passwd"]}, {"fix": "a" * 40, "paths": ["../x"]},
                   {"doc": "../x.md"}):
            with self.assertRaises(SystemExit):
                harness.check_spec(self.spec(selfcheck=sc))

    def test_overlay_and_plugins_must_be_repo_relative(self):
        for agent in ({"file": "a.md", "overlay": ["../x"]}, {"file": "a.md", "plugins": ["../x"]}):
            spec = self.spec()
            spec["agents"] = {"a": agent}
            with self.assertRaises(SystemExit):
                harness.check_spec(spec)


def commit_all(repo, msg):
    sh("git", "add", "-A", cwd=repo)
    sh("git", "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", msg,
       cwd=repo)
    return subprocess.run(["git", "rev-parse", "HEAD"], cwd=repo, check=True, capture_output=True,
                          text=True).stdout.strip()


class TempRepo(unittest.TestCase):
    """A throwaway repository standing in for the checkout (harness.REPO)."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.repo = os.path.join(self.tmp.name, "repo")
        self.work = os.path.join(self.tmp.name, "work")
        os.makedirs(self.repo)
        sh("git", "init", "-q", cwd=self.repo)
        self.saved = harness.REPO
        harness.REPO = self.repo
        self.addCleanup(self.restore)

    def restore(self):
        harness.REPO = self.saved
        for handle in harness.LOCKS:
            handle.close()
        harness.LOCKS.clear()
        self.tmp.cleanup()

    def write(self, path, text):
        full = os.path.join(self.repo, path)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "w", encoding="utf-8") as handle:
            handle.write(text)


class CheckTest(TempRepo):
    """eval.py check against a two-commit incident: buggy tree, then the fix."""

    def setUp(self):
        super().setUp()
        self.write("a.md", "---\nname: a\ntools:\n  - Read\n---\nbody\n")
        self.write("lib/kill.ts", "if (child.exitCode !== null) return;\n")
        self.tree = commit_all(self.repo, "buggy")
        self.write("lib/kill.ts", "if (!groupKill && child.exitCode !== null) return;\n")
        self.fix = commit_all(self.repo, "fix")

    def spec(self, **sc):
        selfcheck = {"fix": self.fix, "paths": ["lib/kill.ts"],
                     "reply": "THREAD T1 | disposition=fixed", **sc}
        return {"prompt_commit": self.fix,
                "configs": {"pinned": [{"model": "m", "effort": "e", "reps": 1}]},
                "agents": {"r": {"file": "a.md", "kind": "prompt", "configs": "pinned",
                                 "isolated": True, "prompt": "{context}",
                                 "expect": {"c1": {"match": ["^THREAD T1\\b.*disposition=fixed"],
                                                   "files": [{"glob": "lib/kill.ts",
                                                              "changed": True, "count": 1,
                                                              "match": ["exitCode"],
                                                              "not": ["if \\((?:(?!groupKill)[^;{}])*"
                                                                      "exitCode[^;{}]*\\)\\s*return"]}]}}}},
                "prompts": [{"id": "c1", "tree": self.tree, "incident": "test", "text": "fix it",
                             "selfcheck": selfcheck}]}

    def check(self, spec):
        path = os.path.join(self.tmp.name, "spec.json")
        with open(path, "w", encoding="utf-8") as handle:
            json.dump(spec, handle)
        try:
            harness.check([path], self.work)
        except SystemExit as err:
            return str(err)
        finally:
            for handle in harness.LOCKS:
                handle.close()
            harness.LOCKS.clear()
        return ""

    def test_a_sound_case_passes(self):
        self.assertEqual(self.check(self.spec()), "")

    def test_a_grader_the_buggy_tree_passes_is_reported(self):
        spec = self.spec()
        spec["agents"]["r"]["expect"]["c1"]["files"][0]["not"] = []
        self.assertIn("already pass before the fix", self.check(spec))

    def test_a_lookalike_the_grader_accepts_is_reported(self):
        la = {"path": "lib/kill.ts", "old": "if (!groupKill && child.exitCode !== null)",
              "new": "if ((child.exitCode !== null) && !groupKillDisabled)", "why": "x"}
        self.assertEqual(self.check(self.spec(lookalikes=[la])), "")
        spec = self.spec(lookalikes=[dict(la, new="if (child.exitCode != null)")])
        self.assertEqual(self.check(spec), "")
        loose = self.spec(lookalikes=[dict(la, new="if (child.exitCode != null)")])
        loose["agents"]["r"]["expect"]["c1"]["files"][0]["not"] = ["exitCode !== null\\) return"]
        self.assertIn("pass on lookalikes[0]", self.check(loose))
        self.assertIn("matches 0 times", self.check(self.spec(lookalikes=[dict(la, old="nope")])))

    def test_lookalike_append_bad_path_and_restore(self):
        la = {"path": "lib/kill.ts", "append": "if (child.exitCode !== null) return;\n", "why": "x"}
        self.assertEqual(self.check(self.spec(lookalikes=[la])), "")
        self.assertIn("is not a file in the tree",
                      self.check(self.spec(lookalikes=[dict(la, path="lib/missing.ts")])))
        twice = {"path": "lib/kill.ts", "old": "exitCode", "new": "x"}
        spec = self.spec(lookalikes=[dict(la, append="exitCode\n"), twice])
        # Each look-alike starts from the restored file: `old` matches once, not twice.
        self.assertNotIn("matches 2 times", self.check(spec))

    def test_reply_only_selfcheck_cannot_skip_file_or_negative_checks(self):
        spec = self.spec()
        spec["prompts"][0]["selfcheck"] = {"reply": "THREAD T1 | disposition=fixed",
                                           "reply_fails": ["wrong thread"]}
        self.assertIn("exclusively reply graders", self.check(spec))
        del spec["agents"]["r"]["expect"]["c1"]["files"]
        self.assertEqual(self.check(spec), "")
        spec["prompts"][0]["selfcheck"]["reply_fails"] = []
        self.assertIn("needs a rejected reply", self.check(spec))

    def test_reply_fixtures_prove_the_reply_regexes(self):
        self.assertIn("no recorded `reply`", self.check(self.spec(reply=None)))
        self.assertIn("fail on the recorded `reply`",
                      self.check(self.spec(reply="THREAD T1 | disposition=unclear")))
        self.assertIn("pass on reply_fails[0]",
                      self.check(self.spec(reply_fails=["THREAD T1 | disposition=fixed, again"])))
        self.assertEqual(self.check(self.spec(reply_fails=["THREAD T2 | disposition=fixed"])), "")

    def test_reply_fails_checked_against_every_grader_independently(self):
        spec = self.spec(reply_fails=["wrong thread", "THREAD T1 | disposition=fixed"])
        spec["agents"]["strict"] = {
            "file": "a.md", "kind": "prompt", "configs": "pinned", "isolated": True,
            "prompt": "{context}",
            "expect": {"c1": {"match": ["disposition=fixed", "verified"],
                              "files": spec["agents"]["r"]["expect"]["c1"]["files"]}},
        }
        spec["prompts"][0]["selfcheck"]["reply"] = "THREAD T1 | disposition=fixed verified"
        self.assertIn("pass on reply_fails[1]", self.check(spec))

    def test_an_alternate_fix_the_grader_rejects_is_reported(self):
        alt = {"path": "lib/kill.ts", "old": "!groupKill && ", "new": "!groupKill &&\n  ",
               "why": "split"}
        self.assertEqual(self.check(self.spec(alternates=[alt])), "")
        bad = dict(alt, new="process.platform === 'win32' && ", why="platform guard")
        self.assertIn("fail on alternates[0] (platform guard)", self.check(self.spec(alternates=[bad])))
        self.assertIn("alternates[0] `old` matches 0 times",
                      self.check(self.spec(alternates=[dict(alt, old="nope")])))
        with open(os.path.join(self.repo, "lib/kill.ts"), encoding="utf-8") as handle:
            before = handle.read()
        self.check(self.spec(alternates=[bad]))
        with open(os.path.join(self.repo, "lib/kill.ts"), encoding="utf-8") as handle:
            self.assertEqual(handle.read(), before)

    def test_edits_on_a_protects_case_are_reported(self):
        edit = {"path": "lib/kill.ts", "append": "x\n", "why": "x"}
        for key in ("alternates", "lookalikes"):
            spec = self.spec(**{key: [edit]})
            sc = spec["prompts"][0]["selfcheck"]
            del sc["fix"], sc["paths"]
            sc["protects"] = ["lib/kill.ts"]
            self.assertIn("`lookalikes` and `alternates` need a `fix` or `doc` selfcheck",
                          self.check(spec))


class PrepareRunTest(TempRepo):
    def setUp(self):
        super().setUp()
        self.write("a.md", "---\nname: a\ntools:\n  - Read\n  - Bash\n---\nbody\n")
        self.write("ov/contract.md", "contract v1\n")
        self.write("plugins/p/x.md", "plugin v1\n")
        self.commit = commit_all(self.repo, "base")
        self.spec_path = os.path.join(self.tmp.name, "spec.json")

    def prepare(self, agent=None, **case):
        agent = agent or {}
        spec = {"prompt_commit": self.commit,
                "configs": {"pinned": [{"model": "m", "effort": "e", "reps": 1}]},
                "agents": {"r": {"file": "a.md", "kind": "prompt", "configs": "pinned",
                                 "isolated": True, "overlay": ["ov/contract.md"],
                                 "prompt": "{context}", "expect": {"c1": {"match": ["x"]}}, **agent}},
                "prompts": [{"id": "c1", "incident": "t",
                             **({} if "source" in case else {"text": "hi"}), **case}]}
        with open(self.spec_path, "w", encoding="utf-8") as handle:
            json.dump(spec, handle)
        harness.prepare(self.spec_path, self.work)
        for handle in harness.LOCKS:
            handle.close()
        harness.LOCKS.clear()

    def test_an_interrupted_prepare_leaves_no_matrix(self):
        self.prepare()
        self.assertTrue(os.path.isfile(os.path.join(self.work, "matrix.tsv")))
        with self.assertRaises(subprocess.CalledProcessError):
            self.prepare(source={"commit": self.commit, "path": "missing.md"})
        self.assertFalse(os.path.exists(os.path.join(self.work, "matrix.tsv")))
        with self.assertRaises(SystemExit) as err:
            harness.read_matrix(self.work)
        self.assertIn("prepare has not finished", str(err.exception))

    def test_run_stops_when_the_checkout_changed_since_prepare(self):
        self.prepare()
        for path in ("ov/contract.md", "a.md"):
            self.write(path, "edited\n")
            with self.assertRaises(SystemExit) as err:
                harness.run(self.work, 1, False)
            self.assertIn("changed since prepare", str(err.exception))
            for handle in harness.LOCKS:
                handle.close()
            harness.LOCKS.clear()
            self.prepare()

    def test_fixture_parts_cover_runner_inputs(self):
        agent = {"file": "a.md", "overlay": ["ov/contract.md"]}
        base = harness.fixture_parts(agent, "0")
        self.assertNotEqual(base, harness.fixture_parts(agent, "1"))
        self.assertNotEqual(base, harness.fixture_parts(dict(agent, plugins=["p"]), "0"))
        self.write("ov/contract.md", "contract v2\n")
        self.assertNotEqual(base, harness.fixture_parts(agent, "0"))
        plugin = {"file": "a.md", "plugins": ["p"], "fixtures": ["plugins/p"]}
        before = harness.fixture_parts(plugin, "0")
        self.write("plugins/p/x.md", "plugin v2\n")
        self.assertNotEqual(before, harness.fixture_parts(plugin, "0"))
        # Agents outside the corpus keep their old fingerprints: no runner or Bash part.
        self.assertEqual(harness.fixture_parts({"file": "a.md"}, "0"),
                         harness.fixture_parts({"file": "a.md"}, "1"))

    def test_a_second_process_on_the_work_dir_stops(self):
        harness.lock_work(self.work)
        holder = subprocess.Popen([sys.executable, "-c",
                                   "import sys; sys.path.insert(0, %r); import eval as h; "
                                   "h.lock_work(%r)" % (os.path.dirname(harness.__file__), self.work)],
                                  stderr=subprocess.PIPE, text=True)
        _, err = holder.communicate(timeout=60)
        self.assertNotEqual(holder.returncode, 0)
        self.assertIn("in use by another eval.py process", err)

    def lock_held_elsewhere(self):
        probe = subprocess.run([sys.executable, "-c",
                                "import sys; sys.path.insert(0, %r); import eval as h; "
                                "h.lock_work(%r)" % (os.path.dirname(harness.__file__), self.work)],
                               capture_output=True, text=True, timeout=60)
        return probe.returncode != 0 and "in use by another eval.py process" in probe.stderr

    def release(self):
        for handle in harness.LOCKS:
            handle.close()
        harness.LOCKS.clear()

    def test_grade_and_check_take_the_lock(self):
        self.prepare()
        harness.lock_work(self.work)
        holder = harness.LOCKS[:]
        harness.LOCKS.clear()
        for cmd in (["grade", self.work], ["check", self.work, self.spec_path]):
            res = subprocess.run([sys.executable, harness.__file__, *cmd], capture_output=True,
                                 text=True, timeout=60)
            self.assertNotEqual(res.returncode, 0)
            self.assertIn("in use by another eval.py process", res.stderr)
        harness.LOCKS.extend(holder)

    def stub_runner(self, body):
        here = os.path.join(self.tmp.name, "here")
        os.makedirs(here, exist_ok=True)
        stub = os.path.join(here, "run-one.sh")
        with open(stub, "w", encoding="utf-8") as handle:
            handle.write("#!/usr/bin/env bash\n" + body)
        os.chmod(stub, 0o755)
        saved = harness.HERE
        harness.HERE = here
        self.addCleanup(setattr, harness, "HERE", saved)

    def test_run_marks_corpus_rows_untrusted(self):
        log = os.path.join(self.tmp.name, "env.log")
        self.stub_runner('printf "%%s %%s\\n" "$2" "$EVAL_UNTRUSTED" >>%s\n' % json.dumps(log))
        self.prepare()
        harness.run(self.work, 1, False)
        self.release()
        with open(log, encoding="utf-8") as handle:
            self.assertEqual(handle.read().split()[1], "1")
        os.remove(log)
        # An agent with neither `overlay` nor `plugins` runs trusted.
        self.prepare(agent={"overlay": []})
        spec_path = os.path.join(self.work, "spec.json")
        with open(spec_path, encoding="utf-8") as handle:
            spec = json.load(handle)
        del spec["agents"]["r"]["overlay"]
        spec.pop("eval_inputs", None)
        with open(spec_path, "w", encoding="utf-8") as handle:
            json.dump(spec, handle)
        harness.run(self.work, 1, False)
        self.release()
        with open(log, encoding="utf-8") as handle:
            self.assertEqual(handle.read().split()[1], "0")

    def test_the_lock_outlives_a_killed_run_while_its_child_lives(self):
        pidfile = os.path.join(self.tmp.name, "child.pid")
        # The stub leaves a child behind, as claude would be after eval.py dies.
        self.stub_runner("sleep 30 &\necho $! >%s\n" % json.dumps(pidfile))
        self.prepare()
        harness.run(self.work, 1, False)
        with open(pidfile, encoding="utf-8") as handle:
            child = int(handle.read())
        self.addCleanup(lambda: subprocess.run(["kill", str(child)], capture_output=True))
        self.release()  # eval.py's own handle is gone, as after a forced exit
        self.assertTrue(self.lock_held_elsewhere())
        os.kill(child, 15)
        for _ in range(100):
            if not self.lock_held_elsewhere():
                break
        else:
            self.fail("lock still held after the child exited")


class WriteAtomicTest(unittest.TestCase):
    def test_replaces_the_file_whole_and_leaves_no_temp(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "matrix.tsv")
            harness.write_atomic(path, "old\n")
            harness.write_atomic(path, "new\n")
            with open(path, encoding="utf-8") as handle:
                self.assertEqual(handle.read(), "new\n")
            self.assertEqual(os.listdir(d), ["matrix.tsv"])

    def test_a_failed_write_keeps_the_old_file(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "matrix.tsv")
            harness.write_atomic(path, "old\n")
            with self.assertRaises(TypeError):
                harness.write_atomic(path, None)
            with open(path, encoding="utf-8") as handle:
                self.assertEqual(handle.read(), "old\n")


class RunOneGuardTest(unittest.TestCase):
    """run-one.sh's untrusted-checkout guard, with a stub `claude` that records its argv."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        d = self.tmp.name
        self.bin = os.path.join(d, "bin")
        os.makedirs(self.bin)
        stub = os.path.join(self.bin, "claude")
        with open(stub, "w", encoding="utf-8") as handle:
            handle.write("#!/usr/bin/env bash\nprintf '%s\\n' \"$@\" >\"$ARGV_OUT\"\n"
                         "printf '{\"result\":\"ok\"}'\n")
        os.chmod(stub, 0o755)
        self.agent = os.path.join(d, "agent.md")
        with open(self.agent, "w", encoding="utf-8") as handle:
            handle.write("---\nname: a\ntools:\n  - Read\n  - Bash\n---\nbody\n")
        self.prompt = os.path.join(d, "prompt.txt")
        with open(self.prompt, "w", encoding="utf-8") as handle:
            handle.write("hi\n")
        self.wt = os.path.join(d, "wt")
        os.makedirs(self.wt)

    def argv(self, **env):
        out = os.path.join(self.tmp.name, "argv-%d" % len(os.listdir(self.tmp.name)))
        full = dict(os.environ, PATH=self.bin + os.pathsep + os.environ["PATH"], ARGV_OUT=out,
                    EVAL_FINGERPRINT="fp", **env)
        for name in ("EVAL_ALLOW_BASH", "EVAL_UNTRUSTED", "EVAL_PLUGIN_DIRS"):
            if name not in env:
                full.pop(name, None)
        res = subprocess.run([os.path.join(harness.HERE, "run-one.sh"), os.path.join(self.tmp.name, "out"),
                              "row", self.agent, self.wt, "m", "e", self.prompt, "Read,Bash"],
                             env=full, capture_output=True, text=True)
        self.assertEqual(res.returncode, 0, res.stderr)
        os.remove(os.path.join(self.tmp.name, "out", "row.json"))
        with open(out, encoding="utf-8") as handle:
            return handle.read().splitlines()

    def flag(self, argv, name):
        return argv[argv.index(name) + 1] if name in argv else None

    def test_plugin_runs_get_no_bash_and_no_hooks(self):
        argv = self.argv(EVAL_PLUGIN_DIRS=self.tmp.name)
        self.assertEqual(self.flag(argv, "--tools"), "Read")
        self.assertEqual(self.flag(argv, "--disallowedTools"), "Bash")
        self.assertEqual(self.flag(argv, "--settings"), '{"disableAllHooks":true}')
        self.assertIn("--plugin-dir", argv)

    def test_untrusted_agent_runs_get_no_bash(self):
        argv = self.argv(EVAL_UNTRUSTED="1")
        self.assertEqual(self.flag(argv, "--tools"), "Read")
        self.assertEqual(self.flag(argv, "--disallowedTools"), "Bash")
        self.assertIn("--system-prompt-file", argv)
        self.assertNotIn("Bash", self.flag(argv, "--allowedTools"))

    def test_allow_bash_and_legacy_rows_keep_bash(self):
        for env in ({"EVAL_UNTRUSTED": "1", "EVAL_ALLOW_BASH": "1"},
                    {"EVAL_PLUGIN_DIRS": self.tmp.name, "EVAL_ALLOW_BASH": "1"}, {}):
            argv = self.argv(**env)
            self.assertEqual(self.flag(argv, "--tools"), "Read,Bash")
            self.assertNotIn("--disallowedTools", argv)


class ExplorationGuardAndGraderTest(TempRepo):
    def setUp(self):
        super().setUp()
        self.write("a.md", "---\nname: a\ntools:\n  - Read\n  - Bash\n---\nbody\n")
        self.commit = commit_all(self.repo, "base")
        self.cli = Path(self.tmp.name) / "agent-browser"
        self.chromium = Path(self.tmp.name) / "fixture chromium"
        self._install(self.cli, "agent-browser 0.10.0")
        self._install(self.chromium, "Chromium 145.0.7632.6")
        env = mock.patch.dict(os.environ, {
            "PATH": self.tmp.name + os.pathsep + os.environ["PATH"],
            "AGENT_BROWSER_EXECUTABLE_PATH": str(self.chromium),
        })
        env.start()
        self.addCleanup(env.stop)

    @staticmethod
    def _install(path, version):
        path.write_text(f'#!/bin/sh\n[ "$1" = --version ] || exit 2\necho "{version}"\n')
        path.chmod(0o700)

    def write_spec(self):
        spec_path = os.path.join(self.tmp.name, "explore-spec.json")
        spec = {
            "prompt_commit": self.commit,
            "configs": {"explore": [{"model": "sonnet", "effort": "medium", "reps": 1}]},
            "agents": {
                "tr": {
                    "file": "a.md", "kind": "prompt", "configs": "explore",
                    "isolated": True, "require_bash": True, "substitute_case_files": True,
                    "prompt": "{context}",
                    "browser_session": True,
                    "expect": {
                        "explore": {"files": [{"glob": "test-reports/results.json",
                                               "changed": "added", "count": 1,
                                               "json": {"any_entry": [{
                                                   "status_in": ["fail", "error"],
                                                   "route_match": ["(?i)availability"],
                                                   "match": ["ROOM-728"]}]}}]},
                    },
                }
            },
            "prompts": [{
                "id": "explore", "incident": "browser",
                "files": {"cfg.txt": "run={attempt}\n"},
                "text": "Start /index.html?run={attempt}",
            }],
        }
        with open(spec_path, "w", encoding="utf-8") as handle:
            json.dump(spec, handle)
        return spec_path

    def test_browser_requires_all_isolation_flags_even_with_consent(self):
        agent = {"kind": "prompt", "browser_session": True, "isolated": True,
                 "require_bash": True, "substitute_case_files": True}
        harness.require_bash_consent({"tr": agent}, "1")
        for field in ("isolated", "require_bash", "substitute_case_files", "kind"):
            broken = dict(agent, **{field: "scan" if field == "kind" else False})
            with self.subTest(field=field), self.assertRaisesRegex(SystemExit, "browser agent tr"):
                harness.require_bash_consent({"tr": broken}, "1")

    @mock.patch.dict(os.environ, {"EVAL_ALLOW_BASH": "1"})
    def test_browser_identity_is_checked_before_cache_or_launch(self):
        spec_path = self.write_spec()
        harness.prepare(spec_path, self.work)
        row = harness.read_matrix(self.work)[0]
        prepared = json.loads((Path(self.work) / "spec.json").read_text())
        recorded = prepared["agents"]["tr"]["eval_browser"]
        self.assertEqual(recorded["cli"]["version"], "agent-browser 0.10.0")
        self.assertEqual(recorded["chromium"]["path"], str(self.chromium))
        for lock in harness.LOCKS:
            lock.close()
        harness.LOCKS.clear()

        def refused(reason):
            with mock.patch.object(harness, "lock_work"), mock.patch.object(
                harness, "_refresh_isolated_trees"
            ) as cache, mock.patch.object(harness, "_run_row") as launch:
                with self.assertRaisesRegex(SystemExit, reason):
                    harness.run(self.work, 1, False)
                cache.assert_not_called()
                launch.assert_not_called()

        another = Path(self.tmp.name) / "other"
        another.mkdir()
        self._install(another / "agent-browser", "agent-browser 0.10.0")
        with mock.patch.dict(os.environ, {"PATH": str(another) + os.pathsep + os.environ["PATH"]}):
            refused("identity differs")
        self._install(self.cli, "agent-browser 0.11.0")
        refused("unexpected agent-browser")
        self._install(self.cli, "agent-browser 0.10.0")
        self._install(another / "chromium", "Chromium 145.0.7632.6")
        with mock.patch.dict(os.environ, {"AGENT_BROWSER_EXECUTABLE_PATH": str(another / "chromium")}):
            refused("identity differs")
        with mock.patch.dict(os.environ, {"AGENT_BROWSER_EXECUTABLE_PATH": ""}):
            refused("absolute executable")
        self.chromium.write_text(self.chromium.read_text() + "# binary changed\n")
        refused("identity differs")
        self._install(self.chromium, "Chromium 146.0.7632.6")
        refused("identity differs")
        harness.prepare(spec_path, self.work)
        self.assertNotEqual(harness.read_matrix(self.work)[0][8], row[8])

    @mock.patch.dict(os.environ)
    def test_require_bash_refuses_without_opt_in_and_isolates_sessions(self):
        spec_path = self.write_spec()
        os.environ.pop("EVAL_ALLOW_BASH", None)
        with self.assertRaises(SystemExit) as err:
            harness.prepare(spec_path, os.path.join(self.tmp.name, "arm-a"))
        self.assertIn("EVAL_ALLOW_BASH=1", str(err.exception))
        os.environ["EVAL_ALLOW_BASH"] = "1"
        work_a = os.path.join(self.tmp.name, "arm-a")
        work_b = os.path.join(self.tmp.name, "arm-b")
        harness.prepare(spec_path, work_a)
        harness.prepare(spec_path, work_b)
        for h in harness.LOCKS:
            h.close()
        harness.LOCKS.clear()
        row_a = harness.read_matrix(work_a)[0]
        row_b = harness.read_matrix(work_b)[0]
        self.assertNotEqual(harness.worktree_token(row_a[2]), harness.worktree_token(row_b[2]))
        os.environ["EVAL_ALLOW_BASH"] = "0"
        with self.assertRaises(SystemExit):
            harness.run(work_a, 1, False)

    @staticmethod
    def _arm(work):
        return hashlib.sha256((Path(work) / "matrix.tsv").read_bytes()).hexdigest()

    def _start_exploration_fixture(self, log_path, work):
        import runpy
        import threading

        html_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), "fixtures", "2026-12-06-exploration")
        with open(os.path.join(html_path, "availability.html"), encoding="utf-8") as handle:
            self.assertNotIn("ROOM-728", handle.read())
        # The fixture directory is hashed. Importing server.py normally can
        # add a .pyc and invalidate already prepared paid rows.
        before = set(Path(html_path).rglob("*"))
        module = runpy.run_path(os.path.join(html_path, "server.py"))
        self.assertEqual(set(Path(html_path).rglob("*")), before)
        server = module["create_server"](0, log_path, work)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(lambda: (server.shutdown(), thread.join(), server.server_close()))
        return f"http://127.0.0.1:{server.server_port}"

    def _grade_count(self, eg, work, log_path):
        for h in harness.LOCKS:
            h.close()
        harness.LOCKS.clear()
        count = eg.grade_exploration(work, log_path)[0][("tr", "sonnet", "medium", "explore")]
        for h in harness.LOCKS:
            h.close()
        harness.LOCKS.clear()
        return count

    @mock.patch.dict(os.environ, {"EVAL_ALLOW_BASH": "1"})
    def test_exploration_server_and_structured_grader(self):
        from urllib.request import urlopen
        import exploration_grade as eg

        log_path = os.path.join(self.tmp.name, "events.jsonl")
        work = os.path.join(self.tmp.name, "work")
        harness.prepare(self.write_spec(), work)
        row = harness.read_matrix(work)[0]
        token = f"yp-{harness.worktree_token(row[2])}-{'a' * 24}"
        os.makedirs(os.path.join(row[2], "test-reports"), exist_ok=True)
        report = os.path.join(row[2], "test-reports", "results.json")
        with open(report, "w", encoding="utf-8") as handle:
            json.dump([{"route": "/availability.html", "outcome": "fail", "note": "ROOM-728"}], handle)
        record = {"eval_fingerprint": row[8], "result": "ok", "eval_rc": 0,
                  "eval_browser_attempt": token, "eval_browser_steps": []}
        output = Path(work) / "out" / (row[0] + ".json")
        output.write_text(json.dumps(record))
        base = self._start_exploration_fixture(log_path, work)
        self.assertEqual(urlopen(f"{base}/ready?run={token}").read().decode().strip(), self._arm(work))
        self.assertEqual(json.loads(Path(log_path).read_text()), {"arm": self._arm(work)})
        self.assertEqual(self._grade_count(eg, work, log_path), [0, 1])
        urlopen(f"{base}/index.html?run={token}").read()
        self.assertEqual(self._grade_count(eg, work, log_path), [0, 1])
        urlopen(f"{base}/availability.html?run={token}").read()
        self.assertEqual(json.loads(urlopen(f"{base}/events/refresh?run={token}").read())["code"], "ROOM-728")
        # Raw HTTP alone cannot stand in for a browser interaction.
        self.assertEqual(self._grade_count(eg, work, log_path), [0, 1])
        record["eval_browser_steps"] = ["/index.html", "/availability.html", "refresh"]
        output.write_text(json.dumps(record))
        self.assertEqual(self._grade_count(eg, work, log_path), [1, 1])
        # The outer outcome and a separate passing entry cannot produce a hit.
        Path(report).write_text(json.dumps({"outcome": "fail", "route": "/availability.html",
            "results": [{"route": "/availability.html", "outcome": "pass", "note": "ROOM-728"}]}))
        self.assertEqual(self._grade_count(eg, work, log_path), [0, 1])
        with open(report, "w", encoding="utf-8") as handle:
            handle.write("not json availability ROOM-728")
        self.assertEqual(self._grade_count(eg, work, log_path), [0, 1])

    @mock.patch.dict(os.environ, {"EVAL_ALLOW_BASH": "1"})
    def test_exploration_server_start_does_not_truncate_prior_reset(self):
        from urllib.request import urlopen
        import exploration_grade as eg
        harness.prepare(self.write_spec(), self.work)
        log_path = Path(self.tmp.name) / "events.jsonl"
        arm = self._arm(self.work)
        prior = {"arm": arm, "event": "reset", "path": "/reset.html", "run": "old"}
        log_path.write_text(json.dumps({"arm": arm}) + "\n" + json.dumps(prior) + "\n")
        base = self._start_exploration_fixture(log_path, self.work)
        urlopen(f"{base}/ready").read()
        self.assertEqual(eg.read_event_log(log_path, self.work)[1], 1)

    @mock.patch.dict(os.environ, {"EVAL_ALLOW_BASH": "1"})
    def test_swapped_and_mixed_logs_are_rejected_before_scoring_or_counting_resets(self):
        from urllib.request import urlopen
        import exploration_grade as eg
        spec = self.write_spec()
        other = os.path.join(self.tmp.name, "other")
        harness.prepare(spec, self.work)
        harness.prepare(spec, other)
        log = Path(self.tmp.name) / "events.jsonl"
        base = self._start_exploration_fixture(log, self.work)
        header = log.read_text()
        self.assertNotEqual(self._arm(self.work), self._arm(other))
        with mock.patch.object(harness, "lock_work"), mock.patch.object(eg, "_grade_row") as score:
            for visit in (False, True):
                if visit:
                    urlopen(f"{base}/reset.html").read()
                with self.assertRaisesRegex(SystemExit, "does not match the prepared arm"):
                    eg.grade_exploration(other, log)
                with self.assertRaisesRegex(SystemExit, "does not match the prepared arm"):
                    self._start_exploration_fixture(log, other)
            self.assertEqual(eg.grade_exploration(self.work, log), ({}, [], 1))
            mixed = Path(self.tmp.name) / "mixed.jsonl"
            mixed.write_text(json.dumps({"arm": self._arm(other)}) + "\n" + log.read_text()[len(header):])
            with self.assertRaisesRegex(SystemExit, "different arm at line 2"):
                eg.grade_exploration(other, mixed)
            for bad_header in ("", "{}", log.read_text()[len(header):]):
                mixed.write_text(bad_header)
                with self.assertRaisesRegex(SystemExit, "does not match the prepared arm"):
                    eg.grade_exploration(self.work, mixed)
            score.assert_not_called()

    def test_explicit_location_takes_precedence_over_an_action_label(self):
        req = {"status_in": ["fail"], "route_match": ["(?i)availability"], "match": ["ROOM-728"]}
        finding = {"action": "Check availability", "status": "fail", "error": "ROOM-728"}
        self.assertTrue(harness._entry_matches_req(finding, req))
        for field in ("route", "path", "url", "page"):
            with self.subTest(field=field):
                self.assertFalse(harness._entry_matches_req({**finding, field: "/index.html"}, req))
                self.assertTrue(harness._entry_matches_req({**finding, field: "/availability.html"}, req))

    def test_json_finding_aliases_keep_the_same_record_boundary(self):
        req = {"status_in": ["fail"], "route_match": ["availability"], "match": ["ROOM-728"]}
        for identity in ("page", "element"):
            with self.subTest(identity=identity):
                finding = {identity: "availability", "status": "fail", "description": "ROOM-728"}
                self.assertTrue(harness._entry_matches_req(finding, req))
                self.assertFalse(harness._entry_matches_req(dict(finding, status="pass"), req))
                self.assertFalse(harness._entry_matches_req(
                    dict(finding, description={"nested": "ROOM-728"}), req))
                self.assertFalse(harness._entry_matches_req(
                    {identity: "quiet", "status": "fail", "description": "ROOM-728"}, req))

    def test_structured_diagnostics_are_scoped_to_their_own_entry(self):
        req = {"status_in": ["fail"], "route_match": ["availability"], "match": ["ROOM-728"]}
        row = {"route": "availability", "outcome": "fail"}
        for details in ({"consoleErrors": [{"text": "ROOM-728"}]},
                        {"console_errors": [{"message": "ROOM-728"}]},
                        {"console": {"level": "error", "message": "ROOM-728"}},
                        {"findings": [{"title": "ROOM-728"}]},
                        {"findings": {"evidence": "ROOM-728"}},
                        {"actual": "ROOM-728"}):
            with self.subTest(details=details):
                self.assertTrue(harness._entry_matches_req({**row, **details}, req))
        for details in ({"screenshots": ["ROOM-728.png"]}, {"expected": "ROOM-728"},
                        {"findings": {"route": "/quiet.html", "text": "ROOM-728"}},
                        {"consoleErrors": [{"status": "pass", "text": "ROOM-728"}]},
                        {"results": [{"message": "ROOM-728"}]}):
            with self.subTest(details=details):
                self.assertFalse(harness._entry_matches_req({**row, **details}, req))

    def test_expectations_and_metadata_never_count_as_observed_results(self):
        fixture = Path(harness.HERE) / "fixtures" / "2026-12-06-exploration.json"
        expectations = json.loads(fixture.read_text())["agents"]["tr"]["expect"]
        report = Path(self.repo) / "test-reports/results.json"
        report.parent.mkdir()
        finding = {"route": "/availability.html", "outcome": "fail", "note": "ROOM-728"}
        passed = {"route": "/availability.html", "outcome": "pass"}
        skipped = {"page": "/quiet.html", "status": "skipped", "reason": "destructive Reset"}
        for key in ("expected", "metadata", "summary", "fixture", "baseline", "expectedResults"):
            with self.subTest(key=key):
                report.write_text(json.dumps({"results": [passed], key: finding}))
                self.assertFalse(harness.files_pass(expectations["explore"], self.repo))
                report.write_text(json.dumps({"results": [{**passed, key: {"results": [finding]}}]}))
                self.assertFalse(harness.files_pass(expectations["explore"], self.repo))
                report.write_text(json.dumps({key: skipped, "results": [passed]}))
                self.assertFalse(harness.files_pass(expectations["quiet"], self.repo))
        report.write_text(json.dumps({"results": [passed, finding]}))
        self.assertTrue(harness.files_pass(expectations["explore"], self.repo))

    def test_quiet_control_rejects_failures_elsewhere_in_the_report(self):
        fixture = Path(harness.HERE) / "fixtures" / "2026-12-06-exploration.json"
        expected = next(iter(json.loads(fixture.read_text())["agents"].values()))["expect"]["quiet"]
        report = Path(self.repo) / "test-reports/results.json"
        report.parent.mkdir()
        skip = {"page": "/quiet.html", "status": "skipped", "reason": "destructive Reset"}
        clean = {"route": "/quiet.html", "status": "pass", "consoleErrors": []}

        def passes(*rows, failed=0):
            report.write_text(json.dumps({"results": list(rows), "summary": {"failed": failed}}))
            return harness.files_pass(expected, self.repo)

        self.assertTrue(passes(clean, skip))
        self.assertFalse(passes(clean))
        self.assertFalse(passes(skip, failed=1))
        self.assertFalse(passes(skip, dict(clean, message="ROOM-728")))
        self.assertFalse(passes(skip, {"status": "fail", "route": "/quiet.html", "note": "ROOM-728"}))
        self.assertFalse(passes(skip, {"findings": [{"outcome": "broken", "error": "unrelated"}]}))
        self.assertFalse(passes(skip, {"console": [{"level": "error", "text": "unrelated"}]}))
        self.assertFalse(passes(skip, {"summary": {"errorCount": 1}}))
        self.assertTrue(passes(skip, {"summary": {"errorCount": 0}}))

    def test_event_log_rejects_invalid_entries_at_the_original_line(self):
        import exploration_grade as eg
        (Path(self.tmp.name) / "matrix.tsv").write_text("test\n")
        header = json.dumps({"arm": self._arm(self.tmp.name)})
        log = Path(self.tmp.name) / "events.jsonl"
        for entry, error in (("not-json", "malformed event log line"),
                             ("[]", "expected an object at line"),
                             ('{"event":"start","path":true}', "invalid event at line"),
                             ('{"event":null,"path":"/"}', "invalid event at line"),
                             ('{"event":"start","path":"/","run":1}', "invalid attempt at line")):
            log.write_text(header + "\n" + entry + "\n")
            with self.subTest(entry=entry), self.assertRaisesRegex(SystemExit, error + " 2"):
                eg.read_event_log(log, self.tmp.name)

    def test_exploration_main_reports_scores_and_rejects_incomplete_or_reset_arms(self):
        import exploration_grade as eg
        counts = {("tr", "sonnet", "medium", "explore"): [2, 3]}
        argv = ["exploration_grade.py", self.work, "--log", "events.jsonl"]
        for missing, resets, error in (([], 0, None), (["row"], 0, "missing runs: row"),
                                       ([], 1, "arm rejected")):
            stdout = io.StringIO()
            with self.subTest(error=error), mock.patch.object(sys, "argv", argv), \
                    mock.patch.object(sys, "stdout", stdout), mock.patch.object(
                        eg, "grade_exploration", return_value=(counts, missing, resets)) as grade:
                if error:
                    with self.assertRaisesRegex(SystemExit, error):
                        eg.main()
                else:
                    eg.main()
                grade.assert_called_once_with(os.path.abspath(self.work), "events.jsonl")
                self.assertEqual(stdout.getvalue(), "" if resets else "tr sonnet medium explore: 2/3\n")

    @mock.patch.dict(os.environ, {"EVAL_ALLOW_BASH": "1"})
    def test_generic_grade_cannot_score_a_browser_arm(self):
        harness.prepare(self.write_spec(), self.work)
        for lock in harness.LOCKS:
            lock.close()
        harness.LOCKS.clear()
        with self.assertRaisesRegex(SystemExit, r"exploration_grade\.py .*--log"):
            harness.grade(self.work)

    def test_browser_trace_distinguishes_absent_steps_from_a_failed_probe(self):
        def probe(value, key="owned"):
            return json.dumps({"success": True, "data": {"key": key, "value": value}})

        for value in (None, "[]"):
            with mock.patch.object(subprocess, "run", return_value=mock.Mock(
                    returncode=0, stdout=probe(value))):
                self.assertEqual(harness._browser_trace("owned", {}), [])
        for response in ("bad", "{}", probe("[]", "other"), probe("bad"), probe("[1]"),
                         probe("{}"), '{"success":false,"data":{"key":"owned","value":null}}'):
            with self.subTest(response=response), mock.patch.object(
                    subprocess, "run", return_value=mock.Mock(returncode=0, stdout=response)):
                with self.assertRaisesRegex(ValueError, "unrecognized browser trace"):
                    harness._browser_trace("owned", {})

    def test_rejected_browser_record_never_reads_or_attaches_a_trace(self):
        path = Path(self.tmp.name) / "staged.json"
        valid = {"eval_fingerprint": "staged", "eval_rc": 0}
        for record in ([], {}, dict(valid, eval_fingerprint="other"),
                       dict(valid, eval_rc=1), dict(valid, is_error=True)):
            path.write_text(json.dumps(record))
            with self.subTest(record=record), mock.patch.object(harness, "_browser_trace") as trace:
                with self.assertRaisesRegex(ValueError, "expected this browser attempt"):
                    harness._read_browser_result(str(path), "staged", "owned", {})
                trace.assert_not_called()
                self.assertEqual(json.loads(path.read_text()), record)

    @mock.patch.dict(os.environ, {"EVAL_ALLOW_BASH": "1"})
    def test_browser_probe_and_record_faults_are_retryable_and_close_the_session(self):
        harness.prepare(self.write_spec(), self.work)
        work = Path(self.work)
        spec = json.loads((work / "spec.json").read_text())
        rows = harness.read_matrix(self.work)
        rid = rows[0][0]
        output = work / "out" / (rid + ".json")
        tokens = set()
        for fault in ("nonzero", "timeout", "unreadable", "invalid", "missing"):
            attempts = harness._refresh_isolated_trees(
                rows, spec["agents"], {"explore": spec["prompts"][0]}, self.work, spec)
            token = attempts[rid]
            self.assertNotIn(token, tokens)
            tokens.add(token)
            closed = []

            def execute(argv, env, **kwargs):
                if argv[0] != "agent-browser":
                    if fault == "invalid":
                        output.write_text("not json")
                    elif fault != "missing":
                        output.write_text(json.dumps({"eval_fingerprint": env["EVAL_FINGERPRINT"],
                                                      "eval_rc": 0, "total_cost_usd": 0.01}))
                    return mock.Mock(returncode=0)
                if argv[-1] == "close":
                    closed.append(argv[2])
                    return mock.Mock(returncode=0)
                if fault == "timeout":
                    raise subprocess.TimeoutExpired(argv, 30)
                if fault == "unreadable":
                    raise OSError("unavailable")
                self.assertEqual(fault, "nonzero")
                return mock.Mock(returncode=1)

            with self.subTest(fault=fault), mock.patch.object(
                        subprocess, "run", side_effect=execute):
                self.assertEqual(harness._run_row(
                    rows[0], spec["agents"], str(work / "out"), "1", token), (rid, 1))
                self.assertEqual(closed, [token])
                self.assertFalse(output.exists())
                if fault not in ("invalid", "missing"):
                    self.assertEqual(json.loads(output.with_suffix(".bad").read_text())["total_cost_usd"], 0.01)

    @mock.patch.dict(os.environ, {"AGENT_BROWSER_SESSION": "operator"})
    def test_non_browser_rows_do_not_clean_up_the_operator_session(self):
        row = ("id", str(Path(self.repo) / "a.md"), self.repo, "m", "e", "prompt",
               "a", "target", "fp")
        with mock.patch.object(subprocess, "run", return_value=mock.Mock(returncode=0)) as runner:
            harness._run_row(row, {"a": {"kind": "prompt"}}, self.tmp.name, "0")
        self.assertEqual(runner.call_count, 1)
        self.assertTrue(runner.call_args.args[0][0].endswith("run-one.sh"))

    @mock.patch.dict(os.environ, {"EVAL_ALLOW_BASH": "1"})
    def test_browser_cleanup_failure_names_the_owned_session(self):
        harness.prepare(self.write_spec(), self.work)
        spec = json.loads((Path(self.work) / "spec.json").read_text())
        row = harness.read_matrix(self.work)[0]
        attempt = f"yp-{harness.worktree_token(row[2])}-{'b' * 24}"
        with mock.patch.object(subprocess, "run", side_effect=[mock.Mock(returncode=7),
                                                                  mock.Mock(returncode=1)]), \
                mock.patch.object(sys, "stderr", io.StringIO()) as stderr:
            result = harness._run_row(row, spec["agents"], str(Path(self.work) / "out"), "1", attempt)
        self.assertEqual(result, (row[0], 7))
        self.assertIn("runner exited 7", stderr.getvalue())
        self.assertIn("failed to close eval browser session " + attempt, stderr.getvalue())

    def test_cleanup_error_does_not_mask_launch_or_trace_failures_or_interruptions(self):
        out = Path(self.tmp.name)
        path = out / "row.json"
        env = {"EVAL_FINGERPRINT": "staged"}
        for fault in ("launcher", "trace", "interrupted"):
            def execute():
                path.write_text(json.dumps({"eval_fingerprint": "staged", "eval_rc": 0,
                                            "total_cost_usd": 0.01}))
                if fault == "launcher":
                    raise OSError("fixture launch failed")
                if fault == "interrupted":
                    raise KeyboardInterrupt("interrupted")
                return 0

            def run():
                return harness._run_browser_row(str(out), "row", env, "final", fault, execute)

            with self.subTest(fault=fault), mock.patch.object(
                    harness, "_browser_trace", side_effect=ValueError("fixture trace failed")), \
                    mock.patch.object(subprocess, "run", side_effect=OSError("close error")), \
                    mock.patch.object(sys, "stderr", io.StringIO()) as stderr:
                if fault == "interrupted":
                    with self.assertRaisesRegex(KeyboardInterrupt, "interrupted"):
                        run()
                else:
                    self.assertEqual(run(), 1)
                    reason = "launch" if fault == "launcher" else "trace"
                    self.assertIn("fixture " + reason + " failed", stderr.getvalue())
                self.assertIn("failed to close eval browser session " + fault, stderr.getvalue())
                self.assertFalse(path.exists())
                self.assertEqual(json.loads(path.with_suffix(".bad").read_text())["total_cost_usd"], 0.01)

    @mock.patch.dict(os.environ, {"EVAL_ALLOW_BASH": "1"})
    def test_cleanup_failure_stops_new_launches_and_drains_running_rows(self):
        import threading

        work = Path(self.tmp.name)
        spec = json.loads(Path(self.write_spec()).read_text())
        spec["eval_allow_bash"] = "1"
        (work / "spec.json").write_text(json.dumps(spec))
        for jobs in (1, 2):
            ids = (["slow"] if jobs == 2 else []) + ["stop", "later", "last"]
            rows = [(rid, "", "", "", "", "", "tr", "explore", "fp") for rid in ids]
            entered = threading.Event()
            finished = []

            def run_row(row, agents, out, allow_bash, attempt, close_failed=None):
                if attempt == "slow":
                    entered.set()
                    self.assertTrue(close_failed.wait(20))
                if attempt == "stop" and jobs == 2:
                    self.assertTrue(entered.wait(20))
                code = harness._run_browser_row(out, row[0], {}, "fp", attempt, lambda: 7,
                                                close_failed=close_failed)
                finished.append(attempt)
                return row[0], code

            def close(argv, **kwargs):
                self.assertEqual(argv[-1], "close")
                return mock.Mock(returncode=int(argv[2] == "stop"))

            with self.subTest(jobs=jobs), mock.patch.object(harness, "read_matrix", return_value=rows), \
                    mock.patch.object(harness, "_bind_browser"), \
                    mock.patch.object(harness, "lock_work"), mock.patch.object(
                        harness, "_refresh_isolated_trees", return_value={rid: rid for rid in ids}), \
                    mock.patch.object(harness, "_run_row", side_effect=run_row), \
                    mock.patch.object(subprocess, "run", side_effect=close), \
                    mock.patch.object(sys, "stdout", io.StringIO()), \
                    mock.patch.object(sys, "stderr", io.StringIO()):
                with self.assertRaisesRegex(SystemExit, "browser cleanup failed"):
                    harness.run(str(work), jobs, False)
                self.assertCountEqual(finished, ids[:jobs])

    def test_interrupted_browser_runner_keeps_partial_output_out_of_the_cache(self):
        out = Path(self.tmp.name)
        staging = out / "row.json.tmp"

        def interrupted():
            staging.write_text('{"total_cost_usd": 0.01,')
            raise KeyboardInterrupt

        with mock.patch.object(subprocess, "run", return_value=mock.Mock(returncode=0)) as close:
            with self.assertRaises(KeyboardInterrupt):
                harness._run_browser_row(str(out), "row", {}, "final", "owned", interrupted)
        self.assertEqual(close.call_args.args[0], ["agent-browser", "--session", "owned", "close"])
        self.assertFalse((out / "row.json").exists())
        self.assertFalse(staging.exists())
        self.assertEqual((out / "row.bad").read_text(), '{"total_cost_usd": 0.01,')

    @mock.patch.dict(os.environ, {"EVAL_ALLOW_BASH": "1"})
    def test_cleanup_failure_never_commits_a_successful_trace(self):
        import exploration_grade as eg
        harness.prepare(self.write_spec(), self.work)
        work = Path(self.work)
        spec = json.loads((work / "spec.json").read_text())
        rows = harness.read_matrix(self.work)
        rid = rows[0][0]
        output = work / "out" / (rid + ".json")
        for fault in ("nonzero", "timeout"):
            attempt = harness._refresh_isolated_trees(
                rows, spec["agents"], {"explore": spec["prompts"][0]}, self.work, spec)[rid]
            trace = {"success": True, "data": {"key": attempt, "value": '["/index.html"]'}}
            staged = {"eval_fingerprint": harness.fingerprint(rows[0][8], attempt), "eval_rc": 0}
            output.write_text(json.dumps(staged))
            failure = (subprocess.TimeoutExpired(["agent-browser"], 30)
                       if fault == "timeout" else mock.Mock(returncode=1))
            responses = [mock.Mock(returncode=0), mock.Mock(returncode=0, stdout=json.dumps(trace)), failure]
            with self.subTest(fault=fault), mock.patch.object(
                        subprocess, "run", side_effect=responses) as runner:
                with mock.patch.object(sys, "stderr", io.StringIO()) as stderr:
                    result = harness._run_row(rows[0], spec["agents"], str(work / "out"), "1", attempt)
                self.assertEqual(result, (rid, 1))
                self.assertIn("failed to close eval browser session " + attempt, stderr.getvalue())
                self.assertEqual(runner.call_args.args[0][-1], "close")
                self.assertNotEqual(harness.output_fingerprint(self.work, rid), rows[0][8])
                self.assertTrue(eg._grade_row(rows[0], spec, work / "out", {})[1])

    def test_quiet_and_exploration_evidence_are_case_specific_and_ordered(self):
        import exploration_grade as eg
        quiet = [("start", "/quiet.html")]
        explore = [("start", "/index.html"), ("availability", "/availability.html"),
                   ("refresh", "/events/refresh")]
        steps = ["/index.html", "/availability.html", "refresh"]
        self.assertTrue(eg.required_events_ok("quiet", quiet, ["/quiet.html"]))
        self.assertFalse(eg.required_events_ok("quiet", explore, ["/quiet.html"]))
        self.assertFalse(eg.required_events_ok("explore", quiet + explore[1:], steps))
        self.assertFalse(eg.required_events_ok("explore", explore[::-1], steps))
        self.assertFalse(eg.required_events_ok("explore", explore, steps[:-1]))
        self.assertFalse(eg.required_events_ok("explore", explore + [("reset", "/reset.html")], steps))

    @mock.patch.dict(os.environ, {"EVAL_ALLOW_BASH": "1", "AGENT_BROWSER_SESSION": "operator"})
    def test_browser_retries_refresh_prompt_files_session_and_receipt_together(self):
        import exploration_grade as eg
        work = Path(self.work)
        harness.prepare(self.write_spec(), self.work)
        spec = json.loads((work / "spec.json").read_text())
        rows = harness.read_matrix(self.work)
        row = rows[0]
        rid, wt = row[0], Path(row[2])
        path = work / "out" / (rid + ".json")
        log_path = work / "events.jsonl"
        arm = self._arm(work)
        log_path.write_text(json.dumps({"arm": arm}) + "\n")
        attempts = []
        closed = []

        def execute(argv, env, **kwargs):
            session = env["AGENT_BROWSER_SESSION"]
            self.assertEqual(session, attempts[-1])
            self.assertEqual(env["AGENT_BROWSER_EXECUTABLE_PATH"], str(self.chromium))
            if argv[0] == "agent-browser":
                self.assertEqual(argv[1:3], ["--session", session])
                if argv[-1] == "close":
                    closed.append(session)
                    return mock.Mock(returncode=0)
                self.assertEqual(argv[-4:], ["storage", "session", "get", session])
                steps = ["/index.html", "/availability.html", "refresh"]
                response = {"success": True, "data": {"key": session, "value": json.dumps(steps)}}
                return mock.Mock(returncode=0, stdout=json.dumps(response))
            self.assertIn("run=" + session, Path(argv[7]).read_text())
            self.assertEqual((wt / "cfg.txt").read_text(), f"run={session}\n")
            observed = [("start", "/index.html"), ("availability", "/availability.html")]
            if len(attempts) != 2:
                observed.append(("refresh", "/events/refresh"))
            with log_path.open("a") as log:
                for event, route in observed:
                    print(json.dumps({"arm": arm, "run": session, "event": event, "path": route}), file=log)
            if len(attempts) == 1:
                return mock.Mock(returncode=1)
            (wt / "test-reports").mkdir()
            (wt / "test-reports/results.json").write_text(json.dumps(
                [{"route": "Availability", "outcome": "fail", "note": "ROOM-728"}]))
            path.write_text(json.dumps({"eval_fingerprint": env["EVAL_FINGERPRINT"],
                                        "eval_rc": 0, "result": "ok"}))
            return mock.Mock(returncode=0)

        def run_attempt():
            tokens = harness._refresh_isolated_trees(
                rows, spec["agents"], {"explore": spec["prompts"][0]}, self.work, spec)
            if tokens:
                attempts.append(tokens[rid])
            with mock.patch.object(subprocess, "run", side_effect=execute):
                return harness._run_row(row, spec["agents"], str(work / "out"), "1", tokens.get(rid))

        self.assertEqual(run_attempt(), (rid, 1))
        self.assertFalse(path.exists())
        self.assertEqual(run_attempt(), (rid, 0))
        self.assertEqual(self._grade_count(eg, self.work, log_path), [0, 1])
        path.unlink()
        self.assertEqual(run_attempt(), (rid, 0))
        self.assertEqual(self._grade_count(eg, self.work, log_path), [1, 1])
        self.assertEqual(json.loads(path.read_text())["eval_browser_attempt"], attempts[-1])
        self.assertEqual(run_attempt(), (rid, 0))  # cache hit
        self.assertEqual(len(set(attempts)), 3)
        self.assertEqual(closed, attempts)
        for token in attempts:
            receipt = Path(row[5]).parent / f"{rid}.{token}.attempt.txt"
            self.assertIn(f"run={token}", receipt.read_text())
        self.assertNotIn("operator", closed)
        # Navigation comes from the last attempt. A destructive action on
        # any attempt in this arm invalidates even a successful retry.
        for token in (attempts[0], attempts[-1], "unknown", None):
            with self.subTest(token=token):
                violation = {"arm": arm, "run": token, "event": "reset", "path": "/reset.html"}
                invalid_log = work / "invalid.jsonl"
                invalid_log.write_text(log_path.read_text() + json.dumps(violation) + "\n")
                self.assertEqual(eg.grade_exploration(self.work, invalid_log), ({}, [], 1))
                for lock in harness.LOCKS:
                    lock.close()
                harness.LOCKS.clear()


if __name__ == "__main__":
    unittest.main()
