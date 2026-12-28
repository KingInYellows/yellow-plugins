"""Local delegation worktrees. See references/delegation-worktree.md.

Run with python3 -I from the caller. Paths in a brief or worker response are
never workspace handles. Only the host supplies the private state directory.
"""

import difflib
import fcntl
import hashlib
import json
import os
import re
import secrets
import stat
import subprocess
import sys
import tempfile
import unicodedata
from contextlib import contextmanager
from pathlib import Path


class Refusal(Exception):
    """A stable reason, never raw Git errors, file contents or user input."""


FAILURES = (
    OSError,
    KeyError,
    TypeError,
    ValueError,
    RecursionError,
    Refusal,
    subprocess.TimeoutExpired,
)


def require(condition, reason):
    if not condition:
        raise Refusal(reason)


def encode(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":")).encode()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def identifier(value):
    return digest(encode(value))


def git(root, *args, data=b"", env=None, allowed=(0,)):
    # Do not inherit a hook's GIT_DIR, alternate index, config injections or
    # replace refs. No process may fetch missing objects or refresh caller stats.
    settings = {
        "PATH": os.pathsep.join(p for p in os.get_exec_path() if os.path.isabs(p)),
        "HOME": os.environ.get("HOME", "/"),
        "LC_ALL": "C",
        "GIT_OPTIONAL_LOCKS": "0",
        "GIT_NO_REPLACE_OBJECTS": "1",
        "GIT_NO_LAZY_FETCH": "1",
        "GIT_ALLOW_PROTOCOL": "",
        "GIT_TERMINAL_PROMPT": "0",
        # Honor personal ignore rules without reporting task paths and
        # object names to a globally configured trace sink.
        "GIT_TRACE2_EVENT": "0",
        "GIT_TRACE2_PERF": "0",
        "GIT_TRACE2": "0",
    }
    if "XDG_CONFIG_HOME" in os.environ:
        settings["XDG_CONFIG_HOME"] = os.environ["XDG_CONFIG_HOME"]
    options = (
        "core.hooksPath=/dev/null",
        "core.fsmonitor=false",
        "core.splitIndex=false",
        "core.sparseCheckout=false",
        "submodule.recurse=false",
        "gc.auto=0",
        "maintenance.auto=false",
        "worktree.useRelativePaths=false",
        "core.quotePath=true",
    )
    if args[0] in ("ls-tree", "ls-files", "diff"):
        settings["GIT_LITERAL_PATHSPECS"] = "1"
    command = ["git", *(arg for opt in options for arg in ("-c", opt)), *args]
    result = subprocess.run(
        command,
        cwd=root,
        env={**settings, **(env or {})},
        input=data,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        timeout=60,
    )
    require(result.returncode in allowed, "git-" + args[0].lstrip("-") + "-failed")
    return result.stdout


def line(root, *args, **kwargs):
    return git(root, *args, **kwargs).decode().removesuffix("\n")


def oid(value):
    require(
        isinstance(value, str) and re.fullmatch(r"[a-f0-9]{40}(?:[a-f0-9]{24})?", value),
        "invalid-object",
    )
    return value


def inode(path):
    info = path.lstat()
    require(stat.S_ISDIR(info.st_mode), "unsafe-directory")
    return [info.st_dev, info.st_ino]


def location(root):
    top = line(root, "rev-parse", "--show-toplevel")
    require(top == str(root), "run-at-worktree-root")
    common = Path(line(root, "rev-parse", "--path-format=absolute", "--git-common-dir"))
    admin = Path(line(root, "rev-parse", "--absolute-git-dir"))
    return common.resolve(strict=True), admin.resolve(strict=True)


def revision(root):
    head = line(root, "rev-parse", "--verify", "--quiet", "HEAD^{commit}", allowed=(0, 1))
    require(head, "missing-head")
    oid(head)
    branch = line(root, "symbolic-ref", "-q", "HEAD", allowed=(0, 1))
    require(not SECRET.search(branch.encode()), "sensitive-branch")
    return head, branch or None


def caller_base(root):
    common, admin = location(root)
    head, branch = revision(root)
    # Use the same canonical path hashes as session-handoff plus a binding
    # to these directory instances, including the worktree's own Git directory.
    return {
        "repositoryId": "sha256:" + digest(os.fsencode(common)),
        "worktreeId": "sha256:" + digest(os.fsencode(root)),
        "instance": identifier([inode(p) for p in (common, admin, root)]),
        "head": head,
        "branch": branch,
    }


