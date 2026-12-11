# Remaining routing experiments (CLAUDE-319)

The model-routing policy leaves three decisions open after the exploratory
browser cases. On December 6, 2026, offline checks exercised the graders and
prepared the inputs below. The new fixtures have no live model grades.

| Candidate | Fixed input | Comparison |
| --- | --- | --- |
| Compounder's Category Classifier | `2026-12-06-classifier.json`, 18 cases, three per category. Five are documents from pinned repository commits and 13 are synthetic. Each grader checks the category, lowercase slug, length and exact two-line result. | First compare old and calibrated instructions on Sonnet/medium. Then compare Sonnet and Haiku at medium with the same calibrated text. Three repetitions per case and arm give 162 rows altogether. |
| Conditional reviewers in `/flow:work` | `2026-12-06-work-reviewers.json`, four defective changes and four clean controls per agent. The security cases concern data disclosure. The performance cases concern unnecessary work. | Both `security-sentinel` and `performance-oracle` use Opus/high. Each has a Sonnet/high arm. Three repetitions give 96 rows. The other two reviewers already use Sonnet. |
| Research conductor | Use the [four fixed questions and blind answer rubric from CLAUDE-324](https://github.com/KingInYellows/yellow-plugins/blob/3d668fc311f3fc90c4df9ea99a9ef527ec14ac57/scripts/eval/research-quality/README.md). Keep the same approved provider availability, versions, request allowance and routing code throughout. | Compare two unchanged Opus/high runs before staging the same plugin with only the conductor's model changed to Sonnet. Use three repetitions per question per build. Record provider receipts, answer grades and model usage separately. |

## Prepare and grade

From the repository root, check the reply graders and inspect the complete
workload without using model quota:

```bash
gate=$(mktemp -d)
runner=scripts/eval/model-swap/eval.py
fixtures=scripts/eval/model-swap/fixtures
export EVAL_ALLOW_BASH=0
python3 "$runner" check "$gate/check" "$fixtures/2026-12-06-classifier.json" "$fixtures/2026-12-06-work-reviewers.json"
for lane in classifier work-reviewers; do
  python3 "$runner" prepare "$fixtures/2026-12-06-$lane.json" "$gate/$lane"
  python3 "$runner" run "$gate/$lane" --dry-run
done
```

Run unchanged A/A arms in independent work directories so result fingerprints
cannot reuse the first sample. To select the first classifier baseline,
materialize the spec with `jq 'del(.agents.new)'`; select the second
experiment's baseline with `jq 'del(.agents.old) | .configs.models |= map(select(.model == "sonnet"))'`.
For the reviewers, select the baseline with
`jq '.configs.models |= map(select(.model == "opus"))'`. Save each selected spec
in the temporary directory and pass it to `prepare`. Run the prepared arm with
`python3 "$runner" run "$work" -j 1` and then
`python3 "$runner" grade "$work"`. Keep the source revision, exact spec,
fingerprints, raw outputs and per-case results for both baselines. Select each
candidate's agent and model in the same way. Register the observed A/A rates
and pass bar before the candidate comparison under the Eval Gate in
`CONTRIBUTING.md`. Report the reviewers separately, including false positives
on each clean control. A cost claim also requires a reduction larger than the
difference between the two baseline runs.

The October classifier trial matched its filed category about two thirds of
the time at medium on both models. The new rubric distinguishes a broken CI
tool from a product bug caught in CI, an external contract from local logic,
and a privacy repair from workflow or authoring cleanup. Check the disputed
labels against the repairs before running the models, while the expected
answers remain outside each model's worktree.

The review fixtures grade a diagnostic reply. In the shipping `/flow:work`,
the caller requires a JSON file for each reviewer and logs a missing file as
a failed agent. The two reviewer definitions list only Read, Grep and Glob
and disallow Write and Edit. Before lowering either pin, replay the shipping
dispatch, verify the parent read a valid result for each reviewer, and compare
the actual aggregated findings on both models. A high direct prompt score
cannot establish a successful artifact handoff.

## Live conductor

The live procedure requires the fixed corpus and guarded launcher from
[PR #2002](https://github.com/KingInYellows/yellow-plugins/pull/2002).
Use a checkout containing that change for both builds.

Use two isolated, otherwise identical installs containing the current
`yellow-research` and its dependencies. Record the installed plugin hashes,
CLI version and provider configuration by name. Use the request-limited
`/research:deep` launcher supplied by CLAUDE-324. Pass each question verbatim
and keep work directories and memories fresh. For example, from an isolated
working directory that is using the intended install:

```bash
python3 "$plugin_dir/scripts/research-budget.py" --limit "$allowance" research:deep "$question"
```

Use the same allowance for both builds and finish the trial if it is
exhausted. Include retries and polls in request totals. Retain the generated
answer, the receiving provider's usage receipt and the completed child
transcript with its adjacent `.meta.json` privately. Check the exact child
for each run:

```bash
python3 "$runner_dir/research_trace.py" --model opus --min-providers 1 -- "$child_transcript"
```

Set `child_transcript` to the child path relative to the active Claude
configuration's `projects/` directory, for example
`-project/<session-UUID>/subagents/agent-abc123.jsonl`. For a custom profile
set `CLAUDE_CONFIG_DIR` to its configuration directory. Set `runner_dir` to
the absolute path of `scripts/eval/model-swap`. Use
`--model sonnet` for the candidate. Register the minimum number of independent
providers required for each question before the first baseline. The checker
requires a completed research-conductor launch, matching high effort and model
on its own assistant messages, and a linked source result from a matching
provider tool call. A discovery call, job creation or polling acknowledgment
does not qualify. Inspect unmatched or unrecognized formats against the raw
provider receipt, and keep them incomplete until reconciled. Grade whether the
answer's citations support the claims using the fixed rubric. Attribute a
difference to the model only when the provider routing policy and source
availability match across arms.
