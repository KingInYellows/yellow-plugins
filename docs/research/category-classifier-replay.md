# Category Classifier replay

The knowledge-compounder asks a child to choose the category and slug for a
solution. The December 12, 2026 replay separates an instruction change from a
model change. The production role inherits Sonnet 5.5 at medium effort. This
comparison keeps that setting fixed.

## Unchanged builds

Replay the classifier item and its conversation fence from
`plugins/yellow-core/agents/workflow/knowledge-compounder.md` at `fcf692228`.
The source is identical to the one used to prepare the experiment. Keep the 18
held-out cases and three consolidation controls in the same order. Two controls
supply conflicting but valid target categories. A third supplies an unsupported
category and requires `CATEGORY_FAILED`. Use three repetitions per case, the
same tool restrictions and a fresh session per row.

| Measure                      |       A1 |       A2 |
| ---------------------------- | -------: | -------: |
| Correct category or override |    60/63 |    60/63 |
| Consolidation controls       |      9/9 |      9/9 |
| Full contract including slug |    52/63 |    53/63 |
| API-equivalent usage (USD)   | 0.162084 | 0.108454 |

The six category misses all came from case 17. The classifier filed an authoring
convention under workflow. The other 15 misses were slugs longer than 50
characters. A separate live parent dispatch preserved the conflicting target
override and returned the child's answer, but reworded the delegation. The
direct role replay and that parent check measure different things.

## Acceptance criteria

The baseline rates were 82.54% and 84.13%. Their 1.59 percentage point gap is
smaller than the five-point margin. Require 50/63 full passes, all nine override
outcomes, preservation of successful categories and no complete loss on cases
01, 03, 05–09, 11–14, 16 and 19–21. A lower usage estimate must clear the
$0.05363 baseline spread to count as a saving. Evaluate any model change
separately, after the instruction comparison.

Keep the private case matrix, fingerprints, raw traces, grades and runtime
receipt under `eval/runs/2026-12-12-319-production-classifier`. The
[model routing policy](model-routing-policy.md) records adoption decisions.

## Calibrated results

The [graded runs](../../scripts/eval/model-swap/results-2026-12-12.md) passed
63/63 and 61/63 full contracts. Across the two runs the pass rate rose from
83.33% to 98.41%, a gain of 15.08 percentage points. Case 17 now chose
`code-quality` in all six attempts. No slug exceeded 50 characters. Every case
passed at least once in each run and all 18 consolidation outcomes held.

Every reply contained the exact expected label or sentinel. In calibrated B two
case 13 replies added explanations before the correct `workflow` line. Both
failed the full contract. A separate check requiring the category on the first
line in all three repetitions therefore failed for that case. The compounder
asks the model to extract the fields. Its Bash validation accepted the extracted
category and slug from both replies and rejected an unknown category, an invalid
slug and a 51-character slug. This check cannot establish how reliably the
parent would extract those fields.

The calibrated foreground dispatch preserved the role, conversation fence and
conflicting case 19 target. The Sonnet child returned a valid reply that the
parent relayed verbatim. The two dispatch checks used $0.0436341 and $0.0331126
API-equivalent respectively, outside the direct replay totals.

Keep Sonnet at medium effort and adopt the category distinctions and shorter
slug guidance. Mean usage per 63-row run rose from $0.1352692 to $0.1580077
API-equivalent, within the baseline spread. There is no measured saving.
