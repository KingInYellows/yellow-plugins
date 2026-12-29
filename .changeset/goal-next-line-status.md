---
'yellow-goal': patch
---

Treat unknown target-bound spend statuses as unmetered and request a stop,
including when a blank character follows `success`. Only exact failure labels
from the pinned engine may exceed the cap. Count a damaged or oversized
spend even when its event type contains JSON Unicode escapes. Ignore an
escaped quote in a longer field name so it cannot cause a false stop.

Keep the ledger warning for a partial scratch-run event, a missing terminal
stream or an unknown error code. Preserve a genuine refusal with an empty
optional v2 approval ID and omit the ID. Reject an unknown scratch-run
spend status, a success without a reported cost or a verification result
after a failed worker. Preserve a contradictory summary's protocol error
if the operator cancels before the process closes.
