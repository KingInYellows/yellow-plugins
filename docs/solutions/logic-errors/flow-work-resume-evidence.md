---
title: 'Checking Git trailers and pull request identity on resume'
date: 2026-12-29
category: logic-errors
track: bug
problem: 'Hidden Git trailers or changed PRs can repeat or skip plan steps.'
tags: [yellow-core, git, trailers, resume, pull-requests]
---

## Reproduction

Commit a task with an empty checkbox and a final paragraph containing
`Flow-Work-Step: plans/example.md#1`. With `trailer.separators=%`, Git can
return success and no trailer. A reader interpreting that as an empty plan would
repeat work. Conversely, a delimiter byte in another trailer's value could cause
the old reader to report an extra step.

Stack mode has another ambiguity. Reading a local tip before the PR lookup and
comparing the response with just that tip can mark an old version done after the
branch advances. A partial PR row can also look like no match.

## Verification

`plugins/yellow-core/lib/flow-work-resume.js` asks Git to parse the trailer
block, giving it a colon alongside the configured separators for that process.
Separators inside the key itself, such as `-`, would split the name before the
colon and are excluded case-sensitively. Mixing such malformed lines with valid
ones can still prevent Git from recognizing the entire paragraph. Git unfolds
continuations to a single value, so a line boundary separates values
unambiguously. The reader uses pinned commits for the scan and checks the
checkout, head, base and default branch selection afterwards. The default uses
qualified branch refs so that a matching tag cannot shadow a branch. An
ambiguous `--base` needs a qualified name such as `refs/heads/develop`. The
reader cannot recover a trailer that a rewrite removed. A nonstandard delimiter
still needs to be configured in the reading checkout.

For stack items, check the returned PR URL against the owner, repository and
number, validate the requested branch and the fork indicator, and re-read the
local ref after checking the reflog if the branch was deleted. Asking for one
row beyond the limit of 20 detects a truncated list. Duplicate numbers or an
unreadable or partial response stop the operation before it can tick or rebuild
the item.

`tests/integration/flow-work-resume.test.ts` exercises these checks with real
local Git history and a stand-in GitHub CLI. A separate test uses an empty child
branch above a parent containing a completed step. The selected base determines
whether that step appears. If the provider trunk differs from the default
branch, a caller must supply the intended base. The helper never probes Graphite
to infer it.
