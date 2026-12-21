---
'yellow-core': patch
'yellow-review': patch
---

`/flow:work` collects its four pre-submit reviewers' findings from their final
messages instead of result files. The reviewers are read-only and could never
write those files, so every finding was lost and each reviewer was reported as
failed. The subagent failure convention now limits file handoffs to agents that
have a write tool.
