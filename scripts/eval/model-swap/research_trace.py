#!/usr/bin/env python3
"""Summarize one research-conductor subagent's model and completed provider calls."""

import argparse
import json
import os
import stat
from contextlib import ExitStack
import re
from collections import Counter
from pathlib import Path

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
    r"^\s*(?:(?:job|task|request)\s+)?status\s*[:=]\s*([\w-]+)", re.I | re.M
)
ERROR_LINE = re.compile(
    r"^\s*(?:<tool_use_error>|(?:error|failed|failure)\b|(?:request|search|authentication)\s+(?:failed|denied)\b|HTTP(?:/[\d.]+)?\s+[345]\d\d\b)",
    re.I | re.M,
)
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
    r"(?im)^\s*#{0,6}\s*(?:sources|references|citations)\s*[:\n]"
)


def successful(status):
    normalized = str(status).strip().lower()
    return normalized in SUCCESS or bool(re.fullmatch(r"2\d\d", normalized))


def has_source(payload):
    """Accept linked search results or citations. Unrecognized formats need manual grading."""
    if isinstance(payload, list):
        return any(has_source(item) for item in payload)
    if isinstance(payload, dict):
        for key in ("status", "state", "status_code", "statusCode", "http_status"):
            if key in payload and not successful(payload[key]):
                return False
        if (
            any(payload.get(k) for k in ("error", "errors", "isError", "is_error"))
            or payload.get("ok") is False
            or payload.get("success") is False
        ):
            return False
        if payload.get("type") == "text":
            return has_source(payload.get("text"))
        if SOURCE_URL.fullmatch(str(payload.get("url", ""))) and any(
            isinstance(payload.get(k), str) and payload[k].strip()
            for k in ("title", "text", "snippet", "content", "description")
        ):
            return True
        # Some APIs list bare citation URLs separately from the answer.
        for key in SOURCE_FIELDS:
            citations = payload.get(key)
            if has_source(citations):
                return True
            if (
                isinstance(citations, list)
                and any(
                    isinstance(c, str) and SOURCE_URL.fullmatch(c) for c in citations
                )
                and any(
                    isinstance(payload.get(k), str) and payload[k].strip()
                    for k in ("answer", "report", "content", "text")
                )
            ):
                return True
        return any(has_source(payload.get(key)) for key in RESULT_FIELDS)
    if not isinstance(payload, str):
        return False
    body = payload.strip()
    if body.startswith(("{", "[")):
        try:
            return has_source(json.loads(body))
        except ValueError:
            pass  # Markdown links can also begin with a bracket.
    if ERROR_LINE.search(body) or any(
        not successful(s) for s in TEXT_STATUS.findall(body)
    ):
        return False
    if not SOURCE_URL.search(body):
        return False
    links = MARKDOWN_SOURCE.findall(body)
    return bool(
        any(
            label.strip().lower()
            not in {"help", "docs", "documentation", "status", "job", "details"}
            for label in links
        )
        or (URL_FIELD.search(body) and SOURCE_TEXT.search(body))
        or (SOURCE_SECTION.search(body) and len(SOURCE_URL.sub("", body).split()) >= 6)
    )


def summarize(events, meta, agent_id, model, minimum):
    calls = {}
    returned = set()
    models = set()
    efforts = set()
    terminal = False
    for event in events:
        # Request snapshots also carry messages, but only actual sidechain
        # assistant/user events document execution in this specific launch.
        if not event.get("isSidechain") or event.get("agentId") != agent_id:
            continue
        kind = event.get("type")
        message = event.get("message") or {}
        if kind == "assistant":
            terminal = False
            efforts.add(event.get("effort") or "unknown")
            models.add(message.get("model") or "unknown")
            for block in message.get("content") or []:
                if not isinstance(block, dict) or event.get("isApiErrorMessage"):
                    continue
                if (
                    block.get("type") == "text"
                    and message.get("stop_reason") == "end_turn"
                    and block.get("text", "").strip()
                ):
                    terminal = True
                if block.get("type") != "tool_use":
                    continue
                if (
                    block.get("name") == "SubagentHandback"
                    and (block.get("input") or {}).get("message", "").strip()
                ):
                    terminal = True
                match = NAMESPACED_TOOL.fullmatch(block.get("name", ""))
                if match and match[1] in SOURCE_TOOLS and block.get("id"):
                    calls[block["id"]] = (match[1], match[2])
        elif kind == "user":
            for block in message.get("content") or []:
                if not isinstance(block, dict) or block.get("type") != "tool_result":
                    continue
                key = block.get("tool_use_id")
                if key not in calls or block.get("is_error") or key in returned:
                    continue
                provider, tool = calls[key]
                if tool in SOURCE_TOOLS[provider] and has_source(block.get("content")):
                    returned.add(key)
    expected = f"claude-{model}-"
    attempted = Counter(provider for provider, _ in calls.values())
    completed = Counter(calls[key][0] for key in returned)
    return {
        "eligible_for_quality_grading": bool(
            meta.get("agentType") == "yellow-research:research:research-conductor"
            and meta.get("finished") is True
            and terminal
            and efforts == {"high"}
            and len(models) == 1
            and next(iter(models)).startswith(expected)
            and len(completed) >= minimum
        ),
        "models": sorted(models),
        "efforts": sorted(efforts),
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
    parser.add_argument("--model", choices=["opus", "sonnet"], required=True)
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
