---
title: A detached checkout can move while a rescue waits for undo
date: 2026-12-28
category: logic-errors
track: bug
problem: Undo could reverse a Codex edit on a different detached commit
tags: [yellow-core, git, rescue, undo]
components: [yellow-core]
---

## Problem

Two commits can have identical files. After a partial rescue in `/flow:work`,
switching between those commits can preserve the applied lines while changing
which commit is checked out. Both detached checkouts have the same worktree path
and no branch name. The earlier target token covers the commit, but undo cannot
reuse the token because applying an edit changes the files it covers.

## Solution

In `plugins/yellow-core/lib/codex-target-state.js`, keep the symbolic ref for a
named branch, including one without a first commit. When
`git symbolic-ref -q HEAD` returns 1, use the verified detached commit ID in the
worktree identity. Refuse undo if Git cannot resolve the commit.

The identity is a snapshot. The caller still needs to verify the actual edited
lines before reversing them. It passes the full proposal, so a link or directory
at an unattempted edit can still prevent undo. Only the caller knows which edits
succeeded.
