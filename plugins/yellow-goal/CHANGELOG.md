# yellow-goal

## 0.5.3

### Patch Changes

- [#2293](https://github.com/KingInYellows/yellow-plugins/pull/2293)
  [`73e9db7`](https://github.com/KingInYellows/yellow-plugins/commit/73e9db73701212456bc291f1cb882f993d996dd4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Enforce the
  target-bound budget when a spend status contains only Unicode whitespace, even
  when the engine splits a character across writes.

- [#2323](https://github.com/KingInYellows/yellow-plugins/pull/2323)
  [`0c30d65`](https://github.com/KingInYellows/yellow-plugins/commit/0c30d650f3c208e7f6a5278eb50da692386713a3)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Group Goal CLI
  error redaction, diagnostics and exit codes in one helper.

- [#2181](https://github.com/KingInYellows/yellow-plugins/pull/2181)
  [`4939c6b`](https://github.com/KingInYellows/yellow-plugins/commit/4939c6bd4cd8bd788fc23f974987b5ec73ecaa2a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Fix the
  remaining error-reporting gaps for approved goal runs.
  - An engine message that is too long to check for credentials is withheld. It
    was cut first, which could leave the first words of a credential in the
    report.
  - A run that could not be started no longer says that the approval may be
    used. A failed attempt to stop a running engine no longer says that the
    engine could not be executed, and an unexpected error after the start no
    longer hides that the approval may be used.
  - The spend watch ignores lookalike types such as `run. spend`, and it treats
    a spend record that is not valid UTF-8 as a spend of unknown cost.
  - Engine messages can no longer contain the `---` that ends a quoted block.

- [#2294](https://github.com/KingInYellows/yellow-plugins/pull/2294)
  [`19793cd`](https://github.com/KingInYellows/yellow-plugins/commit/19793cd9f498b6e6d86bcd357767ec2f884e8727)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Treat unknown
  target-bound spend statuses as unmetered and request a stop, including when a
  blank character follows `success`. Only exact failure labels from the pinned
  engine may exceed the cap. Count a damaged or oversized spend even when its
  event type contains JSON Unicode escapes. Ignore an escaped quote in a longer
  field name so it cannot cause a false stop.

  Keep the ledger warning for a partial scratch-run event, a missing terminal
  stream or an unknown error code. Preserve a genuine refusal with an empty
  optional v2 approval ID and omit the ID. Reject an unknown scratch-run spend
  status, a success without a reported cost or a verification result after a
  failed worker. Preserve a contradictory summary's protocol error if the
  operator cancels before the process closes.

- [#2255](https://github.com/KingInYellows/yellow-plugins/pull/2255)
  [`0f7eb93`](https://github.com/KingInYellows/yellow-plugins/commit/0f7eb938c12edcb7cd2d7c9ba1dcb0ee93f01af0)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Redact
  unexpected run and spawn diagnostics, keep the original error for local
  debugging and escape report delimiters without changing decoded CLI results.

- [#2293](https://github.com/KingInYellows/yellow-plugins/pull/2293)
  [`73e9db7`](https://github.com/KingInYellows/yellow-plugins/commit/73e9db73701212456bc291f1cb882f993d996dd4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Keep
  supervising a running engine when a stop signal fails. Preserve the first
  error, cancellation cause and final stderr summary while watching spend and
  retaining scratch files until the engine exits.

- [#2275](https://github.com/KingInYellows/yellow-plugins/pull/2275)
  [`d3d5e28`](https://github.com/KingInYellows/yellow-plugins/commit/d3d5e284e4cf68ce2c3b807245903331639415be)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Document all
  three copies of the shared sibling plugin lookup.

## 0.5.2

### Patch Changes

- [#2101](https://github.com/KingInYellows/yellow-plugins/pull/2101)
  [`ea4b755`](https://github.com/KingInYellows/yellow-plugins/commit/ea4b755b0437dc50298576527c826151633fd00b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Finish the
  error reporting for approved runs. Once `/goal:run-real` or
  `/goal:run-target-bound` has started its run, no error advises a retry with
  the same approval, and `engineStderr` names the known engine error that ends
  the engine's stderr. The engine's own stderr text is withheld from it. A spend
  record that is oversized or unreadable now counts as a spend of unknown cost,
  so a target-bound run is asked to stop.

## 0.5.1

### Patch Changes

- [#2057](https://github.com/KingInYellows/yellow-plugins/pull/2057)
  [`3184f6b`](https://github.com/KingInYellows/yellow-plugins/commit/3184f6b2a65c84ea75be547afb43d2cff0403355)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - yellow-goal:
  `run-real` and `run-target-bound` no longer SIGKILL the engine when its output
  is rejected. The approval is already used by then, so the engine finishes (or
  stops cleanly) and writes its ledger and bundle before the command reports the
  protocol error.

  yellow-core: the Context7 cache helper works for projects outside Git on their
  own mount and gives up on a stuck `claude plugin list` after 10 seconds.

## 0.5.0

### Minor Changes

- [#2026](https://github.com/KingInYellows/yellow-plugins/pull/2026)
  [`cad7b9b`](https://github.com/KingInYellows/yellow-plugins/commit/cad7b9b0aa69d690df36d86abb5eca7511dbade6)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Install
  goal-gen 0.5.0 for the new user-only `/goal:run-target-bound` command. It
  previews an approved v3 manifest and reports cumulative spend and verified
  candidate evidence. The setup dashboard checks the new pin. Scratch and stub
  runs stay on v2.

## 0.4.3

### Patch Changes

- [#1984](https://github.com/KingInYellows/yellow-plugins/pull/1984)
  [`c33fce6`](https://github.com/KingInYellows/yellow-plugins/commit/c33fce60d384452642638c731ed625f9652c069a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Commands and
  skills no longer lose shell positional parameters when invoked with arguments.
  Claude Code replaces bare `$0`-`$9` in command and skill text with the
  arguments, so shell fences now use `${1}` and awk programs use `$(1)`
  (CLAUDE-418).

## 0.4.2

### Patch Changes

- [#1858](https://github.com/KingInYellows/yellow-plugins/pull/1858)
  [`afc20b7`](https://github.com/KingInYellows/yellow-plugins/commit/afc20b7b85092e62c76aa49eb6387b6a26d073aa)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Name the
  typed-only commands in a description Claude still sees (CLAUDE-341).
  `/ci:runner-cleanup` and `/goal:run-real` set
  `disable-model-invocation: true`, so their own descriptions are hidden. Asked
  in plain language, Claude now tells the user to type them instead of working
  around them.
  - yellow-ci: the `/ci:runner-health` description says disk cleanup is
    typed-only.
  - yellow-goal: the `/goal:run-stub` description says a real, paid run is
    typed-only.

## 0.4.1

### Patch Changes

- [#1768](https://github.com/KingInYellows/yellow-plugins/pull/1768)
  [`af70c7e`](https://github.com/KingInYellows/yellow-plugins/commit/af70c7ef54029a3746d031512cae75cecd1e0205)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Put the
  `/goal:request` and `/goal:setup` descriptions on one line, so
  Prettier-wrapped text cannot break their frontmatter.

## 0.4.0

### Minor Changes

- [`a3100cc`](https://github.com/KingInYellows/yellow-plugins/commit/a3100cc3191e8ed21edfd5b203c71d492bbbdfb6)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Pin the
  goal-gen engine to 0.4.0 (annotated tag `v0.4.0` at `63647f1`,
  `goal-gen-0.4.0.tgz` SHA-256 `e95639e3…ba78`). 0.4.0 splits the engine's
  models by role: extraction on Sonnet, action attempts on Haiku, and retries
  after a failed attempt on Sonnet. The approval-gated real run is unchanged.
  `/setup:all` now reports READY only for engine version 0.4.0.

## 0.3.2

### Patch Changes

- [`9792007`](https://github.com/KingInYellows/yellow-plugins/commit/9792007055fd59cfacba07908afadf8a2933239c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Find
  yellow-core's `lib/validate-fs.sh` in the version-suffixed plugin cache.
  `/goal:setup`, `/goal:run-stub` and `/goal:run-real` built the path as
  `${CLAUDE_PLUGIN_ROOT}/../yellow-core/...`, which resolves to
  `<marketplace>/yellow-goal/yellow-core/` in an installed cache and reported
  yellow-core missing even when it was installed. They now resolve it through a
  copy of yellow-review's `lib/sibling-plugin.sh`: source-tree sibling, then
  yellow-core's active install, then its newest cached version.

## 0.3.1

### Patch Changes

- [`37d7560`](https://github.com/KingInYellows/yellow-plugins/commit/37d7560966980205ba6c211a63af1d792049791e)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Make the
  runtime-protocol test helpers ignore a capture line the fake provider is still
  appending, so a poll no longer fails on half-written JSON.

## 0.3.0

### Minor Changes

- [`da6ccd4`](https://github.com/KingInYellows/yellow-plugins/commit/da6ccd47dedbe46c3c8df66c96915da22448cb91)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - feat: pin
  goal-gen 0.3.0 and speak provider protocol v2

  The yellow-goal consumer now pins the published `goal-gen-0.3.0.tgz` release
  and uses protocol v2 for capabilities discovery, the stub run, and a user-only
  `/goal:run-real` command. The real-run command displays the engine manifest,
  forwards an operator approval path, never passes `--yes`, and never mints an
  approval. Stub scenarios and their flag refusals are unchanged.

## 0.2.2

### Patch Changes

- [`bc2fc8c`](https://github.com/KingInYellows/yellow-plugins/commit/bc2fc8c8b2317c15204d3afb953fae788c6b511b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  docs(claude-md): refresh plugin CLAUDE.md files — document yellow-core's four
  lib/ Node modules and plugin-identity.sh, yellow-review's third script
  (file-line-counts), clarify yellow-goal's repo-root verify script path, drop
  changelog tags and dated round-trip narrative, and condense yellow-council's
  redaction limitation while removing its duplicate V2 Trajectory section.

## 0.2.1

### Patch Changes

- [`4909e5b`](https://github.com/KingInYellows/yellow-plugins/commit/4909e5be96eb02532880d7808287a02042fa59f4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - # Summary

  Docs-only: link yellow-goal README to the loop/graph lineage research note. No
  command, pin, or marketplace change.

## 0.2.0

### Minor Changes

- [`c9733b8`](https://github.com/KingInYellows/yellow-plugins/commit/c9733b8c3ba1c1bf27a7a1b07a8a15bfc9799325)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add the
  read-only `yellow-goal` engine bridge: `/goal:setup` probes a pinned
  `goal-gen` process (`version --json` vs `0.1.0`) and fail-closes on missing
  binary or mismatch; `/goal:request` wraps `request create` /
  `request validate`. The engine is spawned, never imported. Deterministic
  fake-process tests and a blocking public v0.1.0 release-artifact job cover the
  process contract, strict usage errors, identity checks, and bounded process
  termination.

- [`9133164`](https://github.com/KingInYellows/yellow-plugins/commit/9133164d923f58474af112d3103cb5d8f0f605ca)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Pin the
  released Yellow Goal engine `0.2.0` (annotated tag `v0.2.0`, public GitHub
  Release asset `goal-gen-0.2.0.tgz` with its SHA-256) and add the pure Provider
  Protocol v1 consumer guards: capability discovery validation, strict
  single-object and JSON Lines framing, run-event stream ordering, terminal
  summary/stderr/exit agreement, and additive protocol error codes with bounded
  diagnostics. The blocking public-artifact job now verifies the asset hash
  before installing it and performs the `capabilities --json` handshake.
  Existing `/goal:setup` and `/goal:request` behavior is unchanged; no run
  surface is exposed yet. Operators holding `goal-gen` 0.1.0 must reinstall the
  `goal-gen-0.2.0.tgz` release asset, because `/goal:setup` now fail-closes on
  the old version.

- [`dd3a2e6`](https://github.com/KingInYellows/yellow-plugins/commit/dd3a2e650b68d598e08577d47e85fe474528b9e6)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add the
  fixed-authority `/goal:run-stub` operation: an asynchronous engine process
  transport that probes `version` and `capabilities` against the pin, then runs
  exactly
  `run --executor stub --protocol v1 --stub-scenario <scenario> [--timeout-ms <n>] [--yes] -- <request>`
  with closed stdin, a credential-free scratch environment, bounded JSON Lines
  streaming, one absolute deadline, SIGTERM-then-SIGKILL cancellation and
  exactly-once settlement. Results carry only the validated terminal summary and
  bounded diagnostics. The blocking public-artifact job now also drives every
  stub scenario, the noninteractive gate, the engine timeout and a forwarded
  SIGTERM through the installed `v0.2.0` asset with real-provider traps and an
  unchanged scratch target. No executor, protocol, target or raw-argv selector
  is exposed; `/goal:setup` and `/goal:request` are unchanged. The yellow-core
  setup dashboard now names the `0.2.0` engine pin.

### Patch Changes

- [`3a91fdd`](https://github.com/KingInYellows/yellow-plugins/commit/3a91fdd4280345df04846374c93d95ae3d5b0fe6)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/goal:run-stub` hygiene: the test-only `GOAL_GEN_SCRATCH` override is
  stripped from the production CLI environment (scratch trees are always
  removed, and cleanup failures never mask the run outcome), the request-path
  allowlist counts bytes so a newline cannot slip past command substitution, the
  released-artifact smoke asserts every `git` exit status, and the security doc
  states the trusted local-executable boundary explicitly.

- [`84fa929`](https://github.com/KingInYellows/yellow-plugins/commit/84fa929fa619d0f14008750c80034a33b82a1aba)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Tighten
  `/goal:run-stub`: the zero-spend check now exempts only an actual
  `budget-exhausted` terminal (a budget-exhausted request that ended cancelled
  must report zero cost), and the command's request-path validation restores the
  explicit safe-character allowlist ahead of the canonical yellow-core check.
