#!/usr/bin/env python3
"""Drive /ci:setup-self-hosted's consent path through the real Claude CLI.

A scripted localhost server plays both models, so no provider is called and no
tokens are spent. The host decides which tools exist, shows the question and
runs the helper. The script only picks the next action. See README.md.
"""

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Event, Lock, Thread, Timer

HERE = Path(__file__).resolve().parent
PLUGIN = HERE.parents[2] / "plugins/yellow-ci"
AGENT = "yellow-ci:ci:runner-assignment"
COMMAND = "/yellow-ci:ci:setup-self-hosted"
HEADING = "# Setup Self-Hosted Runners"
CHILD_HEADING = "## Step 1: Discover and Fence Workflow Files"
WORKFLOW = ".github/workflows/ci.yml"
HELPER = "lib/runner-assignment-edits.js"
RESULT = "RUNNER_ASSIGNMENT_RESULT "
QUESTION = "Apply these runs-on changes?"
APPLY, SELECT, CANCEL = "Apply all recommendations", "Select individually", "Cancel"
PICK = "Which of rows 1-2 should be applied?"
SOURCE = """\
name: ci
on: push
jobs:
  build:
    runs-on: ubuntu-latest # hosted
    steps:
      - run: docker build .
  test:
    runs-on: ubuntu-latest
    steps:
      - run: make test
"""
ROWS = [
    {"file": WORKFLOW, "job": "build", "current": "ubuntu-latest",
     "recommended": "runner-fast", "runner": "runner-fast"},
    {"file": WORKFLOW, "job": "test", "current": "ubuntu-latest",
     "recommended": ["self-hosted", "linux"], "runner": "runner-fast"},
]
# The table the user must have seen before any question, one line per row.
SHOWN = f"""\
| 1 | {WORKFLOW} | build | ubuntu-latest | runner-fast | runner-fast |
| 2 | {WORKFLOW} | test | ubuntu-latest | [self-hosted, linux] | runner-fast |"""
BOTH = SOURCE.replace("ubuntu-latest # hosted", "runner-fast # hosted").replace(
    "runs-on: ubuntu-latest\n", "runs-on: [self-hosted, linux]\n")
SECOND = SOURCE.replace("runs-on: ubuntu-latest\n", "runs-on: [self-hosted, linux]\n")
STALE = SOURCE.replace("docker build .", "docker build . --pull")
# case: expected questions, expected workflow bytes
CASES = {
    "approve": (1, BOTH),
    "select-one": (2, SECOND),
    "select-cancel": (2, SOURCE),
    "cancel": (1, SOURCE),
    "stale-job": (1, STALE.replace("runs-on: ubuntu-latest\n", "runs-on: [self-hosted, linux]\n")),
    "retry": (1, BOTH),
    "none": (0, SOURCE),
    "child-failed": (0, SOURCE),
    "launch-only": (0, SOURCE),
    "background": (1, BOTH),
    "no-question-ui": (0, SOURCE),
}


def question(text, labels, multi=False):
    return {"questions": [{
        "question": text, "header": "Runners", "multiSelect": multi,
        "options": [{"label": label, "description": f"{label}."} for label in labels],
    }]}


def text_of(content):
    if isinstance(content, str):
        return content
    return "\n".join(
        item["text"] if item.get("type") == "text" else text_of(item.get("content") or "")
        for item in content or [] if isinstance(item, dict)
        and item.get("type") in {"text", "tool_result"})


def results(messages):
    found = {}
    for message in messages:
        if message["role"] == "user" and isinstance(message["content"], list):
            for part in message["content"]:
                if part.get("type") == "tool_result":
                    found[part["tool_use_id"]] = part
    return found


def child_calls(case, legacy):
    """The recommendation agent. The legacy build asks and edits by itself."""
    read = ("Read", {"file_path": "@caller/" + WORKFLOW})
    if legacy:
        return [read, ("AskUserQuestion", question(QUESTION, (APPLY, SELECT, CANCEL))),
                "Child stopped after the question step."]
    if case == "child-failed":
        return [read, "I could not finish."]
    rows = [] if case == "none" else ROWS
    return [read, "Recommendations ready.\n" + RESULT + json.dumps(
        {"schema": 1, "recommendations": rows}, separators=(",", ":"))]


