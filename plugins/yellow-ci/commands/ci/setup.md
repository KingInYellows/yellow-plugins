---
name: ci:setup
# prettier-ignore
description: "Use when first installing yellow-ci, after adding runners, or when ci commands fail with auth or connectivity errors. Checks prerequisites and writes the runner SSH config."
argument-hint: ''
allowed-tools:
  - Bash
  - Read
  - Write
  - AskUserQuestion
  - Skill
---

# Set Up yellow-ci

Verify prerequisites and optionally configure the self-hosted runner SSH config.

## Host binding (Claude Code)

On Claude Code, the plugin's runner SSH config file is
`.claude/yellow-ci.local.md` (repo-local). Existing-config detection reads it;
new config is written there. Enforce input validation with the executed shell
gate, not just the skill's prose: **invoke `validate_ssh_host` and
`validate_ssh_key_path` via Bash on every collected host and key path before
accepting it** — reject and re-prompt on a non-zero exit. The library
`${CLAUDE_PLUGIN_ROOT}/hooks/scripts/lib/validate.sh` is bash-only and the Bash
tool may run zsh, so source it in a bash child and pass the value as a
single-quoted argument (reject any value containing a single quote first, so
the outer shell never expands it):
`bash -c '. "${1}" && validate_ssh_host "${2}"' _ "${CLAUDE_PLUGIN_ROOT}/hooks/scripts/lib/validate.sh" '<host>'`
(this preserves the pre-conversion `|| exit 1` gate; the skill's regex prose is
the host-neutral fallback for Codex, where the lib is unavailable).

## Usage

Invoke the `Skill` tool with `skill: "ci-setup"`, treating
`.claude/yellow-ci.local.md` as the runner SSH config path. Pass the args string
`$ARGUMENTS` (literal — substitute the actual argument text the user provided
after the command name, if any) so it reaches the skill.
