"""Preview selected edits and prepare private Git trees."""

import difflib
import os
import re
import tempfile
import unicodedata
from pathlib import Path

from .plumbing import (
    MODES,
    TREE_LIMIT,
    blob_id,
    blob_version,
    caller_base,
    check_committed,
    digest,
    disk_version,
    git,
    identifier,
    ignored,
    index_entries,
    inode,
    line,
    location,
    oid,
    path_check,
    require,
    text_check,
    tree_entries,
)


def describe(version):
    if version is None:
        return {"mode": None, "sha256": None}
    mode, data = version
    return {"mode": mode, "sha256": digest(data)}


def hunks(name, version, start, end):
    before = start[1].splitlines(keepends=True) if start else []
    after = end[1].splitlines(keepends=True) if end else []
    if start == end:
        return []
    # Bound SequenceMatcher's quadratic case on files of repeated lines.
    require(len(before) * len(after) <= 25_000_000, "diff-too-large")
    pair = identifier([name, version, describe(start), describe(end)])
    matcher = difflib.SequenceMatcher(None, before, after, autojunk=False)
    chunks = []
    for tag, a, b, c, d in matcher.get_opcodes():
        if tag == "equal":
            continue
        chunks.append(
            {
                "id": identifier([pair, a, b, c, d]),
                "start": a,
                "end": b,
                "removed": b"".join(before[a:b]).decode(),
                "added": b"".join(after[c:d]).decode(),
            }
        )
    return chunks


def select_hunks(original, target, options, picks, *, combine):
    wanted = set(picks)
    chosen = [h for h in options if h["id"] in wanted]
    require(len(chosen) == len(wanted), "stale-hunk")
    if not combine and len(wanted) == len(options):
        return target
    require(original and target and original[0] == target[0], "unsupported-partial")
    # All coordinates refer to HEAD. Splice from the end so that inserting or
    # deleting earlier lines cannot shift a later choice. No fuzzy patching.
    return splice_hunks(original, chosen)


def splice_hunks(original, chosen):
    chosen.sort(key=lambda h: h["start"])
    lines = original[1].splitlines(keepends=True)
    boundary = len(lines) + 1
    for hunk in reversed(chosen):
        start, end = hunk["start"], hunk["end"]
        # Two insertions at one offset, or an insertion and replacement
        # starting there, also need a decision. Never guess their order.
        require(end <= boundary and start < boundary, "overlapping-hunks")
        lines[start:end] = [hunk["added"].encode()]
        boundary = start
    data = b"".join(lines)
    text_check(data)
    return original[0], data


def choose_version(source, original, staged, working):
    if original is None and staged is None:
        require(source in (None, "new"), "expected-new")
        return source
    require(source != "new", "new-file-collision")
    if not source and (original == staged or staged == working):
        return "working"
    return source


def file_preview(root, item, head, index):
    name = item["path"]
    original = blob_version(root, head.get(name))
    staged = blob_version(root, index.get(name))
    working = disk_version(root, name)
    require(original or staged or working, "missing-file")
    for version in (original, staged, working):
        if version:
            text_check(version[1])

    source = choose_version(item.get("source"), original, staged, working)

    shown = {"path": name, "source": source, "head": describe(original)}
    for key, value in (("staged", staged), ("working", working)):
        shown[key] = {**describe(value), "hunks": hunks(name, key, original, value)}

    return resolve_selection(shown, item, original, staged, working)


def hunk_options(shown, original, staged, working):
    source = shown["source"]
    target = staged if source == "staged" else working
    options = shown["staged" if source == "staged" else "working"]["hunks"]
    combine = source == "hunks"
    if combine:
        require(
            original and staged and working and original[0] == staged[0] == working[0],
            "unsupported-partial",
        )
        options = shown["staged"]["hunks"] + shown["working"]["hunks"]
    return target, options


def needs_choice(item, options):
    return "hunks" not in item and (
        item.get("source") == "hunks" or item.get("mixed") or len(options) > 1
    )


