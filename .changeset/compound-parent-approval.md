---
'yellow-core': minor
'yellow-review': patch
---

`/flow:compound` now asks for approval itself. The `knowledge-compounder` agent
could not reach the user, so it returns drafts and no longer has `Bash`, `Write`
or `Edit`. Its extraction subagents run as the new `learning-extractor`, which
has only `Read`, `Grep` and `Glob`. The command shows the complete text and
paths, asks, and writes exactly that preview, refusing targets that changed.
`/review:pr`, `/review:all`, `compound-lifecycle` and `optimize` hand their
input to the command.
