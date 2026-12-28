---
'yellow-core': patch
---

When Git cannot list untracked files as a fix stops, `/flow:review` now reports
uncertain ownership on recovery. A later save no longer appears as the fix's
work. Retry the missing list before switching stacks. Keep the return to the
original branch on hold while uncertain files remain untracked.