RECORD_VERSION = 1
FILE_LIMIT = 1024 * 1024
TREE_LIMIT = 128 * FILE_LIMIT
MODES = {"100644", "100755"}
POLICY_FILES = {".gitignore", ".gitattributes", ".gitmodules"}
PRIVATE = re.compile(
    r"(?i)(?:\.env(?:rc|[.-].*)?|\.netrc|\.npmrc|\.pypirc|\.git-credentials|\.ssh|"
    r"\.aws|\.gnupg|id_(?:rsa|dsa|ecdsa|ed25519).*|.*\.(?:pem|key|p12|pfx|kdbx)|"
    r"(?:secrets?|credentials?)(?:\..*)?)"
)
STORE_NAME = re.compile(
    r"(?i)(?:^|/)(?:.*\.env|\.docker/config\.json|auth\.json|"
    r"(?:(?:access[_.-]?)?tokens?|passwords?|passwds?|service[_.-]?account|"
    r"application_default_credentials)(?:\.(?:txt|json|ya?ml|ini|toml|conf|csv))?)$"
)
SECRET = re.compile(
    rb"(?i)-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:gh[pousr]_|github_pat_|sk[-_]|"
    rb"rk_live_|xox[baprsu]-|hf_|pypi-|npm_|dckr_pat_|tvly-|pplx-|sgp_|AIza|ya29\.)"
    rb"[a-z0-9_.-]{12,}|(?:AKIA|ASIA|ABIA|ACCA)[A-Z0-9]{16}|"
    rb"eyJ[\w-]{8,}\.eyJ[\w-]{8,}\.[\w-]{8,}|://[^\s/:]+:[^\s/@]+@|"
    rb"\b(?:bearer|basic)\s+[\w+/=.-]{8,}|"
    rb"""(?:password|passwd|token|api[_-]?key|secret|credential|access[_-]?key|"""
    rb"""authorization)["']?\s*[:=]\s*["']?[^\s"',;}]+"""
)


# Pinned history is a trusted input. Also reject key blocks and files that
# look like literal credential stores. Apply the broader screen above to
# every pending input version and both sides of any worker change.
KEY_BLOCK = re.compile(rb"(?m)^-----BEGIN [A-Z ]*PRIVATE KEY-----\s+[A-Za-z0-9/+]{32,}")
SETTING = re.compile(
    rb"""(?im)^[ \t]*(?:export[ \t]+)?["']?(?:[a-z0-9]+[_.-])*(?:api[_-]?key|"""
    rb"""secret|password|token|private[_-]?key)["']?[ \t]*[:=][ \t]*"""
    rb"""["']?[A-Za-z0-9+/_-][A-Za-z0-9.+/_=-]{7,}["']?[,;]?[ \t]*\r?$"""
)


def check_committed(data):
    require(not KEY_BLOCK.search(data), "sensitive-content")
    if SETTING.search(data):
        # Distinguish configuration from code that uses credential variables.
        rows = (row.strip() for row in data.splitlines())
        is_config = all(
            not row
            or row.startswith((b"#", b";", b"[", b"{", b"}"))
            or re.match(rb"""(?:export\s+)?["']?[\w.-]+["']?\s*[:=]""", row)
            for row in rows
        )
        require(not is_config, "sensitive-content")
    if b"\n" not in data.rstrip(b"\r\n") and len(data) <= 4096:
        require(not SECRET.fullmatch(data.strip()), "sensitive-content")


def path_check(name, *, change=True):
    require(
        isinstance(name, str)
        and len(name) <= 1024
        and re.fullmatch(r"[\w .@/+=,()\[\]{}$-]+", name),
        "unsafe-path",
    )
    for part in name.split("/"):
        require(
            part
            and not part.startswith(("-", " "))
            and not part.endswith((".", " "))
            and part.lower() != ".git",
            "unsafe-path",
        )
        require(not PRIVATE.fullmatch(part), "sensitive-path")
    require(not STORE_NAME.search(name) and not SECRET.search(name.encode()), "sensitive-path")
    if change:
        require(name.split("/")[-1].lower() not in POLICY_FILES, "unsupported-policy-file")


