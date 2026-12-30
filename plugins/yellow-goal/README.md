# yellow-goal

Claude Code bridge to the yellow-goal engine: read-only request operations, a
zero-spend stub run, and user-only approved runs that can spend.
Installs as `yellow-goal@yellow-plugins` and talks to `goal-gen` **as a
process**.

## Installation

```text
/plugin marketplace add KingInYellows/yellow-plugins
/plugin install yellow-goal@yellow-plugins
```

Put a pinned `goal-gen` binary on PATH (GitHub Release tarball
`goal-gen-0.5.0.tgz` from annotated tag `v0.5.0`; URL and SHA-256 in
`src/pin.ts`), then run `/goal:setup`.

## Commands

- `/goal:setup` — probe `goal-gen version --json` against pin `0.5.0`
- `/goal:request` — `request create` / `request validate`
- `/goal:run-stub` — one deterministic, zero-spend Provider Protocol v2 stub
  scenario (`success`, `failed`, `budget-exhausted`, `await-cancel`) through the
  pinned engine; reports the validated terminal summary only
- `/goal:run-real` — user-only real run. Displays the engine-rendered manifest,
  forwards an operator approval path, never passes `--yes`, never mints an
  approval, and reports spend and the bundle path when the outcome has them
- `/goal:run-target-bound` — user-only v3. Preview the approved manifest,
  then report each attempt, cumulative spend (unknown if unmetered), scope
  changes and the evidence bundle. Only verification success returns a local
  candidate branch and commit for the operator to review.

Follow the [0.5.0 operator instructions](https://github.com/KingInYellows/yellow-goal/blob/v0.5.0/goal-gen/docs/operator-target-bound-run.md)
on Linux. Supply the request file, `--approval`, base SHA, prompt, paths,
checks, tools, authentication mode, caps and evidence flags from the
operator's approval. The command supplies the executor, protocol and
target-bound switch itself. It passes the preview hash back to the bridge
as `--expected-manifest-hash`. A changed rendering stops before the worker.
Keep request, approval, bundle and ledger paths
relative to the current directory. Evidence must stay outside the target.
Start Claude from a common parent with the target in `target/` and the
bundle and ledger in a separate `evidence/` directory. The preview checks
both tool lists against the request.

The bridge checks each target-bound spend against the status labels in
goal-gen 0.5.0. Only an exact failure label, such as `budget` or `wall-clock`,
allows a cost above the cap. For a missing or unknown status, including
`success` with a blank suffix, the bridge treats the cost as unknown,
rejects the record and asks the engine to stop.

On damaged or oversized lines, the bridge counts a `type` field naming
`run.spend` once, even inside a nested object. A quote inside a longer
field name such as `note"type` does not consume an attempt.

Scratch runs use the same status labels and allow one attempt. Only a
successful worker with a reported cost, including zero, can reach
verification. If a failed or unmetered worker appears to have reached
verification, the bridge reports a protocol error and asks you to
check the ledger. A later cancellation preserves that error.

No plugin command issues an approval. A subscription login alone does not
guarantee included usage.

If the approved process cannot start, follow the reported setup or transport
advice. Once it starts, an unexpected failure can mean the approval was used
and money was spent. Check the ledger and bundle before seeking a new approval.
Error reports omit oversized run identifiers to avoid disclosing fragments of
sensitive values.

An incomplete first event, an unknown error code or a missing event stream
after worker or verification failure leaves spend uncertain. Check the
ledger even if no spend was shown.
A scratch run can still report a genuine refusal when its optional approval
ID is empty. The bridge omits that ID from the report.

This plugin spawns the engine's version, capabilities (v2 or v3),
request-create, request-validate, stub `run --executor stub --protocol v2`,
manifest and approved `run` operations with `agx-claude-code`.
The real-run executor id is fixed; callers cannot select `--executor claude-code`
or a protocol. It never invokes `analyze` or `claude -p`, and never imports
yellow-goal source. Every request probes the pinned artifact version before
proceeding. The plugin version and engine version are independent release
identities.

If the engine cannot be stopped, the bridge keeps watching it until it
exits. The command can stay open past its deadline if the operating system
rejects both signals. Check the spend ledger and evidence bundle before
considering another run. An approval may already have been consumed.

## See also

- [Loop/graph lineage note](../../docs/research/2026-09-17-loop-graph-vs-yellow-harness.md)
  — community Loop Engineering, ADK 2, and goal-gen GOAP are three lineages.
  Mappings are analogous, not identity. This plugin remains a process bridge
  (`/goal:setup`, `/goal:request`, `/goal:run-stub`, `/goal:run-real`, `/goal:run-target-bound`).
