---
'yellow-docs': patch
---

`/docs:refresh` with a time, such as `since 1 week ago`, now includes work that
was merged inside that window from a branch whose commits are older. The
starting commit is now picked along the branch's own history, not from inside a
merged branch.
