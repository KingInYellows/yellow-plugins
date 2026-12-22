---
'yellow-goal': patch
---

Finish the error reporting for approved runs. Once `/goal:run-real` or
`/goal:run-target-bound` has started its run, no error advises a retry with the
same approval, and `engineStderr` names the known engine error that ends the
engine's stderr. The engine's own stderr text is withheld from it. A spend
record that is oversized or unreadable now counts as a spend of unknown cost, so
a target-bound run is asked to stop.
