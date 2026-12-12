import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch


sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "plugin-markdown"))
import replay


def git(repo, *args):
    env = {
        "PATH": os.environ["PATH"],
        "GIT_CONFIG_GLOBAL": os.devnull,
        "GIT_CONFIG_NOSYSTEM": "1",
    }
    return subprocess.check_output(["git", *args], cwd=repo, env=env).strip()


def init_fixture_repo(repo, filename, base_text, head_text):
    repo.mkdir(parents=True, exist_ok=True)
    git(repo, "init", "-q")
    git(repo, "config", "user.name", "Fixture")
    git(repo, "config", "user.email", "fixture@example.invalid")
    target = repo / filename
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(base_text)
    git(repo, "add", "--", filename)
    git(repo, "commit", "-qm", "base")
    target.write_text(head_text)
    git(repo, "add", "--", filename)
    git(repo, "commit", "-qm", "next")


def repo_state(repo, tracked_path):
    return (
        git(repo, "rev-parse", "HEAD"),
        (repo / ".git/index").read_bytes(),
        (repo / tracked_path).read_bytes(),
    )


def capture_projected_diff(observed, real_check_output, name, cmd, kwargs):
    if isinstance(cmd, list) and len(cmd) >= 2 and cmd[1] == str(replay.SHADOW):
        cwd, env = kwargs["cwd"], kwargs["env"]
        observed.append(
            (
                real_check_output(["git", "show", f"HEAD^:{name}"], cwd=cwd, env=env),
                real_check_output(["git", "show", f"HEAD:{name}"], cwd=cwd, env=env),
                real_check_output(
                    ["git", "diff", "HEAD^", "HEAD", "--", name], cwd=cwd, env=env
                ),
            )
        )
    return real_check_output(cmd, **kwargs)


class ReplayIsolationTest(unittest.TestCase):
    def assert_projected_sentinels(self, observed):
        self.assertEqual(len(observed), 2)
        for proj_base, proj_head, proj_diff in observed:
            self.assertEqual(proj_base, b"Pinned base sentinel\n")
            self.assertEqual(proj_head, b"Pinned head sentinel\n")
            self.assertIn(b"-Pinned base sentinel", proj_diff)
            self.assertIn(b"+Pinned head sentinel", proj_diff)
            self.assertNotIn(b"Staged index sentinel", proj_diff)
            self.assertNotIn(b"Working tree sentinel", proj_diff)

    def test_caller_repo_environment_uses_pinned_blobs_and_preserves_repos(self):
        name = "plugins/demo/commands/status.md"
        with tempfile.TemporaryDirectory() as scratch:
            source, caller = Path(scratch, "source"), Path(scratch, "caller")
            init_fixture_repo(
                source, name, "Pinned base sentinel\n", "Pinned head sentinel\n"
            )
            # Replacement refs live in the source repository itself, outside
            # the caller environment and system/global config overrides.
            original = git(source, "rev-parse", f"HEAD:{name}").decode()
            replacement = git(source, "rev-parse", f"HEAD^:{name}").decode()
            git(source, "replace", original, replacement)
            self.assertEqual(git(source, "show", f"HEAD:{name}"), b"Pinned base sentinel")
            init_fixture_repo(caller, "notes.md", "Caller base\n", "Caller head\n")
            (source / name).write_text("Staged index sentinel\n")
            git(source, "add", "--", name)
            (source / name).write_text("Working tree sentinel\n")
            (caller / "notes.md").write_text("Caller staged\n")
            git(caller, "add", "--", "notes.md")
            (caller / "notes.md").write_text("Caller worktree\n")

            base = git(source, "rev-parse", "HEAD^").decode()
            head = git(source, "rev-parse", "HEAD").decode()
            before = {
                source: repo_state(source, name),
                caller: repo_state(caller, "notes.md"),
            }
            observed = []
            real_check = replay.subprocess.check_output

            def spy(cmd, **kw):
                return capture_projected_diff(observed, real_check, name, cmd, kw)

            for context in (source, caller):
                exported = {
                    "GIT_DIR": str(context / ".git"),
                    "GIT_WORK_TREE": str(context),
                    "GIT_INDEX_FILE": str(context / ".git/index"),
                }
                with (
                    self.subTest(context=context.name),
                    patch.dict(os.environ, exported),
                    patch.object(replay, "ROOT", source),
                    patch.object(replay.subprocess, "check_output", side_effect=spy),
                ):
                    selected = replay.project("isolation", base, head, name)
                    self.assertEqual(selected & replay.SURFACE, replay.SURFACE)
                    self.assertEqual(before[source], repo_state(source, name))
                    self.assertEqual(before[caller], repo_state(caller, "notes.md"))
            self.assert_projected_sentinels(observed)

    def test_export_fixtures_materializes_persistent_one_file_repos(self):
        name = "plugins/demo/commands/status.md"
        with tempfile.TemporaryDirectory() as scratch:
            source, export_dir = Path(scratch, "source"), Path(scratch, "exported")
            init_fixture_repo(source, name, "Pinned base one\n", "Pinned head two\n")
            base = git(source, "rev-parse", "HEAD^").decode()
            head = git(source, "rev-parse", "HEAD").decode()
            git(source, "replace", head, base)
            self.assertEqual(git(source, "show", f"{head}:{name}"), b"Pinned base one")
            with patch.object(replay, "ROOT", source):
                rc = replay.export_fixtures(
                    export_dir, [("demo-row", base, head, name, True)]
                )
            self.assertEqual(rc, 0)
            row = json.loads((export_dir / "fixtures.json").read_text())[0]
            self.assertEqual((row["source_base"], row["source_head"]), (base, head))
            repo = Path(row["repo_dir"])
            self.assertEqual(git(repo, "log", "--pretty=%s"), b"Review fixture\nReview fixture")
            self.assertEqual(
                git(repo, "show", f"{row['base_sha']}:{name}"), b"Pinned base one"
            )
            self.assertEqual(
                git(repo, "show", f"{row['head_sha']}:{name}"), b"Pinned head two"
            )

    def test_reject_unpinned_input_or_unsafe_export_name(self):
        path = "plugins/demo/commands/status.md"
        for case, base, name in (
            ("../escape", "a" * 40, path), ("-option", "a" * 40, path),
            ("row", "HEAD", path), ("row", "a" * 40, "../demo.md"),
        ):
            with self.subTest(case=case, base=base, name=name), self.assertRaises(ValueError):
                replay.validate_fixture_inputs(case, base, "b" * 40, name)
