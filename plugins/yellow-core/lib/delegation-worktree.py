"""Local delegation worktrees. See references/delegation-worktree.md.

Run with python3 -I from the caller. Paths in a brief or worker response are
never workspace handles. Only the host supplies the private state directory.
"""

import fcntl
import json
import os
import re
import secrets
import stat
import sys
import tempfile
from pathlib import Path

# Isolated Python omits the script directory. Load only the bundled package
# beside this entry point, never Python modules from the caller's checkout.
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from delegation.inspection import (
    admin_state,
    caller_status,
    changed_file,
    collect,
    lock_reason,
    ownership,
    parents,
    pristine,
)
from delegation.plumbing import (
    FAILURES,
    FILE_LIMIT,
    RECORD_VERSION,
    TREE_LIMIT,
    Refusal,
    checkout_identity,
    digest,
    encode,
    git,
    identifier,
    ignored,
    index_entries,
    inode,
    location,
    parent_of,
    regular,
    require,
    tree_entries,
)
from delegation.selection import (
    baseline_files,
    check_baseline_ignores,
    check_collisions,
    materialize,
    object_store,
    overlay,
    preview,
    recheck,
)


def save_record(path, record):
    data = encode({"record": record, "checksum": identifier(record)})
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        tmp.write(data)
        tmp.flush()
        os.fsync(tmp.fileno())
    os.replace(tmp.name, path)
    fd = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def load_record(path):
    payload = json.loads(regular(path, 8 * FILE_LIMIT)[1], object_pairs_hook=unique_fields)
    record = payload["record"]
    require(
        isinstance(record, dict) and identifier(record) == payload["checksum"], "invalid-recovery"
    )
    require(
        isinstance(record.get("snapshot"), dict)
        and record["snapshot"].get("version") == RECORD_VERSION,
        "unsupported-recovery",
    )
    return record


def private_directory(path):
    info = path.lstat()
    require(
        stat.S_ISDIR(info.st_mode)
        and info.st_uid == os.getuid()
        and info.st_mode & 0o077 == 0
        and path.resolve(strict=True) == path,
        "unsafe-state",
    )


def input_snapshot(shown, task, files, expected, tree):
    inputs = []
    for row in shown["files"]:
        info = {key: row[key] for key in ("path", "source", "head", "selected")}
        for version in ("staged", "working"):
            info[version] = {key: row[version][key] for key in ("mode", "sha256")}
        inputs.append(info)
    return {
        "version": RECORD_VERSION,
        "task": task,
        "inputId": expected,
        "base": shown["base"],
        "files": files,
        "inputs": inputs,
        "baselineTree": tree,
        "nonce": secrets.token_hex(16),
    }


def create(root, directory, task, files, expected):
    shown, selected = recheck(root, task, files, expected)
    base = shown["base"]
    work = directory / "worktree"
    recovery = directory / "recovery.json"
    with tempfile.TemporaryDirectory(dir=directory.parent) as scratch:
        draft = Path(scratch)
        (draft / "objects").mkdir()
        tree = overlay(root, draft, base["head"], selected)
        entries, content = baseline_files(root, object_store(root, draft), tree)
        # Existing case-distinct fixtures are valid where the destination
        # can represent them. New or selected aliases are always rejected.
        (draft / "CaseProbe").touch(exist_ok=False)
        if (draft / "caseprobe").exists():
            check_collisions(entries, ())
        check_baseline_ignores(root, draft, content, selected)
        recheck(root, task, files, expected)
        directory.mkdir(mode=0o700)
        (draft / "objects").rename(directory / "objects")

    snapshot = input_snapshot(shown, task, files, expected, tree)
    record = {"snapshot": snapshot, "phase": "preparing"}
    save_record(recovery, record)
    git(
        root,
        "worktree",
        "add",
        "--detach",
        "--no-checkout",
        "--lock",
        "--reason",
        lock_reason(record),
        "--",
        str(work),
        base["head"],
    )
    record["owner"] = ownership(root, work, record)
    git(work, "read-tree", base["head"])
    materialize(work, content)
    pristine(work, entries)
    require(not ignored(work, list(selected)), "ignored-at-baseline")
    recheck(root, task, files, expected)
    require(ownership(root, work, record) == record["owner"], "ownership-mismatch")
    record["admin"] = admin_state(location(work)[1], base["head"])
    record["phase"] = "ready"
    save_record(recovery, record)
    return record


