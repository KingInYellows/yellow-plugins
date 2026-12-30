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
   fix evidence and dismissal dependencies remain available. Refuse a log
   shorter than the retained line count, even with complete rows and a matching
   cache. A newer cache can also prove that bytes are missing beyond that line
   count. A complete final row missing only its newline can be repaired. Before
   quarantining a torn append, check the length that would remain. A damaged
   final newline can make a retained row look like a partial write without
   changing the current byte count. Leave the log and markers in place if repair
   would remove retained history. A cached zero also requires a newline at the
   recorded length.

   A single summary fails on a short log, invalid marker or unexpected file
   type. A directory or a dangling link still counts as evidence at a log, cache
   or marker path. `summary --all` reports that PR as `null`. Only a complete
   creation timestamp can stand alone without implying retained history. A
   `.reviewed` marker can record a blocking review. Validate the head, time and
   optional window even with a clean cache. A review can predate the current
   boundary after triage. A review naming a later or missing boundary stops both
   reads and writes. Restore `.fresh` before retrying. With no log, require the
   complete `0 0 0` cache before treating the review as clean. The first finding
   removes this cache before appending. If the next cache write fails, the log
   still shows the finding. Losing that log leaves the status unknown. If the
   log and cache both roll back together, the earlier boundary cannot detect
   loss of later findings. Always restore a consistent backup. The
   merge-readiness check asks for a summary even when only the review, reopen or
   export marker remains. A staged `.json.pending` file also requires a check,
   even with only a creation timestamp or no other ledger files. The checker
   reports an unknown ledger if that check fails. Only a successful empty result
   can clear a marker with no log or cache, as after an explicit prune. Only a
   complete `CLOSED <epoch>` or `MERGED <epoch>` record and an absent log
   establish a completed prune. A missing archive named by `.fresh` or
   `.exported` blocks summaries, including a cached zero. Older closures have no
   inventory once both markers advance. Check those archives against your backup
   before pruning. You can still use `fold` to inspect findings in a retained
   log while restoring the archive.

2. What belongs in this closure's yield? When a writer confirms a live `OPEN`
   after export, record the previous `closedAt`, the number of existing lines
   and the available archive checksum in `.fresh`. Older boundaries without a
   checksum still require a valid snapshot. Only later observations contribute
   IDs and reviewers. Deduplicate each reviewer per ID in this period. Use the
   lifetime fold for final state and count rework only for contributing findings
   with a new `applied` or `fixed` transition.

Line counts follow append order even when timestamps tie. An observation can
merge with an existing open ID without writing a new transition, so folding only
the suffix would omit a valid finding. A completed `observe` marks `.reviewed`
with the period it belongs to. An old review cannot give a triage-only pass
credit for a clean review. When a PR closes after triage alone, keep the last
real archive as the marker. If a different archive exists for that triage-only
closure, restore matching evidence before pruning. The next confirmed reopen
advances the line count past any fixes from that triage pass. A later review of
the same ID cannot inherit those fixes as its own rework.

Retry a failed export while the PR is still closed, even after triage alone. The
log survives a failed marker write, but a later reopen can count earlier work if
the closure was never recorded.

## Keep interruptions recoverable

- Stage the count file as `.json.pending` outside the rollup's filename pattern.
  Commit `.exported` with the closure time, the SHA-256 of the exact snapshot
  bytes including the final newline, and the retained log's byte count. This
  count protects the first closure even if the cache goes missing before the
  first reopen write. Earlier markers lack this length check. Verify the file
  before renaming it. Recheck the digest while either marker references that
  closure, including before a triage-only export or prune. A valid reviewer
  total for the same PR and closure can still be the wrong snapshot. A legacy
  timestamp alone requires an already published archive.
