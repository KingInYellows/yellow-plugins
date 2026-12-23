---
name: github-stack:submit
description: 'Use when the user says submit this, ship it or commit and push, or wants uncommitted work turned into the PR for the current branch, on the github stacked-PR provider. Commits and submits that branch, as a draft unless --open. Not for amending a submitted branch.'
argument-hint: '[--open] [--linear-line <branch> part-of|closes|none [<ISSUE-ID>]]'
allowed-tools:
  - Skill
---

# github-workflow Submit

Stage specific changed files, create a conventional commit, and submit the
branch via `gh stack submit` (draft by default).

## Usage

Invoke the `Skill` tool with `skill: "github-stack-submit"`. Pass the args
string `$ARGUMENTS` (literal — substitute the actual argument text the user
provided after the command name, if any) so a flag like `--open` or
`--linear-line` reaches the skill.
