---
'yellow-codex': patch
---

`/codex:rescue` checks each file again right before its first edit. A file that
was saved after the state check is skipped and reported, and the others are
still applied. A proposal that names a path outside the working tree or inside
`.git` is refused.
