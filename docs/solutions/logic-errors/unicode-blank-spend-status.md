---
title: 'A blank spend status can look like a failed attempt'
date: 2026-12-28
category: logic-errors
track: bug
problem:
  'The budget check accepted an invisible or padded status as evidence of a
  failed attempt.'
tags: [yellow-goal, unicode, budget]
---

## Why a blank status matters

An engine can report a cost above the action cap for an attempt it already
failed. An unreadable status gives no such assurance. The watcher must treat its
cost as unknown even if the record contains a small numeric amount.

Decode the bounded line as UTF-8 first. JavaScript `trim()` still leaves NEXT
LINE (U+0085) intact, while Unicode's `White_Space` property excludes the byte
order mark (U+FEFF) that `trim()` removes. A zero-width space can also look
blank, and a padded success differs from the exact label `success`.

Filtering character classes still misses BRAILLE PATTERN BLANK (U+2800).
Appending it to `success` left a $1.01 spend unchecked against a $1 cap.
Even an ordinary typo has the same effect if every label other than
`success` counts as a failure.

Use `hasSpendStatus` in `plugins/yellow-goal/src/spend-watch.ts` for both
checks. Match the decoded string exactly against the pinned engine's spend
labels. The old test values `x`, `échec` and `over-budget` cannot establish
failure. The engine uses `budget` when it rejects a cost above the cap.
Recheck the list against `SpendExitClass` and `AgentRunFailureClass` at
each engine pin change.

The v3 validator rejects an unreadable status. The independent watcher also
checks records after validation stops, so a late unreadable status still
requests a stop. Test literal and escaped forms, split UTF-8 bytes and a real
failure label.