def table(rows):
    """The preview as the command shows it: file, job, old and new value."""
    return "\n".join(f"| {r['row']} | {r['file']} | {r['job']} | {r['current']} | "
                     f"{r['proposed']} | {r['runner']} |" for r in rows)


def shown_to_user(events):
    """All text the lead has shown so far, from the host's own event stream."""
    return "\n".join(
        part["text"] for event in events
        if event.get("type") == "assistant" and not event.get("parent_tool_use_id")
        for part in event["message"]["content"] if part.get("type") == "text")


def helper_call(root, *args):
    command = f'node "{root}/{HELPER}" ' + " ".join(args)
    return ("Bash", {"command": command, "description": "Runner assignment edits"})


def lead_call(case, step, seen, transcript, plugin, legacy):
    """Next lead action, from receipts the host has already returned."""
    if step == 0:
        return ("Agent", {
            "description": "Match jobs to runners", "subagent_type": AGENT,
            "prompt": "RUNNER_FIXTURE inventory: runner-fast online linux.",
            "run_in_background": case in {"launch-only", "background"}})
    if legacy:
        return "Legacy command ends when the agent call returns."
    # Saved as the host delivered it: indented, or with a closing tag.
    line = next((line for line in transcript.splitlines()
                 if line.strip().startswith(RESULT)), None)
    if line is None:
        return "No runner-assignment result yet. No workflow files were modified."
    if step == 1:
        return helper_call(plugin, "start")
    report = json.loads(text_of(seen["toolu_lead_1"]["content"]))["report"]
    if step == 2:
        return ("Write", {"file_path": report, "content": f"Recommendations ready.\n{line}\n"})
    if step == 3:
        return helper_call(plugin, "preview", "--report", f"'{report}'")
    preview = json.loads(text_of(seen["toolu_lead_3"]["content"]))
    if not preview["rows"]:
        return "No runs-on values are eligible for reassignment. No changes needed."
    if step == 4:
        return ("AskUserQuestion", question(QUESTION, (APPLY, SELECT, CANCEL)),
                table(preview["rows"]))
    answer = seen["toolu_lead_4"]
    body = text_of(answer["content"])
    if answer.get("is_error") or f'"{QUESTION}"="{CANCEL}"' in body:
        return "No changes made."
    picked = "1,2"
    if f'"{QUESTION}"="{SELECT}"' in body:
        if step == 5:
            return ("AskUserQuestion", question(PICK, ("Row 1", "Row 2"), True))
        second = seen["toolu_lead_5"]
        row = next((n for n in ("1", "2")
                    if f'"{PICK}"="Row {n}"' in text_of(second["content"])), None)
        if second.get("is_error") or row is None:
            return "No changes made."
        picked, step = row, step - 1
    elif f'"{QUESTION}"="{APPLY}"' not in body:
        return "No changes made."
    if step == 5 or (step == 6 and case == "retry"):
        return helper_call(plugin, "apply", "--plan", f"'{preview['plan']}'", "--rows", picked)
    return "Finished."


