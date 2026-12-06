# Plugin Markdown reviewer selection

This offline corpus measures the four Step 4 reviewers that share a
plugin-surface path trigger. It uses the existing `persona-shadow.sh exact`
selector. Replay each changed file in isolation to distinguish an editorial
hunk from the other work in the same PR.

## Baseline, December 6, 2026

At `ac1c055be`, each of the three editorial examples and three incident
examples selected all four reviewers. Those are deterministic trigger counts.
A completed interactive review can dispatch a different number after depth,
override, and focus settings apply.

| Projected change | Selection expectation |
| --- | --- |
| [#1778](https://github.com/KingInYellows/yellow-plugins/pull/1778), create-agent-skills | Updating model-generation wording leaves the CLI interface untouched. |
| [#1176](https://github.com/KingInYellows/yellow-plugins/pull/1176), council reviewer and Codex executor (one fixture per file) | Documenting why each agent inherits its model leaves the CLI interface untouched. |
| `1610-fork-policy-origin`, `1648-egress-after-legacy`, `1649-runs-checkout-validator` | These labeled incidents changed executable or trust-sensitive behavior in Markdown. Preserve coverage for all three. Their complete PRs stay in the normal recall corpus. |

Five October review-ledger exports cover PRs #1286, #1289, #1291, #1292,
and #1293. Each changed a plugin entry point and at least one non-Markdown file.
The exact reviewer ID `cli-readiness-reviewer` raised 10 findings, with all
10 unresolved. `agent-cli-readiness-reviewer` raised 22, with one kept and
21 unresolved. Short attribution names have their own rows in the ledger
and may overlap on the same finding. These mixed PRs leave the kept rate on
prose-only reviews unknown. [Monthly scorecard](../../../../docs/research/quality-scorecard.md)

## Run the offline comparison

Run with a full clone, Bash, Git, jq, and Python 3. Some early incident heads
belong to PR branches. Fetch missing objects once before replaying offline:

```sh
git fetch --no-tags origin 6e10f6531c53ae53e590d218c808e51d2676b1c1 49e8749528a918b70c6c77b09f3e8f1bb50a3505 0ecf3439b0a837fea0d8af748b608d37a98fe885
python3 scripts/eval/review-gate/plugin-markdown/replay.py
```

The default checks the recorded baseline (four selected on each row). The
candidate bar is two on the editorial rows and four on each incident row.
Only the two CLI-readiness reviewers are candidates for removal on
explanation-only changes. Retain the plugin-contract and agent-native
reviewers in this experiment. Preserve the current selection for changes
to executable instructions, frontmatter, command arguments, tool access,
interactive prompts, schema, or output, and whenever the classification is
uncertain. To grade a candidate, run the same command with `--candidate`.

Before changing the default, record the actual `/review:pr` Step 4
`dispatched` names for each fixture on both builds. Fix the profile, review
depth, focus, model and explicit overrides. Choose settings where every
baseline incident dispatches `plugin-contract-reviewer`, `cli-readiness-reviewer`,
`agent-cli-readiness-reviewer` and `agent-native-reviewer`. A baseline missing
any of the four cannot qualify this comparison. Require all four on each of
the three candidate incidents and fewer dispatches on each editorial case.
Retain both name sets with the case ID.

Attach the separate registered review-quality gate for the complete
incident/control corpus against a stable reviewer, including the disposition of
[CLAUDE-417](https://linear.app/kinginyellow/issue/CLAUDE-417).
