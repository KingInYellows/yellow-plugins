---
'yellow-review': patch
---

`/review:merge-ready` no longer accepts a `merge-approved` label added in the
same second as a push. GitHub reports whole seconds, so that label may have been
added before the new commits arrived. It now reads as `approval_stale`; remove
the label and add it again to approve. The push time now comes from the branch's
repository activity instead of commit dates, check suites and force push events,
so a label no longer approves a commit that left the branch and was pushed back
after the label. If that activity cannot be read, the check reports
`head_time_unknown`.
