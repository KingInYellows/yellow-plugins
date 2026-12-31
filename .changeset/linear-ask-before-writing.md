---
'yellow-linear': patch
---

When a status change needs confirmation, `/linear:sync` now also asks before it
writes the PR link comment, so that cancelling leaves nothing behind.
`/linear:work` now checks an issue's status by its type in the team's workflow,
so renamed statuses get their warning.
