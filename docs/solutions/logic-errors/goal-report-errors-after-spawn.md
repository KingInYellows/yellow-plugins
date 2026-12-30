---
title: 'Report failed spawns separately from unexpected errors after approval'
date: 2026-12-28
category: logic-errors
track: bug
problem:
  'An unexpected exception after an approved start lost its cause and exposed
  the raw message. A failed spawn could also expose part of the engine path.'
tags: [yellow-goal, child-process, redaction, approval]
---

## Where the failure happened

Manifest rendering and approved execution start separate processes. A valid
manifest proves the first process worked. It says nothing about whether the next
process started. The CLI test removes a disposable fake executable between those
steps and checks for setup advice without a warning about used approval.

An invalid event can still supply the first run ID before its payload fails
validation. Redact that diagnostic too. Omit oversized run fields because a
partial credential may no longer match the original value. For validation
errors, select decoded paths and messages before redaction and clipping. JSON
quoting can otherwise hide part of a credential.

Refusals with no events take a separate reporting path. Only show an
approval ID if it has the expected UUID form and redaction leaves it
unchanged. Keep the refusal outcome if its optional v2 ID is an empty or
otherwise unusable string. A supplied v3 ID still has to be valid.

### Check that stdout was empty

The framer counts consumed bytes only after a complete line. A partial first
event also leaves that counter at zero. Call `framer.finish()` before reading
stderr as a refusal or an argument error. Otherwise a broken stream can
produce advice to retry an approval that may have been used.

An exit status of 1 and empty stdout only establish a refusal when the error
code matches a known pre-run failure, including cancellation before approval
consumption. The engine writes `RUN_WORKER_FAILED` and
`RUN_VERIFICATION_REJECTED` after consumption. Without the corresponding
event stream, report a protocol error and direct the operator to the ledger.
Take the same precaution for unknown codes. Checking only those two names
would let a damaged terminal error imply that no money was spent.

The release check compares all accepted codes with the approval errors and
request validation in the verified package. Recheck where the engine
consumes approval at each upgrade. A code can keep its name while moving
to a later stage.

## What to preserve

Keep the original exception in the non-enumerable error cause through each
diagnostic wrapper. Serialize only the allowlisted report fields. Clean the
message before wrapping it, including a thrown string from a callback. Use both
environments for redaction because the parent can mention a value the child
never received. Pass only the filtered environment to the child.

After an approved start, retain the advice to check the ledger and bundle before
another approval. The fake engine tests exercise a validator failure during
streaming and another after the engine exits.

Validate a complete v2 summary against its spend when the summary arrives.
If it claims verification after a failed worker, report that protocol
error even if the operator cancels before close. Include the cancellation
cause. An interruption before any summary can still leave an incomplete
stream and produce a transport error.

## Where to escape the report

A path or summary can contain a report delimiter. Unicode line separators can
put it on its own line even in a single JSON record. Escape those characters in
the serialized JSON. Parsing must recover the exact paths and manifest used to
check the approval. Any consumer building a new fenced report from decoded
values must escape them again for that output.
