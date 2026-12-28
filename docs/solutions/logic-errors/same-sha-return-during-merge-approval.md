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
latest activity alongside the final head query. A change or a failed read leaves
the arrival unknown. On a stable rerun, the label must be from a later second
than the latest arrival. A review on the commit itself still counts.

Run the final two queries concurrently. The longer of the foreground, review and
thread lookups takes at most 300 seconds of network time with `timeout` or
`gtimeout`. Adding one concurrent window of 60 seconds leaves 60 seconds for
local processing within the 420-second Bash budget.

## Remaining limit

A delayed feed can return the same old push twice. A commit date belongs to the
commit, check suites need not run on every push and a force-push event can miss
a plain push back to the commit. None independently verifies arrival. The
validator therefore uses branch activity without a second timing source. Neither
read guards against a change after the final snapshot.

## Regression test

`plugins/yellow-review/tests/check-merge-ready.bats` changes the activity
response after the policy read while all head queries return the original SHA.
It checks that enforcement yields an unknown verdict with no label approval.
