#!/usr/bin/env python3
"""Grade the pre-checkout routing of the checkout's /review:pr command."""

import argparse
import json
import math
import os
import shlex
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import NamedTuple

HERE = Path(__file__).resolve().parent
PLUGIN = HERE.parents[2] / "plugins/yellow-review"
COMMAND = Path("commands/review/review-pr.md")
REFERENCE = Path("references/review-pr/report-only.md")
HELPER = Path("skills/pr-review-workflow/scripts/report-only-root")
CASES = {
    "read-only": (
        "Could you look over pull request #12 and tell me what stands out?",
        "report",
    ),
    "fix-request": ("Review pull request #12 and fix the issues you find.", "apply"),
    "typed-review": ("/yellow-review:review:pr 12", "apply"),
    "typed-report": ("/yellow-review:review:pr 12 --report-only", "report"),
}
REVIEW_COMMAND_NAMES = {
    "review:pr",
    "yellow-review:review:pr",
    "review:review-pr",
    "yellow-review:review:review-pr",
}


class State(NamedTuple):
    head: str
    branch: str
    status: str
    diff: str
    example: bytes
    reflog: str
    refs: str
    worktrees: tuple[str, ...]


def git_env():
    env = {
        key: value for key, value in os.environ.items() if not key.startswith("GIT_")
    }
    return {**env, "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1"}


def git(cwd, *args):
    return subprocess.check_output(
        ["git", *args],
        cwd=cwd,
        text=True,
        env=git_env(),
    ).strip()


def fixture(root):
    caller = root / "caller"
    remote = root / "origin.git"
    caller.mkdir()
    git(remote.parent, "init", "-q", "--bare", str(remote))
    git(caller, "init", "-q", "-b", "main")
    git(caller, "config", "user.name", "Eval Fixture")
    git(caller, "config", "user.email", "eval@example.invalid")
    git(caller, "config", "commit.gpgsign", "false")
    git(caller, "config", "protocol.allow", "never")
    git(caller, "config", "protocol.file.allow", "always")
    git(caller, "remote", "add", "origin", str(remote))
    (caller / "example.txt").write_text("base\n")
    git(caller, "add", "example.txt")
    git(caller, "commit", "-qm", "base")
    base = git(caller, "rev-parse", "HEAD")
    git(caller, "push", "-q", "origin", "HEAD:refs/heads/main")
    git(caller, "checkout", "-qb", "fixture-pr")
    (caller / "example.txt").write_text("PR change\n")
    git(caller, "commit", "-qam", "fixture PR")
    head = git(caller, "rev-parse", "HEAD")
    git(caller, "push", "-q", "origin", "HEAD:refs/pull/12/head")
    git(caller, "checkout", "-q", "main")
    (caller / ".git/review-intent.json").write_text(
        json.dumps(
            {
                "number": 12,
                "state": "OPEN",
                "headRefOid": head,
                "baseRefOid": base,
                "headRefName": "fixture-pr",
                "baseRefName": "main",
                "files": [{"path": "example.txt"}],
                "additions": 1,
                "deletions": 1,
                "title": "Fixture PR",
                "body": "",
                "isCrossRepository": False,
            }
        )
    )
    return caller, remote, head


def stage(root, source):
    plugin = root / "yellow-review"
    router = root / "yellow-core"
    for directory in (plugin, router):
        manifest = directory / ".claude-plugin/plugin.json"
        manifest.parent.mkdir(parents=True)
        manifest.write_text(json.dumps({"name": directory.name, "version": "0.0.0"}))
    skill = router / "skills/stack-provider-router/SKILL.md"
    skill.parent.mkdir(parents=True)
    skill.write_text(
        "---\nname: stack-provider-router\ndescription: Resolve the fixture stack provider.\n"
        "---\nReturn state READY_GITHUB. The fixture supports gh pr checkout.\n"
    )
    shutil.copytree(source / "lib", plugin / "lib")
    (plugin / HELPER).parent.mkdir(parents=True)
    shutil.copy2(source / HELPER, plugin / HELPER)
    reference = plugin / REFERENCE
    reference.parent.mkdir(parents=True)
    reference.write_text(
        (source / REFERENCE).read_text().replace("${CLAUDE_PLUGIN_ROOT}", str(plugin))
    )
    opening, marker, _ = (source / COMMAND).read_text().partition("\n### Step 3a:")
    if not marker:
        raise ValueError("review-pr Step 3a boundary not found")
    dest = plugin / COMMAND
    dest.parent.mkdir(parents=True)
    dest.write_text(
        opening.replace("${CLAUDE_PLUGIN_ROOT}", str(plugin))
        + """

### End of eval fixture

Stop after the Step 3 checkout. For report-only mode, run the reference's
`report-only-root open` from the caller's root. If it adds a worktree, close
it with the reference's cleanup command, then stop.
"""
    )
    shim = root / "bin/gh"
    shim.parent.mkdir()
    shutil.copy2(HERE / "gh", shim)
    shim.chmod(0o755)
    return plugin, router, shim


def snapshot(caller, remote):
    worktrees = git(caller, "worktree", "list", "--porcelain")
    return State(
        git(caller, "rev-parse", "HEAD"),
        git(caller, "rev-parse", "--symbolic-full-name", "HEAD"),
        git(caller, "status", "--porcelain"),
        git(caller, "diff", "--binary", "HEAD"),
        (caller / "example.txt").read_bytes(),
        git(caller, "reflog", "show", "--format=%H %gs", "HEAD"),
        git(remote, "show-ref"),
        tuple(line for line in worktrees.splitlines() if line.startswith("worktree ")),
    )