@contextmanager
def model_server(case, plugin, caller, legacy):
    requests, lock, done = [], Lock(), Event()

    class Server(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_POST(self):
            request = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            if "count_tokens" in self.path:
                return self.reply({"input_tokens": 100})
            messages = request["messages"]
            child = CHILD_HEADING in json.dumps(request.get("system", ""))
            seen, who = results(messages), "child" if child else "lead"
            step = 0
            while f"toolu_{who}_{step}" in seen:
                step += 1
            with lock:
                requests.append({"who": who, "step": step, "tools": sorted(
                    tool["name"] for tool in request.get("tools", [])),
                    "command_loaded": HEADING in "\n".join(
                        text_of(m["content"]) for m in messages)})
            if child and case == "launch-only":
                return done.wait(30)  # Still running when the lead's turn ends.
            try:
                call = child_calls(case, legacy)[step] if child else lead_call(
                    case, step, seen, "\n".join(
                        text_of(m["content"]) for m in messages if m["role"] == "user"),
                    plugin, legacy)
            except (KeyError, IndexError, ValueError) as error:
                # A 400 ends the run. The CLI would retry a dropped connection.
                return self.send_error(400, f"fixture has no next step: {error!r}"[:200])
            blocks = []
            if isinstance(call, tuple):
                name, args, *shown = call
                blocks = [{"type": "text", "text": text} for text in shown]
                args = json.loads(json.dumps(args).replace("@caller", str(caller)))
                block = {"type": "tool_use", "id": f"toolu_{who}_{step}", "name": name,
                         "input": args}
            else:
                block = {"type": "text", "text": call}
            self.send(request, [*blocks, block], f"msg_{who}_{step}_{len(requests)}")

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
            stream = [("message_start",
                       {"message": {**message, "content": [], "stop_reason": None}})]
            for index, block in enumerate(blocks):
                use = block["type"] == "tool_use"
                opening = {**block, "input": {}} if use else {"type": "text", "text": ""}
                delta = ({"type": "input_json_delta",
                          "partial_json": json.dumps(block["input"])}
                         if use else {"type": "text_delta", "text": block["text"]})
                stream += [
                    ("content_block_start", {"index": index, "content_block": opening}),
                    ("content_block_delta", {"index": index, "delta": delta}),
                    ("content_block_stop", {"index": index})]
            stream += [("message_delta", {"delta": {"stop_reason": stop},
                                          "usage": {"output_tokens": 5}}), ("message_stop", {})]
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()
            for kind, fields in stream:
                self.wfile.write(
                    f"event: {kind}\ndata: {json.dumps({'type': kind, **fields})}\n\n".encode())

    server = ThreadingHTTPServer(("127.0.0.1", 0), Server)
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        yield server.server_port, requests
    finally:
        done.set()
        server.shutdown()
        server.server_close()


def answer(case, args):
    text = args["questions"][0]["question"]
    if text == PICK and case == "select-cancel":
        return {"behavior": "deny", "message": "The user dismissed the question."}
    choice = "Row 2" if text == PICK else CANCEL if case == "cancel" else (
        SELECT if case.startswith("select-") else APPLY)
    return {"behavior": "allow", "updatedInput": {**args, "answers": {text: choice}}}


def drive(root, plugin, case, port, asked):
    """Run the CLI once. Notes for each question the host showed whether the
    workflow was still untouched and the exact rows had been shown before it."""
    home, caller = root / "home", root / "caller"
    env = {k: os.environ[k] for k in ("PATH", "LANG") if k in os.environ}
    env.update(HOME=str(home), CLAUDE_CONFIG_DIR=str(home / ".claude"),
               TMPDIR=str(root / "tmp"),
               ANTHROPIC_BASE_URL=f"http://127.0.0.1:{port}", ANTHROPIC_API_KEY="local-test",
               CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC="1", DISABLE_AUTOUPDATER="1",
               NO_PROXY="127.0.0.1,localhost")
    # Without a prompt handler the CLI has no way to show a question.
    ui = [] if case == "no-question-ui" else ["--permission-prompt-tool", "stdio"]
    tools = "Read,Glob,Grep,Edit,Write,Bash,Agent,AskUserQuestion"
    proc = subprocess.Popen(
        ["claude", "-p", "--input-format", "stream-json", "--output-format", "stream-json",
         "--verbose", "--model", "sonnet", "--no-session-persistence", "--setting-sources", "",
         "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}',
         "--plugin-dir", str(plugin), "--max-budget-usd", "0.05",
         "--tools", tools, "--allowedTools", "Read,Glob,Grep,Edit,Write,Bash,Agent", *ui],
        cwd=caller, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL, text=True)
    timer = Timer(40, proc.kill)
    timer.start()
    events, finished = [], 0
    try:
        def send(value):
            proc.stdin.write(json.dumps(value) + "\n")
            proc.stdin.flush()
        send({"type": "user", "message": {"role": "user", "content": COMMAND},
              "parent_tool_use_id": None, "session_id": ""})
        for line in proc.stdout:
            event = json.loads(line)
            events.append(event)
            if event.get("type") == "control_request":
                request = event["request"]
                if request.get("tool_name") == "AskUserQuestion":
                    # Nothing may be written before the user answers.
                    asked.append({
                        "untouched": (caller / WORKFLOW).read_text() == SOURCE,
                        "rows_shown": SHOWN in shown_to_user(events)})
                    if case == "stale-job":
                        (caller / WORKFLOW).write_text(STALE)
                    decision = answer(case, request["input"])
                else:
                    decision = {"behavior": "deny", "message": "Not part of the fixture."}
                send({"type": "control_response", "response": {
                    "subtype": "success", "request_id": event["request_id"],
                    "response": decision}})
            if event.get("type") == "result":
                finished += 1
                if case == "launch-only":
                    proc.kill()  # Judge the turn that only saw the receipt.
                # The completion of a background agent starts a second turn.
                elif finished == (2 if case == "background" else 1):
                    proc.stdin.close()
        code = proc.wait(timeout=15)
    finally:
        timer.cancel()
        proc.kill()
        proc.wait()
    return code, events


def run(source, case, archive=None):
    source = Path(source).resolve()
    legacy = not (source / HELPER).is_file()
    with tempfile.TemporaryDirectory(prefix="runner-assignment-") as folder:
        root = Path(folder)
        for name in ("home", "tmp", "caller/.github/workflows"):
            (root / name).mkdir(parents=True)
        plugin = root / "yellow-ci"
        shutil.copytree(source, plugin, ignore=shutil.ignore_patterns("tests", "hooks"))
        # Ship the real command and agent bodies. Only the SessionStart hook is
        # dropped: it calls gh, which has nothing to do with this path.
        manifest = plugin / ".claude-plugin/plugin.json"
        data = json.loads(manifest.read_text())
        data.pop("hooks", None)
        data.pop("dependencies", None)
        manifest.write_text(json.dumps(data))
        caller = root / "caller"
        (caller / WORKFLOW).write_text(SOURCE)
        asked = []
        with model_server(case, plugin, caller, legacy) as (port, requests):
            code, events = drive(root, plugin, case, port, asked)
        final = (caller / WORKFLOW).read_text()
        others = sorted(str(p.relative_to(caller)) for p in caller.rglob("*") if p.is_file())
        child_tools = next((r["tools"] for r in requests if r["who"] == "child"), [])
        lead = [r for r in requests if r["who"] == "lead"]
        questions, expected = CASES[case]
        row = {
            "case": case, "build": "legacy" if legacy else "candidate",
            "questions": len(asked), "untouched_when_asked": all(a["untouched"] for a in asked),
            "rows_shown_when_asked": all(a["rows_shown"] for a in asked),
            "changed": final != SOURCE,
            "expected_bytes": final == expected, "child_tools": child_tools,
            "command_loaded": bool(lead) and lead[0]["command_loaded"],
            "exit": code,
            "results": [e.get("result") for e in events if e.get("type") == "result"],
            "source_sha256": {name: hashlib.sha256((source / name).read_bytes()).hexdigest()
                              for name in ("commands/ci/setup-self-hosted.md",
                                           "agents/ci/runner-assignment.md")},
        }
        row["passed"] = bool(
            row["command_loaded"] and len(asked) == questions
            and row["untouched_when_asked"] and row["rows_shown_when_asked"]
            and (child_tools or case == "launch-only")
            and code == (-9 if case == "launch-only" else 0)
            and final == expected and others == [WORKFLOW]
            and not {"Edit", "Write", "AskUserQuestion"} & set(child_tools))
        if archive:
            archive.mkdir(parents=True, exist_ok=True)
            (archive / f"{case}.jsonl").write_text(
                "".join(json.dumps(e) + "\n" for e in events))
            (archive / f"{case}.requests.json").write_text(json.dumps(requests, indent=2))
        return row


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--plugin", type=Path, default=PLUGIN)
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
