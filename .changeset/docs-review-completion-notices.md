---
'yellow-docs': patch
---

`/docs:review` no longer waits on the removed `TaskOutput` tool. It collects each
reviewer's result from the host's completion notification, stops waiting after 10
minutes, and marks the report incomplete when a reviewer failed or never returned.
