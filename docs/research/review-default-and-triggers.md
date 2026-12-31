# Keep the persona default and its reviewer triggers

Decision proposed for CLAUDE-318 and CLAUDE-328 on December 27, 2026, at
`90d7cbb14`. Keep `/review:pr` on the persona pipeline. Keep the workflow in
shadow and leave the two CLI-readiness reviewers eligible on plugin Markdown.
Decide the default first. A persona-only optimization may no longer affect the
normal path after a switch.

## What still breaks

The
[protected-panel experiment](../../scripts/eval/review-gate/README.md#protected-panel-dispatch-experiment-claude-318)
can stage the current workflow and verifier. The client still cannot supply a
qualifying pair. Replaying a low-risk persona case through the native
[Claude Code 2.1.358 release](https://github.com/anthropics/claude-code/releases/tag/v2.1.358)
reproduced the ordering failure from 2.1.335. Only the loopback interface was
present. A scripted local responder supplied every model message.

| Scripted case    | Evidence on 2.1.358                                                                                                                                             | Decision                                            |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Low, persona     | All five automatic handbacks arrived. The 71 records include six results and four initializations after the first result.                                       | The production chronology check rejects the stream. |
| Medium, workflow | The 24 records end in two results. The passive capture preserved 25 files and all 22 distinct assistant messages from eight hunters and three verifier workers. | This side alone cannot qualify the comparison.      |

The exact low-risk suffix from the first result was

```text
result result init result init result init result init assistant result
```

Both processes exited successfully. Reconciliation matched each scripted worker
message's model and usage to the isolated session records or raw stream. The
medium recorder used the current staged workflow digest. No event was sorted or
removed. Synthetic usage cannot establish savings. The unfiltered stream digests
(SHA-256) are `931fcd2876747640588f26544f13cc420f7515fcdc097bd492a42c5cb4f45a55`
and `4340001c11b3e7a50ac21a821bf77cd0ae50f77f5918f7285dea2c1b693d4bd4`,
respectively.

The scripted requests identified Sonnet and Opus 5.6 and Haiku 5.5. The dispatch
evidence checks still expect 2.1.335 and the older model inventory. After the
paused December 30 run and the planned CLI update, recheck the raw low-risk
stream first. If any non-result follows the first result, stop. Once ordered
delivery works, requalify the version, resolved model IDs, tool inventory and
passive usage collection together. Retain the strict ordering test. Require
actual input delivery, child results and verifier work, including every distinct
child message. Progress events alone miss usage.

## Prepared comparisons

The December 24 manifest contains 22 incidents with 25 golden findings and ten
controls. The two prepared arms match on all 31 in-repository inputs, including
diff bytes, policy revision, advisory selection, effective risk and checkout.
The external incident `153-post-reap-group-kill` is outside this check. No
verdict is possible on the subset. The counts below are requested hunters before
verification. They cannot predict billed usage.

| Effective risk | Rows | Original workflow | Protected floor |
| -------------- | ---: | ----------------: | --------------: |
| Low            |    2 |                 4 |               4 |
| Medium         |   13 |               105 |             123 |
| High           |   16 |               171 |             187 |
| Total          |   31 |               280 |             314 |

The floor retains protection even for misclassified auth, security and shell
paths. The forced overlay test passed all 145 cases, including both file
versions and extensionless shell scripts. All 176 offline harness tests passed.
The [December 17 run](../../scripts/eval/review-gate/results-2026-12-17.md)
covered 29 rows and found 7 of 22 goldens with zero false positives on ten
controls. Both corpus and runtime have moved. Its parent-only cost and single
repetition cannot establish today's baseline.

All six
[plugin Markdown projections](../../scripts/eval/review-gate/plugin-markdown/README.md)
were restaged under neutral names in both arms. Three contain only prose and
three exercise executable or trust-sensitive instructions. Their inputs still
match the earlier projections, but the loaded reviewer digest changed. All four
literal path predicates matched all twelve times. Only real selection can
establish a change in launches.

The December 12 experiment on one prose projection reduced completed reviewers
from ten to eight. The two CLI-readiness reviewers dropped out. Only 30 of 56
reviewer inputs had complete evidence, and none of eight comparisons proved
retention of findings. The mean API-equivalent decrease was $0.038493 per run,
smaller than the $0.050314 baseline spread. Unknown findings stay unknown. Keep
the existing triggers.

## Conditions for reopening

1. Recheck the client as above. Restage from a single reviewed revision after
   any input change. Keep the workflow overlay outside installed plugins. Verify
   the real Step 4 roster, the full protected panel, the shipped verifier and
   the persona fallback.
2. Use the [eval gate](../../CONTRIBUTING.md#eval-gate) on the complete matched
   corpus. Run two unchanged builds with two repetitions each. Double
   repetitions if the gap exceeds ten percentage points. Register both rates and
   the floor before the candidate. Require unchanged or better Important recall,
   no increase in control false positives, no lost perfect case and a passing
   `grade --baseline`. At equal recall the grader also requires fewer reported
   agents.
3. On matching report-only persona and workflow cases, require both total tokens
   across the full tree and lead input including cache tokens to fall by more
   than the unchanged-build spread at **each** of low and medium risk. Require
   complete handbacks on both original builds before paying for a candidate.
   Keep hunter and verifier changes together.
4. Only if the affected triggers still govern normal reviews, repeat the
   original builds on fresh neutral prose cases and mixed controls. Require
   complete readable returns, a passing paired comparison that retains every
   verified baseline finding, fewer actual prose launches, intact mixed-file
   coverage and the same incident gate. Count an unresolved return as unknown,
   not as no loss. Require a drop outside the repeat spread for any cost claim.

Neither decision needs a paid retry while the transport check fails.
