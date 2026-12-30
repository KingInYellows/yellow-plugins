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

Use `hasSpendStatus` in `plugins/yellow-goal/src/pin.ts` for both validators
and the watcher. Match the decoded string exactly against the engine's spend
labels. The old test values `x`, `échec` and `over-budget` cannot establish
failure. The engine uses `budget` when it rejects a cost above the cap.
The release check compares the list in `plugins/yellow-goal/src/pin.ts` against
`SpendExitClass` and `AgentRunFailureClass` in the verified package. If a
future release changes how those types are declared, review the labels
and update `plugins/yellow-goal/tests/release-spend-labels.mjs` alongside
the pin.

Both validators reject an unreadable status. In v2, verification also
requires a successful worker. Zero is a reported cost. A missing cost
(`null`) rules out success and is valid for failures such as
`cost-unmetered`. A `worker-failed` summary can follow a
successful spend if writing evidence failed. It can also occur before
the worker starts, with no spend.

The independent watcher checks records after validation stops. A late
unreadable status in v3 still requests a stop. In v2 the watcher counts
attempts and stops on the second spend, even if its status is unreadable.
Test literal and escaped forms, split UTF-8 bytes and a real failure label.

## When the whole record cannot be decoded

The watcher still looks for a spend on damaged and oversized lines.
For example, `"t\u0079pe":"run\u002Espend"` names the same event as
`"type":"run.spend"`. Keep enough raw bytes to recognize a split escape
even after the record has exceeded its limit. Collapse whitespace around
the colon and decode only letters and periods in a temporary copy. Escaped
quotes inside a note must never turn into field delimiters.

In `"note\"\u0074ype":"run.spend"`, the escaped quote belongs to a
longer key. A substring search can mistake it for the start of a field.
Mask each escaped backslash or quote with a placeholder before keeping
the suffix. Even a long run of backslashes then leaves at most one
unpaired backslash to affect the next chunk. Removing the pairs outright
could join two fragments into a false marker.

Count an unreadable line once even if its marker appears twice. A nested
field can repeat that marker. If two records lose the newline between
them, the watcher cannot reliably distinguish them from one damaged
record. The stream still fails validation. In v3 one unreadable spend
already triggers a stop. In v2 check the ledger for the actual count.
