---
'yellow-core': patch
'yellow-review': patch
---

`/flow:review` and `/flow:compound` handle the edge cases left over from their
rewrite. `/flow:review` fixes only through a remote that is the repository of the PRs, says
so when a PR could not be read, names hooks that come from Git's configuration,
checks the exact files before each commit, and writes its report also after
"Only report". `/flow:compound` lets only one save run at a time, never lists a
save that wrote nothing as saved, and archives an old doc only after the new one
passed its claim check. `/review:all` reads the compounding step it needs and
warns when yellow-core is too old for it.
