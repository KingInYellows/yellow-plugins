---
'yellow-semgrep': patch
---

`/semgrep:fix` now says in the approval question that an approved fix is
committed and pushed. It also restores exactly the stash entry it made, and only
once, even when another worktree changes the shared stash list in the meantime.
