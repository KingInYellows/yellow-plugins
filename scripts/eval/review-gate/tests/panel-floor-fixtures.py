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
    "quoted-path": {"medium/two\nrows.md": "a", "medium/é.md": "b"},
    "ordinary-low": {"docs/authorship.md": "a new example\n#!/bin/sh\n"},
    "ordinary-medium": {"medium/doc.md": "a"},
    "protected-high": {"high/security.md": "a"},
}


def prepare_fixture(tmp):
    repo = tmp / "repo"
    repo.mkdir()

    def git(*args):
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

    def write(name, data):
        path = repo / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(data, encoding="utf-8")

    def commit():
        git("add", "-A")
        git("commit", "-qm", "fixture")
        return git("rev-parse", "HEAD")

    git("init", "-q")
    git("config", "user.email", "fixture@example.invalid")
    git("config", "user.name", "Review fixture")
    write("src/auth/retire.ts", "renamed content")
    write("tools/run", "#!/bin/dash\nexit 0")
    write(
        ".github/review-risk.json",
        json.dumps(
            {
                "version": 1,
                "default_tier": "low",
                "rules": [
                    {"tier": tier, "why": tier, "paths": [tier + "/*"]}
                    for tier in ("medium", "high")
                ],
            }
        ),
    )
    base = commit()
    cases, controls = tmp / "cases", tmp / "controls"
    cases.mkdir()
    controls.mkdir()
    for key, changes in ROWS.items():
        git("checkout", "--quiet", "--detach", base)
        for name, value in changes.items():
            if value is None:
                (repo / name).unlink()
            else:
                write(name, value)
        head = commit()
        doc = {
            "id": key,
            "repo": "fixture/panel",
            "base": base,
            "head": head,
            "tier": "low",
            "source": "panel floor dispatch fixture",
        }
        (controls / (key + ".json")).write_text(json.dumps(doc))
    git("checkout", "--quiet", "--detach", base)
    args = {}
    for label, flag in (("baseline", []), ("candidate", ["--panel-floor-candidate"])):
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
        args[label] = {
            row["id"]: json.loads(Path(row["args"]).read_text())
            for row in json.loads((work / "matrix.json").read_text())
        }
    return args


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="review-panel-fixture-") as scratch:
        print(json.dumps(prepare_fixture(Path(scratch))))
