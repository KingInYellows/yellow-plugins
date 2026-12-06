import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import research_trace as trace


META = {"agentType": "yellow-research:research:research-conductor", "finished": True}
EXA = "mcp__plugin_yellow-research_exa__web_search_exa"
LINK = "See https://www.rfc-editor.org/rfc/rfc9110.html#section-10.2.3"


def event(kind, block, **kwargs):
    return {
        "type": kind,
        "agentId": "demo",
        "isSidechain": True,
        "effort": "high",
        "message": {"model": "claude-opus-5-5", "content": [block]},
        **kwargs,
    }


def use(name=EXA, key="tool1"):
    return event("assistant", {"type": "tool_use", "name": name, "id": key})


def result(payload=LINK, key="tool1", **kwargs):
    return event(
        "user",
        {"type": "tool_result", "content": payload, "tool_use_id": key, **kwargs},
    )


def handback():
    return event(
        "assistant",
        {"type": "tool_use", "name": "SubagentHandback", "input": {"message": "Done"}},
    )


class ResearchTraceTest(unittest.TestCase):
    def summarize(self, events, meta=META, minimum=1):
        return trace.summarize(events, meta, "demo", "opus", minimum)

    def test_counts_unique_successful_results_and_requires_distinct_providers(self):
        events = [
            use(),
            result([{"type": "text", "text": LINK}]),
            result(),
            use("mcp__plugin_yellow-research_parallel__createDeepResearch", "start"),
            result(key="start"),
            handback(),
        ]
        self.assertEqual(self.summarize(events)["source_tool_results"], {"exa": 1})
        self.assertFalse(
            self.summarize(events, minimum=2)["eligible_for_quality_grading"]
        )
        events[-1:] = [
            use("mcp__plugin_yellow-research_ceramic__ceramic_search", "search"),
            result(key="search"),
            handback(),
        ]
        self.assertTrue(
            self.summarize(events, minimum=2)["eligible_for_quality_grading"]
        )

    def test_discovery_poll_errors_and_unmatched_results_are_incomplete(self):
        cases = (
            [use("ToolSearch"), result()],
            [use(), result(key="other")],
            [use(), result(is_error=True)],
            [use(), result("   ")],
            [use(), result("answer with no link")],
            [use(), result(json.dumps({"error": LINK}))],
            [use("mcp__plugin_yellow-research_parallel__getStatus"), result()],
            [
                use("mcp__plugin_yellow-research_parallel__getResultMarkdown"),
                result("Status: pending. Sources: " + LINK),
            ],
        )
        for events in cases:
            with self.subTest(events=events):
                self.assertFalse(
                    self.summarize([*events, handback()])[
                        "eligible_for_quality_grading"
                    ]
                )

    def test_wrong_agent_effort_model_and_incomplete_launch_are_rejected(self):
        events = [use(), result(), handback()]
        for meta in (
            {**META, "agentType": "general-purpose"},
            {**META, "finished": False},
        ):
            self.assertFalse(
                self.summarize(events, meta=meta)["eligible_for_quality_grading"]
            )
        for extra in (
            {"agentId": "some-other-launch"},
            {"effort": "medium"},
            {"isSidechain": False},
        ):
            self.assertFalse(
                self.summarize([{**use(), **extra}, *events[1:]])[
                    "eligible_for_quality_grading"
                ]
            )
        switched = handback()
        switched["message"]["model"] = "claude-sonnet-5-5"
        self.assertFalse(
            self.summarize([*events[:-1], switched])["eligible_for_quality_grading"]
        )
        self.assertFalse(self.summarize(events[:-1])["eligible_for_quality_grading"])
