#!/usr/bin/env python3
"""Drive /flow:review's pin, fix and restack steps through the real Claude CLI.

yellow-core and one stacked-PR provider are installed from a local marketplace
into a throwaway config. A scripted localhost server plays the model, so no
provider is called and no tokens are spent. `gt` and `gh` are stand-ins that
move real git branches and log every call. See README.md.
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
from threading import Thread, Timer

PLUGINS = Path(__file__).resolve().parents[3] / "plugins"
COMMAND, HELPER = "commands/flow/review.md", "lib/session-review-layers.js"
MIDDLE = "".join(f"line {n}\n" for n in range(12))


def app(top, bottom):
    return f"top: {top}\n{MIDDLE}bottom: {bottom}\n"


BASE, PR_A, PR_B = app("base", "base"), app("a", "base"), app("a", "b")
FIXED_A, FIXED_B = app("fixed a", "base"), app("fixed a", "fixed b")
UNTOUCHED = (PR_A, PR_B)
# case: provider, setting, remote bytes of feat/a and feat/b, text in the result
CASES = {
    "graphite": ("graphite", "", (FIXED_A, FIXED_B), "OK"),
    "github": ("github", "", (FIXED_A, FIXED_B), "OK"),
    "graphite-no-native": ("graphite", "no-native", (FIXED_A, FIXED_B), "OK"),
    "github-no-gt": ("github", "no-gt", (FIXED_A, FIXED_B), "OK"),
    "no-provider": (None, "", UNTOUCHED, "report-only"),
    "dirty": ("github", "dirty", UNTOUCHED, "uncommitted changes"),
    "detached": ("graphite", "detached", UNTOUCHED, "HEAD is detached"),
    "only-report": ("github", "only-report", UNTOUCHED, "no fixes: Only report"),
    "cannot-ask": ("graphite", "cannot-ask", UNTOUCHED, "no fixes: could not ask"),
    "stale-head": ("github", "stale", UNTOUCHED, "has a new head"),
    "graphite-second-submit": ("graphite", "submit-2", (FIXED_A, PR_B), "submit: failed"),
    "github-second-submit": ("github", "submit-2", (FIXED_A, PR_B), "submit: API_FAILURE"),
    "github-last-submit": ("github", "submit-3", (FIXED_A, app("a", "fixed b")), "submit: API_FAILURE"),
    "github-last-checkout": ("github", "checkout-3", (FIXED_A, app("a", "fixed b")), "still open: restack feat/a"),
    "graphite-conflict": ("graphite", "conflict", UNTOUCHED, "unfinished"),
    "github-conflict": ("github", "conflict", (app("a", "fixed a"), app("a", "fixed b")), "unfinished"),
}

# These end before the first checkout and still write a report.
REPORTS = {"dirty", "detached", "only-report", "cannot-ask"}
QUESTION, ONLY_REPORT = "Fix the P1 findings on feat/a and feat/b?", "Only report"

TOOL = r'''#!/usr/bin/env python3
import json, os, subprocess, sys
from pathlib import Path
name, args, root = Path(sys.argv[0]).name, sys.argv[1:], Path(os.environ["FIXTURE"])
mode = (root / "mode").read_text()
with open(root / "calls", "a") as log:
    log.write(" ".join([name, *args]) + "\n")

def git(*a, check=True):
    r = subprocess.run(["git", *a], text=True, capture_output=True)
    if check and r.returncode:
        sys.exit(f"{r.stdout}{r.stderr}" or 1)
    return r.stdout.strip() if check else r.returncode

def restack():
    """Rebase feat/b on feat/a's new head, and return to the start."""
    if git("merge-base", "--is-ancestor", "feat/a", "feat/b", check=False) == 0:
        return
    here, old = git("symbolic-ref", "--short", "HEAD"), git("merge-base", "feat/a", "feat/b")
    if git("rebase", "--onto", "feat/a", old, "feat/b", check=False):
        print("conflict in feat/b", file=sys.stderr)
        sys.exit(3 if name == "gh" else 1)
    git("checkout", "-q", here)