def restore_lock(root, work, record, failure):
    try:
        git(root, "worktree", "lock", "--reason", lock_reason(record), "--", str(work))
    except FAILURES:
        raise Refusal("relock-failed") from failure


def deregister(root, work, admin, record, index_hash):
    # Keep the registration recoverable if an index or Git operation raced
    # the unlock. Only re-lock our own still-absent worktree.
    def still_owned():
        return (
            not os.path.lexists(work)
            and inode(admin) == record["owner"][1]
            and regular(admin / "gitdir")[1] == os.fsencode(work / ".git") + b"\n"
        )

    def unchanged():
        require(still_owned(), "ownership-mismatch")
        require(
            admin_state(admin, record["snapshot"]["base"]["head"]) == record["admin"]
            and digest(regular(admin / "index", TREE_LIMIT)[1]) == index_hash,
            "worker-busy",
        )

    unchanged()
    require(
        regular(admin / "locked")[1].rstrip(b"\n") == lock_reason(record).encode(),
        "ownership-mismatch",
    )
    try:
        git(root, "worktree", "unlock", "--", str(work))
        unchanged()
        git(root, "worktree", "remove", "--", str(work))
    except FAILURES as failure:
        if admin.is_dir() and still_owned() and not os.path.lexists(admin / "locked"):
            restore_lock(root, work, record, failure)
        raise
    require(not os.path.lexists(admin), "ownership-mismatch")


def cleanup(root, directory, record):
    """Retire just this registration. Never force, prune, reset or git clean."""
    work = directory / "worktree"
    retiring = directory / "retiring"
    recovery = directory / "recovery.json"
    snapshot = record["snapshot"]
    env = object_store(root, directory)
    entries = tree_entries(root, snapshot["baselineTree"], env=env)
    _, admin = location(work)
    require(not os.path.lexists(retiring), "ownership-mismatch")
    require(admin_state(admin, snapshot["base"]["head"]) == record["admin"], "worker-busy")
    index_hash = digest(regular(admin / "index", TREE_LIMIT)[1])
    require(index_entries(work) == tree_entries(root, snapshot["base"]["head"]), "worker-index")
    pristine(work, entries)
    require(caller_status(root, snapshot) == "unchanged", "stale-input")
    require(ownership(root, work, record) == record["owner"], "ownership-mismatch")

    # The selected baseline is intentionally dirty against HEAD. Move the
    # verified tree aside while locked. Git can now deregister the absent
    # path without --force. If interrupted, keep the record and remaining
    # files at their known paths for inspection.
    record["phase"] = "retiring"
    save_record(recovery, record)
    work.rename(retiring)
    require(
        inode(retiring) == record["owner"][0] and inode(admin) == record["owner"][1],
        "ownership-mismatch",
    )
    pristine(retiring, entries)
    deregister(root, work, admin, record, index_hash)

    # A last write during deregistration must survive too. Do not recursively
    # remove directories or follow a replacement of the quarantined tree.
    require(inode(retiring) == record["owner"][0], "ownership-mismatch")
    pristine(retiring, entries)
    require(
        regular(retiring / ".git")[1] == os.fsencode(f"gitdir: {admin}\n"), "ownership-mismatch"
    )
    for name, entry in entries.items():
        with parent_of(retiring, name) as (parent, leaf):
            require(changed_file(parent, leaf, entry) is None, "worker-changes")
            os.unlink(leaf, dir_fd=parent)
    (retiring / ".git").unlink()
    for path in sorted(parents(entries), reverse=True):
        with parent_of(retiring, str(path)) as (parent, leaf):
            os.rmdir(leaf, dir_fd=parent)
    retiring.rmdir()
    record["phase"] = "cleaned"
    save_record(recovery, record)


def validate_location(root, state, req):
    common, _ = location(root)
    require(
        root not in state.parents
        and root != state
        and common not in state.parents
        and common != state,
        "unsafe-state",
    )
    expected = req["inputId"]
    require(
        isinstance(expected, str) and re.fullmatch("[0-9a-f]{64}", expected), "invalid-input-id"
    )
    return expected


