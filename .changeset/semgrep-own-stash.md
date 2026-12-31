---
'yellow-semgrep': patch
---

`/semgrep:fix` now says in the approval question that an approved fix is
committed and pushed. It also saves local edits to the file under a private ref,
not in the shared stash list, and restores only that file, only once.
