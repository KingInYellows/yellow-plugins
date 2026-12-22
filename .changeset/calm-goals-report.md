---
'yellow-goal': patch
---

Finish the error reporting for approved runs. Once `/goal:run-real` or
`/goal:run-target-bound` has started its run, no error advises a retry with the
same approval, and the end of the engine's stderr is reported as `engineStderr`,
with credentials redacted, or a note when it is longer than 16 KiB. A spend
record that is oversized or unreadable now counts as a spend of unknown cost, so
a target-bound run is asked to stop.