def resolve_selection(shown, item, original, staged, working):
    source = shown["source"]
    target, options = hunk_options(shown, original, staged, working)
    picks = item.get("hunks")
    if not source or needs_choice(item, options):
        return shown, False, None
    if picks is not None:
        target = select_hunks(original, target, options, picks, combine=source == "hunks")
        # Choice prompts are local. Once resolved, expose only the chosen
        # hunks. Digests of both versions still catch drift in omitted text.
        wanted = set(picks)
        for version in ("staged", "working"):
            shown[version]["hunks"] = [h for h in shown[version]["hunks"] if h["id"] in wanted]
        shown["selectedHunks"] = picks
    shown["selected"] = describe(target)
    return shown, True, target


def path_parts(name):
    parts = name.split("/")
    for i in range(1, len(parts) + 1):
        path = "/".join(parts[:i])
        yield unicodedata.normalize("NFC", path).casefold(), (path, i == len(parts))


def check_collisions(names, existing):
    # A new file cannot silently replace a directory, its tracked ancestor,
    # or another spelling of the same path on a case-insensitive volume.
    wanted = {}
    for name in names:
        for key, part in path_parts(name):
            require(wanted.setdefault(key, part) == part, "path-collision")
    for name in existing:
        for key, part in path_parts(name):
            require(key not in wanted or wanted[key] == part, "path-collision")


def validate_item(item):
    require(
        isinstance(item, dict)
        and set(item) <= {"path", "source", "hunks", "mixed"}
        and item.get("source") in (None, "working", "staged", "new", "hunks")
        and isinstance(item.get("mixed", False), bool),
        "invalid-selection",
    )
    name = item.get("path")
    path_check(name)
    if "hunks" in item:
        validate_hunks(item["hunks"])


def validate_hunks(picks):
    require(
        isinstance(picks, list)
        and picks
        and all(isinstance(p, str) and re.fullmatch("[0-9a-f]{64}", p) for p in picks)
        and len(set(picks)) == len(picks),
        "invalid-hunks",
    )


def selection_entries(root, files, base):
    for item in files:
        validate_item(item)
    names = [item["path"] for item in files]
    require(len(names) == len(set(names)), "path-collision")
    if not names:
        return {}, {}
    tracked = git(root, "ls-tree", "-rz", "--name-only", base["head"])
    staged = git(root, "ls-files", "-z")
    check_collisions(names, (os.fsdecode(p) for p in (tracked + staged).split(b"\0") if p))
    require(not ignored(root, names), "ignored-path")
    head = tree_entries(root, base["head"], *names)
    index = index_entries(root, *names)
    return head, index


def preview(root, task, files):
    require(isinstance(files, list) and len(files) <= 128, "invalid-selection")
    base = caller_base(root)
    head, index = selection_entries(root, files, base)
    selected, rows = {}, []
    for item in files:
        row, ready, target = file_preview(root, item, head, index)
        rows.append(row)
        if ready:
            selected[item["path"]] = target
    result = {"base": base, "files": rows, "status": "needs-selection"}
    if len(selected) == len(files):
        result["status"] = "ready"
        result["inputId"] = identifier([task, files, result])
    return result, selected


def object_store(root, directory):
    # Blobs made from local edits go to private storage, never to the caller's
    # objects or refs. The linked worktree itself pins the original commit.
    objects = line(root, "rev-parse", "--path-format=absolute", "--git-path", "objects")
    require(":" not in objects and '"' not in objects, "unsupported-object-directory")
    inode(directory / "objects")
    return {
        "GIT_OBJECT_DIRECTORY": str(directory / "objects"),
        "GIT_ALTERNATE_OBJECT_DIRECTORIES": objects,
    }


