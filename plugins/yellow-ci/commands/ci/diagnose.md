---
name: ci:diagnose
# prettier-ignore
description: "Use when a GitHub Actions run failed and the user asks why CI broke or how to fix it. Matches the run's logs to failure patterns F01-F12 and reports root cause and fixes."
argument-hint: '[run-id] [--repo owner/name]'
allowed-tools:
  - Bash
  - Read
  - Grep
  - Glob
  - AskUserQuestion
  - Agent
  - Skill
model: sonnet
---

# Diagnose CI Failure

Fetch a failed GitHub Actions run, redact and match its logs against the
F01-F12 pattern library, and report root cause with fixes.

## Usage

Invoke the `Skill` tool with `skill: "ci-diagnose"`. Pass the args string
`$ARGUMENTS` (literal — substitute the actual argument text the user provided
after the command name, if any) so an optional run ID and `--repo owner/name`
override reach the skill.
