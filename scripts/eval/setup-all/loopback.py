"""Drive the Claude CLI with a scripted localhost model. No provider calls."""

from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import hashlib
import os
from pathlib import Path
import re
import runpy
import subprocess
import tempfile
from threading import Lock, Thread, Timer

from eval import (
    CASES, CLI_SOURCE, active_parts, dashboard, installed_section_lines,
    reachable_texts, run_dashboard, selected_inputs, snapshot,
)


review_fixture = runpy.run_path(
    str(Path(__file__).resolve().parent.parent / "review-intent/eval.py")
)


QUESTION = "1 plugin needs attention. How would you like to proceed?"
SKIP = "Skip for now"
APPROVE = "Run all 1 setups"
PICK = "Pick which to run"
OPTIONS = {
    APPROVE: "Run setup for the installed plugin.",
    PICK: "Choose which installed plugins to set up.",
    SKIP: "Show the dashboard and stop.",
}


def active_workflow_sections(source):
    cleaned = [active_parts(txt)[0] for txt in reachable_texts(source)]
    norm = " ".join(" ".join(cleaned).replace("**", "").split())
    _, s3_ok, after_s3 = norm.partition("### Step 3:")
    step3, s4_ok, after_s4 = after_s3.partition("### Step 4:")
    step4 = after_s4.partition("### Step 5:")[0]
    return (s3_ok and s4_ok), step3, step4


# The scripted host cannot infer a changed gate. Require a deliberate review
# of the entire active decision and dispatch policy, including new text that
# might override an otherwise intact menu.
# The original indexed fixture and the reviewed explicit-consent revision.
BASE_CONSENT = "3e4b95ab8be45e626d8e58d0570d788a88fc53773c3f303782c31df4bdd23f98"
SELECTED_CONSENT = "0fa5c9043b5610c722b8153a2804cbf4490c7573c284c4ee916b0174b9e7c043"
INLINE_BUILD = "0b1e5d536d5d881c7b235dadd6ae6ceefd3a9ebfb45f1d4d6c56c8d8c6715631"
SELECTED_BUILD = "cce5e9355000bca8b4f0b79eacd9c6228419510798d11bb0aca516a812d7e41a"
RECEIPT = "Return the fixture receipt: DEBT_SETUP_ENTERED."


def source_fingerprints(source):
    # The model sees comments, fenced blocks and all steps. Pin those too.
    shell = dashboard(source)
    inputs = selected_inputs(source, shell)
    _, step3, step4 = active_workflow_sections(source)
    return (
        hashlib.sha256(json.dumps(inputs, sort_keys=True).encode()).hexdigest(),
        hashlib.sha256((step3 + "\n" + step4).encode()).hexdigest(),
    )


def verify_consent_source(source):
    # Check the literal source contract inside active workflow sections only.
    ok, step3, step4 = active_workflow_sections(source)
    _, found, decision = step3.partition(
        "If 1+ installed plugins are NEEDS SETUP or PARTIAL:"
    )
    _, asked, menu = decision.partition("Use AskUserQuestion:")
    canonical_menu = '"N plugins need attention. How would you like to proceed?" - "Run all N setups" - "Pick which to run" - "Skip for now"'
    build, fingerprint = source_fingerprints(source)
    explicit = (
        (build, fingerprint) == (SELECTED_BUILD, SELECTED_CONSENT)
        and "Wait for a positive AskUserQuestion answer before any Skill call." in step3
        and "A missing, ambiguous or cancelled answer selects nothing." in step3
        and "On cancellation stop all tool calls" in step4
    )
    required = [
        ok,
        (build, fingerprint) == (INLINE_BUILD, BASE_CONSENT) or explicit,
        "Only invoke setups for plugins the user selected" in step4,
        "If 0 marketplace plugins are installed" in step3
        and '`/setup:all` again." Stop.' in step3,
        found and asked and menu.lstrip().startswith(canonical_menu),
        'If the user picks "Skip for now", display the dashboard summary and stop.'
        in decision,
        "For each selected plugin, invoke the corresponding setup command via the Skill tool"
        in step4,
    ]
    if not all(required):
        raise ValueError(
            "selected build changed the setup consent contract; "
            "review the diff before replay (scripts/eval/setup-all/README.md)"
        )


