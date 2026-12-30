# yellow-cursor Plugin

Cursor Cloud Agent integration. All API integration lives in a typed TypeScript
CLI (`src/` → compiled `dist/cli.js`); command markdown files are thin,
confirmation-gated Bash wrappers around that CLI and contain no API client logic
of their own.

## Architecture

```text
plugins/yellow-cursor/
  package.json          # yellow-cursor, private, @cursor/sdk "1.0.28" (exact)
  tsconfig.json          # extends ../../tsconfig.base.json, module node16 (CJS emit)
  src/
    cli.ts               # entry: parseArgs, subcommands, JSON->stdout, exit codes
    runtime.ts            # typed operations layer, takes an SdkAdapter via DI
    sdk-adapter.ts         # ONLY file importing @cursor/sdk
    sdk-resolver.ts         # resolve SDK: workspace require -> data-dir install
    config.ts                # credential/config resolution, host-neutral data dir
    validate.ts               # input validation (repo URL, ref, ids, prompt size, paths)
    state.ts                    # local index: <dataDir>/state/agents.json
    errors.ts                    # stable app error codes -> retryable + recoveryAction
    redact.ts                     # centralized redaction on every output path
  dist/                  # committed compiled CJS; drift-checked (rebuild+diff)
  tests/                 # vitest, fake-sdk.ts, no network
  commands/cursor/*.md   # this file's sibling surface: 10 Bash-wrapper commands
  skills/cursor-delegation/SKILL.md  # host-neutral lifecycle reference
```

### sdk-adapter boundary

`sdk-adapter.ts` is the **only** file in this plugin that imports `@cursor/sdk`.
`runtime.ts` depends on an `SdkAdapter` interface injected at construction time,
so tests substitute a fake implementation (`tests/fake-sdk.ts`) and never touch
the network. If you're adding a new operation, it goes through this same seam —
do not reach for `@cursor/sdk` directly from `cli.ts` or `runtime.ts`.

### SDK pin policy

`@cursor/sdk` is pinned to `1.0.28` **exact** (not `^1.0.28`) in `package.json`.
The SDK's type surface and error classes were verified against that installed
version during contract research (types inspection plus limited live API probes)
— the end-to-end live smoke is still pending per `docs/cursor-distribution.md`
"Limitations". Treat any bump as a breaking change requiring re-verification of
the `instanceof` error-branching in `sdk-adapter.ts` (error class shapes are not
guaranteed stable across SDK versions) before merging.

### CLI contract

One JSON object on stdout per invocation, all diagnostics on stderr. Exit `0` on
`{ok:true}`, `1` on a well-formed business-rule/SDK failure, `2` on a CLI usage
error (a `2` still prints a valid `{ok:false,...}` object — only the exit code
and `error.code:CURSOR_INVALID_INPUT` distinguish it). See each
`commands/cursor/*.md` file's Error Handling table for the specific codes it
surfaces, and the CLI's own `error.recoveryAction` field for the canonical
remediation text — command markdown quotes that field rather than re-deriving
it.

`scripts/cursor-prompt.sh` puts the CLI response and stderr diagnostics in
separate escaped blocks. Only stdout determines the result alongside the exit
code. A usage exit precedes dispatch. After a confirmed send, reconcile missing
or inconsistent output and unknown errors. Even a local state failure can follow
a successful send. Keep the original key and plan together. A saved key alone
cannot establish which prompt and options Cursor may have received. The first
line of a new plan records `preview`, `delegate` or `follow-up` and the key.
Only an unused preview may be replaced. Keep accepting older fingerprints with
their existing keys. A send response needs a run ID and a recognized status for
the helper to remove the draft.

### Error catalog

Defined in `src/errors.ts`, each mapped from an SDK error via `instanceof`
(never `.code`, which is loosely typed as `"error"` on the SDK side):

