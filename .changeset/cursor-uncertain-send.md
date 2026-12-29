---
'yellow-cursor': patch
---

Prevent concurrent Cursor sends even when two callers both appear to create the
draft lock. Keep uncertain sends available for reconciliation after a later
refusal or a local state failure. Check the original key before retrying and
report invalid arguments as usage errors.
