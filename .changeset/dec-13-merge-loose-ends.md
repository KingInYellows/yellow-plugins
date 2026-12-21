---
'yellow-goal': patch
'yellow-core': patch
---

yellow-goal: `run-real` and `run-target-bound` no longer SIGKILL the engine when
its output is rejected. The approval is already used by then, so the engine
finishes (or stops cleanly) and writes its ledger and bundle before the command
reports the protocol error.

yellow-core: the Context7 cache helper works for projects outside Git on their
own mount and gives up on a stuck `claude plugin list` after 10 seconds.
