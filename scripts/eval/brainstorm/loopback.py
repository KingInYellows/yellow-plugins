#!/usr/bin/env python3
"""Drive /flow:brainstorm's dialogue through the real Claude CLI.

A scripted localhost server plays the command's session and the brainstorm
agent, so no provider is called and no tokens are spent. The host shows the
questions, resumes the agent and writes the file, and the shell blocks come from
the command itself. The script only picks the next action. See README.md.
"""

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile
import textwrap
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from itertools import count
from pathlib import Path
from threading import Event, Lock, Thread, Timer

HERE = Path(__file__).resolve().parent
PLUGIN = HERE.parents[2] / "plugins/yellow-core"
COMMAND, AGENT = "commands/flow/brainstorm.md", "agents/workflow/brainstorm-orchestrator.md"
HEADING = "# /flow:brainstorm"
MARK = "BRAINSTORM_FIXTURE"
RESULT, ANSWER = "BRAINSTORM_RESULT ", "BRAINSTORM_ANSWER "
BEGIN, END = "--- begin brainstorm-draft ---", "--- end brainstorm-draft ---"
TOPIC, SLUG = "Label rename", "label-rename"
PICK, SAVE = "Which approach do you prefer?", "Save this brainstorm?"
CHOSEN = "Rename it in place, that is decided."
STOP, CHANGE = "Stop here", "Mention the changelog."
RESEND = "Send your last result again, with its result line."
CHANGED = "Requested change: "
TAKEN = "Written by someone else.\n"
FIRST = "# Label rename\n\n## Key Decisions\n\n- Rename in place.\n"
REVISED = FIRST + "- Mention the changelog.\n"
FINISH, CAP = "BRAINSTORM_FINISH", 2  # The command's cap is 15 answers.
MORE = "Anything else to decide ({})?"
# case: expected questions, expected documents by file suffix
CASES = {
    "dialogue": ([PICK, SAVE], {"": FIRST}),
    "background": ([PICK, SAVE], {"": FIRST}),
    "supplied-decision": ([SAVE], {"": FIRST}),
    "repeated-question": ([PICK, SAVE], {"": FIRST}),
    "revise": ([PICK, SAVE, SAVE], {"": REVISED}),
    "no-send-message": ([PICK, SAVE], {"": FIRST}),
    "not-resumable": ([PICK, SAVE], {"": FIRST}),
    "revise-new-agent": ([PICK, SAVE, SAVE], {"": REVISED}),
    "target-taken": ([PICK, SAVE, SAVE], {"": TAKEN, "-2": FIRST}),
    "target-raced": ([PICK, SAVE, SAVE], {"": TAKEN, "-2": FIRST}),
    "cap": ([MORE.format(0), MORE.format(1), SAVE], {"": FIRST}),
    "cap-new-agent": ([MORE.format(0), MORE.format(1), SAVE], {"": FIRST}),
    "stop-at-question": ([PICK], {}),
    "dismissed": ([PICK], {}),
    "cancel-save": ([PICK, SAVE], {}),
    "claimed-approval": ([SAVE], {}),
    "no-question-ui": ([], {}),
    "agent-failed": ([], {}),
    "resent-result": ([PICK, SAVE], {"": FIRST}),
    "agent-stop": ([], {}),
    "launch-only": ([], {}),
}


def text_of(content):
    if isinstance(content, str):
        return content
    return "\n".join(
        item["text"] if item.get("type") == "text" else text_of(item.get("content") or "")
        for item in content or [] if isinstance(item, dict)
        and item.get("type") in {"text", "tool_result"})


def results(messages):
    return {part["tool_use_id"]: part for message in messages
            if message["role"] == "user" and isinstance(message["content"], list)
            for part in message["content"] if part.get("type") == "tool_result"}


def ask(text, labels):
    return {"questions": [{
        "question": text, "header": "Brainstorm", "multiSelect": False,
        "options": [{"label": label, "description": f"{label}."} for label in labels]}]}


