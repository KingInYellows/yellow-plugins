---
title: Missing vote locations can hide a later review stage
date: 2026-12-28
category: logic-errors
track: bug
problem: The loss worksheet attributed a dismissal despite an unplaced vote
tags: [review-gate, evaluation, diagnostics]
components: [review-gate]
---

## Problem

The same finding can appear twice in a saved review. One copy may match a
dismissal and another may reach the vote. If the second copy loses its line
number in the saved reply, treating the dismissal as conclusive hides the
possible later vote. A shortened reply can also omit both copies.

## Solution

In `scripts/eval/review-gate/losses.py`, keep a possible vote or cap when the
location is incomplete. Report an unresolved stage with both receipts unless
stronger evidence settles it. A finding absent from the saved reply does not
establish where the loss happened.

## Verification

The raw trace tests combine a dismissal with missing fields and with a different
file. The summary tests reject a changed case ID or hit count. The worksheet
reads existing results and leaves the grade unchanged.
