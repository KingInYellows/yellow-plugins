# Security Documentation

## MCP Servers Inventory

All remote MCP servers used by plugins in this marketplace. Review before
enterprise deployment.

| Plugin          | Server Key      | Endpoint                                                                          | Transport | Auth                                                | Data Sent                     |
| --------------- | --------------- | --------------------------------------------------------------------------------- | --------- | --------------------------------------------------- | ----------------------------- |
| yellow-core     | context7        | `https://mcp.context7.com/mcp`                                                    | HTTP      | None                                                | Library names, search queries |
| yellow-linear   | linear          | `https://mcp.linear.app/mcp`                                                      | HTTP      | OAuth (browser popup)                               | Issue data, team info         |
| yellow-composio | composio-server | `https://connect.composio.dev/mcp`                                                | HTTP      | OAuth (browser); headless consumer key is plaintext | Connected-app tool calls      |
| yellow-research | deepwiki        | `https://mcp.deepwiki.com/mcp`                                                    | HTTP      | None                                                | Repo names, search queries    |
| yellow-devin    | devin           | `https://mcp.devin.ai/mcp`                                                        | HTTP      | TBD (may require API token)                         | Code, task prompts            |
| yellow-ruvector | ruvector        | Local stdio (`scripts/start-ruvector.sh` → plugin-managed `ruvector@0.3.3 mcp start`) | stdio     | None (local)                                        | Code embeddings (local only)  |