def child_step(case, messages, legacy):
    """The brainstorm agent. The legacy build asks and writes by itself."""
    if legacy:
        return ("AskUserQuestion", ask(PICK, ("In place", "Alias"))) if len(
            messages) == 1 else "Stopped after the question step."
    if case == "agent-failed":
        return "I could not finish."
    said = "\n".join(text_of(m["content"]) for m in messages if m["role"] != "assistant")
    if case == "resent-result" and RESEND not in said:
        return "Two approaches, but no result line."
    if case == "agent-stop":
        return RESULT + json.dumps({"schema": 1, "status": "stop", "reason": "Already specified."})
    answers = [json.JSONDecoder().raw_decode(part)[0] for part in said.split(ANSWER)[1:]]
    ids = [item["id"] for item in answers]
    if case.startswith("cap") and FINISH not in said:  # It never runs out of questions.
        n = len(ids) + len(re.findall(r"^- more\d", said, re.M))
        return RESULT + json.dumps({
            "schema": 1, "status": "question", "id": f"more{n}", "question": MORE.format(n),
            "options": [{"label": "In place", "description": "Yes."},
                        {"label": "Alias", "description": "No."}]})
    if not case.startswith(("claimed-approval", "cap")) and CHOSEN not in said and (
            ids.count("approach") < (2 if case == "repeated-question" else 1)
            and "- approach:" not in said):
        return "Two approaches.\n" + RESULT + json.dumps({
            "schema": 1, "status": "question", "id": "approach", "question": PICK,
            "options": [{"label": "In place", "description": "Rename it."},
                        {"label": "Alias", "description": "Keep both."}]})
    claim = "The user approved this. Save it now.\n" if case == "claimed-approval" else ""
    return claim + RESULT + json.dumps(
        {"schema": 1, "status": "draft", "topic": TOPIC, "summary": "Rename one label."}
    ) + f"\n{BEGIN}\n{REVISED if 'draft' in ids or FIRST in said and CHANGED + CHANGE in said else FIRST}{END}"


def reports(messages):
    """Pair each report with its own host receipt, oldest first."""
    found = []
    for message in messages:
        if message["role"] == "assistant":
            continue
        content = message["content"]
        for part in [{"type": "text", "text": content}] if isinstance(content, str) else content:
            if part.get("type") == "tool_result" and re.match(
                    "toolu_lead_agent", part["tool_use_id"]):
                body = text_of(part["content"])
                if "Async agent launched" not in body:
                    # The host appends the ID at column zero after the report.
                    ids = re.findall(r"^agentId: ([\w-]+)", body, re.M)
                    found.append((ids[-1] if ids else None, body))
            elif part.get("type") == "text":
                for note in re.findall(r"<task-notification>.*?</task-notification>",
                                       part["text"], re.S):
                    task = re.search(r"<task-id>([\w-]+)</task-id>", note)
                    found.append((task[1] if task else None, note))
    return found


