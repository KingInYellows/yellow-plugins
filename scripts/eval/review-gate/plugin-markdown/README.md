# Plugin Markdown reviewer selection

This offline corpus measures the four Step 4 reviewers that share a
plugin-surface path trigger. It uses the existing `persona-shadow.sh exact`
selector. Replay each changed file in isolation to distinguish an editorial hunk
from the other work in the same PR.

## Baseline, December 6, 2026

At `ac1c055be`, each of the three editorial examples and three incident examples
selected all four reviewers. Those are deterministic trigger counts. A completed
interactive review can dispatch a different number after depth, override, and
focus settings apply.

| Projected change                                                                                                               | Selection expectation                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [#1778](https://github.com/KingInYellows/yellow-plugins/pull/1778), create-agent-skills                                        | Updating model-generation wording leaves the CLI interface untouched.                                                                                                     |
| [#1176](https://github.com/KingInYellows/yellow-plugins/pull/1176), council reviewer and Codex executor (one fixture per file) | Documenting why each agent inherits its model leaves the CLI interface untouched.                                                                                         |
| `1610-fork-policy-origin`, `1648-egress-after-legacy`, `1649-runs-checkout-validator`                                          | These labeled incidents changed executable or trust-sensitive behavior in Markdown. Preserve coverage for all three. Their complete PRs stay in the normal recall corpus. |

Five October review-ledger exports cover PRs #1286, #1289, #1291, #1292, and
#1293. Each changed a plugin entry point and at least one non-Markdown file. The
exact reviewer ID `cli-readiness-reviewer` raised 10 findings, with all 10
unresolved. `agent-cli-readiness-reviewer` raised 22, with one kept and 21
unresolved. Short attribution names have their own rows in the ledger and may
overlap on the same finding. These mixed PRs leave the kept rate on prose-only
reviews unknown.
[Monthly scorecard](../../../../docs/research/quality-scorecard.md)

## Run the offline comparison

Run with a full clone, Bash, Git, jq, and Python 3. Some early incident heads
belong to PR branches. Fetch missing objects once before replaying offline:

```sh
git fetch --no-tags origin 6e10f6531c53ae53e590d218c808e51d2676b1c1 49e8749528a918b70c6c77b09f3e8f1bb50a3505 0ecf3439b0a837fea0d8af748b608d37a98fe885
python3 scripts/eval/review-gate/plugin-markdown/replay.py
```

The default checks the recorded baseline (four selected on each row). The
candidate bar is two on the editorial rows and four on each incident row. Only
the two CLI-readiness reviewers are candidates for removal on explanation-only
changes. Retain the plugin-contract and agent-native reviewers in this
experiment. Preserve the current selection for changes to executable
instructions, frontmatter, command arguments, tool access, interactive prompts,
schema, or output, and whenever the classification is uncertain. To grade a
candidate, run the same command with `--candidate`.

## Live orchestrator comparison

Materialize the six isolated, one-file fixture repositories outside the checkout
before running the live comparison so both builds inspect the exact pinned diffs
rather than multi-file historical PRs:

```sh
python3 scripts/eval/review-gate/plugin-markdown/replay.py --export-dir "$EXPORT_DIR"
```

That writes `<EXPORT_DIR>/<case>/` (`base_sha`..`head_sha` per fixture) and
`<EXPORT_DIR>/fixtures.json`. Either push each materialized
`base_sha`/`head_sha` pair to a disposable fixture PR for `/review:pr` Step 4,
or pass each local `repo_dir` (`base_sha`, `head_sha`) to the headless
orchestrator under test, keeping profile, review depth, focus, model, and
explicit overrides identical between baseline and candidate runs. Record
`source_base`, `source_head`, `base_sha`, and `head_sha` from `fixtures.json`
alongside every result.

Verify which reviewers actually spawned and completed from the run's spawn or
Coverage records (`Reviewers run` / `Reviewers skipped` in the `/review:pr`
report, or `coverage.ran` / `coverage.failed` in `review-gate` output) rather
than the shadow log's pre-spawn `dispatched` field or total counts alone:

- On every baseline row and every candidate incident row, all four target
  reviewers (`plugin-contract-reviewer`, `cli-readiness-reviewer`,
  `agent-cli-readiness-reviewer`, and `agent-native-reviewer`) must spawn and
  complete (`coverage.failed` must omit all four); a baseline missing any of the
  four cannot qualify this comparison.
- On every candidate editorial row, from that four-reviewer group, **only**
  `plugin-contract-reviewer` and `agent-native-reviewer` may spawn and complete,
  while `cli-readiness-reviewer` and `agent-cli-readiness-reviewer` are omitted.

Retain both the expected/actual launched reviewer lists and input SHAs with each
case ID before changing the default. Attach the separate registered
review-quality gate for the complete incident/control corpus against a stable
reviewer, including the disposition of
[CLAUDE-417](https://linear.app/kinginyellow/issue/CLAUDE-417).