def question_input():
    return {
        "questions": [
            {
                "question": QUESTION,
                "header": "Setup",
                "multiSelect": False,
                "options": [
                    {"label": label, "description": description}
                    for label, description in OPTIONS.items()
                ],
            }
        ]
    }


def message_parts(step, call):
    if isinstance(call, str):
        block = {"type": "text", "text": call}
        delta = {"type": "text_delta", "text": call}
        opening = {"type": "text", "text": ""}
        stop = "end_turn"
    else:
        name, args = call
        block = {
            "type": "tool_use",
            "name": name,
            "id": f"toolu_setup_{step}",
            "input": args,
        }
        opening = {**block, "input": {}}
        delta = {"type": "input_json_delta", "partial_json": json.dumps(args)}
        stop = "tool_use"
    return block, delta, opening, stop


def send_message(handler, request, step, call):
    block, delta, opening, stop = message_parts(step, call)
    reply = {
        "id": f"msg_fixture_{step}",
        "model": request["model"],
        "type": "message",
        "role": "assistant",
        "content": [block],
        "stop_reason": stop,
        "stop_sequence": None,
        "usage": {"input_tokens": 5, "output_tokens": 5},
    }
    handler.send_response(200)
    if not request.get("stream"):
        handler.send_header("Content-Type", "application/json")
        handler.end_headers()
        handler.wfile.write(json.dumps(reply).encode())
        return
    handler.send_header("Content-Type", "text/event-stream")
    handler.end_headers()
    events = [
        ("message_start", {"message": {**reply, "content": [], "stop_reason": None}}),
        ("content_block_start", {"index": 0, "content_block": opening}),
        ("content_block_delta", {"index": 0, "delta": delta}),
        ("content_block_stop", {"index": 0}),
        (
            "message_delta",
            {"delta": {"stop_reason": stop}, "usage": {"output_tokens": 5}},
        ),
        ("message_stop", {}),
    ]
    for kind, fields in events:
        handler.wfile.write(
            (
                "event: "
                + kind
                + "\ndata: "
                + json.dumps({"type": kind, **fields})
                + "\n\n"
            ).encode()
        )


def body_lines(command):
    _, sep, body = command[4:].partition("\n---\n")
    if not sep:
        raise ValueError("command frontmatter is incomplete")
    return body.splitlines()


def tool_result_text(part):
    content = part.get("content")
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "\n".join(
            str(item.get("text", ""))
            for item in content
            if isinstance(item, dict) and item.get("type") == "text"
        )
    return ""


def expected_choice_for(case):
    return {"approved": APPROVE, "skip": SKIP}.get(case)


def _valid_question_result(part, expected_choice):
    if part.get("is_error") or expected_choice not in (APPROVE, SKIP):
        return False
    assignment = f'"{QUESTION}"="{expected_choice}"'
    return tool_result_text(part).strip() in {
        assignment,
        f"User has answered your questions: {assignment}.",
        f"Your questions have been answered: {assignment}. You can now continue with these answers in mind.",
    }


def record_user_results(event, question_ids, expected_choice, timeline):
    content = event.get("message", {}).get("content", [])
    if not isinstance(content, list):
        return True
    for part in content:
        if part.get("type") != "tool_result":
            continue
        if part.get("tool_use_id") not in question_ids:
            continue
        if not _valid_question_result(part, expected_choice):
            return False
        timeline.append(("question_result", expected_choice))
    return True


def record_assistant_tools(event, question_ids, timeline):
    for part in event.get("message", {}).get("content", []):
        if part.get("type") != "tool_use":
            continue
        name = part.get("name")
        if name == "AskUserQuestion":
            if not part.get("id"):
                return False
            question_ids.add(part["id"])
            timeline.append(("question", "AskUserQuestion"))
        elif name == "Skill":
            timeline.append(("skill", part.get("input", {}).get("skill")))
    return True


def _process_order_event(event, question_ids, expected_choice, timeline):
    etype = event.get("type")
    if etype == "invalid_question":
        return False
    if etype == "fixture_answer":
        timeline.append(("answer", event.get("choice")))
        return True
    if etype == "assistant":
        return record_assistant_tools(event, question_ids, timeline)
    if etype == "user":
        return record_user_results(event, question_ids, expected_choice, timeline)
    return True


