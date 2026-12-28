import json
from pathlib import Path
import sys
import unittest
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import research_trace as trace


META = {"agentType": "yellow-research:research:research-conductor", "finished": True}
BASELINE = "claude-opus-5-5"
CANDIDATE = "claude-sonnet-5-5"
EXA = "mcp__plugin_yellow-research_exa__web_search_exa"
LINK = "Sources: [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html#section-10.2.3). The header accepts either format."


def event(kind, block, **kwargs):
    return {
        "type": kind,
        "agentId": "demo",
        "isSidechain": True,
        "effort": "high",
        "message": {"model": BASELINE, "content": [block]},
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
    def summarize(self, events, meta=None, minimum=1):
        resolved_meta = dict(META) if meta is None else meta
        return trace.summarize(events, resolved_meta, "demo", BASELINE, minimum)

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
        events[-1:] = [use(key="second"), result(key="second"), handback()]
        self.assertEqual(self.summarize(events)["source_tool_results"], {"exa": 2})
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

    def test_tavily_extract_needs_a_successful_url_and_nonempty_raw_content(self):
        tool = "mcp__plugin_yellow-research_tavily__tavily_extract"
        page = {"url": "https://www.rfc-editor.org/rfc/rfc9110.html", "raw_content": "Retry-After"}
        for payload, expected in (
            ({"results": [page]}, {"tavily": 1}),
            ({"results": [page], "failed_results": [page]}, {"tavily": 1}),
            ({"failed_results": [page]}, {}),
            ({"results": [dict(page, status="failed")]}, {}),
            ({"results": [page], "success": False}, {}),
            ({"results": [dict(page, raw_content="  ")]}, {}),
            ({"results": [dict(page, raw_content=True)]}, {}),
            ({"results": [dict(page, url="")]}, {}),
        ):
            with self.subTest(payload=payload):
                block = {"type": "text", "text": json.dumps(payload)}
                summary = self.summarize([use(tool), result([block]), handback()])
                self.assertEqual(summary["source_tool_results"], expected)
                self.assertEqual(summary["eligible_for_quality_grading"], bool(expected))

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

    def test_pending_async_tracking_links_and_unrecognized_dicts_are_incomplete(self):
        pending_parallel = (
            "Research request accepted cleanly; follow progress at "
            "[Parallel run](https://app.parallel.ai/runs/run_123)."
        )
        pending_exa = (
            "Your research job is still working in the background. "
            "Track [Exa run 42](https://dashboard.exa.ai/runs/42) for updates."
        )
        missing_status_dict = json.dumps(
            {"results": [{"url": "https://www.rfc-editor.org/rfc/rfc9110.html", "title": "RFC 9110"}]}
        )
        cases = (
            [use("mcp__plugin_yellow-research_parallel__getResultMarkdown"), result(pending_parallel)],
            [use("mcp__plugin_yellow-research_exa__deep_researcher_check"), result(pending_exa)],
            [use("mcp__plugin_yellow-research_exa__deep_researcher_check"), result(missing_status_dict)],
        )
        for events in cases:
            with self.subTest(events=events):
                self.assertFalse(self.summarize([*events, handback()])["eligible_for_quality_grading"])

    def test_completed_async_results_with_status_and_sources_pass(self):
        parallel_report = (
            "Status: completed\n\n"
            "HTTP caches distinguish max-age and s-maxage freshness directives cleanly.\n\n"
            "## Sources\n"
            "- [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html#section-10.2.3)\n"
        )
        exa_payload = json.dumps(
            {
                "status": "completed",
                "results": [
                    {
                        "url": "https://www.rfc-editor.org/rfc/rfc9110.html",
                        "title": "RFC 9110 HTTP Semantics",
                    }
                ],
            }
        )
        events = [
            use("mcp__plugin_yellow-research_parallel__getResultMarkdown", "p1"),
            result([{"type": "text", "text": parallel_report}], key="p1"),
            use("mcp__plugin_yellow-research_exa__deep_researcher_check", "e1"),
            result(exa_payload, key="e1"),
            handback(),
        ]
        summary = self.summarize(events, minimum=2)
        self.assertEqual(summary["source_tool_results"], {"exa": 1, "parallel": 1})
        self.assertTrue(summary["eligible_for_quality_grading"])

    def test_wrapped_provider_errors_cannot_become_sources(self):
        for tool in (EXA, "mcp__plugin_yellow-research_parallel__getResultMarkdown"):
            body = "Status: completed\n" + LINK + " Running Python requires an interpreter."
            wrapper = {"type": "text", "text": body}
            def eligible(item):
                return self.summarize([use(tool), result([item]), handback()])[
                    "eligible_for_quality_grading"
                ]
            self.assertTrue(eligible(wrapper))
            for flag in ({"status": "failed"}, {"isError": True}, {"error": "denied"},
                         {"statusCode": 429}, {"ok": False}, {"state": "processing"}):
                with self.subTest(tool=tool, flag=flag):
                    self.assertFalse(eligible({**wrapper, **flag}))

    def test_retry_delay_report_can_discuss_response_codes(self):
        report = (
            "HTTP 429 responses can include a retry delay.\n\n"
            "HTTP 503 can also carry Retry-After as a date or delay in seconds.\n" + LINK
        )
        for tool, prefix in ((EXA, ""), ("mcp__plugin_yellow-research_parallel__getResultMarkdown",
                                        "Status: completed\n\n")):
            with self.subTest(tool=tool):
                self.assertTrue(self.summarize([use(tool), result(prefix + report), handback()])[
                    "eligible_for_quality_grading"])
                for error in ("HTTP 429 Too Many Requests", "HTTP/1.1 503 Service Unavailable",
                              "HTTP 403", "Error: authentication denied", "Status: failed"):
                    payload = prefix + error + "\n" + LINK
                    self.assertFalse(self.summarize([use(tool), result(payload), handback()])[
                        "eligible_for_quality_grading"])

    def test_async_completion_must_cover_the_result_containing_the_source(self):
        result_link = {"title": "RFC 9110", "url": "https://example.org/source"}
        incomplete = (
            {"statusCode": 200, "results": [result_link]},
            "Status: 200\n" + LINK + " The provider acknowledged the asynchronous request.",
            {"results": [{"status": "completed"}, result_link]},
            {"status": "completed", "results": [{"status": "pending", **result_link}]},
            {"type": "text", "text": "URL: https://example.org/job\nTitle: Current job"},
            {"status": "completed", "output": "The job is still running. " + LINK},
        )
        for payload in incomplete:
            with self.subTest(payload=payload):
                self.assertFalse(trace.has_source(payload, async_result=True))
        payload = {"data": [{"state": "completed", "results": [result_link]}]}
        self.assertTrue(trace.has_source(payload, async_result=True))

    def test_sources_heading_does_not_borrow_a_link_from_elsewhere(self):
        prose = "A completed report should cite its own primary evidence for this finding."
        for asynchronous in (False, True):
            for tail in ("", "None.", "[docs](https://example.org/help)",
                         "\n## Status\nhttps://example.org/status"):
                with self.subTest(asynchronous=asynchronous, tail=tail):
                    body = ("Status: completed\n" + prose + " [Report](https://example.org/job)\n"
                            "## Sources\n" + tail)
                    self.assertFalse(trace.has_source(body, async_result=asynchronous))
            for source in ("[RFC](https://example.org/rfc)", "- https://example.org/rfc"):
                body = "Status: completed\n" + prose + "\n## References\n" + source
                self.assertTrue(trace.has_source(body, async_result=asynchronous))

    def test_reports_require_source_evidence_and_terminal_status_when_present(self):
        self.assertTrue(
            trace.has_source(
                "Sources: [Python](https://www.python.org/). Running Python requires an interpreter."
            )
        )
        self.assertTrue(
            trace.has_source(
                {
                    "status": "completed",
                    "results": [
                        {
                            "url": "https://example.org/article",
                            "title": "Signal processing",
                        }
                    ],
                }
            )
        )
        self.assertFalse(
            trace.has_source(
                {
                    "status": "running",
                    "results": [{"url": "https://example.org", "title": "Example"}],
                }
            )
        )
        self.assertFalse(
            trace.has_source({"data": {"statusCode": 403, "content": LINK}})
        )
        self.assertFalse(trace.has_source({"ok": False, "content": LINK}))
        self.assertFalse(
            trace.has_source("Request failed. See [help](https://example.org/help)")
        )
        self.assertFalse(
            trace.has_source("Request reference: https://example.org/help")
        )

    def test_transcript_paths_stay_inside_configured_projects(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            parent = Path("-project/11111111-1111-1111-1111-111111111111/subagents")
            (root / parent).mkdir(parents=True)
            name = parent / "agent-demo.jsonl"
            (root / name).write_text(
                "\n".join(map(json.dumps, [use(), result(), handback()]))
            )
            meta = (root / name).with_suffix(".meta.json")
            meta.write_text(json.dumps(META))
            self.assertTrue(
                trace.read_transcript(root, str(name), BASELINE, 1)[
                    "eligible_for_quality_grading"
                ]
            )
            for wrong in (
                str(root / name),
                "../" + str(name),
                str(name).replace("subagents", "other"),
            ):
                with self.assertRaises(ValueError):
                    trace.read_transcript(root, wrong, BASELINE, 1)
            for target in (meta, root / name):
                contents = target.read_text()
                target.unlink()
                target.symlink_to(root / "other")
                with self.assertRaises(OSError):
                    trace.read_transcript(root, str(name), BASELINE, 1)
                target.unlink()
                target.write_text(contents)
            (root / "alias").symlink_to(root / "-project", target_is_directory=True)
            with self.assertRaises(OSError):
                trace.read_transcript(
                    root, str(name).replace("-project", "alias"), BASELINE, 1
                )

    def test_full_model_identity_is_checked_even_when_the_whole_child_agrees(self):
        for expected, observed, accepted in (
            (BASELINE, BASELINE, True),
            (CANDIDATE, CANDIDATE, True),
            ("claude-opus-5-6", "claude-opus-5-6", True),
            ("claude-sonnet-5-6", "claude-sonnet-5-6", True),
            ("claude-opus-5-6", BASELINE, False),
            ("claude-sonnet-5-6", CANDIDATE, False),
            (BASELINE, "claude-opus-5-6", False),
            (CANDIDATE, "claude-sonnet-5-6", False),
            (BASELINE, "claude-opus-4-6", False),
            (CANDIDATE, "claude-sonnet-4-6", False),
            (CANDIDATE, "claude-sonnet-5-5-variant", False),
            ("sonnet", "sonnet", False),
        ):
            events = [use(), result(), handback()]
            for event in events:
                if event["type"] == "assistant":
                    event["message"]["model"] = observed
            with self.subTest(expected=expected, observed=observed):
                evidence = trace.summarize(events, META, "demo", expected, 1)
                self.assertEqual(evidence["expected_model"], expected)
                self.assertEqual(evidence["models"], [observed])
                self.assertEqual(evidence["eligible_for_quality_grading"], accepted)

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
        missing = handback()
        del missing["message"]["model"]
        self.assertFalse(
            self.summarize([*events[:-1], missing])["eligible_for_quality_grading"]
        )
        switched = handback()
        switched["message"]["model"] = "claude-sonnet-5-5"
        self.assertFalse(
            self.summarize([*events[:-1], switched])["eligible_for_quality_grading"]
        )
        self.assertFalse(self.summarize(events[:-1])["eligible_for_quality_grading"])
