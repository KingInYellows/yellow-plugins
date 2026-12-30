# Monthly quality and cost scorecard

The Yellow Plugins maintainer refreshes this scorecard after each completed UTC
month. Review quality comes from recorded evals. Reviewer yield and rework
cover the closed and merged PRs captured in the reporting clone. Each source
has its own observation window.

## November 2026

First monthly refresh on 2026-12-01.

| Metric | Result | Evidence |
| --- | --- | --- |
| Known-incident precision proxy | 8/18 predictions (44.4%) | [November 16 review-gate report](../../scripts/eval/review-gate/results-2026-11-16.md). Ten Important predictions matched no golden finding. |
| Known-incident recall | 6/17 golden findings (35.3%) | Same review-gate run. Fifteen incident cases, zero incomplete or missing runs, and zero false positives across ten controls. |
| Held-out skill fires on expected-trigger prompts | 30/39 attempts (76.9%) | [November 19 trigger baseline](../../evals/baseline.json). Four skill sets, three attempts per held-out prompt. |
| Held-out skill fires on expected-quiet prompts | 0/39 attempts (0.0%) | Same trigger baseline. |
| Weekly subscription usage share | Pending | CLAUDE-303 weekly `/usage` snapshot. |
| Metered spend (USD) | Pending | Billing record for the reporting period. |

### Reviewer yield — 2026-11 UTC

Captured PRs: 0. Reviewer yield and rework unavailable.

## October 2026

Initial ledger backfill on 2026-12-01. This cohort covers five PRs closed
without merging. Coverage and rework reflect that sample. Weekly subscription
share and metered spend are pending for October.

### Reviewer yield — 2026-10 UTC

Captured PRs: 5 (#1286, #1289, #1291, #1292, #1293). Findings summed across closures: 119.
Rework: 1/5 PRs (20.0%).

The December backfill reported 119 under the old label “Unique findings
across PRs”. The rollup still sums the same archived counts. The new label
clarifies that a finding observed again after reopening can count in more
than one closure. The historical values below are unchanged.

| Reviewer | Raised | Kept | Dismissed | Unresolved |
| --- | ---: | ---: | ---: | ---: |
| `adversarial` | 4 | 2 | 0 | 2 |
| `adversarial-reviewer` | 28 | 5 | 0 | 23 |
| `agent-cli-readiness` | 1 | 1 | 0 | 0 |
| `agent-cli-readiness-reviewer` | 22 | 1 | 0 | 21 |
| `agent-native` | 1 | 1 | 0 | 0 |
| `agent-native-reviewer` | 12 | 0 | 0 | 12 |
| `architecture` | 3 | 2 | 0 | 1 |
| `architecture-strategist` | 4 | 1 | 0 | 3 |
| `cli-readiness-reviewer` | 10 | 0 | 0 | 10 |
| `code-simplicity` | 1 | 1 | 0 | 0 |
| `code-simplicity-reviewer` | 26 | 2 | 0 | 24 |
| `codex-reviewer` | 5 | 1 | 0 | 4 |
| `comment-analyzer` | 22 | 2 | 0 | 20 |
| `correctness` | 2 | 2 | 0 | 0 |
| `correctness-reviewer` | 14 | 3 | 0 | 11 |
| `maintainability` | 1 | 1 | 0 | 0 |
| `maintainability-reviewer` | 16 | 0 | 0 | 16 |
| `pattern-recognition` | 1 | 1 | 0 | 0 |
| `pattern-recognition-specialist` | 40 | 2 | 0 | 38 |
| `performance` | 1 | 1 | 0 | 0 |
| `plugin-contract` | 1 | 1 | 0 | 0 |
| `plugin-contract-reviewer` | 7 | 1 | 0 | 6 |
| `polyglot` | 3 | 3 | 0 | 0 |
| `polyglot-reviewer` | 3 | 3 | 0 | 0 |
| `pr-test-analyzer` | 36 | 10 | 0 | 26 |
| `project-compliance-reviewer` | 8 | 0 | 0 | 8 |
| `project-standards-reviewer` | 2 | 0 | 0 | 2 |
| `reliability` | 2 | 1 | 0 | 1 |
| `reliability-reviewer` | 6 | 0 | 0 | 6 |
| `security-reviewer` | 5 | 0 | 0 | 5 |
| `silent-failure-hunter` | 25 | 1 | 0 | 24 |

## Refresh procedure

1. In the reporting clone, run
   `bash plugins/yellow-review/lib/review-ledger.sh export-yield <PR>` for
   each closed or merged PR with a remaining ledger. Explicit prune also
   saves the aggregate under the ledger lock before removing the ledger.
2. Run `node scripts/review-yield-rollup.js --month YYYY-MM` and copy the
   table and its coverage into that month's section. Archives live in
   `yellow-review/findings-yield/` under the Git common directory. Every
   v2 closure in the month contributes, and each PR counts once in the
   coverage and rework denominators. If older cumulative v1 snapshots exist,
   count only the latest v1 for that PR in the month and all subsequent v2
   closures. After `export-yield`, reopening starts new counts on the first
   confirmed write while keeping the finding history. A completed review
   with zero new observations counts toward coverage. A triage pass alone
   contributes no sample.
3. Add the latest dated review-gate and skill-trigger results available for
   the month. Include counts and source dates. Record unavailable when the
   source has no usable sample. Retain older monthly sections.
4. Add the dated weekly `/usage` share when CLAUDE-303 supplies the snapshot,
   including the machine scope. Add metered USD from the billing record
   with the covered period and provider. Record pending when either source
   is missing. [The workflow cost baseline](workflow-cost-baseline.md)
   explains the list-price estimates and the two cost pools.

### Metric definitions

- **Known-incident precision proxy** is the share of Important predictions
  that match a golden finding in the incident cases. From review-gate
  `summary.json` case rows, use the sum of `important - unmatched.length`
  over the sum of `important`. Each prediction can contribute once.
  Unmatched predictions can include valid new findings, so this measures
  agreement with the labeled incident set.
- **Known-incident recall** is golden findings hit over golden findings
  expected on completed incident cases. Report control false positives and
  incomplete coverage alongside the incident metrics.
- **Held-out skill trigger rate** is the number of fires over attempts on
  held-out queries. Report expected-trigger and expected-quiet counts
  separately. Use the recorded `fired` and `runs` counts from complete,
  successful trigger results.
- **Reviewer yield** counts each reviewer once per finding within a closure. A
  finding observed again after a reopen counts again for that closure's
  reviewers. An old pending finding or a suppressed dismissal earns no new
  credit on its own. Kept means final state `applied` or `fixed`. Dismissed
  means final state `dismissed`. Other final states count as unresolved. A
  finding can credit multiple reviewers. Reviewer identifiers are reported as
  recorded, so aliases can occupy separate rows.
- **Rework** is captured PRs with at least one counted finding that reached
  `applied` or `fixed` in the same period, divided by captured PRs. It measures
  ledger activity, including local fixes, and covers only rework recorded in the
  clone.
