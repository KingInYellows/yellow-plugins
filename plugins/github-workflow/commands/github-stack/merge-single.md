---
name: github-stack:merge-single
description: 'Use when the user says merge or land one PR that is not in a stack, on the github stacked-PR provider. Merges it through the GitHub REST API after confirmation.'
argument-hint: '<pr-number> [--merge-method <merge|squash|rebase>] [--base <release-branch>]'
allowed-tools:
  - Skill
---

# github-workflow Merge Single

Merge one ordinary pull request. Refuses a pull request that belongs to a
stack (use `/github-stack:merge` for those). Always destructive — requires
a pull request number, a merge method and confirmation.

## Usage

Invoke the `Skill` tool with `skill: "github-stack-merge-single"`. Pass the
args string `$ARGUMENTS` (literal — substitute the actual argument text the
user provided after the command name, if any) so the pull request number
and any `--merge-method` or `--base` flag reach the skill.