def text_check(data):
    require(len(data) <= FILE_LIMIT, "file-too-large")
    require(b"\0" not in data, "unsupported-binary")
    try:
        data.decode()
    except UnicodeDecodeError:
        raise Refusal("unsupported-binary") from None
    require(not SECRET.search(data), "sensitive-content")


def regular(path, limit=FILE_LIMIT, *, parent=None):
    original = os.stat(path, dir_fd=parent, follow_symlinks=False)
    require(stat.S_ISREG(original.st_mode), "unsafe-file")
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent)
    with os.fdopen(fd, "rb") as source:
        info = os.fstat(fd)
        require(os.path.samestat(original, info) and info.st_nlink == 1, "unsafe-file")
        require(info.st_size <= limit, "file-too-large")
        data = source.read(limit + 1)
        after = os.fstat(fd)
        require(len(data) == info.st_size and after.st_ctime_ns == info.st_ctime_ns, "file-changed")
    return "100755" if info.st_mode & stat.S_IXUSR else "100644", data


DIR_FLAGS = os.O_RDONLY | os.O_NOFOLLOW | os.O_DIRECTORY


@contextmanager
def parent_of(root, name):
    # Pin each directory while descending. A parent renamed and replaced by
    # a link between validation and opening the leaf cannot redirect the read.
    parts = name.split("/")
    fd = os.open(root, DIR_FLAGS)
    try:
        for part in parts[:-1]:
            child = os.open(part, DIR_FLAGS, dir_fd=fd)
            os.close(fd)
            fd = child
            try:
                os.stat(".git", dir_fd=fd, follow_symlinks=False)
            except FileNotFoundError:
                continue
            raise Refusal("unsafe-parent")
        yield fd, parts[-1]
    finally:
        os.close(fd)


def disk_version(root, name):
    try:
        with parent_of(root, name) as (parent, leaf):
            return regular(leaf, parent=parent)
    except FileNotFoundError:
        return None


def tree_entries(root, tree, *paths, env=None):
    raw = git(root, "ls-tree", "-rz", "--full-tree", oid(tree), "--", *paths, env=env)
    entries = {}
    for row in raw.rstrip(b"\0").split(b"\0") if raw else ():
        info, path = row.split(b"\t", 1)
        mode, kind, blob = info.decode().split()
        require(kind == "blob", "unsupported-submodule")
        entries[path.decode()] = (mode, oid(blob))
    return entries


def index_entries(root, *paths):
    raw = git(root, "ls-files", "-z", "-v", "--stage", "--", *paths)
    entries = {}
    for row in raw.rstrip(b"\0").split(b"\0") if raw else ():
        info, path = row.split(b"\t", 1)
        flag, mode, blob, stage = info.decode().split()
        require(flag == "H" and stage == "0", "unsupported-index")
        entries[path.decode()] = (mode, oid(blob))
    # ls-files reports an intent-to-add entry as an empty blob. A placeholder
    # is not a staged empty file. Detect it without reading the working tree.
    if any(blob == blob_id(b"", blob) for _, blob in entries.values()):
        diff = (
            "diff",
            "--cached",
            "--name-status",
            "-z",
            "--no-renames",
            "--no-ext-diff",
            "--no-textconv",
        )
        visible = git(root, *diff, "--ita-visible-in-index", "--", *paths)
        invisible = git(root, *diff, "--ita-invisible-in-index", "--", *paths)
        require(visible == invisible, "unsupported-index")
    return entries


def ignored(root, names, *, env=None):
    if not names:
        return set()
    raw = git(
        root,
        "check-ignore",
        "--no-index",
        "--stdin",
        "-z",
        data=b"".join(name.encode() + b"\0" for name in names),
        allowed=(0, 1),
        env=env,
    )
    return {name.decode() for name in raw.split(b"\0") if name}


def blob_version(root, entry, *, env=None):
    if entry is None:
        return None
    mode, blob = entry
    require(mode in MODES, "unsupported-mode")
    require(int(line(root, "cat-file", "-s", blob, env=env)) <= FILE_LIMIT, "file-too-large")
    return mode, git(root, "cat-file", "blob", blob, env=env)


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


def resolve_selection(shown, item, original, staged, working):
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
    picks = item.get("hunks")
    if not source or (picks is None and (combine or item.get("mixed") or len(options) > 1)):
        return shown, False, None
    if picks is not None:
        target = select_hunks(original, target, options, picks, combine=combine)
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


