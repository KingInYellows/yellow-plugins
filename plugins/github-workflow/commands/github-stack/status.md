---
name: github-stack:status
description: 'Use when the user asks whether gh stack tooling is ready or why the github stack provider is unavailable. /stack:status names the active provider.'
argument-hint: ''
allowed-tools:
  - Skill
---

# github-workflow Status

Read-only readiness report for the `github` provider of the `stacked-pr`
capability group.

Tooling presence and provider activation are separate questions. This
command answers the first; `/stack:status` (yellow-core) answers the second
by reading `claude plugin list --json`. Having `gh` and `github/gh-stack`
installed does not make this the enabled provider.

## Usage

Invoke the `Skill` tool with `skill: "github-stack-status"`.
