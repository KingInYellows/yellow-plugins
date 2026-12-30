"""Stage fixed inputs for both research-conductor callers. No provider traffic."""

import argparse
import csv
import hashlib
import json
import os
import re
import stat
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
QUESTIONS = "scripts/eval/research-quality/README.md"
PLUGINS = ("yellow-core", "yellow-research")
ROLE = "yellow-research/agents/research/research-conductor.md"
MINIMUM = {"retry-delay": 1, "json-number": 1, "cache-policy": 1, "mixed-export": 2}
CALLERS = ("research:deep", "flow:deepen-plan")
MODELS = {"A1": "claude-opus-5-6", "A2": "claude-opus-5-6", "B": "claude-sonnet-5-6"}


def revision():
    return subprocess.check_output(
        ["git", "rev-parse", "--verify", "HEAD"], cwd=ROOT, text=True
    ).strip()


def questions(commit="HEAD"):
    text = subprocess.check_output(["git", "show", f"{commit}:{QUESTIONS}"], cwd=ROOT, text=True)
    rows = re.findall(r"^\| ([a-z][a-z-]+) \| ([^|\t\n]+) \| ", text, re.M)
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


def plugin_files(commit="HEAD"):
    """Read paths, contents and executable bits from a single Git tree."""
    tree = subprocess.check_output(
        ["git", "ls-tree", "-rz", f"{commit}:plugins", "--", *PLUGINS], cwd=ROOT, text=True
    )
    for entry in filter(None, tree.split("\0")):
        header, path = entry.split("\t", 1)
        mode, kind, oid = header.split()
        parts = Path(path).parts
        if parts[0] not in PLUGINS or ".." in parts:
            raise ValueError("Unexpected plugin path")
        if "tests" in parts:
            continue
        if mode not in ("100644", "100755") or kind != "blob":
            raise ValueError(f"Expected a regular tracked file at {path}")
        data = subprocess.check_output(["git", "cat-file", "blob", oid], cwd=ROOT)
        yield path, data, mode == "100755"


def candidate(text):
    head, body = text.split("\n---\n", 1)
    previous = "\nmodel: opus\neffort: high\n"
    if head.count(previous) != 1 or head.count("\nmodel:") != 1:
        raise ValueError("Recheck the conductor's pin")
    return head.replace(previous, "\nmodel: sonnet\neffort: high\n") + "\n---\n" + body


