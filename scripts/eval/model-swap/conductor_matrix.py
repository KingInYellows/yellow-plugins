"""Stage fixed inputs for both research-conductor callers. No provider traffic."""

import argparse
import csv
import hashlib
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
QUESTIONS = ROOT / "scripts/eval/research-quality/README.md"
ROLE = "yellow-research/agents/research/research-conductor.md"
MINIMUM = {"retry-delay": 1, "json-number": 1, "cache-policy": 1, "mixed-export": 2}
CALLERS = ("research:deep", "flow:deepen-plan")
MODELS = {"A1": "claude-opus-5-6", "A2": "claude-opus-5-6", "B": "claude-sonnet-5-6"}


def questions():
    rows = re.findall(r"^\| ([a-z][a-z-]+) \| ([^|\t\n]+) \| ", QUESTIONS.read_text(), re.M)
    if [key for key, _ in rows] != list(MINIMUM):
        raise ValueError("Recheck the question table and required sources")
    return dict(rows)


def _repetition(cases, phase, rep):
    """Alternate which unchanged build goes first across questions and callers."""
    for i, (key, question) in enumerate(cases.items()):
        for j, workflow in enumerate(CALLERS):
            request = question if workflow == "research:deep" else f"plans/{key}.md"
            ordered = reversed(phase) if (i + j) % 2 else phase
            for arm in ordered:
                yield arm, workflow, key, rep, request, MINIMUM[key], 8, 5, MODELS[arm]


def matrix(cases, reps):
    for phase in (("A1", "A2"), ("B",)):
        for rep in range(1, reps + 1):
            yield from _repetition(cases, phase, rep)


def plugin_files():
    """Use tracked runtime files only. Reject symlinks and local additions."""
    base = ROOT / "plugins"
    paths = subprocess.check_output([
        "git", "-C", base, "ls-files", "-z", "--", "yellow-core", "yellow-research",
    ]).decode().split("\0")
    for path in filter(None, paths):
        if "tests" in Path(path).parts:
            continue
        source = base / path
        if source.resolve() != source or not source.is_file():
            raise ValueError(f"Expected a regular tracked file at {path}")
        yield path, source


def candidate(text):
    head, body = text.split("\n---\n", 1)
    previous = "\nmodel: opus\neffort: high\n"
    if head.count(previous) != 1 or head.count("\nmodel:") != 1:
        raise ValueError("Recheck the conductor's pin")
    return head.replace(previous, "\nmodel: sonnet\neffort: high\n") + "\n---\n" + body


def stage(root, reps=3):
    if reps < 3 or reps % 3 or (reps // 3) & (reps // 3 - 1):
        raise ValueError("Use R3 or successive doublings")
    cases = questions()
    root.mkdir(mode=0o700, parents=True, exist_ok=False)
    plans = root / "plans"
    plans.mkdir()
    for key, question in cases.items():
        (plans / f"{key}.md").write_text(
            "# Interoperability plan\n\n## Overview\n\n"
            f"This technical choice is unresolved.\n{question}\n", encoding="utf-8"
        )
    with (root / "matrix.tsv").open("x", encoding="utf-8", newline="") as output:
        writer = csv.writer(output, delimiter="\t", lineterminator="\n", quoting=csv.QUOTE_NONE)
        writer.writerow(("build", "workflow", "case", "rep", "input", "min_providers",
                         "max_calls", "max_api_equiv_usd", "child_model"))
        writer.writerows(matrix(cases, reps))
    _stage_plugins(root)


def _stage_plugins(root):
    """Record a digest for each deployed file, varying just the conductor pin."""
    files = dict(plugin_files())
    original = files[ROLE].read_bytes()
    trial = candidate(original.decode()).encode()
    digests = {}
    for path, source in files.items():
        content = source.read_bytes()
        for arm in MODELS:
            dest = root / arm / path
            dest.parent.mkdir(parents=True, exist_ok=True)
            value = trial if arm == "B" and path == ROLE else content
            dest.write_bytes(value)
            dest.chmod(0o700 if source.stat().st_mode & 0o111 else 0o600)
            digests.setdefault(arm, {})[path] = hashlib.sha256(value).hexdigest()
    (root / "plugins.json").write_text(json.dumps(digests, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="new private output directory")
    parser.add_argument("--reps", type=int, default=3)
    options = parser.parse_args()
    stage(options.directory, options.reps)
