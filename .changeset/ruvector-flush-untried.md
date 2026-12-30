---
'yellow-ruvector': patch
---

`queue-flush.sh finish` takes `--done <lines>`. It then clears only the entries
named as done and keeps the ones that were never tried, without counting that as
a failed attempt. The memory manager does not pass it yet.
