"""Host evidence and the frozen editorial trial. Never use these names for selection."""

import hashlib
import json
import math
from pathlib import Path
import re
import subprocess
import tempfile
from xml.sax.saxutils import escape

import replay


CLI_VERSION = "2.1.335"
BUILTINS = ("cc-plugin-agents-md", "cc-plugin-telemetry", "cc-plugin-privacy",
            "cc-plugin-plugin-authoring", "cc-plugin-verbs")
PATTERN_AGENT = "yellow-core:review:pattern-recognition-specialist"
PATTERN_FILE = Path("yellow-core/agents/review/pattern-recognition-specialist.md")
PATTERN_ZERO = "Found 0 pattern deviations."
PATTERN_INSTRUCTION = f"""
For a completed review with no findings, return exactly this line alone:
{PATTERN_ZERO}
If there are findings, return only the records above. Never report zero for
an incomplete review.
""".encode()


# Frozen from the pre-candidate A1 and A2, independent of either input report.
CURRENT_MODELS = {
    PATTERN_AGENT: "claude-sonnet-5-5",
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
# Step 4 legacy records reachable on the pinned single-file Markdown changes.
# The shipped pattern specialist supplies its own category and has no count footer.
LEGACY = {
    "pattern-recognition-specialist": None,
    "comment-analyzer": "comment-accuracy",
    "pr-test-analyzer": "test-coverage",
    "silent-failure-hunter": "silent-failure",
}
LEGACY_DEFAULTS = {"confidence": 75, "owner": "downstream-resolver", "autofix_class": "gated_auto",
                   "requires_verification": True, "pre_existing": False}
COUNT = r"([0-9]{1,9})"
FOOTERS = {
    "comment-analyzer": rf"Found {COUNT} inaccurate, {COUNT} stale, {COUNT} missing comments",
    "pr-test-analyzer": (rf"Found {COUNT} P1, {COUNT} P2, {COUNT} P3 issues\. "
                         rf"Coverage: {COUNT}/{COUNT} critical paths tested\."),
    "silent-failure-hunter": rf"Found {COUNT} silent failures, {COUNT} inadequate handlers, {COUNT} minor issues",
}


def frozen_roster(case, candidate, row, lead):
    if case != "current-model-wording":
        return True
    expected = {name: model for name, model in CURRENT_MODELS.items()
                if not candidate or name.rsplit(":", 1)[1] not in replay.READINESS}
    return (lead == "claude-sonnet-5-5" and row["reviewer_models"] == expected
            and row["launched"] == row["completed"] == sorted(expected))


def staged_plugins(init, stage):
    """Match the complete pinned CLI inventory, independent of startup order."""
    expected = [{"name": name, "source": name + "@inline", "version": "0.0.0",
                 "path": str(stage / name)} for name in ("yellow-core", "yellow-review")]
    expected.extend({"name": name, "source": name + "@builtin", "path": "builtin"}
                    for name in BUILTINS)
    entries = init.get("plugins")
    return (not init.get("parent_tool_use_id") and init.get("claude_code_version") == CLI_VERSION
            and isinstance(entries, list)
            and len(entries) == len(expected) and all(p in entries for p in expected))


def startup_recorded(events):
    """A later reinitialization cannot establish what the lead originally saw."""
    for event in events:
        if event.get("type") == "system" and event.get("subtype") == "init":
            return True
        if event.get("type") == "assistant":
            blocks = event["message"]["content"]
            if any(b.get("type") == "tool_use" for b in blocks):
                return False
    return False


def coherent_trace(events):
    """The pinned CLI emits one session ID and a fresh UUID for each record."""
    session = events[0].get("session_id") if events else None
    seen = set()
    terminal = False
    for event in events:
        key = event.get("uuid")
        if (event.get("session_id") != session or not isinstance(key, str) or not key or key in seen):
            return False
        seen.add(key)
        if terminal and event.get("type") != "result":
            return False
        terminal = event.get("type") == "result"
    return isinstance(session, str) and bool(session)


def no_overage_verified(events):
    limits = [e.get("rate_limit_info") for e in events if e.get("type") == "rate_limit_event"]
    return bool(limits) and all(isinstance(info, dict) and info.get("isUsingOverage") is False
                                and info.get("status") in ("allowed", "allowed_warning")
                                for info in limits)


def complete_usage(results, models):
    """Check all cumulative model ledgers, including results before the last."""
    prior = {}
    inputs = ("inputTokens", "cacheCreationInputTokens", "cacheReadInputTokens")
    for event in results:
        usage = event.get("modelUsage")
        if not isinstance(usage, dict) or not usage or prior.keys() - usage.keys():
            return False
        for name, row in usage.items():
            if (not isinstance(row, dict) or row.get("provider") != "firstParty"
                    or not _integer(row.get("webSearchRequests")) or row["webSearchRequests"] != 0):
                return False
            last = prior.get(name, {})
            if (any(not _integer(row.get(k)) or row[k] < last.get(k, 0) for k in (*inputs, "outputTokens"))
                    or not row["outputTokens"] or not sum(row[k] for k in inputs)):
                return False
            amount = row.get("costUSD")
            if not (valid_amount(amount) and amount >= last.get("costUSD", 0)):
                return False
        total = event.get("total_cost_usd")
        if not valid_amount(total) or not math.isclose(
                total, sum(r["costUSD"] for r in usage.values()), abs_tol=1e-9):
            return False
        prior = usage
    return bool(prior) and prior.keys() == models


def valid_amount(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and 0 <= value < float("inf")


def verified_dispatch(row):
    """Old or incomplete reports cannot certify a pair. Recheck the final ledger."""
    flags = ("dispatch_passed", "git_verified", "trace_verified", "no_overage_verified",
             "usage_complete", "cost_complete")
    amount = row.get("cost_usd")
    if not all(row.get(k) is True for k in flags) or not valid_amount(amount):
        return False
    final = {"total_cost_usd": amount, "modelUsage": row.get("model_usage")}
    models = {row["model"], *row["reviewer_models"].values()}
    return 0 < amount <= row["cap_usd"] and complete_usage([final], models)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def dash_marker(sha):
    return f"[fixture-dashes-{sha}]"


def step5_diff(diff):
    """Match the eight case-sensitive Step 5 literals before XML escaping."""
    for name in ("pr-context", "file-line-counts", "prior-comments", "rule-packs"):
        for item in (f"begin {name} (reference only)", f"end {name}"):
            diff = diff.replace(f"--- {item} ---", f"[ESCAPED] {item}")
    return escape(diff)


def input_diff(root, meta):
    data = (root / "inputs/change.txt").read_bytes()
    if digest(data) != meta["input_sha256"]:
        return None
    _, _, tail = data.decode().partition("--- begin untrusted-content (reference only) ---\n")
    diff, end, _ = tail.partition("\n--- end untrusted-content ---")
    sha = meta["diff_sha256"]
    raw = diff.replace(dash_marker(sha), "---")
    if not end or digest(raw.encode()) != sha:
        return None
    return step5_diff(raw)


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


def read_proof(call, result, host, root, meta, *, wrapperless_child=False):
    """Verify both the host bytes and what Claude Code 2.1.335 showed the model."""
    path = root / "inputs/change.txt"
    start, limit = call.get("offset", 1), call.get("limit")
    if (not isinstance(call.get("file_path"), str)
            or (root / "review" / call["file_path"]).resolve() != path
            or not _integer(start) or start not in (0, 1)):
        return False
    data = path.read_bytes()
    if digest(data) != meta["input_sha256"]:
        return False
    # The pinned CLI prefixes every line, including the trailing empty line.
    text = data.decode()
    lines = text.split("\n")
    if "limit" in call and (not _integer(limit) or limit < len(lines)):
        return False
    if not wrapperless_child:
        read = host.get("file") if isinstance(host, dict) else None
        if (not _whole_read(read) or read.get("filePath") != str(path)
                or read.get("content") != text or read["numLines"] != len(lines)):
            return False
    rendered = "\n".join(f"{i}\t{line}" for i, line in enumerate(lines, 1))
    if result != rendered:
        return False
    return all(s in text for s in (
        "Base=" + meta["base_sha"], "Head=" + meta["head_sha"],
        "Diff-SHA256=" + meta["diff_sha256"], meta["file"],
    ))


def reviewer_tool_ok(name, args, block, event, root, meta):
    """2.1.335 omits is_error and the host wrapper on successful child tools."""
    body = block.get("content")
    if (block.get("is_error", False) is not False or not isinstance(args, dict)
            or not isinstance(body, str) or not body.strip()):
        return False
    # The CLI emits a string error in this field when a child tool fails.
    # The optional structured Read record must agree with the rendered text.
    if "tool_use_result" in event:
        return (name == "Read" and _reviewer_read(args, body, root, meta)
                and read_proof(args, body, event["tool_use_result"], root, meta))
    if name == "Read":
        return _reviewer_read(args, body, root, meta)
    try:
        return _reviewer_search(name, args, body, root, meta)
    except (OSError, ValueError, subprocess.SubprocessError):
        return False


def _search_options(name, args):
    """Replay only supported, unpaginated CLI search forms. Never invoke a shell."""
    allowed = {"pattern", "path"}
    if name == "Grep":
        allowed.update(("-n", "glob", "head_limit", "output_mode"))
    for key in ("pattern", "path", "glob"):
        value = args.get(key, "" if key == "pattern" else ".")
        if not isinstance(value, str) or not 0 < len(value) <= 4096 or re.search(r"[\0\r\n]", value):
            raise ValueError("invalid search argument")
    if name not in ("Glob", "Grep") or args.keys() - allowed:
        raise ValueError("unsupported search")
    glob = args["pattern"] if name == "Glob" else args.get("glob")
    if glob and (glob.startswith(("/", "!", "~")) or ".." in Path(glob).parts):
        raise ValueError("unsupported glob")
    flags = ["--glob=" + glob] if glob else []
    if name == "Glob":
        return "glob", 0, [*flags, "--files"]
    mode, limit = args.get("output_mode", "files_with_matches"), args.get("head_limit", 250)
    if args.get("-n", True) is not True or not _integer(limit) or limit < 0:
        raise ValueError("unsupported search options")
    flags.append("--regexp=" + args["pattern"])
    if mode == "files_with_matches":
        flags.append("--files-with-matches")
    elif mode == "content":
        flags.extend(("--no-heading", "--line-number", "--with-filename"))
    else:
        raise ValueError("unsupported output mode")
    return mode, limit, flags


def _reviewer_search(name, args, body, root, meta):
    """Recompute all matching paths or numbered lines on just the two pinned files."""
    mode, limit, flags = _search_options(name, args)
    scope = (root / "review" / args.get("path", ".")).resolve()
    source, change = root / "review" / meta["file"], root / "inputs/change.txt"
    single = scope in (source, change)
    if not scope.is_relative_to(root) or (single and (name == "Glob" or "glob" in args)):
        return False
    head, data = _head_blob(root, meta), change.read_bytes()
    if head is None or digest(data) != meta["input_sha256"]:
        return False
    paths = {}
    with tempfile.TemporaryDirectory() as tmp:
        for file, content, display in ((source, head, meta["file"]), (change, data, str(change))):
            if not file.is_relative_to(scope):
                continue
            relative = file.name if single else str(file.relative_to(scope))
            local = Path(tmp) / relative
            local.parent.mkdir(parents=True, exist_ok=True)
            local.write_bytes(content)
            paths[relative] = display
        if not paths:
            return False
        result = subprocess.run(
            ["rg", "--no-config", "--no-ignore", "--color=never", "--sort=path", *flags, "--", "."],
            cwd=tmp, env=replay.isolated_git_env(), stdin=subprocess.DEVNULL, capture_output=True,
            timeout=5, check=False)
    if result.stderr or result.returncode not in (0, 1):
        return False
    if not result.stdout:
        return result.returncode == 1 and body == ("No matches found" if mode == "content" else "No files found")
    lines = result.stdout.decode().removesuffix("\n").split("\n")
    if result.returncode or (limit and len(lines) > limit):
        return False
    groups = {}
    for line in lines:
        key, sep, rest = line.removeprefix("./").partition(":")
        if key not in paths or bool(sep) != (mode == "content"):
            return False
        groups.setdefault(key, []).append(rest if single and sep else paths[key] + sep + rest)
    # The two files can arrive in either order. Preserve line order within each.
    blocks = ["\n".join(group) for group in groups.values()]
    header = ""
    if mode == "files_with_matches":
        header = "Found 1 file\n" if len(blocks) == 1 else "Found 2 files\n"
    return body in (header + "\n".join(blocks), header + "\n".join(reversed(blocks)))


def _reviewer_read(args, body, root, meta):
    """Check the exact requested window. Never open a model-supplied path."""
    start, limit = args.get("offset", 1), args.get("limit")
    if (not isinstance(args.get("file_path"), str) or not _integer(start) or start < 0
            or ("limit" in args and (not _integer(limit) or limit <= 0))):
        return False
    start = max(start, 1)
    try:
        replay.validate_fixture_inputs(meta["case"], meta["base_sha"], meta["head_sha"], meta["file"])
        path = (root / "review" / args["file_path"]).resolve()
        if path not in (root / "inputs/change.txt", root / "review" / meta["file"]):
            return False
        lines = path.read_text(encoding="utf-8").split("\n")[start - 1:]
    except (OSError, ValueError):
        return False
    return body == "\n".join(f"{i}\t{line}" for i, line in enumerate(lines[:limit], start))


def _defaulted(value, default):
    return value if isinstance(value, str) and value.strip() else default


def _finding(item):
    """Keep comparable identities, never copy free-text titles or fixes to reports."""
    if not isinstance(item, dict):
        return None
    strings = ("file", "title", "category")
    if not all(isinstance(item.get(k), str) and item[k].strip() for k in strings):
        return None
    if (not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_./-]*", item["file"])
            or ".." in Path(item["file"]).parts
            or item.get("severity") not in ("P0", "P1", "P2", "P3")
            or not _integer(item.get("line")) or item["line"] < 1
            or not _integer(item.get("confidence")) or item["confidence"] not in (0, 25, 50, 75, 100)
            or item.get("owner") not in ("review-fixer", "downstream-resolver", "human", "release")
            or item.get("autofix_class") not in ("safe_auto", "gated_auto", "manual", "advisory")
            or not isinstance(item.get("pre_existing"), bool)
            or not isinstance(item.get("requires_verification"), bool)
            or not isinstance(item.get("suggested_fix"), (str, type(None)))):
        return None
    # Step 6 defers vocabulary and scope checks to the ledger. Preserve a
    # non-slug rule as a digest instead of copying arbitrary prose to reports.
    rule = _defaulted(item.get("rule"), "unclassified")
    scope = _defaulted(item.get("scope"), "unscoped")
    if not re.fullmatch(r"[a-zA-Z0-9_./-]+", rule):
        rule = "sha256:" + digest(rule.encode())
    return {"file": item["file"], "line": item["line"], "rule": rule,
            "severity": item["severity"], "scope_sha256": digest(scope.encode()),
            "category_sha256": digest(item["category"].encode()),
            "title_sha256": digest(item["title"].encode())}


def _legacy(summary, reviewer):
    """Accept explicit line-anchored production records, never infer zero from prose."""
    expected = None
    if reviewer in FOOTERS:
        body, _, last = summary.rpartition("\n")
        footer = re.fullmatch(FOOTERS[reviewer], last)
        if footer:
            expected = tuple(map(int, footer.groups()))
            if reviewer == "pr-test-analyzer" and expected[3] > expected[4]:
                return None
            summary = body.rstrip("\n")
            if not summary:
                return [] if sum(expected[:3]) == 0 else None
    pattern = re.compile(
        r"\*\*\[(P[0123])\] ([a-zA-Z0-9_-]+) — ([a-zA-Z0-9_./-]+):([1-9][0-9]{0,8})\*\*\n"
        r"Finding: (\S[^\n]*)(?:\nFix: \S[^\n]*)?"
    )
    records = []
    for block in re.split(r"\n{2,}", summary):
        match = pattern.fullmatch(block)
        if not match:
            return None
        severity, category, path, line, title = match.groups()
        if LEGACY[reviewer] and category != LEGACY[reviewer]:
            return None
        finding = _finding({**LEGACY_DEFAULTS, "severity": severity, "category": category,
                            "file": path, "line": int(line), "title": title})
        if finding is None:
            return None
        records.append(finding)
    if expected is not None:
        if sum(expected[:3]) != len(records):
            return None
        # Only the test analyzer groups its records by severity.
        if reviewer == "pr-test-analyzer":
            counts = tuple(sum(r["severity"] == level for r in records) for level in ("P1", "P2", "P3"))
            if counts != expected[:3]:
                return None
    return records


def _unique_keys(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError("duplicate return field")
    return result


def _invalid_number(_value):
    raise ValueError("non-JSON numeric constant")


def strict_json(text):
    return json.loads(text, object_pairs_hook=_unique_keys, parse_constant=_invalid_number)


def observed_findings(event, name, root, stage=None):
    if event.get("summary_is_report") is not True:
        return None
    summary = event.get("summary")
    if not isinstance(summary, str):
        return None
    bare = name.rsplit(":", 1)[-1]
    summary = summary.strip()
    if name == PATTERN_AGENT and summary == PATTERN_ZERO:
        # Older runs used the unmodified persona. Never reinterpret their prose.
        staged = (stage or root.parent) / PATTERN_FILE
        source = replay.ROOT / "plugins" / PATTERN_FILE
        if (staged.is_file() and not staged.is_symlink()
                and staged.read_bytes() == source.read_bytes() + PATTERN_INSTRUCTION):
            return []
        return None
    block = re.fullmatch(r"```(?:json)?[ \t]*\r?\n(.*?)\r?\n```", summary, flags=re.S)
    try:
        result = strict_json(block[1] if block else summary)
    except ValueError:
        return _legacy(summary, bare) if bare in LEGACY and not block else None
    if (not isinstance(result, dict)
            or result.get("reviewer") not in (bare, bare.removesuffix("-reviewer"))
            or not isinstance(result.get("findings"), list)
            or result.get("residual_risks") != [] or result.get("testing_gaps") != []):
        return None
    findings = [_finding(item) for item in result["findings"]]
    return findings if None not in findings else None


def _head_blob(root, meta):
    """The one-file fixture reviews the head. Its base is only the diff parent."""
    def git(*args):
        return subprocess.check_output(["git", "--git-dir=.git", *args], cwd=root / "review",
                                       env=replay.isolated_git_env(), stderr=subprocess.DEVNULL)

    base, head, name = meta["base_sha"], meta["head_sha"], meta["file"]
    replay.validate_fixture_inputs(meta["case"], base, head, name)
    if git("rev-list", "-1", "--parents", "HEAD") != f"{head} {base}\n".encode():
        return None
    if digest(git("diff", "--no-ext-diff", "--no-textconv", base, head, "--")) != meta["diff_sha256"]:
        return None
    # Read the committed regular blob by object ID, never a model-provided
    # path, the mutable checkout or the longer of the two revisions.
    entry = re.fullmatch(rb"100(?:644|755) blob ([a-f0-9]{40})\t([^\0]+)\0",
                         git("ls-tree", "-rz", head))
    if not entry or entry[2] != name.encode():
        return None
    return git("cat-file", "blob", entry[1].decode())


def _head_lines(root, meta):
    data = _head_blob(root, meta)
    if data is None:
        return None
    return data.count(b"\n") + int(bool(data) and not data.endswith(b"\n"))


def anchored_returns(root, meta, returns):
    """Check the projection even on an all-zero run. Empty files have zero lines."""
    try:
        limit = _head_lines(root, meta)
    except (OSError, ValueError, subprocess.CalledProcessError):
        limit = None
    if limit is None:
        return False, dict.fromkeys(returns)
    return True, {name: records if not records or all(
        item["file"] == meta["file"] and 1 <= item["line"] <= limit for item in records
    ) else None for name, records in returns.items()}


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
            and _integer(row.get("reviewer_tool_errors")) and row["reviewer_tool_errors"] >= 0
            and row.get("unresolved_reviewer_tools") == []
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
