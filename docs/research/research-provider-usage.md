# Research provider calls

Run `node scripts/research-provider-usage.js` to count provider requests made by
the conductor for each invocation of `/research:deep` and `/flow:deepen-plan`.
An optional first argument selects the Claude projects directory. Further
arguments filter project directory names by substring.

The report joins typed commands or Skill invocations to their conductor via the
Agent call ID and the matching subagent transcript metadata. It deduplicates
replayed tool-use IDs, counts retries and polling as separate requests, and
reports `attemptedProviderCalls` (all deduplicated requests),
`deniedProviderCalls` (present when PreToolUse or budget hooks return an error
tool result), and `providerCalls` (confirmed non-denied dispatches) across the
six research providers and the optional GitHub code-search tool. Arguments,
results, session IDs and project paths are omitted. Use provider billing data
for dollar amounts.

Check `tracedLaunches` against `conductorLaunches`. A missing trace makes the
reported counts a lower bound. A run with no trace produces `null`, including
when the command never needed to launch the conductor. A nonempty trace can also
come from an interrupted run. Traces with torn lines or malformed assistant
records (missing a usable `message.content` array) are flagged in
`damagedLaunches` and excluded from `tracedLaunches`, while any valid records in
the same file still contribute counts as lower bounds. The report also flags
main transcripts with unreadable records. A user extension in the budget
launcher remains part of the preceding invocation. Use completed representative
runs for a typical-call baseline.

On December 6, 2026, the WSL transcript store contained one recognized
`/flow:deepen-plan` invocation and no attributable conductor launch. The Windows
store contained no recognized invocations. Typical counts for both commands
remain pending. The deterministic integration cases cover parallel tool calls,
polling, retries, copied turns, missing traces, and unrelated conductors.

## Opt-in request allowance

The plugin's `scripts/research-budget.py` runs the existing workflow in a
dedicated Claude Code session with a shared request allowance. On December 6,
2026, the launcher opened Claude Code 2.1.335 in a terminal. Each command loaded
and dispatched its research-conductor definition using a local model fixture and
a local Exa MCP server. With a limit of two, the conductor issued four
concurrent tool requests in each run. The launcher printed the totals on exit
and offered the terminal user an extension.

| Workflow           | Attempted | Reached the MCP server | Denied | Exa reservations |
| ------------------ | --------: | ---------------------: | -----: | ---------------: |
| `research:deep`    |         4 |                      2 |      2 |                2 |
| `flow:deepen-plan` |         4 |                      2 |      2 |                2 |

This measures host enforcement on the fixture. Typical production request
counts, provider billing, and live answer-quality comparisons remain open.
