---
'yellow-ruvector': patch
---

Document and test cancellation after an interrupted flush. Cancellation keeps
the queue intact, including pending retries and entries added during the flush.
