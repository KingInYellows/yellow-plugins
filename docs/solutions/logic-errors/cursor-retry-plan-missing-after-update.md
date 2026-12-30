---
title: 'A saved Cursor key alone cannot verify a retry'
date: 2026-12-28
category: logic-errors
track: bug
problem:
  'An older Cursor draft can retain an idempotency key without a record of the
  original request.'
tags: [yellow-cursor, idempotency, retries]
components:
  - plugins/yellow-cursor/scripts/cursor-prompt.sh
---

# Recovering a Cursor draft after an update

Older follow-ups saved the key before dispatch but left no plan to check the
prompt and agent ID against. Generating a plan from the current file would
accept edits made since the attempt. Generating a new key could pay for the same
message twice.

The helper keeps the draft and refuses both a retry and a replacement dry run
when a saved key lacks its plan. Check the original agent's status and retain
the key for reconciliation. Only discard the draft once the outcome is known.

The regression tests in `plugins/yellow-cursor/tests/cursor-prompt.bats` start
with a key-only directory and verify that no CLI dispatch occurs, even after the
prompt changes. A separate case verifies that a dry run cannot rebind a failed
launch's key to different text.
