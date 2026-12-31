---
'yellow-semgrep': patch
---

`/semgrep:fix` no longer loses a save made while it sets local edits aside. It
restores edits only in the worktree they came from, and leaves the file alone
when they overlap the fix, so a batch can go on.
