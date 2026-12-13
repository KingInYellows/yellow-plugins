# Workflow script pilot measurements

CLAUDE-329 starts its first pilot after the CLAUDE-318 review workflow meets its
promotion criteria. Run one candidate at a time on the same inputs, client,
model, effort and plugin revision. Run the current implementation twice first to
measure the variation between unchanged runs.

| Order | Command        | Required behavior in both the current and candidate workflows                                                                                                                                                                                                                                                                             |
| ----- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | `/docs:review` | Use a document with a known factual error and a corrected control whose variants both exceed `/docs:review`'s word, requirement, or risk trigger for the seventh adversarial lens (or pair a separate six-lens control with a six-lens expectation). Retain reference findings and evidence without false findings on the corrected text. |
| 2     | `/debt:audit`  | On a fixed checkout, account for each of the five scanners, deduplicate overlapping findings in synthesis, and preserve every reference finding and unresolved item.                                                                                                                                                                      |
| 3     | `/flow:plan`   | Fix a planning request, a reference plan, and a rubric before either run. Preserve coverage of requirements, dependencies, acceptance checks, and unresolved decisions.                                                                                                                                                                   |
| 4     | `/council`     | Reuse the council behavioral fixture and its approval and skip controls. Preserve reviewer participation, dissent and independent evidence in the final decision.                                                                                                                                                                         |

For each command, judge quality first. If the candidate meets its quality bar,
compare the change in weekly subscription share for matched workloads against
the observed variation. If that measure is tied, compare peak lead input. Record
adopt or keep, paired sample sizes, quality, weekly usage, peak lead input,
total tokens, and any missing measures. Hold the decision while a
higher-priority measure is missing.

Run this locally on each participating machine. Keep session identifiers and raw
transcripts private.

```sh
node scripts/workflow-cost-baseline.js --pilot-workflows --json --runs |
  jq '{workflows, runs: [.runs[] | del(.sessionId)]}'
```

The per-run `peakLeadInputTokens` is the largest recorded lead response input
including fresh input, cache writes and cache reads. It includes nested workflow
steps running in the lead and excludes separate subagent inputs. No recorded
lead usage yields `null`, even if workers recorded usage. This peak is a
per-response context proxy. Weekly usage comes from a paired account snapshot.

Pilot mode retains executed runs when one or more lead responses lack usage. A
split response counts once, after its last block selects the workflow.
Unexecuted prompts stay out of the sample. A run with `missingUsage: true`
contributes to execution and timing counts only. Any per-run token counters are
partial observations. Use `measuredRuns` and `missingUsageRuns` to check
coverage. With no measured runs, usage statistics are unavailable (`null` in
JSON and `n/a` in Markdown). A recorded zero still counts as measured. Require
complete coverage on both sides before comparing costs.

Pilot totals require complete input, output and cache counters for every
response, a known write lifetime and a price for each model. A missing or
failed launch, a torn record, conflicting split blocks, ambiguous metadata,
an unmeasured worker or copied worker history excludes the affected run.
Exclusions propagate through nested workflows. A zero-worker run with full
lead accounting remains measurable. Inspect the launch, transcript, partial,
shared history and unpriced counters alongside the execution count.

On December 6, the local WSL transcript sample had five standalone plan runs
with peak lead inputs ranging from 135,871 to 966,219 tokens. The other three
commands had no standalone samples in this store. These historical counts supply
a baseline inventory. The four adoption decisions are pending.
