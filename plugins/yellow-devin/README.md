# yellow-devin

Devin.AI V3 API integration — delegate tasks, manage sessions, orchestrate
plan-implement-review chains.

## Status: Legacy

`yellow-devin` is legacy — manual install, security fixes only, replaced by
`yellow-cursor`. It is not removed and keeps working:

- Existing sessions and commands (`/devin:status`, `/devin:message`, etc.) are
  unaffected.
- `/devin:wiki`'s DeepWiki fallback now redirects to `yellow-research`,
  DeepWiki's new canonical home — the command still works, it just discovers the
  tools from their new location.
- For new delegation work, prefer `/cursor:delegate` (yellow-cursor) or the
  provider-neutral `/linear:delegate`.
- To keep using Devin explicitly: enable `yellow-devin` and disable
  `yellow-cursor` (only one remote-agent provider is active at a time), or pass
  `--provider devin` to `/linear:delegate`.

## Install

```
/plugin marketplace add KingInYellows/yellow-plugins
/plugin install yellow-devin@yellow-plugins
```

## Prerequisites

- `DEVIN_SERVICE_USER_TOKEN` environment variable (service user credential)
- `DEVIN_ORG_ID` environment variable (organization ID)
- `curl` and `jq` installed
- The active stacked-PR provider's tool (`gt`, or `gh` with `gh-stack`) for
  branch management. With `gh-stack`, a branch you want to fix and submit must
  already be tracked in a stack
- github-workflow plugin (optional): under `READY_GITHUB`, stack operations run
  its `lib/github-stack-runtime.js` through this plugin's
  `lib/run-github-stack-runtime.js`, which finds it in a source checkout or the
  active installed version (the newest cached one when that is unknown). Without
  it they report `RUNTIME_NOT_FOUND` and tell you to install it or run
  `/stack:select`.

## Setup

### 1. Create a Service User

Go to **Enterprise Settings > Service Users** in the Devin web app. Create a new
service user with the following permissions:

- `UseDevinSessions` — create sessions (required)
- `ViewOrgSessions` — list and get sessions (required)
- `ManageOrgSessions` — send messages, terminate, archive (required)
- `ViewAccountSessions` — list sessions cross-org (optional)
- `ManageAccountSessions` — enterprise-scope messaging (optional)

### 2. Set Environment Variables

```bash
# Add to your shell profile (~/.zshrc, ~/.bashrc, etc.)
export DEVIN_SERVICE_USER_TOKEN="cog_your_token_here"
export DEVIN_ORG_ID="your-org-id"
```

Find your org ID at **Enterprise Settings > Organizations**.

Export both even if you filled in the plugin's enable-time prompt: the commands
read these shell variables, not that configuration.

Never commit tokens to version control.

### Migrating from V1

If you previously used `DEVIN_API_TOKEN` with an `apk_` key:

1. Create a new service user (see above)
2. Replace `DEVIN_API_TOKEN` with `DEVIN_SERVICE_USER_TOKEN` in your shell
   profile
3. Add `DEVIN_ORG_ID` (required for V3)
4. Remove the old `DEVIN_API_TOKEN` export

## Commands

| Command             | Description                                                                          |
| ------------------- | ------------------------------------------------------------------------------------ |
| `/devin:setup`      | Validate credentials and permissions (first install, token rotation, 401/403 errors) |
| `/devin:delegate`   | Create a session with task prompt, tags, ACU limit                                   |
| `/devin:status`     | Check session status or list recent sessions                                         |
| `/devin:message`    | Send follow-up message (auto-resumes suspended sessions)                             |
| `/devin:cancel`     | Terminate a session (requires confirmation)                                          |
| `/devin:wiki`       | Query DeepWiki/Devin Wiki about a repository                                         |
| `/devin:archive`    | Archive a session (hides from default listing)                                       |
| `/devin:tag`        | Add, remove, or list session tags                                                    |
| `/devin:review-prs` | Find Devin PRs for the current repo, review them, and remediate                      |

