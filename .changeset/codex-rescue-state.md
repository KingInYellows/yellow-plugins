---
'yellow-codex': patch
---

Close gaps in the check that a Codex rescue target has not moved. It now notices
a save that changes only line endings, works in a repository path that contains
`:`, stops when Git cannot list its marked files, and names the path to fix when
Git cannot add one. `/codex:rescue` collects every approval before it checks and
edits.