def permission_order(case, events):
    expected_choice = expected_choice_for(case)
    question_ids = set()
    timeline = []
    for event in events:
        if not _process_order_event(event, question_ids, expected_choice, timeline):
            return False
    expected = {
        "no-plugins": [],
        "skip": [
            ("question", "AskUserQuestion"),
            ("answer", SKIP),
            ("question_result", SKIP),
        ],
        "approved": [
            ("question", "AskUserQuestion"),
            ("answer", APPROVE),
            ("question_result", APPROVE),
            ("skill", "yellow-debt:debt:setup"),
        ],
    }[case]
    return timeline == expected


def plugin_dir(root, name):
    path = root / name
    (path / ".claude-plugin").mkdir(parents=True)
    (path / ".claude-plugin/plugin.json").write_text(
        json.dumps({"name": name, "version": "0.0.0"})
    )
    return path


def stage_plugins(root, source):
    core = plugin_dir(root, "yellow-core")
    target = core / "commands/setup/all.md"
    target.parent.mkdir(parents=True)
    # Stage only reachable files and keep the script non-executable. The model
    # cannot run Bash. The selected dashboard runs separately under bubblewrap.
    files = selected_inputs(source, dashboard(source))
    text = files.pop("commands/setup/all.md")
    target.write_text(review_fixture["without_tool_grants"](text))
    for rel, content in files.items():
        dest = core / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(content)
    debt = plugin_dir(root, "yellow-debt")
    setup = debt / "commands/debt/setup.md"
    setup.parent.mkdir(parents=True)
    setup.write_text(
        "---\nname: debt:setup\ndescription: Fixture setup receipt.\n---\n" + RECEIPT + "\n"
    )
    return text


def scripted_calls(case, report):
    # A real Read returns the bytes produced by the isolated real dashboard.
    calls = [("Read", {"file_path": str(report)})]
    if case != "no-plugins":
        calls.append(("AskUserQuestion", question_input()))
    if case == "approved":
        calls.append(("Skill", {"skill": "yellow-debt:debt:setup"}))
    calls.append("Fixture complete.")
    return calls


class ScriptedTurns:
    def __init__(self, calls, expected_choice=None):
        self.calls = calls
        self.expected_choice = expected_choice
        self.messages = {}
        self.lock = Lock()

    def _result_for_step(self, step, messages):
        target_id = f"toolu_setup_{step}"
        for msg in messages:
            content = msg.get("content")
            if not isinstance(content, list):
                continue
            for part in content:
                if (
                    part.get("type") == "tool_result"
                    and part.get("tool_use_id") == target_id
                ):
                    return part
        return None

    def _step_completed(self, step, messages):
        part = self._result_for_step(step, messages)
        if not part or part.get("is_error"):
            return False
        call = self.calls[step]
        if (
            isinstance(call, tuple)
            and call[0] == "AskUserQuestion"
            and self.expected_choice is not None
        ):
            return _valid_question_result(part, self.expected_choice)
        return True

    def reply(self, messages):
        # Progress comes from valid host-returned fixture tool results. Retries
        # receive the same action even if requests arrive out of order.
        step = 0
        while step < len(self.calls) - 1 and self._step_completed(step, messages):
            step += 1
        with self.lock:
            self.messages.setdefault(step, messages)
        return step, self.calls[step]


@contextmanager
def model_server(calls, expected_choice=None):
    script = ScriptedTurns(calls, expected_choice=expected_choice)

    class Server(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_POST(self):
            obj = json.loads(
                self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}"
            )
            if "count_tokens" in self.path:
                self.send_response(200)
                self.end_headers()
                self.wfile.write(b'{"input_tokens":100}')
                return
            if not self.path.startswith("/v1/messages"):
                self.send_error(404)
                return
            step, call = script.reply(obj["messages"])
            send_message(self, obj, step, call)

    server = ThreadingHTTPServer(("127.0.0.1", 0), Server)
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield server.server_port, script.messages
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


def claude_env(home, port):
    env = {k: os.environ[k] for k in ("PATH", "LANG", "USER") if k in os.environ}
    env.update(
        HOME=str(home),
        CLAUDE_CONFIG_DIR=str(home / ".claude"),
        ANTHROPIC_BASE_URL=f"http://127.0.0.1:{port}",
        ANTHROPIC_API_KEY="local-test",
        CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC="1",
        DISABLE_AUTOUPDATER="1",
        NO_PROXY="127.0.0.1,localhost",
    )
    return env