- If the process stopped before writing the marker, retry `export-yield` while
  the PR is still closed. Under the PR lock, it may commit the stage only if the
  final file is absent and the staged bytes exactly match a fresh count for the
  same PR, state and closure. A failed retry leaves that stage intact. Prune and
  ordinary writers still refuse an uncommitted stage. If the PR has already
  reopened, stop writers and back up the log, markers and stage together.
  Confirm that the stage was never committed and no published copy exists. Move
  only that uncommitted `.json.pending` file aside with the backup, then retry
  the write. The next export includes work since the last committed boundary. If
  uncertain, keep the files intact for manual recovery.
- After a reopen, every archive newer than the retained boundary requires its
  matching `.exported` receipt. Divergent reviewer totals can mean the archive
  and log came from different backups. Preserve both and restore a consistent
  backup before retrying. An unexplained archive at the current closure also
  blocks explicit discard, even when the log has unreadable rows.
- Reject a closure or export receipt older than the retained boundary. An
  interrupted reopen or a triage-only closure can legitimately repeat the
  boundary time. A completed review in that window, even one with no findings,
  rules out both explanations. Check for observations past the boundary too in
  case the review marker was lost. Restoring just the old receipt could
  otherwise let prune delete the only copy of a later review. Back up the log,
  markers and archives together and restore a consistent set before retrying.
- Stage the whole request, including transitions from `settle` and `reconcile`.
  Before appending, replace the `.pending` cache with `incomplete`, a digest of
  the request and the original byte count. Record failed serialization there
  too. Summary, export, prune and unrelated writes stop. Fix the tool or storage
  problem and repeat the whole request with its original inputs. A new run ID is
  allowed.
- If atomic replacement fails, create an empty `<pr>.blocked` file under the PR
  lock before extending the cache. Remove it only after checking the receipt. An
  interrupted fallback could otherwise hide the prior receipt behind a partial
  line. If the file remains, stop writers, save the entire store and verify or
  restore a consistent backup before moving it aside. If the store refused even
  the directory entry, treat any previous counts as unverified until recovery
  and retry. The merge checker looks for the guard even when it is the only file
  left for the PR.
- For an empty review with no log, save the zero-count cache before the review
  marker. Without that cache a restored marker could belong to a lost log with
  blocking findings. If the cache write fails, repeat the empty review after
  repairing storage.
- An observation retry checks the original JSON rows, including fields lost when
  reviewers report the same site. For a committed anchor, Ctags can recover
  without changing the input. Verify the same rows were accepted and grouped,
  then check the original fold and the matches by input ordinal under the lock.
  A new match to a dismissed or report-only finding could otherwise hide a
  blocker. Worktree anchors also require the original derived evidence. Keep
  older incomplete receipts without match evidence for manual recovery.
- Even with the same finding ID, a shallow repository or unreadable dependency
  can hide a lapsed dismissal. Keep the batch incomplete until the anchor and
  dependencies can be checked. A separate digest identifies an interruption
  during verification. Only that retry can finish without new records, and only
  when every accepted finding is verified as dismissed. The original rows marked
  pre-existing stay excluded. Other rejections keep recovery blocked. Save the
  completed review marker before replacing the incomplete cache.
- An append can write complete rows before returning an error. The initial
  receipt covers the retained history and that history plus the whole batch.
  Check the complete log against the expected checksum before saving the review
  marker and replacing the receipt. On a short write, narrow the second checksum
  to the attempted prefix. A matching retry checks both, saves the interrupted
  bytes in `.jsonl.corrupt-*`, then restores the original prefix before checking
  transitions again. This also covers failure to save the review marker after a
  complete append. A crash during the append can leave a prefix without a
  matching checksum. If the receipt conflicts with the log or the request is
  unavailable, keep every copy and restore a consistent backup.
- Obtain observation and review timestamps before appending findings so a failed
  clock leaves the log and previous review marker intact.
- Replace `.fresh` before removing `.exported`. Refuse the write if either
  operation fails. No new observations can slip into the old period.
- A failed tool is insufficient proof of a bad record. Only a successful fold
  reporting skipped or unpaired records can allow explicit discard. Complete
  JSON without its newline gets a newline before counting records, even if the
  record is unsupported. Quarantine an unparseable final fragment before
  deciding whether there is a sample. A fragment alone supplies no evidence of a
  review.
