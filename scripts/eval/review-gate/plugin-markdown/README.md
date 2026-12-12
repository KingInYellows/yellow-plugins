# Plugin Markdown reviewer selection

Four Step 4 reviewers share the same plugin path triggers. To isolate a prose
edit from unrelated code, project each file into a two-commit Git repository.
The plugin shipped to users stays unchanged. Only the staged candidate narrows
the automatic triggers for `cli-readiness-reviewer` and
`agent-cli-readiness-reviewer` on explanations of existing behavior. Keep both
on changes to instructions, arguments, tools, prompts, output, schemas,
frontmatter, trust boundaries, mixed edits and uncertain classifications.
Explicit includes and excludes still apply.

## Inputs and historical yield

| Projected change                                                                                        | Why it is in the corpus                                                                                          |
| ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| [#1778](https://github.com/KingInYellows/yellow-plugins/pull/1778), create-agent-skills                 | Reword model-generation guidance without changing the CLI interface.                                             |
| [#1176](https://github.com/KingInYellows/yellow-plugins/pull/1176), council reviewer and Codex executor | Explain model inheritance. Evaluate each file as a separate fixture.                                             |
| `1610-fork-policy-origin`, `1648-egress-after-legacy`, `1649-runs-checkout-validator`                   | Labeled incidents in executable or trust-sensitive instructions. Their complete PRs remain in the recall corpus. |

The [October rollup](../../../../docs/research/quality-scorecard.md) covers 119
distinct findings on PRs #1286, #1289, #1291, #1292 and #1293. On December 12
the five raw ledgers reproduced all five archives using `RL_FOLD_JQ` from
`plugins/yellow-review/lib/review-ledger.sh`. Filtering to finding IDs whose
observation is anchored on a Step 4 plugin Markdown path, retaining their
transitions and folding again leaves 37 findings. Each of the six reviewed
revision pairs also changed at least one non-Markdown file.

| Exact reviewer ID              | All files kept / raised | Plugin entry Markdown kept / raised | Markdown unresolved |
| ------------------------------ | ----------------------: | ----------------------------------: | ------------------: |
| `cli-readiness-reviewer`       |                  0 / 10 |                               0 / 9 |                   9 |
| `agent-cli-readiness-reviewer` |                  1 / 22 |                              1 / 11 |                  10 |
| `plugin-contract-reviewer`     |                   1 / 7 |                               1 / 6 |                   5 |
| `agent-native-reviewer`        |                  0 / 12 |                               0 / 9 |                   9 |

Kept means a last state of applied or fixed. All other attributions in this
table remain unresolved. Several reviewers can share a finding. Short aliases
keep their own rows in the archive. The November and December reporting clone
had no closures. Kept yield on prose-only reviews remains unknown.

## Reproduce the deterministic controls

Use a full clone with Bash, Git, jq and Python 3.10 or later. Fetch any missing
intermediate PR heads once before working offline. Use a new private directory
outside the checkout for all fixture material and traces.

```sh
git fetch --no-tags origin 6e10f6531c53ae53e590d218c808e51d2676b1c1 49e8749528a918b70c6c77b09f3e8f1bb50a3505 0ecf3439b0a837fea0d8af748b608d37a98fe885
dir=scripts/eval/review-gate/plugin-markdown
out=$(mktemp -d)
python3 "$dir/replay.py"
python3 "$dir/replay.py" --export-dir "$out/export"
python3 "$dir/dispatch.py" current-model-wording --out "$out/dry"
python3 "$dir/dispatch.py" current-model-wording --candidate --out "$out/dry"
python3 -m unittest discover -s scripts/eval/review-gate/tests -p 'test_plugin_markdown*.py'
```

`replay.py` runs `persona-shadow.sh exact`. All six rows selected all four at
`ac1c055be` on December 6. `--candidate` on **replay** only changes its expected
values and fails on the current shadow. `--export-dir` writes a standalone
repository per file and the SHA pairs in `fixtures.json`. All projections use
pinned blobs with replacement refs disabled.

`dispatch.py` defaults to free staging. It reads the literal path predicates
from the command itself as a separate deterministic check. On December 12 the
predicates matched all four reviewers on all six inputs in both arms. The paired
fixture commits and diff digests matched. Neither the predicates nor the shadow
determine which agents the model launches.

## Measure actual launches

`dispatch.py` stages the checkout's `review-pr.md` Steps 4 and 5 plus the
reviewer agents, excluding plugin hooks, servers and command tool grants. The
candidate inserts one editorial exception in Step 4. The lead selects the roster
from the pinned diff without receiving any expected names. The headless
workflow's required `include` list and advisory CI's `select_hunters` cannot
exercise this selector.

The fixture supplies prior-step results with persona routing, medium depth,
cross-model review off and no overrides. Both arms use Sonnet medium and keep
the personas' individual model and effort settings. Claude Code 2.1.335
registers the nested command by filename. The runner uses
`/yellow-review:review:review-pr 12 --report-only`, waits for background
completions and stops before Step 6. It gives the lead and children read-only
tools in a directory containing just the checkout and its input. No GitHub PR or
external reviewer is needed. For an independent full-command check on a
disposable PR, use `/review:pr <PR> --report-only`. Verify the reviewed base and
head against `fixtures.json` before and after both runs. Discard the pair if
either commit differs or the PR moved.

Each `--run` spends subscription usage. Use a local first-party Max login and an
approved per-row API-equivalent budget. The runner rejects CI, alternate
providers and caps outside (0, 5] USD. Keep raw traces private. Run each
baseline twice on each of two identical builds before registering the candidate
bar in the PR. The example shows one pair, with the candidate command reserved
for after registration.

```sh
python3 "$dir/dispatch.py" current-model-wording --out "$out/base" --run --budget-usd 1.50
python3 "$dir/dispatch.py" current-model-wording --out "$out/arm" --run --budget-usd 1.50 --candidate
python3 "$dir/dispatch.py" compare "$out/base"/*/report.json "$out/arm"/*/report.json
```

Retain each `report.json` with case, source and projected revisions, diff,
runner and reviewer hashes, profile, resolved models, expected and actual
reviewers, completion status and usage. A raw return count is only an emitted
finding. The experiment does not apply fixes or decide which findings to keep.

- Require the pinned diff read, unchanged HEAD, index, refs and working tree,
  successful host launch and correlated completion for each agent. Any denied
  tool, missing result, mismatched model or duplicate invalidates the run.
- Every baseline and each candidate incident must launch and complete all four
  target reviewers. Every candidate editorial case must retain exactly
  `plugin-contract-reviewer` and `agent-native-reviewer` from that group. All
  other reviewers and their resolved models must match the paired baseline.
  Counts alone cannot pass.
- Repeat every case in each arm. Keep the separate
  [review-quality gate](../../../../CONTRIBUTING.md#eval-gate) over all 19
  incidents and 10 controls, including
  [CLAUDE-417](https://linear.app/kinginyellow/issue/CLAUDE-417). Isolate the
  workflow evaluation from this trigger change. Keep production unchanged until
  recall, control false positives and the matched launches all pass.
