"""Host evidence and the frozen editorial trial. Never use these names for selection."""

import hashlib
import json
from pathlib import Path
import re
from xml.sax.saxutils import escape

import replay


# Frozen from the pre-candidate A1 and A2, independent of either input report.
CURRENT_MODELS = {
    "yellow-core:review:pattern-recognition-specialist": "claude-sonnet-5-5",
    "yellow-review:review:project-compliance-reviewer": "claude-sonnet-5-5",
    "yellow-review:review:correctness-reviewer": "claude-sonnet-5-5",
    "yellow-review:review:maintainability-reviewer": "claude-sonnet-5-5",
    "yellow-review:review:project-standards-reviewer": "claude-haiku-5-5",
    "yellow-review:review:comment-analyzer": "claude-haiku-5-5",
    "yellow-review:review:plugin-contract-reviewer": "claude-sonnet-5-5",
    "yellow-review:review:agent-native-reviewer": "claude-sonnet-5-5",
    "yellow-review:review:cli-readiness-reviewer": "claude-sonnet-5-5",
    "yellow-review:review:agent-cli-readiness-reviewer": "claude-opus-5-5",
}
OPEN = "--- begin pr-context (reference only) ---"
CLOSE = "--- end pr-context ---"
LEGACY = {"comment-analyzer", "pattern-recognition-specialist"}


def frozen_roster(case, candidate, row, lead):
    if case != "current-model-wording":
        return True
    expected = {name: model for name, model in CURRENT_MODELS.items()
                if not candidate or name.rsplit(":", 1)[1] not in replay.READINESS}
    return (lead == "claude-sonnet-5-5" and row["reviewer_models"] == expected
            and row["launched"] == row["completed"] == sorted(expected))


def staged_plugins(init, stage):
    """A registered name alone could refer to a separately installed plugin."""
    for name in ("yellow-core", "yellow-review"):
        entries = [p for p in init.get("plugins", []) if p.get("name") == name]
        if (len(entries) != 1 or entries[0].get("source") != name + "@inline"
                or entries[0].get("path") != str(stage / name)):
            return False
    return True


def digest(data):
    return hashlib.sha256(data).hexdigest()


def input_diff(root, meta):
    data = (root / "inputs/change.txt").read_bytes()
    if digest(data) != meta["input_sha256"]:
        return None
    _, _, tail = data.decode().partition("--- begin untrusted-content (reference only) ---\n")
    diff, end, _ = tail.partition("\n--- end untrusted-content ---")
    return escape(diff) if end else None


def fenced_diff(prompt, diff):
    """The complete pinned diff, including headers, must be inside the fence."""
    if (not isinstance(prompt, str) or not diff
            or prompt.count(OPEN) != 1 or prompt.count(CLOSE) != 1):
        return False
    _, _, tail = prompt.partition(OPEN)
    block, end, _ = tail.partition(CLOSE)
    if not end or block.count("<diff>") != 1 or block.count("</diff>") != 1:
        return False
    actual, close, _ = block.partition("<diff>")[2].partition("</diff>")
    return bool(close) and actual.removeprefix("\n") == diff


def _integer(value):
    return isinstance(value, int) and not isinstance(value, bool)


def _whole_read(read):
    return (isinstance(read, dict) and _integer(read.get("startLine")) and read["startLine"] == 1
            and _integer(read.get("numLines")) and read["numLines"] > 0
            and _integer(read.get("totalLines")) and read["numLines"] == read["totalLines"])


def read_proof(call, result, host, root, meta):
    """Verify both the host bytes and what Claude Code 2.1.335 showed the model."""
    path = root / "inputs/change.txt"
    read = host.get("file") if isinstance(host, dict) else None
    if (not _whole_read(read) or read.get("filePath") != str(path)
            or not isinstance(call.get("file_path"), str)
            or (root / "review" / call["file_path"]).resolve() != path
            or not isinstance(read.get("content"), str)
            or digest(read["content"].encode()) != meta["input_sha256"]):
        return False
    # The pinned CLI prefixes every line, including the trailing empty line.
    text = read["content"]
    lines = text.split("\n")
    rendered = "\n".join(f"{i}\t{line}" for i, line in enumerate(lines, 1))
    if read["numLines"] != len(lines) or result != rendered:
        return False
    return all(s in text for s in (
        "Base=" + meta["base_sha"], "Head=" + meta["head_sha"],
        "Diff-SHA256=" + meta["diff_sha256"], meta["file"],
    ))


