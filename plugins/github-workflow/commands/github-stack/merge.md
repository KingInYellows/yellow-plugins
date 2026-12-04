---
name: github-stack:merge
description: 'Use when the user says merge my stack or land this stacked PR on the github stacked-PR provider. Merges it and every PR below it after confirmation. Not for an unstacked PR.'
argument-hint: '[pr-number|pr-url] [--merge-method <merge|squash|rebase>]'
allowed-tools:
  - Skill
---

# github-workflow Merge

Merge a stacked pull request via `gh stack merge`. Always destructive —
requires an explicit target and confirmation before landing anything.

## Usage

Invoke the `Skill` tool with `skill: "github-stack-merge"`. Pass the args
string `$ARGUMENTS` (literal — substitute the actual argument text the
user provided after the command name, if any) so the target and any
`--merge-method` flag reach the skill.
