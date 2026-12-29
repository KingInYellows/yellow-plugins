---
'yellow-goal': patch
---

Treat unknown target-bound spend statuses as unmetered and request a stop,
including when a blank character follows `success`. Only exact failure labels
from the pinned engine may exceed the cap.

Keep the ledger warning for a partial scratch-run event or a missing stream
after a worker or verification failure. Preserve a refusal with an empty
optional v2 approval ID and omit the ID.