| Code                            | Retryable | Recovery Action                                 |
| ------------------------------- | --------- | ----------------------------------------------- |
| `CURSOR_AUTH_FAILED`            | false     | set `CURSOR_API_KEY` / stored login             |
| `CURSOR_REPO_ACCESS`            | false     | connect the repo's SCM integration in Cursor    |
| `CURSOR_INVALID_INPUT`          | false     | fix input and retry                             |
| `CURSOR_AGENT_BUSY`             | true      | wait for the current run, or `--force`          |
| `CURSOR_RATE_LIMITED`           | true      | wait and retry with backoff                     |
| `CURSOR_SERVICE_UNAVAILABLE`    | true      | retry later (except during `send()`, see below) |
| `CURSOR_NOT_FOUND`              | false     | verify the id                                   |
| `CURSOR_UNSUPPORTED_CAPABILITY` | false     | no retry will help                              |
| `CURSOR_MALFORMED_RESPONSE`     | false     | retry / report                                  |
| `CURSOR_STATE_CORRUPT`          | false     | quarantined; `status --reconcile`               |
| `CURSOR_DUPLICATE_LAUNCH`       | false     | check `status` instead of relaunching           |
| `CURSOR_CONFIRMATION_REQUIRED`  | false     | re-run with `--yes`                             |
| `CURSOR_SDK_MISSING`            | false     | run `/cursor:setup`                             |
| `CURSOR_NESTED_DELEGATION`      | false     | run outside a remote-agent context              |
| `CURSOR_CONCURRENCY_LIMIT`      | false     | wait, or raise `--max-active`                   |
| `CURSOR_UNKNOWN_OUTCOME`        | false     | `status --reconcile`                            |

**Ambiguous-outcome design**: `Agent.create()` is lazy — the real create+auth
round trip happens on the first `send()`. A `send()` failure whose SDK error is
`NetworkError`/unclassified is remapped to `CURSOR_UNKNOWN_OUTCOME` rather than
`CURSOR_SERVICE_UNAVAILABLE` / `CURSOR_MALFORMED_RESPONSE`, because once a real
mutating call has been dispatched, a network-level failure genuinely cannot tell
you whether the run was created server-side. This distinction applies only to
the `send()` step inside `delegate`/`follow-up`, never to reads. Bounded retries
(max 2, exponential backoff from 500ms, same `idempotencyKey`) apply only around
`send()`, and only when the SDK error's `isRetryable` flag is true. A later
refusal cannot settle an earlier ambiguous send. Keep the request ID from the
ambiguous attempt until a send succeeds or the operator reconciles it. A local
write failure after launch must leave the key reserved. Keep the confirmed agent
and run IDs in the recovery record when storage permits. If agent lookup or a
local write fails after a send succeeds, retain the run ID and any known request
and canonical agent IDs in the error response. A second write failure must
preserve the first error. A later refusal with a saved key cannot settle the
earlier attempt. An unrecognized status on `getRun` maps to nonterminal
`unknown` so a confirmed cancellation still works. A send requires a recognized
status and a run ID that `--run-id` accepts. Malformed optional fields on a
confirmed send are dropped, never its IDs. `status` keeps an uncertain launch
reserved until it reads the recorded run, or gets `--reconcile` when no usable
run ID was recorded. While a launch is unresolved, a follow-up gets a record
under its own key, and `cancel` of another run or `archive` leaves the launch
record alone. A follow-up that reuses the key of an unresolved launch, or of
another agent's active one, is refused before it is sent. `status` never writes
to another agent's launch that shares a reused key. A launch keeps only an agent ID that `--agent-id` accepts.

### Local state

`<dataDir>/state/agents.json`, keyed by **idempotency key**, not agent id — a
delegate reservation is written before `Agent.create()` resolves, before an
agent id exists. Atomic tmp+rename same-dir writes, `0600` file / `0700` dir. A
corrupt file is quarantined to `.corrupt-<timestamp>` and reading continues with
an empty index. `promptDigest` is a sha256 hex digest — the raw prompt is never
persisted. Any field that looks secret-shaped (or is named
`apiKey`/`token`/`secret`/`password`/`prompt`) is refused at write time, not
just redacted at read time.

Every read-modify-write cycle (reservation, status updates, reconciliation) is
serialized by an `O_EXCL` lock file in the state dir, with stale-lock takeover
after 10s. This only serializes invocations on the **same machine** against the
**same `dataDir`** — the `--max-active` concurrency cap in `delegate` still has
an inherent race against the true remote agent count when multiple machines (or
multiple `dataDir`s) delegate against the same repo concurrently. The lock is a
same-process/same-host correctness guarantee, not a claim of distributed
enforcement.

## Testing

`pnpm --filter yellow-cursor run test` (`vitest run --dir tests`; the root
`pnpm test:unit` runs it too), no network. `tests/fake-sdk.ts` implements the
same `SdkAdapter` interface `sdk-adapter.ts` wraps around the real
`@cursor/sdk`, so `runtime.ts` is tested through its real seam rather than
mocked at the function level. Coverage areas: config resolution, redaction,
input validation, error mapping, state store (atomicity, quarantine),
idempotency, agent/run lifecycle, concurrency, and the CLI's JSON contract
itself (`cli-json-contract.test.ts` — exit codes, `ok` discriminator,
`idempotencyKey` echo on every path).

