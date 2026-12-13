# Per-workflow cost baseline

Baseline for roadmap item R0.1 (CLAUDE-302): tokens, time and cost of the five
most-used workflows, measured from session transcripts after the fact. Later
cost claims compare against this table.

Measured 2026-11-11 on one machine, Claude Code 2.1.322, from 51 workflow runs
(27 standalone, 24 nested) in 17 sessions between 2026-10-14 and 2026-11-11.

## Baseline

| Workflow                                  | Runs                 | Active time (median / p90) | API calls | Subagents | Input | Cache write | Cache read | Output | Cost (median / p90 / max) | Subagent share |
| ----------------------------------------- | -------------------- | -------------------------- | --------- | --------- | ----- | ----------- | ---------- | ------ | ------------------------- | -------------- |
| `/review:pr`                              | 1 (0 typed, 1 model) | 57 min / 57 min            | 453       | 42        | 960   | 3.55M       | 110.86M    | 196.2k | $40.31 / $40.31 / $40.31  | 28%            |
| `/review:pr` inside another workflow      | 15                   | 10 min / 32 min            | 159       | 18        | 344   | 1.27M       | 22.64M     | 45.2k  | $7.88 / $19.72 / $32.95   | 54%            |
| `/review:resolve`                         | 7 (3 typed, 4 model) | 20 min / 40 min            | 78        | 4         | 168   | 434.0k      | 19.33M     | 35.7k  | $6.54 / $25.24 / $25.24   | 30%            |
| `/review:resolve` inside another workflow | 6                    | 12 min / 18 min            | 46        | 2         | 98    | 254.6k      | 15.32M     | 26.8k  | $2.70 / $3.46 / $3.46     | 15%            |
| `/review:sweep`                           | 5 (1 typed, 4 model) | 9 min / 1.7 h              | 146       | 15        | 310   | 1.10M       | 12.71M     | 22.8k  | $6.51 / $42.00 / $42.00   | 53%            |
| `/flow:plan`                              | 7 (4 typed, 3 model) | 52 min / 9.9 h             | 118       | 6         | 244   | 610.3k      | 9.64M      | 108.8k | $9.55 / $42.48 / $42.48   | 34%            |
| `/flow:work`                              | 7 (3 typed, 4 model) | 1.1 h / 3.5 h              | 302       | 5         | 628   | 1.62M       | 41.02M     | 118.7k | $13.54 / $67.53 / $67.53  | 26%            |
| `/flow:work` inside another workflow      | 3                    | 39 min / 7.5 h             | 119       | 11        | 266   | 835.0k      | 34.01M     | 106.0k | $14.65 / $19.60 / $19.60  | 19%            |

Token columns and API calls are per-run medians. "Subagent share" is the part of
the group's total cost spent in subagents. A row marked "inside another
workflow" counts runs that a parent workflow started, such as the `/review:pr`
step of `/review:sweep` or of `/flow:work`; the parent's row includes them.

The 27 standalone runs total $471 at API list price, across 6,050 model
responses: Claude Sonnet 5.5 3,008, Claude Opus 5.5 2,489, Claude Fable 5.2 346
and Claude Haiku 5.5 207.

## The two pools

- **Subscription usage.** Every run above was an interactive session
  (`entrypoint: cli`) on the Max subscription. The dollar figures are what the
  same tokens would cost at API list price. They size the runs against each
  other; they are not a bill, and Anthropic does not publish how tokens convert
  to subscription usage. Weekly headroom is tracked separately by R0.2
  (CLAUDE-303); see the [first usage snapshot](usage-attribution-snapshot.md).
- **Metered dollars.** Not measured here. Transcripts hold no billing
  information, and none of the five workflows ran headless in the window. The
  script reads `claude -p --output-format json` results with `--headless`, so
  metered runs can be added once their output is kept: the SessionStart drain
  logs its cost since #1774, and the eval scripts print it. Spend at research
  providers and other CLIs that a workflow calls is outside both sources.

## Method

Run `node scripts/workflow-cost-baseline.js`. It reads
`~/.claude/projects/*/*.jsonl` and each session's `subagents/` directory, adds
no hook and calls no model. `--since` and `--until` bound the window,
`--project` filters by project directory name, `--runs` lists single runs and
`--json` prints the data. When reading `--headless` results, the collector warns
on stderr about unreadable files and malformed nonblank lines. It reports the
input number and keeps valid results without printing the input text. An
unavailable explicit `--headless` path or a project that cannot be enumerated
stops the command. Missing input could otherwise look like a successful scan
with no usage.

- **Run.** A run starts at a typed command for one of the five workflows, or at
  a `Skill` tool call for one when no run is open. It ends at the next prompt a
  person types, or at the end of the transcript. Tool results, injected skill
  bodies and task notifications do not end it.
- **Nested run.** A `Skill` call for a different tracked workflow inside an open
  run starts a nested run. It ends at the next nested run or with its parent.
- **Tokens.** Each API response is counted once by message id; a transcript
  repeats its usage on every content block. Subagent usage is added to the run
  whose Agent or legacy Task call spawned the subagent, through `toolUseId` in
  the subagent's `.meta.json`.
