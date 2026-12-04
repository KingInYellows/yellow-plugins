---
name: github-stack:cleanup
description: 'Use when the user says clean up or untrack my stack on the github stacked-PR provider. Removes stack tracking and, unless --local, unstacks every PR on GitHub.'
argument-hint: '[--local]'
allowed-tools:
  - Skill
---

# github-workflow Cleanup

Remove local stack tracking via `gh stack unstack`. By default this ALSO
remote-unstacks every PR in the stack via the GitHub API — pass `--local`
to skip that and only remove local tracking. Neither form deletes local
git branches. Always destructive — requires confirmation.

## Usage

Invoke the `Skill` tool with `skill: "github-stack-cleanup"`. Pass the
args string `$ARGUMENTS` (literal — substitute the actual argument text
the user provided after the command name, if any) so a flag like
`--local` reaches the skill.
