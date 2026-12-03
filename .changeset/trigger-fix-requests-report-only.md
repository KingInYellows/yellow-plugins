---
'yellow-core': patch
'yellow-review': patch
---

Trigger-first description fixes measured with the trigger eval suite. The
`debugging` skill now fires on fix requests for unexplained bugs and wrong
behavior, `/flow:plan` fires on "plan out" and phase-and-task breakdowns, and
`/review:pr` tells the model to pass `--report-only` when the user wants the
branch left as it is.
