# yellow-cursor

Cursor Cloud Agent integration — delegate coding tasks to Cursor's cloud agents
from Claude Code, track their progress, and manage their lifecycle. All
integration runs through a small typed CLI (`dist/cli.js`); the plugin commands
are thin, confirmation-gated wrappers around it.

## Install

```text
/plugin marketplace add KingInYellows/yellow-plugins
/plugin install yellow-cursor@yellow-plugins
```

Then run `/cursor:setup` to detect credentials and the `@cursor/sdk` runtime.

## Prerequisites

- **Authentication** — one of:
  - `CURSOR_API_KEY` environment variable, or
  - a Cursor stored login (`~/.cursor/sdk/auth.json`, written by Cursor's own
    login flow — this plugin never performs that login on your behalf).

  Credentials are never read from command-line arguments and never printed by
  any command in this plugin.

- **`@cursor/sdk`** — resolved automatically if present in your workspace;
  otherwise `/cursor:setup --install-sdk` installs the pinned version into the
  plugin's own data directory. No global install required.
- **`jq`** — used by every command to parse the CLI's JSON output.

Run `/cursor:setup` after install (and again any time `CURSOR_API_KEY` changes)
to confirm both are in place.

## The Agent/Run model

A Cursor **Agent** is a persistent unit of work against one repository. Creating
one does nothing by itself — the first message you send to it (the initial
delegation prompt, or a later follow-up) is what actually creates work
server-side, as a **Run**. Each run has its own status, and may end up with a
target branch and a pull request. One agent can accumulate several runs over its
lifetime as you follow up on it.

## Commands

| Command             | Description                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------ |
| `/cursor:setup`     | Detect credentials and SDK, optionally install `@cursor/sdk`                                     |
| `/cursor:delegate`  | Launch a new Cursor Cloud Agent against a repo + prompt (dry-run validated, confirmed, billable) |
| `/cursor:list`      | List agents, merged with local state (`--archived` to include archived ones)                     |
| `/cursor:status`    | Check live status of an agent (and optionally a run), with reconciliation                        |
| `/cursor:follow-up` | Send a follow-up prompt to an existing agent (confirmed, billable)                               |
| `/cursor:cancel`    | Cancel a running run (confirmed)                                                                 |
| `/cursor:artifacts` | List or download artifacts a run produced                                                        |
| `/cursor:usage`     | Show token usage and cost for an agent                                                           |
| `/cursor:archive`   | Hide an agent from default listing (confirmed)                                                   |
| `/cursor:unarchive` | Restore an archived agent to default listing (confirmed)                                         |

### Example

```text
/cursor:delegate --repo https://github.com/org/repo --prompt "Fix flaky retry test" --ref main
```

This first runs a zero-network dry run and shows you the resolved plan
(repository, ref, model) with an explicit note that launching spends money, then
asks you to confirm before the real, billable launch happens.

```text
/cursor:status --agent-id <id>
/cursor:follow-up --agent-id <id> --prompt "Also update the changelog"
/cursor:artifacts --agent-id <id>
```

## Security and billing model

- **Every billable action requires explicit confirmation.** `delegate` and
  `follow-up` both show a plan (or summary) and require you to confirm before
  the real network call happens — no command in this plugin passes `--yes`
  without asking first.
- **No delete.** Nothing here can delete an agent. `archive`/`unarchive` are the
  only lifecycle-management operations, and both are idempotent.
