---
'yellow-review': patch
---

`/review:merge-ready` no longer accepts a `merge-approved` label added in the
same second as a push. GitHub reports whole seconds, so that label may have been
added before the new commits arrived. It now reads as `approval_stale`; remove
the label and add it again to approve. The label also no longer approves a head
that was forced off the branch and later pushed back, because GitHub records no
time for that return; the check reports `head_time_unknown`.
