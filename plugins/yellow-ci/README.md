# yellow-ci

CI failure diagnosis, workflow linting, and runner health management for
self-hosted GitHub Actions runners.

## Installation

```
/plugin marketplace add KingInYellows/yellow-plugins
/plugin install yellow-ci@yellow-plugins
```

Codex exposes the eight catalog-selected skills. Its generated manifest sets
`commands: []` so Claude command wrappers are not converted into extra skills.
See [Codex distribution](../../docs/codex-distribution.md).

Codex 0.157.0 delivers the trusted installed SessionStart hook in the disposable
lifecycle fixture. Untrusted hooks stay idle. The fixture uses an
unauthenticated GitHub CLI stub. Installed model tasks verify ci-diagnose
reference loading and fixture diagnosis, missing-auth behavior, runner SSH
refusal and unrelated nonactivation. Live CI data and runner SSH health remain
unverified.

### Prerequisites

- [GitHub CLI](https://cli.github.com/) installed and authenticated
  (`gh auth login`)
- SSH client with key-based access to runner VMs (for runner health/cleanup
  commands)
- `jq` for JSON parsing

## Commands

### `/ci:setup`

Verify prerequisites and configure the self-hosted runner SSH config.

```
/ci:setup
```

Checks `gh` (installed and authenticated), `jq`, and `ssh`. Optionally walks
through an interactive wizard to write `.claude/yellow-ci.local.md` with runner
host details. Run this first after installing the plugin or after adding new
self-hosted runners.

### `/ci:setup-runner-targets`

Configure runner pool targets, routing rules, and semantic metadata for CI
workflow optimization.

```
/ci:setup-runner-targets
```

Supports three input paths: interactive wizard, YAML import, and GitHub API
discovery. Saves configuration globally (`~/.config/yellow-ci/`) or per-repo
(`.claude/`). The runner-assignment agent uses this config for semantic scoring
(`best_for`/`avoid_for`) and the session-start hook surfaces routing rules
automatically.

### `/ci:diagnose [run-id]`

Diagnose CI failures and get actionable fix suggestions.

```
/ci:diagnose                  # Analyze latest failure
/ci:diagnose 123456789        # Analyze specific run
```

The failure analyst identifies root causes across 12 failure categories (OOM,
disk full, missing deps, Docker issues, network failures, stale state, flaky
tests, permissions, runner agent crashes, stale cache, job timeout, environment
leakage).

### `/ci:status`

Show recent workflow run status.

```
/ci:status
```

### `/ci:lint-workflows [file]`

Lint GitHub Actions workflow files for self-hosted runner pitfalls.

```
/ci:lint-workflows                          # Lint all workflows
/ci:lint-workflows .github/workflows/ci.yml # Lint specific file
```

Checks 14 rules (W01-W14) including missing timeouts, no caching, hardcoded
paths, outdated actions, and more.

### `/ci:runner-health [runner-name]`

Check self-hosted runner health via SSH.

```
/ci:runner-health             # Check all configured runners
/ci:runner-health runner-01   # Check specific runner
```

Reports disk usage, memory, CPU load, Docker status, and runner agent health.

### `/ci:runner-cleanup [runner-name]`

Clean Docker images/containers, old logs, and caches on runners.

```
/ci:runner-cleanup runner-01
```

Always shows a dry-run preview and requires confirmation before executing.

### `/ci:report-linear [run-id] [--repo owner/name]`

Diagnose a CI failure and file a Linear bug issue for it. Requires
yellow-linear.

```text
/ci:report-linear             # Latest failed run
/ci:report-linear 1234567890  # Specific run
```

### `/ci:setup-self-hosted`

Inventory available self-hosted runners and move workflow jobs onto the best
runner by labels, OS, and live load. The command asks before applying the
previewed `runs-on` changes. The helper checks jobs and workflow settings
against that preview. It cannot detect changes between the agent's analysis
and the preview. Request a fresh preview if a job changed or another runner
could now match the proposed labels.

GitHub display names can contain spaces or underscores. SSH checks require
DNS-safe runner names. The optional routing config merge needs Bash 4.3
or newer on PATH. If no JSON appears, check the resolver's messages for
an unsupported Bash version, invalid config or a read or write failure.
Without routing hints the agent scores by labels and can miss JIT pools.

```text
/ci:setup-self-hosted
```

## Configuration

For runner health and cleanup commands, create `.claude/yellow-ci.local.md` in
your project. When the skills are invoked directly with no command to supply
that repo-local path (for example on Codex), they read the same basename from
`${XDG_CONFIG_HOME:-$HOME/.config}/yellow-ci/yellow-ci.local.md` instead:

```yaml
---
schema: 1
runners:
  - name: runner-01
    host: 192.168.1.50
    user: runner
  - name: runner-02
    host: 192.168.1.51
    user: runner
    ssh_key: ~/.ssh/runner-key
defaults:
  ssh_timeout: 3
  max_parallel_ssh: 5
  cache_dirs:
    - /home/runner/.cache
  log_retention_days: 14
  docker_prune_age: 168h
---
## Runner Notes

Additional context about your runner setup.
```

### Runner Targets Config

For runner-aware workflow optimization, configure runner pool targets globally
or per-repo. Run `/ci:setup-runner-targets` or create the file manually:

**Global** (`~/.config/yellow-ci/runner-targets.yaml`):

```yaml
schema: 1
runner_targets:
  - name: ares
    type: pool
    mode: jit_ephemeral
    preferred_selector:
      - self-hosted
      - pool:ares
    best_for:
      - heavy CI
      - Terraform
    avoid_for:
      - tiny status jobs
routing_rules:
  - prefer pool:ares for heavy CI
  - prefer pool:atlas for lightweight checks
```

**Per-repo override** (`.claude/yellow-ci-runner-targets.yaml`): same format,
overrides global by runner name. `routing_rules` from local replace global
wholesale.

### First-Time SSH Setup

Before using runner commands, accept host keys:

```bash
ssh runner@192.168.1.50  # Verify fingerprint, type 'yes'
```

Or pre-populate:

```bash
ssh-keyscan -H 192.168.1.50 >> ~/.ssh/known_hosts
```

## Session start

At session start the plugin reports recent CI failures from a cached result; it
never calls `gh` in the foreground. The hook does nothing unless the session's
working directory has a `.github/workflows` directory, so start the session from
the checkout root. A result under 10 minutes old is shown as is. An older one,
up to 7 days, is shown with its age ("as of 3 h ago") and refreshed in the
background. A result older than 7 days, or none, is not shown and is only
refreshed. The refresh runs `gh auth status` and `gh run list` in a detached
process, so the next session start shows the new result. The refresh needs `gh`
on `PATH`: without it the hook starts no refresh and shows no CI result, only
the routing summary. All git worktrees of a repository share one cached result,
except that a different `GH_REPO` gets its own, and a `--separate-git-dir`
checkout is keyed on its resolved git identity (its git dir, or that dir's
parent when it is named `.git`) rather than its path.

## Agents

- **failure-analyst** — Automatically activated when discussing CI failures
- **workflow-optimizer** — Activated when asking about CI performance or
  caching. Returns proposed edits, and nothing changes before you choose which
  to apply
- **runner-diagnostics** — Deep investigation of runner infrastructure issues
- **runner-assignment** — Read-only runner placement recommendations, spawned by
  `/ci:setup-self-hosted`

## Security

- All CI log content is redacted for secrets (30+ patterns) before display
- SSH uses `StrictHostKeyChecking=accept-new` and `BatchMode=yes`
- Cleanup operations always require explicit user confirmation
- Runner state is re-checked after confirmation to prevent TOCTOU races

## Pilot Skill References

ci-diagnose and ci-runner-health use concise workflow entrypoints with three
flat, skill-local references each. Load the current step's reference relative to
its SKILL.md in either source or installed plugins. Config validation,
redaction, fixed-token OS/error classification, and executable SSH blocks live
in those references; each probe rebuilds its own target bindings and hardened
options. The runner-health entrypoint keeps the preview and confirmation gate
before any SSH connection. Deep-investigation commands outside that preview need
their own confirmation.

The focused integration suite
tests/integration/ci-pilot-progressive-disclosure.test.ts executes the moved
blocks with local fake GitHub/SSH tools under bash and zsh. It checks data
validation, redaction, fencing, stream bounds, independent shell scope, and
fail-closed retrieval/portability paths. Model confirmation and installed
reference resolution require separate installed-session evidence.
