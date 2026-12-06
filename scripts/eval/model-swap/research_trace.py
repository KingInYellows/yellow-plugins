#!/usr/bin/env python3
"""Summarize one research-conductor subagent's model and completed provider calls."""

import argparse
import json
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
PENDING = re.compile(
    r"(?:^|[\s\":])(pending|queued|running|processing|in.progress)(?:$|[\s\",.])", re.I
)


def source_result(payload, tool):
    """Require a link in returned content. A job URL or error body alone fails."""
    if isinstance(payload, list):
        return any(
            source_result(item.get("text"), tool)
            for item in payload
            if isinstance(item, dict) and item.get("type") == "text"
        )
    if not isinstance(payload, str) or not payload.strip():
        return False
    body = payload.strip()
    if body.startswith(("{", "[")):
        try:
            parsed = json.loads(body)
        except ValueError:
            parsed = None
        if isinstance(parsed, dict) and (parsed.get("error") or parsed.get("isError")):
            return False
    if re.match(r"(?:<tool_use_error>|error\b|failed\b)", body, re.I):
        return False
    if tool in {"getResultMarkdown", "deep_researcher_check", "tavily_research"} and (
        PENDING.search(body)
        or not re.search(
            r"\b(citations?|sources?|references?)\b|\[[^]]+\]\(https?://", body, re.I
        )
    ):
        return False
    return bool(SOURCE_URL.search(body))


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
            observed = message.get("model")
            if observed:
                models.add(observed)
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
                if tool in SOURCE_TOOLS[provider] and source_result(
                    block.get("content"), tool
                ):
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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "trace",
        type=Path,
        help="Claude Code subagents/agent-<id>.jsonl and adjacent .meta.json",
    )
    parser.add_argument("--model", choices=["opus", "sonnet"], required=True)
    parser.add_argument(
        "--min-providers",
        type=int,
        choices=range(1, len(SOURCE_TOOLS) + 1),
        required=True,
    )
    args = parser.parse_args()
    filename = re.fullmatch(r"agent-([a-zA-Z0-9_-]+)\.jsonl", args.trace.name)
    if not filename:
        parser.error("expected an agent-<id>.jsonl transcript")
    with args.trace.with_suffix(".meta.json").open(encoding="utf-8") as handle:
        meta = json.load(handle)
    with args.trace.open(encoding="utf-8") as handle:
        result = summarize(
            (json.loads(line) for line in handle if line.strip()),
            meta,
            filename[1],
            args.model,
            args.min_providers,
        )
    print(json.dumps(result, indent=2))
    raise SystemExit(0 if result["eligible_for_quality_grading"] else 1)


if __name__ == "__main__":
    main()
