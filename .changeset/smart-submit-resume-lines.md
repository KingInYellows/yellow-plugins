---
'yellow-core': patch
'gt-workflow': patch
---

On Graphite, a resumed `/flow:work` no longer risks repeating a finished step.
`smart-submit` replaces the last commit's message and used to drop the
`Flow-Work-Step` lines that a resume reads; it now keeps them as the last
paragraph. `/flow:work` keeps them in its own final commits too, and checks the
plan's boxes when an older gt-workflow dropped them.
