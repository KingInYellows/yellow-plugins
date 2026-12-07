"""Opt-in full-panel candidate for the interactive review evaluation."""

import os
import re
import subprocess


SECURITY_TOKEN = re.compile(
    r"(?:^|[^a-z0-9])(?:security|auth|authn|authz|authentication|authenticator|authorization|"
    r"authenticate[ds]?|authorize[ds]?|oauth2?|"
    r"crypto|cryptography)(?:[^a-z0-9]|$)",
    re.I,
)
SHELL_PATH = re.compile(
    r"(?:\.(?:sh|bash|zsh|ksh|csh|tcsh|fish|ps1|psm1|bats)|"
    r"(?:^|/)\.(?:profile|bashrc|bash_profile|bash_login|bash_logout|zshenv|zshrc|zprofile|zlogin|zlogout|kshrc|cshrc|tcshrc|login|logout))$",
    re.I,
)
SHELL_SHEBANG = re.compile(
    rb"^\#![ \t]*(?:[^ \t\r\n]*/)?(?:env[ \t]+(?:-S[ \t]+)?)?"
    rb"(?:[^ \t\r\n]*/)?(?:(?:ba|da|a|z|k|tc|c)?sh|fish|pwsh)(?:[ \t\r\n]|$)"
)


def protected_path(raw):
    # Tokenize both JWTAuth and handleAuth without treating authorship as auth.
    path = re.sub(r"([A-Z])([A-Z][a-z])", r"\1/\2", os.fsdecode(raw))
    path = re.sub(r"([a-z0-9])([A-Z])", r"\1/\2", path)
    return SECURITY_TOKEN.search(path) or SHELL_PATH.search(path)


def shell_blob(repo, oid):
    # Read an interpreter line, including on an extensionless file. A PR's
    # blob is data: never check it out, execute it or apply Git text filters.
    with subprocess.Popen(
        ["git", "cat-file", "blob", oid], cwd=repo, stdout=subprocess.PIPE
    ) as proc:
        try:
            first = proc.stdout.readline(512)
            if not first and proc.wait():
                raise ValueError("cannot inspect changed blob " + oid)
            return bool(SHELL_SHEBANG.match(first))
        finally:
            proc.stdout.close()


def protected_changes(repo, base, head):
    # --no-renames exposes both sides of a move. Raw records carry the object
    # IDs even when the old path or its interpreter disappeared at head.
    raw = subprocess.check_output(
        [
            "git",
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
