---
title: 'Keeping the review ledger across a reopen after export-yield'
date: 2026-12-29
category: logic-errors
track: bug
problem: 'The first write on a reopened PR erased findings and dismissals.'
tags: [yellow-review, review-ledger, reviewer-yield, jq, recovery]
---

## How the bug appeared

After a closed PR was archived and reopened, `fold` still showed its pending
findings. The first `reconcile` then removed them. The writer reused the prune
path to avoid counting the previous review twice. That path removed the only
record of which findings a reviewer had already dismissed.

## Separate the two questions

`plugins/yellow-review/lib/review-ledger.sh` keeps the append-only log and
answers two questions under the same PR lock.

1. What is still open? Fold every observation and transition. The original ID,
   fix evidence and dismissal dependencies remain available.
2. What belongs in this closure's yield? When a writer confirms a live `OPEN`
   after export, record the previous `closedAt` and the number of existing lines
   in `.fresh`. Only later observations contribute IDs and reviewers.
   Deduplicate each reviewer per ID in this period. Use the lifetime fold for
   final state and count rework only for contributing findings with a new
   `applied` or `fixed` transition.

Line counts follow append order even when timestamps tie. An observation can
merge with an existing open ID without writing a new transition, so folding only
the suffix would omit a valid finding. A completed `observe` marks `.reviewed`
with the period it belongs to. An old review cannot give a triage-only pass
credit for a clean review. When a PR closes after triage alone, keep the last
real archive as the marker. The next confirmed reopen advances the line count
past any fixes from that triage pass. A later review of the same ID cannot
inherit those fixes as its own rework.

Retry a failed export while the PR is still closed, even after triage alone. The
log survives a failed marker write, but a later reopen can count earlier work if
the closure was never recorded.

## Keep interruptions recoverable

- Stage the count file as `.json.pending` outside the rollup's filename pattern.
  Commit `.exported`, then rename the staged file. A retry can finish the rename
  before replacing the snapshot or advancing the period.
- Replace `.fresh` before removing `.exported`. Refuse the write if either
  operation fails. No new observations can slip into the old period.
- A failed tool is insufficient proof of a bad record. Only a successful fold
  reporting skipped or unpaired records can allow explicit discard. Quarantine
  an unparseable final fragment before deciding whether there is a sample. A
  fragment alone supplies no evidence of a review.
- Explicit prune writes the tombstone before removing the log. Remove the log
  separately so a failed unlink leaves every marker intact. A tombstone and an
  absent log allow a retry to finish clearing leftover sidecars.

Older cumulative archives remain readable. Upgrade all writers sharing the clone
together. An older writer may still delete an exported ledger on reopen. Reuse
of a GitHub closure timestamp within one second still means a single archive
name.

## Verify

Run `bats plugins/yellow-review/tests/review-ledger*.bats` and
`pnpm exec vitest run tests/integration/review-yield-rollup.test.ts`. The ledger
tests use disposable repositories and a fake GitHub CLI. Compare archived bytes
after injected failures as well as the reader's finding IDs, reviewer counts and
pending total after recovery.
