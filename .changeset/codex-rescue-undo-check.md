---
'yellow-core': patch
---

The Codex rescue in `/flow:work` checks the edited files again before it undoes
an edit, so an undo can't follow a new link out of the worktree. A file that was
deleted or created after Codex ran now counts as a changed target, which offers
a new rescue. A path with a line break is refused, and a `TMPDIR` that does not
exist gets a clear error.