## Build discipline

`dist/` is **committed**, not gitignored — this plugin ships no build step at
install time, so the compiled CJS must already be correct in the repo. After any
`src/` change: `pnpm --filter yellow-cursor run build`, then verify `dist/`
reflects it (a drift check rebuilds and diffs at CI/release time). Never
hand-edit `dist/cli.js`. `pnpm --filter yellow-cursor run typecheck`
(`tsc --noEmit`) is wired into the root `pnpm typecheck`. `package.json` pins
`engines.node` to `>=22.22.0 <25.0.0`. The version lives in three manifests —
`package.json` (source of truth), `.claude-plugin/plugin.json`, and
`.cursor-plugin/plugin.json` (the Cursor-native twin exposing
`cursor/skills/cursor-delegation/SKILL.md`) — the latter two are regenerated by
`pnpm generate:manifests`.

## Component catalog

### Commands (10)

- `/cursor:setup` — credential/SDK detection, optional `@cursor/sdk` install
- `/cursor:delegate` — dry-run validate → confirm → billable launch
- `/cursor:list` — merged live + local agent listing (archived agents excluded
  unless `--archived`)
- `/cursor:status` — live status + reconciliation
- `/cursor:follow-up` — confirm → billable send to an existing agent
- `/cursor:cancel` — confirm → cancel a run (TOCTOU-safe, idempotent on
  terminal)
- `/cursor:artifacts` — list/download run artifacts (capability-gated)
- `/cursor:usage` — per-agent token usage and cost (capability-gated)
- `/cursor:archive` — confirm → hide agent (idempotent, `--force` for busy)
- `/cursor:unarchive` — confirm → restore agent (idempotent)

### Skills (2)

- `cursor-delegation` — host-neutral delegation-lifecycle reference,
  `user-invocable: false`. Not wired into the commands via the `Skill` tool —
  the commands are full implementations, not thin wrappers around this skill. It
  exists as the twin surface a future Cursor/Codex distribution can expose on
  its own, so it deliberately avoids any Claude-specific mechanism (no
  `$ARGUMENTS`, `.claude/` paths, `CLAUDE_*` env, `subagent_type`,
  `mcp__plugin_*` names, or slash-command references).
- `cursor-plan` — user-facing offline input validation through the shipped
  `delegate --dry-run` branch; no SDK/auth/network/state or remote launch. A
  flat reference resolves the installed runtime and report contract. Codex is
  enabled after installed-cache activation acceptance; only this skill is
  exposed to Codex. Existing commands retain their original confirmation and
  spend boundaries; this skill grants no launch authority.

Memory is not consulted or persisted by `cursor-plan`. Use the canonical host's
Node runtime, one 15-second deadline and no automatic retry. A successful plan
reports authentication unverified; it is not authenticated remote acceptance.

## Conventions

- Every command builds its CLI invocation as a bash array
  (`args=(...); node "$CLI" "${args[@]}"`) — never string-interpolated — and
  quotes every variable. `/cursor:delegate` and `/cursor:follow-up` instead
  write the prompt to a file and run `scripts/cursor-prompt.sh`, because a
  prompt can hold text nobody here wrote and shell variables do not carry over
  between Bash calls.
- The helper locks each draft before it reads the prompt or chooses a key. A
  busy draft cannot be sent, previewed or discarded by another call. After an
  unknown outcome, reconcile before retrying with the same file, key, options
  and prompt. Leave cleanup to the lock owner.
- Mutating operations (`delegate`, `follow-up`, `cancel`, `archive`,
  `unarchive`) always confirm via `AskUserQuestion` before the command itself
  supplies `--yes`; no command in this plugin passes `--yes` unconditionally.
- `delegate` always dry-runs first; the dry run's `idempotencyKey` is captured
  and reused verbatim for the real launch and for any user-driven retry — never
  regenerated mid-attempt.
- No command ever echoes a credential value; only `credentialSource` /
  `sdkResolution` (from `setup`) are surfaced.
- No command exposes a delete operation — `Agent.delete` exists on the SDK but
  is intentionally unreachable from this entire surface (CLI included).

Installed Codex acceptance passed for the selected skill, including safe failure
and unrelated controls. Other plugin components remain excluded. See
[integrated evidence](../../docs/research/codex-phases-2-5-2026-10-06/report.md).
