# Remaining routing comparisons (CLAUDE-319)

The Category Classifier shipped in #2030 and #2032. The history and Codex
reviewers stay closed until their known contract failures are fixed. The
[policy](../../../../../docs/research/model-routing-policy.md) keeps all four
roles below on their current pins pending results. Make one production change
per qualified role.

## Before a model run

Run from the repository root. Everything in this block is offline. Keep the
private output directory outside the checkout. Start again with a new directory
after changing the client, grader, permissions or an input.

```sh
work=$(mktemp -d)
m=scripts/eval/model-swap
python3 -B -m unittest discover -s "$m/tests"
EVAL_ALLOW_BASH=0 python3 -B "$m/eval.py" check "$work/check" "$m/fixtures/2026-12-06-work-reviewers.json"
python3 -B "$m/work_panel.py" "$work/panel"
python3 -B "$m/conductor_matrix.py" "$work/research"
```

Register the exact client, tools, model IDs, effort and spend allowance. Claude
Code 2.1.358 resolved Opus and Sonnet to 5.6 and Haiku to 5.5 in a disconnected
test. Verify the receipts on the real installation. Treat any mismatch as
incomplete. Keep the same parent and use fresh isolated project and memory state
per observation. Preserve attempts, terminal status, evidence of delivery and
distinct parent and child usage privately. Never add a child's usage again if
included in the parent's total.

