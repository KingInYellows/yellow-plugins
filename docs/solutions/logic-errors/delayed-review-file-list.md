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
untracked. Checking the tree must leave the saved record alone.

In the regression test an older note is excluded, a later save is preserved and
returning to the original branch remains blocked. Once both uncertain files are
moved to safety, another note written after the successful retry leaves the tree
clean.
