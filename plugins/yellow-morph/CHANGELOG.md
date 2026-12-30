# Changelog

## 1.3.7

### Patch Changes

- [#2259](https://github.com/KingInYellows/yellow-plugins/pull/2259)
  [`bafb65c`](https://github.com/KingInYellows/yellow-plugins/commit/bafb65c1b27ff61940e7b665c32d2bedfbb82981)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Keep concurrent
  installers out during stale lock recovery. Protect prewarm handoff and release
  when the original lock has been replaced.

- [#2182](https://github.com/KingInYellows/yellow-plugins/pull/2182)
  [`efec238`](https://github.com/KingInYellows/yellow-plugins/commit/efec23896d8d7690775b351f281121ec06ebcdd9)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Close narrow
  races in the background locks.
  - The compound drain and capture locks are released only by the run that holds
    them. A drain or capture that ran past the stale limit no longer removes the
    lock of the session that replaced it, and a symlink at a lock path is
    removed without touching what it points to.
  - The Morph and ruvector install locks appear with their owner's pid already
    in them, so a paused installer can't lose its lock or overwrite the next
    one's.
  - Clearing a stale Morph install lock leaves it alone when another install has
    taken it in the meantime.

## 1.3.6

### Patch Changes

- [#1991](https://github.com/KingInYellows/yellow-plugins/pull/1991)
  [`1e99aa8`](https://github.com/KingInYellows/yellow-plugins/commit/1e99aa8c398963327670b09ecfdcb6782cb18cd2)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Move the MCP
  launchers and helper scripts from `bin/` to `scripts/` so these plugins can be
  used on claude.ai, which refuses a plugin with files in `bin/`
  (`claude plugin validate --strict` fails on it from Claude Code 2.1.336). MCP
  `command` paths, the cross-plugin `lc-cache-*` callers in yellow-core's
  best-practices-researcher, docs and tests now point at `scripts/`.

## 1.3.5

### Patch Changes

- [#1889](https://github.com/KingInYellows/yellow-plugins/pull/1889)
  [`3a81b27`](https://github.com/KingInYellows/yellow-plugins/commit/3a81b275b6663b87e3c044f5233db4b02026f644)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Pass proxy, CA
  and npm config variables through the sanitized `npm ci` environment so the
  morphmcp install works behind a TLS-intercepting proxy (cloud sessions). Both
  spellings of ALL_PROXY are supported. The installer selects npm settings by
  name and excludes npm credential variables, including OTPs.

## 1.3.4

### Patch Changes

- [#1844](https://github.com/KingInYellows/yellow-plugins/pull/1844)
  [`74fb064`](https://github.com/KingInYellows/yellow-plugins/commit/74fb064f474c77ff5a32ac3b60a0c4b4629dcbfe)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Keep the
  remaining directory locks exclusive on Ubuntu 26.04, whose uutils `mkdir` can
  tell several racing callers they created the same directory (CLAUDE-348).
  - yellow-core: the compound-staging drain lock and the Stop capture lock are
    held by whoever creates `<lock>/.owner` exclusively (`cs_lock_take`), and
    are released by renaming them aside first (`cs_lock_drop`). The `/setup:all`
    ruvector probe caps what it and any process it leaves behind can write at 2
    MiB, and still probes when `TMPDIR` is unusable.
  - yellow-morph and yellow-ruvector: the install locks, the ruvector model lock
    and its reclaim markers are claimed by an exclusive create of their `pid` or
    `.owner` file. A waiter reclaims a morph lock with an empty or invalid `pid`
    only when it is unchanged a second later, so an owner between its create and
    its write keeps the lock. The morph timeout hint now says `rm -rf`, since a
    held lock always contains its `pid` file.
  - yellow-ruvector co-edit locks: a lock whose `.owner` could not be created is
    removed at once, and an expired reclaim marker is renamed aside whole.
  - yellow-review: the ignored-file guard skips the empty `.owner` files of
    yellow-ruvector's co-edit lock and reclaim markers, which otherwise made
    `run-verify-command` refuse while a co-edit lock or marker existed.

## 1.3.3

### Patch Changes

- [`86b8e23`](https://github.com/KingInYellows/yellow-plugins/commit/86b8e23ea411f89c3f935ef1fc1fbdf0998c177d)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Document each
  plugin's shell tier under a consistent `**Shell libraries and zsh:**` note in
  its CLAUDE.md: which libraries are dual-shell or bash-only, and how blocks
  stay runnable under zsh.

## 1.3.2

### Patch Changes

- [`ac9831f`](https://github.com/KingInYellows/yellow-plugins/commit/ac9831f647b322c83d16db8489e028b5d3ffba6b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  docs(CLAUDE.md): currency sweep across all plugin CLAUDE.md files — fix stale
  counts and archived-plan paths, replace hardcoded Graphite conventions with
  the `/stack:status` provider rule, correct MCP tool namespaces and dependency
  tables, and add per-plugin Testing sections.

## 1.3.1

### Patch Changes

- [`14a8b21`](https://github.com/KingInYellows/yellow-plugins/commit/14a8b2149167b83ed02725555fba29d8120e5f61)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Quote
  `${CLAUDE_PLUGIN_ROOT}` in every hook command. Claude Code runs shell-form
  hook commands through `sh -c`, so an unquoted placeholder word-splits when the
  plugin cache lives under a path with a space and the hook fails open — a
  PreToolUse guard silently never runs. All commands now use
  `bash "${CLAUDE_PLUGIN_ROOT}/…"` / `node "${CLAUDE_PLUGIN_ROOT}/…"`, as the
  hooks reference recommends. `pnpm validate:plugins` (RULE 6) now errors on an
  unquoted or single-quoted placeholder, tokenises the script argument as one
  shell word (so `"${CLAUDE_PLUGIN_ROOT}"/x.sh` and interpreter flags parse),
  and applies its existence and containment checks to `node` entrypoints as well
  as `bash` scripts.

- [`3812fc6`](https://github.com/KingInYellows/yellow-plugins/commit/3812fc66ed19497a3d3d2fe9c24eefa496fca192)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Remove the
  `hooks/hooks.json` reference mirrors. Claude Code auto-discovers that file and
  also loads the inline `hooks` block in `plugin.json`, so every hook in these
  plugins was registered twice and startup printed
  `hooks.json: unknown key "_comment" ignored`. The inline `plugin.json` block
  (generated from `catalog/`) is now the only Claude-side hook source;
  `hooks/codex-hooks.json` is unchanged. `pnpm validate:plugins` (RULE 7) now
  errors on any `hooks/hooks.json`, with or without inline hooks.

## 1.3.0

### Minor Changes

- [#564](https://github.com/KingInYellows/yellow-plugins/pull/564)
  [`0494696`](https://github.com/KingInYellows/yellow-plugins/commit/04946963ccaaf93f8b1818a6232fe1a39ffab9c1)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Bump
  `@morphllm/morphmcp` pin 0.8.165 → 0.8.181 (latest npm release). Verified via
  an MCP `tools/list` probe per the upstream-pins bump checklist: 0.8.181
  exposes `edit_file` and `codebase_search` — the two tools the plugin
  namespaces (`mcp__plugin_yellow-morph_morph__edit_file` / `__codebase_search`)
  — plus `github_codebase_search`. The bump removes or renames nothing the
  plugin depends on, and the env-var surface is unchanged. Updates
  `plugins/yellow-morph/package.json`, `package-lock.json`, the root
  `pnpm-lock.yaml`, and the version reference in the plugin CLAUDE.md.

## 1.2.6

### Patch Changes

- [#555](https://github.com/KingInYellows/yellow-plugins/pull/555)
  [`28944cc`](https://github.com/KingInYellows/yellow-plugins/commit/28944cc6c578de973bb6d5904e7ffc76f3267172)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  fix(yellow-morph): align `/morph:setup` with start-morph.sh and canonicalize
  plugin paths (#270, #269)

  Two safety/UX fixes:
  - **`/morph:setup` strict `CLAUDE_PLUGIN_DATA`** (#270): the setup command no
    longer falls back to a default `$HOME/.claude/plugins/data/yellow-morph`
    path when `CLAUDE_PLUGIN_DATA` is unset. It now matches
    `bin/start-morph.sh`'s strict `${CLAUDE_PLUGIN_DATA:?}` behaviour, surfacing
    the unset-var failure during setup instead of installing to a path the MCP
    wrapper will refuse to read at runtime. Claude Code always sets this var for
    plugin commands; the previous fallback only existed for ad-hoc manual
    invocation outside Claude Code.
  - **`/morph:setup` npm output to stderr** (#270): `yellow_morph_do_install` is
    now invoked with `>&2` (matching the wrapper's pattern) instead of `2>&1`.
    Registry URLs, package metadata, and version chatter stop landing in the
    Claude Code conversation log on successful install; failures remain visible
    because the function's exit code is what the caller checks.
  - **`yellow_morph_validate_paths` realpath canonicalization** (#269): the
    path-prefix guards in `lib/install-morphmcp.sh` now canonicalize
    `CLAUDE_PLUGIN_ROOT` and `CLAUDE_PLUGIN_DATA` via `realpath -m` before the
    prefix-string match. This closes a traversal gap where a value like
    `$HOME/../../etc` would pass the naive `"$HOME/*"` glob on its raw form.
    Uses a capability test (`if canonical=$(realpath -m ... 2>/dev/null)`)
    instead of a presence test so BSD-realpath hosts (stock macOS without GNU
    coreutils) silently fall back to the raw prefix check rather than erroring
    on the unsupported `-m` flag.

  New tests: `tests/integration/install-morphmcp.test.ts` covers all five
  branches of `yellow_morph_validate_paths` (traversal rejection, clean pass,
  unset var, out-of-bounds path, realpath-unavailable fallback).

  Source: PR #259 multi-agent review (security-sentinel L2/L3, code-reviewer P3,
  comment-analyzer P3).

## 1.2.5

### Patch Changes

- [#532](https://github.com/KingInYellows/yellow-plugins/pull/532)
  [`be06a57`](https://github.com/KingInYellows/yellow-plugins/commit/be06a571a9e8817870eec61b5844aec3c5182163)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - fix: remediate
  7 security-debt patterns across 6 plugins and root scripts

  Targeted fixes for the security-debt findings (006, 009, 017, 022, 023,
  032, 033) from the 2026-05-13 audit.
  - **006** `yellow-research/scripts/install-ast-grep.sh`: replace `curl … | sh`
    with download-to-temp over `--proto =https`, shebang sanity-check, then
    execute the local copy. The uv installer URL is version-pinned for
    reproducibility.
  - **009** `scripts/export-ci-metrics.sh`: allowlist-validate `STAGE` /
    `STATUS` and validate `ADDITIONAL_LABELS` key/value pairs before they are
    embedded in Prometheus label output — prevents label injection.
  - **017** `yellow-devin/commands/devin/delegate.md`: validate the git remote
    URL format and wrap the gathered Repository/Branch context in
    `--- begin/end repository context (reference only) ---` fencing before it
    enters the Devin task prompt.
  - **022** `yellow-composio/hooks/check-mcp-url.sh`: drop the brittle hardcoded
    cache-path fallback for `CLAUDE_PLUGIN_ROOT` — skip the credential-status
    write when it is unset rather than guessing a path.
  - **023** `yellow-ci/hooks/scripts/session-start.sh`: hash the `$PWD`-derived
    cache key (md5, 32 chars) so deeply-nested paths cannot exceed the 255-byte
    filename limit and break the cache path.
  - **032** `gt-workflow/hooks/check-commit-message.sh`: extend the `-m` grep to
    also match single-quoted arguments — `-m 'feat: x'` previously bypassed
    conventional-commit enforcement entirely.
  - **033** `yellow-morph/lib/install-morphmcp.sh`: validate `owner_pid` is
    numeric before `kill -0`, treating an empty/corrupt pid file as a stale lock
    instead of passing garbage to `kill`.

  Gates: `pnpm validate:plugins`, yellow-ci Bats (147), shellcheck, bash -n —
  all green.

## 1.2.4

### Patch Changes

- [`c3cdfdb`](https://github.com/KingInYellows/yellow-plugins/commit/c3cdfdb5a2c0d260e32096a524c4712fe277d019)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add `$schema`
  pointer to all remaining plugin manifests:
  `https://json.schemastore.org/claude-code-plugin-manifest.json`

  Per https://code.claude.com/docs/en/plugins-reference, Claude Code's plugin
  loader ignores this field at load time, but editors and IDEs use it for
  autocomplete and inline validation against the official remote validator
  schema. yellow-core received the pointer earlier in the stack as a
  single-plugin probe; this PR extends it to the other 17.

  Also documents local vs remote validator divergence in CONTRIBUTING.md with a
  recipe for empirical install testing (`claude plugin validate`,
  `claude --plugin-url`, fresh-install probe). The `claude plugin validate` CI
  integration is deferred to a follow-up PR pending CI runtime evaluation.

## 1.2.3

### Patch Changes

- [`40f6767`](https://github.com/KingInYellows/yellow-plugins/commit/40f67673bca785741114c05aba73b8445e20ce72)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Apply
  mechanical audit followups (2026-05-07 audit):
  - **C-02 (yellow-core):** update three legacy 2-segment `subagent_type:`
    references in `commands/workflows/plan.md` lines 90/98/132 to the 3-segment
    runtime form (`yellow-core:research:repo-research-analyst`,
    `yellow-core:research:best-practices-researcher`,
    `yellow-core:workflow:spec-flow-analyzer`). Clears three INFO warnings from
    `pnpm validate:agents`.
  - **M-02 (yellow-morph):** mark `hooks/scripts/prewarm-morph.sh` as
    executable. The hook already worked because `bash script.sh` was the
    invocation form, but the missing `+x` bit raised a WARNING in
    `pnpm validate:schemas`.
  - **C-01 (gt-workflow):** document the un-namespaced command convention
    exception in `CLAUDE.md`. The seven gt-workflow commands ship without the
    `namespace:verb` prefix intentionally — they predate the namespacing
    convention. No behavior change; documentation only.

  Companion to PR #436 (X-02 validator fix) and the broader audit followups plan
  at `plans/audit-followups-2026-05-07.md`.

- [`9977b28`](https://github.com/KingInYellows/yellow-plugins/commit/9977b280f2fab42d4c4627dc2ead0d4d09331d45)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - H-01 (audit
  2026-05-07): run yellow-morph SessionStart prewarm in a detached background
  subshell. The previous synchronous form held the session-start critical path
  for up to 30s while `npm ci` installed `@morphllm/morphmcp` into
  `${CLAUDE_PLUGIN_DATA}/node_modules/` — single largest user-visible perf cost
  in the marketplace.

  The refactored hook spawns the install work in a detached subshell
  (`( ... ) >/dev/null 2>&1 & disown`) and yields to Claude Code in <10ms on the
  parent. The subshell owns the install lock and trap-releases on EXIT, so the
  parent's early exit does not orphan the lock. SessionStart timeout reduced
  from 30s to 5s in `plugin.json` and `hooks/hooks.json` (both kept in sync per
  drift check).

  **Trade-off:** if the user invokes a morph tool within ~30s of session start
  on a slow connection, they may still hit a cold cache — `bin/start-morph.sh`
  runs install synchronously as the correctness fallback. The hook is purely an
  optimization; missing the async window is no worse than not having the hook at
  all.

  Companion: also marks `prewarm-morph.sh` executable (M-02 backport — the chmod
  also lands in PR #437; this PR carries it because PR 3 branched off main,
  parallel topology).

## 1.2.2

### Patch Changes

- [`d877603`](https://github.com/KingInYellows/yellow-plugins/commit/d877603f548d2154e590eb8fad393bc298beed30)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Fix
  `hooks/hooks.json` shape so Claude Code 2.1.131+ can load the plugin's
  `SessionStart` prewarm hook.

  The reference file had `SessionStart` at the top level instead of nested under
  a `"hooks"` key. Recent Claude Code releases auto-discover and validate
  `hooks/hooks.json` against `{ hooks: Record<EventName, …> }`, so the plugin
  failed `/doctor` with
  `Hook load failed: expected "record", received undefined at path ["hooks"]`.
  The inline `hooks` block in `plugin.json` is unchanged; only the reference
  file was rewrapped to match the schema and the shape used by every other
  plugin in this repo (gt-workflow, yellow-ci, yellow-debt, yellow-ruvector).

## 1.2.1

### Patch Changes

- [#386](https://github.com/KingInYellows/yellow-plugins/pull/386)
  [`8496a31`](https://github.com/KingInYellows/yellow-plugins/commit/8496a313eec4e9c0953357f6365dee760dfdc3c2)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - # Fix
  `userConfig` manifest validator drift — add required `type` and `title`

  Add `"type": "string"` and `"title": "<sentence-case label>"` to every
  `userConfig` entry in the four plugins that declared user-supplied
  credentials. The Claude Code remote validator (surfaced via `claude doctor`)
  rejects any `userConfig` entry missing either field; local CI was passing
  because `schemas/plugin.schema.json` made `type` optional and used `label`
  instead of `title`.

  Affected entries (7 total):
  - `yellow-devin`: `devin_service_user_token`, `devin_org_id`
  - `yellow-research`: `perplexity_api_key`, `tavily_api_key`, `exa_api_key`
  - `yellow-morph`: `morph_api_key`
  - `yellow-semgrep`: `semgrep_app_token`

  Companion changes outside the plugins (no changeset needed — repo root):
  - `schemas/plugin.schema.json` — `userConfigEntry` tightened: `type` and
    `title` now required, `type` enum extended with `directory` and `file`
    (parity with remote validator), unused `label` property removed, dead
    `allOf` branch (the `if not required type` fall-through) removed,
    `directory`/`file` default-type-string constraint branches added.
  - `scripts/validate-plugin.js` — RULE 9 added: hand-rolled `userConfig`
    enforcement (per-entry `type` enum check + `title` non-empty string check).
    The repo's local CI does not currently AJV-load `plugin.schema.json`, so
    script-level enforcement is what actually catches this drift before
    `claude doctor`.
  - `docs/solutions/build-errors/userconfig-type-title-remote-validator-drift.md`
    — new solutions doc cross-referencing the prior `changelog`/`repository`
    drift incidents.

  **Behavior change for users:** `sensitive: true` (or `false` for
  `devin_org_id`) is preserved verbatim — keychain storage and credential
  masking are unchanged. The new `title` field is a UI label only; it never
  carries the credential value. Plugin install behavior is unchanged for
  existing users; the change unblocks fresh installs that hit the strict remote
  validator.

## 1.2.0

### Minor Changes

- [`4d034f2`](https://github.com/KingInYellows/yellow-plugins/commit/4d034f26117da84d15707094fe8970210ad76bee)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - yellow-morph:
  migrate Morph API key from shell `MORPH_API_KEY` to plugin `userConfig`
  (Claude Code prompts at plugin-enable time and stores in the system keychain).
  Shell `MORPH_API_KEY` remains supported as a power-user fallback. Ship
  `bin/start-morph.sh` wrapper and a SessionStart prewarm hook that install
  `@morphllm/morphmcp@0.8.165` into `${CLAUDE_PLUGIN_DATA}` — serialized via an
  atomic `mkdir`-lock so wrapper and hook cannot run concurrent `npm ci`. Fix
  `ENABLED_TOOLS` no-op (morphmcp ignores it; switch to
  `DISABLED_TOOLS=github_codebase_search`). Correct WarpGrep tool name from the
  non-existent `warpgrep_codebase_search` to `codebase_search`.

  yellow-core: update `setup:all` classification probe so yellow-morph is
  detected via the renamed `codebase_search` tool, and refresh the
  mcp-integration-patterns skill to reference the new tool name.

  yellow-research: rename the `filesystem-with-morph` global MCP probe in
  `/research:setup` to `codebase_search` (current name), with
  `warpgrep_codebase_search` retained in `allowed-tools` as a backward-
  compatibility hedge for users still on an older global MCP version.

### Patch Changes

- [`4d034f2`](https://github.com/KingInYellows/yellow-plugins/commit/4d034f26117da84d15707094fe8970210ad76bee)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Hardening of
  the @morphllm/morphmcp install path:
  - Extract shared install primitives into
    `plugins/yellow-morph/lib/install-morphmcp.sh` (path validation, mkdir-lock,
    npm ci wrapper, cleanup). `bin/start-morph.sh`,
    `hooks/scripts/prewarm-morph.sh`, and `/morph:setup` Step 3 now source the
    lib instead of each carrying its own copy of the install protocol — single
    source of truth for the install contract.
  - Add stale-lock recovery to the mkdir install lock: each holder writes its
    PID into `$LOCK_DIR/pid` on acquisition. Subsequent acquirers detect a dead
    owner via `kill -0` and clear the lock once before retrying. Recovers
    automatically from SIGKILL / OOM of a prior holder instead of forcing 20s of
    timeout-then-manual-cleanup on every later install.
  - Tighten the npm ci environment from `unset MORPH_API_KEY` to `env -i` with
    an explicit allowlist (HOME, PATH, NPM_CONFIG_USERCONFIG,
    NPM_CONFIG_GLOBALCONFIG, NPM_CONFIG_PREFIX). Postinstall scripts in
    transitive deps no longer inherit any session secrets — not just
    MORPH_API_KEY but also ANTHROPIC_API_KEY, GITHUB_TOKEN, and anything else
    exported into Claude Code's process environment.

All notable changes to this plugin are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [1.1.0] - 2026-04-17

### Changed (breaking)

- **Config surface: `MORPH_API_KEY` now read from `userConfig`, not shell env.**
  Claude Code prompts for the key at plugin-enable time and stores it in the
  system keychain (or `~/.claude/.credentials.json` on minimal Linux). Fresh
  installs no longer require a `MORPH_API_KEY` export before launching Claude
  Code, and no longer require a Claude Code restart after setup. Power-user
  fallback via a shell `MORPH_API_KEY` export is also supported in 1.1.0 —
  `bin/start-morph.sh` resolves the userConfig value first, then falls through
  to the shell env var when userConfig is empty.
- **MCP pin bumped from `@morphllm/morphmcp@0.8.110` to `0.8.165`** (55 versions
  of upstream fixes).

### Fixed

- **`edit_file` tool was silently disabled.** morphmcp disables `edit_file` by
  default; the plugin had been setting the (non-existent) `ENABLED_TOOLS` env
  var, which is silently ignored. Switched to
  `DISABLED_TOOLS=github_codebase_search` so both `edit_file` and
  `codebase_search` (the two tools the plugin advertises) are now actually
  exposed.
- **Tool name corrected: `warpgrep_codebase_search` → `codebase_search`.** The
  `warpgrep_` prefix does not exist in morphmcp 0.8.165. References updated
  across CLAUDE.md, README, `/morph:status`, and the `mcp-integration-patterns`
  skill. The `mcp__plugin_yellow-morph_morph__edit_file` and
  `mcp__plugin_yellow-morph_morph__codebase_search` names are what agents should
  call going forward.

### Migration

- Existing users: run `claude plugin update yellow-morph@yellow-plugins`. Claude
  Code detects the new `userConfig` field and prompts for the key on next plugin
  enable. Answer the prompt to migrate.
- If your prior setup relied on
  `mcp__plugin_yellow-morph_morph__warpgrep_codebase_search`, agents invoking
  the old name will fail — update the call site to
  `mcp__plugin_yellow-morph_morph__codebase_search`.

---

## [1.0.0] - 2026-03-03

### Added

- Initial release — Morph Fast Apply and WarpGrep integration via MCP server
- `/morph:setup` command for prerequisites and API key configuration
- `/morph:status` command for API health and MCP tool availability
- CLAUDE.md with tool preference rules and domain separation guidance
- Cross-plugin hints in yellow-core, yellow-review, yellow-debt, yellow-ci
- Updated yellow-research to reference yellow-morph as preferred WarpGrep source

---

**Maintained by**: [KingInYellows](https://github.com/KingInYellows)
