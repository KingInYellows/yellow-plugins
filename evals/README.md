# Trigger evals

These sets check whether a skill or command fires when it should and stays quiet
on near-miss prompts (CLAUDE-315, roadmap R1.2). Descriptions are trigger text,
so run the affected set before and after any description change (R2.4).

They live at repo level and never ship inside a plugin. The runner stages a
temporary root with copies of the plugins a set needs and one generated
`claude plugin eval` case per query.

## Layout

`evals/<plugin>/<component>/queries.json`:

```json
{
  "source": "plugins/yellow-core/commands/flow/plan.md",
  "queries": [
    {
      "q": "Draft an implementation plan for ...",
      "trigger": true,
      "split": "train"
    },
    {
      "q": "Implement the plan in plans/x.md",
      "trigger": false,
      "split": "heldout"
    }
  ]
}
```

- `source` is the command file or `SKILL.md`. The target must be model-invocable
  (no `disable-model-invocation: true`); internal `user-invocable: false` skills
  qualify.
- At least 8 should-trigger and 8 should-not-trigger queries, each side split
  roughly 60/40 between `train` and `heldout`.
- Near misses name a sibling's job (`/review:resolve` vs `/review:pr`), not
  unrelated chat. Write each prompt so it stands alone: the run starts in an
  empty directory with no repository.

The `debugging` set expects direct fix requests for unexplained failures to
trigger the skill. It treats known typos and other fully specified mechanical
edits as near misses (CLAUDE-397).

For the CLAUDE-397 description change, compare two full runs of the same
expanded set with three attempts per query. Both new positive queries must
trigger, and every query classified correctly in the first run must remain
correctly classified. This is the trigger suite's acceptance rule for the
description change. The separate corpus eval in
[CONTRIBUTING.md](../CONTRIBUTING.md#eval-gate) applies to command body and
other behavior changes.

Pass the two run directories' `summary.json` files to the offline comparator.
Use the summaries from the runs themselves so the CLI version, model, turn
limit, and completeness fields describe this set. The comparator exits 0 when
the candidate meets the bar, 1 when it misses, and 2 when the inputs are
incomplete or incomparable.

```bash
node scripts/eval/trigger/compare-debugging.js \
  /tmp/debugging-base/summary.json /tmp/debugging-candidate/summary.json
```

## Running

```bash
pnpm eval:skill-trigger --check                 # free: query files only
pnpm eval:skill-trigger --validate              # free: CLI loads every case, no model call
pnpm eval:skill-trigger yellow-core:flow-plan --out /tmp/flow-plan   # paid
```

A paid run calls `claude plugin eval` with `--ablation none` (a no-plugin arm
cannot fire the target), the `tool_used` grader on the `Skill` tool only,
`max_turns: 2`, Sonnet 5.5, 3 runs per query, 4 runs at once, and
`COMPOUND_DRAIN_IN_PROGRESS=1`. The CLI already runs each case under a temporary
home. If `--max-cost-usd` is omitted, the runner budgets 0.22 USD per selected
query run, rounded up to a whole dollar. A default estimate over 20 USD stops
before Claude runs. Get approval for runs above about 20 USD and pass the
approved cap explicitly. The CLI checks the cap before starting each run, so
runs already in flight finish: expect up to concurrency x 0.22 USD (about 0.90
USD at `-j 4`) over the ceiling. A run that hits the ceiling is partial and
exits 2.

A query triggers when the target fires in at least half its runs. The report
gives recall (should-trigger queries that trigger), specificity (near misses
that stay quiet), precision, accuracy, held-out accuracy and the mean trigger
rate on each side. Exit 0 when every selected set reaches held-out accuracy 0.8,
1 when one does not, 2 on a check failure, a partial run, a failed run, or a
selected query with no valid run (including a `--case` glob that matches
nothing). The CLI call stops after an hour.

Use `--case '<plugin>--<component>--p*'` (or `--n*`) to rerun one side.

## Cost

Measured 2026-11-19 on Claude Code 2.1.328: about 0.09 USD API-equivalent per
run (not a bill) for a quiet run, 0.15 to 0.22 when the target fires and loads
its body. Every run pays its own cache write. One set at 3 runs is about 5 to 6
USD. The original 64-query full run cost 19.99 USD. For the current 118 queries,
the runner's conservative default estimate is 78 USD (118 queries × 3 runs ×
0.22 USD, rounded up). A full refresh therefore requires an explicit approved
cap. Rerun only the affected sets when possible.

