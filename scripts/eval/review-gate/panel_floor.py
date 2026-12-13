"""Build review-gate path and roster arguments from the pinned Git trees."""

import argparse
import json
import os
import re
import subprocess


# Kept with the candidate so an installed plugin does not need the CI driver.
# The Python suite checks this is exactly the reviewed CI roster.
PANEL = (
    "project-compliance-reviewer", "correctness-reviewer", "maintainability-reviewer",
    "project-standards-reviewer", "plugin-contract-reviewer", "pattern-recognition-specialist",
    "security-reviewer", "adversarial-reviewer", "reliability-reviewer", "silent-failure-hunter",
    "pr-test-analyzer", "architecture-strategist",
)
SECURITY_TOKEN = re.compile(
    r"(?:^|[^a-z0-9])(?:security|auth[0nz]?|oauth2?|"
    r"(?:un)?authenticat(?:ions?|ors?|e[ds]?|ing)|"
    r"(?:un)?authori[sz](?:ations?|ers?|e[ds]?|ing)|"
    r"crypto|cryptograph(?:y|ic))(?:[^a-z0-9]|$)",
    re.I,
)
SHELL_PATH = re.compile(
    r"(?:\.(?:sh|bash|dash|ash|zsh|ksh|mksh|csh|tcsh|fish|ps1|psm1|bats)|"
    r"(?:^|/)\.(?:profile|bashrc|bash_profile|bash_login|bash_logout|zshenv|zshrc|zprofile|zlogin|zlogout|kshrc|cshrc|tcshrc|login|logout))$",
    re.I,
)
SHELL_SHEBANG = re.compile(
    rb"^\#![ \t]*(?:[^ \t\r\n]*/)?(?:env[ \t]+(?:-S[ \t]+)?)?"
    rb"(?:[^ \t\r\n]*/)?(?:busybox[ \t]+(?:ash|sh|hush)|"
    rb"(?:ba|da|a|z|k|mk|tc|c)?sh|fish|pwsh)(?:[ \t\r\n]|$)"
)


def protected_path(raw):
    # Normalize OAuth as one word before the acronym split in JWTAuth.
    # Otherwise OAuth2 becomes O/Auth2, which matches neither OAuth nor Auth.
    path = os.fsdecode(raw)
    words = re.sub(r"([A-Z])([A-Z][a-z])", r"\1/\2", path.replace("OAuth", "Oauth"))
    words = re.sub(r"([a-z0-9])([A-Z])", r"\1/\2", words)
    return bool(SECURITY_TOKEN.search(words) or SHELL_PATH.search(path))


def shell_interpreter(first):
    # A truncated interpreter cannot establish that this is a non-shell file.
    if first.startswith(b"#!") and len(first) == 512 and not first.endswith(b"\n"):
        return True
    return bool(SHELL_SHEBANG.match(first))


def shell_blob(repo, oid):
    # Read an interpreter line, including on an extensionless file. A PR's
    # blob is data: never check it out, execute it or apply Git text filters.
    with subprocess.Popen(
        ["git", "--no-replace-objects", "cat-file", "blob", oid], cwd=repo, stdout=subprocess.PIPE
    ) as proc:
        try:
            first = proc.stdout.readline(512)
            if not first and proc.wait():
                raise ValueError("cannot inspect changed blob " + oid)
            return shell_interpreter(first)
        finally:
            proc.stdout.close()


def protected_changes(repo, base, head):
    # --no-renames exposes both sides of a move. Raw records carry the object
    # IDs even when the old path or its interpreter disappeared at head.
    raw = subprocess.check_output(
        [
            "git",
            "--no-replace-objects",
            "diff",
            "--no-ext-diff",
            "--raw",
            "--no-abbrev",
            "--no-renames",
            "-z",
            base + "..." + head,
            "--",
        ],
        cwd=repo,
    )
    fields = raw.split(b"\0")
    blobs = set()
    for header, path in zip(fields[::2], fields[1::2]):
        if protected_path(path):
            return True
        old_mode, new_mode, old_id, new_id, _ = header[1:].split()
        for mode, oid in ((old_mode, old_id), (new_mode, new_id)):
            if mode.startswith(b"100"):
                blobs.add(oid.decode("ascii"))
    return any(shell_blob(repo, oid) for oid in sorted(blobs))


def changed_files(repo, base, head):
    # Without -z Git quotes ordinary Unicode paths and escapes newlines.
    raw = subprocess.check_output(
        ["git", "--no-replace-objects", "diff", "--no-ext-diff", "--name-only", "-z",
         base + "..." + head, "--"], cwd=repo
    )
    return [os.fsdecode(path) for path in raw.split(b"\0") if path]


def panel_args(repo, base, head, include):
    """Keep the caller's own roster. Only protected rows get the extra hunters."""
    result = {"changed_files": changed_files(repo, base, head), "include": include}
    if protected_changes(repo, base, head):
        result["candidate_protected_panel"] = True
        result["include"] = list(dict.fromkeys([*include, *PANEL]))
    return result


def main(argv=None, repo="."):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base")
    parser.add_argument("head")
    parser.add_argument("include", nargs="+")
    args = parser.parse_args(argv)
    if not all(re.fullmatch(r"(?:[a-f0-9]{40}|[a-f0-9]{64})", sha)
               for sha in (args.base, args.head)):
        parser.error("base and head must be full commit hashes")
    if not all(re.fullmatch(r"[a-z0-9][a-z0-9-]*", name) for name in args.include):
        parser.error("expected bare reviewer names")
    print(json.dumps(panel_args(repo, args.base, args.head, args.include)))


if __name__ == "__main__":
    main()
