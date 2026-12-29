---
'yellow-review': patch
---

Read the complete Universal Ctags capability output so long field lists keep
distinct findings at the same line. Ignore local Ctags options during both
detection and extraction. Report producer failures and timeouts, including
after an early match. Keep a previously verified finding unverifiable when
tag extraction fails. Scope detection requires `timeout` or `gtimeout` with
`-k` support.
