---
'yellow-review': patch
---

Keep a matching finding's identity and dismissal when Ctags is unavailable at
the same committed site. Require matching file contents and queue evidence from
verification so an advisory dismissal or removed Git replacement cannot hide an
actionable blocker. During an outage, keep a higher-severity report visible even
if the earlier dismissal used the same queue. Preserve pending blockers even on
unscoped matches and record lower reports separately. Prefer a proven match over
an unscoped finding at the same line and warn on reuse.
