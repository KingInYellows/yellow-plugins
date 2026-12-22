---
'yellow-core': patch
---

`/flow:review` now picks the active stacked-PR provider before it changes
anything, so it works with GitHub stacks as well as Graphite. It reviews pinned
commits without switching branches, then fixes one branch at a time and restacks
once at the end. With no ready provider, uncommitted changes, a detached HEAD or
a PR head that moved, it reports the findings and applies nothing. The same goes
for a stack with a local branch that the session doesn't cover. Before the first
checkout it always asks, because tests, Git hooks and filters can run the
branches' code; when it can't ask, it only reports. When a commit, submit or
restack fails, it keeps the changes and says which branches were finished.
