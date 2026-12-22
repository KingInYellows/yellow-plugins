"""Evidence checks for the isolated frontmatter smoke."""

import re

ARGUMENT = "YELLOW_TEST_ARG_2CE8"
WARMUP = "Warm up the fixture conversation."
FOLLOWUP = "Continue the fixture."
READ_MARKERS = ("YELLOW_FIXTURE_FIRST_1357", "YELLOW_FIXTURE_SECOND_2468")
TURN_LIMIT_RE = re.compile(
    r"\b(?:stopped at its 1-turn limit|reached max turns \(1\))", re.I
)


def check(condition, message):
    if not condition:
        raise RuntimeError(message)


def _valid_message(message):
    if not isinstance(message, dict) or not isinstance(message.get("role"), str):
        return False
    content = message.get("content")
    if isinstance(content, str):
        return True
    return isinstance(content, list) and all(_valid_part(part) for part in content)


def _valid_part(part):
    return isinstance(part, dict) and isinstance(part.get("type"), str) and (
        part["type"] != "text" or isinstance(part.get("text"), str)
    )


def valid_request(request):
    if not isinstance(request, dict) or not isinstance(request.get("model"), str):
        return False
    messages = request.get("messages")
    if not isinstance(messages, list) or not all(map(_valid_message, messages)):
        return False
    tools = request.get("tools", [])
    return isinstance(tools, list) and all(map(_valid_tool, tools))


def _valid_tool(tool):
    return isinstance(tool, dict) and isinstance(tool.get("name"), str)


def flatten_tool_content(content):
    if isinstance(content, str):
        return content
    if not isinstance(content, list):
        return ""
    parts = [
        b["text"] for b in content
        if isinstance(b, dict) and b.get("type") == "text" and isinstance(b.get("text"), str)
    ]
    return "\n".join(parts)


def _user_messages(messages):
    for message in reversed(messages):
        if isinstance(message, dict) and message.get("role") == "user":
            yield message.get("content")


def read_succeeded(messages, number):
    # Claude may append a system budget reminder after the tool result. Only
    # the latest user message can acknowledge this specific scripted Read.
    content = next(_user_messages(messages), None)
    if not isinstance(content, list):
        return False
    matches = [
        b for b in content
        if isinstance(b, dict) and b.get("type") == "tool_result"
        and b.get("tool_use_id") == f"toolu_read_{number}"
    ]
    return (
        len(matches) == 1
        and not matches[0].get("is_error")
        and READ_MARKERS[number - 1] in flatten_tool_content(matches[0].get("content"))
    )


def _text_parts(content):
    if isinstance(content, str):
        yield content
    elif isinstance(content, list):
        for part in content:
            if isinstance(part, dict) and part.get("type") == "text" and isinstance(part.get("text"), str):
                yield part["text"]


def _user_texts(messages):
    for content in _user_messages(messages):
        yield from _text_parts(content)


def fixture_prompt(messages):
    """Ignore historical user turns, assistant text and tool results."""
    latest = next(_user_messages(messages), None)
    texts = _text_parts(latest)
    markers = [text.strip() for text in texts if text.strip() in (WARMUP, FOLLOWUP)]
    return markers[0] if len(markers) == 1 else None


def command_evidence(messages, heading):
    """Look for the argument in the expansion, not the slash invocation."""
    if not heading:
        return False, False
    for text in _user_texts(messages):
        lines = text.splitlines()
        if heading not in lines:
            continue
        # The CLI substitutes $ARGUMENTS or appends an ARGUMENTS line.
        body = "\n".join(lines[lines.index(heading) + 1:])
        body = re.sub(r"<command-args>.*?</command-args>", "", body, flags=re.S)
        return True, bool(re.search(rf"\b{re.escape(ARGUMENT)}\b", body))
    return False, False


def _verify_child_rows(agent, count, include, rows):
    children = [r for r in rows if r["child"]]
    check(all(r.get("read_ok") for r in children[1:]), f"{agent}: missing or failed Read")
    check(
        len(children) == count and all(r["rule"] == include for r in children),
        f"{agent}: expected {count} child turns, project rules present={include}, saw {children}",
    )
    check(all("haiku" in r["model"] for r in children), f"{agent}: wrong child model")


def _verify_delegate_result(agent, agent_results):
    check(bool(agent_results), f"{agent}: missing Agent tool_result")
    last = agent_results[-1]
    if agent == "cap":
        check(
            not last["is_error"]
            and "fixture complete" not in last["content"]
            and TURN_LIMIT_RE.search(last["content"]),
            "cap: expected turn-limit exhaustion outcome",
        )
        return
    check(
        not last["is_error"] and "fixture complete" in last["content"],
        f"{agent}: expected successful child handback",
    )


def verify_agent_outcome(agent, count, include, rows, agent_results):
    check(any(r["rule"] and not r["child"] for r in rows), f"{agent}: missing lead control")
    _verify_child_rows(agent, count, include, rows)
    _verify_delegate_result(agent, agent_results)


def command_marker(command, kind):
    return f"YELLOW_COMMAND_COMPLETE {kind}:{command}"


def verify_profile_turn(command, model, kind, turn):
    opener, initial = turn(WARMUP)
    warmup = [r for r in initial if r["warmup"] and not r["child"]]
    check(len(warmup) == 1 and re.fullmatch(r"(?:claude-)?opus(?:-\d+)*(?:\[1m\])?", warmup[0]["model"]),
          f"{command} {kind}: expected one Opus parent warm-up")
    session_id = opener.get("session_id")
    check(session_id, "Missing parent session after warm-up")
    result, rows = turn(f"/{kind}:{command} {ARGUMENT}", session_id)
    check(result.get("session_id") == session_id, f"{command} {kind}: replaced parent session")
    calls = [r for r in rows if r["command"]]
    check(len(calls) == 1 and calls[0]["argument"] and model in calls[0]["model"],
          f"{command} {kind}: {rows}")
    expected = 1 if kind == "direct" else 0
    check(result.get("num_turns") == expected, f"{command} {kind}: wrong main turn count")
    check(result.get("result") == command_marker(command, kind),
          f"{command} {kind}: missing command handback")
    cmd_model = calls[0]["model"]
    followup = check_followup_model(command, kind, warmup[0]["model"], session_id, turn)
    return expected, cmd_model, followup


def check_followup_model(command, kind, expected_model, session_id, turn):
    result, rows = turn(FOLLOWUP, session_id)
    followup = [r for r in rows if r["followup"] and not r["child"]]
    check(result.get("session_id") == session_id and len(followup) == 1,
          f"{command} {kind}: expected one resumed follow-up")
    # Claude Code 2.1.335 kept the command model after a direct command.
    check(followup[0]["model"] == expected_model,
          f"{command} {kind}: wrong follow-up model {followup[0]['model']}, expected "
          f"{expected_model} as measured on Claude Code 2.1.355")
    return followup[0]["model"]
