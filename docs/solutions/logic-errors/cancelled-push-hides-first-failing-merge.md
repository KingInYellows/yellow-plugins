---
title: 'A cancelled push can hide the first failing merge'
date: 2026-12-28
category: logic-errors
track: bug
problem:
  'CI failure harvesting can blame the next unrelated PR after a cancelled run'
tags: [github-actions, concurrency, harvest]
components: [review-gate]
---

## Problem

A code change lands while validation is busy. Its waiting run is replaced by a
documentation push. The next CI failure points at the documentation SHA, even
though the code change broke the build. Filtering out cancelled runs and
considering only the failed head loses the earlier merge.

## Solution

In `scripts/eval/review-gate/harvest.py`, use the last successful push for the
same workflow and branch as the exclusive start of the range. Follow the local
first-parent history through the failed push. This also finds commits without
any workflow run. Keep job evidence on the run and changed lines on each
candidate commit. Only fill the single-PR fields for a one-commit range. If the
endpoints are missing or out of order, keep the failure for manual review
without naming a culprit.
