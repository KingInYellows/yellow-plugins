# yellow-cursor

## 0.3.2

### Patch Changes

- [#2342](https://github.com/KingInYellows/yellow-plugins/pull/2342)
  [`8e26b4a`](https://github.com/KingInYellows/yellow-plugins/commit/8e26b4ab7f28781c3baa57f4445459e4a4766f24)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Keep an
  unresolved launch's record until its own run settles it, so a follow-up, an
  archive or the cancel of another run can no longer free its key for a second
  launch. A follow-up now gets its own record beside an unresolved launch, and
  one that reuses that launch's key is refused before it is sent. A launch keeps
  only an agent ID that the other commands accept, and wrongly typed optional
  fields from Cursor are dropped.

## 0.3.1

### Patch Changes

- [#2214](https://github.com/KingInYellows/yellow-plugins/pull/2214)
  [`b137ea1`](https://github.com/KingInYellows/yellow-plugins/commit/b137ea158af0172a4d7ae961db811a66dc490fdc)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Clarify reuse
  of the Cursor launch key. Carry the key returned by the plan through the
  confirmed launch and every retry of the same attempt.

- [#2272](https://github.com/KingInYellows/yellow-plugins/pull/2272)
  [`855cc1d`](https://github.com/KingInYellows/yellow-plugins/commit/855cc1d867b505fd10b0144e1c03cdac240d6810)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Refuse
  unverifiable Cursor retries and explain how to reconcile older drafts. Reject
  redacted keys, separate diagnostics from response data, and distinguish usage
  errors from sends that may have reached Cursor.

- [#2295](https://github.com/KingInYellows/yellow-plugins/pull/2295)
  [`07669e7`](https://github.com/KingInYellows/yellow-plugins/commit/07669e73173f62d6b95f9045a74be9fbc7dbd390)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Prevent
  concurrent Cursor sends even when two callers both appear to create the draft
  lock. Keep uncertain sends available for reconciliation after a later refusal
  or a local state failure. Check the original key before retrying and report
  invalid arguments as usage errors.

- [#2201](https://github.com/KingInYellows/yellow-plugins/pull/2201)
  [`3a343ae`](https://github.com/KingInYellows/yellow-plugins/commit/3a343ae9d22c0e0e5c93eec5cceacb175990328e)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Make retries
  safer. `/cursor:follow-up` refuses a retry with another prompt or agent ID,
  `/cursor:delegate` says when a launch ended without a result, and two Devin
  comment calls at once no longer post the comment twice.

- [#2196](https://github.com/KingInYellows/yellow-plugins/pull/2196)
  [`a6554a9`](https://github.com/KingInYellows/yellow-plugins/commit/a6554a9664c7c20c7f351f66f9fc5ffd21e52792)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/devin:message`, `/devin:review-prs`, `/cursor:delegate` and
  `/cursor:follow-up` pass the message or prompt through a file. Pasted text and
  review findings no longer go through shell source, and the send steps no
  longer read variables from an earlier Bash call, which were empty. After an
  uncertain send to Devin the commands ask before sending again. A Cursor launch
  is refused unless its key, options and prompt match the dry run.

- [#2272](https://github.com/KingInYellows/yellow-plugins/pull/2272)
  [`855cc1d`](https://github.com/KingInYellows/yellow-plugins/commit/855cc1d867b505fd10b0144e1c03cdac240d6810)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Lock each
  Cursor draft through key selection, sending and cleanup so two overlapping
  follow-ups cannot send the same prompt under different keys.

- [#2224](https://github.com/KingInYellows/yellow-plugins/pull/2224)
  [`e813a5f`](https://github.com/KingInYellows/yellow-plugins/commit/e813a5ff0a16d5983ae3d0da9c4b179e95fb138a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Shorten
  yellow-cursor descriptions and lead with the task that selects each entry.
  Separate a confirmed new launch from follow-ups, run status and artifacts.

## 0.3.0

### Minor Changes

- [`8e64f62`](https://github.com/KingInYellows/yellow-plugins/commit/8e64f621fbdc5feffd5ca3a4382043dc3e5eb7d4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  host-neutral offline Cursor plan validation and bounded local Codex readiness
  skills. Preserve the remote-spend, credential, recursion and memory
  boundaries; neither skill launches remote agents or makes a nested model
  request.

## 0.2.4

### Patch Changes

- [`dab83f3`](https://github.com/KingInYellows/yellow-plugins/commit/dab83f3d724ea89bde1e86117ffbcbe324487a58)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Mark the units
  yellow-jules copies (`validateRef`, `validateIdempotencyKey`,
  `assertNoSecretShapedValues`, `redactDeep`, `resolveDataDir`, `AppError`,
  `makeAppError`) with `// replica:` comments so a drift check keeps the copies
  identical. Comment-only change; no behavior change.

## 0.2.3

### Patch Changes

- [`ac9831f`](https://github.com/KingInYellows/yellow-plugins/commit/ac9831f647b322c83d16db8489e028b5d3ffba6b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  docs(CLAUDE.md): currency sweep across all plugin CLAUDE.md files — fix stale
  counts and archived-plan paths, replace hardcoded Graphite conventions with
  the `/stack:status` provider rule, correct MCP tool namespaces and dependency
  tables, and add per-plugin Testing sections.

## 0.2.2

### Patch Changes

- [`e239b34`](https://github.com/KingInYellows/yellow-plugins/commit/e239b3462d7c65e866d87dc27197b0167dc0e0d7)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Rename the
  skill frontmatter key `user-invokable` to `user-invocable` in every SKILL.md.
  Claude Code (verified against 2.1.259) parses only `user-invocable`; the `k`
  spelling this repo standardised on was silently ignored, so every internal
  skill declared `user-invokable: false` still appeared in the `/` menu. The
  validator gains RULE 20 (error tier) rejecting the old key so it cannot creep
  back through stale templates.

## 0.2.1

### Patch Changes

- [#729](https://github.com/KingInYellows/yellow-plugins/pull/729)
  [`828e5c7`](https://github.com/KingInYellows/yellow-plugins/commit/828e5c741289c685e268d35082af6f7a7afd4faf)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Fix three
  defects in the Cursor delegation surface that survived onto `main`.

  `delegate`'s `--max-active` cap could be exceeded: the active-agent sweep
  stopped after a fixed page bound and returned the partial count as if it were
  the total, so an account with more pages of cloud agents silently undercounted
  and a billable launch was authorized past the configured cap. The sweep now
  fails closed with `CURSOR_CONCURRENCY_LIMIT` when the listing is still
  paginating at the bound. Archived agents remain **in** the concurrency count
  whenever their status is still `running`: `/cursor:archive --force` archives
  an agent without cancelling its run, so force-archiving hides an agent from
  the default listing but never frees a `--max-active` slot. Only the agent's
  status gates the count, so archived-and-finished agents cost nothing.

  `/cursor:archive` did not actually hide anything: the adapter always requested
  archived agents, so they stayed in `/cursor:list` despite the archive and
  unarchive command contracts promising the opposite. Archived visibility is now
  caller-driven — excluded from the default listing only, and included both for
  canonical-id reconciliation (which must still find an agent archived between
  `send()` and the sweep) and for the concurrency sweep described above — and
  opt-in via `/cursor:list --archived`.

  `/linear:delegate`'s launch step consumed shell variables assigned in earlier
  Bash calls, which do not persist, and derived `CURSOR_REPO_URL` after the
  block that used it. The derivation now precedes the launch and every required
  value is asserted non-empty first, so a missing plugin root or empty
  delegation packet fails loudly instead of launching a billable agent with no
  instructions.

## 0.2.0

### Minor Changes

- [#726](https://github.com/KingInYellows/yellow-plugins/pull/726)
  [`575f8cd`](https://github.com/KingInYellows/yellow-plugins/commit/575f8cd83ab3afc63174af8254029b7070957876)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Initial release
  of yellow-cursor: Cursor Cloud Agents integration built on an exact-pinned
  `@cursor/sdk@1.0.28` typed TypeScript runtime with a deterministic JSON CLI.
  Ten commands (`/cursor:setup`, `delegate`, `list`, `status`, `follow-up`,
  `cancel`, `artifacts`, `usage`, `archive`, `unarchive`) model Cursor's durable
  Agent and per-prompt Run as distinct entities, confirm before every billable
  launch, protect retries with HTTP-level idempotency keys plus local
  reservations and remote reconciliation, cap per-repository concurrency, deny
  nested delegation, redact credentials on every output path, and store only
  prompt digests in an atomic, symlink-safe local index. Permanent agent
  deletion is intentionally absent from the surface. yellow-cursor is also the
  first Cursor-native generated distribution pilot (`.cursor-plugin/` artifacts
  emitted from the neutral catalog).
