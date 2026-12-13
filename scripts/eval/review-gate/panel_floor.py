"""Build review-gate path and roster arguments from the pinned Git trees."""

import argparse
import json
import os
import re
import shlex
import subprocess


# A caller in a Git hook may be operating on a different checkout or index.
GIT_ENV = {"PATH": os.environ["PATH"], "GIT_CONFIG_GLOBAL": os.devnull,
           "GIT_CONFIG_NOSYSTEM": "1", "GIT_NO_REPLACE_OBJECTS": "1"}


# Kept with the candidate so an installed plugin does not need the CI driver.
# The Python suite checks this is exactly the reviewed CI roster.
PANEL = (
    "project-compliance-reviewer", "correctness-reviewer", "maintainability-reviewer",
    "project-standards-reviewer", "plugin-contract-reviewer", "pattern-recognition-specialist",
    "security-reviewer", "adversarial-reviewer", "reliability-reviewer", "silent-failure-hunter",
    "pr-test-analyzer", "architecture-strategist",
)
# Include compound names such as jwtauth and reauthenticate. Exclude "author"
# and "authorship", while keeping both spellings of "authorize".
SECURITY_TOKEN = re.compile(r"security|crypto|oauth|authori[sz]|auth(?!or)", re.I)
SHELL_PATH = re.compile(
    r"(?:\.(?:sh|bash|dash|ash|zsh|ksh|mksh|csh|tcsh|fish|ps1|psm1|bats)|"
    r"(?:^|/)\.(?:profile|bashrc|bash_profile|bash_login|bash_logout|zshenv|zshrc|zprofile|zlogin|zlogout|kshrc|cshrc|tcshrc|login|logout))$",
    re.I,
)
SHELL_SHEBANG = re.compile(
    rb"^\#![ \t]*(?:[^ \t\r\n]*/)?(?:busybox[ \t]+(?:ash|sh|hush)|"
    rb"(?:ba|da|a|z|k|mk|tc|c)?sh|fish|pwsh)(?:[ \t\r\n]|$)"
)
SHEBANG_LIMIT = 512
ENV_SHEBANG = re.compile(rb"^#![ \t]*(?:[^ \t\r\n]*/)?env[ \t]+(.*)")
ENV_SPLIT = re.compile(r"(?:--split-string(?:=|$)|-[iv0]*S)(.*)")
ENV_VALUE = re.compile(r"(?:-[iv0]*[uCa]|--(?:unset|chdir|argv0))")


def protected_path(raw):
    path = os.fsdecode(raw)
    # AuthOrigin starts with "author" only if we ignore its word boundary.
    words = re.sub(r"([a-z0-9])([A-Z])", r"\1/\2", path)
    return bool(SECURITY_TOKEN.search(path) or SECURITY_TOKEN.search(words) or SHELL_PATH.search(path))


def shell_interpreter(first):
    # A truncated interpreter cannot establish that this is a non-shell file.
    if first.startswith(b"#!") and len(first) >= SHEBANG_LIMIT and not first.endswith(b"\n"):
        return True
    env = ENV_SHEBANG.match(first)
    if not env:
        return bool(SHELL_SHEBANG.match(first))
    text = os.fsdecode(env[1])
    split = ENV_SPLIT.match(text)
    if split and ("\\" in text or "$" in text):
        # GNU env -S interprets escapes such as \_ as argument separators
        # and can expand variables. shlex does neither. Keep the floor.
        return True
    try:
        return env_shell(shlex.split(split[1] if split else text))
    except ValueError:
        return True  # ambiguous quoting keeps the floor


def env_shell(words):
    """Follow env wrappers to their command and optional BusyBox applet."""
    # Each pass consumes at least one byte of the original line, even for
    # another split-string. Never recurse or expand the caller's environment.
    for _ in range(SHEBANG_LIMIT):
        if not words:
            break
        word = words.pop(0)
        nested = ENV_SPLIT.fullmatch(word)
        if nested:
            # GNU env rescans options after expanding -S, including short
            # groups such as -iS/bin/sh. Each split consumes its own flag.
            operand = nested[1] or (words.pop(0) if words else "")
            if not operand:
                return True
            words[:0] = shlex.split(operand)
        elif ENV_VALUE.fullmatch(word):
            words = words[1:]
        # GNU env accepts assignment names outside shell identifier syntax.
        elif not word.startswith("-") and "=" not in word:
            name = os.path.basename(word)
            if name == "env":
                continue
            if name == "busybox" and words[:1] == ["env"]:
                words.pop(0)
                continue
            command = " ".join([word, *words[:1]])
            return bool(SHELL_SHEBANG.match(b"#!" + os.fsencode(command)))
    return True  # No resolved command within the original line.


def shell_blob(repo, oid):
    # Read an interpreter line, including on an extensionless file. A PR's
    # blob is data: never check it out, execute it or apply Git text filters.
    with subprocess.Popen(
        ["git", "cat-file", "blob", oid], cwd=repo, env=GIT_ENV, stdout=subprocess.PIPE
    ) as proc:
        try:
            first = proc.stdout.readline(SHEBANG_LIMIT)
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
        env=GIT_ENV,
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
    # Include the removed side of a rename in finding classification. Keep
    # the original advisory spelling for selection in the caller.
    raw = subprocess.check_output(
        ["git", "diff", "--no-ext-diff", "--no-renames", "--name-only", "-z",
         base + "..." + head, "--"], cwd=repo, env=GIT_ENV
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
