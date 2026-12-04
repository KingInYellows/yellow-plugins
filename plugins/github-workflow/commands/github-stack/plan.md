---
name: github-stack:plan
description: 'Use when the user asks which branches or PRs are in their GitHub-native stack, or checks it before submitting or merging. Read-only.'
argument-hint: ''
allowed-tools:
  - Skill
---

# github-workflow Plan

Read-only stack view for the `github` provider of the `stacked-pr`
capability group — reports the current stack structure without making any
changes.

## Usage

Invoke the `Skill` tool with `skill: "github-stack-plan"`.
