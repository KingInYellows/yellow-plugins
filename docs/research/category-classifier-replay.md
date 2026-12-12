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
