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
PLUGINS = ("yellow-core", "yellow-linear", "yellow-review")
EVAL_DIR = HERE.relative_to(ROOT)
SHARED_TREES = (
    *(Path("plugins") / name for name in PLUGINS),
    *(EVAL_DIR / name for name in ("cases", "controls", "schema")),
)
RUNNER_FILES = (
    Path("scripts/ci/review-gate/ci.py"),
    Path("scripts/eval/model-swap/eval.py"),
    *(EVAL_DIR / name for name in ("eval.py", "harvest.py", "panel_floor.py", "panel_stage.py",
                                   PATCH.name, LOCK.name)),
)
WORKFLOW = Path("plugins/yellow-review/workflows/review-gate.js")
REFERENCE = Path("plugins/yellow-review/references/review-pr/workflow-shadow.md")
HELPER = Path("plugins/yellow-review/skills/pr-review-workflow/scripts/panel-floor")
ENV = {"PATH": os.environ["PATH"], "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1"}


def digest(path):
    if path.is_symlink() or not path.is_file():
        raise ValueError(f"missing or linked panel input: {path.name}")
    return hashlib.sha256(path.read_bytes()).hexdigest()


def verified_lock():
    if LOCK.is_symlink():
        raise ValueError("linked panel input: lock")
    lock = json.loads(LOCK.read_text(encoding="utf-8"))
    if digest(PATCH) != lock["patch"]:
        raise ValueError("panel patch differs from the reviewed overlay")
    if digest(HERE / "panel_floor.py") != lock["helper"]:
        raise ValueError("panel helper differs from the reviewed overlay")
    return lock


def is_staged():
    return STAGED.exists() or STAGED.is_symlink() or (ROOT / HELPER).exists()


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
    if not candidate and ((root / HELPER).exists() or (root / HELPER).is_symlink()):
        raise ValueError("unexpected panel helper in the source checkout")


def runner_snapshot(root):
    """Bind launch code independently of grading-only corpus edits."""
    parts = [(str(rel), os.access(root / rel, os.X_OK), digest(root / rel))
             for rel in RUNNER_FILES]
    return hashlib.sha256(json.dumps(parts).encode()).hexdigest()


def shared_snapshot(root):
    """Hash the same runner, corpus and plugin inputs that stage copies."""
    parts = [runner_snapshot(root)]
    for name in SHARED_TREES:
        directory = root / name
        if not directory.is_dir() or directory.resolve() != directory:
            raise ValueError(f"missing or linked reviewer directory: {name}")
        for path in sorted(directory.rglob("*")):
            rel = path.relative_to(root)
            if rel == HELPER:
                continue  # Only the candidate has this locked helper.
            if rel in (WORKFLOW, REFERENCE):
                parts.append((str(rel), os.access(path, os.X_OK), "overlay"))
                continue  # The overlay lock verifies the two different bodies.
            if path.is_symlink():
                # yellow-core includes two internal file links in test fixtures.
                if not path.resolve().is_relative_to(directory) or not path.is_file():
                    raise ValueError(f"unsafe reviewer link: {rel}")
                parts.append((str(rel), "link", os.readlink(path)))
            elif not path.is_dir():
                parts.append((str(rel), os.access(path, os.X_OK), digest(path)))
    return hashlib.sha256(json.dumps(parts).encode()).hexdigest()


def check_stage():
    """Recheck the original checkout as well as the disposable reviewer."""
    check_files(ROOT, True)
    if STAGED.is_symlink() or not STAGED.is_file():
        raise ValueError("missing or linked panel stage marker")
    stamp = json.loads(STAGED.read_text(encoding="utf-8"))
    if not isinstance(stamp, dict) or not isinstance(stamp.get("source"), str):
        raise ValueError("invalid panel stage marker")
    source = Path(stamp["source"])
    if not source.is_absolute() or source.resolve() != source or source == ROOT:
        raise ValueError("invalid panel stage source")
    check_files(source, False)
    for root in (source, ROOT):
        if shared_snapshot(root) != stamp.get("inputs"):
            raise ValueError("reviewer inputs changed since staging")
    return source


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
    stamp = {"source": str(ROOT), "inputs": shared_snapshot(ROOT)}
    dest.mkdir(mode=0o700, parents=True, exist_ok=False)
    # A failed or damaged stage must never double as a production baseline.
    runner = dest / EVAL_DIR
    runner.mkdir(parents=True)
    (runner / STAGED.name).write_text(json.dumps(stamp), encoding="utf-8")
    # The shared model-swap runner discovers its plugin root via git.
    subprocess.run(["git", "init", "-q"], cwd=dest, env=ENV, check=True)
    for rel in SHARED_TREES:
        shutil.copytree(ROOT / rel, dest / rel, symlinks=True)
    for rel in RUNNER_FILES:
        (dest / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / rel, dest / rel)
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
