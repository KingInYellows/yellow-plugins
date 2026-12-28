---
title: 'A delayed Stop capture can overwrite its successor after lock reclaim'
date: 2026-12-28
category: logic-errors
track: bug
problem: 'An expired writer can still rename a temporary file over newer data'
tags: [yellow-core, staging, locks, concurrency]
components: [yellow-core]
---

## Problem

Two Stop captures share one pending entry and one transcript size mark. Pause
the first just before either final rename. Reclaim the stale lock and publish a
newer entry. The first capture can now resume and overwrite the entry or lower
the mark even if it checked the lock before starting the rename. Checking the
release ID alone protects only the lock.

## Solution

Create the exclusive owner file relative to the directory entered by the
claimant. Give Stop a private per-process directory inside that lock before
reading the lock ID, which includes the directory modification time. Write each
temporary file there and rename it from the public lock path. Once the lock
moves aside, the expired writer loses its source path. A new process uses its
own directory. Never recreate that directory during publication.

Use Node.js `renameSync` for capture publication. If `pending/` is a separate
mount, a plain `mv` could copy directly into the drain's input. A failed rename
leaves the existing entry intact.

Once the private directory exists, copy the lock directory's modification time
to `.owner`. The BSD restore fallback uses this time to reconstruct the
successor's ID after undoing an accidental nested move.

Save the acquisition ID for release. An empty lookup must fail closed. Exercise
both final renames with the stale capture case in
`plugins/yellow-core/tests/compound-stop-hook.bats`. The entry and mark are
still two writes. A crash between them can leave the mark behind the entry.
