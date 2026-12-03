---
"yellow-review": patch
"yellow-core": patch
"yellow-ci": patch
---

`/review:all` under Graphite now reads `gt log short --stack`, so the stack scope covers only the current stack instead of every tracked branch; the README caveat is gone. Doc fixes from the #1959 review rounds: `/flow:work` resume behaviour for ticked and unticked items (yellow-core README) and the yellow-ci cache fingerprint caveat.
