---
'yellow-core': patch
---

`run-research-helper.sh` now finds the cache helpers of a `--plugin-dir`
yellow-research that still keeps them in `bin/`. A `RESEARCH_HELPER_LIST_TIMEOUT`
that is not 1 to 9999 whole seconds keeps the 10 s limit instead of removing it.
