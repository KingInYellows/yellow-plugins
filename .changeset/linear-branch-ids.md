---
'gt-workflow': patch
'yellow-linear': patch
---

Recognise the lowercase branch names Linear copies, such as
`feature/claude-444-short-title`. The Linear commands and agents accept the ID
only when that issue exists; `smart-submit` asks before using it.
`/linear:delegate` now takes exactly one whole issue ID and asks when the
argument is anything else, so `CLAUDE-216-7` no longer becomes `CLAUDE-216`. The
argument is also read now; its script always saw an empty one and used the
branch's issue instead. The `linear-pr-linker` agent returns a status change as
a proposal instead of asking a question that never reached you.

The `/linear:plan-cycle` and `/linear:triage` menus no longer promise Devin when
another remote agent is configured.
