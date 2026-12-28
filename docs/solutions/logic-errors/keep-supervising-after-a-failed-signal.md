---
title: 'Keep supervising a child process after a failed stop signal'
date: 2026-12-28
category: logic-errors
track: bug
problem:
  'A failed stop signal removed the spend watcher and scratch directory while
  the engine could still be running.'
tags: [yellow-goal, child-process, cancellation, signals]
---

## Why the child lost supervision

Node can emit an `error` synchronously inside `child.kill()`. The bridge treated
that event like a spawn failure. It rejected the operation, detached the
deadline and spend listeners, and let the caller remove its scratch directory. A
pending protocol failure also lost its code and diagnostics.

## How to handle it

Install error and close listeners before handling an already aborted signal. A
missing PID means the spawn failed. For a started child, save the first failure
before requesting termination. Keep watching the output, draining stderr and
enforcing the existing deadline and escalation timer.

The child may exit while a descendant keeps its pipes open. Start the bounded
drain only once exit is known, including when cancellation arrives after exit. A
failed signal alone provides no evidence of exit. Clear all timers at
settlement.

The transport tests control signal errors, exit, close and time independently.
The fake engine test checks that the runtime keeps its temporary directory after
the failed signal and removes it after the child closes.
