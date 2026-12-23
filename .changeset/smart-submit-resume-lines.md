---
'yellow-core': patch
'gt-workflow': patch
---

On Graphite, a resumed `/flow:work` no longer risks repeating a finished step.
`smart-submit` replaces the last commit's message and used to drop the
`Flow-Work-Step` lines that a resume reads; it now keeps them as the last
paragraph. `/flow:work` keeps them in its own final commits too, and ticks any
committed step's empty box before it submits, in case an older gt-workflow drops
them.