def overlay(root, directory, tree, changes):
    """Create a tree with exact file bytes. No clean filters or git add -A."""
    env = object_store(root, directory)
    # A staged blob or tree might already exist in the caller's object
    # store, then become unreachable after restaging. Do not let alternates
    # satisfy writes of overlay objects. Only unchanged paths rely on HEAD.
    private = {"GIT_OBJECT_DIRECTORY": env["GIT_OBJECT_DIRECTORY"]}
    rows = bytearray()
    for name, version in changes.items():
        if version is None:
            mode, blob = "0", "0" * len(tree)
        else:
            mode, data = version
            blob = oid(line(root, "hash-object", "-w", "--stdin", data=data, env=private))
        rows.extend(f"{mode} {blob}\t{name}\0".encode())
    with tempfile.TemporaryDirectory(dir=directory) as scratch:
        env["GIT_INDEX_FILE"] = str(Path(scratch) / "index")
        git(root, "read-tree", oid(tree), env=env)
        if rows:
            git(root, "update-index", "-z", "--index-info", data=bytes(rows), env=env)
        # Unchanged entries reference the pinned alternate, which is visible
        # when reading back and validating the tree, but hidden for this write.
        private["GIT_INDEX_FILE"] = env["GIT_INDEX_FILE"]
        return oid(line(root, "write-tree", "--missing-ok", env=private))


def link_target(name, link):
    # Climb only through leading "..", where every parent is a real directory
    # in the tree. A later ".." could pass through another link.
    parent = Path(name).parent.parts
    while link.startswith("../"):
        require(parent, "unsafe-symlink")
        parent, link = parent[:-1], link[3:]
    path_check(link, change=False)
    return "/".join((*parent, link))


def baseline_files(root, env, tree):
    # Validate before registering a worktree. Use the committed bytes directly,
    # without smudge filters, checkout conversions or sparse checkout rules.
    entries = tree_entries(root, tree, env=env)
    for name, (mode, _) in entries.items():
        path_check(name, change=False)
        require(mode in MODES | {"120000"}, "unsupported-mode")
    ids = b"".join(blob.encode() + b"\n" for _, blob in entries.values())
    sizes = git(root, "cat-file", "--batch-check=%(objectsize)", data=ids, env=env)
    require(sum(int(n) for n in sizes.splitlines()) <= TREE_LIMIT, "tree-too-large")
    raw = git(root, "cat-file", "--batch", data=ids, env=env)
    content = {}
    cursor = 0
    for name, (mode, blob) in entries.items():
        end = raw.index(b"\n", cursor)
        actual, kind, size = raw[cursor:end].split()
        require(actual.decode() == blob and kind == b"blob", "missing-blob")
        cursor = end + 1 + int(size)
        data = raw[end + 1 : cursor]
        cursor += 1
        require(blob_id(data, blob) == blob, "corrupt-blob")
        if mode == "120000":
            dest = link_target(name, data.decode())
            require(dest in entries and entries[dest][0] in MODES, "unsafe-symlink")
        else:
            check_committed(data)
        content[name] = (mode, data)
    return entries, content


def materialize(work, content):
    for name, (mode, data) in content.items():
        target = work / name
        target.parent.mkdir(parents=True, exist_ok=True)
        if mode == "120000":
            target.symlink_to(data.decode())
        else:
            with target.open("xb") as output:
                output.write(data)
            if mode == "100755":
                target.chmod(0o700)


def check_baseline_ignores(root, draft, content, selected):
    if not selected:
        return
    # The caller may have an unselected change to an ignore file. Check the
    # pinned rules separately *before* registering or populating a worktree.
    require(not baseline_ignored(root, draft, content, selected), "ignored-at-baseline")


def baseline_ignored(root, draft, content, names):
    rules = draft / "rules"
    rules.mkdir()
    materialize(
        rules,
        {
            name: value
            for name, value in content.items()
            if Path(name).name.lower() == ".gitignore" and value[0] in MODES
        },
    )
    env = {"GIT_DIR": str(location(root)[1]), "GIT_WORK_TREE": str(rules)}
    return ignored(rules, names, env=env)


def recheck(root, task, files, expected):
    shown, selected = preview(root, task, files)
    require(shown["status"] == "ready", "selection-required")
    require(shown["inputId"] == expected, "stale-input")
    return shown, selected
