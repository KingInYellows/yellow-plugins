---
"yellow-review": patch
"yellow-core": patch
"yellow-ci": patch
"gt-workflow": patch
---

`/review:all` under Graphite now reads `gt log short --stack`, so the stack scope covers only the current stack instead of every tracked branch; the README caveat is gone. Doc fixes from the #1959 review rounds: `/flow:work` resume behaviour for ticked and unticked items (yellow-core README) and the yellow-ci cache fingerprint caveat.

The `## Stack Decomposition` format contract now lives in yellow-core's new `stack-decomposition-format` skill, which `stack-decompose` loads instead of restating it; gt-workflow's `gt-stack-plan` loads it on Claude Code, and gt-workflow's Codex skill and output style keep identical copies. `/flow:plan` gains `Edit` so `stack-decompose` can replace an existing section without a permission prompt.