- **Idempotency.** Every launch and follow-up carries your idempotency key or
  a generated one. If the outcome is uncertain, [match the original
  request](#recovering-a-retained-prompt) before retrying. Reuse the key to
  avoid paying for a second run. A follow-up needs its own key: one that belongs
  to an unresolved launch, or to another agent's active one, is refused before
  anything is sent.
- **Busy prompt file.** Wait for the active call before retrying or discarding
  the draft. If it was interrupted, keep the file and key and
  [reconcile the original attempt](#recovering-a-retained-prompt). Only after
  confirming that no helper or CLI is still running, remove the draft's `lock`
  file. If an older helper left a directory instead, use `rmdir` on the empty
  numbered directory inside it, then on `lock` itself.
- **Concurrency cap.** `delegate` checks the number of active agents for a
  repository against a limit (`--max-active`, default 3) before launching.
- **No nested delegation.** An agent that is itself running inside a
  remote-delegated context refuses to delegate or follow up further.
- **Credentials are never printed.** Setup reports where a credential came from
  (`env` / `stored-login` / `none`), never its value.

## Bounded Codex support

The shared `cursor-plan` skill prepares a validated offline delegation plan using
the shipped `dist/cli.js` runtime's `delegate --dry-run`. It requires Node
>=22.22.0 <25.0.0 and a bounded terminal tool, but no Cursor SDK, credentials or
network. It returns the idempotency key and supplied repository/ref/model with
`launched:false` and authentication unverified. It does not expose the paid
delegation lifecycle, status, setup or memory operations.

Codex distribution is enabled after installed-cache model acceptance.
The allowlist contains only `cursor-plan`; `cursor-delegation` remains
the existing Cursor-native lifecycle reference. Resolve the runtime from the
installed plugin root, never a checkout or sibling installation. No build or
dependency install is needed for the offline plan: the runtime is committed.

## Recovering a retained prompt

If a send may have reached Cursor, keep the prompt and its saved key. Check the
helper's exit status and any `OUTCOME UNKNOWN` message before interpreting the
response. The helper withholds inconsistent success responses.

Use `/cursor:list` to look for a launch that returned no ID, or
`/cursor:status --agent-id <id> --reconcile` to check the original agent. Neither
identifies a specific send. An idle agent may already have finished the run.
When you have the original run ID, check
`/cursor:status --agent-id <id> --run-id <run-id> --reconcile`. If you cannot
match a run or other evidence to this exact request, keep the draft and key.
Do not retry, discard it or send the same request from a new file.

A draft from an older version may have a key but no retry plan. The helper
refuses to retry that draft because it cannot verify the original text and
options.

If a connection drops and a later attempt reports a busy agent, the earlier send
may still have reached Cursor. A saved key alone cannot tell the helper whether
that attempt was refused or its reply was lost. The warning about an earlier
attempt can therefore also appear after two refusals.

If Cursor accepted a send but the local record could not be saved, the CLI
error includes `runId` and any confirmed `agentId` and `requestId`. Keep that
response for reconciliation. Do not resend an accepted request.

An unfamiliar status on a send leaves the outcome uncertain. The error still
includes any returned run ID so you can check that attempt. A status lookup
can show `unknown` for a run state this version does not recognize. You can
still request cancellation with confirmation.

You can revise a new launch preview until the first send. If a send returns no
run ID or no recognized status, or if the saved key has changed or disappeared,
keep the draft for reconciliation. Older plans that recorded the prompt and
options still work with their saved key. Confirm an older preview with that
exact key and options. For a key beginning with a dash, use
`--idempotency-key=<value>` so the CLI reads it as a value.

If a **first dry run** rejects a redacted key, repeat it without
`--idempotency-key`. If a saved key is unreadable or redacted after an attempt,
reconcile the earlier request before proceeding.

Exit 2 means only that the current invocation did not send. It cannot resolve an
earlier attempt. If the first send failed to save its retry record, fix the
storage problem and try the same unsent draft again. If the helper reports
incomplete state, keep it for reconciliation.

For invalid options on the very first call, discard the draft and allocate
a new one. If the helper cannot check the key, keep the draft and check the
plugin installation. Once any uncertainty is resolved, abandon a draft by
running
`bash "${CLAUDE_PLUGIN_ROOT}/scripts/cursor-prompt.sh" discard '<allocated prompt path>'`
from the same checkout. This removes the local prompt and retry files.

## Limitations

- **Single-agent v1** — no fan-out to multiple agents in one command, no batch
  delegation.
- **`artifacts` and `usage` are capability-gated** — some SDK/account
  combinations don't support them; that's a permanent condition (the command
  tells you so), not something worth retrying.
- **`follow-up` has no dry-run** — the confirmation step shows a plain summary
  of the agent id and prompt rather than a CLI-validated plan.
- **No account-wide usage endpoint** — `/cursor:usage` is always scoped to one
  agent.

## Migrating from yellow-devin

If you're moving delegated-agent workflows from `yellow-devin` to
`yellow-cursor`, the closest command mapping is:

| yellow-devin      | yellow-cursor      |
| ----------------- | ------------------ |
| `/devin:delegate` | `/cursor:delegate` |
| `/devin:status`   | `/cursor:status`   |
| `/devin:cancel`   | `/cursor:cancel`   |
| `/devin:archive`  | `/cursor:archive`  |

The biggest behavioral difference: yellow-cursor always dry-run validates and
confirms before a billable launch, and never auto-retries an ambiguous outcome —
where applicable, check your existing Devin-delegation callers (e.g.
`/linear:delegate`) for provider-specific assumptions before switching them
over.

## License

MIT

Installed Codex acceptance passed for the selected skill, including safe
failure and unrelated controls. Other plugin components remain excluded.
See [integrated evidence](../../docs/research/codex-phases-2-5-2026-10-06/report.md).
