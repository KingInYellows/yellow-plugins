---
'yellow-core': patch
---

`/flow:work` now tracks its steps only in the plan file's own checkboxes. It
used to ask for Claude Code's task-list tools as well, which current models are
not offered by default. Each step is announced when it starts ("Step 2 of 5")
and its box is ticked before the next one starts, so a new session can still
resume.