def preview(root, task, files):
    require(isinstance(files, list) and len(files) <= 128, "invalid-selection")
    for item in files:
        require(
            isinstance(item, dict)
            and set(item) <= {"path", "source", "hunks", "mixed"}
            and item.get("source") in (None, "working", "staged", "new", "hunks")
            and type(item.get("mixed", False)) is bool,
            "invalid-selection",
        )
        name = item.get("path")
        path_check(name)
        if "hunks" in item:
            picks = item["hunks"]
            require(
                isinstance(picks, list)
                and picks
                and all(isinstance(p, str) and re.fullmatch("[0-9a-f]{64}", p) for p in picks)
                and len(set(picks)) == len(picks),
                "invalid-hunks",
            )
    base = caller_base(root)
    names = [item["path"] for item in files]
    require(len(names) == len(set(names)), "path-collision")
    if names:
        tracked = git(root, "ls-tree", "-rz", "--name-only", base["head"])
        staged = git(root, "ls-files", "-z")
        check_collisions(names, (os.fsdecode(p) for p in (tracked + staged).split(b"\0") if p))
    require(not ignored(root, names), "ignored-path")
    head = tree_entries(root, base["head"], *names) if names else {}
    index = index_entries(root, *names) if names else {}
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


def blob_id(data, sample):
    algorithm = "sha1" if len(sample) == 40 else "sha256"
    return hashlib.new(algorithm, b"blob %d\0" % len(data) + data).hexdigest()


def baseline_files(root, env, tree):
    # Validate before registering a worktree. Use the committed bytes directly,
    # without smudge filters, checkout conversions or sparse checkout rules.
    entries = tree_entries(root, tree, env=env)
    for name, (mode, _) in entries.items():
        path_check(name, change=False)
        require(mode in MODES or mode == "120000", "unsupported-mode")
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
            link = data.decode()
            path_check(link, change=False)
            dest = str(Path(name).parent / link)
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
    require(not ignored(rules, selected, env=env), "ignored-at-baseline")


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


def recheck(root, task, files, expected):
    shown, selected = preview(root, task, files)
    require(shown["status"] == "ready", "selection-required")
    require(shown["inputId"] == expected, "stale-input")
    return shown, selected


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

    inputs = []
    for row in shown["files"]:
        info = {key: row[key] for key in ("path", "source", "head", "selected")}
        for version in ("staged", "working"):
            info[version] = {key: row[version][key] for key in ("mode", "sha256")}
        inputs.append(info)
    snapshot = {
        "version": RECORD_VERSION,
        "task": task,
        "inputId": expected,
        "base": base,
        "files": files,
        "inputs": inputs,
        "baselineTree": tree,
        "nonce": secrets.token_hex(16),
    }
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
    record["admin"] = admin_state(location(work)[1])
    record["phase"] = "ready"
    save_record(recovery, record)
    return record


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
    # Never use worker-edited ignore rules to decide which files to read.
    untracked = paths - entries.keys()
    require(
        not any(Path(name).name.lower() in POLICY_FILES for name in untracked),
        "unsupported-policy-file",
    )
    excluded = ignored(work, untracked)
    for name in untracked - excluded:
        path_check(name)
        include(name, disk_version(work, name))
    return changes, excluded


def caller_status(root, snapshot, paths=()):
    try:
        _, selected = recheck(root, snapshot["task"], snapshot["files"], snapshot["inputId"])
        if any(disk_version(root, name) != selected[name] for name in set(paths) & selected.keys()):
            return "collision"
        other = set(paths) - selected.keys()
        if other:
            head = tree_entries(root, snapshot["base"]["head"], *other)
            if head != index_entries(root, *other) or ignored(root, other):
                return "collision"
            for name in other:
                if disk_version(root, name) != blob_version(root, head.get(name)):
                    return "collision"
        return "unchanged"
    except (Refusal, OSError, ValueError, subprocess.TimeoutExpired):
        return "changed-or-unreadable"