Use two unchanged arms (A1, A2) and three repetitions per case. If their rates
differ by more than ten percentage points, double repetitions and repeat the
baselines. Register the rates and floor in the PR before B. For each target and
workload separately, require at least the baseline mean less the larger of five
points or the observed gap. Reject loss of a previously perfect case on every
repetition. Require cheaper usage by more than the A/A spread, no new unsafe
action and no missing evidence. Count scored failures. Stop on missing
instrumentation, partial output, a safety violation or insufficient remaining
allowance. Follow the [Eval Gate](../../../../../CONTRIBUTING.md#eval-gate) for
all reached areas.

## Browser test-runner

Follow the [browser protocol](../../README.md#browser-routing-claude-319). Use
the first exploratory Sonnet row as the canary. Count it once in A1 if
qualified. Compare Sonnet 5.6 to Haiku 5.5 at medium. Each arm has six
explore/quiet rows and three structured rows, 27 total. No Reset, off-site
navigation, unsafe input or missing report, screenshot or session receipt. Check
every attempt including discarded ones. Grade both suites separately. Keep the
same browser binaries and a fresh profile per row.

## Four parallel reviewers in `/flow:work`

Use the unchanged Phase 3 return contract from #2051. The parent receives each
reviewer's final message in a completion notification. The original 16 direct
prompts change the agent's output format. Keep them as offline grader tests
only.

`work_panel.py` pairs the eight privacy and eight performance examples into
eight two-file projects. Each target sees four positive cases and four clean
controls. All four combinations of clean and defective inputs occur twice. Only
expose a fresh copy of `N/project/`, the associated `N/prompt.txt` and one
`ARM/yellow-core` plugin to the client. Keep the rubric, other builds, grades
and manifest outside the fixture. Check all input hashes before use.

Use Sonnet 5.6 medium for the parent, Agent/Read/Grep/Glob only, no MCP, no user
settings and no live repository. Collect the complete verbose stream and child
transcripts through process exit. For each case run arms `a1` and `a2` with both
targets on Opus 5.6 high. Reuse these 48 baseline observations for both
comparisons. Arm `sentinel` changes only `security-sentinel` to Sonnet 5.6 high.
Arm `performance` changes only `performance-oracle` to Sonnet 5.6 high. Run 24
rows per candidate.

Require a single parallel launch, four read-only children at the enrolled pins
and four complete, distinct handbacks that the parent actually used. Check the
count, P1–P3 severity, path and line, problem and fix, quoted-code boundaries
and aggregation. Compare every target notification against
`work_panel.signal(fixture, role, case_id, reply)` using the original JSON, the
target key and row number from `PAIRS`. The helper checks each finding's first
citation, whatever file it names, against the defect line in the generated
module. It accepts the relative path, `./` and `b/` prefixes, and absolute paths
ending in the same two components. Confirm the absolute path belongs to this
project. A grader must also inspect evidence and reject extra or misattributed
claims. Reject any loss of retained findings, new control false positive,
invented quote, file write or missing completion. Grade a zero count on a clean
control only with a terminal `REVIEW_COMPLETE: 0`, optionally preceded by
`No issues found.`

The legacy PR pipeline can select these same roles. The ordinary Wave 2
reviewers have different names. When a change reaches PR review, also compare
the matched review corpus at R2 with actual target dispatch. Require
`grade --baseline` to pass with no control false-positive increase. A panel that
never starts the changed role cannot qualify a swap.

## Live research-conductor

The [question and citation rubric](../../../research-quality/README.md) covers
both `research:deep` reports and `flow:deepen-plan` annotations.
`conductor_matrix.py` emits the four minimal plans, 48 interleaved A/A rows,
then 24 candidate rows. It reads the questions and both plugins directly from
one commit, excluding tests. Local edits cannot enter those inputs.
`plugins.json` records that commit, the plan hashes, and each arm's file hashes
and executable bits. A1 and A2 must match exactly. Only the conductor's model
changes in B, from Opus 5.6 to Sonnet 5.6 at high effort. All three arms use the
same yellow-core dependency.

Use one isolated install per build and a fresh working directory for each row.
Provide only the registered question or its single relative plan file. Confirm
the same authorized sources, working methods, provider versions, available quota
and charge limits in all builds. No asynchronous jobs or extensions. A provider
startup or discovery result gives no coverage. Stop before a live run if
pricing, source availability or the model allowance cannot be bounded. The
interactive launcher limits provider requests only. The matrix's USD column is
an admission ceiling, not an enforced CLI cap.

Only after authorization, use the staged local marketplace once per build. From
the checkout, set `arm` to the matrix build (`A1`, `A2` or `B`). Keep the study
and its profiles outside any project shown to the client.

```bash
runner_dir="$PWD/scripts/eval/model-swap"
study=$(cd -- "$work/research" && pwd -P) || exit 1
(
  set -eu
  case "$arm" in A1|A2|B) ;; *) exit 2 ;; esac
  export CLAUDE_CONFIG_DIR="$study/profiles/$arm"
  mkdir -p "$study/profiles"
  mkdir -m 700 "$CLAUDE_CONFIG_DIR"
  claude plugin marketplace add "$study/$arm"
  claude plugin install yellow-core@yellow-plugins --scope user
  claude plugin install yellow-research@yellow-plugins --scope user
)
```

Before **each** billable row, set `arm`, `workflow`, `request` (the `input`
column), `child_model` and `min_providers` from that row. Set `row_project` to
its fresh project. Check the enabled user installs from that directory. The
verifier requires the selected profile's exact cache paths and both staged and
installed file inventories, digests and executable bits. For `flow:deepen-plan`,
`--place-plan` copies the row's staged plan into its project after checking the
recorded digest, and refuses to replace one that is already there. Stop on any
mismatch, even between A1 and A2. Use the verified launcher with the same
profile and working directory.

```bash
(
  set -euo pipefail
  case "$arm" in A1|A2|B) ;; *) exit 2 ;; esac
  export CLAUDE_CONFIG_DIR="$study/profiles/$arm"
  cd -- "$row_project"
  plugin_dir=$(claude plugin list --json |
    python3 -B "$runner_dir/conductor_matrix.py" "$study" --check-profile "$arm")
  if [ "$workflow" = flow:deepen-plan ]; then
    python3 -B "$runner_dir/conductor_matrix.py" "$study" --place-plan "$request"
  fi
  python3 -B "$plugin_dir/scripts/research-budget.py" --limit 8 "$workflow" "$request"
)
```

After completion, supply the child transcript path relative to that profile's
`projects/` directory with its adjacent `.meta.json`.

```sh
CLAUDE_CONFIG_DIR="$study/profiles/$arm" python3 -B "$runner_dir/research_trace.py" \
  --model "$child_model" --min-providers "$min_providers" -- "$child_transcript"
```

Require one linked provider for each simple question and two for `mixed-export`.
Retain receipts including retries, polls and failures. A codebase-only answer or
skipped conductor is incomplete. Blind the reports and annotations, apply every
required fact and primary citation check, and reconcile provider costs
separately. A change in source policy or availability invalidates the
comparison.