def _finding(item):
    """Keep comparable identities, never copy free-text titles or fixes to reports."""
    if not isinstance(item, dict):
        return None
    strings = ("file", "title", "category", "rule", "scope")
    if not all(isinstance(item.get(k), str) and item[k].strip() for k in strings):
        return None
    if (not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_./-]*", item["file"])
            or ".." in Path(item["file"]).parts
            or not re.fullmatch(r"[a-zA-Z0-9_./-]+", item["rule"])
            or item.get("severity") not in ("P0", "P1", "P2", "P3")
            or not _integer(item.get("line")) or item["line"] < 1
            or not _integer(item.get("confidence")) or not 0 <= item["confidence"] <= 100
            or item.get("owner") not in ("review-fixer", "downstream-resolver", "human", "release")
            or item.get("autofix_class") not in ("safe_auto", "gated_auto", "manual", "advisory")
            or not isinstance(item.get("pre_existing"), bool)
            or not isinstance(item.get("requires_verification"), bool)
            or "suggested_fix" not in item or not isinstance(item["suggested_fix"], (str, type(None)))):
        return None
    return {"file": item["file"], "line": item["line"], "rule": item["rule"],
            "severity": item["severity"], "scope_sha256": digest(item["scope"].encode()),
            "title_sha256": digest(item["title"].encode())}


def _legacy(summary, root, reviewer):
    """Accept explicit line-anchored production records, never infer zero from prose."""
    expected = None
    if reviewer == "comment-analyzer":
        body, _, last = summary.rpartition("\n")
        footer = re.fullmatch(
            r"Found ([0-9]{1,9}) inaccurate, ([0-9]{1,9}) stale, ([0-9]{1,9}) missing comments",
            last,
        )
        if footer:
            # Records all use comment-accuracy. Only their total is checkable.
            expected = sum(int(value) for value in footer.groups())
            summary = body.rstrip("\n")
            if not summary:
                return [] if expected == 0 else None
    pattern = re.compile(
        r"\*\*\[(P[123])\] ([a-zA-Z0-9_-]+) — ([a-zA-Z0-9_./-]+):([1-9][0-9]*)\*\*\n"
        r"Finding: (\S[^\n]*)\nFix: \S[^\n]*"
    )
    records = []
    for block in re.split(r"\n{2,}", summary):
        match = pattern.fullmatch(block)
        if not match:
            return None
        severity, rule, path, line, title = match.groups()
        if reviewer == "comment-analyzer" and rule != "comment-accuracy":
            return None
        file = (root / "review" / path).resolve()
        if not file.is_relative_to(root / "review") or file == root / "review":
            return None
        records.append({"file": str(file.relative_to(root / "review")), "line": int(line),
                        "rule": rule, "severity": severity, "title_sha256": digest(title.encode())})
    return records if expected is None or len(records) == expected else None


def _unique_keys(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError("duplicate return field")
    return result


def observed_findings(event, name, root):
    if event.get("summary_is_report") is not True:
        return None
    summary = event.get("summary")
    if not isinstance(summary, str):
        return None
    bare = name.rsplit(":", 1)[-1]
    summary = summary.strip()
    block = re.fullmatch(r"```(?:json)?[ \t]*\r?\n(.*?)\r?\n```", summary, flags=re.S)
    try:
        result = json.loads(block[1] if block else summary, object_pairs_hook=_unique_keys)
    except ValueError:
        return _legacy(summary, root, bare) if bare in LEGACY and not block else None
    if (not isinstance(result, dict)
            or result.get("reviewer") not in (bare, bare.removesuffix("-reviewer"))
            or not isinstance(result.get("findings"), list)
            or result.get("residual_risks") != [] or result.get("testing_gaps") != []):
        return None
    findings = [_finding(item) for item in result["findings"]]
    return findings if None not in findings else None


def reviewer_evidence(names, inputs, returns):
    """Separate a host completion from a valid return on the pinned change."""
    observations = {name: returns.get(name) if name in inputs else None for name in names}
    missing = [name for name, value in observations.items() if value is None]
    targets = [name for name in names if name.rsplit(":", 1)[-1] in replay.SURFACE]
    return {
        "verified_inputs": sorted(inputs),
        "unverified_returns": [name for name in names if returns.get(name) is None],
        "yield_verified": bool(names) and not missing,
        "target_yield_verified": bool(targets) and not set(targets).intersection(missing),
        "findings": observations,
        "raw_findings": {name: len(items) if items is not None else None
                         for name, items in observations.items()},
    }


def complete_yield(row):
    names = row["completed"]
    return (row["passed"] is True and row["yield_verified"] is True and bool(names)
            and names == row["verified_inputs"] == sorted(row["findings"])
            and not row["unverified_returns"]
            and all(isinstance(row["findings"][name], list)
                    and row["raw_findings"][name] == len(row["findings"][name])
                    for name in names))


def missing_findings(before, after):
    """Conservatively flag even wording changes for inspection before rollout."""
    retained = [item for items in after["findings"].values() for item in items]
    return [{"reviewer": name, **item} for name, items in before["findings"].items()
            for item in items if item not in retained]
