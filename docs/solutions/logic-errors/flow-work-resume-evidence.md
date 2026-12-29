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
colon. If the reader drops a separator for this pass, it also scans the same
commit range with the original settings. For example, `W` splits the standard
key but Git can still parse `flow-work-stepW plans/example.md#1`. The reader
combines validated step numbers and stops on failure of either scan. A malformed
line can still prevent Git from recognizing a whole paragraph. Git unfolds
continuations to a single value, so a line boundary separates values
unambiguously. The reader uses pinned commits for the scan and checks the
checkout, head, base and default branch selection afterwards. A nonstandard
delimiter still needs to be configured in the reading checkout. A submit that
copies trailers using Git's local separators can drop a colon trailer when that
setting excludes `:`. The reader cannot recover lines removed by a rewrite.

Git can resolve `HEAD` on an unborn branch or even `refs/heads/feat/x` after
deletion through a tag of the same name. Verify the exact branch separately. If
`origin/HEAD` points to a confirmed missing ref, try `origin/main`,
`origin/master`, `main` and `master` in order. Only the absence of all four
allows the no-trunk retry with an explicit base. A failed read stops the check.
An ambiguous `--base` needs a qualified name such as `refs/heads/develop`.

For stack items, resolve the repository URL with
[`gh repo view`](https://cli.github.com/manual/gh_repo_view) even for an
explicit `--repo owner/name`. Pass `HOST/OWNER/REPO` to
[`gh pr list`](https://cli.github.com/manual/gh_pr_list) so a mirror on another
host cannot supply an empty list or matching PR. Check each PR URL against the
host, owner, repository and number. Validate the requested branch and the fork
indicator, and re-read the local ref after checking the reflog if the branch was
deleted. Asking for one row beyond the limit of 20 detects a truncated list.
Duplicate numbers or an unreadable or partial response stop the operation before
it can tick or rebuild the item. If the checkout changes, retry from the
intended branch. If a reused branch name has more than 20 matching PRs, review
the history manually.

`tests/integration/flow-work-resume.test.ts` exercises these checks with real
local Git history and a stand-in GitHub CLI. A separate test uses an empty child
branch above a parent containing a completed step. The selected base determines
whether that step appears. If the provider trunk differs from the default
branch, a caller must supply the intended base. The helper never probes Graphite
to infer it.
