---
'yellow-core': patch
---

`/flow:work` no longer lets its post-submit review edit the branch. It checks
the active yellow-review first and skips the review when the plugin is missing,
older than 3.14.0, or can't be identified. It says which, and it never retries
`/review:pr` without `--report-only`.
