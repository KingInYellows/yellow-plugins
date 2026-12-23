---
'yellow-core': patch
'gt-workflow': minor
'github-workflow': minor
---

`/flow:work` now passes the Linear line it settled with you to the submit skill,
so the last commit keeps it and you are not asked twice. `smart-submit` and
`/github-stack:submit` take it as
`--linear-line <branch> part-of|closes <ISSUE-ID>` (or `none`) and stop before
staging when it does not fit the checked-out branch. In stack mode, the review
now always covers the top pull request, and revising the plan settles the Linear
lines again and names submitted pull requests whose line is now wrong.
