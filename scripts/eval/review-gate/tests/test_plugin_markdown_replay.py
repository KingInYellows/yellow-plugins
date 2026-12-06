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


class ReplayIsolationTest(unittest.TestCase):
    def test_caller_repo_environment_cannot_redirect_replay(self):
        name = "plugins/demo/commands/status.md"
        with tempfile.TemporaryDirectory() as scratch:
            source = Path(scratch, "source")
            caller = Path(scratch, "caller")
            for repo in (source, caller):
                repo.mkdir()
                git(repo, "init", "-q")
                git(repo, "config", "user.name", "Fixture")
                git(repo, "config", "user.email", "fixture@example.invalid")
                fixture_file = name if repo == source else "notes.md"
                target = repo / fixture_file
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text("Before\n")
                git(repo, "add", "--", fixture_file)
                git(repo, "commit", "-qm", "base")
                target.write_text("After\n")
                git(repo, "add", "--", fixture_file)
                git(repo, "commit", "-qm", "next")
                target.write_text("staged local change\n")
                git(repo, "add", "--", fixture_file)
            base = git(source, "rev-parse", "HEAD^").decode()
            head = git(source, "rev-parse", "HEAD").decode()

            def state(repo):
                return git(repo, "rev-parse", "HEAD"), (
                    repo / ".git/index"
                ).read_bytes()

            before = {repo: state(repo) for repo in (source, caller)}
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
                ):
                    selected = replay.project("isolation", base, head, name)
                    self.assertEqual(selected & replay.SURFACE, replay.SURFACE)
                    for repo in before:
                        self.assertEqual(before[repo], state(repo))
