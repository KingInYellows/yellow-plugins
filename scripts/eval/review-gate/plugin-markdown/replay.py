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
    "plugin-contract-reviewer", "cli-readiness-reviewer",
    "agent-cli-readiness-reviewer", "agent-native-reviewer",
}
READINESS = {"cli-readiness-reviewer", "agent-cli-readiness-reviewer"}

# Each control projects one changed file from the named commit against its
# first parent. The rest of that PR is intentionally outside the fixture.
CONTROLS = [
    ("current-model-wording", "feb62dc65b628466df23008594373d93d32c22b2",
     "plugins/yellow-core/skills/create-agent-skills/SKILL.md"),
    ("explain-council-inheritance", "35d1367507f25cb915406cdd3db545b8f94769d8",
     "plugins/yellow-council/agents/review/claude-reviewer.md"),
    ("explain-executor-inheritance", "35d1367507f25cb915406cdd3db545b8f94769d8",
     "plugins/yellow-codex/agents/workflow/codex-executor.md"),
]
INCIDENTS = [
    "1610-fork-policy-origin", "1648-egress-after-legacy", "1649-runs-checkout-validator",
]


def project(case, base, head, name):
    """Use the exact historical blobs; never run commands from the fixture."""
    if not all(re.fullmatch(r"[0-9a-f]{40}\^?", rev) for rev in (base, head)):
        raise ValueError(f"{case}: expected pinned Git revisions")
    if not re.fullmatch(r"plugins/[a-z0-9-]+/(?:agents|commands|skills)/[a-zA-Z0-9_/-]+\.md", name):
        raise ValueError(f"{case}: invalid fixture path")
    # These processes only read local objects and build disposable trees.
    # Never inherit a caller's repository, index, object store or Git config.
    env = {
        "PATH": os.environ["PATH"], "LC_ALL": "C",
        "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1",
    }

    def git(cwd, *args):
        return subprocess.check_output(["git", *args], cwd=cwd, env=env)

    with tempfile.TemporaryDirectory(prefix="review-trigger-") as scratch:
        repo = Path(scratch)
        git(repo, "init", "-q")
        previous = None
        parent = []
        for rev in (base, head):
            content = git(ROOT, "show", f"{rev}:{name}")
            if content == previous:
                raise ValueError(f"{case} has no file delta")
            previous = content
            target = repo / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(content)
            git(repo, "add", "--", name)
            tree = git(repo, "write-tree").decode().strip()
            commit = git(repo, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
                         "commit-tree", "--no-gpg-sign", tree, *parent, "-m", "fixture").decode().strip()
            parent = ["-p", commit]
        git(repo, "update-ref", "HEAD", commit)
        response = subprocess.check_output(["bash", str(SHADOW), "exact", "HEAD^"], cwd=repo, env=env)
        return set(json.loads(response)["exact"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--candidate", action="store_true", help="require the proposed reduction on controls")
    args = parser.parse_args()
    fixtures = [(key, head + "^", head, name, True) for key, head, name in CONTROLS]
    for case in INCIDENTS:
        spec = json.loads((HERE.parent / "cases" / f"{case}.json").read_text())
        fixtures.append((case, spec["base"], spec["head"], spec["golden"][0]["file"], False))
    failed = False
    for case, base, head, name, editorial in fixtures:
        selected = project(case, base, head, name) & SURFACE
        expected = SURFACE - READINESS if args.candidate and editorial else SURFACE
        match = selected == expected
        print(json.dumps({"case": case, "editorial": editorial, "expected": sorted(expected),
                          "exact": sorted(selected), "pass": match}))
        failed |= not match
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main())
