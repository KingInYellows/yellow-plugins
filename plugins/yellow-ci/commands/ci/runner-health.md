---
name: ci:runner-health
# prettier-ignore
description: "Use when the user asks for self-hosted runner status, whether a runner is healthy, online or short on disk, or wants infrastructure checked before diagnosing CI. Checks it over SSH. Disk cleanup is typed-only: tell the user to run /ci:runner-cleanup."
argument-hint: '[runner-name]'
allowed-tools:
  - Bash
  - Read
  - AskUserQuestion
  - Skill
---

# Runner Health Check

SSH-probe self-hosted runners for disk, memory, Docker, agent, and network
health, with deep diagnostics folded in.

## Host binding (Claude Code)

On Claude Code, the runner SSH config file is `.claude/yellow-ci.local.md`
(repo-local). Read runner details (`name`, `host`, `user`, `ssh_key`) from it;
if it is missing, point the user at the setup workflow to create it.

## Usage

Invoke the `Skill` tool with `skill: "ci-runner-health"`, treating
`.claude/yellow-ci.local.md` as the runner SSH config path. Pass the args string
`$ARGUMENTS` (literal — substitute the actual argument text the user provided
after the command name, if any) so an optional runner name reaches the skill.
