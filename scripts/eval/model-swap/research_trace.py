#!/usr/bin/env python3
"""Summarize one research-conductor subagent's model and completed provider calls."""

import argparse
import json
import os
import stat
from contextlib import ExitStack
import re
from collections import Counter
from http.client import responses
from pathlib import Path

# Earlier records remain readable. Each invocation requires an exact ID.
REGISTERED_MODELS = (
    "claude-opus-5-5", "claude-sonnet-5-5",
    "claude-opus-5-6", "claude-sonnet-5-6",
)

# Job creation and polling acknowledgments alone are insufficient evidence for
# a research answer. Only calls that can return source material qualify.
SOURCE_TOOLS = {
    "ceramic": {"ceramic_search"},
    "exa": {
        "web_search_exa",
        "web_search_advanced_exa",
        "crawling_exa",
        "deep_researcher_check",
        "company_research_exa",
    },
    "parallel": {"getResultMarkdown"},
    "perplexity": {"perplexity_ask", "perplexity_research", "perplexity_reason"},
    "tavily": {
        "tavily_search",
        "tavily_extract",
        "tavily_crawl",
        "tavily_research",
        "tavily_map",
    },
}
NAMESPACED_TOOL = re.compile(r"mcp__plugin_yellow-research_([a-z]+)__(\w+)")


SOURCE_URL = re.compile(r"https?://[^\s<>\"']+")
MARKDOWN_SOURCE = re.compile(r"\[([^]\n]+)\]\(https?://[^\s)]+\)")
TEXT_STATUS = re.compile(
    r"^(?:(?:job|task|request)\s+)?status\s*[:=]\s*([\w-]+)", re.I
)
ERROR_LINE = re.compile(
    r"^(?:<tool_use_error>|(?:error|failed|failure)\b|(?:request|search|authentication)\s+(?:failed|denied)\b)",
    re.I,
)
HTTP_LINE = re.compile(r"^HTTP(?:/[\d.]+)?\s+([345]\d\d)\b(.*)$", re.I)
SUCCESS = {"ok", "success", "succeeded", "done", "complete", "completed", "finished"}
RESULT_FIELDS = (
    "result",
    "results",
    "data",
    "output",
    "content",
    "report",
    "answer",
    "response",
)
SOURCE_FIELDS = ("references", "citations", "sources")
SOURCE_TEXT = re.compile(r"(?im)^\s*(?:title|text|snippet|summary|content):\s*\S")
URL_FIELD = re.compile(r"(?im)^\s*URL:\s*https?://\S+")
SOURCE_SECTION = re.compile(
    r"(?im)^[ \t]*#{0,6}[ \t]*(?:sources|references|citations)[ \t]*(?::|$)"
)
NEXT_HEADING = re.compile(r"(?m)^[ \t]*#{1,6}[ \t]+")


ASYNC_RESULT_TOOLS = {
    ("exa", "deep_researcher_check"),
    ("parallel", "getResultMarkdown"),
}
PENDING_ASYNC = re.compile(
    r"\b(?:(?:task|job|request|research)\s+(?:is\s+)?(?:still\s+)?"
    r"(?:pending|in[\s-]+progress|queued|processing|running|waiting)|"
    r"check\s+back|poll\s+again|follow\s+progress|"
    r"not\s+(?:yet\s+)?(?:ready|complete|completed|finished)|"
    r"(?:task|job|request)\s+(?:created|started|submitted)|"
    r"track(?:ing)?\s+(?:url|link|page)|view\s+progress)\b",
    re.I,
)
STATUS_KEYS = ("status", "state", "status_code", "statusCode", "http_status")
ERROR_KEYS = ("error", "errors", "isError", "is_error")
IGNORE_LINK_LABELS = {"help", "docs", "documentation", "status", "job", "details"}


def successful(status):
    normalized = str(status).strip().lower()
    return normalized in SUCCESS or bool(re.fullmatch(r"2\d\d", normalized))


def _dict_error_flag(payload):
    if payload.get("ok") is False or payload.get("success") is False:
        return True
    return any(payload.get(k) for k in ERROR_KEYS)


def _dict_status_bad(payload):
    return any(k in payload and not successful(payload[k]) for k in STATUS_KEYS)


def _has_nonempty_text(payload, keys):
    return any(isinstance(payload.get(k), str) and payload[k].strip() for k in keys)


def _citations_with_body(payload, citations):
    if not isinstance(citations, list):
        return False
    has_url = any(isinstance(c, str) and SOURCE_URL.fullmatch(c) for c in citations)
    return has_url and _has_nonempty_text(payload, ("answer", "report", "content", "text"))


