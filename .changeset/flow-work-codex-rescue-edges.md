---
'yellow-core': patch
---

`/flow:work` handles more cases when it applies a Codex rescue proposal. It
applies nothing if you switched to another branch or worktree while the question
was open, or if the proposal touches a git-ignored file or needs more than
edits, new files and deletions. If a change fails partway, it stops, lists what
was applied, and asks whether to undo it. When an older yellow-codex sends no
file state, it shows `git status`, because Codex may already have edited files.