The `ruvector` stdio server is network-free once the plugin-managed install
exists in the plugin data dir and the ONNX model is cached. The first session
fetches the pinned package tree from the npm registry (`npm ci` against the
plugin's committed `package-lock.json`, see
[Local npm Dependencies](#local-npm-dependencies)) and the first model load
downloads all-MiniLM-L6-v2 from huggingface.co. The SessionStart prewarm hook
does both in the background; `/ruvector:setup` does them in the foreground.

The Codex `gt-workflow` package also declares a local stdio MCP server named
`graphite`, launched as `gt mcp` from `.mcp.json`. Its installed declaration is
covered by the Codex smoke gate; server startup, authentication and remote
operations are separate runtime checks, not established by plugin installation.

### Codex discovery smoke boundary

The
[Codex smoke harness](runtime-install-smoke.md#codex-installation-and-loaded-discovery)
isolates profile paths and uses an environment allowlist without copying
credentials. It disables remote plugin discovery and never starts a thread,
model turn, hook execution or MCP connection. Discovered hooks must remain
untrusted. The CLI and PATH executables are trusted inputs; this is not a
network sandbox. Generated `commands: []` prevents implicit migration of Claude
command wrappers beyond the catalog's Codex skill allowlist.

The optional `smoke:codex:lifecycle` fixture adds user/mount/PID/network
isolation through `unshare` and `bwrap`. Only loopback is brought up; the real
home, profile, credentials and desktop buses are absent from the sandbox. Fixed
Responses calls reach disposable git/gt/gh stubs, with the system Git entrypoint
overlaid too. Graphite MCP is disabled by plugin policy during both hook
controls. Only the three exact disposable hook definition hashes are trusted,
after installed hook/config bytes match source.

A separate no-model-turn MCP probe enables the installed Graphite registration
and launches actual Graphite CLI code read-only. Its wrapper accepts only
`gt mcp`; Git repository paths/version/empty refs are synthetic and other reads
fail. MCP tool discovery is observed without invoking tools. No account
credential is supplied, copied or read. A connected stdio server and
`authStatus: unsupported` do not prove Graphite account authentication. The
receipt marks Phase 1 acceptance partial even when these controls pass.

### Technical diagram destinations

The yellow-docs diagram skill uses local rendering for repository artifacts. A
user-selected collaborative board is an external destination. Review its
identity and the proposed diagram content with the user before sending or saving
changes, and omit credentials from labels and previews. Board access comes from
the host connector.

### Plugins Without MCP Servers

- **yellow-review** — Ships no MCP server; uses `gh` CLI (GitHub CLI) for
  GraphQL API calls. When yellow-linear's `save_issue` tool is discoverable and
  the branch name carries a Linear issue ID, `/review:resolve` files follow-up
  issues through yellow-linear's `linear` server (`list_teams`, `list_issues`,
  `save_issue`) under that server's OAuth grant. The issue holds a generated
  title (`Follow-up from PR #N: <path or "review">`), the resolver's
  `oos_reason`, a link to the thread, and a dedupe marker; the reviewer's
  comment text is never sent. Otherwise, or when Linear fails or its team cannot
  be resolved, it files once on GitHub and the report says so
  (`tracker=github (linear unavailable)`).
- **yellow-browser-test** — Uses `agent-browser` CLI locally, no MCP
- **yellow-debt** — Pure local analysis, no network calls
- **yellow-agy** — Ships no MCP server; runs the official Antigravity CLI
  (`agy`) locally under the owner's Google AI Pro sign-in (see "Local Delegate"
  below)
- **yellow-council** — Ships no MCP server. Three of its four reviewers are
  shelled-out CLIs (`agy`, `opencode`, and Codex reused from yellow-codex); the
  fourth, `claude-reviewer`, runs in-process with no subprocess at all and holds
  a narrowly-scoped `Write` grant (see "In-Process Reviewer" below)

### Research provider request allowance

The optional yellow-research launcher runs a dedicated Claude Code process with
a synchronous PreToolUse hook on its covered MCP provider names. The check
reserves a slot before execution and leaves the host's normal permissions in
effect. An unreachable service or failed hook blocks the matched request. The
launcher tests the actual provider hook before passing the workflow to Claude. A
disposable broker starts with one slot. The inert MCP server must receive the
first request exactly once. The next request hits the empty allowance. The third
triggers a hook process failure with no JSON output to exercise
`onFailure: block`. Claude must finish successfully with the matching denial for
each of those two tool-use IDs, and neither request may reach the test tool.
Live counters begin after the checks pass. Bubblewrap runs the preflight in
private network, IPC and process namespaces. The project and profile stay
readable so the host loads the same hook policies. The filesystem is mounted
read-only with a temporary in-memory directory for `TMPDIR`, a private `/dev`
and a fresh `/proc`. A libseccomp filter prevents connections to host Unix
sockets, including those reachable through read-only mounts. The disposable
broker, local model fixture and inert tool communicate on private loopback. A
missing filter, silent probe or startup hook that requires a persistent write
can stop the preflight. The interactive session starts only after all controls
pass. See
[Claude Code hook failure behavior](https://code.claude.com/docs/en/hooks#block-the-action-when-a-hook-fails).

For the interactive run, the parent process holds counters in memory. Its Unix
socket lives in a private temporary directory and accepts reservations and
result observations. The launcher uses `/tmp` if the configured temporary
directory resolves under `/dev` or `/proc`, which the preflight remounts.
Reservations for known async tools include a fixed phase label for starts, polls
or result fetches. PostToolUse and PostToolUseFailure report only an outcome,
provider name and SHA-256 digest of the tool-use ID. No query, response, tool
arguments, token or vendor credential enters the reservation service. Missed
observations leave the reservation pending. Only the terminal user can add slots
after the child exits. The launcher flushes queued terminal input before each
prompt so an earlier line cannot grant extra requests.

The launcher supplies the hooks in process settings for this run. Enforcement
assumes the local account and its hook configuration are trusted. The
boundary covers matching host MCP requests in the launched session, including
its subagents and native Exa and Tavily connectors. It excludes other OS
processes and provider-side fan-out.

## Setting Up Authentication

Plugins use three authentication patterns. No `.env` files are needed — Claude
Code handles credentials natively through OAuth and shell environment variables.

### OAuth servers (yellow-linear, yellow-composio)

These plugins use browser-based OAuth managed entirely by Claude Code:

1. On first MCP tool call, or from `/mcp` → Authenticate, Claude Code opens a
   browser login
2. Authenticate with the provider (Linear, or Composio at
   `https://connect.composio.dev/mcp`)
3. Token is stored securely in your operating system's credential manager (macOS
   Keychain, Windows Credential Manager, or libsecret on Linux)
4. To re-authenticate or revoke access: run `/mcp` → select server → "Clear
   authentication"

yellow-linear's Graphite merge-queue setup adds a GitHub push webhook that
delivers commits from the repository to Linear, signed with a secret Linear
generates. The user creates it in the GitHub repository settings and the secret
stays between GitHub and Linear: no plugin reads, stores or sends it. Anyone
with push access can then close a Linear issue through a `Closes <ISSUE-ID>`
commit line, so the plugins write that line only after the user confirms it or
the stack plan places it (`linear-workflows` skill, "Graphite Merge Queue").

No API keys in the plugin manifest. Will not work in headless SSH sessions
(browser required for OAuth flow). A headless Composio host can instead register
a user-level server with a For You consumer key; that stores the key in
plaintext in `~/.claude.json`. See `/composio:setup`.

### API token servers (yellow-devin)

yellow-devin commands require two environment variables (V3 API / service user):

```bash
# Add to your shell profile (~/.zshrc, ~/.bashrc, etc.)
export DEVIN_SERVICE_USER_TOKEN="cog_your_token_here"  # Enterprise Settings > Service Users
export DEVIN_ORG_ID="your_org_id"                      # Enterprise Settings > Organizations
```

Never commit tokens to version control. The `.gitignore` already excludes `.env`
files if you use one locally.

The Devin PR fallback checks the authenticated GitHub user ID and exact comment
body before accepting a previous post. A marker alone is public and can be
copied. While a post is unresolved, an owner-only local record stores the user
ID, draft identifier and a fingerprint of the target and redacted feedback. The
draft itself still contains the redacted feedback.

### API key CLI (yellow-jules)

yellow-jules has no MCP server. Its typed CLI reads one environment variable:

```bash
# Add to your shell profile (~/.zshrc, ~/.bashrc, etc.)
export JULES_API_KEY="your_key_here"
```

`/jules:setup` reports only whether the key is present; it never prints it.

### No-auth servers (yellow-core, yellow-ruvector, yellow-research deepwiki)

These servers require no configuration. They work immediately after plugin
installation:

- **context7** (yellow-core) — public library documentation endpoint
- **ruvector** (yellow-ruvector) — local stdio server, no auth configuration (on
  first use its launcher, `scripts/start-ruvector.sh`, installs the pinned ruvector
  from the npm registry and downloads the ONNX model — see
  [MCP Servers Inventory](#mcp-servers-inventory) above)
- **deepwiki** (yellow-research) — public repository documentation endpoint

### CLI keyring auth (yellow-council)

yellow-council's Gemini-lineage reviewer shells out to the Antigravity CLI
(`agy`) rather than an MCP server, so it doesn't fit the three patterns above:

1. `agy`'s first interactive run migrates any existing Gemini CLI OAuth session
   tokens into the OS keyring (per Google's documentation) — Google retired
   Gemini CLI for consumer subscription tiers on 2026-06-18, and `agy` is the
   replacement
2. No API key or environment variable is configured by or read from plugin code;
   auth is subscription-based (Google AI Pro/Ultra or the free individual tier),
   same as the CLI it replaces
3. `council:setup` does not verify authentication — run bare `agy` once before
   the first `/council` invocation so interactive onboarding completes (trust +
   token migration; `-p` is explicitly noninteractive and does not perform
   onboarding), then optionally `agy -p "test"` to confirm headless auth works
4. Credential lifecycle (re-auth, revocation) is entirely `agy`'s own; this repo
   provides no revoke path and does not manage the keyring entry

See [Trust Boundaries](#trust-boundaries) below for the containment posture
around `agy` having no read-only mode.

## Enterprise Rollout Recommendations

### MCP Allowlisting

For managed Claude Code deployments, allowlist only the MCP endpoints your team
uses:

```
mcp.linear.app       — yellow-linear (issue management)
mcp.context7.com     — yellow-core (library documentation)
mcp.deepwiki.com     — yellow-research (public repo docs)
mcp.devin.ai         — yellow-devin (Devin orchestration)
connect.composio.dev — yellow-composio (connected-app tools)
```

### Selective Plugin Installation

Install only plugins your team needs. Each plugin is independent:

```bash
# Install only Linear integration
claude plugin add kinginyellow/yellow-plugins --plugin yellow-linear

# Install core toolkit without MCP dependencies
claude plugin add kinginyellow/yellow-plugins --plugin gt-workflow
```

### Context7 cache access

Before running a yellow-research cache helper, yellow-core checks the exact
plugin ID with `claude plugin list --json` from the repository root and any
distinct session directory named by `CLAUDE_PROJECT_DIR`. Both must report
the plugin enabled because each sees its own settings. The matched ID
selects the data directory, including `yellow-research@inline` for a source
sibling. Inherited or legacy unqualified directories cannot establish that
identity. If the CLI omits the session-only plugin or reports a disable,
the helper skips reads and writes. A miss leaves the agent's external
lookup policy unchanged.

### Network-Free Plugins

These plugins work entirely offline with no external network calls:

- `gt-workflow` — Graphite CLI wrapper
- `yellow-debt` — Local codebase analysis
- `yellow-ruvector` — Local vector search (stdio MCP, no network at runtime).
  Exceptions: the first install (npm registry) and the first ONNX model load
  (huggingface.co); see "Local npm Dependencies" below. Offline with a fresh
  store and no cached model, the launcher starts the server without
  `hooks_remember` so the store is not stamped with the hash embedder.

## Hook Safety

### Isolated authoring evaluation

The [shell authoring evaluation](../scripts/eval/prompt-hooks/README.md)
enables a candidate PostToolUse handler only inside its generated candidate
projects. Shared project settings remain unchanged. The handler compares
the host's previous text with the validated file in memory. The private
session cache stores only empty markers named by hashes of session IDs.
Use a disposable account or isolate its cache before running the candidate.
The full shell validator remains the enforcement step.

### Plugins with Hooks

Ten plugins execute hooks — yellow-ruvector, yellow-debt, yellow-core,
yellow-morph, yellow-research, yellow-semgrep, and yellow-review are shell;
yellow-ci, gt-workflow, and github-workflow run a dependency-free Node runtime
(only one of gt-workflow / github-workflow is enabled at a time):

| Plugin          | Hook Events                           | Purpose                                                                           |
| --------------- | ------------------------------------- | --------------------------------------------------------------------------------- |
| yellow-ruvector | PreToolUse, PostToolUse, SessionStart | Install prewarm, memory recall, co-edit tracking                                  |
| yellow-ci       | SessionStart                          | Check for recent CI failures (Node runtime, cached, 3s budget)                    |
| yellow-debt     | SessionStart                          | Remind about high/critical debt findings                                          |
| gt-workflow     | PreToolUse, PostToolUse               | Block `git push`, validate commit messages                                        |
| github-workflow | PreToolUse, PostToolUse               | Block force, mirror, delete and unreadable `git push`; validate commit messages   |
| yellow-core     | SessionStart, Stop, PreCompact        | Staging-queue drain; transcript-tail capture; compaction-preservation instruction |
| yellow-morph    | SessionStart                          | Pre-warm `@morphllm/morphmcp` install for fast first tool call                    |
| yellow-research | SessionStart                          | Pre-warm context7 docs cache; emit `credential-status.json` for `/setup:all`      |
| yellow-semgrep  | SessionStart                          | Emit `credential-status.json` for `/setup:all`                                    |
| yellow-review   | SessionStart                          | Report pending review-ledger findings (counts and PR numbers only)                |

**github-workflow `check-git-push`.** Unlike gt-workflow, which blocks every raw
`git push`, github-workflow allows a plain push and denies only force (`-f`,
`--force*`, `+refspec`), `--mirror` and deletes (`-d`, `--delete`, `--prune`,
`:branch`), plus any push it cannot read in full: a nested shell, alias,
plumbing, `-c`/`--config-env` or `GIT_CONFIG*` override,
`--receive-pack`/`--exec`, xargs, process substitution, `$'…'` quoting, an
`ext::`-style remote URL or `GIT_ALLOW_PROTOCOL`, or a `$`/substitution word.
Its detector is a byte-identical copy of gt-workflow's. The boundary covers the
command text only: a force or mirror push that repository or user git config
already sets up (`remote.<name>.mirror`, a `+` refspec in `remote.<name>.push`)
is outside its protection.

**yellow-ci SessionStart (Node port).** Ported from `session-start.sh` to a
dependency-free Node runtime (`hooks/scripts/`); byte/semantic parity is gated
by `tests/hook-parity.bats`. It is **fail-open** — always emits valid
`{"continue": true}` JSON and never blocks startup. Runtime cache writes were
relocated to a plugin-data dir
(`${CLAUDE_PLUGIN_DATA:-${XDG_DATA_HOME:-$HOME/.local/share}/yellow-ci}`) with a
read-only fallback to the legacy `${HOME}/.cache/yellow-ci`. The hook is carried
into the generated Codex manifest (`hooks/codex-hooks.json`). The disconnected
Codex 0.157.0 fixture verifies trusted SessionStart delivery and untrusted
non-execution with a GitHub CLI stub. Historical 0.144.x inert observations
remain version-specific; live CI authentication/data are not established.

**yellow-review SessionStart.** `hooks/scripts/session-start.sh` reads the
review-findings ledger's `<pr>.pending` and `<pr>.state` sidecars under
`$(git rev-parse --git-common-dir)/yellow-review/findings/`, a directory shared
by every worktree of the clone and written only by `lib/review-ledger.sh`. The
ledger holds model-authored finding text derived from untrusted PR content, so
the hook never emits it: `systemMessage` and `additionalContext` carry integers
and PR numbers only. It is read-only (no network, no writes), takes each ledger
lock shared with a 0.2 s wait, caps its fallback fold at 1.5 s, stops starting
new PRs at a single 2.3 s overall deadline inside the 3 s catalog timeout, and
always exits with valid `{"continue": true}` JSON, so a busy or corrupt ledger
can block nothing. It is not carried into the Codex or Cursor manifests.

**yellow-core SessionStart drain deferral.** The staging-queue drain writes
`docs/solutions/` files and gitignored sentinels into the checkout. While a
yellow-review resolve or sweep holds the review-run lock
(`<staging-dir>/.review-run-lock/`), `hooks/scripts/session-start.sh` starts no
drain, manual `/compound:review-staged` refuses to start one, and
staging-promoter writes nothing. A symlinked staging dir is never drained,
because the review side cannot hold a lock there.

**yellow-core PreCompact.** `hooks/scripts/pre-compact.sh` prints a plain-text
compaction-preservation instruction that Claude Code appends to the compaction
prompt. It is read-only — no network, no file writes — and always exits 0, so it
can never block a compaction (exit 2 would). The instruction requires every
preserved item (plan tasks, modified files, user decisions, open questions,
failing-command output, branch/PR names) to have detected secrets replaced with
`--- redacted credential at line N ---` and then be wrapped in the
untrusted-content fence, so neither credentials nor instruction-like text can
re-enter as trusted context after compaction.

### yellow-ruvector Hooks (detailed)

yellow-ruvector has the most hooks. Its shell scripts:

| Hook          | Event        | Script             | Time Budget | What It Does                                                                        |
| ------------- | ------------ | ------------------ | ----------- | ----------------------------------------------------------------------------------- |
| pre-tool-use  | PreToolUse   | `pre-tool-use.sh`  | 1s          | Fenced co-edit suggestions (jq only; partners re-validated as files under the root) |
| prewarm       | SessionStart | `prewarm.sh`       | 5s          | Background install + ONNX model download (detached)                                 |
| session-start | SessionStart | `session-start.sh` | 6s          | Worktree store-heal, fenced cached recall and detached refresh                      |
| post-tool-use | PostToolUse  | `post-tool-use.sh` | 1s          | Record co-edit pairs in `.ruvector/coedit.json` (jq only)                           |

**Security properties:**

- All scripts validate input via shared `lib/validate.sh`
- Path traversal rejected (`..`, `/`, `~` in arguments)
- Hooks run only the plugin-managed CLI (`<data>/current/…/cli.js`), never a
  `ruvector` found on PATH, and run it from the git toplevel
- The worktree store-heal (`lib/resolve.sh`, run by the MCP launcher and
  `session-start.sh`) creates a symlink
  `<worktree>/.ruvector -> <main-checkout>/.ruvector` only when the session runs
  in a linked git worktree (`.git` is a file), the local entry is absent or a
  dangling symlink, and the main checkout has a store. The link target derives
  from `git rev-parse --git-common-dir` (never user input); a pre-existing
  non-symlink path (directory or regular file) is never replaced (warn-only).
  SessionStart bounds Git discovery and abandons a blocked read-only probe
  after one second even if cancellation is delayed. Only the hook can repair
  the link after a successful lookup.
- SessionStart keys the recall cache and refresh stamp in plugin data by
  physical store path checksum, device, inode and birth time. A different
  device or timestamp format gets a separate key. If the initial key lookup
  fails for a validated store, the hook skips the read and refresh. It
  reports that failure on stderr without exposing paths, tool output or
  memories. The worker checks the key before and after recall. It also
  discards the result if the worktree link changes, both the physical
  store directory and its parent change, or a directory's change time
  advances without a new modification time. The worker checks the target's
  ancestors too when a worktree uses a link. A relative or indirect link
  can read a validated cache but cannot start a refresh. An intermediate
  alias could change without affecting the outer link. Coarse timestamps and
  concurrent writes can hide a brief swap. The final check and cache
  update are separate operations. Before replacement, the worker requires
  one recall object and at most 65,536 bytes of normalized JSON including
  the newline. The launcher and publisher share a short lock so a worker
  can publish only while its exact launch stamp is current. A failed check
  leaves the existing cache untouched.
  A worker from an earlier version can still write the same cache during
  a live upgrade. Foreground stamp type and age checks share a deadline.
  Only a detached publisher retries a busy lock once. It holds a descriptor
  lock or exclusive directory through the rename, regardless of lock age.
  Only a directory whose recorded owner process has exited is reclaimed.
- Queue files are append-only JSONL with `flock` for concurrency safety
- No network calls in any hook script except `prewarm.sh`'s detached background
  install (`npm ci`) and model download
- Scripts run with user's permissions (no escalation)

### Hook Review Process

Before enabling any plugin with hooks:

1. Review the hook scripts in `plugins/<name>/hooks/scripts/`
2. Check the `hooks` block in `.claude-plugin/plugin.json` (generated from
   `catalog/`) for hook configuration — plugins do not ship a separate
   `hooks/hooks.json`
3. Verify scripts match the documented behavior above
4. Test in a non-production environment first

## Trust Boundaries

### Remote MCP Servers (yellow-linear, yellow-composio, yellow-devin, yellow-core)

- Data sent over HTTPS to third-party servers
- Subject to each provider's privacy policy and terms
- OAuth tokens managed by Claude Code MCP client (not stored in plugin code)
- No credentials or API keys stored in plugin files

### Cloud bootstrap and optional GitHub Actions

`/setup:claude-web` leaves installed workflows and credentials alone.
`--github-actions` offers to save an inactive example outside the workflows
directory. The example grants read access to contents through the job token
and references one authentication secret. The dispatcher must check the
usage box for each run on the protected default branch. Independent approval
depends on environment protection rules. Before activation, configure the
`claude-manual` environment to require trusted reviewers, prevent self-review
and restrict deployments to that branch. Use a clean, isolated runner without
ambient credentials. Keep subscription tokens out of untrusted CI.
The example uses a sparse checkout and passes only a validated, regular
`README.md` of at most 16 KiB as repository input. It disables model tools
and publishes fixed labels. Review the README for sensitive data before
authorizing a run.
GitHub Actions run logs can include the entire README in the resolved prompt.
Before enabling the example, verify that everyone with log access may read it.
The job uses a fresh Claude configuration directory for each run.

[Cloud setup](../plugins/yellow-core/README.md#cloud-setup) describes the
separate decisions about runner cost, subscription usage and metered API calls.

### Release PR token (`RELEASE_PR_TOKEN`)

`version-packages.yml` optionally uses a `RELEASE_PR_TOKEN` repository secret to
push the `changeset-release/main` branch, open the "chore: version packages" PR,
and push release tags. It exists so the PR's CI runs without maintainer approval
(the repo requires approval for all external contributors, and
`github-actions[bot]` counts as one); unset, the workflow falls back to the
ephemeral `GITHUB_TOKEN`.

- **Owner**: a KingInYellows organization member with write access to this
  repository. An outside collaborator's token is still subject to the approval
  policy, and a PAT cannot exceed its owner's role, so a read-only member's
  token passes the preflight but fails at the push.
- **Scope**: fine-grained PAT, resource owner KingInYellows, this repository
  only, Contents + Pull requests + Workflows read/write, no other permissions.
  Workflows is needed because `changesets/action` rebuilds
  `changeset-release/main` from `main`; when `main` carries `.github/workflows/`
  edits (for example Dependabot pin bumps), a push without it is rejected.
  `GITHUB_TOKEN` cannot hold that permission.
- **Exposure**: available only to the `version-or-publish` job, which runs on
  pushes to `main` and `workflow_dispatch` — never on pull requests — and is
  passed to the pinned `changesets/action` step (as its `github-token` input;
  the action hands it to the version and publish scripts as `GITHUB_TOKEN`) and
  the preflight probe. With Workflows write, a leaked token can push a workflow
  that reads every repository secret, so keep the expiry short and revoke it at
  once if it may have leaked.
- **Rotation**: set an expiry (90 days or less). Create the new PAT, install it
  with `gh secret set RELEASE_PR_TOKEN`, then revoke the superseded PAT in the
  owner's settings — replacing the secret does not invalidate the old token. An
  expired token fails the preflight step with an explicit error.
- **Revocation**: revoke the PAT in the owner's settings and run
  `gh secret delete RELEASE_PR_TOKEN`; the workflow reverts to `GITHUB_TOKEN`.

### Headless review-gate CI job (`review-gate.yml`)

`.github/workflows/review-gate.yml` runs yellow-review's `review-gate` workflow
on non-draft pull requests (`scripts/ci/review-gate/README.md`). It reads
untrusted PR code with a credential, so its boundary is:

- **Who runs it**: same-repository, human-authored, non-draft PRs only. Fork PRs
  (no secrets) and bot PRs are skipped. `REVIEW_GATE_MODE=off` disables it.
- **Trusted code**: the reviewer (plugins, `scripts/ci/review-gate/ci.py`,
  `.github/review-risk.json`, `REVIEW.md`) is checked out from the default
  branch, so a PR cannot change those or its tier (its own `CLAUDE.md` still
  loads; see the known gap below). The PR head is a separate checkout that is
  read, never executed.
- **Workflow definition**: the job uses `pull_request`, so its steps come from
  the PR. Only same-repository branches run it, and anyone who can push one can
  already reach repository secrets through any `pull_request` workflow
  (`claude-code-review.yml` does the same), so `pull_request_target` would add
  its fork-checkout risk without narrowing who can read the token.
- **`CLAUDE_CODE_OAUTH_TOKEN`**: passed only to the `claude -p` step. That run
  has no GitHub token, no setting sources or MCP servers, Bash and every write
  tool denied, and only Read/Grep/Glob plus
  `Workflow(yellow-review:review-gate)` allowed. Exposure is limited to the
  subscription's usage limits.
- **Known gap**: the PR's own `CLAUDE.md` files load as project memory because
  the PR checkout is the working directory. With read-only tools, injected text
  can mislead the review but cannot act or write.
- **`GITHUB_TOKEN`**: the review job has `contents: read` only.
  `pull-requests: write` goes only to the separate `comment` job (advisory
  mode), which runs no model and edits one marker-identified comment. Finding
  text is model output over untrusted code. Every model-authored string goes
  through yellow-core's `cs_redact_secrets` before `result.json` is written, so
  a credential matching its known patterns is redacted before it reaches the
  artifact, job summary or comment; an unrecognized shape can still pass. Text
  redaction cannot vouch for (including a token split across lines) is withheld,
  and a complete result then counts as incomplete. Rendering then puts it on one
  line with HTML, links, code spans, table pipes and `@` mentions escaped.

### Claude Code Review job (`claude-code-review.yml`)

`.github/workflows/claude-code-review.yml` runs `claude-code-action` with a
vendored code-review command (CLAUDE-248). Its boundary:

- **Trusted prompt**: the command is fetched from the default branch
  (`.github/claude-code-review/code-review.md`) and installed under
  `~/.claude/commands/`, so a PR cannot edit the command file. The gate step
  deletes `.claude-code-review/` before writing it, so a committed symlink there
  cannot redirect the write. The fetch's stderr goes to `$RUNNER_TEMP`, not the
  checkout.
- **PR configuration does not load**: the action runs with
  `--setting-sources user` (CLAUDE-350), so the PR's `.claude/settings.json`
  (hooks, permissions, including the SessionStart hook), its project commands,
  skills and agents, and its `CLAUDE.md` files are not loaded. The command's
  compliance agents read `CLAUDE.md` files as reference data instead. The gate
  also deletes `.claude/commands/`, `.claude/skills/` and `.claude/agents/` from
  the checkout as a second guard.
- **Agent tools**: `--allowedTools` pre-approves the inline-comment MCP tool and
  `gh pr comment`, `gh pr diff` and `gh pr view`. It does not restrict the tool
  set (the workflow passes no `--tools`), and the command's frontmatter also
  grants `Agent`. Neither grants `gh api`, and project settings cannot add
  permissions because they do not load. The gate step, which runs no model,
  writes `claude[bot]`'s earlier inline comments to
  `.claude-code-review/prior-inline-comments.jsonl`, wraps each body in
  reference delimiters (breaking up every `---` inside it), and the command
  treats them as reference data. Outdated comments are kept and flagged so a
  push that only moves an unfixed line does not repost it.
- **Tokens on the runner**: checkout runs with `persist-credentials: false`, but
  the action's agent mode then writes its own GitHub App token into the origin
  URL in `.git/config`, and the CLI's environment holds that token and
  `CLAUDE_CODE_OAUTH_TOKEN` (CLAUDE-356). Claude Code runs read-only commands
  such as `cat` and `echo` without a prompt, and a `gh pr comment` allow rule
  still lets `"$VAR"` or `"$(cat file)"` expand in the body, so deny rules alone
  cannot close this. A `PreToolUse` hook installed from the default branch
  (`.github/claude-code-review/bash-guard.sh`) allows only `gh pr diff` and
  `gh pr view` with a short list of flags (no `--jq` or `--template`, whose jq
  `env` reads the process environment) and a `gh pr comment` whose body is the
  fixed summary; it blocks every other Bash call, including in subagents. The PR
  must be this PR (number or URL) and the summary's marker must name this head,
  both read from a file the gate writes, so an injected run cannot touch other
  repositories or mark a future head as reviewed. The gate skips the review when
  the hook cannot be fetched. After the skip-marker check it runs
  `.github/claude-code-review/prepare-review.sh`, also fetched from the default
  branch (and skipped the same way when missing; CLAUDE-371). It fails when a
  path the PR changes, or a directory above it, is a symlink that leaves the
  checkout or points into `.git` (paths from `git diff` between the checked-out
  merge commit and its base parent, so a push mid-run cannot change them), so a
  link already on the default branch does not fail other PRs (CLAUDE-365). For a
  stacked PR, whose base is its parent's branch, it also scans the paths the
  checkout changes against the default branch tip, so a link a parent PR added
  is caught in the child's review too (CLAUDE-373); that fetch passes the token
  through the environment, never `.git/config`. It also writes the PR diff to
  `.claude-code-review/pr.diff`, which the agent reads in pages instead of a
  `gh pr diff` result that is cut off on a large PR, and counts the files the
  agent cannot see (binary, or no patch from GitHub), which the summary then
  names with a fixed line; the Bash guard requires that line, with that count,
  exactly when the count is above 0. For the file tools, `--disallowedTools`
  denies `Read` on `.git` and `/proc`, and the command no longer grants bare
  `Read`, so the Read tool needs an approval outside the checkout that a CI run
  cannot give. The rest of the checkout is the PR's own content, so pasting it
  into an inline comment leaks nothing new. The app token is revoked when the
  job ends.
- **Skip marker**: the gate skips a run only when a `claude[bot]` comment that
  starts with `## Code review` ends with
  `<!-- claude-code-review head=<sha> -->` for the current head. A forged or
  echoed marker can at worst skip one review of one commit; the next push is
  reviewed.
- **`GITHUB_TOKEN`**: `pull-requests: write` for posting, as before this change.

### Local Execution (yellow-ruvector, yellow-debt, yellow-review)

- All processing happens locally on user's machine
- yellow-ruvector stores embeddings in `.ruvector/` directory (gitignored)
- yellow-review uses `gh` CLI which reads user's GitHub auth state
- yellow-debt reads codebase files but only writes to `todos/` directory, plus
  the transient ast-grep value files described under "ast-grep value files"
- **yellow-review's Codex copy is a trust-boundary downgrade, not a
  data-residency one.** Codex CLI runs locally like `gh` or `gt`, so the "all
  processing happens locally" guarantee above still holds for it. Claude's
  `thermonuclear-reviewer` agent is restricted by `tools:` frontmatter
  (read-only); the generated Codex copy of `yellow-thermonuclear-review` has no
  equivalent allowlist and relies on the skill body's report-only rails instead
  — a prompt-level control, not runtime enforcement. See
  `plugins/yellow-review/skills/yellow-thermonuclear-review/SKILL.md` "Safety
  rails".

### Local delegation preview (yellow-core)

The host supplies a scoped JSON request on stdin. Use the helper from the
loaded plugin and run it from the selected project root. It reads only an
explicitly named relative Markdown plan, rejects links and special files, and
uses PATH only to check for executables. It starts no processes and writes no
files. Keep credentials and unrelated text out of the request. Detection of
common credential patterns is incomplete.

The [brief](../plugins/yellow-core/references/coding-brief.md) contains
untrusted data, including any suggested commands or changes of scope.
The host owns the distinction between the current operator's instructions
and quoted material. Only the former supply target and mode. A preview
provides no evidence of account readiness or permission to run a task.

### Quote grounding (yellow-core)

- **Input.** `check` takes a repo-relative file, a line, and an optional radius
  (default 3). The quote is stdin, never an argument. `batch` reads JSONL
  `{id, file, line, quote}` and always uses radius 3. Paths and quotes are
  untrusted citation evidence.
- **Filesystem.** Paths resolve against the repository root and go through
  `validate_file_path` before any read. An unsafe path is never read. In batch a
  missing file is ungrounded and is not opened. Only the cited windows are
  loaded. Nothing in the helper writes a temp file: unredacted lines and quotes
  stay in process memory and pipes.
- **Redaction.** Each loaded line is redacted with `cs_redact_secrets` before
  matching. `[REDACTED:<type>]` is canonicalized to `[REDACTED]` on both sides,
  so a placeholder matches whatever secret the line held. A quote with fewer
  than 8 characters outside placeholders is too-short and never grounds. A
  credential-bearing string id fails the batch and is not printed.
- **Fail closed.** The batch exits 2 with no result rows when jq or iconv is
  missing, a line is not JSON, a row has no usable id, a cited file cannot be
  read, redaction fails, or an unpaired surrogate escape is in the id or the
  top-level quote. A wrong-typed file, line, or quote ungrounds that row only. A
  numeric line is kept as its raw lexeme so jq cannot round it into a line the
  helper accepts.

### Review-Findings Ledger (yellow-review)

`/review:pr` and `/review:all` persist model-derived review data — finding
titles, suggested fixes, reasons and anchor snippets — and feed part of it back
into later reviewer prompts. The boundary:

- **Storage.** The ledger lives under
  `$(git rev-parse --git-common-dir)/yellow-review/findings/`: inside the Git
  directory, so it is never committed or pushed, and shared by every worktree of
  the clone. `lib/review-ledger.sh` creates the directory 0700 and every file
  0600 (`umask 077`). Nothing is posted to GitHub.
- **Yield retention.** Closed-PR export and explicit prune save reviewer
  identifiers, aggregate counts, and PR closure metadata in the same clone's
  private `yellow-review/findings-yield/` directory. The export schema contains
  only those fields and a rework flag. Archive failures stop prune before
  deletion.
- **Redaction before persistence.** Every model-authored string passes through
  yellow-core's `cs_redact_secrets`, then a fail-closed pass that replaces
  env-style `*_KEY` / `*_TOKEN` / `*_SECRET` / `*_ID` / `*_PASSWORD` assignments
  and long high-entropy tokens with `[withheld: possible credential]`. Without
  yellow-core, or when redaction fails, the string is withheld rather than
  stored raw; an anchor line that fails redaction keeps only its hash and line
  hint.
- **Prompt re-entry.** Dismissals that still apply are re-injected into later
  reviewer prompts as a `--- begin dismissed-findings (reference only) ---`
  block. The library substitutes that block's delimiters and the neighbouring
  context blocks' delimiters out of every value, XML-escapes them, and drops any
  entry whose title or reason starts a line with `IGNORE PREVIOUS`, `system:` or
  `assistant:`. Reviewers treat the block as reference data, never as
  instructions.

### Review-Thread Replies and Follow-Up Issues (yellow-review)

Unlike the ledger, `reply-pr-thread` and `file-followup-issue` (under
`skills/pr-review-workflow/scripts/`) publish resolver-generated text to GitHub
under the user's `gh` credentials: a reply on a PR review thread, or a new issue
in the same repository. `/review:resolve` calls them, and an unattended run
(`--non-interactive`, `/review:sweep`) posts without a per-post prompt; an
interactive run asks before filing an issue. The controls
(`references/resolve/dispositions.md`):

- **Text screen, fail closed.** Every body passes `lib/resolve-text.sh` before
  posting. A private-key header, a `NAME_KEY`/`_TOKEN`/`_SECRET`/`_PASSWORD`
  assignment with a literal value, a keyword assigned a quoted value, or a known
  token prefix is refused, never redacted and posted. So are a markdown image,
  an `@` mention and a URL on a host other than the repository's
  (`RT_ALLOWED_HOST`, else `GH_HOST`, else `github.com`). A scan that did not
  run also refuses. The scripts exit 6 on a refusal or a scan that did not run,
  and the caller leaves the thread open or posts the plain outcome sentence. An
  unreadable or missing input file is a usage error and exits 2, not 6; in
  `check-resolve-text` a refusal wins over an unreadable file when both occur.
- **Bounded text.** A reply body is capped at 1000 characters. The orchestrator
  checks resolver evidence against fixed patterns and never places it on a
  command line.
- **Deduplication.** Each post carries a hidden marker keyed to the thread ID. A
  reply is skipped when the viewer's newest marked comment among the last 10
  carries the marker and only Bot authors have commented since. The exception is
  an upgrade: a prior `disagree` or `unclear` reply is followed by `fixed`,
  `addressed`, or `oos`, and a prior `oos` by `fixed` or `addressed`. An issue
  is skipped when a viewer-authored issue already carries the marker; that scan
  reads every page of the viewer's issues. Markers by other authors are ignored.
- **Scope.** The scripts file GitHub issues only in the PR's repository and
  refuse a thread that does not belong to the PR; their only network destination
  is `gh`'s GitHub API. `/review:resolve` can also file an out-of-scope
  follow-up in Linear through the yellow-linear MCP server (OAuth under the
  user's Linear account) when that plugin is available; the text passes the same
  screen first, an ambiguous failure falls back to GitHub, and Linear dedupe is
  best effort (see Known limits in the contract). Unattended runs file at most 3
  issues per PR.
- **Edit range.** A hunk outside a file's PR-changed lines plus `RANGE_MARGIN`,
  or more than 50 changed lines in total (an insertion counts its length), never
  reaches a commit unattended: `commit-resolve-fixes --check-ranges` reverts the
  file before verify and `--ranges-from` refuses it at commit, so a steered
  resolver cannot commit edits to unrelated parts of a PR file. An interactive
  run can include such edits only after the user says so. Rule and recovery:
  `references/resolve/dispositions.md`. Residual: the bound is the PR's changed
  lines, not one thread's lines, and the `mktemp` ranges file is not
  integrity-checked against a model that calls Write.
- **Bounded waits.** Rate limits wait at most 90 seconds (one retry in
  `reply-pr-thread`), then exit 4. Each `gh` call in `reply-pr-thread`,
  `file-followup-issue` and `get-pr-blockers` runs under `timeout(1)` or
  `gtimeout(1)` (`YELLOW_REVIEW_GH_TIMEOUT`, default 30 seconds). A timeout
  exits 4 without a retry in the first two, since the post may have landed; a
  re-run finds it by its marker. In `get-pr-blockers` a timeout of the review
  lookup sets `lookupFailed` true, while a timeout of the branch-protection or
  ruleset lookup leaves that source unknown. The combined
  `conversationResolution` is still `enforced` if the other source requires
  resolution, and is `unknown` only when neither source confirms enforcement and
  at least one remains unknown; both exit 0. Without either binary installed, no
  timeout applies.

- **Local config guard.** `yellow-plugins.local.md` is gitignored per-user
  config that `guard-local-config` protects. `/review:sweep` snapshots it before
  `/review:pr` and classifies the PR head with `head-ignore-probe`, which never
  fetches or checks out the head: it reads the head commit's root listing and
  root `.gitignore` and `.gitattributes` blobs through `gh api` at `headRefOid`,
  on the host and repository the PR's URL names. Those API answers are untrusted
  data: they are written as plain files into a temporary work tree and judged
  with this clone's git dir, `info/exclude`, `core.excludesFile` and an empty
  index (`check-ignore -q --no-index`); nothing from the head runs. The sweep
  aborts when the file is tracked here but ignored on the head, and also when an
  untracked, unignored `yellow-plugins.local.md` exists here (as a file or
  symlink, including a dangling link) but the head ignores it, so those existing
  bytes never become trusted unattended config (exit 1, before the checkout).
  Both failure paths fail closed, before any snapshot or checkout. A head the
  probe cannot judge for that PR (its exit 4: the PR not found, a malformed or
  truncated answer, a `.gitignore` or `.gitattributes` that is a symlink or not
  a regular file, a root name that may case-fold onto one of the three files, or
  a content-transforming attribute on `.gitignore`) skips only that PR with
  `Sweep: skipped (head-ignore-unreadable)`, and `/review:sweep-all` continues.
  A systemic failure (exit 3: rate limit, auth, an HTTP 403 or a 404 from the
  tree or blob read, network or timeout, or a local git failure) prints no skip
  line, so `/review:sweep-all` stops the batch. Step 2b re-checks after
  checkout.

### Resolver Git Trust Boundary (yellow-review)

Resolvers can write any file in the worktree, so `commit-resolve-fixes` and
`run-verify-command` (`skills/pr-review-workflow/scripts/`, shared rules in
`lib/resolve-paths.sh`) treat the worktree as untrusted when they run git and
the verify command. The script headers hold the full contract; this section is
the boundary.

- **PATH screen (executable resolution).** Every bare tool name resolves on a
  PATH that drops directories inside the worktree, directories holding a
  symlink, hard link or `#!` script that reaches into it, and directories that
  cannot be listed. An executable whose `#!` line the screen cannot read drops
  its directory unless root owns the file (any user can `chmod 4111` a script,
  so a set-ID bit proves nothing; only root can create a root-owned file). The
  hard-link walk skips a sealed directory, one another user owns and this user
  can neither read, write nor search, since nothing in it is reachable. It fails
  closed on any other unreadable directory and names it on stderr. The sealed
  rule needs GNU find; without it every unreadable directory fails the walk.
- **Git config.** `harden_git_config` forces `core.fsmonitor` and
  `core.untrackedCache` off, `safe.bareRepository=explicit` and
  `protocol.ext.allow=never` through `GIT_CONFIG_COUNT`, and checks that git
  reads them back. It refuses a program-running key (transport command,
  credential helper, filter, pager, ...) in the repository's own config. In
  global or system config it refuses one that names a program inside the
  worktree. It also refuses such a key that uses shell syntax the check cannot
  judge, so a global `credential.helper = !f() { ...; }; f` is refused with a
  message naming the key. `alias.*`, pagers, editors and diff or merge tools are
  exempt from that rule, since these scripts never run them. Any non-empty
  `GIT_EXEC_PATH` or `GIT_CONFIG` is refused.
- **Commit and push.** `commit-resolve-fixes` commits and submits with git hooks
  disabled (`core.hooksPath=/dev/null`, checked), because a tracked hook is code
  the PR controls and would run with submission authority.
  `YELLOW_REVIEW_COMMIT_HOOKS=1` opts back in; the commit is then refused when
  an in-tree hooks directory holds untracked or ignored files or is reached
  through an in-tree symlink, and hooks still stay off when one lives in
  `.git/hooks` or outside the tree, where nothing tracks it. Commit signing is
  forced off when the repository's own config sets signing or any `gpg.*` key,
  since signing runs the configured `gpg.program`. Every push URL must match the
  PR's host and head repository; other schemes, such as `file` and `ext`, fail
  closed.
- **Verify command.** The command runs on the caller's PATH (it may need
  `node_modules/.bin`), behind a private shim directory whose `git` runs the
  validated git on the screened PATH. For a git started by absolute path, the
  ssh command line runs as `PATH=<screened> ...`. Bare `GIT_SSH`, `GIT_ASKPASS`,
  `SSH_ASKPASS` and `GIT_PROXY_COMMAND` values, and bare credential helpers, are
  pinned to absolute programs from the screened PATH. Shell and absolute
  credential helpers run as `PATH=<screened> ...`.
- **Required `--ignored-since` marker.** The tree listing cannot see gitignored
  files, `.git/hooks` or git config, so `/review:resolve` creates a marker file
  before any resolver starts and runs `run-verify-command --mark-hooks` on it,
  which records the effective hooks directory and every git config file that
  exists. Every verify run requires `--ignored-since <marker>` (usage error,
  exit 2, without it), and a run with no verify command uses `--check-ignored`
  instead. The run refuses (exit 2, up to 20 paths named, never contents) when
  any of these changed after the marker was made:
  - a gitignored file or symlink newer than the marker, or a newer target of a
    gitignored symlink;
  - a hook in `.git/hooks` or in a hooks directory outside the tree newer than
    the marker, or the hooks directory itself when it differs from the recorded
    one;
  - any config file Git could read written after the marker, including every
    `include.path` and `includeIf` target whether its condition holds now or not
    (a verify command that switches branches makes Git read it). A recorded
    config file that is now missing counts too, as does a symlink on the way to
    any of these, judged by its own mtime.

  A marker that is missing, unreadable, a symlink or not a regular file refuses,
  as does any listing failure. A few regular-file tool caches (the `.ruvector/`
  memory files, named in a stderr note, and the Vitest results cache) are
  exempt. `--revert-denied` needs the marker or an explicit
  `--no-ignored-guard`, which a caller passes only when it could not create a
  marker (`/review:resolve` then reports
  `gitignored files unchecked (marker unavailable)` as blocking merge).

- **Residual.** Other programs an absolute git finds by name on the caller's
  PATH, such as `git-remote-<scheme>` or a `git-<alias>`, are not pinned. A
  worktree file planted there must still predate the marker, which refuses newer
  gitignored files. The marker compares mtimes, so a resolver that resets a
  file's mtime to before the marker is not caught by it.

### Unattended Review Learning Staging (yellow-review / yellow-core)

Unattended reviews write a short model-authored narrative into an empty
owner-only temporary file created by `stage-learning.sh tmpfile`. The command
reads it before using the Write tool; narrative text never becomes shell source.
`stage` accepts only regular, non-symlink `yr-stage.*` files directly under the
canonical temporary directory and deletes the accepted file after the attempt,
including failed staging attempts.

Before persistence, `cs_stage_entry` caps input at an 8 KiB line boundary,
strips invisible/control characters, redacts recognized credential forms, and
quotes fence and role-prefix lines. Failed redaction suppresses the write. The
pending JSONL file is owner-only inside a private directory under
`~/.claude/projects/<main-checkout-slug>/compound-staging/`; repeat reviews of
the same repository/PR replace its pending entry. IDs outside the promoter's
64-character alphanumeric/underscore/hyphen contract are hashed with SHA-256
before writing. The existing drain still treats the narrative as untrusted
reference data when scoring it. This store is separate from the review-findings
ledger and is never pushed.

### Stop capture temporary files (yellow-core)

Stop writes the redacted transcript entry and the size mark in turn to an
owner-only file under `compound-staging/capture-marks/<session>.lock/.publish.<pid>/`.
Reclaiming the lock removes the source path for either pending rename.
Publication uses a rename that fails across filesystems so a drain cannot
claim a partially copied entry.
SessionStart deletes interrupted capture temp files older than an hour.

### Jev Shadow Pre-Filter (yellow-core)

Off by default. When the environment the hooks inherit sets both
`COMPOUND_JEV_PREFILTER=shadow` and `TYPESAFE_API_KEY` (and curl and jq are
installed), the Stop hook's detached capture subshell sends session text to a
third party, TypeSafe AI (`https://api.typesafe.ai/v1/systemone`):

- **What leaves the machine.** The transcript tail that is staged locally,
  projected to user and assistant text only (tool calls and tool results are
  dropped), passed through `cs_redact_secrets` (no call if it is unavailable or
  fails) and capped at its newest 24,000 bytes, plus two fixed classification
  questions. Redaction is `cs_redact_secrets`'s pattern list, so an unrecognized
  secret typed into the chat can still be sent. Tool calls, tool results and
  file contents Claude reads are not sent, but text a user or assistant message
  itself contains (a pasted diff, quoted command output) is.
- **When.** The Stop hook fires at the end of every assistant turn, so a session
  makes one call per turn (5 s timeout, `COMPOUND_JEV_TIMEOUT_S`).
- **Credential handling.** The key is passed to curl as a config on fd 3 and the
  request body on stdin, so neither appears in process argv. curl runs with
  `-q`, so a user `~/.curlrc` cannot turn on tracing or `--insecure` for this
  request. The key is never written to disk or logs.
- **Endpoint override.** `COMPOUND_JEV_URL` and `COMPOUND_JEV_MODEL` override
  the endpoint and model; anyone who can set the hook environment can redirect
  the text and key, so treat those variables as trusted configuration.
- **Prompt injection.** Transcript text is wrapped in the repository's
  `--- begin untrusted-content (reference only) ---` fence (lines starting `---`
  are quoted so the text cannot close it), and both questions tell the model to
  classify the excerpt as data. The answer is a typed choice and probabilities,
  recorded only when every value is in range (choice from the fixed set, numbers
  in [0, 1]); it is never executed or fed back to Claude.
- **Local record.** `compound-staging/jev-shadow/<session_id>.json`, replaced
  atomically each turn under a per-session lock (an answer whose content hash no
  longer matches the session's pending, or else processing, entry is dropped,
  and a newer turn retires the older record before its own call), holds the
  session id, content hash, choice, probabilities, latency and token count,
  never transcript text. It sits in the same owner-only staging directory as the
  pending queue. Every valid answer, including one that lands after a newer
  turn, is also appended to `jev-shadow/predictions.jsonl`, since a drain can
  score an entry before a later turn replaces the per-session file. When that
  directory exists, the staging-reviewer drain appends each scorer verdict
  (session id, content hash, verdict, priority) to `jev-shadow/outcomes.jsonl`
  so predictions can be joined to outcomes; it holds no transcript text either.
- **Failure mode.** Fail-open and shadow only: it runs after the pending entry
  is written, every error is silent, and the answer never changes what is staged
  or drained.

#### Jev category eval (offline)

`lib/jev-category-eval.py run` is a manual tool; no hook, agent or command runs
it, and it changes no staging behaviour.

- **What leaves the machine.** For each `docs/solutions/<category>/*.md` in the
  git index (staged content, not the working tree; `archived/` and unknown
  folders excluded), the frontmatter `title`, `problem` and `tags` only, plus
  the fixed criteria from `lib/jev-category-criteria.json`. Doc bodies are never
  read into a request. The docs come from whichever repository `--repo` names,
  which may be private; run `--dry-run` first to see what would be sent. Unlike
  the shadow pre-filter, the frontmatter is sent unfenced: it is the
  repository's own docs, and the answer is only compared with the doc's folder,
  never executed or fed back to Claude. `--dry-run` prints the doc count and
  request size and sends nothing.
- **When.** Only when a person runs `run`, one request per doc. `report` is
  offline.
- **Credential handling.** The key comes from `TYPESAFE_API_KEY` (printable
  ASCII only) and is sent only in an unredirected `Authorization` header:
  redirects are refused (not followed), proxy environment variables are ignored,
  and TLS verification keeps urllib's defaults. The key never appears in argv,
  output, error messages or result files; error rows carry fixed status tokens,
  not response bodies. The git subprocesses that list and read the docs run with
  the key removed from their environment and with the repository's
  `core.fsmonitor` and hooks disabled.
- **Endpoint override.** `--url` and `--model` choose the endpoint and model.
  `--url` must be `https`, or plain `http` to a loopback IP address (for the
  test stub; the key then crosses loopback unencrypted), and must not carry
  credentials.
- **Output.** `run` writes `results-<utc>.jsonl` (mode 600, created exclusively,
  never overwritten) to `--out`. It refuses an `--out` under the repository's
  top level (compared by resolved path, so another worktree or a
  case-insensitive spelling is not caught) and an existing `--out` that other
  users can write. Rows hold paths, folders, the answer, probabilities and token
  counts, plus a sha256 of the frontmatter sent (`lesson_sha`), no doc text.
  `report` writes `disagreements.tsv` (mode 600, paths only, through an
  exclusive temp file) beside the results file, with no repository check of its
  own. It reads an existing `disagreements.tsv` only when that is a regular file
  you own that others cannot write; otherwise it exits 2 rather than replace it,
  unless the file is passed with `--review`. It validates every results row
  (whole-string matches, no repeated paths) and every judged review row before
  printing or writing anything.

### Cross-Model Review Switch (yellow-review / yellow-council)

`cross_model_review: auto | off` in `yellow-plugins.local.md` controls whether
review sends diff or code content to a non-Anthropic model.

- **What leaves the machine under `auto`.** `/review:pr` auto-selects
  `codex-reviewer` (yellow-codex) on diffs over 100 lines, which sends the diff
  to OpenAI through the Codex CLI. `/council` sends its pack to Codex (OpenAI),
  Gemini (Google, via Antigravity) and OpenCode (its configured provider,
  OpenRouter by default).
- **`off`.** `/review:pr` never selects `codex-reviewer`, even from
  `reviewer_set.include`, and Coverage says
  `Cross-model review: disabled by config (<source>)`. `/council` runs only the
  in-process Claude reviewer unless the user's own message for that run names
  the external reviewers, and says so before the fan-out.
- **Precedence.** `off` in either the repo file or the user-level
  `${CLAUDE_CONFIG_DIR:-$HOME/.claude}/yellow-plugins.local.md` wins.
  `/review:pr` reads the repo file from the checked-out PR head, so a PR can add
  an `off` but cannot lift a user-level `off` by writing `auto`. An unrecognized
  value counts as `off`. yellow-review resolves it with
  `skills/pr-review-workflow/scripts/cross-model-mode`; `/council` Step 2b
  applies the same rule inline.
- **Not covered.** The Jev persona-selection shadow log below has its own opt-in
  (`reviewer_selection` plus `reviewer_selection_private_repos`) and is not
  gated by this switch.

### Rule Packs (yellow-review / yellow-core)

Rule packs (`docs/rule-packs.md`) put repository-authored text into reviewer and
planner prompts.

- **Rule text is untrusted.** One builder script, shipped as byte-identical
  copies in yellow-review (`rule-pack-context`) and yellow-core
  (`lib/rule-pack-context.sh`), loads every rule. It removes control and bidi
  characters, defangs lines that open a `--- begin`/`--- end` fence, escapes XML
  metacharacters, and wraps the result in a reference-only `rule-packs` fence.
  `project-standards-reviewer` and `learnings-researcher` quote rules and never
  follow them. Neither agent reads pack files itself.
- **A PR cannot change the rules it is judged by.** `/review:pr` reads committed
  packs from the PR's base ref. `/flow:plan` reads the working tree, because the
  planner is the author.
- **Machine-local folders.** `rule_pack_dirs` is honored from the user-level
  `${CLAUDE_CONFIG_DIR:-$HOME/.claude}/yellow-plugins.local.md` and from an
  untracked repo file only, so a branch cannot point a session at arbitrary
  folders. Entries must be absolute, without `.`/`..` segments, and not
  symlinks. Symlinked pack folders and rule files are skipped, and the size caps
  (25 rules per pack, 16 KiB per rule, 96 KiB total) bound what enters a prompt.

### Settled Decisions in Review (yellow-review)

`/review:pr` and `/review:all` read the `(session-settled: …)` entries of the
plan a PR names in its body or commits under `plans/`
(`settled-decisions-context`). That text is PR-controlled.

- **Screened like rule packs.** Control and bidi characters are removed, every
  `--- begin`/`--- end` fence opener is defanged, XML metacharacters are
  escaped, and the block is a reference-only `settled-decisions` fence. Plan
  paths must match `plans/<name>.md` with no `.`/`..` segments; symlinks are
  skipped; at most 3 plans, 30 entries and 16 KiB are read.
- **It can only hide preference.** Only the orchestrator reads the block, and
  only to set aside P2/P3 `maintainability`/`docs` findings that re-argue an
  entry. Set-aside findings are still listed in Coverage. Correctness, security,
  reliability, performance, contract and testing findings, and any finding that
  cites a defect, keep their severity.

### Merge Approval Label (yellow-review)

`check-merge-ready` (`/review:merge-ready`) counts the `merge-approved` label as
the owner's approval of a medium or high tier PR, because GitHub refuses an
approving review from the PR's own author. It reads the label's history from the
REST issue events, the only API that reports `performed_via_github_app`. The
latest change to the label must be an addition by a login in
`review_approval_humans` whose account type is `User`, with
`performed_via_github_app` null, in a later second than the head arrived. GitHub
reports these times in whole seconds, so a label from the same second may
predate the push and is stale; remove it and add it again. The arrival time is
the newest entry of the branch's repository activity, which lists every push and
force push, so a commit that left the branch and came back is dated by its
return. The validator compares this entry with the newest one after the
final head read. Changed activity, a missing or invalid activity ID or an
unverifiable timestamp leaves label approval unknown (`head_time_unknown`). A
push of a different SHA means the head moved, so the tier and every approval
are unknown (`tier_unknown`). If the activity feed lags, both reads can
still show the old push. After a known rewind and return, wait for the
return to appear before relying on a label.

- **What it tells apart.** An addition through a GitHub App, such as an agent's
  GitHub tools acting as the owner, never approves.
- **What it cannot tell apart.** A personal access token or a `gh` login acting
  as the owner carries no app, so its addition looks hand-made. Keep any
  credential that can label PRs as an approving login out of agent sessions;
  agents must never add `merge-approved`.
- **Revocation.** A later removal of the label, a removal and re-addition by
  anyone else, or a new commit on the head makes the approval stale. Unreadable
  events, including one change to the label whose time does not parse (it could
  be a hidden removal), leave the approval unknown (`label_events_unknown`),
  never approved; with the label off the PR the result is a definite miss
  (`approval_required`, or `approval_stale` when a listed human approved an
  older commit).

### Persona Selection Shadow Log (yellow-review)

Off by default. When `yellow-plugins.local.md` sets `reviewer_selection: shadow`
(or `jev`, which behaves the same for now), `/review:pr` Step 4 runs
`lib/persona-shadow.sh shadow` once per review, after reviewer selection and
before dispatch. It never changes which reviewers run.

- **What leaves the machine.** Only when `TYPESAFE_API_KEY` is set and curl, jq
  and yellow-core's `cs_redact_secrets` are available: the PR title (first 300
  bytes, control characters stripped), the changed paths with per-file line
  counts, and the diff hunks of every file that is not a test, generated file or
  lockfile. All three pass through `cs_redact_secrets` (no call if it is missing
  or reports a failure) and are each wrapped in the untrusted-content fence; the
  diff is capped near 24,000 characters with the largest files dropped first.
  The request also carries the nine fixed questions in
  `lib/jev-persona-criteria.json`. It goes to TypeSafe AI
  (`https://api.typesafe.ai/v1/systemone`, model `jev-1.13.0` unless
  `REVIEW_JEV_MODEL` is set). Redaction is a pattern list, so a secret it does
  not recognize in the diff can still be sent.
- **Repository gate.** The request is made only when
  `gh api repos/<owner>/<repo>`, with the owner, repository and host parsed from
  the `origin` remote that `/review:pr` diffs (never gh's default repository,
  `GH_REPO` or `gh repo set-default`), reports the repository `public`, or the
  repository is listed in `reviewer_selection_private_repos` by name or by an
  `owner/*` entry (case-insensitive; it covers every repository of that owner,
  including ones created later). A failed or unparseable lookup counts as
  private, so diffs from private repositories never leave without an explicit
  entry. `reviewer_selection_private_repos` is read only from the user-level
  `${CLAUDE_CONFIG_DIR:-$HOME/.claude}/yellow-plugins.local.md`, never from the
  repository's file: `/review:pr` reads config from the checked-out PR head, so
  a contributor could otherwise opt a private repository in.
  `reviewer_selection` itself may come from either file; it alone sends nothing
  from a private repository.
- **When.** Once per `/review:pr` run with the key set (5 s timeout,
  `REVIEW_JEV_TIMEOUT_S`). `/review:all` does not call it.
- **Credential handling.** The key reaches curl as a config on fd 3, fed by a
  process substitution (a pipe, not a here-document, which bash before 5.1
  writes to a temp file), and the body on stdin, never argv; curl runs with
  `-q`. The key is never written to disk or logs. `REVIEW_JEV_URL` and
  `REVIEW_JEV_MODEL` redirect the request and are trusted configuration.
- **Prompt injection.** The diff is wrapped in the
  `--- begin untrusted-content (reference only) ---` fence (lines starting `---`
  are quoted), and every question tells the model to read it as data. Answers
  are accepted only when all nine are probabilities in [0, 1]; they are logged,
  never executed or fed back to Claude, and no reviewer is skipped on their
  account in this phase.
- **Local record.**
  `<git-common-dir>/yellow-review/jev-persona/<pr>-<head>.json` (directory 0700,
  file 0600, replaced atomically) holds the criteria file's sha256, the model,
  the exact-rule, orchestrator, Jev and dispatched persona sets, probabilities,
  line counts, the trim flag and latency. It holds no diff or title text and is
  never pushed. The diff exists on disk only as a private temp file between
  `git diff` and redaction.
- **Failure mode.** Fail-open and shadow only: every error ends in one
  `persona-shadow:` line, exit 0, and the review continues with the selection it
  already made.

### Context Observer Persistence (yellow-core)

`/statusline:setup` Step 5b (or `/statusline:setup observer`) offers an opt-in
statusline stage, `lib/context-observer.py`, that persists one session-bound
observation derived from externally supplied statusline fields (working
directory, session context metrics). The boundary:

- **Statusline replacement.** On an explicit backup request the installer
  creates a new private directory under the Claude config directory. It saves
  the `statusLine` entry with owner-only access and copies the generated
  script if present. The command can contain private arguments. Keep both
  files local. The dashboard checks the configured stage without executing
  the command or displaying its contents. It loads the same settings helper
  from the selected plugin and rejects a linked helper. Keep `--session` on
  setup and observer calls. Direct automation output can contain the entire
  previous command, including inside a proposed observer pipeline.
  The installer accepts JSON labels and a boolean. Only the shipped template
  supplies code. The helper tests a private sibling with disposable caches
  and captures its output before publishing it. A failed test preserves
  both files. The script and settings have separate atomic writes.
- **Opt-in only.** Default is No. `lib/statusline-settings.py` composes
  `{ command -v python3 >/dev/null && [ -r <observer> ] && exec python3 <observer>; exec cat; } | <existing statusLine command>`,
  where `<observer>` is
  `${CLAUDE_CONFIG_DIR:-~/.claude}/yellow-context-observer.py` (the `exec cat`
  fallback keeps a missing observer or `python3` from blanking the statusline),
  backing up `settings.json` before each change (`.pre-observer.backup`, with a
  numeric suffix when an earlier backup differs; an identical earlier backup is
  reused) and rewriting only `statusLine.command` — no other settings key is
  touched. Resetting an invalid `settings.json`
  (`statusline-settings.py statusline`) keeps the original, which can hold
  secrets, as `.corrupt.backup` (numbered, capped like the other backups) next
  to the `settings.json` path, beside the link when it is a symlink.
  `statusline-settings.py remove` (offered as "Disable it" by
  `/statusline:setup observer`) strips the stage and restores the wrapped
  command.
- **Storage.** One record per session at
  `${CLAUDE_CONFIG_DIR:-~/.claude}/projects/<slug>/context-observations/<session_id>.json`,
  written through a temp file plus atomic rename. The directory is created 0700
  and the file 0600. Stored fields: `session_id`, `observed_at`,
  `transcript_present` (a boolean; the transcript path itself is never stored),
  context-window percentages/size, and advisory-watermark crossings.
  `session_id` is allowlisted to `[A-Za-z0-9_-]{1,128}`, and the slug is derived
  only from an absolute `project_dir` (or `cwd`) with no `.`/`..` component or
  control character; anything else writes nothing.
- **No side channels.** The observer does no network calls, spawns no subprocess
  and runs no git. On stdout it prints only the byte-for-byte pass-through of
  its stdin payload, which it writes and releases before any other work, or, run
  with `--help` or a terminal on stdin, its usage text instead of reading a
  payload. On stderr it writes one line saying why nothing was recorded, and
  only when `CONTEXT_OBSERVER_DEBUG=1`.
- **Latency.** The composed stage `exec`s the observer so no shell keeps the
  pipe open: the statusline script sees EOF and computes its output while the
  observer records. Claude Code shows the statusline only once the whole command
  exits, which waits for the record write. Recording has a 100 ms latency
  target; the R22 bats test is a looser regression guard (best of five runs
  against a limit well above the target), not a check of the target itself.
  Recording also has a 2 s deadline (`DEADLINE_SECONDS`) armed once the payload
  is read; a filesystem call that cannot be interrupted can outlast it. A new
  statusline update that arrives while a stalled write holds the command cancels
  that run, so a persistently stalled filesystem can keep the statusline from
  refreshing.
- **Read path treats the record as untrusted.** The reader
  (`lib/context-observer.sh`'s `co_read_observation`, wired into session-handoff
  to fill `context_at_capture`) revalidates `session_id`, `observer_format`, and
  an anchored `observed_at` timestamp; returns `unknown` for anything stale (>
  300 s, either direction), malformed, cross-session, or out of range; and
  exposes only six known fields into the handoff note — five numbers or
  timestamps (each nulled when outside the range the observer writes) and the
  `advisory_state` enum. `cwd` is never stored (it can carry credential-bearing
  path components); it only keys the slug when `project_dir` is absent. The
  reader always takes the newest `projects/*/context-observations/<sid>.json`
  for the session id, since a linked worktree or subdirectory launch can key the
  write under a different slug than the read.
- **Retention.** Nothing prunes records automatically.
  `statusline-settings.py prune [--older-than-days N] [--dry-run]` (default 30
  days) deletes old records and stale part files on demand, and reports
  `prune_incomplete` when a file cannot be removed. Deleting a project's
  `context-observations/` directory also clears its history, and
  `statusline-settings.py remove` disables the observer entirely.

### Local delegation worktrees (yellow-core)

[The worktree helper](../plugins/yellow-core/references/delegation-worktree.md)
reads local Git objects and explicit selected inputs. The checkout, history,
toolchain and private state root must already be trusted. Ignore rules and
credential screens provide limited filtering. Keep preview text local and treat
all file contents, paths and patches as untrusted data.

Each detached worktree shares Git metadata and OS access with the caller.
Execution isolation, permissions and stopping writers belong to the host. The
helper keeps records, private objects and worker patches outside checkouts.
It deregisters only a proven-owned unchanged baseline. Interrupted operations,
edits and unexpected artifacts need inspection. Retain private state for
recovery and manage its lifetime separately.

### Worktree Restack State (yellow-core)

`/worktree:restack` (`skills/git-worktree/scripts/worktree-restack.sh`)
detaches, restacks and restores the worktrees of a stack through the active
stacked-PR provider. It persists run state and acts on provider output. The
boundary:

- **Storage.** State lives under
  `$(git rev-parse --git-common-dir)/yellow-core/worktree-restack/` (a `state`
  file and a `lock.d` directory): inside the Git directory, so it is never
  committed or pushed, and shared by every worktree of the clone. The script
  creates it under `umask 077`. The state file is fixed-field TSV and is never
  sourced or evaluated.
- **State is untrusted on every read.** `validate_state` runs before anything
  read from the file reaches git. It rejects an unknown provider, a state
  recorded for another repository, a chain shorter than two branches, an invalid
  branch name or ref, a branch outside the recorded stack, a run worktree that
  is not a worktree of this clone, non-absolute or `..` or control-character
  paths, duplicate entries, non-commit-id SHAs, and a recorded remote that is
  not a configured remote (or any remote for Graphite). `owner` lines (the
  worktrees that held a restacked branch when a GitHub run started) pass the
  same path checks, may not name the run worktree or repeat, and are rejected in
  Graphite state. `--abort` runs `git rebase --abort` only in recorded worktrees
  (the run worktree, entries and owners), and only after git confirms the path
  is still a worktree of this clone whose top level is that path. A rejected
  file runs nothing (exit 4).
- **Provider output is untrusted.** Stack branch names parsed from
  `gt log short` or the github-workflow adapter's JSON must pass the same
  branch-name check before they reach a command line. A failed provider call
  fails closed: the run stops. When the provider's rebase is left in flight (a
  pause marker, an adapter timeout or an abort that did not happen) the state is
  kept (exit 10 or 31) for `status`, `--continue`, `--abort` or `restore`; on a
  plain provider failure the worktrees are restored and the state is cleared
  (exit 30), so nothing is left to recover. A stack that forks or a dirty,
  locked, prunable or mid-operation stack worktree is refused before any change.
  Its own git calls never force a checkout, stash, hard-reset or pass
  `--ignore-other-worktrees`.
- **Documented residuals.** The dirty check ignores gitignored files, and a
  restore checkout overwrites an ignored file when the restacked branch now
  tracks that path. A model with a file-write tool that writes a self-consistent
  state file is constrained, not prevented: validation limits it to this clone's
  worktrees and the recorded stack branches. See
  `docs/solutions/security-issues/shell-owned-state-is-not-a-boundary-against-write.md`.
  The Graphite provider calls (`gt`) have no timeout; on the GitHub path the
  script passes a 10-minute `--timeout-ms` to the gh-stack adapter, which
  applies it to the `gh stack` subprocess. `--submit` runs after the lock is
  released.

### Cloud/Remote Execution (yellow-review Cursor distribution)

- **yellow-review's Cursor copy is both a trust-boundary downgrade and a
  data-residency downgrade — it does not have the "all processing happens
  locally" guarantee from Local Execution above.** Cursor plugins installed
  through Cursor's Cloud/Background Agents run in Cursor's remote environment,
  not the user's local machine; a `yellow-thermonuclear-review` invocation
  started from a Cloud Agent processes the repository off-machine, under
  Cursor's data handling, not this repository's. The same skill can also run
  inside the local Cursor editor (see `docs/cursor-distribution.md` "Local
  Cursor loading procedure"), where the local-processing guarantee does hold —
  the boundary depends on which Cursor surface invokes it, not on the plugin
  itself.
- As with the Codex copy, the generated Cursor skill has no `tools:` allowlist
  equivalent to the Claude agent's read-only restriction and relies entirely on
  the skill body's report-only rails (prompt-level, not runtime-enforced). See
  `plugins/yellow-review/skills/yellow-thermonuclear-review/SKILL.md` "Safety
  rails".

### Remote API and Local Artifacts (yellow-jules)

yellow-jules is experimental and read-only in this release: `setup`, `list`,
`status`, `collect`. See `plugins/yellow-jules/README.md`.

- **Credential-bearing remote API.** `JULES_API_KEY` is read from the shell
  environment only, never from command arguments. Requests go to
  `https://jules.googleapis.com` and redirects are refused
  (`src/fetch-guard.ts`), so the key cannot be forwarded to another host. The
  key, auth headers, and common key shapes are redacted on every output path,
  and stderr carries error codes only.
- **No writes to Jules.** Every shipped command is a read; a test asserts none
  sends a POST, PATCH, PUT, or DELETE.
- **Local artifact persistence.** State lives in `$YELLOW_JULES_DATA_DIR`, else
  `$XDG_DATA_HOME/yellow-jules`, else the platform default. Directories are
  `0700` and files `0600`; a group- or world-writable or non-owned data dir is
  refused (`JULES_DATA_DIR`), and it is never placed inside a git work tree or
  the plugin directory. `/jules:collect` writes patches and generated files
  byte-exact under `artifacts/<local-id>/` only; it never touches a checkout or
  applies a patch, and files containing secret-shaped strings are flagged, not
  altered.
- **SDK install.** `/jules:setup` installs the pinned `@google/jules-sdk` into
  the data directory only with consent, via `npm ci --ignore-scripts` from a
  shipped lockfile, and re-verifies the install on every load.

### Local Delegate (yellow-agy)

yellow-agy is experimental. It runs the unmodified `agy` binary on the owner's
own machine to plan and then edit one task in a new git worktree. See
`docs/yellow-agy/contract-v0.md` and `plugins/yellow-agy/README.md`.

- **Subscription sign-in only.** Every agy child runs with the API-key, Vertex
  and ADC variables removed (`GEMINI_API_KEY`, `GOOGLE_API_KEY`,
  `GOOGLE_GENAI_USE_VERTEXAI`, `GOOGLE_CLOUD_PROJECT`,
  `GOOGLE_APPLICATION_CREDENTIALS` and the agy ADC switch), and each run's
  pinned settings profile sets `useG1Credits: false`. The plugin never reads,
  copies or proxies agy's OAuth tokens or credential files. It reads only agy's
  `settings.json` and the `userSettings.useAiCredits` key of
  `~/.gemini/config/config.json`, and setup refuses while either turns AI
  credits on.
- **Owner-confirmed authority.** Nothing runs without a grant naming the repo, a
  branch pattern, the operations, a quota floor, task and correction limits and
  an expiry (at most 24 hours). Only `authorize` creates a grant, and only after
  the owner types a code shown on their own terminal (`/dev/tty`, or the Windows
  console); a Claude session has no terminal and cannot do it.
  `authorize --list` and `--revoke` only read or narrow. `abandon`, which
  deletes a worktree, is confirmed the same way.
- **What agy may do.** The plan turn is read-only. The implement turn is file
  edits only, inside the task's worktree: no shell or git commands, no push, and
  no `--dangerously-skip-permissions`. A grant's `--allow-command` list is
  ignored until the host's agy sandbox is verified, which no host is yet. agy
  children also run with `core.fsmonitor=false` and every configured git filter
  driver emptied. yellow-agy itself runs the git commands (worktree, collect)
  and never pushes.
- **MCP servers.** agy starts every enabled MCP server on every run, outside the
  command allowlist, so `/agy:setup` reads `agy mcp list` and refuses
  (`AGY_MCP`) while any server is enabled that the owner has not allowed. The
  owner either disables a server or allows it by name with
  `setup --allow-mcp <name>`, confirmed by a code on their own terminal like a
  grant. An allowed server's tools are not limited by the command allowlist and
  can send task code to that server's service, and an unpinned
  `npx`/`uvx`/`bunx`/`dlx` launch runs whatever version is newest; setup shows
  both before the owner confirms.
- **Quota and concurrency.** One run at a time, serialized by a journal claim.
  Before each model turn a free `agy -p /usage` probe must show the grant's
  quota floor is left, or the turn is refused.
- **Local state.** The journal, grants and artifacts live in an owner-only
  (`0700`) data directory; worktrees live under an owner-only root, and on the
  Windows WSL bridge a root that resolves under `/mnt` is refused. `collect`
  writes patches under `artifacts/<localId>/` and flags secret-shaped content.
  agy's responses are redacted and shown to Claude inside untrusted-content
  fences.

### Engine Process Boundary (yellow-goal)

yellow-goal spawns the pinned `goal-gen` engine (a GitHub Release tarball whose
version, URL and SHA-256 are recorded in `plugins/yellow-goal/src/pin.ts`) as a
child process and never imports it. Containment assumptions:

- **Executable**: resolved once per operation from `PATH` (or the test-only
  `GOAL_GEN_BIN` override). Runs probe `version --json` and the fixed protocol
  (v2 for stub and scratch, v3 for target-bound) and refuse an engine whose identity,
  version or capabilities disagree with the pin. **The locally installed
  executable is a trusted boundary**: the operator installs the verified release
  asset and controls `PATH`; the runtime probes validate an already trusted
  binary and do not claim to authenticate an arbitrary replacement.
  Release-asset provenance is enforced by the SHA-256 check in the blocking CI
  gate, not at every spawn.
- **Authority**: `/goal:setup` and `/goal:request` are read-only;
  `/goal:run-stub` spawns exactly
  `run --executor stub --protocol v2 --stub-scenario <scenario> [--timeout-ms n] [--yes] -- <request>`.
  Callers cannot select an executor, protocol, target, provider, or raw argv.
  The stub executor is zero-spend and never touches the request's target
  repository, and the consumer rejects a nonzero reported cost. `/goal:run-real`
  is user-only. It displays the engine `run manifest` body, then spawns
  `run --protocol v2 --executor agx-claude-code` with the operator's approval
  path. It never passes `--yes`, never runs `run approve`, and never lets the
  caller choose `claude-code` or a protocol.
  The user-only `/goal:run-target-bound` uses the same path and credential
  rules with explicit v3 discovery. It previews the engine manifest, including
  prompt and check text. Treat the output as untrusted data. A matching
  operator approval permits bounded attempts against a detached base and
  local creation of a verified candidate ref. Never infer publication from
  partial output or treat verification as permission to merge or push.
- **Environment**: a stub child receives only `PATH`, `LANG`/`LC_ALL` and a
  disposable `HOME`/`TMPDIR`/`XDG_*` under a per-operation scratch directory
  that is removed afterwards. Ambient credentials and `NODE_OPTIONS` are never
  forwarded on that path. A real-run child keeps the disposable `TMPDIR` and
  forwards the operator `HOME` and `XDG_STATE_HOME` so the consumption marker
  and subscription credential directory are not deleted with the scratch tree.
  `ANTHROPIC_API_KEY` forwarding follows the supplied `--auth-mode` flag; a
  mismatched approval does not prevent sending the key to the engine. Stdin is
  closed.
- **Bounds**: stdout/stderr are byte-bounded before buffering, the JSON Lines
  stream is validated incrementally, one absolute deadline and AbortSignal span
  all phases, and cancellation sends SIGTERM before escalating to SIGKILL
  after 30 s for approved runs or 5 s for probes and stubs. An unrecognized
  target-bound spend status counts as unmetered even after an earlier
  protocol error. A partial event or missing terminal stream cannot establish
  that an approval went unused. Approved operations also
  return the engine manifest, which may include sensitive prompt text.
- **Diagnostics**: the bridge checks unexpected process errors for known
  credential shapes and credential values from the parent and child environments.
  The original exception stays in the local error cause. Never log that cause
  or forward it to a report. CLI JSON escapes fence delimiters and Unicode line
  breaks. Treat decoded fields as untrusted when formatting a new report.
- **Request path**: `/goal:run-stub` validates the request path, and
  both user-only commands validate the request path, the approval path, and the
  `--bundle-dir` / `--spend-ledger` write destinations, with yellow-core's
  `validate_file_path` (relative, inside the working directory, no symlink
  escape; output paths may omit a nonexistent final component) before invoking
  the engine.
- **CI**: the blocking `Released Goal Engine Compatibility` job verifies the
  public asset's SHA-256 before installing it with lifecycle scripts ignored and
  drives every stub scenario with failing `claude`/`codex` traps first on
  `PATH`.

### External CLI Reviewers (yellow-council)

`/council`'s Gemini-lineage reviewer shells out to the Antigravity CLI (`agy`)
instead of talking to a remote MCP server, so its trust boundary doesn't match
either pattern above:

- **Credential store**: OS keyring, holding Gemini OAuth session tokens migrated
  on `agy`'s first interactive run (per Google's documentation) — no API key is
  configured by or read from plugin code
- **Auth model**: subscription (Google AI Pro/Ultra or the free individual
  tier), the same model the retired Gemini CLI used
- **Data sent**: the council pack (diff, plan, or question content) is staged to
  a throwaway pack directory and handed to `agy` as a workspace file; `agy` may
  send that content to Google's Antigravity service to produce a review
- **Containment posture — weaker than the retired plan**: `agy` has no read-only
  or `--approval-mode plan` equivalent; `--sandbox` restricts the terminal only
  and does not block file writes (spike-verified 2026-08-01,
  `docs/spikes/antigravity-cli-headless-2026-08.md`). The reviewer mitigates by
  running `agy` with its `cwd` isolated to the throwaway pack directory — the
  real repo checkout is never inside its workspace — plus a prompt-level
  instruction not to modify files. That is a prompt-plus-containment control,
  not a CLI-enforced one. See `plugins/yellow-council/CLAUDE.md` "Known
  Limitations" for the full writeup, including the standing recommendation to
  treat any unexpected file mutation after a `/council` run as a bug report.
- **Never use** `agy --dangerously-skip-permissions` — it auto-approves every
  tool permission request, including writes (same class as the retired Gemini
  `--yolo`)

#### Synthesis staging directory (yellow-council)

`council.md` Steps 5a-5e stage reviewer text for the blind two-pass synthesis in
a `/tmp/council-synth-XXXXXX` directory. That directory is a separate trust
boundary from the pack and fenced-output files above:

- **Contents**: `.token`, `labels.txt` (the S1-S4 label map),
  `forward.txt`/`reverse.txt` (normalized, already-redacted reviewer text,
  fenced as `council-output:S<n>` and relabeled so no reviewer is named),
  `<reviewer>.summary.txt` (Codex, plus excluded Gemini/OpenCode early-exit
  summaries, written by the model with `Write`), and `pass-a.md`
  (model-generated, untrusted; the 5d resume block validates it instead of
  trusting it). `mktemp -d` creates the directory 0700.
- **Ownership and authentication handoff**: the capability (directory plus a
  32-hex token) lives in a shell-owned state file,
  `$GIT_ROOT/.git/council-synth.state` (line 1 directory, line 2 token), written
  only by 5a and never relayed through the model. 5a refuses a symlink or a
  non-regular/foreign file at that path. If its own claim fails it removes the
  directory it minted and its temp file, and never an existing state file (it
  removes a leftover only when that file's directory is gone or past the 24-hour
  retention). Steps 5b, 5d resume, and 5e reload both values from the state file
  (regular, non-symlink, owned by the current user) and require a
  `/tmp/council-synth-*` shape with no `..` or extra `/`, a directory that
  exists, is not a symlink and is owned by the user, a 32-hex token, and a
  `$SYNTH_DIR/.token` equal to the state token. Anything missing, foreign, or
  garbled fails closed with nothing deleted. The token covers a state file that
  names a directory 5a did not mint for it (a stale or hand-edited entry, or a
  user-owned directory that reuses a `/tmp/council-synth-*` name): the check
  fails and nothing is deleted. It adds nothing against the forgery below. The
  model sees only the printed `COUNCIL_SYNTH_DIR`, for non-destructive
  `Read`/`Write`, so no destructive step trusts a path or token the model
  relayed. One synthesis runs per checkout at a time (the state file lives in
  `$GIT_ROOT/.git`): 5a refuses while another run's state file is live.
  Checkouts where `.git` is a file (linked worktrees) are unsupported, as with
  `.git/council-state.tsv`, and the state claim needs a filesystem with hard
  links.
- **Known residual (Write)**: the state file removes the relayed-literal vector,
  not a deliberate forgery. The orchestrator holds `Write`, which is not
  path-scoped at runtime, so a prompt-injected orchestrator could write a
  matching state file and `.token` for a directory it chose and steer 5e's
  `rm -rf` to it. The shape checks bound that to a `/tmp/council-synth-*`
  directory the user owns. Any model-driven write channel can do the same, a
  Bash fence as well as `Write`, so a `Write` deny rule for
  `.git/council-synth.state` only narrows the residual. Closing it needs a
  capability held where no model-launched process can write.
- **Known residual (stale-state reclaim race)**: "one synthesis per checkout"
  holds except while a stale state file is being reclaimed. Two runs that both
  find the same leftover can each remove the other's fresh claim between 5a's
  stale check and its `ln`, so two syntheses can proceed in one checkout. The
  window is milliseconds and is left open because `sh` has no atomic
  compare-and-remove.
- **Known residual (resumed run after a reclaim)**: 5b, 5d and 5e take the
  directory and token only from the state file and compare nothing against this
  run's own 5a directory. A run paused past 24 hours whose stale state another
  `/council` reclaimed therefore finds the new run's valid claim on resume and
  can print that run's label map, release its claim, and delete the new run's
  staging directory, disrupting that run. Binding those steps to a directory
  recorded at 5a needs either a relayed value or an owner PID in the state file,
  so it is left open as protocol design work.
- **Known residual (pathname unlink after validation)**: the final unlink in
  `council_rm_synth_state` is by pathname after validation, so a reclaim that
  lands between the check and the `rm` can remove another run's fresh claim.
  Narrow, same class as the reclaim race above, and left open for the same
  reason (no atomic compare-and-remove); the function's behavior is unchanged.
- **Cleanup and retention**: 5e and `council_synth_abort` release the claim
  first (unlink the state file) and only then remove the directory. The state
  file is authenticated with the directory's `.token`, and a `rm -rf` that fails
  partway can delete `.token` yet leave the directory, after which the file
  could no longer be authenticated and would block the next run for up to a day;
  so the file goes while `.token` is intact, and a directory that cannot be
  removed does not block a new run once its state claim is unlinked. If the
  release itself fails and cleanup leaves a directory younger than 24 hours, 5a
  still refuses to start. A file that fails authentication is still never
  unlinked, and a symlink is never followed. When `rm -rf` fails (a non-writable
  directory), they run `chmod -R u+rwx` on the directory and retry once, only
  for a real directory the user owns under `/tmp/council-synth-*`; if it still
  cannot be removed they print the exact `chmod -R u+rwx <dir> && rm -rf <dir>`
  command to run by hand. Step 7 early exit and Step 9 cleanup remove the state
  file only, and only when this run's 5a claimed it AND the file is still this
  run's claim (`council_rm_synth_state`: a regular, non-symlink file owned by
  the user whose line 1 equals the `COUNCIL_SYNTH_DIR` this run's 5a printed
  and, while that directory exists, whose token equals its `.token`). A missing
  file is success. A symlink (never followed or removed), a foreign owner,
  another run's directory or a token mismatch leaves the path alone with a
  one-line note: this covers a run whose 5a refused, a 5e that already removed
  the file (it prints that this run's claim is released) and a paused run whose
  stale state another `/council` reclaimed. The relayed `COUNCIL_SYNTH_DIR` is
  only compared, never deleted; a wrong or missing literal fails closed. A
  5d-resume or 5e failure runs the Step 8 Cancel block, which also removes the
  staging directory so the staged reviewer text does not outlive the run. It
  authenticates the directory BEFORE releasing the claim, because afterwards the
  state file can no longer prove which directory is this run's: only when this
  run's 5a claimed the file (`SYNTH_STATE_CLAIMED=1`) and `SYNTH_OWN_DIR` passes
  the shape check (`/tmp/council-synth-*`, no `..`, no extra `/`), the state
  file is a regular non-symlink file of the user whose line 1 equals it and
  whose line 2 is a 32-character hex token, and the directory is real, not a
  symlink, owned by the user, with a regular non-symlink `.token` equal to that
  token. It then releases the claim and removes the directory (same
  `chmod -R u+rwx` retry and manual-command warning as 5e). A run that claimed
  nothing, a symlinked or unowned directory, or a path outside the shape is
  never removed. 24 hours is the eligibility threshold for the 5a sweep, not a
  maximum retention: the sweep runs only when a later `/council` invocation
  reaches 5a, and then deletes `/tmp/council-synth-*` directories older than 24
  hours (with the same chmod-then-remove for an owned directory). An interrupted
  run leaves redacted, normalized reviewer text in `/tmp` until that later run,
  or until you remove it. A `.git/council-synth.state` left by such a run stays
  until a later 5a reclaims it (directory gone or over 24 hours old; before that
  5a refuses to start another synthesis in the checkout) or you remove it by
  hand.
- **Prompt-injection boundary**: all staged reviewer text is untrusted. It is
  redacted in Step 4, normalized, fenced with `[ESCAPED]` delimiter handling,
  and read from files rather than large Bash results. Labels hide reviewer
  identity until 5e de-anonymizes.
- **Known residual**: the older `CLAUDE_FENCED_FILE` handoff (Steps 5b/7/8/9)
  still relays its path through the model. It is guarded by a shape check on
  `/tmp/council-claude-fenced-*.txt` plus identity with the minted literal;
  converting it to a state file is a follow-up.
- **Verification files**: 5b also writes `citations.jsonl` (each finding's id,
  file, line and quoted `Evidence:` text) and `verification.tsv` (its result).
  The evidence check reads cited files only after a strict citation parse (ASCII
  allowlist path, no leading `/`, `~` or `-`, no `..` or `.git` segment, a
  numeric line within the file, yellow-core's `validate_file_path`, and a file
  git does not ignore), so a reviewer cannot make it read outside the repository
  or turn an ignored `.env` into a yes/no oracle. The `rapidfuzz` probe runs
  from `/`, because `python3 -c` would otherwise import a `rapidfuzz.py` planted
  in the checkout under review. `verification.tsv` shows file tokens with
  non-allowlist characters as `?`. Window lines reach the Tier 2 scorer in
  memory and through pipes only, redacted by `cs_redact_secrets`; lines inside a
  private-key block are replaced before redaction.

#### Report staging (yellow-council Step 7)

Step 7 used to carry the synthesis markdown into Bash in a quoted heredoc. A
reviewer quote equal to the delimiter would have ended it and run the rest as
shell input, so the markdown now reaches the shell through a file:

- **7a** mints `/tmp/council-synth-XXXXXX` (0700) and a 32-hex token in `.token`
  (written with `>|`), and prints `COUNCIL_REPORT_FILE=<dir>/synthesis.md` and
  `COUNCIL_REPORT_TOKEN=<hex>`. It arms no trap: the `Write` in 7b is a later
  tool call, after 7a's shell has exited.
- **7b** `Write`s the synthesis to that exact path.
- **7c** carries both values as literals and never re-reads the expected token
  from the directory. It refuses (and deletes nothing) unless the directory is
  `/tmp/council-synth-<suffix>` with a non-empty single-segment suffix and no
  `..`, a real directory the user owns, with a regular non-symlink `.token`
  equal to the literal 32-hex token. Only then does it arm an `EXIT` trap whose
  body repeats that whole check before `rm -rf`, and read exactly
  `<dir>/synthesis.md`, which must be a regular non-symlink file the user owns.
- **Known residual (Write)**: `Write` is not path-scoped, and the directory and
  token must be relayed through the model because `Write` needs the path. The
  guarantee is that nothing destructive trusts a relayed path and a stray write
  outside the validated file is never read or deleted. This removes the
  relayed-literal vector, not a deliberate `Write`; a `Write` deny rule is the
  real mitigation.
- **7c hands off a file, not a variable.** After assembling the report
  (including the redaction pass and fence rebuild over the claude leg), 7c
  writes it to `<dir>/report.md` (refusing one that already exists), disarms its
  trap, and prints `COUNCIL_ASSEMBLED_REPORT=<path>`.
- **Step 9** re-runs the same directory check against the 7a literals, requires
  `report.md` to be a regular non-symlink file the user owns, and copies it with
  `cp` to a `mktemp` file beside the Step 6 target. Only the repo-relative
  `docs/council/<name>.md` path is relayed, in single quotes, and `<name>` must
  use only `[a-z0-9-]`; Step 9 re-anchors it at the checkout itself, so a
  checkout directory holding shell syntax is never pasted into a command. The
  target must not exist yet. `cmp` confirms the copy, and `ln` publishes it,
  failing if the target appeared meanwhile, so a concurrent run's report is
  never overwritten. The temp file is always removed. The saved report is
  therefore byte-identical to what 7c assembled, so the claude leg's redaction
  is mechanical rather than dependent on the model retyping the report. A saved
  report removes the directory; the Step 8 Cancel block removes it after the
  same check.
- **Residual (interrupted run)**: a run cancelled or aborted between 7a and Step
  9 leaves the 0700 directory, holding the staged synthesis and (after 7c) the
  assembled report, until a later `/council` reaches 5a and its sweep removes
  directories over 24 hours old. So does a Step 9 copy that fails, so the report
  can be copied by hand. A failed `Write` is still cleaned up: 7c validates the
  directory, finds no `synthesis.md`, exits 1, and its trap removes the
  directory.

### OpenCode default route and quota stubs (yellow-council)

With `COUNCIL_OPENCODE_MODEL` unset, `opencode-reviewer` routes to
`openrouter/deepseek/deepseek-v4-pro`, which needs an OpenRouter credential.
`/council:setup` and `/council` Step 2b probe for it with
`opencode auth list --pure` (run from `/tmp`, bounded by a kill timer), which
names the provider and prints no key; neither reads, prompts for or prints the
key. The model value is validated as a plain slug before it becomes an argv
item, because a leading `-` would be read as an opencode flag. Provider error
text that reaches `summary=` (including the `--print-logs` stderr excerpt) is
flattened, stripped of control characters and URLs, has the common short
credential shapes (AWS AKIA/ASIA key ids, Bearer values,
`sk-`/`gh*_`/`AIza`/`ses_` prefixed tokens, `github_pat_`) and long token runs
masked and is length-capped; it does not go through the full 11-pattern
redaction block (no PEM handling), so other short credential-shaped strings
could survive (recorded residual).

A reviewer whose provider reports quota exhaustion returns
`fenced_output_path=/dev/null` with `verdict=QUOTA_EXHAUSTED`. The path is
accepted only under that verdict (Step 7 appendix), is never read, and the
unlink loops skip it. The claude slot's quota verdict is synthesized by
`council.md`, never accepted from the agent, only for a real spawn failure, and
its ETA is echoed only when it is a plain time or duration. Gemini, opencode and
codex `QUOTA_EXHAUSTED` summaries are staged for 5b like the other excluded-slot
summaries (see the staging directory above).

### In-Process Reviewer (yellow-council `claude-reviewer`)

`/council`'s fourth slot does not shell out at all. It runs inside Claude Code
with `tools: [Read, Grep, Glob, Write]` and no `Bash`, which makes its trust
boundary different from the three CLI reviewers above in three ways that matter:

- **`Write` on a `review/` agent.** The W1.5 rule in
  `scripts/validate-agent-authoring.js` denies `Write` to `review/` agents by
  default; `gemini-reviewer` and `opencode-reviewer` are also allowlisted
  exceptions, but for a different reason — they shell out to an external CLI
  binary via `Bash` and need `Write` alongside it. `claude-reviewer` is the only
  allowlisted reviewer with `Write` and no `Bash` at all: the exception exists
  solely so it can materialize its fenced-output file in-process, with no CLI
  invocation to justify it. The bound is a prompt constraint plus that
  review-time gate — **Claude Code has no runtime path-scoping for `Write`**, so
  nothing at execution time confines it. This is weaker than a sandbox and is
  stated as such in the agent body.
- **A two-hop path trust chain.** `council.md` mints the output path with
  `mktemp -u` in a Bash block, but the value reaches the agent because the
  orchestrating model copied the printed literal into the spawn prompt — a turn
  whose context already holds the untrusted pack. The `mktemp` suffix carries
  real entropy, so no attacker-chosen target is reachable, and both `council.md`
  and the agent shape-check the path against `/tmp/council-claude-fenced-*.txt`
  (rejecting `..`, extra separators, and symlinks) before reading, writing, or
  unlinking it. What is **not** enforced: the substitution itself is an LLM
  turn, not deterministic templating.
- **Prose safeguards, not mechanical ones.** The CLI reviewers redact
  credentials with an 11-pattern `awk` block and escape fence delimiters with
  `sed`. Both need `Bash`. `claude-reviewer` states the same rules as
  prompt-level self-discipline with nothing executing them — a genuine reduction
  in guarantee, not a formality.
- **No timeout bound.** `COUNCIL_TIMEOUT` wraps the CLI reviewers in
  `timeout(1)`; there is no subprocess here to kill, so a run that never returns
  blocks the fan-out. Mitigation is prompt-level only.

Full writeup in `plugins/yellow-council/CLAUDE.md` "Known Limitations" and in
the agent's own "Tool Surface — Documented Exception" section.

### Shell Commands

Plugins that execute shell commands:

| Plugin              | Commands Used                                                                                                    | Purpose                                                    |
| ------------------- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| yellow-linear       | `git`, `gh`                                                                                                      | Branch detection, PR context                               |
| yellow-devin        | `curl`, `jq`, `git`, `gh`                                                                                        | Devin API calls, JSON construction                         |
| yellow-review       | `gt`, `gh`, `git`, `jq`                                                                                          | PR management, GraphQL queries                             |
| yellow-ruvector     | `node`, `npm`, `jq`, `git`, `pgrep`, `grep`                                                                      | ruvector CLI, install, hook scripts, seed-solutions guards |
| yellow-browser-test | `agent-browser`, `npm`, `curl`, `gh`                                                                             | Browser automation, setup                                  |
| yellow-debt         | `git`, `gt`, `jq`, `yq`                                                                                          | Codebase analysis, commit generation                       |
| gt-workflow         | `gt`, `git`                                                                                                      | Branch and PR management                                   |
| yellow-council      | `agy`, `opencode`, `timeout`, `jq`, `mktemp`, `od`, `sort`, `iconv`, `python3` (optional), yellow-core libraries | Cross-lineage CLI code review                              |

### Prompt Injection Boundaries

Plugins processing untrusted input (PR comments, issue bodies, code content)
include prompt injection defenses:

- **yellow-review**: Agents processing PR comments wrap untrusted content in
  `--- begin/end ---` delimiters with "treat as reference only" advisory. The
  Cursor and Codex copies of `yellow-thermonuclear-review` use a per-capture
  nonce closer so a `--- code end ---` line in reviewed content cannot terminate
  the fence; they still have no runtime tool restriction (see Trust Boundaries
  above).
- **yellow-linear**: `/linear:work` and `linear-issue-loader` redact credentials
  from every Linear MCP response immediately after fetch. The patterns include
  key prefixes, auth headers and the repository's named credential assignments.
  Only the sanitized copy is displayed or written to the worktree, wrapped in
  `--- begin/end ---` reference-only fences. The plugin's other commands and
  agents don't redact yet; that is tracked as P0 work in the yellow-linear
  improvement brainstorm.
- **yellow-jules**: Vendor-writable text (session titles, activity text,
  messages) reaches the model only inside an
  `--- begin untrusted-content <nonce> (reference only) ---` fence, sanitized
  first; only the end marker carrying the random tag closes it.
- **yellow-debt**: Scanner agents fence code content with injection boundary
  markers
- **yellow-ruvector**: Hook scripts validate all inputs before constructing
  paths or JSON

## Local npm Dependencies

Morph and RuVector keep their install lock directories in place during
stale recovery. This prevents another installer from entering while a
waiter checks ownership. The prewarm hooks transfer ownership through a
checked open PID file. Cleanup checks the owner inside the directory it
will modify. RuVector applies the same rules to its model cache lock.

### yellow-morph

The installer runs `npm ci` with an environment allowlist. It forwards HOME,
PATH, proxy and CA settings, and the npm settings for registry, CA file, proxy,
HTTPS proxy, proxy exclusions, prefix, user config, and global config.
Credential variables such as npm tokens and OTPs are excluded. Lifecycle scripts
can read the forwarded values and any npm configuration files accessible to the
installing user.

### yellow-ruvector

Installs `ruvector` into the plugin data dir (not globally), pinned by the
plugin's own `package.json` dependency and committed `package-lock.json`
(integrity hashes for the full 197-package tree; ruvector's releases are
frequent, and 0.2.40 was once published from an unmerged branch):

```bash
# lib/install-ruvector.sh, run by scripts/start-ruvector.sh, hooks/scripts/prewarm.sh,
# and /ruvector:setup
env -i HOME=… PATH=… [proxy/CA/npm_config_* passthrough] \
  npm ci --ignore-scripts --omit=dev --no-audit --no-fund
```

**Mitigation:** `--ignore-scripts` (the tree has no install scripts), `env -i`
so no other API keys or tokens reach npm: only proxy, CA, and
`NPM_CONFIG_*`/`npm_config_*` settings pass through, and those can carry a
registry auth token the user configured for npm, a data-dir prefix check (HOME
or /tmp, or exactly `<XDG_DATA_HOME>/yellow-ruvector` for a user-set, non-system
absolute `XDG_DATA_HOME` when `CLAUDE_PLUGIN_DATA` is unset, or a host-provided
`CLAUDE_PLUGIN_DATA` under a non-system `<CLAUDE_CONFIG_DIR>/plugins/data/`),
one install dir per lockfile hash with an atomic `current` symlink, and a
`ruvector mcp start --help` smoke test before the swap. The MCP server and all
hooks run this one install, so there is no second (global or npx) copy to drift
from the pin. Bats and vitest tests pin the package.json/lockfile sync.

### yellow-browser-test

May install `agent-browser` via npm:

```bash
npm install -g agent-browser
```

**Mitigation:** Only installed on explicit user request via
`/browser-test:setup` command.

## Reporting Security Issues

If you discover a security vulnerability in any plugin:

1. **Do not** open a public GitHub issue
2. Create a
   [private security advisory](https://github.com/kinginyellow/yellow-plugins/security/advisories/new)
   on the repository
3. Include: affected plugin, vulnerability description, reproduction steps

### Optional signed-in Codex acceptance

`smoke:codex:activation --use-existing-login` read-only mounts native CLI auth
into disposable Codex/XDG state. Credential bytes are never read/copied by the
harness. Shell, apps, browser, web search and delegation are disabled. The
bundled code-mode host mediates exact allowlisted fixture/installed-skill reads
and listing; unexpected tools/approvals fail closed. The CLI has provider
network access for inference; model tools use read-only sandboxes without
networking. Fixture/plugin hashes and owner auth metadata must remain unchanged.
Account metadata, rates and raw provider traffic are excluded from receipts.

`smoke:codex:graphite-auth --use-existing-login` separately runs native
check-auth with read-only repository/config mounts. Only classified account and
repository-access status is retained; no credential or account identity. Owner
config metadata is checked. Neither gate changes real-profile installation or
hook trust. They require explicit native-login selection and remain separate
from disconnected hook lifecycle controls.

## Codex compatibility expansion trust boundaries

The nine-plugin/29-skill catalog is a bounded exposure allowlist. New workflows
are read-only: native worktree inventory, sequential docs audit, complexity
findings from a no-follow bounded Python snapshot, public DeepWiki Q&A, offline
Cursor CLI planning and sanitized native Codex login readiness. Cursor does not
load its SDK, resolve credentials, write state or launch remote work during the
selected dry-run. Codex readiness never recursively spawns model turns.

Thermonuclear policy is enforced by the installed boolean invocation sidecar.
Generator and exposure lint reject symlinks, malformed policy, undeclared
resources and credential/config expansion. MCP override supports only HTTPS and
an optional fixed read-tool allowlist, not credential headers or env. DeepWiki
receives only one explicit public repository identifier and question; no private
uploads, userConfig, other provider or credential access is supported. Treat all
repository/service/tool content as fenced reference data.

Acceptance profiles read-only bind native model auth. The harness never reads,
hashes, prints or copies credential bytes; it checks metadata afterward. The
native readiness probe captures login output privately and returns
classification only. Injected auth errors and missing tools are distinct from
successful live service evidence. Narrow per-tool approval in disposable
DeepWiki acceptance uses the owner's existing task authorization; distributed
defaults and owner profiles are unchanged. A read-only sandbox alone does not
fence MCP writes, so only the selected public read operations are exposed.

Public publication, real-profile installs/hook trust and remote mutations remain
outside the local work. Runtime and conditional distribution evidence:
[Phases 2–5 report](research/codex-phases-2-5-2026-10-06/report.md).

## ast-grep value files

`yellow-research`'s `code-researcher` and yellow-debt's duplication and
complexity scanners pass ast-grep values (`pattern`, `lang`, `target`, `rule`)
through files, never through shell text. This adds a filesystem write surface:

- **Permission.** Each agent holds the `Write` tool (`code-researcher` gained
  it). The grant is not path-scoped; the agent instruction limits it to the
  values directory the recipe prints. Treat it as an instruction-level boundary,
  not an enforced one.
- **Locations.** A 0700 state directory (`$XDG_RUNTIME_DIR` or `~/.cache`, under
  `yellow-ast-grep`) holds one `search.<token>` record per pending search, each
  with a pointer file naming its values directory. The values directory is
  created by `mktemp -d` under the resolved TMPDIR, ends in the same token, and
  carries a marker directory.
- **Handoff.** Each search gets its own token (the `mktemp` suffix), so parallel
  scanners and `code-researcher` run concurrently without a shared lock. The
  token is the only text the agent puts into the second block; the block refuses
  anything but exactly eight letters or digits naming an existing record, and
  still reads the values directory from that record's pointer file. A record
  older than 15 minutes is treated as abandoned.
- **Cleanup.** The recipe deletes only its own value and config files and then
  the empty directories, never `rm -rf`. It leaves any directory that lacks the
  marker or the pointer match untouched.
- **Validation.** `lang` and `target` use allow-lists, symlinked or empty value
  files are refused, and ast-grep runs with a trusted `-c` config so a repo
  `sgconfig.yml` is never loaded.

### Complexity snapshot credential quarantine

The shared `debt-complexity-scan` snapshot redacts from a detected credential
marker through the end of that source file and returns `partial`. It does not
guess where language-specific expressions, chained fallbacks or literals end.
This prevents the known chained-assignment leak while reducing available code
context. Marker detection cannot identify every secret; do not scan sources
known to contain credentials without recognizable markers.