- **Cost.** Tokens times the list prices on
  <https://platform.claude.com/docs/en/about-claude/pricing>, read 2026-11-11:
  base input, 5-minute and 1-hour cache writes, cache reads and output, with the
  higher Claude Haiku 5.5 rate for prompts over 100,000 tokens. The price table
  is in the script and must be updated when prices change.
- **Active time.** The part of the run covered by completed turns, from the
  `turn_duration` records. It leaves out time the session sat idle between
  turns.

## Limits

- **Small sample.** Transcripts are deleted after 30 days by default
  (`cleanupPeriodDays`), so the window is four weeks. `/review:pr` has one
  standalone run; read its nested row instead. With 5 to 7 runs per workflow,
  the p90 is the second-largest or largest run.
- **Run boundaries are approximate.** A run ends when the person types again, so
  a follow-up prompt mid-workflow cuts it short, and a model-invoked run in a
  long autonomous turn can include work after the workflow finished. The largest
  `/flow:plan` runs are of that kind. Aborted invocations with one or two
  responses are kept and pull medians down.
- **A forked or resumed session can split a run.** When a later transcript
  copies an earlier prompt, the responses it adds are reported as a second run
  of the same workflow.
- **Active time includes waiting** on permission prompts, questions and
  background agents inside a turn. Treat the p90 as an upper bound.
- **Not covered.** `/review:sweep-all` and `/review:resolve-stack` run the
  tracked workflows per PR but are not rows. Sessions on other machines and
  cloud sessions are not on this disk.
- **The transcript format is internal** to Claude Code and changes between
  versions. The synthetic records in
  `tests/integration/workflow-cost-baseline.test.ts` copy the 2.1.322 shape; a
  format change shows up as zero runs or zero subagents, not as an error.

## OpenTelemetry

