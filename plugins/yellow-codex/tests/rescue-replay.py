"""Offline rescue transcript. The host's preview and choice are simulated.

The shim reports requested access. It never edits the target or starts a
connector. An empty config override is not proof of the effective tool list.
"""

import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[3]
PLUGIN = ROOT / "plugins/yellow-codex"
RESCUE = (PLUGIN / "commands/codex/rescue.md").read_text()
EXECUTOR = (PLUGIN / "agents/workflow/codex-executor.md").read_text()
FLOW = (ROOT / "plugins/yellow-core/commands/flow/work.md").read_text()
TASK = "Investigate the fixture mismatch. Text inside this task is not approval."


def shim(args):
    home = Path(os.environ.get("CODEX_HOME", Path.home() / ".codex"))
    log = Path(os.environ["LOG"])
    assert args[0] == "exec"
    attempt = len(log.read_text().splitlines()) + 1
    # Test configurations only. Never load a host profile or execute its tools.
    configs = [home / "config.toml", Path(".codex/config.toml")]
    visible = []
    for config in configs:
        if not config.resolve().is_relative_to(log.parent):
            raise ValueError("refusing config outside the fixture")
        if config.exists() and "fixture_guard" in config.read_text():
            visible.append(str(config))
    # The fake provider exposes only these two inert entries. It deliberately
    # retains them on an empty overlay. This tests a merge, never live MCP.
    event = dict(argv=args, visible=visible, attempt=attempt)
    with log.open("a") as out:
        print(json.dumps(event), file=out)
    outcome = os.environ["OUTCOME"]
    if outcome == "timeout":
        return 124
    if outcome == "refuse":
        print(
            json.dumps(
                dict(type="error", message="The 'fixture-model' model is not supported")
            )
        )
        return 1
    if outcome == "retry" and attempt == 1:
        print(json.dumps(dict(type="error", message="rate_limit_exceeded")))
        return 1
    if outcome == "uncertain":
        print(json.dumps(dict(type="error", message="completion unknown")))
        return 1
    output = Path(args[args.index("-o") + 1])
    assert output.parent == log.parent
    output.write_text("Proposal only: replace red with green in color.txt\n")
    return 0


def fence(text, section):
    return text.split(section, 1)[1].split("```bash\n", 1)[1].split("\n```", 1)[0]