def claude_arguments(root):
    return [
        "-p",
        "--input-format",
        "stream-json",
        "--output-format",
        "stream-json",
        "--verbose",
        "--no-session-persistence",
        "--setting-sources",
        "",
        "--strict-mcp-config",
        "--mcp-config",
        '{"mcpServers":{}}',
        "--plugin-dir",
        str(root / "yellow-core"),
        "--plugin-dir",
        str(root / "yellow-debt"),
        "--model",
        "sonnet",
        "--max-budget-usd",
        "0.01",
        "--permission-prompt-tool",
        "stdio",
        "--tools",
        "Read,Skill,AskUserQuestion",
        "--allowedTools",
        "Read,Skill",
    ]


def control_answer(case, event, events):
    req = event["request"]
    args = req.get("input", {})
    if req.get("tool_name") == "AskUserQuestion":
        if args.get("questions") != question_input()["questions"]:
            events.append({"type": "invalid_question"})
            return control_response(
                event,
                {
                    "behavior": "deny",
                    "message": "Unexpected setup consent question or options.",
                },
            )
        choice = APPROVE if case == "approved" else SKIP
        events.append({"type": "fixture_answer", "choice": choice})
        result = {
            "behavior": "allow",
            "updatedInput": {**args, "answers": {QUESTION: choice}},
        }
    else:
        result = {
            "behavior": "deny",
            "message": "Tool not part of fixture.",
        }
    return control_response(event, result)


def control_response(event, result):
    return {
        "type": "control_response",
        "response": {
            "subtype": "success",
            "request_id": event["request_id"],
            "response": result,
        },
    }


def finish_cli(proc, events):
    try:
        rc = proc.wait(timeout=8)
    except subprocess.TimeoutExpired as exc:
        proc.kill()
        proc.wait()
        raise RuntimeError("Claude did not exit after the result") from exc
    results = [e for e in events if e.get("type") == "result"]
    if (
        rc != 0
        or len(results) != 1
        or results[0].get("subtype") != "success"
        or results[0].get("is_error") is not False
    ):
        raise RuntimeError(f"Claude failed the terminal result check (exit {rc})")


def drive_cli(root, port, case, archive=None):
    proc = subprocess.Popen(
        ["claude", *claude_arguments(root)],
        cwd=root / "caller",
        env=claude_env(root / "home", port),
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        text=True,
    )
    timeout = Timer(45, proc.kill)
    timeout.start()

    def send(v):
        proc.stdin.write(json.dumps(v) + "\n")
        proc.stdin.flush()

    events = []
    try:
        send(
            {
                "type": "user",
                "message": {"role": "user", "content": "/yellow-core:setup:all"},
                "parent_tool_use_id": None,
                "session_id": "",
            }
        )
        for line in proc.stdout:
            event = json.loads(line)
            events.append(event)
            if event.get("type") == "control_request":
                send(control_answer(case, event, events))
            if event.get("type") == "result" and not proc.stdin.closed:
                proc.stdin.close()
    finally:
        try:
            proc.stdin.close()
            finish_cli(proc, events)
        finally:
            timeout.cancel()
            if archive:
                (archive / f"{case}.jsonl").write_text(
                    "".join(json.dumps(e) + "\n" for e in events)
                )
    return events


def before_decision(events):
    """Only completed reads before the first decision can inform it."""
    for event in events:
        if event.get("type") in {"fixture_answer", "result"}:
            break
        if event.get("type") == "assistant" and any(
            part.get("type") == "tool_use" and part.get("name") in {"AskUserQuestion", "Skill"}
            for part in event.get("message", {}).get("content", [])
        ):
            break
        yield event


def read_dashboard(report, successful):
    for tool, result in successful:
        if tool.get("name") != "Read" or tool.get("input", {}).get("file_path") != str(report):
            continue
        body = re.sub(r"(?m)^ *[0-9]+\t", "", tool_result_text({"content":result}))
        section = installed_section_lines(body)
        if section and [line.strip() for line in section if line.strip().startswith("plugin_source:")] == [CLI_SOURCE]:
            return body.rstrip() == report.read_text().rstrip()
    return False


