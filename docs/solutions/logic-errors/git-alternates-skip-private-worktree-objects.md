---
title: Git alternates can skip private worktree objects
date: 2026-12-28
category: logic-errors
track: bug
problem: Git returned correct object IDs but left the private overlay empty.
tags: [git, worktree, alternates, recovery, staging]
components:
  - plugins/yellow-core/lib/delegation/selection.py
---

# Git alternates can skip private worktree objects

## Symptom

The local delegation helper built a separate baseline for unfinished work.
Capture and collection succeeded. A read of the selected file with the caller's
object directory disconnected failed. The same problem affected a worker edit
that the worker had staged before collection.

## Cause

On Git 2.56.1, the fixture wrote the index tree in the caller before capture.
With `GIT_OBJECT_DIRECTORY` set to private storage and
`GIT_ALTERNATE_OBJECT_DIRECTORIES` pointing at the caller, `git hash-object -w`
and `git write-tree` could find the objects they needed in the alternate. All
IDs were correct. The private store lacked the root tree, the nested tree and
the changed blob. Restaging can leave the old objects unreachable in the caller.
A detached worktree pins its commit, which need not contain any of them.

## Fix

In
[the selection module](../../../plugins/yellow-core/lib/delegation/selection.py),
`overlay` reads the pinned tree into a temporary index with the alternate
enabled. It writes changed blobs with only the private object directory visible.
It updates the temporary index and writes the resulting tree with
`git write-tree --missing-ok`, again hiding the alternate for the write.
Unchanged files can refer to objects in the pinned commit. Reconnect the
alternate for validation and reads. Keep the source repository available. The
private overlay alone is insufficient for a complete checkout.

## Regression check

The
[worktree suite](../../../plugins/yellow-core/tests/delegation-worktree.bats)
pre-writes the staged tree in a disposable caller and the candidate tree in its
worker. With the alternate disconnected, `git show` must be able to walk both
private trees to the nested staged file and read its expected bytes. Comparing
tree IDs with the alternate connected would miss this failure.
