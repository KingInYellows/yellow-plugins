"""Verify workspace ownership, compare worker bytes and publish candidate patches."""

import os
import stat
import subprocess
import tempfile
from pathlib import Path

from .plumbing import (
    MODES,
    POLICY_FILES,
    SECRET,
    TREE_LIMIT,
    Refusal,
    blob_id,
    blob_version,
    digest,
    disk_version,
    git,
    identifier,
    ignored,
    index_entries,
    inode,
    location,
    parent_of,
    path_check,
    regular,
    require,
    revision,
    text_check,
    tree_entries,
)
from .selection import (
    baseline_ignored,
    check_collisions,
    object_store,
    overlay,
    recheck,
)

# Test and lint tools write a "*" ignore file in these on every run.
TOOL_CACHES = {".mypy_cache", ".pytest_cache", ".ruff_cache"}


def lock_reason(record):
    return "yellow-delegation-" + identifier(record["snapshot"])


def ownership(root, work, record):
    common, admin = location(work)
    require(
        common == location(root)[0]
        and admin.parent == common / "worktrees"
        and regular(work / ".git")[1] == os.fsencode(f"gitdir: {admin}\n")
        and regular(admin / "gitdir")[1] == os.fsencode(work / ".git") + b"\n"
        and regular(admin / "locked")[1].rstrip(b"\n") == lock_reason(record).encode(),
        "ownership-mismatch",
    )
    require(revision(work) == (record["snapshot"]["base"]["head"], None), "worker-head-moved")
    return [inode(work), inode(admin)]


def working_paths(work, expected_dirs):
    def fail(_error):
        raise Refusal("unreadable-worker")

    for parent, dirs, files in os.walk(work, onerror=fail):
        directory = Path(parent)
        if directory == work:
            files.remove(".git")
        require(".git" not in files + dirs, "nested-repository")
        for part in dirs.copy():
            if (directory / part).is_symlink():
                dirs.remove(part)
                files.append(part)
            elif expected_dirs is not None:
                require((directory / part).relative_to(work) in expected_dirs, "worker-changes")
        for part in files:
            yield (directory / part).relative_to(work).as_posix()


def changed_file(parent, leaf, entry):
    mode, blob = entry
    if mode == "120000":
        require(
            stat.S_ISLNK(os.stat(leaf, dir_fd=parent, follow_symlinks=False).st_mode)
            and blob_id(os.fsencode(os.readlink(leaf, dir_fd=parent)), blob) == blob,
            "changed-symlink",
        )
        return None
    current = regular(leaf, TREE_LIMIT, parent=parent)
    if current[0] != mode or blob_id(current[1], blob) != blob:
        return current
    return None


def tool_caches(work, untracked, entries):
    """Find untracked cache directories that a known tool marked as ignored."""
    found = set()
    for name in untracked:
        path = Path(name)
        directory = path.parent
        if path.name != ".gitignore" or directory.name not in TOOL_CACHES:
            continue
        if directory in parents(entries):
            continue
        rules = regular(work / path)[1].splitlines()
        if [rule for rule in rules if rule and not rule.startswith(b"#")] == [b"*"]:
            found.update(other for other in untracked if directory in Path(other).parents)
    return found


def worker_exclusions(work, untracked, entries):
    caches = tool_caches(work, untracked, entries)
    return caches | policy_exclusions(work, untracked - caches, entries)


def policy_exclusions(work, untracked, entries):
    policies = {name for name in untracked if Path(name).name.lower() in POLICY_FILES}
    if not policies:
        return ignored(work, untracked)

    # New ignore files can hide themselves and other edits. Only permit them
    # under entire directories already excluded by the original rules.
    directories = {str(Path(name).parent) + "/" for name in policies}
    require("./" not in directories, "unsupported-policy-file")
    rules = {
        name: (mode, git(work, "cat-file", "blob", blob))
        for name, (mode, blob) in entries.items()
        if Path(name).name.lower() == ".gitignore" and mode in MODES
    }
    with tempfile.TemporaryDirectory(dir=work.parent) as draft:
        excluded = baseline_ignored(work, Path(draft), rules, untracked | directories)
    require((directories | policies) <= excluded, "unsupported-policy-file")
    return untracked & excluded


def include_new_files(work, untracked, entries, include):
    excluded = worker_exclusions(work, untracked, entries)
    for name in untracked - excluded:
        path_check(name)
        include(name, disk_version(work, name))
    return excluded


def worker_changes(work, entries, *, strict=False):
    """Compare raw bytes, even when Git would trust cached times or index flags."""
    paths = set(working_paths(work, parents(entries) if strict else None))
    require(not strict or paths == entries.keys(), "worker-changes")
    changes = {}
    size = 0

    def include(name, version):
        nonlocal size
        require(version is not None, "worker-changed")
        text_check(version[1])
        size += len(version[1])
        require(size <= TREE_LIMIT, "worker-delta-too-large")
        changes[name] = version

    for name in entries.keys() - paths:
        require(entries[name][0] in MODES, "changed-symlink")
        changes[name] = None
    for name in paths & entries.keys():
        with parent_of(work, name) as (parent, leaf):
            version = changed_file(parent, leaf, entries[name])
        if version is not None:
            include(name, version)
    for name in changes:
        path_check(name)
    excluded = include_new_files(work, paths - entries.keys(), entries, include)
    return changes, excluded


def check_other_paths(root, snapshot, other):
    head = tree_entries(root, snapshot["base"]["head"], *other)
    if head != index_entries(root, *other) or ignored(root, other):
        return "collision"
    for name in other:
        if disk_version(root, name) != blob_version(root, head.get(name)):
            return "collision"
    return "unchanged"


