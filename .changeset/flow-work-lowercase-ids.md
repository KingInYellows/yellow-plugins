---
'yellow-core': patch
'yellow-linear': patch
---

`/flow:work` recognises the lowercase branch names Linear copies, such as
`feature/claude-444-short-title`. An ordinary name such as `fix-12` looks the
same, so it asks before it writes the closing line or updates the issue. The
issue update after submitting now uses the same ID as the closing line, not an
ID found elsewhere in the branch name.
