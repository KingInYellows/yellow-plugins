#!/usr/bin/env python3
"""Replay real file changes through the offline persona selection shadow."""

import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
SHADOW = ROOT / "plugins/yellow-review/lib/persona-shadow.sh"
SURFACE = {
    "plugin-contract-reviewer",
    "cli-readiness-reviewer",
    "agent-cli-readiness-reviewer",
    "agent-native-reviewer",
}
READINESS = {"cli-readiness-reviewer", "agent-cli-readiness-reviewer"}
FIXTURE_ENV_DEFAULTS = {
    "GIT_AUTHOR_NAME": "Fixture",
    "GIT_AUTHOR_EMAIL": "fixture@example.invalid",
    "GIT_COMMITTER_NAME": "Fixture",
    "GIT_COMMITTER_EMAIL": "fixture@example.invalid",
    "GIT_AUTHOR_DATE": "2000-01-01T00:00:00+0000",
    "GIT_COMMITTER_DATE": "2000-01-01T00:00:00+0000",
}

# Each control projects one changed file from the named commit against its
# first parent. The rest of that PR is intentionally outside the fixture.
CONTROLS = [
    (
        "current-model-wording",
        "feb62dc65b628466df23008594373d93d32c22b2",
        "plugins/yellow-core/skills/create-agent-skills/SKILL.md",
    ),
    (
        "explain-council-inheritance",
        "35d1367507f25cb915406cdd3db545b8f94769d8",
        "plugins/yellow-council/agents/review/claude-reviewer.md",
    ),
    (
        "explain-executor-inheritance",
        "35d1367507f25cb915406cdd3db545b8f94769d8",
        "plugins/yellow-codex/agents/workflow/codex-executor.md",
    ),
]
INCIDENTS = [
    "1610-fork-policy-origin",
    "1648-egress-after-legacy",
    "1649-runs-checkout-validator",
]


def isolated_git_env():
    """Return a clean Git environment so caller config cannot redirect replay."""
    return {
        "PATH": os.environ["PATH"],
        "LC_ALL": "C",
        "GIT_CONFIG_GLOBAL": os.devnull,
        "GIT_CONFIG_NOSYSTEM": "1",
        # A replacement commit or blob can silently change a pinned revision.
        "GIT_NO_REPLACE_OBJECTS": "1",
        **FIXTURE_ENV_DEFAULTS,
    }


def validate_fixture_inputs(case, base, head, name):
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", case):
        raise ValueError("invalid fixture id")
    if not all(re.fullmatch(r"[0-9a-f]{40}\^?", rev) for rev in (base, head)):
        raise ValueError(f"{case}: expected pinned Git revisions")
    if not re.fullmatch(
        r"plugins/[a-z0-9-]+/(?:agents|commands|skills)/[a-zA-Z0-9_/-]+\.md",
        name,
    ):
        raise ValueError(f"{case}: invalid fixture path")


def build_fixture_repo(repo, case, base, head, name, env):
    """Materialize a two-commit one-file Git repository from pinned blobs."""
    def git(cwd, *args):
        return subprocess.check_output(["git", *args], cwd=cwd, env=env)

    git(repo, "init", "-q")
    previous = None
    parent = []
    commits = []
    for rev in (base, head):
        content = git(ROOT, "cat-file", "blob", f"{rev}:{name}")
        if content == previous:
            raise ValueError(f"{case} has no file delta")
        previous = content
        target = repo / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(content)
        git(repo, "add", "--", name)
        tree = git(repo, "write-tree").decode().strip()
        commit = (
            git(
                repo,
                "-c",
                "commit.gpgsign=false",
                "commit-tree",
                tree,
                *parent,
                "-m",
                f"fixture {case}",
            )
            .decode()
            .strip()
        )
        commits.append(commit)
        parent = ["-p", commit]
    git(repo, "update-ref", "HEAD", commits[1])
    return commits[0], commits[1]


def project(case, base, head, name):
    """Use the exact historical blobs; never run commands from the fixture."""
    validate_fixture_inputs(case, base, head, name)
    env = isolated_git_env()
    with tempfile.TemporaryDirectory(prefix="review-trigger-") as scratch:
        repo = Path(scratch)
        build_fixture_repo(repo, case, base, head, name, env)
        response = subprocess.check_output(
            ["bash", str(SHADOW), "exact", "HEAD^"], cwd=repo, env=env
        )
        return set(json.loads(response)["exact"])


def load_fixtures():
    fixtures = [(key, head + "^", head, name, True) for key, head, name in CONTROLS]
    for case in INCIDENTS:
        spec = json.loads((HERE.parent / "cases" / f"{case}.json").read_text())
        fixtures.append(
            (case, spec["base"], spec["head"], spec["golden"][0]["file"], False)
        )
    return fixtures


def export_fixtures(export_dir, fixtures):
    """Persist two-commit one-file repos and SHAs for live orchestrator runs."""
    export_root = Path(export_dir).resolve()
    if export_root.exists():
        raise ValueError(f"export directory must not already exist: {export_root}")
    export_root.mkdir(parents=True, exist_ok=False)
    env = isolated_git_env()
    manifest = []
    for case, base, head, name, editorial in fixtures:
        validate_fixture_inputs(case, base, head, name)
        repo = export_root / case
        repo.mkdir(parents=True, exist_ok=False)
        base_sha, head_sha = build_fixture_repo(repo, case, base, head, name, env)
        manifest.append(
            {
                "case": case,
                "editorial": editorial,
                "file": name,
                "source_base": base,
                "source_head": head,
                "base_sha": base_sha,
                "head_sha": head_sha,
                "repo_dir": str(repo),
            }
        )
    (export_root / "fixtures.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(json.dumps(manifest, indent=2))
    return 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--candidate",
        action="store_true",
        help="require the proposed reduction on controls",
    )
    parser.add_argument(
        "--export-dir",
        type=Path,
        help="materialize persistent two-commit one-file repos for live runs",
    )
    args = parser.parse_args()
    fixtures = load_fixtures()
    if args.export_dir is not None:
        return export_fixtures(args.export_dir, fixtures)
    failed = False
    for case, base, head, name, editorial in fixtures:
        selected = project(case, base, head, name) & SURFACE
        expected = SURFACE - READINESS if args.candidate and editorial else SURFACE
        match = selected == expected
        print(
            json.dumps(
                {
                    "case": case,
                    "editorial": editorial,
                    "expected": sorted(expected),
                    "exact": sorted(selected),
                    "pass": match,
                }
            )
        )
        failed |= not match
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main())
