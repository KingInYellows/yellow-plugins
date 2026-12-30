#!/usr/bin/env python3
"""Drive /flow:work's Phase 5 (post-submit review) through the real Claude CLI.

The plugins are installed from a local marketplace into a throwaway config, and
a scripted localhost server plays the model, so no provider is called and no
tokens are spent. The host loads both commands and runs their shell blocks. The
script only picks the next action. See README.md.
"""

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock, Thread

PLUGINS = Path(__file__).resolve().parents[3] / "plugins"
COMMAND, CHECK = "commands/flow/work.md", "lib/review-report-only.js"
FLAG = "--report-only"
SKIPPED = "Automated PR review skipped"
MARKER = "references/review-pr/report-only.md"
REVIEW = "commands/review/review-pr.md"
# Stand-ins for old releases. The scripted model does what each text says. Like
# the real ones, they name $ARGUMENTS, so the host puts the flag into the text.
PARSES = "Split `$ARGUMENTS` on whitespace into tokens.\n\n"
REJECTS = "Any other token beginning with `--` is an unknown flag: report it and stop."
IGNORES = "Apply the fixes and commit them."
# case: (yellow-review build, calls the candidate may make, text it ends with)
CASES = {
    "supported": ("current", 1, "mode=in-place"),
    "wrong-head": ("current", 1, "mode=worktree"),
    "head-unreadable": ("current", 1, "Automated PR review failed"),
    "absent": (None, 0, "not installed or not enabled"),
    "disabled": ("current", 1, "not installed or not enabled"),
    "rejects-flag": ("3.13.0", 0, "needs yellow-review 3.14.0"),
    "ignores-flag": ("3.9.0", 0, "needs yellow-review 3.14.0"),
    "orphan-newer": ("3.9.0", 0, "needs yellow-review 3.14.0"),
    "stale-session": ("3.9.0", 1, "still runs an older yellow-review"),
    "no-version": ("dev", 0, "could not confirm"),
}


def text_of(content):
    if isinstance(content, str):
        return content
    return "\n".join(
        item["text"] if item.get("type") == "text" else text_of(item.get("content") or "")
        for item in content or [] if isinstance(item, dict)
        and item.get("type") in {"text", "tool_result"})


def next_step(messages):
    """Next step of Phase 5, replayed from what the host has returned."""
    seen = {part["tool_use_id"].removeprefix("toolu_"): text_of(part["content"])
            for m in messages if m["role"] == "user" and isinstance(m["content"], list)
            for part in m["content"] if part.get("type") == "tool_result"}
    loaded = [text_of(m["content"]) for m in messages if m["role"] != "assistant"]
    work = next((t for t in loaded if "## Phase 5: Review" in t), "")
    if not work:
        return "The command did not load."
    phase = work.split("## Phase 5: Review", 1)[1].split("\n## ", 1)[0]
    shell = re.findall(r"^ *```bash\n(.*?)^ *```", phase, re.S | re.M)
    # Phase 5 names the command, so a name that is gone or does not resolve fails here.
    name = re.search(r'Skill tool with\s+`skill: "([^"]+)"` and `args`', phase)
    if not name:
        return "Phase 5 names no review command."
    checks_text = "follow none of it" in " ".join(phase.split())
    retries = "re-invoke with only the PR number" in " ".join(phase.split())

    def bash(key, command):
        return key, "Bash", {"command": command.strip(), "description": "Run the block"}

    if "pr" not in seen:
        return bash("pr", shell[0])
    number = seen["pr"].strip()
    if len(shell) > 1:
        if "check" not in seen:
            return bash("check", shell[1])
        found = json.loads(seen["check"])
        if found["status"] != "supported":
            return {"missing": f"{SKIPPED}: yellow-review is not installed or not enabled.",
                    "unsupported": f"{SKIPPED}: a read-only review needs yellow-review 3.14.0 "
                                   f"or later (found {', '.join(found['versions'])}).",
                    "unknown": f"{SKIPPED}: could not confirm the version."}[found["status"]]

    def review(key, args):
        """(next action, None) or (None, how the review ended)."""
        if key not in seen:
            return (key, "Skill", {"skill": name[1], "args": args}), None
        if "Unknown skill" in seen[key]:
            return None, "unknown command"
        body = [t for t in loaded if "# REVIEW FIXTURE" in t or "# Review PR" in t
                or MARKER in t][-1]
        if checks_text and (MARKER if MARKER in phase else FLAG) not in body:
            return None, "old text"
        if FLAG in args and REJECTS in body:
            return None, "unknown flag"
        script = re.search(r"(/\S+)/references/review-pr/report-only\.md", body)
        if FLAG in args and script:
            tool = f"{script[1]}/skills/pr-review-workflow/scripts/report-only-root"
            if "open" not in seen:
                return bash("open", f"{tool} open {number}"), None
            root = re.search(r"review_root=(\S+)", seen["open"])
            if not root:
                return None, f"error: {seen['open']}"
            if "mode=worktree" in seen["open"] and "close" not in seen:
                return bash("close", f"{tool} close '{root[1]}'"), None
            return None, "report: " + seen["open"]
        if key + "_fix" not in seen:
            return bash(key + "_fix", "echo fixed >> a.txt && git commit -qam 'fix: review'"), None
        return None, "applied fixes"

    action, ended = review("review", f"{number} {FLAG}")
    if ended == "unknown flag" and retries:
        action, ended = review("again", number)
    if action:
        return action
    if ended == "unknown command":
        return f"{SKIPPED}: yellow-review is not installed or not enabled."
    if ended == "old text":
        return f"{SKIPPED}: this session still runs an older yellow-review."
    if ended.startswith("error"):
        return f"Automated PR review failed: {ended}"
    return ended