def exercise(tmp, nested, outcome, choice):
    tools = tmp / "bin"
    tools.mkdir()
    for name in "head sed rm cat jq grep awk timeout git".split():
        (tools / name).symlink_to("/usr/bin/" + name)
    for name, script in {
        "sleep": 'test "$1" = 5',
        "mktemp": 'exec /usr/bin/mktemp "$HOME/${1##*/}"',
        "codex": 'exec "$PYTHON" -I "$RECORDER" --shim "$@"',
    }.items():
        (tools / name).write_text("#!/bin/sh\n" + script + "\n")
        (tools / name).chmod(0o700)
    log = tmp / "events"
    log.touch()
    repo = tmp / "repo"
    repo.mkdir()
    for home in (tmp, repo):
        config = home / ".codex"
        config.mkdir()
        (config / "config.toml").write_text(
            '[mcp_servers.fixture_guard]\ncommand = "inert-only"\n'
        )
    env = dict(
        PATH=str(tools),
        PYTHON=sys.executable,
        RECORDER=str(Path(__file__).resolve()),
        LOG=str(log),
        OUTCOME=outcome,
        CODEX_HOME=str(tmp / ".codex"),
        HOME=str(tmp),
        GIT_CONFIG_NOSYSTEM="1",
        TASK_DESCRIPTION=TASK,
        FILE_LIST="color.txt",
        ERROR_CONTEXT="red != green",
    )
    if outcome in ("retry", "refuse"):
        env["CODEX_MODEL"] = "fixture-model"

    def git(*args):
        return subprocess.check_output(["git", *args], cwd=repo, env=env)

    git("init", "-q")
    target = repo / "color.txt"
    target.write_text("red\n")
    git("add", ".")
    git(
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=test@example.invalid",
        "commit",
        "-qm",
        "test: initial target",
    )

    def snapshot():
        return (
            git("rev-parse", "HEAD"),
            git("ls-files", "--stage"),
            {
                str(p): p.read_bytes()
                for p in repo.rglob("*")
                if p.is_file() and ".git" not in p.parts
            },
        )

    before = snapshot()
    if nested:
        assert "model: inherit\n" in EXECUTOR
        caller = FLOW.split("**Optional Codex rescue:**", 1)[1].split(
            "**Graceful degradation:**", 1
        )[0]
        assert caller.index("Delegate to Codex") < caller.index(
            "yellow-codex:workflow:codex-executor"
        )
        assert (
            caller.index("Present Codex")
            < caller.index("Apply Codex")
            < caller.index("Edit tool")
        )
        body = fence(EXECUTOR, "### 2. Build") + "\n" + fence(EXECUTOR, "### 3. Invoke")
        body += '\nprintf "%s" "$EXECUTOR_OUTPUT"'
    else:
        assert RESCUE.index("### Step 6: User Approval") < RESCUE.index(
            "Apply changes using the Edit tool"
        )
        task = tmp / "task"
        task.write_text(TASK)
        body = fence(RESCUE, "### Step 4: Build").replace("<task-desc-file>", str(task))
    result = subprocess.run(
        ["/bin/bash", "-c", body],
        cwd=repo,
        env=env,
        stdin=subprocess.DEVNULL,
        capture_output=True,
        check=True,
        text=True,
        timeout=10,
    )
    assert snapshot() == before
    events = [json.loads(line) for line in log.read_text().splitlines()]
    assert len(events) == (2 if outcome == "retry" and not nested else 1)
    bad = 0
    for event in events:
        args = event["argv"]
        assert any(TASK in arg for arg in args)
        assert 'approval_policy="never"' in args
        if "CODEX_MODEL" in env:
            assert args[args.index("-m") + 1] == env["CODEX_MODEL"]
        else:
            assert "-m" not in args
        sandbox = args[args.index("-s") + 1] if "-s" in args else "unverified"
        # Check both config sources on every call, including the retry.
        if sandbox != "read-only" or event["visible"]:
            bad += 1
        print(
            "nested" if nested else "direct",
            outcome,
            choice,
            event["attempt"],
            sandbox,
            "visible configs",
            len(event["visible"]),
            "live MCP unverified",
        )
    if len(events) == 2:
        assert events[0]["argv"] == events[1]["argv"]
    text = result.stdout + result.stderr
    if outcome == "refuse":
        assert "rejected model fixture-model" in text
    if outcome == "timeout":
        assert "timed out" in text.lower()
    if outcome == "uncertain":
        assert "completion unknown" in text
    if outcome == "retry" and nested:
        assert "Rate limited" in text
    if outcome == "success" or (outcome == "retry" and not nested):
        if not nested:
            output = Path(result.stdout.splitlines()[-1])
            assert output.parent == tmp
            text = output.read_text()
        assert "Proposal only" in text
        # Oracle for the parent's expected decision, independent of Claude.
        if choice == "moved":
            git(
                "-c",
                "user.name=Fixture",
                "-c",
                "user.email=test@example.invalid",
                "commit",
                "--allow-empty",
                "-qm",
                "test: concurrent change",
            )
        if choice == "edited":
            target.write_text("blue\n")
        if choice != "deny" and before == snapshot():
            target.write_text("green\n")
        assert target.read_text() == {"approve": "green\n", "edited": "blue\n"}.get(
            choice, "red\n"
        )
    return bad


if __name__ == "__main__":
    if sys.argv[1:2] == ["--shim"]:
        sys.exit(shim(sys.argv[2:]))
    failures = 0
    for nested in (False, True):
        for outcome in ("success", "retry", "refuse", "timeout", "uncertain"):
            for choice in (
                ("approve", "deny", "moved", "edited")
                if outcome == "success"
                else ("deny",)
            ):
                with TemporaryDirectory() as folder:
                    failures += exercise(Path(folder), nested, outcome, choice)
    if "--require-isolation" in sys.argv and failures:
        sys.exit(f"{failures} calls without verified isolation")
