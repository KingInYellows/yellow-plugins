---
'yellow-council': patch
---

`/council review` without `--base` compares against the remote's default branch
when the upstream is the pushed copy of the branch itself, so commits that are
already pushed are reviewed too.
