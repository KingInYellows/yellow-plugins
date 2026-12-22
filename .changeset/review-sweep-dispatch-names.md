---
'yellow-review': patch
---

`/review:sweep`, `/review:sweep-all` and `/review:resolve-stack` call the other
review commands by the name Claude Code's Skill tool resolves, such as
`yellow-review:review:resolve-pr`. The short form (`review:resolve`) failed with
"Unknown skill".
