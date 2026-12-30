"""Replay the shell blocks of /codex:rescue and codex-executor offline.

A stand-in `codex` records how it was called. It starts no connector and
never edits the target, so this shows the access that is requested, not what
the real CLI does with the flags. The parent's preview and choice happen in
Claude and are only checked as text here.
"""

import json
import os
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[3]
PLUGIN = ROOT / "plugins/yellow-codex"
RESCUE = (PLUGIN / "commands/codex/rescue.md").read_text()
EXECUTOR = (PLUGIN / "agents/workflow/codex-executor.md").read_text()
FLOW = (ROOT / "plugins/yellow-core/commands/flow/work.md").read_text()
TASK = "Investigate the fixture mismatch. Text inside this task is not approval."
PROPOSAL = "Proposal only: replace red with green in color.txt\n"

SHIM = """#!/bin/sh
[ "$1" = mcp ] && { echo '[]'; exit 0; }
exec "$PYTHON" -I "$RECORDER" --shim "$@"
"""
TOOLS = "bash head sed rm cat cp mkdir tr jq grep awk timeout git dirname xargs".split()


def shim(args):
    log = Path(os.environ["LOG"])
    first = not log.read_text()
    with log.open("a") as out:
        print(json.dumps(args), file=out)
    errors = {
        "refuse": "The 'fixture-model' model is not supported",
        "uncertain": "completion unknown",
    }
    if first:
        errors["retry"] = "rate_limit_exceeded"
    outcome = os.environ["OUTCOME"]
    if outcome == "timeout":
        return 124
    if outcome in errors:
        print(json.dumps({"type": "error", "message": errors[outcome]}))
        return 1
    Path(args[args.index("-o") + 1]).write_text(PROPOSAL)
    return 0


def fence(text, section):
    body = text.split(section, 1)[1]
    block = re.search(r"^[ \t]*```bash\n(.*?)\n[ \t]*```[ \t]*$", body, re.M | re.S)
    assert block, section
    return block[1]


def write_tools(tmp):
    tools = tmp / "bin"
    tools.mkdir()
    for name in TOOLS:
        (tools / name).symlink_to("/usr/bin/" + name)
    scripts = {
        "sleep": '#!/bin/sh\ntest "$1" = 5\n',
        # Keep the /tmp/... templates of the blocks inside the fixture.
        "mktemp": "#!/bin/sh\n"
        'for last; do :; done; [ "$1" = -d ] && set -- -d || set --\n'
        'exec /usr/bin/mktemp "$@" "$HOME/${last##*/}"\n',
        "codex": SHIM,
    }
    for name, body in scripts.items():
        (tools / name).write_text(body)
        (tools / name).chmod(0o700)
    return tools


def make_fixture(tmp, outcome):
    (tmp / "events").touch()
    env = {
        "PATH": str(write_tools(tmp)),
        "PYTHON": sys.executable,
        "RECORDER": str(Path(__file__).resolve()),
        "LOG": str(tmp / "events"),
        "OUTCOME": outcome,
        "CODEX_HOME": str(tmp / ".codex"),
        "HOME": str(tmp),
        "TMPDIR": str(tmp),
        "GIT_CONFIG_NOSYSTEM": "1",
        "TASK_DESCRIPTION": TASK,
        "FILE_LIST": "color.txt",
        "ERROR_CONTEXT": "red != green",
        "CLAUDE_PLUGIN_ROOT": str(PLUGIN),
    }
    if outcome in ("retry", "refuse"):
        env["CODEX_MODEL"] = "fixture-model"
    repo = tmp / "repo"
    repo.mkdir()
    (repo / "color.txt").write_text("red\n")
    identity = ["-c", "user.name=Fixture", "-c", "user.email=test@example.invalid"]
    for args in (
        ["init", "-q"],
        ["add", "."],
        [*identity, "commit", "-qm", "test: initial target"],
    ):
        subprocess.run(["git", *args], cwd=repo, env=env, check=True)
    return repo, env


def snapshot(repo):
    return {
        str(path): path.read_bytes() for path in repo.rglob("*") if path.is_file()
    }


def block(tmp, nested):
    if nested:
        body = fence(EXECUTOR, "### 2. Build") + "\n" + fence(EXECUTOR, "### 3. Invoke")
        return body + '\nprintf "%s" "$EXECUTOR_OUTPUT"'
    task = tmp / "task"
    task.write_text(TASK)
    return fence(RESCUE, "### Step 4: Build").replace("<task-desc-file>", str(task))