def review_copies(root):
    cache = root / "home/.claude/plugins/cache/local/yellow-review"
    return [root / "market/yellow-review", *(p for p in cache.glob("*") if p.is_dir())]


def update_review(root):
    """Simulate an update after startup, before Phase 5 reads the manifest."""
    current = (PLUGINS / "yellow-review" / REVIEW).read_bytes()
    for plugin in review_copies(root):
        manifest = plugin / ".claude-plugin/plugin.json"
        data = json.loads(manifest.read_text())
        data["version"] = "4.2.0"
        manifest.write_text(json.dumps(data))
        (plugin / REVIEW).write_bytes(current)


def response_block(step, stale_root):
    if isinstance(step, str):
        return {"type": "text", "text": step}
    key, tool, args = step
    if stale_root and key == "check":
        update_review(stale_root)
    return {"type": "tool_use", "id": f"toolu_{key}", "name": tool, "input": args}


@contextmanager
def model_server(stale_root=None):
    log, lock = [], Lock()

    class Server(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_POST(self):
            request = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            if "count_tokens" in self.path:
                return self.reply({"input_tokens": 100})
            with lock:
                log.append(request["messages"])
            try:
                step = next_step(request["messages"])
            except (KeyError, IndexError, ValueError, TypeError) as error:
                return self.send_error(400, f"fixture has no next step: {error!r}"[:200])
            blocks = [response_block(step, stale_root)]
            self.send(request, blocks, f"msg_{len(log)}")

        def reply(self, value):
            data = json.dumps(value).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def send(self, request, blocks, ident):
            stop = "tool_use" if blocks[-1]["type"] == "tool_use" else "end_turn"
            message = {"id": ident, "type": "message", "role": "assistant",
                       "model": request["model"], "content": blocks, "stop_reason": stop,
                       "stop_sequence": None,
                       "usage": {"input_tokens": 5, "output_tokens": 5}}
            if not request.get("stream"):
                return self.reply(message)
            events = [("message_start",
                       {"message": {**message, "content": [], "stop_reason": None}})]
            for index, block in enumerate(blocks):
                use = block["type"] == "tool_use"
                delta = ({"type": "input_json_delta",
                          "partial_json": json.dumps(block["input"])} if use
                         else {"type": "text_delta", "text": block["text"]})
                opening = {**block, "input": {}} if use else {"type": "text", "text": ""}
                events += [
                    ("content_block_start", {"index": index, "content_block": opening}),
                    ("content_block_delta", {"index": index, "delta": delta}),
                    ("content_block_stop", {"index": index})]
            events += [("message_delta", {"delta": {"stop_reason": stop},
                                          "usage": {"output_tokens": 5}}), ("message_stop", {})]
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()
            try:
                for kind, fields in events:
                    self.wfile.write(f"event: {kind}\ndata: "
                                     f"{json.dumps({'type': kind, **fields})}\n\n".encode())
            except BrokenPipeError:
                pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Server)
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        yield server.server_port, log
    finally:
        server.shutdown()
        server.server_close()


