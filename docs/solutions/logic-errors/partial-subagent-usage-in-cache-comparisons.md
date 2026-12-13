---
title: Partial subagent usage can produce a plausible cache comparison
date: 2026-12-12
category: logic-errors
track: bug
problem:
  A workflow with a missing child transcript or usage block still has a
  plausible cache read share from its measured siblings.
tags: [claude-code, workflow-cost, cache, attribution]
components:
  - scripts/workflow-cost-baseline.js
  - tests/integration/workflow-cost-baseline.test.ts
---

# Partial subagent usage in cache comparisons

## Symptom

A fan-out launches two agents. One produces a complete transcript. Only the
metadata file survives for the other. The measured child supplies both terms of
the cache read fraction, so the result can look normal even when half the roster
is missing. Losing a child can move the fraction in either direction.

## Cause

The collector used transcript filenames to find metadata. That join cannot see a
metadata record whose transcript is missing. Counting calls across the fan-out
also hides a gap inside one child's transcript. One model response can span
several assistant records, with usage present on only one block.

## Fix

Check the join in both directions. Resolve each launching tool-use ID through
the session, including nested and external launches. Keep unresolved metadata
visible at session scope because the missing owner could be any workflow. Group
assistant records by message ID before declaring a response unmeasured. Check
for valid usage locally even when another session has already counted the same
message. A copied child can be complete and add no new tokens. Keep partial
totals for diagnosis. Exclude a comparison if either arm has entries in
`subagentTtlExclusions`.

Reconcile each recorded launch with the joined children. This catches a missing
child even when both files disappeared. Assign a surviving sidecar to its known
workflow before marking a gap session-wide. A launch missing from every record
still needs an independent comparison with the intended roster and completion
receipts. Verify the actual cache write counters before labeling each arm.

## Regression check

Run `pnpm exec vitest run tests/integration/workflow-cost-baseline.test.ts`. The
fixtures remove a transcript, restore an empty one and then provide a measured
response. A separate case checks that a later block can supply usage without
double counting. See the
[sampling procedure](../../research/workflow-cost-baseline.md) for the remaining
lifetime and price checks.