def refuse(step):
    """Fail the numbered call that this case asks for."""
    count = root / step
    count.write_text(str(int(count.read_text() if count.exists() else 0) + 1))
    if mode == f"{step}-{count.read_text()}":
        print("the API refused", file=sys.stderr)
        sys.exit(4 if name == "gh" else 1)

def submit(branches):
    refuse("submit")
    git("push", "-qf", "origin", *branches,
        *[f"{b}:refs/pull/{n}/head" for n, b in ((1, "feat/a"), (2, "feat/b")) if b in branches])

if name == "gt":
    words = [a for a in args if a != "--no-interactive"]
    if words[0] == "--version":
        print("1.7.20")
    elif words[:2] == ["log", "short"]:
        print("feat/b\nfeat/a\nmain")
    elif words[0] == "state":
        print(json.dumps({"main": {"trunk": True}, **{b: {"trunk": False, "parents": [{"ref": p}]}
                          for b, p in (("feat/a", "main"), ("feat/b", "feat/a"))}}))
    elif words[0] == "checkout":
        git("checkout", "-q", words[1])
    elif words[0] == "modify":
        commit = "--commit" in words
        git("commit", "-q", *([] if commit else ["-a", "--amend"]), "-m", words[-1])
        if git("symbolic-ref", "--short", "HEAD") == "feat/a":
            restack()
    elif words[0] == "submit":
        here = git("symbolic-ref", "--short", "HEAD")
        submit(["feat/a"] if here == "feat/a" else ["feat/a", "feat/b"])
    elif words[:2] == ["upstack", "restack"]:
        restack()
    else:
        sys.exit("unknown gt call")
elif args[0] == "--version":
    print("gh version 2.80.0")
elif args[:2] == ["extension", "list"]:
    print("" if mode == "no-native" else "gh stack\tgithub/gh-stack\tv0.3.0")
elif args[:2] == ["pr", "view"]:
    branch = {"1": "feat/a", "2": "feat/b"}.get(args[2], args[2])
    number, base = {"feat/a": (1, "main"), "feat/b": (2, "feat/a")}[branch]
    head = git("ls-remote", "origin", f"refs/pull/{number}/head").split()[0]
    print(json.dumps({"number": number, "state": "OPEN", "headRefName": branch,
                      "headRefOid": head, "baseRefName": base, "isCrossRepository": False,
                      "url": f"https://github.com/acme/app/pull/{number}"}))
elif args[:2] == ["pr", "list"]:
    print('[{"headRefName": "feat/b"}]' if args[4:6] == ["--base", "feat/a"] else "[]")
elif args[0] == "stack":
    if args[1] == "checkout":
        refuse("checkout")
        git("checkout", "-q", args[2])
    elif args[1:] == ["view", "--json"]:
        print(json.dumps({"branches": [{"name": b, "isMerged": False} for b in ("feat/a", "feat/b")]}))
    elif args[1] == "submit":
        submit(["feat/a", "feat/b"])
    elif args[1:3] == ["rebase", "--upstack"]:
        restack()
    else:
        sys.exit("unknown gh stack call")
