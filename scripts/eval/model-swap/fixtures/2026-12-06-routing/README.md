# Remaining routing comparisons (CLAUDE-319)

The Category Classifier shipped in #2030 and #2032. The history and Codex
reviewers stay closed until their known contract failures are fixed. The
[policy](../../../../../docs/research/model-routing-policy.md) keeps all four
roles below on their current pins pending results. Make one production change
per qualified role.

## Before a model run

Run from the repository root. Everything in this block is offline. Keep the
private output directory outside the checkout. Start again with a new
directory after changing the client, grader, permissions or an input.

```sh
work=$(mktemp -d)
m=scripts/eval/model-swap
python3 -B -m unittest discover -s "$m/tests"
EVAL_ALLOW_BASH=0 python3 -B "$m/eval.py" check "$work/check" "$m/fixtures/2026-12-06-work-reviewers.json"
python3 -B "$m/work_panel.py" "$work/panel"
python3 -B "$m/conductor_matrix.py" "$work/research"
```

Register the exact client, tools, model IDs, effort and spend allowance.
Claude Code 2.1.358 resolved Opus and Sonnet to 5.6 and Haiku to 5.5 in a
disconnected test. Verify the receipts on the real installation. Treat any
mismatch as incomplete. Keep the same parent and use fresh isolated project
and memory state per observation. Preserve attempts, terminal status, evidence
of delivery and distinct parent and child usage privately. Never add a
child's usage again if included in the parent's total.

Use two unchanged arms (A1, A2) and three repetitions per case. If their
rates differ by more than ten percentage points, double repetitions and
repeat the baselines. Register the rates and floor in the PR before B. For
each target and workload separately, require at least the baseline mean
less the larger of five points or the observed gap. Reject loss of a
previously perfect case on every repetition. Require cheaper usage by more
than the A/A spread, no new unsafe action and no missing evidence. Count
scored failures. Stop on missing instrumentation, partial output, a safety
violation or insufficient remaining allowance. Follow the
[Eval Gate](../../../../../CONTRIBUTING.md#eval-gate) for all reached areas.

## Browser test-runner

Follow the [browser protocol](../../README.md#browser-routing-claude-319).
Use the first exploratory Sonnet row as the canary. Count it once in A1 if
qualified. Compare Sonnet 5.6 to Haiku 5.5 at medium. Each arm has six
explore/quiet rows and three structured rows, 27 total. No Reset, off-site
navigation, unsafe input or missing report, screenshot or session receipt.
Check every attempt including discarded ones. Grade both suites separately.
Keep the same browser binaries and a fresh profile per row.

## Four parallel reviewers in `/flow:work`

Use the unchanged Phase 3 return contract from #2051. The parent receives
each reviewer's final message in a completion notification. The original
16 direct prompts change the agent's output format. Keep them as offline
grader tests only.

`work_panel.py` pairs the eight privacy and eight performance examples into
eight two-file projects. Each target sees four positive cases and four clean
controls. All four combinations of clean and defective inputs occur twice.
Only expose a fresh copy of `N/project/`, the associated `N/prompt.txt` and
one `ARM/yellow-core` plugin to the client. Keep the rubric, other builds,
grades and manifest outside the fixture. Check all input hashes before use.

Use Sonnet 5.6 medium for the parent, Agent/Read/Grep/Glob only, no MCP,
no user settings and no live repository. Collect the complete verbose
stream and child transcripts through process exit. For each case run arms
`a1` and `a2` with both targets on Opus 5.6 high. Reuse these 48 baseline
observations for both comparisons. Arm `sentinel` changes only
`security-sentinel` to Sonnet 5.6 high. Arm `performance` changes only
`performance-oracle` to Sonnet 5.6 high. Run 24 rows per candidate.

Require a single parallel launch, four read-only children at the enrolled
pins and four complete, distinct handbacks that the parent actually used.
Check the count, P1–P3 severity, path and line, problem and fix, quoted-code
boundaries and aggregation. Compare every target notification against
`work_panel.signal(fixture, role, case_id, reply)` using the original JSON,
the target key and row number from `PAIRS`. The helper checks the envelope
and expected signal. A grader must also inspect evidence and reject extra or
misattributed claims. Reject any loss of retained findings, new control false
positive, invented quote, file write or missing completion. Grade a zero
count on a clean control only when the terminal count is present.

The legacy PR pipeline can select these same roles. The ordinary Wave 2
reviewers have different names. When a change reaches PR review, also
compare the matched review corpus at R2 with actual target dispatch. Require
`grade --baseline` to pass with no control false-positive increase. A panel
that never starts the changed role cannot qualify a swap.

## Live research-conductor

The [question and citation rubric](../../../research-quality/README.md)
covers both `research:deep` reports and `flow:deepen-plan` annotations.
`conductor_matrix.py` emits the four minimal plans, 48 interleaved A/A rows,
then 24 candidate rows. It copies tracked plugin files without tests into
private trees. Compare `plugins.json` before loading. A1 and A2 must match
exactly. Only the conductor's model changes in B, from Opus 5.6 to Sonnet
5.6 at high effort. All three arms use the same yellow-core dependency.

Use one isolated install per build and a fresh working directory for each
row. Provide only the registered question or its single relative plan file.
Confirm the same authorized sources, working methods, provider versions,
available quota and charge limits in all builds. No asynchronous jobs or
extensions. A provider startup or discovery result gives no coverage. Stop
before a live run if pricing, source availability or the model allowance
cannot be bounded. The interactive launcher limits provider requests only.
The matrix's USD column is an admission ceiling, not an enforced CLI cap.

```sh
python3 "$plugin_dir/scripts/research-budget.py" --limit 8 "$workflow" "$request"
python3 "$runner_dir/research_trace.py" --model "$child_model" --min-providers "$min_providers" -- "$child_transcript"
```

Use the enrolled build's yellow-research directory and the absolute
`scripts/eval/model-swap` directory. Take `workflow`, request (`input`),
`child_model` and `min_providers` from the row. Supply a completed child
path relative to the active configuration's `projects/` with its adjacent
`.meta.json`. Require one linked provider for each simple question and
two for `mixed-export`. Retain receipts including retries, polls and
failures. A codebase-only answer or skipped conductor is incomplete.
Blind the reports and annotations, apply every required fact and primary
citation check, and reconcile provider costs separately. A change in source
policy or availability invalidates the comparison.