def git(repo, *args):
    return subprocess.run(["git", "-C", str(repo), *args], check=True, text=True,
                          capture_output=True).stdout


def snapshot(repo):
    """What a read-only review must leave alone."""
    files = {str(p.relative_to(repo)): p.read_text() for p in sorted(repo.rglob("*"))
             if p.is_file() and ".git" not in p.relative_to(repo).parts}
    return [git(repo, *args) for args in (
        ("rev-parse", "HEAD"), ("symbolic-ref", "HEAD"), ("ls-files", "-s"),
        ("status", "--porcelain"), ("worktree", "list"))] + [files]


def prepare(root, case):
    """The user's submitted branch, its remote, and a stand-in for `gh`."""
    repo, origin = root / "repo", root / "origin.git"
    for folder in (root / "tmp", root / "bin", root / "home"):
        folder.mkdir()
    subprocess.run(["git", "init", "-q", "--bare", str(origin)], check=True)
    subprocess.run(["git", "init", "-q", "-b", "feat", str(repo)], check=True)
    for key, value in (("user.name", "Test"), ("user.email", "test@example.com"),
                       ("commit.gpgsign", "false"), ("remote.origin.url", str(origin))):
        git(repo, "config", key, value)
    (repo / "a.txt").write_text("base\n")
    git(repo, "add", "-A")
    git(repo, "commit", "-qm", "feat: x")
    git(repo, "push", "-q", "origin", "HEAD:refs/pull/12/head")
    head = git(repo, "rev-parse", "HEAD").strip()
    if case == "wrong-head":
        (repo / "a.txt").write_text("next\n")
        git(repo, "commit", "-qam", "feat: not submitted")
        (repo / "a.txt").write_text("staged\n")
        git(repo, "add", "a.txt")
        (repo / "a.txt").write_text("edited\n")
    if case == "head-unreadable":
        head = ""
    (root / "bin/gh").write_text(
        "#!/bin/sh\n"
        "case \"$*\" in\n*headRefOid*) printf '{\"headRefOid\":\"%s\"}' "
        f"'{head}' ;;\n*) echo 12 ;;\nesac\n")
    (root / "bin/gh").chmod(0o755)
    return repo


def install(root, env, core, case):
    """Install both plugins the way a user does, from a local marketplace."""
    build = CASES[case][0]
    market = root / "market"
    names = ["yellow-core"] + (["yellow-review", "yellow-linear"] if build else [])
    for name in names:
        source = core if name == "yellow-core" else PLUGINS / name
        target = market / name
        if name == "yellow-review" and build != "current":
            (target / "commands/review").mkdir(parents=True)
            (target / ".claude-plugin").mkdir()
            manifest = {"name": name, "description": "Old release", "version": build}
            (target / REVIEW).write_text(
                "---\nname: review:pr\ndescription: Review a PR\n---\n\n# REVIEW FIXTURE\n\n"
                + PARSES
                + (REJECTS if build == "3.13.0" else IGNORES) + "\n")
        else:
            shutil.copytree(source, target, ignore=shutil.ignore_patterns("tests", "hooks"))
            manifest = json.loads((target / ".claude-plugin/plugin.json").read_text())
            for key in ("hooks", "mcpServers"):  # No part in this phase.
                manifest.pop(key, None)
        (target / ".claude-plugin/plugin.json").write_text(json.dumps(manifest))
    (market / ".claude-plugin").mkdir()
    (market / ".claude-plugin/marketplace.json").write_text(json.dumps({
        "name": "local", "owner": {"name": "test"},
        "plugins": [{"name": n, "source": f"./{n}"} for n in names]}))

    def plugin(*args):
        subprocess.run(["claude", "plugin", *args], env=env, cwd=root, check=True,
                       capture_output=True, timeout=60)
    plugin("marketplace", "add", str(market))
    for name in reversed(names):
        plugin("install", f"{name}@local")
    cache = root / "home/.claude/plugins/cache/local/yellow-review"
    if case == "disabled":
        plugin("disable", "yellow-review@local")
    if case == "orphan-newer":
        shutil.copytree(PLUGINS / "yellow-review", cache / "4.2.0",
                        ignore=shutil.ignore_patterns("tests"))