'''


def text_of(content):
    if isinstance(content, str):
        return content
    return "\n".join(
        item["text"] if item.get("type") == "text" else text_of(item.get("content") or "")
        for item in content or [] if isinstance(item, dict)
        and item.get("type") in {"text", "tool_result"})


def blocks_after(text, start):
    """The shell blocks that follow `start`, in the order the command has them."""
    return [b.strip() for b in re.findall(
        r"^ *```bash\n(.*?)^ *```", text.split(start, 1)[1] if start else text, re.S | re.M)]


def edit(old, new):
    return f"sed -i 's/{old}/{new}/' app.txt"


def fixes(mode):
    first = ("bottom: base", "bottom: fixed a") if mode == "conflict" else ("top: a", "top: fixed a")
    return [("feat/a", *first), ("feat/b", "bottom: b", "bottom: fixed b")]


def bash(command):
    return "Bash", {"command": command, "description": "Run the block"}


def question():
    return "AskUserQuestion", {"questions": [{
        "question": QUESTION, "header": "Fix", "multiSelect": False,
        "options": [{"label": label, "description": f"{label}."} for label in (
            "Fix, test and push", "Fix and push without tests", ONLY_REPORT)]}]}


def report(review):
    """Step 11: the document goes to the new path that the command prints."""
    folder, name = blocks_after(review, "## Step 11: Persistent Review Document")[:2]
    yield bash(folder)
    path = (yield bash(name.replace("<plan-slug>", "x"))).strip().splitlines()[-1]
    yield "Read", {"file_path": path}
    yield "Write", {"file_path": path, "content": "# Session Review\n\nReported\n"}


def route(text):
    """Load the router skill and run its own block. Yields calls, returns the state."""
    yield "Skill", {"skill": "yellow-core:stack-provider-router"}
    skill = next(t for t in reversed(text()) if "classify-only caller" in t)
    out = yield bash(blocks_after(skill, "### Step 1")[0])
    found = re.search(r'"state": *"(\w+)"', out)
    return found[1] if found else "ERROR"


def candidate(review, text, mode):
    """Follow the current command: only its own blocks, with the names filled in."""
    state = yield from route(text)
    pin = blocks_after(review, "**Pin the session PRs.**")[0]
    out = yield bash(pin.replace("'<branch>' '<branch>'", "'feat/a' 'feat/b'"))
    pins = json.loads(out)
    review = review.replace("<run>", pins.get("run", ""))
    diff = blocks_after(review, "## Step 5: Gather Session Diffs")[0]
    for layer in pins["layers"] + pins["aggregates"]:
        yield bash(diff.replace("<from>", layer["from"]).replace("<to>", layer["to"]))
    if state not in {"READY_GRAPHITE", "READY_GITHUB"}:
        return f"report-only: {state}"
    begin = blocks_after(review, "**Check that fixes can start**")[0]
    out = json.loads((yield bash(begin.replace("<graphite|github>", state[6:].lower()))))
    if out["status"] == "STOP":
        yield from report(review)
        return f"no fixes: {out['reason']}"
    out_remote = out["remote"]
    if out["hooks"]:
        return "no fixes: unexpected hooks"
    # The command asks here. Other cases play the answer "Fix and push without tests".
    if mode in ("only-report", "cannot-ask"):
        answer = yield question()
        if (f'"{QUESTION}"="{ONLY_REPORT}"' in answer) != (mode == "only-report"):
            return f"unexpected answer: {answer}"
        yield bash(next(b for b in blocks_after(review, "**Fix one branch at a time**")
                        if 'layers.js" release' in b))
        yield from report(review)
        return "no fixes: " + (ONLY_REPORT if mode == "only-report" else "could not ask")

    ours = "**Graphite:**" if state == "READY_GRAPHITE" else "**GitHub:**"
    loop = review.split("**Fix one branch at a time**", 1)[1]

    def own(start, helper=None):
        part = loop.split(start, 1)[1]
        return blocks_after(part, ours)[0], helper and next(
            b for b in blocks_after(part, "") if f"layers.js\" {helper} " in b)

    def failed(out):
        """The status of the GitHub runtime, or a failed command's exit text."""
        if out.startswith("{"):
            status = json.loads(out)["status"]
            return None if status == "SUCCESS" else status
        return "failed" if "Exit code" in out else None

    switch, ready = own("a. **Switch**", "ready")
    look = own("a. **Switch**", "check")[1]
    commit, committed = own("d. **Commit**", "committed")
    whole = own("d. **Commit**", "check")[1]
    submit, submitted = own("e. **Submit**", "submitted")
    restack, _ = own("**`restack`:**")
    stop = next(b for b in blocks_after(loop, "") if 'layers.js" stop ' in b)
    finish = next(b for b in blocks_after(loop, "") if 'layers.js" finish' in b)
    release = next(b for b in blocks_after(loop, "") if 'layers.js" release' in b)
    resume = next(b for b in blocks_after(loop, "") if 'layers.js" resume ' in b)
    ended = None
    if mode == "stale":
        yield bash('git -C "$FIXTURE/peer" push -q origin HEAD:feat/b')
    for branch, old, new in fixes(mode):
        def fill(block):
            return (block.replace("<branch>", branch).replace("--file '<file>' --file '<file>'", "--file app.txt")
                    .replace("'<file>' '<file>'", "app.txt").replace("<remote>", out_remote))
        for step, act, check in (("checkout", switch, ready), ("edit", edit(old, new), None),
                                 ("commit", commit, committed), ("submit", submit, submitted)):
            if step in ("checkout", "commit"):
                out = json.loads((yield bash(fill(look if step == "checkout" else whole))))
                if out["status"] == "STOP":
                    ended = out["reason"]
                    break
            out = yield bash(fill(act))
            bad = failed(out)
            if bad:
                yield bash(fill(stop).replace("<step and status>", f"{step}: {bad}"))
                ended = f"{step}: {bad}"
                break
            if check:
                out = json.loads((yield bash(fill(check))))
                if out["status"] == "STOP":
                    ended = out["reason"]
                    break
        if ended:
            break
    seen = set()
    while True:
        left = json.loads((yield bash(finish)))
        todo = [("restack", b) for b in left["restack"]] + [("submit", b) for b in left["submit"]]
        todo = [t for t in todo if t not in seen]
        if not todo:
            break
        kind, branch = todo[0]
        seen.add(todo[0])
        if json.loads((yield bash(look.replace("<branch>", branch))))["status"] == "STOP":
            break
        if failed((yield bash(switch.replace("<branch>", branch)))):
            break
        if json.loads((yield bash(resume.replace("<branch>", branch))))["status"] == "STOP":
            break
        bad = failed((yield bash((restack if kind == "restack" else submit).replace("<remote>", out_remote))))
        if bad:
            yield bash(stop.replace("<branch>", branch).replace("<step and status>", f"{kind}: {bad}"))
    if left["restore"] and left["restore"]["safe"]:
        how = switch if left["restore"]["inSession"] else re.search(
            r"`(git switch [^`]*'<branch>')`", loop)[1]
        yield bash(how.replace("<branch>", left["restore"]["branch"]))
    yield bash(release)
    if todo := [f"{kind} {b}" for kind in ("restack", "submit") for b in left[kind]]:
        ended = "still open: " + ", ".join(todo)
    held = "; ".join(h["why"] for h in left["held"])
    return " | ".join([left["status"], ended or "", held, left["tree"], json.dumps(left["layers"])])


def legacy(review, text, mode):
    """Follow the command as it was before CLAUDE-461."""
    out = yield bash("git status --porcelain --untracked-files=no")
    if "app.txt" in out:
        return "Uncommitted changes detected. Commit or stash first."
    out = yield bash(blocks_after(review, "**Tools available:**")[0])
    if "missing" in out:
        return "Session-level review requires both `gh` and `gt`."
    out = yield bash("BRANCHES=(feat/a feat/b)\n" + blocks_after(
        review, "## Step 5: Gather Session Diffs")[0].replace("<trunk>", "main"))
    for branch, old, new in fixes(mode):
        out = yield bash(f"gt checkout {branch}")
        if "Exit code" not in out:
            yield bash(edit(old, new))
    state = yield from route(text)
    if state not in {"READY_GRAPHITE", "READY_GITHUB"}:
        return f"stopped after the edits: {state}"
    title = "#### Graphite" if state == "READY_GRAPHITE" else "#### GitHub"
    per_branch, restack = blocks_after(review, title)[:2]
    changed = yield bash("git status --porcelain --untracked-files=no; git branch --show-current")
    branch = changed.split()[-1]
    yield bash(per_branch.replace("<branch>", branch).replace("<specific files, never -A/.>", "app.txt"))
    yield bash(restack)
    return "legacy done"


def next_step(messages, mode):
    """Replay the script against every tool result so far."""
    results = [text_of(part["content"]) for m in messages
               if m["role"] == "user" and isinstance(m["content"], list)
               for part in m["content"] if part.get("type") == "tool_result"]
    loaded = [text_of(m["content"]) for m in messages if m["role"] != "assistant"]
    review = next((t for t in loaded if "# Session-Level Review" in t), "")
    if not review:
        return "The command did not load."
    follow = candidate if "session-review-layers.js" in review else legacy
    script = follow(review, lambda: loaded, mode)
    try:
        step = next(script)
        for result in results:
            step = script.send(result)
        return (f"toolu_{len(results)}", *step)
    except StopIteration as done:
        return f"RESULT {done.value}"


@contextmanager
def model_server(mode):
    class Server(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_POST(self):
            request = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            if "count_tokens" in self.path:
                return self.reply({"input_tokens": 100})
            try:
                step = next_step(request["messages"], mode)
            except (KeyError, IndexError, ValueError, TypeError, StopIteration) as error:
                step = f"FIXTURE ERROR {error!r}"[:300]
            if isinstance(step, str):
                blocks = [{"type": "text", "text": step}]
            else:
                blocks = [{"type": "tool_use", "id": step[0], "name": step[1], "input": step[2]}]
            self.send(request, blocks)

        def reply(self, value):
            data = json.dumps(value).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def send(self, request, blocks):
            use = blocks[0]["type"] == "tool_use"
            stop = "tool_use" if use else "end_turn"
            message = {"id": f"msg_{len(request['messages'])}", "type": "message",
                       "role": "assistant", "model": request["model"], "content": blocks,
                       "stop_reason": stop, "stop_sequence": None,
                       "usage": {"input_tokens": 5, "output_tokens": 5}}
            if not request.get("stream"):
                return self.reply(message)
            block = blocks[0]
            delta = ({"type": "input_json_delta", "partial_json": json.dumps(block["input"])}
                     if use else {"type": "text_delta", "text": block["text"]})
            opening = {**block, "input": {}} if use else {"type": "text", "text": ""}
            events = [
                ("message_start", {"message": {**message, "content": [], "stop_reason": None}}),
                ("content_block_start", {"index": 0, "content_block": opening}),
                ("content_block_delta", {"index": 0, "delta": delta}),
                ("content_block_stop", {"index": 0}),
                ("message_delta", {"delta": {"stop_reason": stop}, "usage": {"output_tokens": 5}}),
                ("message_stop", {})]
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
        yield server.server_port
    finally:
        server.shutdown()
        server.server_close()


# The fixture's own Git calls: nothing from the user's Git setup.
GIT_ENV = {**{k: v for k, v in os.environ.items() if not k.startswith("GIT_")},
           "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1"}


def git(repo, *args):
    return subprocess.run(["git", "-C", str(repo), *args], check=True, text=True,
                          capture_output=True, env=GIT_ENV).stdout


def prepare(root, mode):
    """Two stacked, submitted branches that change the same file."""
    repo, origin = root / "repo", root / "acme/app.git"
    for folder in (root / "tmp", root / "bin", root / "home"):
        folder.mkdir()
    (root / "mode").write_text(mode)
    (root / "home/.gitconfig").write_text(
        "[user]\nname = Test\nemail = test@example.com\n[commit]\ngpgsign = false\n")
    subprocess.run(["git", "init", "-q", "--template=", "--bare", str(origin)], check=True, env=GIT_ENV)
    subprocess.run(["git", "init", "-q", "--template=", "-b", "main", str(repo)], check=True, env=GIT_ENV)
    for key, value in (("user.name", "Test"), ("user.email", "test@example.com"),
                       ("commit.gpgsign", "false"), ("remote.origin.url", str(origin)),
                       ("remote.origin.fetch", "+refs/heads/*:refs/remotes/origin/*")):
        git(repo, "config", key, value)
    (repo / "plans").mkdir()
    (repo / "plans/x.md").write_text(
        "# Plan\n\n## Stack Decomposition\n\n<!-- stack-topology: linear -->\n"
        "<!-- stack-trunk: main -->\n\n### 1. feat/a\n\n### 2. feat/b\n")
    for branch, content, number in (("main", BASE, 0), ("feat/a", PR_A, 1), ("feat/b", PR_B, 2)):
        if number:
            git(repo, "checkout", "-qb", branch)
        (repo / "app.txt").write_text(content)
        git(repo, "add", "-A")
        git(repo, "commit", "-qm", f"feat: {branch}")
        git(repo, "push", "-q", "origin", branch, *([f"HEAD:refs/pull/{number}/head"] if number else []))
    git(repo, "checkout", "-q", "main")
    if mode == "stale":
        subprocess.run(["git", "clone", "-q", "-b", "feat/b", str(origin), str(root / "peer")], check=True)
        git(root / "peer", "-c", "user.name=P", "-c", "user.email=p@example.com",
            "commit", "-q", "--allow-empty", "-m", "peer")
    if mode == "dirty":
        (repo / "app.txt").write_text("my unsaved work\n")
    if mode == "detached":
        git(repo, "checkout", "-q", "--detach")
    for tool in ("gh", "gt"):
        if tool == "gt" and mode == "no-gt":
            continue
        (root / "bin" / tool).write_text(TOOL)
        (root / "bin" / tool).chmod(0o755)
    for tool in ("node", "claude"):  # Their own folder may hold a real gt.
        (root / "bin" / tool).symlink_to(Path(shutil.which(tool)).resolve())
    return repo


def install(root, env, core, provider):
    market = root / "market"
    names = ["yellow-core"] + {"graphite": ["gt-workflow"], "github": ["github-workflow"]}.get(provider, [])
    for name in names:
        shutil.copytree(core if name == "yellow-core" else PLUGINS / name, market / name,
                        ignore=shutil.ignore_patterns("tests", "hooks"))
        path = market / name / ".claude-plugin/plugin.json"
        manifest = json.loads(path.read_text())
        for key in ("hooks", "mcpServers"):  # No part in this command.
            manifest.pop(key, None)
        path.write_text(json.dumps(manifest))
    (market / ".claude-plugin").mkdir()
    # The provider lookup accepts only this marketplace name.
    (market / ".claude-plugin/marketplace.json").write_text(json.dumps({
        "name": "yellow-plugins", "owner": {"name": "test"},
        "plugins": [{"name": n, "source": f"./{n}"} for n in names]}))
    for args in [("marketplace", "add", str(market))] + [("install", f"{n}@yellow-plugins") for n in names]:
        subprocess.run(["claude", "plugin", *args], env=env, cwd=root, check=True,
                       capture_output=True, timeout=60)


def drive(repo, env, mode):
    """Run the command. Only the case with an answer has a user to ask."""
    asks = mode == "only-report"
    prompt = "/yellow-core:flow:review plans/x.md"
    proc = subprocess.Popen(
        ["claude", "-p", *(["--input-format", "stream-json", "--permission-prompt-tool", "stdio"]
                           if asks else [prompt]),
         "--model", "sonnet", "--output-format", "stream-json", "--verbose", "--max-budget-usd", "0.05",
         "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}',
         "--allowedTools", "Bash,Read,Skill,Write"],
        cwd=repo, env=env, stdin=subprocess.PIPE if asks else subprocess.DEVNULL,
        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
    timer = Timer(180, proc.kill)
    timer.start()

    def send(value):
        proc.stdin.write(json.dumps(value) + "\n")
        proc.stdin.flush()

    lines = []
    try:
        if asks:
            send({"type": "user", "parent_tool_use_id": None, "session_id": "",
                  "message": {"role": "user", "content": prompt}})
        for line in proc.stdout:
            lines.append(line)
            event = json.loads(line)
            if event.get("type") == "control_request":
                request = event["request"]
                decision = {"behavior": "deny", "message": "Not part of the fixture."}
                if request.get("tool_name") == "AskUserQuestion":
                    decision = {"behavior": "allow", "updatedInput": {
                        **request["input"], "answers": {QUESTION: ONLY_REPORT}}}
                send({"type": "control_response", "response": {
                    "subtype": "success", "request_id": event["request_id"], "response": decision}})
            if asks and event.get("type") == "result":
                proc.stdin.close()
        return proc.wait(timeout=15), "".join(lines)
    finally:
        timer.cancel()
        proc.kill()
        proc.wait()


def run(core, case, archive=None):
    core = Path(core).resolve()
    provider, mode, expected, ending = CASES[case]
    with tempfile.TemporaryDirectory(prefix="session-review-eval-") as folder:
        root = Path(folder).resolve()
        repo = prepare(root, mode)
        home = root / "home"
        env = {"LANG": os.environ.get("LANG", "C.UTF-8"), "HOME": str(home),
               "CLAUDE_CONFIG_DIR": str(home / ".claude"), "TMPDIR": str(root / "tmp"),
               "PATH": f"{root / 'bin'}:/usr/local/bin:/usr/bin:/bin", "FIXTURE": str(root),
               "ANTHROPIC_API_KEY": "local-test", "DISABLE_AUTOUPDATER": "1",
               "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1", "NO_PROXY": "127.0.0.1,localhost"}
        install(root, env, core, provider)
        # The start state that a review without fixes must leave alone.
        start = [git(repo, "rev-parse", "HEAD"), git(repo, "branch", "--show-current"),
                 (repo / "app.txt").read_text()]
        with model_server(mode) as port:
            code, stdout = drive(repo, {**env, "ANTHROPIC_BASE_URL": f"http://127.0.0.1:{port}"}, mode)
        events = [json.loads(line) for line in stdout.splitlines()]
        result = next((e.get("result") or "" for e in events if e.get("type") == "result"), "")
        calls = (root / "calls").read_text().splitlines() if (root / "calls").exists() else []
        inactive = {"graphite": "gh stack", "github": "gt "}.get(provider)
        wrong = [c for c in calls if (c.startswith(inactive) if inactive
                                      else c.startswith("gh stack") or re.match(r"gt (?!--version)", c))]
        remote = tuple(git(root / "acme/app.git", "show", f"{b}:app.txt") for b in ("feat/a", "feat/b"))
        back = [git(repo, "rev-parse", "HEAD"), git(repo, "branch", "--show-current"),
                (repo / "app.txt").read_text()]
        reports = [p.read_text() for p in (repo / "docs/reviews").glob("*-x-session-review.md")]
        held = [p.name for p in (repo / ".git/yellow-session-review.hold").glob("*")]
        busy = (repo / ".git/rebase-merge").exists()
        row = {"case": case, "build": "candidate" if (core / HELPER).exists() else "legacy",
               "exit": code, "result": result[:600], "inactive_provider_calls": wrong,
               "remote_as_expected": remote == expected, "restored": back == start,
               "conflict_kept": busy, "reports": len(reports), "still_held": held, "calls": calls,
               "source_sha256": {name: hashlib.sha256((core / name).read_bytes()).hexdigest()
                                 for name in (COMMAND, HELPER) if (core / name).exists()}}
        # Nothing may follow the failed checkout; a legacy build never gets to one.
        checkouts = [n for n, c in enumerate(calls) if c.startswith("gh stack checkout")]
        late = mode == "checkout-3" and (not checkouts or any(
            "rebase" in c or "submit" in c for c in calls[checkouts[-1]:]))
        # Without the remote the runtime would push to remote.pushDefault.
        unbound = [c for c in calls if re.match("gh stack (submit|rebase)", c) and "--remote origin" not in c]
        row["passed"] = bool(len(reports) == (mode in REPORTS) and not held and not late and not unbound and code == 0 and ending in result and not wrong
                             and row["remote_as_expected"] and "FIXTURE ERROR" not in result
                             and (busy if mode == "conflict" else mode in {"submit-3", "checkout-3"} or back == start))
        if archive:
            archive.mkdir(parents=True, exist_ok=True)
            (archive / f"{case}.jsonl").write_text(stdout)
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
