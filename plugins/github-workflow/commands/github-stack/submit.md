---
name: github-stack:submit
description: 'Use when the user says submit this, ship it, commit and push, or make it the next PR in the stack, with uncommitted work on the github stacked-PR provider. Opens a draft stacked PR. Not for amending a submitted branch.'
argument-hint: '[--open]'
allowed-tools:
  - Skill
---

# github-workflow Submit

Stage specific changed files, create a conventional commit, and submit the
branch via `gh stack submit` (draft by default).

## Usage

Invoke the `Skill` tool with `skill: "github-stack-submit"`. Pass the args
string `$ARGUMENTS` (literal — substitute the actual argument text the user
provided after the command name, if any) so a flag like `--open` reaches
the skill.
