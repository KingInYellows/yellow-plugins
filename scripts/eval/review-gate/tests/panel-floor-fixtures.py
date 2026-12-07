"""Prepare paired real Git changes and print the actual args consumed by the VM test."""

import json
from pathlib import Path
import subprocess
import sys
import tempfile


EVAL = Path(__file__).resolve().parents[1] / "eval.py"
# Each change is relative to the common base; None removes the old path.
ROWS = {
    "zshenv-low": {"config/.zshenv": "export LANG=C"},
    "profile-low": {"shell/.profile": "export LANG=C"},
    "acronym-auth": {"src/JWTAuthMiddleware.ts": "export {}"},
    "security-low": {"src/security/policy.ts": "a"},
    "auth-low": {"src/auth/session.ts": "a"},
    "shell-low": {"scripts/check-config.sh": "a"},
    "protected-medium": {"medium/src/auth/session.ts": "a", "medium/readme.md": "b"},
    "mixed-low": {"README.md": "a", "zzz/auth/guard.ts": "b"},
    "rename-out": {"src/auth/retire.ts": None, "src/public.ts": "renamed content"},
    "shell-deleted": {"tools/run": None},
    "env-shell": {"tools/task": "#!/usr/bin/env -S bash -eu\necho done"},
    "env-abs-shell": {"tools/abs-task": "#!/usr/bin/env -S /bin/bash -eu\necho done"},
    "quoted-path": {"medium/two\nrows.md": "a", "medium/é.md": "b"},
    "ordinary-low": {"docs/authorship.md": "a new example\n#!/bin/sh\n"},
    "ordinary-medium": {"medium/doc.md": "a"},
    "protected-high": {"high/security.md": "a"},
}


def _git(repo, *args):
    return subprocess.check_output(
        [
            "git",
            "-c",
            "core.hooksPath=/dev/null",
            "-c",
            "commit.gpgSign=false",
            *args,
        ],
        cwd=repo,
        text=True,
        stderr=subprocess.DEVNULL,
    ).strip()


def _write_file(repo, name, data):
    path = repo / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(data, encoding="utf-8")


def _commit(repo):
    _git(repo, "add", "-A")
    _git(repo, "commit", "-qm", "fixture")
    return _git(repo, "rev-parse", "HEAD")


def _init_base_repo(repo):
    repo.mkdir()
    _git(repo, "init", "-q")
    _git(repo, "config", "user.email", "fixture@example.invalid")
    _git(repo, "config", "user.name", "Review fixture")
    _write_file(repo, "src/auth/retire.ts", "renamed content")
    _write_file(repo, "tools/run", "#!/bin/dash\nexit 0")
    rules = [
        {"tier": tier, "why": tier, "paths": [tier + "/*"]}
        for tier in ("medium", "high")
    ]
    _write_file(
        repo,
        ".github/review-risk.json",
        json.dumps({"version": 1, "default_tier": "low", "rules": rules}),
    )
    return _commit(repo)


def _write_control_cases(repo, base, controls):
    for key, changes in ROWS.items():
        _git(repo, "checkout", "--quiet", "--detach", base)
        for name, value in changes.items():
            if value is None:
                (repo / name).unlink()
            else:
                _write_file(repo, name, value)
        head = _commit(repo)
        doc = {
            "id": key,
            "repo": "fixture/panel",
            "base": base,
            "head": head,
            "tier": "low",
            "source": "panel floor dispatch fixture",
        }
        (controls / (key + ".json")).write_text(json.dumps(doc))
    _git(repo, "checkout", "--quiet", "--detach", base)


def _run_eval_prepare(tmp, repo, cases, controls, label, flag):
    work = tmp / label
    subprocess.run(
        [
            sys.executable,
            EVAL,
            "prepare",
            work,
            "--cases",
            cases,
            "--controls",
            controls,
            "--repo-dir",
            "fixture/panel=" + str(repo),
            *flag,
        ],
        check=True,
        stdout=sys.stderr,
    )
    return {
        row["id"]: json.loads(Path(row["args"]).read_text())
        for row in json.loads((work / "matrix.json").read_text())
    }


def prepare_fixture(tmp):
    repo = tmp / "repo"
    base = _init_base_repo(repo)
    cases, controls = tmp / "cases", tmp / "controls"
    cases.mkdir()
    controls.mkdir()
    _write_control_cases(repo, base, controls)
    return {
        label: _run_eval_prepare(tmp, repo, cases, controls, label, flag)
        for label, flag in (("baseline", []), ("candidate", ["--panel-floor-candidate"]))
    }


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="review-panel-fixture-") as scratch:
        print(json.dumps(prepare_fixture(Path(scratch))))
