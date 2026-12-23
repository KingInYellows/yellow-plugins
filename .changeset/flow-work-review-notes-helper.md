---
'yellow-core': patch
---

`/flow:work` keeps the review notes on a PR correct. It adds them only when the
PR has the reviewed commit, replaces only its own text between two marker
comments, removes old notes after a clean run, and in a linear stack puts each
note on the PR it belongs to. Fixes that the final review of a stack makes are
now submitted. Its temporary files go into one private directory per run.
