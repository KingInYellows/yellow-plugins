---
'yellow-core': patch
'yellow-morph': patch
'yellow-ruvector': patch
---

Close narrow races in the background locks.

- The compound drain and capture locks are released only by the run that holds
  them. A drain or capture that ran past the stale limit no longer removes the
  lock of the session that replaced it, and a symlink at a lock path is removed
  without touching what it points to.
- The Morph and ruvector install locks appear with their owner's pid already in
  them, so a paused installer can't lose its lock or overwrite the next one's.
- Clearing a stale Morph install lock leaves it alone when another install has
  taken it in the meantime.