def stage(root, reps=3):
    if reps < 3 or reps % 3 or (reps // 3) & (reps // 3 - 1):
        raise ValueError("Use R3 or successive doublings")
    commit = revision()
    cases = questions(commit)
    root.mkdir(mode=0o700, parents=True, exist_ok=False)
    plans = root / "plans"
    plans.mkdir()
    digests = {}
    for key, question in cases.items():
        plan = ("# Interoperability plan\n\n## Overview\n\n"
                f"This technical choice is unresolved.\n{question}\n").encode()
        (plans / f"{key}.md").write_bytes(plan)
        digests[f"plans/{key}.md"] = hashlib.sha256(plan).hexdigest()
    with (root / "matrix.tsv").open("x", encoding="utf-8", newline="") as output:
        writer = csv.writer(output, delimiter="\t", lineterminator="\n", quoting=csv.QUOTE_NONE)
        writer.writerow(("build", "workflow", "case", "rep", "input", "min_providers",
                         "max_calls", "max_api_equiv_usd", "child_model"))
        writer.writerows(matrix(cases, reps))
    _stage_plugins(root, commit, digests)


def _record(content, executable):
    return {"sha256": hashlib.sha256(content).hexdigest(), "executable": executable}


def _stage_marketplaces(root):
    market = {"name": "yellow-plugins", "owner": {"name": "Routing comparison"},
              "plugins": [{"name": name, "source": f"./{name}"} for name in PLUGINS]}
    for arm in MODELS:
        directory = root / arm / ".claude-plugin"
        directory.mkdir(parents=True)
        (directory / "marketplace.json").write_text(json.dumps(market) + "\n", encoding="utf-8")


def _stage_plugins(root, commit, plans):
    """Record each deployed file's digest and executable bit, varying just the conductor pin."""
    _stage_marketplaces(root)
    digests = {arm: {} for arm in MODELS}
    for path, content, executable in plugin_files(commit):
        for arm in MODELS:
            dest = root / arm / path
            dest.parent.mkdir(parents=True, exist_ok=True)
            value = candidate(content.decode()).encode() if arm == "B" and path == ROLE else content
            dest.write_bytes(value)
            dest.chmod(0o700 if executable else 0o600)
            digests[arm][path] = _record(value, executable)
    if ROLE not in digests["B"]:
        raise ValueError("Missing conductor")
    manifest = {"commit": commit, "arms": digests, "plans": plans}
    (root / "plugins.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


def _check_files(directory, expected):
    if not directory.is_dir() or directory.resolve() != directory:
        raise ValueError("Expected a real plugin directory")
    actual = {}
    for path in directory.rglob("*"):
        mode = path.lstat().st_mode
        if stat.S_ISDIR(mode):
            continue
        if not stat.S_ISREG(mode):
            raise ValueError("Unexpected plugin file type")
        relative = path.relative_to(directory).as_posix()
        actual[relative] = _record(path.read_bytes(), bool(mode & stat.S_IXUSR))
    if actual != expected:
        raise ValueError("Plugin inventory, digest or executable bit differs from plugins.json")


def _enabled_paths(rows):
    if not isinstance(rows, list) or len(rows) != len(PLUGINS):
        raise ValueError("Expected exactly two enabled user plugins")
    paths = {}
    for row in rows:
        if (not isinstance(row, dict) or not isinstance(row.get("id"), str)
                or row.get("enabled") is not True or row.get("scope") != "user"):
            raise ValueError("Expected exactly two enabled user plugins")
        paths[row["id"]] = row.get("installPath")
    return paths


def _staged_version(staged):
    version = json.loads((staged / ".claude-plugin/plugin.json").read_bytes())["version"]
    if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", version):
        raise ValueError("Unexpected plugin version")
    return version


def check_profile(root, arm, rows):
    """Check current plugin-list data and return only the verified launcher directory."""
    root = root.resolve()
    profile = root / "profiles" / arm
    if arm not in MODELS or os.environ.get("CLAUDE_CONFIG_DIR") != str(profile):
        raise ValueError("Wrong arm or profile")
    manifest = json.loads((root / "plugins.json").read_bytes())
    if manifest["commit"] != revision():
        raise ValueError("Checkout changed since staging")
    hashes = manifest["arms"][arm]
    paths = _enabled_paths(rows)
    for plugin in PLUGINS:
        staged = root / arm / plugin
        expected = {path.removeprefix(plugin + "/"): sha for path, sha in hashes.items()
                    if path.startswith(plugin + "/")}
        _check_files(staged, expected)
        version = _staged_version(staged)
        installed = profile / "plugins/cache/yellow-plugins" / plugin / version
        if paths.get(plugin + "@yellow-plugins") != str(installed):
            raise ValueError("Enabled install path does not belong to this arm")
        _check_files(installed, expected)
    return Path(paths["yellow-research@yellow-plugins"])


def place_plan(root, project, request):
    """Copy one pristine staged plan into a fresh row project, never over another."""
    expected = json.loads((root / "plugins.json").read_bytes())["plans"].get(request)
    data = (root / request).read_bytes() if expected else b""
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError("Unknown plan or its digest differs from plugins.json")
    target = project / request
    target.parent.mkdir(exist_ok=True)
    with target.open("xb") as output:
        output.write(data)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="private fixture directory")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--reps", type=int, default=3)
    mode.add_argument("--check-profile", choices=MODELS, help="verify plugin list JSON on stdin")
    mode.add_argument("--place-plan", metavar="INPUT", help="copy a staged plan into the current directory")
    options = parser.parse_args()
    try:
        if options.check_profile:
            print(check_profile(options.directory, options.check_profile, json.load(sys.stdin)))
        elif options.place_plan:
            place_plan(options.directory, Path.cwd(), options.place_plan)
        else:
            stage(options.directory, options.reps)
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as error:
        parser.error(str(error))
