"""Prepare paired real Git changes and print the actual args consumed by the VM test."""

import json
import os
from pathlib import Path
import shlex
import subprocess
import sys
import tempfile


EVAL = Path(__file__).resolve().parents[1] / "eval.py"
STAGE = EVAL.with_name("panel_stage.py")
STEP4 = [
    "project-compliance-reviewer", "correctness-reviewer",
    "maintainability-reviewer", "project-standards-reviewer", "agent-native-reviewer",
]
# Each change is relative to the common base; None removes the old path.
ROWS = {
    "zshenv-low": {"config/.zshenv": "export LANG=C"},
    "profile-low": {"shell/.profile": "export LANG=C"},
    "acronym-auth": {"src/JWTAuthMiddleware.ts": "export {}"},
    "lowercase-auth": {"src/authmiddleware.ts": "export {}"},
    "plural-auth": {"app/authorizers/guard.ts": "export {}"},
    "oauth2-low": {"src/OAuth2Middleware.ts": "export {}"},
    "security-low": {"src/security/policy.ts": "a"},
    "auth-low": {"src/auth/session.ts": "a"},
    "shell-low": {"scripts/check-config.sh": "a"},
    "protected-medium": {"medium/src/auth/session.ts": "a", "medium/readme.md": "b"},
    "mixed-low": {"README.md": "a", "zzz/auth/guard.ts": "b"},
    "rename-out": {"src/auth/retire.ts": None, "src/public.ts": "renamed content"},
    "shell-deleted": {"tools/run": None},
    "env-shell": {"tools/task": "#!/usr/bin/env -S bash -eu\necho done"},
    "env-abs-shell": {"tools/abs-task": "#!/usr/bin/env -S /bin/bash -eu\necho done"},
    "mksh": {"tools/bsd": "#!/bin/mksh\necho done"},
    "busybox": {"tools/busy": "#!/bin/busybox sh\necho done"},
    "quoted-path": {"medium/two\nrows.md": "a", "medium/é.md": "b"},
    "quoted-shell": {"medium/é.sh": "echo done"},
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


def _run_eval_prepare(tmp, repo, cases, controls, label, flag, script=EVAL):
    work = tmp / label
    subprocess.run(
        [
            sys.executable,
            script,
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


def _advisory_args(tmp, baseline):
    """Run the production CI driver against the same checked-out commits."""
    ci = EVAL.parents[2] / "ci/review-gate/ci.py"
    rows = {}
    for key in ("quoted-path", "quoted-shell", "rename-out"):
        args = baseline[key]
        work = tmp / "advisory" / key
        subprocess.run(
            [
                sys.executable, ci, "prepare", "--work", work,
                "--pr-dir", tmp / "baseline/wt" / key, "--repo", args["repo"],
                "--pr", "42", "--base", args["base"], "--head", args["head"],
                "--policy-ref", args["base"],
            ],
            check=True, stdout=sys.stderr,
        )
        rows[key] = json.loads((work / "prompts/args.json").read_text())
    return rows


def _interactive_args(root, repo, baseline):
    # Exercise the exact helper wired into the candidate shadow reference.
    # These are example final Step 4 inputs, not counts of real Agent calls.
    plugin = root / "plugins/yellow-review"
    reference = (plugin / "references/review-pr/workflow-shadow.md").read_text()
    path = "skills/pr-review-workflow/scripts/panel-floor"
    commands = [line for line in reference.splitlines() if path in line]
    expected = ["python3", "${CLAUDE_PLUGIN_ROOT}/" + path, "<base>", "<head>", "<reviewer>"]
    if len(commands) != 1 or shlex.split(commands[0]) != expected:
        raise ValueError("candidate shadow caller no longer invokes the panel helper")
    if "candidate_protected_panel" not in reference:
        raise ValueError("candidate shadow caller omits the panel flag")
    rows = {}
    for key, args in baseline.items():
        fields = subprocess.check_output(
            [sys.executable, plugin / path, args["base"], args["head"], *STEP4], cwd=repo
        )
        rows[key] = {**args, **json.loads(fields)}
    return rows


def prepare_fixture(tmp):
    root = tmp / "candidate-reviewer"
    subprocess.run([sys.executable, STAGE, "--stage", root], check=True)
    repo = tmp / "repo"
    base = _init_base_repo(repo)
    cases, controls = tmp / "cases", tmp / "controls"
    cases.mkdir()
    controls.mkdir()
    _write_control_cases(repo, base, controls)
    baseline = _run_eval_prepare(tmp, repo, cases, controls, "baseline", [])
    candidate = _run_eval_prepare(
        tmp, repo, cases, controls, "candidate", ["--panel-floor-candidate", "--paired-base", tmp / "baseline"],
        root / "scripts/eval/review-gate/eval.py",
    )
    return {"baseline": baseline, "candidate": candidate,
            "advisory": _advisory_args(tmp, baseline),
            "interactive": _interactive_args(root, repo, baseline)}


if __name__ == "__main__":
    # Never inherit a wrapper's GIT_DIR or GIT_INDEX_FILE in scratch fixtures.
    for name in list(os.environ):
        if name.startswith("GIT_"):
            del os.environ[name]
    os.environ.update(GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1")
    with tempfile.TemporaryDirectory(prefix="review-panel-fixture-") as scratch:
        print(json.dumps(prepare_fixture(Path(scratch))))
