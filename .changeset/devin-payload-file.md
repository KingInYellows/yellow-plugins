---
'yellow-devin': patch
'yellow-linear': patch
---

`/devin:delegate` passes the task through a file. Issue text no longer goes
through shell source, and the prompt length, title, tags and ACU limit are
checked by the block that builds the request. After an uncertain create it asks
before sending again.

`/linear:delegate` removes credentials from an https origin URL before it goes
into the packet or to Cursor.
