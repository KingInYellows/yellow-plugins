# Remaining routing experiments (CLAUDE-319)

The model-routing policy leaves three decisions open alongside the exploratory
browser cases. The workloads below include two independent unchanged builds
for each comparison. Counts assume a baseline gap of at most ten points.

| Candidate | Fixed input | Comparison |
| --- | --- | --- |
| Compounder's Category Classifier | `2026-12-06-classifier.json`, 18 cases, three per category. Five are documents from pinned repository commits and 13 are synthetic. Each grader checks the category, lowercase slug, length and exact two-line result. | First compare old and calibrated instructions on Sonnet/medium. If the rubric qualifies, compare Sonnet and Haiku at medium with the same calibrated text. Three repetitions per case and arm give 270 rows when reusing the calibrated Sonnet run as the first model baseline. |
| Conditional reviewers in `/flow:work` | `2026-12-06-work-reviewers.json`, four defective changes and four clean controls per agent. The security cases concern data disclosure. The performance cases concern unnecessary work. | Both `security-sentinel` and `performance-oracle` use Opus/high. Each has a Sonnet/high arm. Three repetitions give 144 rows including both baselines. The other two reviewers already use Sonnet. |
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
cannot reuse the first sample. Use an empty overlay throughout the diagnostic
arms to enforce the runner's no-Bash and no-hook rules. Select one arm at a
time with `jq`.

- Original classifier on Sonnet uses `del(.agents.new) | .agents.old.overlay=[]`.
- Calibrated classifier on Sonnet uses
  `del(.agents.old) | .agents.new.overlay=[] | .configs.models |= map(select(.model == "sonnet"))`.
  Change only the last model selection for the Haiku arm.
- Reviewers on Opus use
  `.agents[].overlay=[] | .configs.models |= map(select(.model == "opus"))`.
  Select Sonnet for the candidate.

Save each selected spec in the temporary directory and pass it to `prepare`.
Run the prepared arm with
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

Both classifier prompts are stand-ins. Also check the shipping compounder's
delegated model and target-category override for consolidation work before
changing the production pin.

The review fixtures grade a diagnostic reply. `diagnostic_review` replaces the
agent's output section in the staged system prompt and removes the sentinel's
separate output validation instructions. Both models receive the same
one-sentence defect format and the `NO_FINDING` control. In the shipping
`/flow:work`, the caller requires a JSON file for each reviewer and logs a missing file as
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

Keep the eight-request allowance per command across both baselines and the
candidate, including retries and polls. Stop at the cap without an extension.
Retain the generated answer, the receiving provider's usage receipt and the completed child
transcript with its adjacent `.meta.json` privately. Check the exact child
for each run:

```bash
python3 "$runner_dir/research_trace.py" --model claude-opus-5-5 --min-providers 1 -- "$child_transcript"
```

Set `child_transcript` to the child path relative to the active Claude
configuration's `projects/` directory, for example
`-project/<session-UUID>/subagents/agent-abc123.jsonl`. For a custom profile
set `CLAUDE_CONFIG_DIR` to its configuration directory. Set `runner_dir` to
the absolute path of `scripts/eval/model-swap`. Register the full model IDs
before launch. Both baselines require `claude-opus-5-5`. Use
`--model claude-sonnet-5-5` for the candidate. The plugin keeps its aliases.
Reject any trace where the resolved child ID differs from its registered
arm, even when the family matches. Register one qualifying provider for each
of `retry-delay`, `json-number` and `cache-policy`, and two for `mixed-export`
before the first baseline. Pass the corresponding `--min-providers` value.
The checker requires a completed research-conductor launch, matching high effort and model
on its own assistant messages, and a linked source result from a matching
provider tool call. A discovery call, job creation or polling acknowledgment
does not qualify. Inspect unmatched or unrecognized formats against the raw
provider receipt, and keep them incomplete until reconciled. Grade whether the
answer's citations support the claims using the fixed rubric. Attribute a
difference to the model only when the provider routing policy and source
availability match across arms.
