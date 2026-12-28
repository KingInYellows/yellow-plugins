---
title: 'A PR head can return to the same SHA during a merge approval check'
date: 2026-12-28
category: logic-errors
track: bug
problem:
  'A label appeared current after a branch rewind and return between two
  identical head reads'
tags: [yellow-review, approval, branch-activity, concurrency]
components: [yellow-review]
---

## Problem

A commit reached the branch at 10:01 and the owner added `merge-approved` at
10:05. While the validator read the files and policy, the branch moved away and
returned to that commit at 10:06. Both head queries saw the same SHA, so the
early activity lookup let a label from before the return approve the PR.

## Solution

`check-merge-ready` compares the latest activity at the label lookup with the
latest activity after the final head query. Both entries need the same valid
activity ID because two pushes can share a timestamp. A change or a failed
read leaves the arrival unknown. On a stable rerun, the label must be from a
later second than the latest arrival. A review on the commit itself still
counts.

If the final two queries run concurrently, the activity snapshot can miss a
return that occurs before the head read. Query the head first, then activity.
With `timeout` or `gtimeout`, the foreground, review and thread lookups take
at most 300 seconds in parallel. Cap the final pair at 30 seconds each to
leave 60 seconds for local processing within the 420-second Bash budget.

## Remaining limit

A delayed feed can return the same old push twice. A commit date belongs to the
commit, check suites need not run on every push and a force-push event can miss
a plain push back to the commit. None independently verifies arrival. The
validator therefore uses branch activity without a second timing source. A later
push can still supersede the snapshot.

## Regression test

`plugins/yellow-review/tests/check-merge-ready.bats` changes the activity
response at the final head read while all head queries return the original SHA.
It checks that enforcement yields an unknown verdict with no label approval.
