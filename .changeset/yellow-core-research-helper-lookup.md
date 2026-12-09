---
'yellow-core': patch
---

- `/flow:plan` now reports when a `.graphite.yml` branch prefix was not applied,
  and `stack-provider-router` notes that classify-only callers do not stop.
- `best-practices-researcher` now resolves `yellow-research` Context7 cache
  helpers (`lc-cache-lookup`, `lc-cache-lookup-docs`, `lc-cache-write`) via
  `lib/run-research-helper.sh` across both source-tree siblings and versioned
  marketplace cache installs instead of assuming `../yellow-research`.