## What fires instead

Smoke runs show two competitors the sets measure on purpose: the model often
explores with `Bash` or `Glob` before it reaches for a skill, and the built-in
skill `code-review` competed with `/review:pr` in traced runs. A query only
counts if our target fires within two turns.

## Vehicle

Native `claude plugin eval` (Claude Code 2.1.328) won the spike in
`plans/specs/authoring-evals-and-context-budget.md` R5: it scores skills and
commands alike, because the model invokes both through the `Skill` tool (a
command as `plugin:dir:file`, for example `yellow-review:review:review-pr`). It
takes n runs and a threshold, isolates each case under a temporary home, and its
`tool_used` grader is free. Gotchas the runner handles:

- `tool_used` defaults `min` to 1, so a near miss needs `min: 0, max: 0`.
- A case may load only plugins under the eval root, and naming `plugins:`
  replaces the target, so the runner lists the target and its dependencies.
- `case.yaml` may set only `EVAL_*` environment keys; the runner sets
  `COMPOUND_DRAIN_IN_PROGRESS` in the parent environment instead.

## Baseline

`baseline.json` holds the committed per-set and per-query results. Its `sets`
map is keyed by set id. Refresh it only from a run without `--case` whose
`summary.json` has `partial: false`, `failedRuns: 0` and an empty
`unscoredCases`. After a run of one set, replace only that key in
`baseline.json` with the same key from the run's `summary.json`. Copy a whole
`summary.json` over the baseline only after a run of every set. Before starting
an eval in a reused `--out` directory, the runner removes the old aggregate,
summary, and HTML report before checking selectors and query sets. The `--check`
command leaves those files alone. A complete result requires exactly the
requested number of run records for each selected query, with boolean grader
verdicts. Use separate output directories for concurrent runs.

The top-level fields come from the full run on 2026-11-19 (Claude Code 2.1.328,
Sonnet 5.5, 3 runs per query, 19.99 USD API-equivalent, 304 s, no failed runs).
The table shows the current baseline for each set.

| Set                        | Recall | Specificity | Held-out acc. | Mean rate (should fire) |
| -------------------------- | -----: | ----------: | ------------: | ----------------------: |
| `yellow-core:debugging`    |   1.00 |        1.00 |          1.00 |                    1.00 |
| `yellow-core:flow-plan`    |   1.00 |        1.00 |          1.00 |                    1.00 |
| `yellow-review:resolve-pr` |   1.00 |        1.00 |          1.00 |                    1.00 |
| `yellow-review:review-pr`  |   1.00 |        1.00 |          1.00 |                    0.96 |
| `yellow-docs:review`       |   0.88 |        1.00 |          0.83 |                    0.83 |
| `yellow-ci:diagnose`       |   1.00 |        1.00 |          1.00 |                    1.00 |
| `github-workflow:submit`   |   1.00 |        1.00 |          1.00 |                    1.00 |

No near miss fired its target in the listed results. The later runs used Sonnet
5.5 and 3 runs per query, on Claude Code 2.1.332 until 2026-11-30, 2.1.335 from
2026-12-03 and 2.1.336 for the CLAUDE-413/416 refresh, `yellow-ci:diagnose` and
`github-workflow:submit`.

- **2026-11-25.** The first CLAUDE-326 slice raised recall for `debugging` from
  0.13 to 1.00 and `/flow:plan` from 0.25 to 0.75. The two sets cost 7.45 USD
  API-equivalent with no failed runs.
- **2026-11-27.** The second CLAUDE-326 slice raised `review-pr` recall from
  0.50 to 1.00. `resolve-pr` held at 1.00 with a shorter description. The two
  sets cost 14.05 USD API-equivalent, took 151 s, and had no failed runs. The
  `review-pr` score included p06, which paraphrased the description.
- **2026-11-30.** CLAUDE-406 replaced p06 and reran the full `review-pr` set for
  6.91 USD API-equivalent in 109 s with no failed runs. The new p06 fired 0/3,
  the other positive queries fired 3/3, and no near miss fired. Because p06
  changed, the two held-out scores measure different query sets. This eval
  measures command selection. Automatic report-only routing stays under
  CLAUDE-406 pending an eval that observes the command's actions.
