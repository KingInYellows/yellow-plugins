---
'yellow-review': patch
'yellow-core': patch
---

Review-ledger yield: only a completed `/review:pr` (a new `<pr>.reviewed`
marker) counts as a clean review, so a triage-only ledger is no longer
archived as a 0% rework sample. `export-yield` records the closure it
archived, and a PR reopened after it starts a fresh ledger, so its findings
are never counted twice. Prune repairs a torn tail before folding, skips a
ledger with no captured review, and accepts `--discard-yield`
(`/review:triage --prune <PR#> --discard-yield`) to clear a ledger whose
counts cannot be read. The monthly rollup sums every closure of a PR.
`/review:resolve-stack` and the `stack-traversal` skill stop when the
checkout switches branches while the stack is read. `/flow:plan` says when a
`.graphite.yml` branch prefix was not applied, and `stack-provider-router`
notes that classify-only callers do not stop.