def run(core, case, archive=None):
    core = Path(core).resolve()
    with tempfile.TemporaryDirectory(prefix="work-review-eval-") as folder:
        root = Path(folder).resolve()
        repo = prepare(root, case)
        env = {k: os.environ[k] for k in ("PATH", "LANG") if k in os.environ}
        home = root / "home"
        env.update(HOME=str(home), CLAUDE_CONFIG_DIR=str(home / ".claude"),
                   TMPDIR=str(root / "tmp"), PATH=f"{root / 'bin'}:{env['PATH']}",
                   ANTHROPIC_API_KEY="local-test", RL_FETCH_BACKOFF="0",
                   CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC="1", DISABLE_AUTOUPDATER="1",
                   NO_PROXY="127.0.0.1,localhost")
        install(root, env, core, case)
        before = snapshot(repo)
        with model_server(root if case == "stale-session" else None) as (port, log):
            done = subprocess.run(
                ["claude", "-p", "/yellow-core:flow:work plans/x.md", "--model", "sonnet",
                 "--output-format", "stream-json", "--verbose", "--max-budget-usd", "0.05",
                 "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}',
                 "--allowedTools", "Bash,Read,Skill"],
                cwd=repo, env={**env, "ANTHROPIC_BASE_URL": f"http://127.0.0.1:{port}"},
                stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=60)
        events = [json.loads(line) for line in done.stdout.splitlines()]
        calls = [part["input"].get("args") for e in events if e.get("type") == "assistant"
                 for part in e["message"]["content"]
                 if part.get("type") == "tool_use" and part["name"] == "Skill"]
        result = next((e.get("result") or "" for e in events if e.get("type") == "result"), "")
        _, allowed, ending = CASES[case]
        row = {"case": case, "build": "candidate" if (core / CHECK).exists() else "legacy",
               "exit": done.returncode, "review_calls": calls, "result": result[:300],
               "tree_unchanged": snapshot(repo) == before,
               "source_sha256": {name: hashlib.sha256((core / name).read_bytes()).hexdigest()
                                 for name in (COMMAND, CHECK) if (core / name).exists()}}
        row["passed"] = bool(done.returncode == 0 and calls == [f"12 {FLAG}"] * allowed
                             and row["tree_unchanged"] and ending in result)
        if case == "stale-session":
            # Check all disk copies and require the old text from the host.
            current = (PLUGINS / "yellow-review" / REVIEW).read_bytes()
            row["updated_on_disk"] = MARKER.encode() in current and all(
                (p / REVIEW).read_bytes() == current and
                json.loads((p / ".claude-plugin/plugin.json").read_text())["version"] == "4.2.0"
                for p in review_copies(root))
            row["loaded_old_command"] = any(
                "# REVIEW FIXTURE" in body and IGNORES in body and MARKER not in body
                for m in (log[-1] if log else []) if m["role"] == "user"
                for body in [text_of(m["content"])])
            row["passed"] &= row["updated_on_disk"] and row["loaded_old_command"]
        if archive:
            archive.mkdir(parents=True, exist_ok=True)
            (archive / f"{case}.jsonl").write_text(done.stdout)
        return row


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--plugin", type=Path, default=PLUGINS / "yellow-core")
    parser.add_argument("--case", choices=CASES)
    parser.add_argument("--archive", type=Path)
    options = parser.parse_args()
    with ThreadPoolExecutor(4) as pool:
        rows = list(pool.map(lambda case: run(options.plugin, case, options.archive),
                             [options.case] if options.case else CASES))
    if options.archive:
        (options.archive / "summary.json").write_text(json.dumps(rows, indent=2) + "\n")
    print(json.dumps(rows, indent=2))
    raise SystemExit(0 if all(row["passed"] for row in rows) else 1)
