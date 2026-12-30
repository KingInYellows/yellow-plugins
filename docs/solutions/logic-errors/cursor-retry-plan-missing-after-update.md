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
when a saved key lacks its plan. A list of launches or an idle agent cannot
confirm an individual send. Match the original run ID or equivalent evidence to
the attempt. Keep the draft and key until its outcome is known.

The regression tests in `plugins/yellow-cursor/tests/cursor-prompt.bats` start
with a key-only directory and verify that no CLI dispatch occurs, even after the
prompt changes. A separate case verifies that a dry run cannot rebind a failed
launch's key to different text.

## Keep the identity of an uncertain send

A shortened key can still pass the CLI's syntax check. New follow-up plans store
the key alongside the prompt and option fingerprint. Require the two copies to
match. Accept older fingerprints with their saved key, but never let a new
preview overwrite an orphaned follow-up plan. Reject ambiguous key arguments
before writing either file. Mark the plan with the operation before dispatch, so
a lost launch key cannot turn an uncertain send back into an unused preview.

Before the first send, prepare both files and install the key before replacing
the preview. If the plan rename fails, remove the new key under the same lock.
This preserves an unused preview and lets an unsent follow-up try again. A
process interrupted between writes can leave incomplete state. Treat it as
unresolved because the next process cannot verify when dispatch stopped.

Argument parsing fails before dispatch. A network error followed by a busy
response is different. The first attempt may have started the run. Preserve that
uncertainty and the request ID across retries with the same key. If Cursor
confirmed the launch but updating the local index failed, preserve the confirmed
IDs for reconciliation and keep the reservation nonterminal. An incomplete SDK
response must never become a terminal error by default. A missing run ID or an
unrecognized status leaves the outcome uncertain. Keep any returned run ID
alongside the first request ID for reconciliation, even on a follow-up.

The same draft can outlive the CLI process. A refusal on the next invocation
does not resolve an earlier timeout. Warn about that earlier attempt when a
saved key is present. If the send returned a run, keep its ID before looking up
the canonical agent. A failed lookup must not substitute a provisional ID.
Return confirmed IDs with the original error even if the recovery write fails.

Keep the send check separate from run reads. A new SDK status on a read maps to
`unknown` so the caller can inspect the run or confirm cancellation. Mapping it
to a terminal error would skip cancellation.
