---
title: 'A mislisted rescue path can make a saved file look unchanged'
date: 2026-12-28
category: logic-errors
track: bug
problem:
  'The ID of the wrong path stayed absent across a save to the intended file'
tags: [yellow-codex, rescue, paths, concurrency]
components: [yellow-codex]
---

## Problem

In the test fixture, run rescue from a subdirectory that contains `color.txt`
and list just that filename. If the repository root has no `color.txt`, the list
records `absent`. A save to the actual file after the whole-tree check leaves
that ID unchanged. A copied diff header with an extra `a/` or `b/` prefix can do
the same thing.

## Solution

In `plugins/yellow-codex/scripts/codex-propose.sh`, keep an existing
root-relative path literal. When a listed path is absent, check for a match from
the calling subdirectory or after removing a diff prefix. Account for leading
`./` components when testing that prefix. Refuse an alternate file or symlink,
including a broken link. A plain alternate directory cannot be the file edited
by the diff. Keep the approved path literal. Repeat the test on the per-file
recheck. The list also permits new files, so a blanket refusal of every absent
path would break valid proposals.

This catches common spelling mistakes. The current path list carries no
operation or expected contents. It cannot prove that an absent target is an
intended creation, or distinguish two existing files with similar names. A later
skipped edit can still leave the rest of a change applied.