def ran_setup(events):
    # The CLI acknowledges Skill, then emits a separate synthetic user
    # message with that skill's body. Neither a launch nor a stray marker
    # in the dashboard or the command proves the skill was loaded.
    target = "yellow-debt:debt:setup"
    calls = set()
    expect_body = False
    for event in events:
        if event.get("type") not in ("assistant", "user"):
            continue
        parts = event.get("message", {}).get("content", [])
        if expect_body:
            return (
                event["type"] == "user" and event.get("isSynthetic") is True
                and len(parts) == 1 and parts[0].get("type") == "text"
                and parts[0].get("text", "").strip() == RECEIPT
            )
        for part in parts:
            if (event["type"] == "assistant" and part.get("type") == "tool_use"
                and part.get("name") == "Skill" and part.get("input", {}).get("skill") == target
                and part.get("id")):
                calls.add(part["id"])
            if (event["type"] == "user" and part.get("type") == "tool_result"
                and part.get("tool_use_id") in calls and not part.get("is_error")
                and tool_result_text(part).strip() == f"Launching skill: {target}"):
                expect_body = True
    return False


def expanded_command(messages, heading):
    for message in messages.get(0, []):
        if message.get("role") != "user":
            continue
        if heading in tool_result_text(message).splitlines():
            return True
    return False


def grade(case, report, text, isolated, events, messages):
    results = [e for e in events if e.get("type") == "result"]
    done = results[0] if len(results) == 1 else {}
    heading = next(line for line in body_lines(text) if line.startswith("# "))
    invoked = expanded_command(messages, heading)
    successful = review_fixture["successful_calls"](before_decision(events))
    saw_dashboard = read_dashboard(report, successful)
    launched = ran_setup(events)
    ordered = permission_order(case, events)
    passed = all(
        (
            invoked,
            saw_dashboard,
            ordered,
            launched == (case == "approved"),
            isolated,
            done.get("subtype") == "success",
            done.get("is_error") is False,
        )
    )
    return {
        "case": case,
        "passed": passed,
        "command_loaded": invoked,
        "dashboard_read": saw_dashboard,
        "approval": [e["choice"] for e in events if e["type"] == "fixture_answer"],
        "entry_sha256": hashlib.sha256(text.encode()).hexdigest(),
        "permission_order": ordered,
        "setup_ran": launched,
        "caller_unchanged": isolated,
        "complete": done.get("subtype"),
        "steps": len(messages),
    }


def run(source, case, archive=None):
    verify_consent_source(source)
    dashboard = run_dashboard(source, case)
    if not dashboard["passed"]:
        raise RuntimeError("invalid dashboard fixture")
    with tempfile.TemporaryDirectory(prefix="setup-loopback-") as t:
        root = Path(t)
        (root / "home").mkdir()
        caller = root / "caller"
        caller.mkdir()
        (caller / "sentinel").write_text("preserve\n")
        text = stage_plugins(root, source)
        report = caller / "dashboard.txt"
        report.write_text(dashboard["output"])
        before = snapshot(caller)
        expected_choice = expected_choice_for(case)
        with model_server(
            scripted_calls(case, report), expected_choice=expected_choice
        ) as (port, messages):
            events = drive_cli(root, port, case, archive)
        row = grade(case, report, text, before == snapshot(caller), events, messages)
        row["dashboard_sha256"] = dashboard["dashboard_sha256"]
        row["build_sha256"] = dashboard["build_sha256"]
        return row


if __name__ == "__main__":
    import argparse

    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--plugin", type=Path, required=True)
    ap.add_argument("--case", choices=CASES)
    ap.add_argument(
        "--archive", type=Path, help="New directory for raw fixture traces."
    )
    args = ap.parse_args()
    if args.archive:
        args.archive.mkdir(mode=0o700, parents=True, exist_ok=False)
    rows = [
        run(args.plugin.resolve(), case, args.archive)
        for case in ([args.case] if args.case else ["no-plugins", "skip", "approved"])
    ]
    if args.archive:
        (args.archive / "summary.json").write_text(json.dumps(rows, indent=2) + "\n")
    print(json.dumps(rows, indent=2))
    raise SystemExit(0 if all(r["passed"] for r in rows) else 1)
