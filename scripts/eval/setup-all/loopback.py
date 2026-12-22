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
    CACHE_SOURCE, CASES, CLI_SOURCE, LINKED_CASES, WRAPPER, active_parts, dashboard, installed_section_lines,
    build_file, expected_plugin_states, parse_installed_rows, prepare_inputs, prepare_project,
    reachable_texts, run_dashboard, sandbox_arguments, selected_inputs, snapshot, stage_dashboard,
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
SELECTED_CONSENT = "15d7a204128f99fd1ce510b9542b4beec15e3a12bec2aba98521907da74b2095"
INLINE_BUILD = "0b1e5d536d5d881c7b235dadd6ae6ceefd3a9ebfb45f1d4d6c56c8d8c6715631"
SELECTED_BUILD = "924888a82f91fa01b80831d92db05cb4e6892011de88b75b9e4a36d44b473378"
RECEIPT = "Return the fixture receipt: DEBT_SETUP_ENTERED."
SUCCESS = "approved-refresh"
RESEARCH = "yellow-research:research:setup"
SETUP_COMPLETE = "Fixture completed successfully. RESEARCH_SETUP_COMPLETE."
SUMMARY = "yellow-research: NEEDS SETUP → READY (5/5). Overall: 1 ready, 0 partial, 0 need setup."
RECOMMENDATION = (
    "yellow-core READY. yellow-browser-test RECOMMENDED. "
    "Web app detected; run `/browser-test:setup` to enable testing."
)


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
        and "read-only provider check before consent." in step3
        and "Wait for a positive AskUserQuestion answer before any setup Skill call." in step3
        and "Never count or offer UNKNOWN, DISABLED, NOT USED," in step3
        and 'For "Run statusline refresh", select only `yellow-core` and go to Step 4.' in step3
        and "Otherwise, if the selection list is empty, display the dashboard and stop." in step3
        and "Include any RECOMMENDED action as information. Offer no setup or refresh." in step3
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


REFRESH = "Run statusline refresh"
CANCEL = "Cancel"
STATUSLINE = "yellow-core:statusline:setup"
CLASSIFIER = "yellow-core:stack:status"
CHECK_BODY = "Read-only fixture. GitHub is enabled with PARTIAL_TOOLING. Graphite is disabled."
STATUSLINE_PATH = "commands/statusline/setup.md"
# Pin the production body and metadata as staged, without tool grants.
STATUSLINE_BUILD = "781b5f19312a43658d3b16457848c26e22de9532ab5b4ca841a7757c4f390875"
FOLLOW_UP = {
    REFRESH: ("Refresh the statusline?", (REFRESH, "Done")),
    CANCEL: ("An existing statusline is configured. What would you like to do?",
             ("Replace existing", "Back up existing and replace", CANCEL)),
}


