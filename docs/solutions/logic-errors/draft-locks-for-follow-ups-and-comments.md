---
title: 'Lock a draft before choosing its retry key and through cleanup'
date: 2026-12-28
category: logic-errors
track: bug
problem:
  'Two Cursor follow-ups could send one draft under different keys, and a
  concurrent Devin discard could leave only a comment marker.'
tags: [yellow-cursor, yellow-devin, concurrency, idempotency, bats]
---

## What raced

Two calls to `cursor-prompt.sh` could both see no saved key. Each could then
generate a different key and send the same follow-up. Renaming the key file
atomically still left the read and the send outside that operation.

`devin-message.sh` locked comment lookup, but `discard` removed the draft and
the lock during that lookup. A failed `cat` followed by a successful marker
`printf` let the GitHub client post just the marker.

## How to prevent a repeat

Have every operation on the draft acquire the same directory lock before reading
it. Keep it until the send result and cleanup are complete. An empty owner
directory inside the lock lets an old caller detect replacement before dispatch
or release. Compare the draft with the checked text after waiting and send the
checked text directly. An uncertain result keeps the original draft and retry
identity.

The Bats tests pause fake Node at key generation and dispatch, and fake `gh` at
comment lookup. Run a competing call while the first waits, then inspect the
recorded invocations and body. A refusal alone cannot prove that no duplicate or
empty comment went out.
