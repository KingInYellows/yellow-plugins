# yellow-semgrep

Semgrep security finding remediation — fetch "to fix" findings from the Semgrep
AppSec Platform, apply fixes (deterministic autofix first, LLM fallback),
verify via re-scan, and update triage state.

## Install

```
/plugin marketplace add KingInYellows/yellow-plugins
/plugin install yellow-semgrep@yellow-plugins
```

## Prerequisites

- `SEMGREP_APP_TOKEN` environment variable (Web API scope, `sgp_` prefix)
- `curl` and `jq` installed
- `semgrep` CLI installed, version **1.146.0+** (`pipx install semgrep`)
- The active stacked-PR provider's tool (`gt`, or `gh` with `gh-stack`) for branch management. With `gh-stack`, `/semgrep:fix` can only submit from a branch already tracked in a stack
- github-workflow plugin (optional): under `READY_GITHUB`, stack operations run its `lib/github-stack-runtime.js` through this plugin's `lib/run-github-stack-runtime.js`, which finds it in a source checkout or the active installed version (the newest cached one when that is unknown). Without it they report `RUNTIME_NOT_FOUND` and tell you to install it or run `/stack:select`.

## Setup

### 1. Create an API Token

Go to **Organization Settings > API Tokens** in the Semgrep web app. Create a
token with **Web API** scope (not CI scope).

### 2. Set Environment Variables

```bash
# Add to your shell profile (~/.zshrc, ~/.bashrc, etc.)
export SEMGREP_APP_TOKEN="sgp_your_token_here"
```

Never commit tokens to version control.

### 3. Verify Setup

Run `/semgrep:setup` to validate your token, detect your deployment slug, and
verify MCP tool availability.

## Commands

| Command | Description |
|---|---|
| `/semgrep:setup` | Validate token, detect deployment slug, verify MCP tools |
| `/semgrep:status` | Dashboard: findings by triage state and severity |
| `/semgrep:scan` | Local scan, compare with platform findings |
| `/semgrep:fix` | Fix single finding: fetch → analyze → fix → verify → triage |
| `/semgrep:fix-batch` | Fix multiple findings with approval between each |

## Agents

| Agent | Description |
|---|---|
| `finding-fixer` | Proposes a fix when a rule has no usable autofix; the command asks and applies it |
| `scan-verifier` | Post-fix re-scan; flags findings at modified lines as a warning (no pre-fix baseline) |

## Skills

| Skill | Description |
|---|---|
| `semgrep-conventions` | State mappings, API patterns, fix strategy, security |

## MCP Servers

| Server | Command | Auth | Min Version |
|---|---|---|---|
| semgrep | `semgrep mcp` | `SEMGREP_APP_TOKEN` env var | 1.146.0+ |

## Typical Workflow

```
/semgrep:setup                    # Validate credentials and MCP tools
/semgrep:status                   # See what needs fixing
/semgrep:fix 12345                # Fix a specific finding by ID
/semgrep:fix-batch --max 5        # Work through the to-fix queue
```

### Protecting local edits

If the target file has uncommitted changes, `/semgrep:fix` offers to stash
them. It saves that one file under a private ref, `refs/yellow-semgrep/<id>`,
and restores it once. It never touches your own `git stash` list or other files.
Staged changes to the file come back unstaged. If only part of the file is
staged, the command stops and changes nothing.

If your edits overlap the fix, the command leaves the file as it is, keeps your
edits and tells you their ID. The edits are restored only in the worktree that
saved them. If your editor still wrote to the old file in the meantime, the
command tells you where that version is. The old files stay in the
`yellow-semgrep` folder of the git directory until you delete them.

With Git older than 2.38 the command can't check for an overlap. After a fix it
then keeps your edits and gives you the command that restores them. It can't
stash edits when the git directory is on another filesystem than the file.
For a file outside your sparse checkout, it can refuse, or keep the edits and
tell you how to restore them.

If the command stops while your edits are still stashed, it prints the ID.
`git stash apply <id>` restores them once the file is clean. After a session
that ended early, `git for-each-ref refs/yellow-semgrep` lists the saved edits,
which are not in `git stash list`. After you restore one by hand, remove it with
`git update-ref -d refs/yellow-semgrep/<id>`.

### What an approved fix does

**Apply** covers more than the edit. After the rescan, the fix is committed to
the current branch and submitted with your stacked-PR provider, which pushes
the branch, can push other branches of its stack, and opens or updates their
pull requests. Choose **Skip this finding** to keep everything local.

## Troubleshooting

**"SEMGREP_APP_TOKEN not set"** — Export your token in your shell profile. Create
one at Organization Settings > API Tokens with Web API scope.

**"Token validation failed (401)"** — Your token was rejected. Verify it has Web
API scope (not CI scope) and has not expired.

**"semgrep CLI not found"** — Run `/semgrep:setup` which offers to install
semgrep automatically via pipx (preferred) or pip. Or install manually:
`pipx install semgrep`.

**"Cannot create auto config when metrics are off"** — Every scan runs with
`--metrics off`, so the plugin never uses `--config auto`. Full scans use the
`p/default` registry ruleset; set `YELLOW_SEMGREP_CONFIG` (for example
`p/owasp-top-ten` or a local rules file) to use another one. Do not set it to
`auto`; the scan and verifier refuse that value for the same reason.

**"MCP tools not found"** — The MCP server is built into the semgrep binary
(v1.146.0+). Ensure semgrep is up to date: `pipx upgrade semgrep`. Run
`/semgrep:setup` to verify.

**"Finding not found in 'fixing' state"** — The finding may have been resolved
or is in a different triage state. Check `/semgrep:status` for current state.

## Architecture

Three-layer hybrid design:

- **Layer 1 (Read):** REST API for finding retrieval and triage queries
- **Layer 2 (Remediate):** Semgrep CLI for autofix + LLM fallback for complex fixes.
  Fixes are made on a private copy; only the diff you approve reaches your file
- **Layer 3 (Lifecycle):** REST API for triage state mutations

MCP server is used for local scanning and AST analysis only. REST API handles
all platform interactions (better pagination, dedup, triage mutations).

## Limitations

- **SAST only** — SCA/dependency findings not supported in v1
- **REST API rate limit** — ~60 requests/minute; batch operations add 1s delays
- **Token validation uses REST `GET /api/v1/me`** — the built-in MCP server
  does not expose a `whoami` tool; REST is authoritative for token status
- **MCP tool names verified against semgrep v1.154.0** — 7 tools confirmed
  match expected; `/semgrep:setup` re-verifies at install time
- **No webhook/push support** — finding status is polled, not pushed
- **Pagination limit** — REST API defaults to `page_size=100`

## License

MIT