- Explicit prune writes the tombstone before removing the log. Remove the log
  separately so a failed unlink leaves every marker intact. Keep the export
  receipt until the other markers are gone. A tombstone and an absent log allow
  a retry to finish clearing leftover sidecars.

## Recover a missing log or archive

1. Stop writers in every worktree of this clone and save a separate copy of the
   remaining files. Locate `yellow-review/` under
   `git rev-parse --path-format=absolute --git-common-dir`. Fix a failed tool,
   permissions or disk space first. Retry without replacing files if the
   original files are intact.
2. For a missing or short retained log, restore `findings/<PR>.jsonl` from the
   same clone and PR at the last known good point. Match its `.fresh`,
   `.reviewed`, `.pending`, `.exported`, `.state` and `.closed` sidecars to the
   same backup, including which markers were absent. Leave the lock file alone.
   An `after <closedAt> <N>` marker requires the original first `N` rows and
   every later retained observation. Never reset the offset or manufacture an
   empty log to satisfy it.
3. For a missing archive, match the closure in `.exported` or `.fresh` to
   `findings-yield/<PR>-<YYYYMMDDTHHMMSSZ>.json`. Restore its exact bytes from
   that backup. A committed but unpublished archive instead needs its matching
   `.json.pending` and `.exported`. Leave the rename to the retry. Keep any
   conflicting or uncommitted file aside with the saved evidence. Do not guess
   the counts or substitute a different closure. Without a matching backup, keep
   the remaining evidence and stop for manual recovery.
4. Check `review-ledger.sh fold <PR>` against the saved finding IDs and pending
   total. Retry the failed write after a live reopen or retry
   `export-yield <PR>` while still closed. For an intended prune, retry
   `prune <PR>` after fixing the reported failure. If the tombstone is present
   and prune already removed the log, retry cleanup without restoring the log.
   `--discard-yield` cannot override a missing receipt or a tool failure.

### Upgrading an older writer

Upgrade every writer sharing the clone together. An older writer may clear the
log on reopen, or publish the count file before saving `.exported`. If the PR is
still closed at that exact timestamp, retry `export-yield <PR>`. For a matching
v1 or v2 archive, the retry verifies the PR, closure, state and every count
against the retained log before restoring the marker. If the final row lost its
newline, reads and retries repair a temporary copy until the receipt commits.
This keeps the original timestamp eligible for recovery. A newer ledger or an
advanced window rules out this repair. A reused timestamp has only one archive
name. A different snapshot cannot replace it.

An eligible archive from an earlier closure can also require a temporary copy
when creating a new archive. Record the byte count of the repaired copy used for
the counts. Including a torn fragment in that minimum would prevent the next
retry from removing it. Commit the marker and verify the new archive before
repairing the original log.

After reopening, a matching unmarked v2 file can be ambiguous. This includes the
first archive of a nonempty ledger that predates `.fresh`. An older writer could
publish that archive and then fail to save the marker. A completed prune or
reset may also have left identical counts. A newer log, review or creation
marker rules out that old file. Tied times cannot prove a boundary. If the
command reports an unmarked match, preserve both copies. The comparison uses the
rows that tail repair would keep, without changing the log. This prevents a torn
append from hiding a matching archive during recovery. Restore a backup taken
after a successful export with the matching log and `.exported` for that
closure, or a verified post-reset backup with its own creation marker and
records. Then retry the write. If neither is available, stop for manual
recovery. Copying timestamps alone cannot repair the ledger.

## Verify

Run `bats plugins/yellow-review/tests/review-ledger*.bats`,
`bats plugins/yellow-review/tests/check-merge-ready.bats` and
`pnpm exec vitest run tests/integration/review-yield-rollup.test.ts`. The ledger
tests use disposable repositories and a fake GitHub CLI. Compare archived bytes
after injected failures as well as the reader's finding IDs, reviewer counts and
pending total after recovery.
