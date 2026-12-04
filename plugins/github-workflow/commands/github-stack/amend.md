---
name: github-stack:amend
description: 'Use when the user says amend this or add this to the current PR on the github stacked-PR provider. Amends the branch commit, rebases the branches above it and re-submits.'
argument-hint: ''
allowed-tools:
  - Skill
---

# github-workflow Amend

Amend the current branch's commit with working-tree changes, then
re-submit via `gh stack submit` to push the update.

## Usage

Invoke the `Skill` tool with `skill: "github-stack-amend"`. Pass the args
string `$ARGUMENTS` (literal — substitute the actual argument text the
user provided after the command name, if any).
