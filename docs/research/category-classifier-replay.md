# Category Classifier replay

The knowledge-compounder asks a child to choose the category and slug for a
solution. The December 12, 2026 replay separates an instruction change from a
model change. The first comparison kept the original production setting of
Sonnet 5.5 at medium effort. The [second comparison](#haiku-result) changed only
the classifier model.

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

The first change kept Sonnet at medium effort and adopted the category
distinctions and shorter slug guidance. Mean usage per 63-row run rose from
$0.1352692 to $0.1580077 API-equivalent, within the baseline spread. The
instruction change produced no measured saving.

## Registered Haiku comparison

Freeze the role as merged at `16188676f`, the CLI at 2.1.335 and the prompt,
case order and grader from the calibrated comparison. Keep `EVAL_ALLOW_BASH=0`,
medium effort and one fresh session per row. Only the classifier model may
change. Leave the Context Analyzer and Related Finder alone.

The two unchanged Sonnet reference scores are 63/63 (100%) and 61/63 (96.83%) at
three repetitions, a 3.17 point gap. Both clear the 95% saturation threshold.
Replay each of the 21 cases once on Haiku 5.5 and repeat each failed case twice
more. Reject a case with two failures, any lost category or a failed
consolidation override. Keep partial or inconclusive evidence out of adoption.

Compare the first repetition of each baseline to the candidate. The reference
runs passed 21/21 and 20/21 at $0.1361485 and $0.0806845 API-equivalent. Their
mean was $0.1084165 and the spread was $0.055464. Require both the initial
candidate and its total including retries to cost less than $0.0529525. Require
a real foreground delegation that preserves the calibrated task, model, effort
and override before adopting a new route. A direct model replay alone cannot
show that the host can make that dispatch.

## Haiku result

Haiku 5.5 at medium effort passed 21/21 strict replies on the first attempt. All
labels appeared first, both conflicting targets took precedence and the
unsupported category returned exactly `CATEGORY_FAILED`. No case needed a retry.
The
[matched runs](../../scripts/eval/model-swap/results-2026-12-12.md#model-comparison)
used $0.0091361 API-equivalent for Haiku, 91.57% below the Sonnet reference
mean. This measures the isolated classifier on these cases.

The foreground check confirmed a Sonnet parent could dispatch a Haiku child with
explicit medium effort and preserve the calibrated task and override. The parent
reformatted the instructions. The child received every task word and the
original fenced data. Pin only the Category Classifier on normal extraction. No
savings estimate applies to the whole workflow.
