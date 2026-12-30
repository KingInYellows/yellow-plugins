---
title: 'Keep the installer lock name occupied during stale recovery'
date: 2026-12-28
category: logic-errors
track: bug
problem:
  'A paused installer and a third caller could both acquire a lock while a
  waiter checked an apparently empty directory.'
tags: [bash, concurrency, locks, prewarm]
components: [yellow-morph, yellow-ruvector]
---

# Keep the installer lock name occupied during stale recovery

A waiter reads an empty lock just before the first installer publishes its PID.
Moving the directory aside for a second check frees the original name. A third
installer can then enter before the waiter restores the lock.

Recheck from inside the same directory. When the PID is missing, use `rmdir` to
arbitrate the race. A late hard link makes the directory nonempty, so removal
fails. If removal wins, the claimant cannot publish into the removed directory.

Without hard links, an exclusive create leaves a brief interval with an empty
PID. The writer after writing and a waiter after reading an empty PID each try
to create `.decision` exclusively. The winner can finish. A losing writer checks
its open file against the PID path in case recovery already removed the marker.
An existing decision beside a still-empty PID can only come from an interrupted
waiter.

Keep ownership checks and changes together during handoff and release. Write
through the checked descriptor and delete relative to the directory where
ownership was verified. In tests, pause at the final empty read and at directory
removal so every ordering is reproducible without real npm.