Checked against the documentation on 2026-11-11, not by running an exporter
(<https://code.claude.com/docs/en/monitoring-usage>). With
`CLAUDE_CODE_ENABLE_TELEMETRY=1`, Claude Code exports `claude_code.token.usage`
and `claude_code.cost.usage` with `skill.name`, `plugin.name`, `agent.name` and
`model` attributes, and an `api_request` event with tokens, cost and duration.
That is per-skill attribution without transcript parsing. It was not used here
because it records nothing about past sessions, needs a collector (console and
OTLP exporters only; no file exporter is documented), reports third-party plugin
and skill names as `third-party` unless `OTEL_LOG_TOOL_DETAILS=1` is set, so
these workflows cannot be told apart without that setting, and its cost figures
are documented as approximations. It is the better source for a continuous
record if one is wanted later.

## Measuring subagent cache lifetime (CLAUDE-321)

The per-run JSON from `--json --runs` includes `subagentTokens`: input, output,
cache reads, 5-minute writes, 1-hour writes and `cacheWriteUnknownTtl` for
attributed subagents and their children. Older transcripts sometimes record only
total writes, or report one or both lifetime counters with a positive remainder
below `cache_creation_input_tokens`. Include that unexplained write volume in
the read-share denominator, and report its lifetime as unknown
(`cacheWriteUnknownTtl`). Historical cost estimates price these writes at the
default five-minute rate. A null `subagentTokens` means no attributable subagent
response had complete usage. The general `tokens`, `costUsd` and
`subagentCostUsd` estimates also count valid partial responses, once per message
ID, using only the recorded counters. A complete copy takes precedence. The
`partialSubagentCalls` field counts these estimates. Partial responses exclude
the run from cache lifetime comparisons. Check `subagentAttribution.status` as
well. `metadata-incomplete` means that the session contained a missing, invalid,
unreadable, or unresolved metadata record (`unresolved` counts sidecars with a
nonempty `toolUseId` absent from all known workflow and external launch records)
or an unreadable transcript or index. A sidecar missing its transcript
increments `missingSubagentTranscripts` on its known workflow and parent. Only
unknown owners add to the session's `missingTranscripts` count. These
diagnostics can refer to the same gap as a missing launch. Never sum them. A
child without a sidecar remains unassigned even if its filename suggests
background work. The session counts apply to each workflow because a missing
owner cannot be assigned to one run. The same status flags a run whose recorded
`Agent` or legacy `Task` launches lack matching transcripts, even when the
sidecar is gone too. The run's `missingSubagentLaunches` includes these gaps in
nested agents and workflows. An explicit host error naming a missing agent
increments `failedSubagentLaunches`. It excludes the run with `failed-launch`
even when all other transcripts are intact. A lone sidecar for a proven external
launch does not imply missing workflow usage. Incomplete token counts and costs
are lower bounds. Read share can move in either direction. `no-metadata-errors`
describes only the available metadata. The `tokens` field includes the lead as
well.

For each of `/review:pr` and `/review:resolve`, capture matched runs under both
lifetimes using the same change, plugin revision, roster, model and workload
timing. Include a reuse interval longer than five minutes. Compare cache reads
divided by total input (uncached input plus reads and writes), and compare
subagent usage cost including the higher price for one-hour writes. Require an
empty `subagentTtlExclusions` array in **both** arms. Exclude the whole pair for
incomplete attribution, null subagent usage, unknown-lifetime writes or
`subagentUnpricedCalls > 0`. The `no-usage` reason also covers any attributed
agent with a torn record, no measured calls or a response missing valid counters
on every block of its message ID. If two otherwise complete blocks of one
message disagree on model, fast-mode pricing or usage, the collector omits that
response from cost and token totals and excludes the run. A measured sibling
cannot fill those gaps. Forks can copy previous responses. The
`copiedSubagentCalls` field counts already measured responses in this run's
child transcripts. A wholly copied child contributes neither a launch to
`subagentCount` nor new usage. Compare only the incremental work in these
sessions. For a full fan-out comparison require `sharedSubagentHistory: false`
and verify the complete roster across the two arms. Shared history flags both
owners regardless of archive order. A malformed lead record marks every workflow
in that session with `incomplete-lead`. A complete child response records
explicit input, output, cache read and cache creation totals, including zeroes.
A later block with the same message ID can supply the complete counters. The
collector charges each message only after resolving its owner. An earlier
unassigned copy cannot consume that ID. Independently verify the actual launches
against the intended roster, completed responses and observed write lifetimes.
The archive cannot detect a launch missing from all records. Keep lead traffic
out of both comparisons. Record the workload and sample count beside each
result. Adopt a longer lifetime only for a fan-out whose savings exceed
repeat-run variation.

The available WSL history on December 6, 2026 contained two standalone resolve
runs. One had attributable subagent usage: three agents, 429,428 cache-read
tokens, 156,077 five-minute write tokens, 24 uncached input tokens and zero
one-hour writes. Its observed cache-read share was 73.3%. No standalone review
run or matched one-hour comparison was available in that archive. A cache
lifetime change still needs the paired measurements.

## Controlled cache comparison, December 12–13, 2026

Retain the current settings for both fan-outs. The resolver paid more for the
one-hour arm in its first matched pair. Review has no usable matched pair yet.
Neither result supports a rollout.

The experiment isolated the fan-out stages at `332a323ce`. It used the installed
Claude Code 2.1.335, a Sonnet lead at medium effort and the original agent
files. The review workload exercised four unconditional reviewers on two
sentence-case label edits. Resolve used two independent comment clusters that
the same edits had already addressed. A small entry per command reproduced the
relevant dispatch step inside a read-only fixture. These measurements exclude
the lead, the earlier workflow steps, review publication and any downstream
edits. The fixture digest starts with `3402a974d7c3`.

Each pair used a fresh session per invocation, an explicit five-minute or
one-hour `subagentPromptCacheTtl`, and a 330–420 second wait between the first
completion and reuse. The measured delays ranged from 337 to 369 seconds after
rounding. The first invocation was eligible after at least one hour of
inactivity on the fixture. Initial reads can still hit shared prefixes. All
attributed writes in the table match the requested lifetime. Read share divides
the sum of reads by total input, including reads and writes. Dollar amounts
estimate the subagents' usage at API list prices.

| Panel and arm              | Invocations | Uncached input |   Reads |  Writes | Read share | Output |      USD |
| -------------------------- | ----------: | -------------: | ------: | ------: | ---------: | -----: | -------: |
| Resolve A, 5m              |           2 |             16 |  49,824 | 112,370 |     30.72% |  2,191 | 0.307849 |
| Resolve A, 1h              |           2 |             18 |  93,926 | 100,655 |     48.27% |  2,603 | 0.438079 |
| Resolve B, 5m              |           2 |             18 |  74,080 | 120,484 |     38.07% |  2,794 | 0.336594 |
| Review A, 5m               |           2 |             36 | 102,721 |  49,449 |     67.49% |  4,255 | 0.105964 |
| Review A, 1h, initial only |           1 |             20 |  74,783 |  12,696 |     85.47% |  2,145 | 0.059211 |
| Review B, 5m               |           2 |             42 | 131,083 |  49,793 |     72.45% |  4,185 | 0.108314 |

The preregistered rule required two matched comparisons per command, a lower
cost in each pair, a mean saving larger than the greater within-arm spread, and
preserved quality. All twelve resolver dispositions matched the files and
included evidence. The increase in read share in resolve A came with a **42.3%
increase** in estimated cost. That fails the per-pair condition even before B
completes.

Review A's one-hour reuse ran an unexpected lead `Glob`. Exclude both arms of A
from adoption evidence. Keep the five-minute observations and the one-hour
initial measurement above for diagnosis only. Two of the four reviewers added
prose outside their JSON on five-minute A reuse, one on the initial one-hour A
and one on the initial five-minute B. All otherwise attributable reviewers
returned the expected identity and empty findings. Preserve these format
failures.

The subscription allowance ended before the one-hour B trials. Finish that arm
for both commands, then run the registered supplemental review C pair at both
lifetimes after the cooldowns. Require the same CLI, inputs, roster, models,
launch completeness and timing. Restart the comparison if these change. An
incomplete trial cannot justify a setting change.