def _url_record_has_source(payload):
    return SOURCE_URL.fullmatch(str(payload.get("url", ""))) and _has_nonempty_text(
        payload, ("title", "text", "snippet", "content", "raw_content", "description")
    )


def _dict_sources_present(payload, async_result):
    for key in SOURCE_FIELDS:
        citations = payload.get(key)
        if has_source(citations, async_result, True) or _citations_with_body(payload, citations):
            return True
    return any(has_source(payload.get(k), async_result, True) for k in RESULT_FIELDS)


def _dict_completed(payload, inherited):
    return inherited or any(str(payload.get(key)).lower() in SUCCESS for key in ("status", "state"))


def _dict_has_source(payload, async_result, completed):
    if _dict_error_flag(payload) or _dict_status_bad(payload):
        return False
    # An HTTP 200 can acknowledge a pending job. Completion must belong to
    # this result or one of its ancestors, never to an unrelated sibling.
    completed = _dict_completed(payload, completed)
    if payload.get("type") == "text":
        return has_source(payload.get("text"), async_result, completed)
    if async_result and not completed:
        return any(has_source(payload.get(key), True) for key in RESULT_FIELDS)
    if _url_record_has_source(payload):
        return True
    return _dict_sources_present(payload, async_result)


def _has_real_markdown_link(body):
    return any(
        label.strip().lower() not in IGNORE_LINK_LABELS
        for label in MARKDOWN_SOURCE.findall(body)
    )


def _http_failure(line):
    # A report about Retry-After can start with "HTTP 429 responses ...".
    # Only a status line or its standard reason phrase signals a failed call.
    match = HTTP_LINE.fullmatch(line)
    if not match:
        return False
    reason = match[2].strip()
    if not reason or reason.startswith((":", "-")):
        return True
    phrase = responses.get(int(match[1]))
    return bool(phrase and re.match(rf"{re.escape(phrase)}(?:$|\s*[:.-])", reason, re.I))


def _text_envelope_ok(body, require_completion):
    # Inspect leading provider metadata and the first response line. Later
    # paragraphs may quote status codes or explain a failed HTTP request.
    for line in map(str.strip, body.splitlines()):
        if not line:
            continue
        status = TEXT_STATUS.match(line)
        if not status:
            return not (require_completion or ERROR_LINE.match(line) or _http_failure(line))
        if not successful(status[1]):
            return False
        # A transport success alone does not finish an asynchronous job.
        require_completion = require_completion and status[1].lower() not in SUCCESS
    return False


def _text_has_source(body, async_result):
    if async_result and PENDING_ASYNC.search(body):
        return False
    if URL_FIELD.search(body) and SOURCE_TEXT.search(body):
        return True
    prose_words = len(SOURCE_URL.sub("", body).split())
    if async_result and prose_words < 10:
        return False
    sections = list(SOURCE_SECTION.finditer(body))
    if not sections:
        return _has_real_markdown_link(body)
    # A heading alone proves nothing. Limit evidence to its own section and
    # remove Markdown links before testing for standalone citation URLs.
    for heading in sections:
        section = NEXT_HEADING.split(body[heading.end():], maxsplit=1)[0]
        if _has_real_markdown_link(section):
            return True
        if prose_words >= 6 and SOURCE_URL.search(MARKDOWN_SOURCE.sub("", section)):
            return True
    return False


def _str_has_source(payload, async_result, completed):
    body = payload.strip()
    if body.startswith(("{", "[")):
        try:
            return has_source(json.loads(body), async_result, completed)
        except ValueError:
            pass  # Markdown links can also begin with a bracket.
    if not SOURCE_URL.search(body) or not _text_envelope_ok(body, async_result and not completed):
        return False
    return _text_has_source(body, async_result)


def has_source(payload, async_result=False, completed=False):
    """Accept linked search results or citations. Unrecognized formats need manual grading."""
    if isinstance(payload, list):
        return any(has_source(item, async_result, completed) for item in payload)
    if isinstance(payload, dict):
        return _dict_has_source(payload, async_result, completed)
    if isinstance(payload, str):
        return _str_has_source(payload, async_result, completed)
    return False


def _is_terminal_block(block, stop_reason):
    if block.get("type") == "text":
        return stop_reason == "end_turn" and bool(block.get("text", "").strip())
    return (
        block.get("name") == "SubagentHandback"
        and bool((block.get("input") or {}).get("message", "").strip())
    )


def _record_tool_use(block, calls):
    match = NAMESPACED_TOOL.fullmatch(block.get("name", ""))
    if match and match[1] in SOURCE_TOOLS and block.get("id"):
        calls[block["id"]] = (match[1], match[2])


