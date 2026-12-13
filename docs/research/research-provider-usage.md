# Research provider calls

Run `node scripts/research-provider-usage.js` to count provider requests made by
the lead and conductor for each invocation of `/research:deep` and
`/flow:deepen-plan`. An optional first argument selects the Claude projects
directory. Further arguments filter project directory names by substring.

The report joins typed commands or Skill invocations to their conductor via the
Agent call ID and the matching subagent transcript metadata. The report covers
the six providers under their bundled and generic MCP names, the native Exa and
Tavily connectors and the optional GitHub code-search tool. Within each
workflow, the report joins copied conductor traces by launch and tool-use ID,
even when the result appears in an earlier copy than the request. A replay
counts once. Results in a different launch cannot confirm a request. Retries and
polls with distinct IDs count separately.

| Field                    | Meaning                                                                                                           |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `attemptedProviderCalls` | All observed tool uses.                                                                                           |
| `deniedProviderCalls`    | Calls blocked by the host. Host permission metadata takes precedence over a legacy PreToolUse message prefix.     |
| `pendingProviderCalls`   | Attempts with no matching result or contradictory copies of a result.                                             |
| `providerCalls`          | Attempts with an observed, non-denied result, including failures.                                                 |
| `failedProviderCalls`    | The subset of `providerCalls` with an error result. For example, a provider's HTTP 403 still counts as a request. |

The denied, pending and failed fields appear when nonzero. Attempts equal denied
plus pending plus observed calls. A result shows what Claude observed at the
tool boundary. Check receiving-server logs for actual deliveries and provider
billing data for dollar amounts. Arguments, results, session IDs and project
paths stay out of the report.

Check `tracedLaunches` against `conductorLaunches`. A missing trace makes the
reported counts a lower bound. A run without a usable conductor trace or any
direct requests produces `null`. A nonempty trace can also come from an
interrupted run. Traces with torn lines or malformed assistant records (missing
a usable `message.content` array) are flagged in `damagedLaunches` and excluded
from `tracedLaunches`, while any valid records in the same file still contribute
counts as lower bounds. The report sets `mainTraceIncomplete` for unreadable
main records, unusable assistant content and malformed tool-use blocks. Intact
blocks still count. A launcher continuation resumes the preceding research
invocation even after an ordinary follow-up. Use completed representative runs
without pending calls for a typical-call baseline.

On December 12, 2026, the WSL transcript store contained one recognized
`/flow:deepen-plan` invocation and no attributable conductor launch. The Windows
store contained no recognized invocations. Typical counts for both commands
remain pending. The deterministic integration cases cover parallel tool calls,
polling, retries, copied turns, missing traces, and unrelated conductors.

## Interpreting a budget

On December 13, 2026,
[Ceramic's pay-as-you-go rate](https://www.ceramic.ai/pricing) listed $0.25 per
1,000 queries. Eight single-query searches at that rate cost $0.002 before any
plan adjustment. That example applies only to those searches. One call to
another tool can create multiple billable jobs. Check existing credit, pending
charges and any automatic refill threshold in matching units before a run.

The [bundled Exa wrapper](../../plugins/yellow-research/scripts/start-exa.sh)
pins `exa-mcp-server@3.1.8`. Its `deep_researcher_start` and
`deep_researcher_check` use `/research/v0/tasks` and its task-specific path.
[Exa retired those endpoints](https://exa.ai/docs/reference/deprecations#research-api).
A matching tool failure for HTTP 410 counts toward the request limit, even when
no report was produced. A failed start with no task ID provides no job to poll.
Keep the failure in the comparison and check actual source coverage. Check a
separately configured Exa connector independently.

## Opt-in request allowance

The plugin's `scripts/research-budget.py` runs the existing workflow in a
dedicated Claude Code session with a shared request allowance. Its report shows
the cumulative totals each time Claude exits, including after extensions.

| Field                   | Meaning                                                                                                                   |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `reserved`, `providers` | Total slots consumed and reservations by provider.                                                                        |
| `observed`, `completed` | Total results and results by provider, including errors. The host must report a matching tool-use ID and provider.        |
| `failed`                | Errors among the completed requests by provider.                                                                          |
| `pending`               | Reservations without a confirmed result by provider. Interrupted requests or missing IDs can leave a reservation pending. |
| `denied`, `denials`     | Total requests refused by the budget and refusals by provider.                                                            |
| `async_requests`        | Exa and Parallel async request counts by provider and phase, present when a known async tool was requested.               |

Each admitted `start`, `poll` and `fetch` consumes one slot. These counts are
included in `reserved`. The corresponding `denied_start`, `denied_poll` and
`denied_fetch` counts are included in `denied`. Starting an async job does not
guarantee retrieval. A provider may keep running the job after the last slot is
used. Check existing jobs before starting replacements. If a request was denied,
wait for the terminal prompt before entering an additional allowance. The
launcher discards queued input and resumes the same session on approval. Invalid
entries leave the current limit and all counters in place. Press Enter to end
the session.

The allowance covers every matching request in the dedicated session. The
transcript collector above attributes requests to a particular workflow. Neither
source measures the number of jobs a provider runs internally.

On December 6, 2026, the launcher opened Claude Code 2.1.335 in a terminal. Each
command dispatched its research conductor using a local model fixture and a
local Exa MCP server. With a limit of two, the conductor issued four concurrent
tool requests in each run. The launcher printed the totals on exit and offered
the terminal user an extension.

| Workflow           | Attempted | Reached the MCP server | Denied | Exa reservations |
| ------------------ | --------: | ---------------------: | -----: | ---------------: |
| `research:deep`    |         4 |                      2 |      2 |                2 |
| `flow:deepen-plan` |         4 |                      2 |      2 |                2 |

On December 12, a loopback-only replay on Claude Code 2.1.335 loaded the two
command definitions and their actual conductor with a scripted local model and
Exa fixture. In each case the preflight finished with a matching host denial and
no dispatched canary. The table above held for both routes. The launcher and
transcript collector each reported two completed calls and two denials. A second
replay of each workflow injected an MCP 403. Both reports counted one failure
among two completed calls with no pending reservations.

Another isolated check issued one DeepWiki request from the lead and one request
each to Ceramic, Exa, Parallel, Perplexity, Tavily and GitHub search from the
conductor. In each workflow the receivers saw five calls with five slots and
seven with seven slots. Per-provider counts in the launcher and the transcript
report matched the receiving fixtures at both limits.

On December 13, a network-isolated Claude Code 2.1.335 preflight used a
disposable one-slot ledger and three requests to one inert tool. Only the first
reached the receiver. Claude reported matching denials for both the exhausted
budget and the hook process exiting 1 without JSON. The live ledger started with
its full allowance. A host listener received zero datagrams from the profile
hook during both a successful preflight and a rejected one. The same listener
received the control datagram sent outside the preflight. The project and
profile files kept their original contents.

This measures host enforcement and reporting on the fixture. Typical production
request counts, provider billing, and live answer-quality comparisons remain
open.
