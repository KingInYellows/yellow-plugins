# yellow-goal Plugin

Process bridge to the yellow-goal `goal-gen` engine: read-only request
operations, a fixed-authority zero-spend stub run, and user-only approved runs.
Spawn the engine, parse
JSON stdout / structured stderr, discriminate exit codes 0 / 2 / 1. **Never**
import TypeScript from yellow-goal, `npm link` it, or copy its schemas as a
second source of truth.

## Process contract

- Pin: `0.5.0` in `src/pin.ts` (annotated tag `v0.5.0`, public Release asset URL
  and SHA-256 live there too). `/goal:setup` fail-closes on missing binary
  (`GOAL_ENGINE_MISSING`) or `engineVersion` mismatch
  (`GOAL_ENGINE_VERSION_MISMATCH`). `tests/release-pin.test.ts` keeps
  the repo-root `scripts/verify-goal-release.sh` (not this plugin's own
  `scripts/`) in agreement with the pin.
- Consumer CLI: `node ${CLAUDE_PLUGIN_ROOT}/dist/cli.js` — one JSON object on
  stdout, diagnostics on stderr, exit 0 / 1 / 2. JSON escapes protect report
  delimiters on the wire. Decoded paths, summary fields and manifests retain
  their exact contents and need escaping before display in a fenced report.
- Keep unexpected exceptions in `Error.cause` for local debugging only. Use
  the redacted message for display. Omit oversized run metadata and redact
  diagnostics before truncating. A failed spawn keeps its own recovery
  advice. An unexpected error after an approved start requires a ledger check.
- Engine argv is always an array (`spawnSync`, `shell: false`), with a 30-second
  timeout and forced termination. Override the binary with `GOAL_GEN_BIN` (and
  pin the run-stub scratch directory with `GOAL_GEN_SCRATCH`) in tests only.
  Create/validate probe the pin before acting. `run-stub` uses the async
  transport with a consumer deadline of 120 s plus the engine timeout.
- Successful probes emit one JSON line with empty stderr. Runs stream
  JSON Lines. Usage failures use structured stderr and exit 2. Schema-invalid
  validation uses `{valid:false,errors}` on stdout, empty stderr, and exit 1.
- Never `run --executor claude-code`, never `npm run runner`, never live
  `analyze` (it can spawn `claude -p`).

## Commands

- `/goal:setup` — `goal-gen version --json` vs the pin
- `/goal:request` — `request create` / `request validate` only
- `/goal:run-stub` — fixed-authority Provider Protocol v2 stub run:
  `run --executor stub --protocol v2 --stub-scenario <scenario> [--timeout-ms <n>] [--yes] -- <request>`.
  Zero spend, no target mutation. User flags still cannot select an executor or protocol.
- `/goal:run-real` — user-only (`disable-model-invocation: true`). One CLI
  invocation runs `run manifest` then the real run, forwards an operator-supplied
  `--approval` path on `run --protocol v2 --executor agx-claude-code`, never
  passes `--yes`, and never mints an approval (`run approve` is not invoked).
  After the CLI returns, report the `manifest` body first, then spend and the
  bundle path when the outcome has them.
