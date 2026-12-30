---
"yellow-debt": patch
---

`debt_backfill_todos` no longer gives a todo the wrong priority or damages a
neighbouring key: it reads a present severity in any letter case, refuses to
derive a priority from an unknown one, and checks that every other key is
unchanged. The README now says a blank `status` is filled from the file name.
