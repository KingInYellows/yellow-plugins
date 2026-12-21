---
'yellow-linear': patch
'yellow-core': patch
'yellow-review': patch
'gt-workflow': patch
---

Linear issue IDs with six- and seven-letter team keys are recognised whole:
`/linear:delegate CLAUDE-216` no longer looks up `LAUDE-216`. A longer key or
number is left unresolved instead of being cut.
