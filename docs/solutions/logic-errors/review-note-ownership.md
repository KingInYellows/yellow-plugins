---
title: 'Updating PR review notes without claiming a human footer'
date: 2026-12-29
category: logic-errors
track: bug
problem: 'Unmarked review notes can be duplicated or left stale on a rerun.'
tags: [yellow-core, review-notes, markdown, github]
---

## Why the heading is insufficient

Earlier versions of `/flow:work` appended a heading and free-form text. A person
could add more text immediately below. No delimiter distinguishes that footer
from the old review. Replacing through the next heading risks deleting it.
Appending another section leaves two competing reports. A clean run can also
mistakenly report that the body needs no change.

## Keep the existing preview boundary

`plugins/yellow-core/lib/flow-work-review-notes.js` scans outside Markdown code
fences and multiline HTML comments. List items can open a fence on the marker
line or on a later indented line. Leaving the item also leaves that fence. The
scanner checks heading lines directly. It does not render arbitrary HTML, so
keep examples in fenced code. When a managed block exists, only its paired
markers establish what can change. The preview warns about any separate unmarked
section that will survive. After a clear, a remaining heading will stop later
previews. Without a pair, a review heading stops the preview, even on a clear.
The PR owner can rename their heading or mark the exact old block as shown in
the [plugin guide](../../../plugins/yellow-core/README.md#earlier-review-notes).
An unfinished code fence can hide an existing marker or a new one, so the
preview also stops before a clear when a fence is still open.

After argument validation, a preview clears any previous proposal before reading
the notes or PR. A usage error leaves the scratch directory alone. A successful
preview records the PR's node ID, fork status and branch name along with its
body and head commit. A branch can share the same tip with another branch, and
PR numbers are local to a repository. Checking only the tip and number missed
both kinds of change. An exact branch lookup also rules out a tag with the name
of a deleted ref. The last read narrows the race before editing. It cannot make
the read and the GitHub edit atomic.

## Regression checks

`tests/integration/flow-work-review-notes.test.ts` runs the helper against a
local Git repository and a simulated GitHub CLI. It exercises replacement,
clear, a human footer, fenced examples, failed previews and changed targets at
the same commit. Each refusal must leave the PR untouched.
