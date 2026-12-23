---
'yellow-core': patch
'yellow-docs': patch
'yellow-research': patch
---

Stop pasting raw command arguments into shell blocks. Claude Code puts the
argument text into a command unescaped, so a quote or `$(...)` in it ran as
shell before any check. `/plan:complete`, `/worktree:restack`,
`/worktree:cleanup`, `/docs:audit`, `/docs:generate`, `/docs:refresh`,
`/docs:review` and `/flow:deepen-plan` now read and check the argument first.
Paths that contain a single quote or a line break are refused.

`/docs:refresh` and `/docs:review` also lost values such as the repository root
between shell calls. Each now does that work in one block, so the check that a
path stays inside the repository takes effect, and `/docs:refresh` finds changed
files in every folder.
