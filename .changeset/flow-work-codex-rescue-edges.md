---
'yellow-core': patch
---

`/flow:work` handles more cases when it applies a Codex rescue proposal. It
applies nothing if you switched to another branch or worktree while the question
was open, or if the proposal touches a git-ignored file, a `.gitignore` or a
submodule, or needs more than edits, new files and deletions. If a change fails
partway, it stops, lists what was applied, and asks whether to undo it. A copy
of every deleted file stays in a temporary directory. It no longer starts the
rescue if the installed yellow-codex is older than 0.6.0, which let Codex edit
files directly.
