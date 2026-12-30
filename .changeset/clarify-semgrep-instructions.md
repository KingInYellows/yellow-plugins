---
'yellow-semgrep': patch
---

Clarify stash restoration on each fix exit. Restore the Step 5 stash on exit
unless a later step explicitly requires keeping it. Leave unrelated stashes
alone.