def caller_status(root, snapshot, paths=()):
    try:
        _, selected = recheck(root, snapshot["task"], snapshot["files"], snapshot["inputId"])
        if any(disk_version(root, name) != selected[name] for name in set(paths) & selected.keys()):
            return "collision"
        other = set(paths) - selected.keys()
        if other:
            return check_other_paths(root, snapshot, other)
        return "unchanged"
    except (Refusal, OSError, ValueError, subprocess.TimeoutExpired):
        return "changed-or-unreadable"


def stayed_at(name, data, head):
    """Tell whether a HEAD log or ORIG_HEAD only ever names the pinned commit."""
    if name == "ORIG_HEAD":
        return data.strip() == head.encode()
    pinned = {head.encode(), b"0" * len(head)}
    return name == "logs/HEAD" and all(
        set(row.split(b" ", 2)[:2]) <= pinned for row in data.splitlines()
    )


def admin_state(admin, head):
    # Index stat-cache refreshes are benign. Compare actual index entries
    # separately. A reset to the pinned commit is benign too. Preserve other
    # Git state, including reflog history that names any other commit.
    rows = {}
    for path in admin.rglob("*"):
        name = str(path.relative_to(admin))
        require(not path.is_symlink() and not name.endswith(".lock"), "worker-busy")
        if name in ("index", "locked"):
            continue
        data = None if path.is_dir() else regular(path)[1]
        if data is None or not stayed_at(name, data, head):
            rows[name] = None if data is None else digest(data)
    return identifier(rows)


def verify_index(work, head, entries, candidate):
    staged = index_entries(work)
    # An index-only version would be lost in a diff of final working bytes.
    for name in staged.keys() | head.keys():
        if staged.get(name) not in (head.get(name), entries.get(name), candidate.get(name)):
            raise Refusal("ambiguous-worker-index")


def pristine(work, entries):
    changes, excluded = worker_changes(work, entries, strict=True)
    require(not changes and not excluded, "worker-changes")


def parents(entries):
    return {p for name in entries for p in Path(name).parents if p != Path(".")}


def finish_publication(path, patch):
    # SIGKILL between link and close leaves a second name. Retire only our
    # candidate-specific temporary name for exactly the already-published bytes.
    published = path.lstat()
    if published.st_nlink == 2:
        for pending in path.parent.glob(f".{path.name}.pending-*"):
            if os.path.samestat(published, pending.lstat()):
                require(regular(path, len(patch), links=2)[1] == patch, "artifact-collision")
                pending.unlink()
                break
    require(regular(path, len(patch))[1] == patch, "artifact-collision")


def publish_patch(path, patch):
    # A kill must not leave half a patch under a valid candidate identity.
    # Publish without replacing an existing file, including a dangling link.
    if os.path.lexists(path):
        finish_publication(path, patch)
        return
    with tempfile.NamedTemporaryFile(dir=path.parent, prefix=f".{path.name}.pending-") as output:
        output.write(patch)
        output.flush()
        os.fsync(output.fileno())
        os.link(output.name, path)


def worker_patch(work, tree, candidate, env):
    # Read pinned attributes, never the caller's dirty .gitattributes.
    return git(
        work,
        "diff",
        "--binary",
        "--full-index",
        "--no-ext-diff",
        "--text",
        "--no-textconv",
        "--no-renames",
        "--no-color",
        "--src-prefix=a/",
        "--dst-prefix=b/",
        "--no-relative",
        "--diff-algorithm=myers",
        "--unified=3",
        "--inter-hunk-context=0",
        "--indent-heuristic",
        "--output-indicator-new=+",
        "--output-indicator-old=-",
        "--output-indicator-context= ",
        "-O/dev/null",
        tree,
        candidate,
        "--",
        env=env,
    )


def collect(root, directory, record):
    work = directory / "worktree"
    snapshot = record["snapshot"]
    tree = snapshot["baselineTree"]
    env = object_store(root, directory)
    entries = tree_entries(root, tree, env=env)
    admin = location(work)[1]
    require(admin_state(admin, snapshot["base"]["head"]) == record["admin"], "worker-busy")
    changes, excluded = worker_changes(work, entries)
    # Existing case-distinct pairs already fit this filesystem. Only a new
    # spelling can introduce a collision with the selected baseline.
    check_collisions(changes.keys() - entries.keys(), entries)
    for name in changes.keys() & entries.keys():
        text_check(blob_version(root, entries[name], env=env)[1])
    candidate = overlay(root, directory, tree, changes)
    head = tree_entries(root, snapshot["base"]["head"])
    candidate_entries = tree_entries(root, candidate, env=env)
    verify_index(work, head, entries, candidate_entries)
    patch = worker_patch(work, tree, candidate, env)
    require(bool(patch) == bool(changes) == (tree != candidate), "inconsistent-patch")
    require(not SECRET.search(patch), "sensitive-content")
    require(worker_changes(work, entries) == (changes, excluded), "worker-changed")
    require(ownership(root, work, record) == record["owner"], "ownership-mismatch")
    verify_index(work, head, entries, candidate_entries)
    require(admin_state(admin, snapshot["base"]["head"]) == record["admin"], "worker-busy")
    patch_id = digest(patch)
    candidate_id = identifier([snapshot["inputId"], tree, candidate, patch_id])
    path = directory / (candidate_id + ".patch")
    publish_patch(path, patch)
    return {
        "candidateTree": candidate,
        "candidateId": candidate_id,
        "changedPaths": sorted(changes),
        "ignoredCount": len(excluded),
        "patch": str(path),
        "patchSha256": patch_id,
        "caller": caller_status(root, snapshot, changes),
    }
