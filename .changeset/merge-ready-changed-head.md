---
'yellow-review': patch
---

`check-merge-ready` no longer says ready in `advisory` mode when the PR's head
changed during the check. A read that names another commit is now the unknown
`head`. A missing approval or a failed read is still only listed there.
