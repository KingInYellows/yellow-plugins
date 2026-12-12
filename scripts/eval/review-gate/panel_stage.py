"""Stage the panel-floor experiment outside the checkout. No model calls."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
PATCH = HERE / "panel-floor.patch"
LOCK = HERE / "panel-floor-lock.json"
STAGED = HERE / ".panel-floor-stage"
WORKFLOW = Path("plugins/yellow-review/workflows/review-gate.js")
REFERENCE = Path("plugins/yellow-review/references/review-pr/workflow-shadow.md")
HELPER = Path("plugins/yellow-review/skills/pr-review-workflow/scripts/panel-floor")
ENV = {"PATH": os.environ["PATH"], "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1"}


def digest(path):
    if path.is_symlink() or not path.is_file():
        raise ValueError(f"missing or linked panel input: {path.name}")
    return hashlib.sha256(path.read_bytes()).hexdigest()


def verified_lock():
    lock = json.loads(LOCK.read_text(encoding="utf-8"))
    if digest(PATCH) != lock["patch"]:
        raise ValueError("panel patch differs from the reviewed overlay")
    if digest(HERE / "panel_floor.py") != lock["helper"]:
        raise ValueError("panel helper differs from the reviewed overlay")
    return lock


def is_staged():
    return STAGED.exists() or (ROOT / HELPER).exists()


def matches_base(root):
    """For default CI only. Explicit staging and candidate runs always verify."""
    expected = verified_lock()["base"]
    for rel in (WORKFLOW, REFERENCE):
        path = root / rel
        if not path.is_file() or path.is_symlink() or digest(path) != expected[rel.as_posix()]:
            return False
    return True


def check_files(root, candidate):
    """Refuse a stale patch, a partially applied one or the wrong build."""
    lock = verified_lock()
    expected = lock["candidate" if candidate else "base"]
    for rel in (WORKFLOW, REFERENCE):
        if digest(root / rel) != expected[rel.as_posix()]:
            raise ValueError(f"wrong panel build or stale patch: {rel}")
    if candidate and digest(root / HELPER) != lock["helper"]:
        raise ValueError("panel helper differs from the eval")


def apply_overlay(dest):
    check_files(dest, False)
    subprocess.run(
        ["git", "apply", f"--include={WORKFLOW}", f"--include={REFERENCE}", str(PATCH)],
        cwd=dest, env=ENV, check=True,
    )
    helper = dest / HELPER
    helper.parent.mkdir(parents=True, exist_ok=True)
    with helper.open("xb") as out:
        out.write((HERE / "panel_floor.py").read_bytes())
    check_files(dest, True)


def stage(dest):
    """Copy only the plugins and runner inputs the experiment reads."""
    dest = dest.resolve()
    if dest.is_relative_to(ROOT):
        raise ValueError("keep the candidate outside the checkout")
    check_files(ROOT, False)
    dest.mkdir(mode=0o700, parents=True, exist_ok=False)
    # The shared model-swap runner discovers its plugin root via git.
    subprocess.run(["git", "init", "-q"], cwd=dest, env=ENV, check=True)
    for name in ("yellow-core", "yellow-linear", "yellow-review"):
        rel = Path("plugins") / name
        shutil.copytree(ROOT / rel, dest / rel, symlinks=True)
    for rel in ("scripts/ci/review-gate/ci.py", "scripts/eval/model-swap/eval.py"):
        (dest / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / rel, dest / rel)
    runner = dest / HERE.relative_to(ROOT)
    runner.mkdir(parents=True)
    for name in ("eval.py", "harvest.py", "panel_floor.py", "panel_stage.py", PATCH.name, LOCK.name):
        shutil.copy2(HERE / name, runner / name)
    for name in ("cases", "controls", "schema"):
        shutil.copytree(HERE / name, runner / name)
    # A failed or damaged stage must never double as a production baseline.
    (runner / STAGED.name).touch()
    apply_overlay(dest)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    options = parser.add_mutually_exclusive_group(required=True)
    options.add_argument("--stage", type=Path, help="new disposable candidate directory")
    options.add_argument("--workflow", action="store_true", help="print VM candidate source")
    args = parser.parse_args()
    if args.stage:
        stage(args.stage)
        return
    check_files(ROOT, False)
    with tempfile.TemporaryDirectory(prefix="panel-source-") as tmp:
        root = Path(tmp)
        for rel in (WORKFLOW, REFERENCE):
            (root / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(ROOT / rel, root / rel)
        apply_overlay(root)
        sys.stdout.buffer.write((root / WORKFLOW).read_bytes())


if __name__ == "__main__":
    main()