Arguments and examples for each command: [docs/commands.md](docs/commands.md).

## Agents

| Agent                | Description                                                                       |
| -------------------- | --------------------------------------------------------------------------------- |
| `devin-orchestrator` | Multi-step plan-implement-review-fix cycles with Devin; needs an ACU cap from you |

## Skills

| Skill             | Description                                        |
| ----------------- | -------------------------------------------------- |
| `devin-workflows` | V3 API patterns, error codes, security conventions |

## MCP Servers

| Server | URL                        | Auth                                       |
| ------ | -------------------------- | ------------------------------------------ |
| Devin  | `https://mcp.devin.ai/mcp` | TBD (cog\_ token compatibility unverified) |

DeepWiki moved to the `yellow-research` plugin (bundled, no auth, public repos
only). `/devin:wiki` still works — it discovers the DeepWiki tools at runtime,
preferring yellow-research's copy and falling back to an older yellow-devin
install's bundled copy if present.

## Troubleshooting

**"V1 API key detected (apk\_ prefix)"** — You're using a legacy API key. Create
a service user token (cog\_ prefix) at Enterprise Settings > Service Users.

**"DEVIN_ORG_ID not set"** — V3 requires an org ID. Find yours at Enterprise
Settings > Organizations.

**"Permission denied (403)"** — Your service user may be missing a required
permission. Run `/devin:setup` to check, and verify all three org-scoped
permissions are granted: `UseDevinSessions`, `ViewOrgSessions`,
`ManageOrgSessions`.

**"Authentication failed (401)"** — Your token was rejected. Create a new
service user at Enterprise Settings > Service Users.

### If delivery is uncertain

The message helper masks Devin tokens and checks the 2,000-character limit after
redaction. A timeout, server error or unreadable success response can still mean
the message reached Devin. Check the session and confirm with the user before
sending again.

After an uncertain GitHub post, retry the comment with the original draft.
The helper checks the user ID from `gh api user`, full feedback and marker
on the PR. A token that cannot identify the user cannot post. An identical
fresh draft in the same checkout can verify a pending post even if the
original directory was lost. A missing or edited comment leaves the attempt
unresolved. Ordinary discard cannot clear it.

Only after confirming the original post **did not land**, use the path
reported by the helper in
`bash "${CLAUDE_PLUGIN_ROOT}/scripts/devin-message.sh" discard '<reported message path>' --confirmed-not-posted`.
This is the original draft while its directory exists. If that directory
vanished, retry the lookup with identical feedback and the original account.
The helper can then accept confirmation from the draft linked to that same
pending attempt. An older draft cannot release a newer attempt.

If a draft lost a race before a marker was available, check the PR and
discard that draft before starting over. Once resolved, a new draft can
intentionally repeat the feedback.

**Busy draft.** Wait for the active helper and CLI to finish. If interrupted,
check the PR or session. Only after ruling out an active caller, use `rmdir` on
the empty numbered directory inside the reported lock and then on the lock
itself. Leave pending records intact.

Comment recovery requires Git and a filesystem supporting hard links. It is
local to one OS user and scratch directory, normally `tmp` under the worktree's
Git directory. The fallback is `TMPDIR` or `/tmp`. Do not rely on recovery
across separate checkouts or machines. For drafts from older versions, use the
original file to check its marker.

## Limitations

- V3 session endpoints promoted from `/v3beta1/` to `/v3/` (Feb 2026)
- Devin MCP auth with `cog_` tokens unverified
- Scheduled sessions are UI-only (no API)
- No idempotent session creation (active sessions are checked by Linear issue
  tag, or by title when there is none)
- Tag update endpoint may fall back to V1
- No unarchive endpoint
- Session state not persisted locally — use `/devin:status` after restart
- Polling-based monitoring (no webhook support)

## License

MIT
