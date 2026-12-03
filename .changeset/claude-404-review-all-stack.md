---
'yellow-review': patch
'yellow-core': patch
'yellow-ci': patch
'gt-workflow': patch
---

`/review:all` under Graphite now reads `gt log short --stack`, so its stack
scope covers only the current stack instead of every tracked branch.

yellow-core now owns the `## Stack Decomposition` format contract in a new
`stack-decomposition-format` skill. `stack-decompose` loads it instead of
restating it, and gt-workflow's `gt-stack-plan` loads it on Claude Code;
gt-workflow's Codex skill and output style keep copies with the same body.
`/flow:plan` gains `Edit`, so replacing an existing decomposition no longer
prompts for permission.

Docs: the yellow-core README describes `/flow:work` resume for ticked and
unticked items, and the yellow-ci CLAUDE.md says caches without a repository
fingerprint skip the re-clone check.