def _consume_assistant(event, message, calls):
    if event.get("isApiErrorMessage"):
        return False
    terminal = False
    stop_reason = message.get("stop_reason")
    for block in message.get("content") or []:
        if not isinstance(block, dict):
            continue
        if _is_terminal_block(block, stop_reason):
            terminal = True
        if block.get("type") == "tool_use":
            _record_tool_use(block, calls)
    return terminal


def _qualifying_result(block, calls, returned):
    key = block.get("tool_use_id")
    if key not in calls or block.get("is_error") or key in returned:
        return None
    provider, tool = calls[key]
    is_async = (provider, tool) in ASYNC_RESULT_TOOLS
    if tool in SOURCE_TOOLS[provider] and has_source(block.get("content"), async_result=is_async):
        return key
    return None


def _consume_user(message, calls, returned):
    for block in message.get("content") or []:
        if not isinstance(block, dict) or block.get("type") != "tool_result":
            continue
        key = _qualifying_result(block, calls, returned)
        if key is not None:
            returned.add(key)


def _is_eligible(meta, terminal, efforts, models, expected, completed, minimum):
    if meta.get("agentType") != "yellow-research:research:research-conductor":
        return False
    if meta.get("finished") is not True or not terminal or efforts != {"high"}:
        return False
    return expected in REGISTERED_MODELS and models == {expected} and len(completed) >= minimum


def _process_event(event, state):
    kind, message = event.get("type"), event.get("message") or {}
    if kind == "assistant":
        state["efforts"].add(event.get("effort") or "unknown")
        state["models"].add(message.get("model") or "unknown")
        state["terminal"] = _consume_assistant(event, message, state["calls"])
    elif kind == "user":
        _consume_user(message, state["calls"], state["returned"])


def summarize(events, meta, agent_id, model, minimum):
    state = {"calls": {}, "returned": set(), "models": set(), "efforts": set(), "terminal": False}
    for event in events:
        if event.get("isSidechain") and event.get("agentId") == agent_id:
            _process_event(event, state)
    attempted = Counter(provider for provider, _ in state["calls"].values())
    completed = Counter(state["calls"][key][0] for key in state["returned"])
    eligible = _is_eligible(
        meta, state["terminal"], state["efforts"], state["models"],
        model, completed, minimum,
    )
    return {
        "eligible_for_quality_grading": eligible,
        "expected_model": model,
        "models": sorted(state["models"]),
        "efforts": sorted(state["efforts"]),
        "attempted_provider_calls": dict(sorted(attempted.items())),
        "source_tool_results": dict(sorted(completed.items())),
    }


def read_transcript(projects, relative, model, minimum):
    """Open only the canonical child and sibling metadata below Claude's projects root."""
    match = re.fullmatch(
        r"([A-Za-z0-9_-]+)/([a-fA-F0-9]{8}-(?:[a-fA-F0-9]{4}-){3}[a-fA-F0-9]{12})/subagents/agent-([A-Za-z0-9_-]+)\.jsonl",
        relative,
    )
    if not match:
        raise ValueError(
            "expected <project>/<session UUID>/subagents/agent-<id>.jsonl relative to the Claude projects directory"
        )
    with ExitStack() as opened:
        parent = None
        for part in (projects, match[1], match[2], "subagents"):
            parent = os.open(
                part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=parent
            )
            opened.callback(os.close, parent)

        def file(suffix):
            fd = os.open(
                f"agent-{match[3]}{suffix}",
                os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK,
                dir_fd=parent,
            )
            handle = opened.enter_context(os.fdopen(fd, encoding="utf-8"))
            if not stat.S_ISREG(os.fstat(fd).st_mode):
                raise ValueError("expected a regular transcript file")
            return handle

        metadata = json.load(file(".meta.json"))
        events = (json.loads(line) for line in file(".jsonl") if line.strip())
        return summarize(events, metadata, match[3], model, minimum)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "trace",
        help="child transcript relative to the active Claude config's projects directory",
    )
    parser.add_argument("--model", choices=REGISTERED_MODELS, required=True)
    parser.add_argument(
        "--min-providers",
        type=int,
        choices=range(1, len(SOURCE_TOOLS) + 1),
        required=True,
    )
    args = parser.parse_args()
    projects = (
        Path(os.environ.get("CLAUDE_CONFIG_DIR") or Path.home() / ".claude")
        / "projects"
    )
    try:
        result = read_transcript(projects, args.trace, args.model, args.min_providers)
    except (ValueError, OSError) as error:
        parser.error(str(error))
    print(json.dumps(result, indent=2))
    raise SystemExit(0 if result["eligible_for_quality_grading"] else 1)


if __name__ == "__main__":
    main()
