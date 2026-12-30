---
title: 'Reconcile uncertain Devin comments across drafts'
date: 2026-12-28
category: logic-errors
track: bug
problem:
  'A copied marker could falsely confirm delivery and a new draft could repeat
  an uncertain post.'
tags: [yellow-devin, idempotency, github, retries]
components:
  - plugins/yellow-devin/scripts/devin-message.sh
---

# Reconcile uncertain Devin comments across drafts

A draft marker is visible to anyone who can read the PR. Another author can
quote it, and an edited comment can retain it after the approved feedback is
gone. A new draft also gets a new marker, so searching for that marker alone
misses a post whose acknowledgement was lost.

The helper locks the normalized repository, PR number and redacted comment text
for the duration of lookup and submission. Before sending, it links an
owner-only attempt record into the shared scratch directory. A failed submit
leaves that record in place. Even a fresh draft then checks the original marker
across all pages of PR comments. Only one matching body from the same GitHub
user confirms delivery. An empty lookup cannot prove that a post never landed.

The reservation ends after confirmation or explicit recovery by the original
draft. If its directory disappears, a linked draft can still verify delivery.
Releasing an unresolved attempt then requires the same account, the same
pending record and explicit confirmation that no comment landed.

A second draft that observed the attempt keeps its own reference for
verification, even if the lookup failed. Otherwise the original draft could
confirm the post and clear the reservation, turning the second draft's retry
into another submission. A newly allocated draft can still repeat the message
after resolution. Only helpers sharing local scratch space coordinate. The Bats
cases in `plugins/yellow-devin/tests/message.bats` exercise concurrent drafts,
copied markers, changed feedback, missing evidence and later repeats.