def verify_request(root, record, task, req, expected):
    snapshot = record["snapshot"]
    require(
        task == snapshot["task"]
        and expected == snapshot["inputId"]
        and encode(req.get("files", snapshot["files"])) == encode(snapshot["files"]),
        "task-collision",
    )
    # The caller may have moved to a branch without commits. Its status reports
    # that drift, so only the checkout itself has to match here.
    require(
        all(snapshot["base"][key] == value for key, value in checkout_identity(root).items()),
        "caller-mismatch",
    )
    return snapshot


def lifecycle(root, state, task, req, action):
    expected = validate_location(root, state, req)
    directory = state / task
    recovery = directory / "recovery.json"
    work = directory / "worktree"
    created = False
    if action == "capture" and not os.path.lexists(directory):
        record = create(root, directory, task, req["files"], expected)
        created = True
    else:
        private_directory(directory)
        record = load_record(recovery)
    snapshot = verify_request(root, record, task, req, expected)
    cleaned = {"status": "cleaned", "recovery": str(recovery)}
    if record["phase"] == "cleaned":
        require(action == "cleanup", "already-cleaned")
        require(
            not os.path.lexists(work) and not os.path.lexists(directory / "retiring"),
            "ownership-mismatch",
        )
        return cleaned
    require(record["phase"] == "ready", "incomplete-workspace")
    require(ownership(root, work, record) == record["owner"], "ownership-mismatch")
    response = {
        "inputId": expected,
        "base": snapshot["base"],
        "baselineTree": snapshot["baselineTree"],
        "worktree": str(work),
        "recovery": str(recovery),
    }
    if action == "cleanup":
        cleanup(root, directory, record)
        return cleaned
    if action == "collect":
        return {**response, "status": "collected", **collect(root, directory, record)}
    return {
        **response,
        "status": "captured" if created else "resumed",
        "caller": caller_status(root, snapshot),
    }


def unique_fields(pairs):
    fields = dict(pairs)
    require(len(pairs) == len(fields), "invalid-request")
    return fields


def read_request():
    raw = sys.stdin.buffer.read(FILE_LIMIT + 1)
    require(len(raw) <= FILE_LIMIT, "invalid-request")
    req = json.loads(raw, object_pairs_hook=unique_fields)
    require(isinstance(req, dict), "invalid-request")
    task_id = req.get("taskId")
    require(isinstance(task_id, str) and task_id.strip() and len(task_id) <= 1024, "invalid-task")
    task = digest(task_id.encode())
    return req, task


def run_locked(root, task, req, action):
    state = Path(sys.argv[2])
    private_directory(state)
    require(
        not any(os.path.lexists(parent / ".git") for parent in [state, *state.parents]),
        "unsafe-state",
    )
    directory = state / task
    fd = os.open(state, os.O_RDONLY | os.O_NOFOLLOW | os.O_DIRECTORY)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return lifecycle(root, state, task, req, action)
    except FAILURES as exc:
        result = blocked_result(exc)
        if directory.is_dir() and not directory.is_symlink():
            result["recovery"] = str(directory / "recovery.json")
            name = "retiring" if os.path.lexists(directory / "retiring") else "worktree"
            result["worktree"] = str(directory / name)
        return result
    finally:
        os.close(fd)


def main():
    os.umask(0o077)
    require(len(sys.argv) >= 2, "usage")
    action = sys.argv[1]
    req, task = read_request()
    root = Path.cwd()
    if action == "preview":
        require(len(sys.argv) == 2 and set(req) == {"taskId", "files"}, "invalid-request")
        if req["files"] is None:
            return {"status": "cancelled"}
        return preview(root, task, req["files"])[0]
    require(action in ("capture", "resume", "collect", "cleanup") and len(sys.argv) == 3, "usage")
    keys = {"taskId", "inputId", "files"} if action == "capture" else {"taskId", "inputId"}
    require(set(req) == keys, "invalid-request")
    return run_locked(root, task, req, action)


def blocked_result(exc):
    reason = str(exc) if isinstance(exc, Refusal) else "unreadable"
    if isinstance(exc, BlockingIOError):
        reason = "busy"
    result = {"status": "blocked", "reason": reason}
    if reason == "relock-failed":
        result["cause"] = blocked_result(exc.__cause__)["reason"]
    return result


if __name__ == "__main__":
    try:
        response = main()
    except FAILURES as exc:
        response = blocked_result(exc)
    print(json.dumps(response))
    if response["status"] == "blocked":
        sys.exit(1)