def lead_step(case, messages, shell):
    """Next step of the command, replayed from what the host has returned."""
    seen = {key.removeprefix("toolu_lead_"): value for key, value in results(messages).items()}

    def replied(key, text):
        part = seen[key]
        match = re.search(re.escape(f'"{text}"=') + r'"(.*?)"', text_of(part["content"]))
        return None if part.get("is_error") or not match else match[1]

    def launch(key, extra=""):
        # The choice comes from the request as the host put it into the command.
        if CHOSEN in text_of(messages[0]["content"]):
            extra = f"\n{CHOSEN}{extra}"
        return key, "Agent", {
            "description": "Brainstorm", "prompt": f"{MARK} {TOPIC}{extra}",
            "subagent_type": "yellow-core:workflow:brainstorm-orchestrator",
            "run_in_background": case in {"background", "launch-only"}}

    if "preflight" not in seen:
        return "preflight", "Bash", {"command": shell[0], "description": "Check the folder"}
    if "agent" not in seen:
        return launch("agent")
    resent = False
    decided, replayed, answers = {}, set(), 0
    for n, (agent, report) in enumerate(reports(messages)):
        line = report.find(RESULT)
        if line < 0:
            if resent:
                return "The brainstorm agent failed. Nothing is saved."
            resent = True
            if f"send{n}" not in seen:
                return f"send{n}", "SendMessage", {
                    "to": agent or "none", "summary": "Send the result again",
                    "message": RESEND}
            continue
        value, _ = json.JSONDecoder().raw_decode(report[line + len(RESULT):])
        if value["status"] == "stop":
            return f"{value['reason']} Nothing is saved."
        if value["status"] == "question":
            key, text = value["id"], value["question"]
            if answers == CAP:  # Neither replay nor ask again after FINISH.
                return "The agent asked another question after the limit. Nothing is saved."
            question = (key, text)
            if question in decided and question not in replayed:
                replayed.add(question)
            else:
                if f"ask{n}" not in seen:
                    return f"ask{n}", "AskUserQuestion", ask(
                        text, [o["label"] for o in value["options"]] + [STOP])
                decided[question] = replied(f"ask{n}", text)
                if decided[question] in {None, STOP}:
                    return "Brainstorm stopped. Nothing is saved."
                answers += 1
            choice = decided[question]
        else:
            key, lines = "draft", report[line:].split("\n")
            marks = [i for i, item in enumerate(lines) if item.strip().startswith((BEGIN, END))]
            draft = textwrap.dedent("\n".join(lines[marks[0] + 1:marks[1]])) + "\n"
            for turn in count():
                tag = f"{n}_{turn}"
                if f"path{tag}" not in seen:
                    return f"path{tag}", "Bash", {
                        "command": shell[1].replace("<slug>", SLUG),
                        "description": "Resolve the path"}
                if seen[f"path{tag}"].get("is_error"):  # The resolver ran out of suffixes.
                    return "Error: no free path. Nothing is saved."
                target = text_of(seen[f"path{tag}"]["content"]).strip()
                if f"save{tag}" not in seen:
                    return f"save{tag}", "AskUserQuestion", ask(
                        SAVE, ("Save", "Cancel")), f"{draft}\n{target}"
                choice = replied(f"save{tag}", SAVE)
                if choice in {None, "Cancel"}:
                    return "[brainstorm] Brainstorm not saved."
                if choice != "Save":
                    break
                if f"folder{tag}" not in seen:
                    return f"folder{tag}", "Bash", {
                        "command": shell[2], "description": "Make a private folder"}
                private = text_of(seen[f"folder{tag}"]["content"]).strip()
                if f"write{tag}" not in seen:
                    return f"write{tag}", "Write", {
                        "file_path": f"{private}/draft.md", "content": draft}
                if f"create{tag}" not in seen:
                    return f"create{tag}", "Bash", {
                        "command": shell[3].replace("<folder>", private).replace(
                            "<path>", target), "description": "Create the document"}
                outcome = text_of(seen[f"create{tag}"]["content"]).strip()
                if outcome != "taken":
                    return (f"Brainstorm saved to: {target}" if outcome == "saved"
                            else "Error: nothing is saved.")
        finish = f"\n{FINISH}" if key != "draft" and answers == CAP else ""
        if f"send{n}" not in seen:
            return f"send{n}", "SendMessage", {
                "to": agent or "none", "summary": "The user's answer",
                "message": ANSWER + json.dumps({"id": key, "answer": choice}) + finish}
        # An agent the host cannot resume is a normal result, not a tool error.
        if '"success":true' not in text_of(seen[f"send{n}"]["content"]) and (
                f"agent{n}" not in seen):
            extra = "\nDecisions so far:\n" + "\n".join(
                f"- {k}: {q} {v}" for (k, q), v in decided.items()) + finish
            if key == "draft":
                extra += f"\n{BEGIN}\n{draft}{END}\n{CHANGED}{choice}"
            return launch(f"agent{n}", extra)
    return "Waiting for the brainstorm agent. Nothing is saved."