def admin_state(admin):
    # Index stat-cache refreshes are benign. Compare actual index entries
    # separately. Preserve other Git state, including detached reflog history.
    rows = {}
    for path in admin.rglob("*"):
        name = str(path.relative_to(admin))
        require(not path.is_symlink() and not name.endswith(".lock"), "worker-busy")
        if name not in ("index", "locked"):
            rows[name] = None if path.is_dir() else digest(regular(path)[1])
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
            admin_state(admin) == record["admin"]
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
    except FAILURES:
        if admin.is_dir() and still_owned() and not os.path.lexists(admin / "locked"):
            git(root, "worktree", "lock", "--reason", lock_reason(record), "--", str(work))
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
    require(admin_state(admin) == record["admin"], "worker-busy")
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


def parents(entries):
    return {p for name in entries for p in Path(name).parents if p != Path(".")}


def publish_patch(path, patch):
    # A kill must not leave half a patch under a valid candidate identity.
    # Publish without replacing an existing file, including a dangling link.
    if os.path.lexists(path):
        require(regular(path, 256 * FILE_LIMIT)[1] == patch, "artifact-collision")
        return
    with tempfile.NamedTemporaryFile(dir=path.parent) as output:
        output.write(patch)
        output.flush()
        os.fsync(output.fileno())
        os.link(output.name, path)


def collect(root, directory, record):
    work = directory / "worktree"
    snapshot = record["snapshot"]
    tree = snapshot["baselineTree"]
    env = object_store(root, directory)
    entries = tree_entries(root, tree, env=env)
    admin = location(work)[1]
    require(admin_state(admin) == record["admin"], "worker-busy")
    changes, excluded = worker_changes(work, entries)
    check_collisions(changes, entries)
    for name in changes.keys() & entries.keys():
        text_check(blob_version(root, entries[name], env=env)[1])
    candidate = overlay(root, directory, tree, changes)
    head = tree_entries(root, snapshot["base"]["head"])
    candidate_entries = tree_entries(root, candidate, env=env)
    verify_index(work, head, entries, candidate_entries)
    # Read pinned attributes, never the caller's dirty .gitattributes.
    patch = git(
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
    require(bool(patch) == bool(changes) == (tree != candidate), "inconsistent-patch")
    require(not SECRET.search(patch), "sensitive-content")
    require(worker_changes(work, entries) == (changes, excluded), "worker-changed")
    require(ownership(root, work, record) == record["owner"], "ownership-mismatch")
    verify_index(work, head, entries, candidate_entries)
    require(admin_state(admin) == record["admin"], "worker-busy")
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


def lifecycle(root, state, task, req, action):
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
    snapshot = record["snapshot"]
    require(
        task == snapshot["task"]
        and expected == snapshot["inputId"]
        and encode(req.get("files", snapshot["files"])) == encode(snapshot["files"]),
        "task-collision",
    )
    base = caller_base(root)
    require(
        all(
            base[key] == snapshot["base"][key] for key in ("instance", "repositoryId", "worktreeId")
        ),
        "caller-mismatch",
    )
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


def main():
    os.umask(0o077)
    require(len(sys.argv) >= 2, "usage")
    action = sys.argv[1]
    raw = sys.stdin.buffer.read(FILE_LIMIT + 1)
    require(len(raw) <= FILE_LIMIT, "invalid-request")
    req = json.loads(raw, object_pairs_hook=unique_fields)
    require(isinstance(req, dict), "invalid-request")
    task_id = req.get("taskId")
    require(isinstance(task_id, str) and task_id.strip() and len(task_id) <= 1024, "invalid-task")
    task = digest(task_id.encode())
    root = Path.cwd()
    if action == "preview":
        require(len(sys.argv) == 2 and set(req) == {"taskId", "files"}, "invalid-request")
        if req["files"] is None:
            return {"status": "cancelled"}
        return preview(root, task, req["files"])[0]
    require(action in ("capture", "resume", "collect", "cleanup") and len(sys.argv) == 3, "usage")
    keys = {"taskId", "inputId", "files"} if action == "capture" else {"taskId", "inputId"}
    require(set(req) == keys, "invalid-request")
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


def blocked_result(exc):
    reason = str(exc) if isinstance(exc, Refusal) else "unreadable"
    if isinstance(exc, BlockingIOError):
        reason = "busy"
    return {"status": "blocked", "reason": reason}


if __name__ == "__main__":
    try:
        response = main()
    except FAILURES as exc:
        response = blocked_result(exc)
    print(json.dumps(response))
    if response["status"] == "blocked":
        sys.exit(1)
