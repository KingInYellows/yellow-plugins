---
'yellow-cursor': patch
'yellow-devin': patch
---

Make retries safer. `/cursor:follow-up` refuses a retry with another prompt or
agent ID, `/cursor:delegate` says when a launch ended without a result, and two
Devin comment calls at once no longer post the comment twice.