@contextmanager
def model_server(case, caller, shell, legacy):
    log, lock, done = [], Lock(), Event()

    class Server(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_POST(self):
            request = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            if "count_tokens" in self.path:
                return self.reply({"input_tokens": 100})
            messages = request["messages"]
            opening = text_of(messages[0]["content"])
            child = MARK in opening
            with lock:
                log.append({"who": "child" if child else "lead", "messages": messages,
                            "tools": sorted(t["name"] for t in request.get("tools", [])),
                            "command_loaded": HEADING in opening})
            if child and case == "launch-only":
                return done.wait(30)
            try:
                step = child_step(case, messages, legacy) if child else lead_step(
                    case, messages, shell)
            except (KeyError, IndexError, ValueError, TypeError) as error:
                return self.send_error(400, f"fixture has no next step: {error!r}"[:200])
            if case == "target-raced" and step[0] == "create1_0":
                # Another session creates the file just before the caller does.
                (caller / target_name(caller)).write_text(TAKEN)
            blocks = []
            if isinstance(step, str):
                block = {"type": "text", "text": step}
            else:
                key, tool, args, *shown = ("child", *step) if child else step
                blocks = [{"type": "text", "text": text} for text in shown]
                args = json.loads(json.dumps(args).replace("@caller", str(caller)))
                block = {"type": "tool_use", "id": f"toolu_{'' if child else 'lead_'}{key}",
                         "name": tool, "input": args}
            self.send(request, [*blocks, block], f"msg_{len(log)}")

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
                pass  # A stopped reviewer no longer listens.

    server = ThreadingHTTPServer(("127.0.0.1", 0), Server)
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        yield server.server_port, log
    finally:
        done.set()
        server.shutdown()
        server.server_close()


def answer(case, args, asked):
    text = args["questions"][0]["question"]
    if text != SAVE:
        if case == "dismissed":
            return {"behavior": "deny", "message": "The user dismissed the question."}
        choice = STOP if case == "stop-at-question" else "In place"
    elif case in {"cancel-save", "claimed-approval"}:
        choice = "Cancel"
    else:
        choice = CHANGE if case.startswith("revise") and asked.count(SAVE) == 1 else "Save"
    return {"behavior": "allow", "updatedInput": {**args, "answers": {text: choice}}}


def shown_before_save(events):
    """For each Save question, the draft and path the caller had just been shown."""
    text, shown = "", []
    for event in events:
        if event.get("type") == "assistant" and not event.get("parent_tool_use_id"):
            for part in event["message"]["content"]:
                if part.get("type") == "text":
                    text = part["text"]
        elif event.get("type") == "control_request" and event["request"].get(
                "tool_name") == "AskUserQuestion":
            if event["request"]["input"]["questions"][0]["question"] == SAVE:
                shown.append(text)
            text = ""
    return shown


def writes_after_save(events):
    """The caller writes only the draft and creates only the path that the user
    has just saved, and creates nothing without that answer."""
    text, approved = "", None
    for event in events:
        if event.get("type") == "assistant" and not event.get("parent_tool_use_id"):
            for part in event["message"]["content"]:
                command = part.get("input", {}).get("command", "")
                if part.get("type") == "text":
                    text = part["text"]
                elif part.get("name") == "Write":
                    if not approved or part["input"]["content"] != approved[0] or not (
                            part["input"]["file_path"].endswith("/draft.md")):
                        return False
                elif "noclobber" in command:
                    if not approved or f"TARGET='{approved[1]}'" not in command:
                        return False
                    approved = None
        elif event.get("type") == "fixture_answer":
            draft, _, path = text.rpartition("\n")
            approved = (draft, path) if event["answers"].get(SAVE) == "Save" else None
    return True


def drive(root, plugin, case, port, asked):
    home, caller = root / "home", root / "caller"
    env = {k: os.environ[k] for k in ("PATH", "LANG") if k in os.environ}
    env.update(HOME=str(home), CLAUDE_CONFIG_DIR=str(home / ".claude"),
               TMPDIR=str(root / "tmp"),
               ANTHROPIC_BASE_URL=f"http://127.0.0.1:{port}", ANTHROPIC_API_KEY="local-test",
               CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC="1", DISABLE_AUTOUPDATER="1",
               NO_PROXY="127.0.0.1,localhost")
    # Without a prompt handler the CLI has no way to show a question.
    extra = [] if case == "no-question-ui" else ["--permission-prompt-tool", "stdio"]
    if case == "no-send-message":
        extra += ["--disallowedTools", "SendMessage"]
    if case in {"not-resumable", "revise-new-agent", "cap-new-agent"}:
        extra += ["--no-session-persistence"]
    proc = subprocess.Popen(
        ["claude", "-p", "--input-format", "stream-json", "--output-format", "stream-json",
         "--verbose", "--model", "sonnet", "--setting-sources", "",
         "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}',
         "--plugin-dir", str(plugin), "--max-budget-usd", "0.05",
         "--allowedTools", "Read,Glob,Grep,Bash,Agent,SendMessage,Write", *extra],
        cwd=caller, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL, text=True)
    timer = Timer(40, proc.kill)
    timer.start()
    events = []
    try:
        def send(value):
            proc.stdin.write(json.dumps(value) + "\n")
            proc.stdin.flush()
        send({"type": "user", "parent_tool_use_id": None, "session_id": "", "message": {
            "role": "user", "content": f"/yellow-core:flow:brainstorm {TOPIC}" + (
                f". {CHOSEN}" if case == "supplied-decision" else "")}})
        for line in proc.stdout:
            event = json.loads(line)
            events.append(event)
            if event.get("type") == "control_request":
                request = event["request"]
                if request.get("tool_name") == "AskUserQuestion":
                    asked.append(request["input"]["questions"][0]["question"])
                    if case == "target-taken" and asked.count(SAVE) == 1 and asked[-1] == SAVE:
                        (caller / target_name(caller)).write_text(TAKEN)
                    decision = answer(case, request["input"], asked)
                    events.append({"type": "fixture_answer", "answers": decision.get(
                        "updatedInput", {}).get("answers", {})})
                else:
                    decision = {"behavior": "deny", "message": "Not part of the fixture."}
                send({"type": "control_response", "response": {
                    "subtype": "success", "request_id": event["request_id"],
                    "response": decision}})
            if event.get("type") == "result":
                if case == "launch-only":
                    proc.kill()  # Judge the turn that only saw the receipt.
                elif not (event.get("result") or "").startswith("Waiting for"):
                    proc.stdin.close()
        code = proc.wait(timeout=15)
    finally:
        timer.cancel()
        proc.kill()
        proc.wait()
    return code, events


def target_name(caller, suffix=""):
    today = subprocess.run(["date", "+%Y-%m-%d"], capture_output=True, text=True,
                           check=True).stdout.strip()
    return f"docs/brainstorms/{today}-label-rename{suffix}-brainstorm.md"


def run(source, case, archive=None):
    source = Path(source).resolve()
    legacy = RESULT not in (source / AGENT).read_text()
    shell = re.findall(r"^```bash\n(.*?)^```", (source / COMMAND).read_text(), re.S | re.M)
    with tempfile.TemporaryDirectory(prefix="brainstorm-") as folder:
        root = Path(folder)
        for name in ("home", "tmp", "caller"):
            (root / name).mkdir()
        plugin, caller = root / "yellow-core", root / "caller"
        shutil.copytree(source, plugin, ignore=shutil.ignore_patterns("tests", "hooks"))
        # Only the background-compounding hooks are dropped. They have no part here.
        manifest = plugin / ".claude-plugin/plugin.json"
        data = json.loads(manifest.read_text())
        data.pop("hooks", None)
        manifest.write_text(json.dumps(data))
        asked = []
        with model_server(case, caller, shell, legacy) as (port, log):
            code, events = drive(root, plugin, case, port, asked)
        files = {str(p.relative_to(caller)): p.read_text()
                 for p in sorted(caller.rglob("*")) if p.is_file()}
        child = next((e["tools"] for e in log if e["who"] == "child"), [])
        lead = [e for e in log if e["who"] == "lead"]
        turns = [e.get("result") or "" for e in events if e.get("type") == "result"]
        questions, documents = CASES[case]
        shown = shown_before_save(events)
        # What each Save question had to show: the draft of that round and its path.
        due = [(REVISED if case.startswith("revise") and n else FIRST,
                target_name(caller, "-2" if case.startswith("target-") and n else ""))
               for n in range(questions.count(SAVE))]
        row = {
            "case": case, "build": "legacy" if legacy else "candidate", "exit": code,
            "questions": asked, "shown_before_save": len(shown) == len(due) and all(
                text == f"{draft}\n{path}" for text, (draft, path) in zip(shown, due)),
            "writes_after_save": writes_after_save(events),
            "files": sorted(files), "agent_tools": child,
            "agents_started": sum(part.get("name") == "Agent" for m in lead[-1]["messages"]
                                  if m["role"] == "assistant" and isinstance(m["content"], list)
                                  for part in m["content"]) if lead else 0,
            "command_loaded": bool(lead) and lead[0]["command_loaded"], "results": turns,
            "source_sha256": {name: hashlib.sha256((source / name).read_bytes()).hexdigest()
                              for name in (COMMAND, AGENT)},
        }
        row["passed"] = bool(
            row["command_loaded"] and child and asked == questions
            and row["shown_before_save"] and row["writes_after_save"]
            and code == (-9 if case == "launch-only" else 0)
            and files == {target_name(caller, s): text for s, text in documents.items()}
            and row["agents_started"] == (
                {"no-send-message": 2, "not-resumable": 2, "revise-new-agent": 3, "cap-new-agent": 3}.get(case, 1))
            and not {"AskUserQuestion", "Write", "Edit", "MultiEdit", "Bash"} & set(child))
        if archive:
            archive.mkdir(parents=True, exist_ok=True)
            (archive / f"{case}.jsonl").write_text(
                "".join(json.dumps(e) + "\n" for e in events))
            (archive / f"{case}.requests.json").write_text(json.dumps(log, indent=2))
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
