---
'yellow-codex': patch
'yellow-council': patch
'yellow-core': patch
---

Temporary files get a random name on macOS too. `mktemp` templates in the Codex
and council agents, `/codex:*`, `/council` and the debugging skill now end in
their X's; stock macOS used a suffixed template such as `name-XXXXXX.txt`
literally, so a second or parallel run would fail or share the file. When a
council reviewer cannot write its fenced output file, `/council` now records
`ERROR` for it instead of a vote with no evidence behind it.
