"""Git plumbing, file validation and repository identity."""

import hashlib
import json
import os
import re
import stat
import subprocess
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
        "diff.suppressBlankEmpty=false",
    )
    if args[0] in ("ls-tree", "ls-files", "diff"):
        settings["GIT_LITERAL_PATHSPECS"] = "1"
    # Only literal Git subcommands from this module and the lifecycle.
    # File lists use stdin or literal pathspecs after the option terminator.
    config = [arg for opt in options for arg in ("-c", opt)]
    result = subprocess.run(
        ["git", *config, *args],
        shell=False,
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


def checkout_identity(root):
    # Use the same canonical path hashes as session-handoff plus a binding
    # to these directory instances, including the worktree's own Git directory.
    common, admin = location(root)
    return {
        "repositoryId": "sha256:" + digest(os.fsencode(common)),
        "worktreeId": "sha256:" + digest(os.fsencode(root)),
        "instance": identifier([inode(p) for p in (common, admin, root)]),
    }


def caller_base(root):
    head, branch = revision(root)
    return {**checkout_identity(root), "head": head, "branch": branch}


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
            part and not part.startswith(("-", " ")) and not part.endswith((".", " ")),
            "unsafe-path",
        )
        require(part.lower() != ".git", "unsafe-path")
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


def regular(path, limit=FILE_LIMIT, *, parent=None, links=1):
    original = os.stat(path, dir_fd=parent, follow_symlinks=False)
    require(stat.S_ISREG(original.st_mode), "unsafe-file")
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent)
    with os.fdopen(fd, "rb") as source:
        info = os.fstat(fd)
        require(os.path.samestat(original, info) and info.st_nlink == links, "unsafe-file")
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


def blob_id(data, sample):
    algorithm = "sha1" if len(sample) == 40 else "sha256"
    return hashlib.new(algorithm, b"blob %d\0" % len(data) + data).hexdigest()