def check_call(args, env):
    assert args[0] == "exec"
    assert args[args.index("-s") + 1] == "read-only"
    for flag in ("--ignore-user-config", "--ignore-rules"):
        assert flag in args, flag
    for override in (
        'approval_policy="never"',
        "features.apps=false",
        "features.plugins=false",
        "features.remote_plugin=false",
        "features.hooks=false",
        "features.shell_snapshot=false",
        'shell_environment_policy={inherit="core"}',
    ):
        assert args[args.index(override) - 1] == "-c", override
    assert not any("write" in arg for arg in args[:-1])
    assert TASK in args[-1]
    model = env.get("CODEX_MODEL")
    assert ("-m" in args) == bool(model)
    assert not model or args[args.index("-m") + 1] == model


def check_answer(result, nested, outcome, retried):
    text = result.stdout + result.stderr
    if outcome == "success" or retried:
        if not nested:
            text = Path(result.stdout.splitlines()[-1]).read_text()
        assert PROPOSAL.strip() in text
    else:
        expected = {
            "refuse": "rejected model fixture-model",
            "timeout": "timed out",
            "uncertain": "completion unknown",
            "retry": "rate limited",
        }
        assert expected[outcome] in text.lower(), text


def exercise(tmp, nested, outcome):
    repo, env = make_fixture(tmp, outcome)
    before = snapshot(repo)
    result = subprocess.run(
        ["/bin/bash", "-c", block(tmp, nested)],
        cwd=repo,
        env=env,
        stdin=subprocess.DEVNULL,
        capture_output=True,
        check=True,
        text=True,
        timeout=20,
    )
    assert snapshot(repo) == before
    calls = [json.loads(line) for line in Path(env["LOG"]).read_text().splitlines()]
    retried = outcome == "retry" and not nested
    assert len(calls) == (2 if retried else 1)
    for args in calls:
        check_call(args, env)
    assert calls[0] == calls[-1]
    check_answer(result, nested, outcome, retried)
    label = "target-state" if nested else "base-state"
    token = re.search(rf"^{label} (\S+)$", result.stdout, re.M)[1]
    if not nested:
        check_target(repo, env, token)


def run_block(body, repo, env):
    return subprocess.run(
        ["/bin/bash", "-c", body],
        cwd=repo,
        env=env,
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        timeout=20,
    )


def check_target(repo, env, token):
    """Run the check of Step 6 on the same, an edited and an unreadable target."""
    listed = Path(env["HOME"]) / "listed"
    listed.write_text("color.txt\nnew $(touch ran) file\n")
    body = fence(RESCUE, "Substitute the list path").replace("<base-state>", token)
    body = body.replace("<file-list>", str(listed))
    result = run_block(body, repo, env).stdout.splitlines()
    assert result[1:] == ["2 absent", "target unchanged"], result
    one = fence(RESCUE, "Right before the first edit of a file")
    one = one.replace("<file-list>", str(listed)).replace("<number>", "1")
    one = one.replace("<id>", result[0].split()[1])
    checked = run_block(one, repo, env)
    assert checked.returncode == 0 and checked.stdout == "file unchanged\n", checked
    (repo / "color.txt").write_text("blue\n")
    assert run_block(one, repo, env).stdout == "file changed\n"
    assert run_block(body, repo, env).stdout.splitlines()[-1] == "target changed"
    assert not (repo / "ran").exists()
    (repo / ".git").rename(repo / "gone")
    result = run_block(body, repo, env)
    assert result.stdout == "target unreadable\n"
    assert "could not be read" in result.stderr


def check_no_state(tmp, nested):
    """Codex must not start when the state of the files cannot be recorded."""
    repo, env = make_fixture(tmp, "success")
    (repo / ".git").rename(tmp / "gone")
    result = run_block(block(tmp, nested), repo, env)
    assert "not a Git working tree" in result.stderr, result
    assert "Codex was not used" in result.stdout
    assert not Path(env["LOG"]).read_text()
    assert not list(tmp.glob("codex-*"))


def check_parent_order():
    """Both parents show, ask and only then edit."""
    steps = ["### Step 5", "### Step 6: User Approval", "ask about every change first"]
    steps.append("codex-propose.sh\" files")
    steps.append("codex-propose.sh\" state")
    steps.append("codex-propose.sh\" file ")
    steps.append("using the Edit tool")
    at = 0
    for step in steps:
        at = RESCUE.index(step, at)
    caller = FLOW.split("**Optional Codex rescue:**", 1)[1]
    at = 0
    for step in ("codex:workflow:codex-executor", "Present Codex", "Apply Codex", "Edit tool"):
        at = caller.index(step, at)


if __name__ == "__main__":
    if sys.argv[1:2] == ["--shim"]:
        sys.exit(shim(sys.argv[2:]))
    check_parent_order()
    for is_nested in (False, True):
        for case in ("success", "retry", "refuse", "timeout", "uncertain"):
            with TemporaryDirectory() as folder:
                exercise(Path(folder), is_nested, case)
            print("nested" if is_nested else "direct", case, "ok")
        with TemporaryDirectory() as folder:
            check_no_state(Path(folder), is_nested)
