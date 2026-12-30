---
title: 'A delayed file list can include saves made after a fix stopped'
date: '2026-12-28'
category: 'logic-errors'
track: 'knowledge'
problem:
  'A retry after a failed Git read treated every new file as part of the earlier
  fix.'
tags:
  - git
  - recovery
  - session-review
components:
  - plugins/yellow-core/lib/session-review-layers.js
---

# A delayed file list can include saves made after a fix stopped

A fix created a file and stopped. While Git could not list untracked files, the
user saved another one. The next successful list showed both. Subtracting the
names from before the fix established only that both names were new.

Keep the failed observation in the stop record. At the first successful retry,
keep the new names separate from the files observed at a normal stop. Report
their origin as uncertain. Keep the tree unfinished while any of them remain
untracked. Retry a missed list before checking another stack so a stale Git
error cannot stop an unrelated branch. Checking the tree itself leaves the
saved record alone.

When `finish` encounters a failed file list without an explicit stop, remember
when the retry succeeds. Subsequent calls check the saved names without
attributing new saves to that fix. Retire an uncertain name only after
observing its absence. A replacement at the same path between checks is
still uncertain.

If Git has always been readable and a fix remains ready without a commit or
an explicit stop, each `finish` still checks for new files to prevent an
unsafe return. The file list alone cannot establish authorship. Preserve
those files and inspect them before resuming.

In the regression test an older note is excluded, a later save is preserved and
returning to the original branch remains blocked. Once both uncertain files are
moved to safety, another note written after the successful retry leaves the tree
clean.
