---
name: ci:status
# prettier-ignore
description: "Use when the user asks for CI status, recent builds, what is running, or needs to find a run ID. Lists recent GitHub Actions runs."
allowed-tools:
  - Bash
  - Skill
model: haiku
---

# Recent CI Runs

Show the most recent CI workflow runs for this repository.

## Usage

Invoke the `Skill` tool with `skill: "ci-status"`. Pass the args string
`$ARGUMENTS` (literal — substitute the actual argument text the user provided
after the command name, if any) so it reaches the skill.