- **2026-11-30.** CLAUDE-397 expanded `debugging` to 20 queries. The existing
  description caught all eight original positives, but p17 fired 1/3 and p19
  fired 0/3. All ten near misses stayed quiet. This run is the baseline (4.09
  USD API-equivalent, 104 s, no failed runs). A broader description rewrite
  lowered recall to 0.40. A smaller clause kept recall at 0.80 but both new
  positives fired 0/3. Both candidates failed the acceptance check, so the skill
  retains the original description.
- **2026-12-03.** Three description changes, each rerun as a full set on Claude
  Code 2.1.335. `debugging` now names wrong behavior and fix requests as
  triggers, says to run first even when the user only says "fix it", and lists
  fully specified edits as a near miss. A fresh run of the old description on
  the same CLI scored recall 0.80 (p17 and p19 fired 0/3). The candidate scored
  1.00 on every metric and `compare-debugging.js` accepted it. `/review:pr` now
  says to pass `--report-only` when the user wants the branch left as it is,
  which lifted the held-out p06 from 0/3 to 2/3 (recall 1.00). `/flow:plan` now
  covers "plan out" and phase-and-task breakdowns and says to run instead of
  planning in chat, which lifted p03 and p08 from 0/3 to 3/3 (recall 1.00). No
  near miss fired in any set. The five full runs (including one of the old
  `/flow:plan` description) and six screening runs of the failing queries cost
  25.31 USD API-equivalent, not a bill.
- **2026-12-03.** CLAUDE-326 slice 3 added the `yellow-docs:review` set (8
  planning-document reviews, 8 near misses naming `/review:pr`, `/docs:refresh`,
  `/docs:generate`, `/docs:audit`, `/flow:plan`, a plain edit, a diagram request
  and a PRD-template question). The old `/docs:review` description scored recall
  0.25 (only p01 and p08 fired). The trigger-first rewrite scored 1.00 on
  recall, precision, specificity, accuracy and held-out accuracy, with a mean
  positive trigger rate of 0.88 and no near miss firing. The slice also cut the
  seven document-review persona descriptions to their focus (they are dispatched
  by name) and made the other `/docs:*` commands trigger-first, lowering
  yellow-docs from 4,693 to 3,527 characters. Two runs, Claude Code 2.1.335:
  4.64 USD API-equivalent, not a bill.
- **2026-12-03.** CLAUDE-413 added two `debugging` near misses, fixing review
  comments on a PR and implementing a planned step. Neither fired, so the
  description gained no exclusion clause; the set scored 1.00 on every rate
  metric across 22 queries. CLAUDE-416 replaced the `yellow-docs:review` near
  misses n14 and n16 with a `/docs:refresh` and a `/docs:generate` request and
  tightened four yellow-docs descriptions. That set scored recall 0.88: p06
  fired 1/3, against 2/3 before. A 6-run screen of p06 fired 5/6, which points
  to run-to-run variance but does not prove it: no base screen ran on the same
  CLI and query set. The full run stays the baseline. No near miss fired in
  either set. Claude Code 2.1.336, 7.58 USD API-equivalent in all, not a bill.
- **2026-12-03.** CLAUDE-326 slice 4 added the `yellow-ci:diagnose` set (8
  failed-run diagnoses, 8 near misses naming CI status, workflow lint, runner
  health, runner setup, caching, writing a workflow and a local test failure).
  The target is the `ci-diagnose` skill that `/ci:diagnose` wraps. The old
  description already scored 1.00 on every metric. The trigger-first rewrite of
  every yellow-ci description also scored 1.00 with no near miss firing,
  lowering yellow-ci from 4,515 to 3,599 characters. Three runs, Claude Code
  2.1.336: 7.02 USD API-equivalent, not a bill.
- **2026-12-04.** CLAUDE-326 slice 5 added the `github-workflow:submit` set (8
  requests to submit uncommitted work on the current stacked branch, 8 near
  misses naming amend, merge, sync, the stack listing, tooling setup, a commit
  message, a PR review and an unstacked merge). The old description scored
  recall 0.75. A first rewrite reached 1.00 by naming "the next PR in the
  stack", but review showed the skill submits the branch it is on and never
  opens a new layer (the adapter's `add` does, from `/flow:work`). That phrase
  was dropped, and p02, p03 and the held-out p08, which asked for a new layer,
  were reworded to submit the current branch. The final description scored 1.00
  on every metric with no near miss firing. The rewrite of every github-workflow
  command and skill description lowered the plugin from 3,729 to 3,322
  characters. Six runs, Claude Code 2.1.336: 19.02 USD API-equivalent, not a
  bill.
