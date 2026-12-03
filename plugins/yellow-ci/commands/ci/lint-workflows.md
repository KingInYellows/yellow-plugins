---
name: ci:lint-workflows
# prettier-ignore
description: "Use when the user asks to lint or check GitHub Actions workflows or find common CI pitfalls, often before pushing. Finds self-hosted runner pitfalls (W01-W14) and previews any fix."
argument-hint: '[workflow-file.yml]'
allowed-tools:
  - Bash
  - Read
  - Write
  - Glob
  - Grep
  - Edit
  - AskUserQuestion
  - Skill
---

# Lint GitHub Actions Workflows

Lint `.github/workflows/` files for self-hosted-runner pitfalls (W01-W14),
with a preview-and-confirm gate before any auto-fix.

## Usage

Invoke the `Skill` tool with `skill: "ci-lint-workflows"`. Pass the args string
`$ARGUMENTS` (literal — substitute the actual argument text the user provided
after the command name, if any) so an optional workflow-file path reaches the
skill.
