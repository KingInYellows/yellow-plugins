---
title: 'Codex sandbox_mode does not fence MCP tool calls'
date: 2026-07-09
category: 'security-issues'
track: bug
problem: 'codex -s read-only / sandbox_mode="read-only" only sandboxes model-generated shell commands — MCP tool calls bypass it entirely'
tags:
  - security-issues
  - codex-cli
  - mcp
  - sandbox
  - prompt-injection
---

# Codex sandbox_mode does not fence MCP tool calls

## Problem

`codex exec -s read-only` (and `-c 'sandbox_mode="read-only"'`) is easy to
read as "this invocation cannot write anything." It cannot — but only for
model-generated **shell commands**. The CLI's own `--help` scopes `-s` to
"the sandbox policy to use when executing model-generated shell commands."
Locally-configured (stdio) MCP servers in `~/.codex/config.toml` run as
separate processes and their tools are NOT constrained by the sandbox;
remote-URL servers have different startup behavior (see "Scope caveat"
below).

## Symptoms

- A "read-only" `codex exec` analysis run (e.g. yellow-codex's
  `codex-analyst`, which analyzes untrusted/adversarial code) still exposes
  the user's configured MCP servers to the model — verified on a machine
  with 9 live servers including a `github` stdio server carrying
  `GITHUB_PERSONAL_ACCESS_TOKEN` and a filesystem server that can apply
  edits.
- A prompt injection in the code under analysis could direct a call to a
  write-capable MCP tool, sidestepping "read-only" entirely.

## Solution

Run Codex without the user's configuration. yellow-codex does this in one
place, `plugins/yellow-codex/scripts/codex-propose.sh`, and every surface that
starts a model run calls it:

- `--ignore-user-config` drops `config.toml`, and with it the project trust that
  loads `<repo>/.codex/config.toml`.
- `--ignore-rules` drops command rules. An `allow` rule runs its command outside
  the sandbox, even with `-s read-only`.
- `features.apps`, `features.plugins`, `features.remote_plugin` and
  `features.hooks` set to `false`: these come from the account or from
  `hooks.json`, not from `config.toml`.
- `features.shell_snapshot=false` with
  `shell_environment_policy={inherit="core"}` keeps secrets in the environment
  away from the commands Codex runs.
- System or managed config still loads, so the script first lists the MCP
  servers under an empty `CODEX_HOME` and refuses to run when any are left.

Ignoring `config.toml` also ignores the user's model and provider. The script
carries over the model, effort, web search and login settings, and refuses when
the file names another provider or base URL.

## What Didn't Work

`-c 'mcp_servers={}'` was the fix recorded here in July (PR #628), and it does
nothing. The empty table merges into the configured one. On codex-cli 0.140.0
and 0.179.0, with one stdio server in the user config and one in a trusted
project config, both servers started and both tools were in the list sent to
the model (CLAUDE-476).

## Prevention

- Treat "sandbox" claims from external CLIs as scoped until proven
  otherwise — read the flag's own help text for what it actually covers.
- When an agent surface is labeled read-only, enumerate every capability
  channel (shell, MCP, network), not just the one the sandbox flag names.
- Prove an isolation flag with a server that records when it starts, and look at
  the tool list in the request. The real CLI can run against a scripted
  localhost model (`-c model_provider=...` with `-c model_providers.<name>=...`),
  so the check costs nothing.