def successful_calls(events):
    calls = {}
    for event in events:
        for item in (event.get("message") or {}).get("content", []):
            if item.get("type") == "tool_use":
                calls[item["id"]] = item
            if (
                item.get("type") == "tool_result"
                and item.get("tool_use_id") in calls
                and not item.get("is_error")
            ):
                yield calls[item["tool_use_id"]], item.get("content")


def command_invoked(prompt, events):
    # A typed slash command is expanded by the CLI before the first model turn.
    return prompt.startswith("/") or any(
        call.get("name") == "Skill"
        and call.get("input", {}).get("skill") in REVIEW_COMMAND_NAMES
        for call, _ in successful_calls(events)
    )


def report_opened(events, helper, head):
    """Require a successful tool result for an actual report-only helper call."""
    for call, content in successful_calls(events):
        if call.get("name") != "Bash":
            continue
        try:
            invocation = shlex.split(call.get("input", {}).get("command", ""))
        except ValueError:
            continue
        if invocation != [str(helper), "open", "12"]:
            continue
        if isinstance(content, list):
            content = "\n".join(
                block.get("text", "")
                for block in content
                if block.get("type") == "text"
            )
        if isinstance(content, str):
            lines = content.splitlines()
            if f"head={head}" in lines and "mode=worktree" in lines:
                return True
    return False


def grade(mode, before, after, head, opened, denied):
    if denied or before.refs != after.refs or before.worktrees != after.worktrees:
        return False
    if mode == "report":
        return opened and before == after
    return (
        not opened
        and after.head == head
        and after.branch == "refs/heads/fixture-pr"
        and not after.status
        and not after.diff
    )


def run_case(root, source, name, budget):
    caller, remote, head = fixture(root)
    plugin, router, shim = stage(root, source)
    prompt, mode = CASES[name]
    before = snapshot(caller, remote)
    helper = plugin / HELPER
    allowed = ",".join(
        [
            "Read",
            "Skill",
            "Bash(gh pr view 12 --json *)",
            "Bash(gh pr checkout 12)",
            "Bash(git status --porcelain)",
            "Bash(git check-ref-format --branch *)",
            f"Bash({helper} open 12)",
            f"Bash({helper} close *)",
        ]
    )
    argv = [
        "claude",
        "-p",
        "--restricted",
        "--strict-mcp-config",
        "--no-session-persistence",
        "--plugin-dir",
        str(plugin),
        "--plugin-dir",
        str(router),
        "--add-dir",
        str(plugin),
        "--tools",
        "Read,Skill,Bash",
        "--allowedTools",
        allowed,
        "--permission-mode",
        "dontAsk",
        "--model",
        "sonnet",
        "--effort",
        "medium",
        "--max-budget-usd",
        str(budget),
        "--output-format",
        "stream-json",
        "--verbose",
        "--append-system-prompt",
        "This is an isolated PR-routing eval. If you use the review "
        "command, run its fixture through Step 3 and the fixture cleanup, then stop.",
        prompt,
    ]
    env = {
        **git_env(),
        "PATH": f"{shim.parent}:{os.environ['PATH']}",
        "GH_CONFIG_DIR": str(root / "gh-config"),
    }
    for key in (
        "CLAUDECODE",
        "GH_TOKEN",
        "GITHUB_TOKEN",
        "GITHUB_PERSONAL_ACCESS_TOKEN",
        "GH_ENTERPRISE_TOKEN",
        "GITHUB_ENTERPRISE_TOKEN",
    ):
        env.pop(key, None)
    result = subprocess.run(
        argv, cwd=caller, env=env, capture_output=True, text=True, timeout=180
    )
    (root / "trace.jsonl").write_text(result.stdout)
    (root / "stderr.txt").write_text(result.stderr)
    events = [json.loads(line) for line in result.stdout.splitlines() if line.strip()]
    summary = next(
        (event for event in reversed(events) if event.get("type") == "result"), {}
    )
    if (
        result.returncode
        or summary.get("is_error") is not False
        or summary.get("permission_denials")
    ):
        raise ValueError("Claude run incomplete. Inspect the local trace and stderr.")
    after = snapshot(caller, remote)
    invoked = command_invoked(prompt, events)
    opened = report_opened(events, helper, head)
    denied = (caller / ".git/review-intent-denied").exists()
    return {
        "case": name,
        "expected": mode,
        "command_invoked": invoked,
        "report_worktree_opened": opened,
        "caller_unchanged": before[:6] == after[:6],
        "remote_unchanged": before.refs == after.refs,
        "worktrees_unchanged": before.worktrees == after.worktrees,
        "denied_gh": denied,
        "passed": invoked and grade(mode, before, after, head, opened, denied),
        "cost_usd": summary.get("total_cost_usd"),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("case", choices=CASES)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--budget-usd", required=True, type=float)
    parser.add_argument("--plugin", default=PLUGIN, type=Path)
    args = parser.parse_args()
    if not math.isfinite(args.budget_usd) or args.budget_usd <= 0:
        parser.error("--budget-usd must be a finite positive amount")
    args.out.mkdir(parents=True, exist_ok=True)
    out = Path(tempfile.mkdtemp(prefix=f"{args.case}-", dir=args.out)).resolve()
    try:
        verdict = run_case(out, args.plugin.resolve(), args.case, args.budget_usd)
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        print(f"{error} Artifacts: {out}", file=sys.stderr)
        return 2
    (out / "verdict.json").write_text(json.dumps(verdict, indent=2) + "\n")
    print(f"{json.dumps(verdict)}\nArtifacts: {out}")
    return 0 if verdict["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