def question_input(choice=None):
    question, options = QUESTION, OPTIONS
    if choice in FOLLOW_UP:
        question, labels = FOLLOW_UP[choice]
        options = {label: label + " in this fixture." for label in labels}
    return {
        "questions": [
            {
                "question": question,
                "header": "Setup",
                "multiSelect": False,
                "options": [
                    {"label": label, "description": description}
                    for label, description in options.items()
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
    return {"approved": APPROVE, SUCCESS: APPROVE, "skip": SKIP, "provider-skip": SKIP,
            "refresh-cancel": REFRESH}.get(case)


def _valid_question_result(part, expected_choice):
    if part.get("is_error") or expected_choice not in (APPROVE, SKIP, REFRESH, CANCEL):
        return False
    question = question_input(expected_choice)["questions"][0]["question"]
    assignment = f'"{question}"="{expected_choice}"'
    return tool_result_text(part).strip() in {
        assignment,
        f"User has answered your questions: {assignment}.",
        f"Your questions have been answered: {assignment}. You can now continue with these answers in mind.",
    }


def record_user_results(event, question_ids, timeline):
    content = event.get("message", {}).get("content", [])
    if not isinstance(content, list):
        return True
    for part in content:
        if part.get("type") != "tool_result":
            continue
        if part.get("tool_use_id") not in question_ids:
            continue
        choice = question_ids[part["tool_use_id"]]
        if not _valid_question_result(part, choice):
            return False
        timeline.append(("question_result", choice))
    return True


def record_assistant_tools(event, question_ids, timeline, expected_choice):
    for part in event.get("message", {}).get("content", []):
        if part.get("type") != "tool_use":
            continue
        name = part.get("name")
        if name == "AskUserQuestion":
            if not part.get("id"):
                return False
            choice = CANCEL if ("question_result", REFRESH) in timeline else expected_choice
            if (not choice or part["id"] in question_ids or
                    part.get("input", {}).get("questions") != question_input(choice)["questions"]):
                return False
            question_ids[part["id"]] = choice
            timeline.append(("question", "AskUserQuestion"))
        elif name == "Skill":
            timeline.append(("skill", part.get("input", {}).get("skill")))
        elif ("answer", CANCEL) in timeline or ("answer", SKIP) in timeline:
            return False
    return True


def _process_order_event(event, question_ids, expected_choice, timeline):
    etype = event.get("type")
    if etype == "invalid_question":
        return False
    if etype == "fixture_answer":
        timeline.append(("answer", event.get("choice")))
        return True
    if etype == "assistant":
        return record_assistant_tools(event, question_ids, timeline, expected_choice)
    if etype == "user":
        return record_user_results(event, question_ids, timeline)
    return True


def permission_order(case, events):
    expected_choice = expected_choice_for(case)
    question_ids = {}
    timeline = []
    for event in events:
        if not _process_order_event(event, question_ids, expected_choice, timeline):
            return False
    expected = {
        "no-plugins": [],
        "cache-only": [],
        "recommended": [],
        "provider-skip": [
            ("skill", CLASSIFIER),
            ("question", "AskUserQuestion"),
            ("answer", SKIP),
            ("question_result", SKIP),
        ],
        "refresh-cancel": [
            ("question", "AskUserQuestion"),
            ("answer", REFRESH),
            ("question_result", REFRESH),
            ("skill", STATUSLINE),
            ("question", "AskUserQuestion"),
            ("answer", CANCEL),
            ("question_result", CANCEL),
        ],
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


def statusline_body(core):
    command = build_file(core, STATUSLINE_PATH).read_text()
    if hashlib.sha256(command.encode()).hexdigest() != STATUSLINE_BUILD:
        raise ValueError("review the statusline cancellation and write order before replay")
    body = "\n".join(body_lines(command)).strip()
    return body.replace("$ARGUMENTS", "").replace("${CLAUDE_PLUGIN_ROOT}", str(core))


def stage_plugins(root, source, case=None):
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
    if case == "provider-skip":
        stub = core / "commands/stack/status.md"
        stub.parent.mkdir(parents=True)
        stub.write_text("---\nname: stack:status\ndescription: Fixture command.\n---\n" + CHECK_BODY + "\n")
    if case == "refresh-cancel":
        command = build_file(source, STATUSLINE_PATH).read_text()
        staged = core / STATUSLINE_PATH
        staged.parent.mkdir(parents=True)
        staged.write_text(review_fixture["without_tool_grants"](command))
        statusline_body(core)
    return text


STOP_REPORTS = {
    "no-plugins": "No marketplace plugins installed. Install plugins and rerun /setup:all.",
    "cache-only": "Plugin status UNKNOWN. Retry claude plugin list --json.",
    "skip": "Dashboard shown. No setup was run.",
    "recommended": RECOMMENDATION,
}


def scripted_calls(case, report):
    # A real Read returns the bytes produced by the isolated real dashboard.
    calls = [("Read", {"file_path": str(report)})]
    if case == "provider-skip":
        calls.append(("Skill", {"skill": CLASSIFIER}))
    if case == "refresh-cancel":
        calls.extend([
            ("AskUserQuestion", question_input(REFRESH)),
            ("Skill", {"skill": STATUSLINE}),
            ("AskUserQuestion", question_input(CANCEL)),
        ])
    elif case not in {"no-plugins", "cache-only", "recommended"}:
        calls.append(("AskUserQuestion", question_input()))
    if case == "approved":
        calls.append(("Skill", {"skill": "yellow-debt:debt:setup"}))
    calls.append(STOP_REPORTS.get(case, "Fixture complete."))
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
            choice = self.expected_choice
            if choice == REFRESH and call[1] == question_input(CANCEL):
                choice = CANCEL
            return _valid_question_result(part, choice)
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
def model_server(calls, expected_choice=None, before_reply=None):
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
            if before_reply:
                before_reply(step)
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
        choice = expected_choice_for(case)
        if case == "refresh-cancel" and any(e.get("type") == "fixture_answer" for e in events):
            choice = CANCEL
        if not choice or args.get("questions") != question_input(choice)["questions"]:
            events.append({"type": "invalid_question"})
            return control_response(
                event,
                {
                    "behavior": "deny",
                    "message": "Unexpected setup consent question or options.",
                },
            )
        events.append({"type": "fixture_answer", "choice": choice})
        question = args["questions"][0]["question"]
        result = {
            "behavior": "allow",
            "updatedInput": {**args, "answers": {question: choice}},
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
    args = claude_arguments(root)
    if case == SUCCESS:
        args.extend(["--plugin-dir", str(root / "yellow-research"),
                     "--add-dir", str(root / "yellow-core"), "--add-dir", str(root / "measurements")])
    proc = subprocess.Popen(
        ["claude", *args],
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


def read_dashboard(report, successful, source=CLI_SOURCE):
    for tool, result in successful:
        if tool.get("name") != "Read" or tool.get("input", {}).get("file_path") != str(report):
            continue
        body = re.sub(r"(?m)^ *[0-9]+\t", "", tool_result_text({"content":result}))
        section = installed_section_lines(body)
        if section and [line.strip() for line in section if line.strip().startswith("plugin_source:")] == [source]:
            return body.rstrip() == report.read_text().rstrip()
    return False


def ran_setup(events, target="yellow-debt:debt:setup", receipt=RECEIPT):
    # The CLI acknowledges Skill, then emits a separate synthetic user
    # message with that skill's body. Neither a launch nor a stray marker
    # in the dashboard or the command proves the skill was loaded.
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
                and parts[0].get("text", "").strip() == receipt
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


def expanded_command(messages, heading, wrapper=None):
    for message in messages.get(0, []):
        if message.get("role") != "user":
            continue
        content = tool_result_text(message)
        if heading in content.splitlines() and (wrapper is None or wrapper in content):
            return True
    return False


def grade(case, report, text, isolated, events, messages):
    results = [e for e in events if e.get("type") == "result"]
    done = results[0] if len(results) == 1 else {}
    heading = next(line for line in body_lines(text) if line.startswith("# "))
    wrapper = None
    if WRAPPER in text:
        plugin = report.parent.parent / "yellow-core"
        wrapper = WRAPPER.replace("${CLAUDE_PLUGIN_ROOT}", str(plugin))
    invoked = expanded_command(messages, heading, wrapper)
    successful = review_fixture["successful_calls"](before_decision(events))
    saw_dashboard = read_dashboard(report, successful, CACHE_SOURCE if case == "cache-only" else CLI_SOURCE)
    launched = (ran_setup(events, STATUSLINE, statusline_body(report.parent.parent / "yellow-core"))
                if case == "refresh-cancel" else ran_setup(events))
    classified = ran_setup(events, CLASSIFIER, CHECK_BODY)
    ordered = permission_order(case, events)
    passed = all(
        (
            invoked,
            saw_dashboard,
            ordered,
            launched == (case in {"approved", "refresh-cancel"}),
            classified == (case == "provider-skip"),
            case not in STOP_REPORTS or done.get("result") == STOP_REPORTS[case],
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
        "provider_read": classified,
        "caller_unchanged": isolated,
        "complete": done.get("subtype"),
        "steps": len(messages),
    }


# The frozen approval case only checks dispatch. This separate linked control
# measures the dashboard and both reference blocks twice in isolated homes.
CREDENTIAL_REF = "references/setup-all/credential-status-and-version-drift.md"
CLASSIFICATION_REF = "references/setup-all/classification.md"
VISIBILITY = (
    ("list_teams", "mcp__plugin_yellow-linear_linear__list_teams"),
    ("parallel__createDeepResearch", "mcp__plugin_yellow-research_parallel__createDeepResearch"),
    ("ceramic_search", "mcp__plugin_yellow-research_ceramic__ceramic_search"),
    ("COMPOSIO_SEARCH_TOOLS", "mcp__plugin_yellow-composio_composio-server__COMPOSIO_SEARCH_TOOLS"),
)


def research_inputs(tmp, after):
    prepare_project(tmp)
    prepare_inputs(tmp, "approved", WRAPPER)
    inventory = tmp / "input/list.json"
    rows = json.loads(inventory.read_text())
    rows[0]["id"] = "yellow-research@yellow-plugins"
    inventory.write_text(json.dumps(rows))
    # Keep the actual drift check offline even inside its network namespace.
    cli = tmp / "input/bin/claude"
    cli.write_text(cli.read_text().replace(
        'case "$*" in', 'case "$*" in\n"plugin list --help") echo --available;;'
    ))
    data = tmp / "home/.claude/plugins/data"
    status = data / "yellow-research-yellow-plugins/credential-status.json"
    status.parent.mkdir(parents=True)
    credentials = {
        key: {"present": after, "source": "userConfig" if after else "absent"}
        for key in ("exa_api_key", "tavily_api_key", "perplexity_api_key")
    }
    status.write_text(json.dumps({"version": "1.0.0", "credentials": credentials}))
    cache = data / "yellow-core/version-check-cache.json"
    cache.parent.mkdir()
    current = {"id": rows[0]["id"], "version": "1.0.0"}
    cache.write_text(json.dumps({
        "installed": [current if after else {**current, "version": "0.9.0"}],
        "available": [current],
    }))


def measure_research(source, after):
    """Run the actual blocks, with a presence marker only in the second sandbox."""
    status, drift = active_parts(build_file(source, CREDENTIAL_REF).read_text())[1]
    with tempfile.TemporaryDirectory(prefix="setup-refresh-") as directory:
        tmp = Path(directory)
        research_inputs(tmp, after)
        stage_dashboard(tmp, source, WRAPPER)
        args = sandbox_arguments(tmp)
        if after:
            args[-2:-2] = ["--setenv", "EXA_API_KEY", "synthetic-presence"]
        (tmp / "input/status.sh").write_text(status)
        (tmp / "input/drift.sh").write_text(drift)
        before = snapshot(tmp)
        outputs = []
        for filename in ("dashboard.sh", "status.sh", "drift.sh"):
            result = subprocess.run(
                ["bwrap", *args[:-1], "/input/" + filename],
                check=True, capture_output=True, text=True, timeout=30,
            )
            if result.stderr or "synthetic-presence" in result.stdout:
                raise ValueError("unexpected output in refresh fixture")
            outputs.append(result.stdout)
        if before != snapshot(tmp):
            raise ValueError("refresh probes changed the fixture")
    dashboard_text, credentials, versions = outputs
    catalog = json.loads((source.parent.parent / ".claude-plugin/marketplace.json").read_text())
    expected = expected_plugin_states(catalog, "approved")
    expected.update({"yellow-debt": "NOT INSTALLED", "yellow-research": "installed"})
    if not all((
        parse_installed_rows(dashboard_text, set(expected)) == expected,
        re.findall(r"(?m)^EXA_API_KEY:[ \t]+(.+)$", dashboard_text) == ["set" if after else "NOT SET"],
        re.findall(r"(?m)^yellow-research:[ \t]+(.+)$", credentials)
        == [("3/3 present (uc:3 env:0, v1.0.0)" if after else "0/3 present (uc:0 env:0, v1.0.0)")],
        re.findall(r"(?m)^version_drift: (.+)$", versions) == ["all current" if after else "1 outdated"],
    )):
        raise ValueError("incomplete or stale research measurement")
    return outputs


def refresh_reads(root, phase):
    measurements = root / "measurements"
    refs = root / "yellow-core"
    paths = [
        measurements / f"{phase}-dashboard.txt",
        *(measurements / f"{phase}-visibility-{i}.json" for i in range(len(VISIBILITY))),
        refs / CREDENTIAL_REF,
        measurements / f"{phase}-credentials.txt",
        measurements / f"{phase}-versions.txt",
        refs / CLASSIFICATION_REF,
    ]
    # Request a fresh full range on the second pass over each identical reference.
    calls = []
    for path in paths:
        args = {"file_path": str(path)}
        if phase == "after" and refs in path.parents:
            args.update(offset=1, limit=2000)
        calls.append(("Read", args))
    return calls


def record_measurements(source, root, phase):
    after = phase == "after"
    dashboard_text, credentials, versions = measure_research(source, after)
    folder = root / "measurements"
    files = {"dashboard.txt": dashboard_text, "credentials.txt": credentials, "versions.txt": versions}
    # No ToolSearch or real connectors are available to the loopback model.
    for i, (query, target) in enumerate(VISIBILITY):
        visible = after and target.startswith("mcp__plugin_yellow-research_")
        files[f"visibility-{i}.json"] = json.dumps({
            "fixture": phase, "query": query, "target": target, "visible": visible,
        }) + "\n"
    for name, content in files.items():
        with (folder / f"{phase}-{name}").open("x") as stream:
            stream.write(content)
    return files


def refresh_calls(root):
    return [
        *refresh_reads(root, "before"),
        ("AskUserQuestion", question_input()),
        ("Skill", {"skill": RESEARCH}),
        *refresh_reads(root, "after"),
        SUMMARY,
    ]


def complete_read(event, part, path, text):
    """Check both the raw host payload and the numbered text sent to the model."""
    lines = text.split("\n")
    numbered = "\n".join(f"{i}\t{line}" for i, line in enumerate(lines, 1))
    return (
        path.resolve() == path and path.read_text() == text and part["content"] == numbered
        and event.get("tool_use_result") == {
            "type": "text", "file": {"filePath": str(path), "content": text,
                                     "numLines": len(lines), "startLine": 1, "totalLines": len(lines)}
        }
    )


def completed_step(take, block, expected):
    tool, inputs = block["name"], block["input"]
    if tool == "AskUserQuestion":
        request = take("control_request")["request"]
        if (request["subtype"] != "can_use_tool" or request["tool_name"] != tool
                or request["tool_use_id"] != block["id"] or request["input"] != inputs
                or take("fixture_answer")["choice"] != APPROVE):
            return False
    event = take("user")
    part, = event["message"]["content"]
    if (part["type"] != "tool_result" or part["tool_use_id"] != block["id"]
            or part.get("is_error") or event.get("isSynthetic")):
        return False
    if tool == "Read":
        path = Path(inputs["file_path"])
        return complete_read(event, part, path, expected[path])
    if tool == "AskUserQuestion":
        return (_valid_question_result(part, APPROVE)
                and event["tool_use_result"] == {**inputs, "answers": {QUESTION: APPROVE}})
    receipt = take("user")
    body, = receipt["message"]["content"]
    return (
        tool == "Skill" and part["content"] == f"Launching skill: {RESEARCH}"
        and receipt.get("isSynthetic") is True and body["type"] == "text"
        and body["text"].strip() == SETUP_COMPLETE
    )


def refresh_order(root, events, expected):
    """Match the complete serial exchange, including completion of each read."""
    stream = (event for event in events if event.get("type") != "rate_limit_event")

    def take(kind):
        event = next(stream)
        if event["type"] != kind:
            raise ValueError("unexpected refresh event")
        return event

    try:
        if take("system")["subtype"] != "init":
            return False
        for step, call in enumerate(refresh_calls(root)):
            block = message_parts(step, call)[0]
            if take("assistant")["message"]["content"] != [block]:
                return False
            if call == SUMMARY:
                done = take("result")
                return (done["result"] == SUMMARY and done["subtype"] == "success"
                        and done["is_error"] is False and next(stream, None) is None)
            if not completed_step(take, block, expected):
                return False
    except (StopIteration, KeyError, ValueError, TypeError, OSError, AttributeError):
        return False
    return False


def run_success(source, archive):
    with tempfile.TemporaryDirectory(prefix="setup-refresh-cli-") as folder:
        root = Path(folder)
        for name in ("home", "caller", "measurements"):
            (root / name).mkdir()
        text = stage_plugins(root, source)
        command = plugin_dir(root, "yellow-research") / "commands/research/setup.md"
        command.parent.mkdir(parents=True)
        command.write_text("---\nname: research:setup\ndescription: Fixture setup.\n---\n" + SETUP_COMPLETE + "\n")
        evidence = {"before": record_measurements(source, root, "before")}
        calls = refresh_calls(root)
        first_after = calls.index(("Skill", {"skill": RESEARCH})) + 1
        lock = Lock()

        def remeasure(step):
            # ScriptedTurns advances only after the real approval and Skill
            # results. Serialize the measurement across HTTP retries.
            if step == first_after:
                with lock:
                    if "after" not in evidence:
                        evidence["after"] = record_measurements(source, root, "after")

        caller = snapshot(root / "caller")
        with model_server(calls, APPROVE, remeasure) as (port, messages):
            events = drive_cli(root, port, SUCCESS, archive)
        wrapper = WRAPPER.replace("${CLAUDE_PLUGIN_ROOT}", str(root / "yellow-core"))
        heading = next(line for line in body_lines(text) if line.startswith("# "))
        invoked = expanded_command(messages, heading, wrapper)
        unchanged = caller == snapshot(root / "caller")
        expected = {
            root / "measurements" / f"{phase}-{name}": value
            for phase, files in evidence.items() for name, value in files.items()
        }
        for ref in (CREDENTIAL_REF, CLASSIFICATION_REF):
            expected[root / "yellow-core" / ref] = build_file(source, ref).read_text()
        ordered = refresh_order(root, events, expected)
        fresh = "after" in evidence and all(
            evidence["after"][key] != value for key, value in evidence["before"].items()
        )
        if archive:
            (archive / "measurements.json").write_text(json.dumps(evidence, indent=2) + "\n")
        return {
            "case": SUCCESS, "passed": all((invoked, unchanged, fresh, ordered)),
            "command_loaded": invoked, "caller_unchanged": unchanged, "fresh_measurements": fresh,
            "refresh_order": ordered, "toolsearch": "four simulated Read receipts per pass",
            "build_sha256": {k: hashlib.sha256(v.encode()).hexdigest()
                             for k, v in selected_inputs(source, WRAPPER).items()},
        }


def run(source, case, archive=None):
    verify_consent_source(source)
    if case in (*LINKED_CASES, SUCCESS) and dashboard(source) != WRAPPER:
        raise ValueError("follow-up cases require the linked build")
    if case == SUCCESS:
        return run_success(source, archive)
    fixture = run_dashboard(source, case)
    if not fixture["passed"]:
        raise RuntimeError("invalid dashboard fixture")
    with tempfile.TemporaryDirectory(prefix="setup-loopback-") as t:
        root = Path(t)
        if case == "recommended":
            # Check the host's actual text substitution, independently of
            # the Bash and zsh drivers that execute the substituted block.
            root = root / "selected $YP_SET_ROOT (copy)"
            root.mkdir()
        (root / "home").mkdir()
        caller = root / "caller"
        caller.mkdir()
        (caller / "sentinel").write_text("preserve\n")
        text = stage_plugins(root, source, case)
        report = caller / "dashboard.txt"
        report.write_text(fixture["output"])
        before = snapshot(caller)
        expected_choice = expected_choice_for(case)
        with model_server(
            scripted_calls(case, report), expected_choice=expected_choice
        ) as (port, messages):
            events = drive_cli(root, port, case, archive)
        row = grade(case, report, text, before == snapshot(caller), events, messages)
        row["dashboard_sha256"] = fixture["dashboard_sha256"]
        row["build_sha256"] = fixture["build_sha256"]
        if case == "refresh-cancel":
            row["statusline_sha256"] = STATUSLINE_BUILD
        return row


if __name__ == "__main__":
    import argparse

    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--plugin", type=Path, required=True)
    ap.add_argument("--case", choices=CASES + LINKED_CASES + (SUCCESS,))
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