- `/goal:run-target-bound` — user-only, fixed v3. Start in a common parent
  of the target and evidence directories. Check both tool lists. Display the offline
  `--preview` rendering before forwarding the same flags and operator approval
  path. Supply its hash as `--expected-manifest-hash` to the bridge only.
  `src/target-manifest.ts` checks the operator's flags against the preview.
  `src/target-protocol.ts` binds ordered attempt spend and the terminal
  verdict to the rendered target, caps, base, manifest hash and approval ID.
  Unknown cost stays unknown. The candidate is local and awaits review.
  [Engine issue #168](https://github.com/KingInYellows/yellow-goal/issues/168)
  is outside the pin. Recheck summary truncation, refusal approval IDs and
  interrupted finalization at the next release. Missing terminal evidence
  cannot establish success or absence of a candidate.

Out of scope: inspect / analyze / compile / the legacy `claude-code` executor.
Callers cannot select an executor, protocol, target, provider, raw argv, or
environment. `run-real` always uses `agx-claude-code` and protocol v2.
`src/provider-protocol.ts` holds the pure Provider Protocol v2 guards
(discovery, JSON Lines framing, run-event ordering, terminal/stderr/exit
agreement) as independent observable-data checks, never copied engine schemas.
`src/provider-process.ts` is the async engine child transport: closed stdin,
credential-free scratch HOME/TMPDIR, bounded stdout/stderr bytes, one absolute
deadline and AbortSignal shared by the `version`, `capabilities` and `run`
phases, SIGTERM then SIGKILL after 5 s (30 s for an approved run),
exactly-once settlement.
An approved run (`run-real`, `run-target-bound`) has used its approval, so
rejected or oversized output never SIGKILLs it. After a valid `run.start` the
engine finishes under its own caps. Before one, it gets SIGTERM. It also gets
SIGTERM when any spend record, even one after the rejected output, goes past the
approved attempts or v3 budget (`src/spend-watch.ts`). An oversized or
unparsable line that names the `run.spend` type counts once as a spend of
unknown cost, even if the field name or value uses JSON Unicode escapes.
Keep nested spend fields, but ignore an escaped quote inside a longer key.
Mask escape pairs before discarding the prefix of an oversized line.
Other garbage does not stop the run. SIGKILL waits 30 s after any SIGTERM
to an approved run, Ctrl-C and the deadline included, because the engine gives
its own process groups 5 s.

Count bytes through the newline before decoding UTF-8. Reading a literal em
space as Latin-1 makes a blank `exitClass` look like a failed attempt and
skips the budget check. Both validators and the watcher use `hasSpendStatus`
in `src/pin.ts` to recognize exact engine labels. Unknown labels count as
unmetered. The v2 watcher limits attempts to one. Its stream has no checked
dollar caps. A successful worker must report a cost (AGX-R12), even if
it is zero. Only a successful worker can reach verification. The engine
can fail before spawn or after a successful spend.
Keep `PINNED_SPEND_EXIT_CLASSES` in `src/pin.ts` matched to the release's
`SpendExitClass` and `AgentRunFailureClass`.

Check spend agreement as soon as a summary arrives. A later cancellation
must preserve that error. An interrupted stream without a summary still
reports a transport failure. Finish framing before accepting a zero-event
refusal.
Only the codes in `RUN_REFUSALS` in `src/errors.ts` can establish a refusal.
Recheck these against the pinned run command on each upgrade. In 0.5.0,
both real-run paths throw `RUN_CANCELLED` before consuming approval.
Later cancellation produces a worker failure with events. An unknown
error or a worker or verification failure without events requires a ledger
check. Omit an empty optional refusal ID in v2 and reject it in v3.
Errors raised after the approved run's process started (`onSpawned`) are
never `retryable`.
A run that could not be spawned keeps the usual advice. `engineStderr` names the
engine error code that ends stderr, in our own words (`ENGINE_ERRORS` in
`src/errors.ts`; update it with the pin). Engine-written stderr text is withheld
from it, because no pattern recognizes every secret. Refusal and preflight
messages pass through `redactSecrets`, which withholds text over 16,384
characters instead of cutting it.
Stub runs and probes request immediate SIGKILL on rejected output.
If a signal fails, keep the child under supervision. Preserve the first
failure, cancellation cause, stderr tail, spend watch and scratch directory
until close. If both signals fail, supervision can outlast the deadline.
After failure or cancellation, the two-second drain limit for inherited
pipes can start only once the child exits.
`runtime.runStub` applies the error precedence: transport, then a local
cancellation/deadline with a valid terminal agreement, then incompatible/invalid
protocol, then the engine terminal (`GOAL_RUN_*`). Results carry only the
validated summary and bounded scalar diagnostics.

## Tests

`pnpm --filter yellow-goal test` uses an explicit Node executable with a
test-only preload (`tests/fixtures/fake-engine.mjs`), so no shell fixture or
ambient engine is needed. Do not point tests at a product clone.

The blocking `Released Goal Engine Compatibility` CI job downloads the public
GitHub Release `v0.5.0` tarball, verifies its SHA-256 before installing it into
a temporary consumer with lifecycle scripts ignored, then runs
`tests/release-spend-labels.mjs` to compare spend labels and refusal codes
with the asset's declarations as text. The job verifies version, the v2 and v3 discovery
handshakes, offline target manifest rendering, create/validate, usage errors,
schema rejection and incompatible identity. Then `tests/release-protocol-smoke.mjs`
drives `run-stub` through the consumer CLI against that installed asset:
success, failed, budget-exhausted, the noninteractive DoD gate, the engine
timeout and a consumer-forwarded SIGTERM, with failing `claude`/`codex` traps
first on PATH and the scratch target's sentinel/HEAD/tree/status snapshotted
before and after. That job only spawns `--executor stub`. Engine artifact and
plugin versions are distinct identities even when their numbers coincide.
