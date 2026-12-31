# Changelog

## 4.2.15

### Patch Changes

- [#2340](https://github.com/KingInYellows/yellow-plugins/pull/2340)
  [`b24317f`](https://github.com/KingInYellows/yellow-plugins/commit/b24317fdd921b96aef429ba901c8a6d40e9ff3d3)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/semgrep:fix`
  now says in the approval question that an approved fix is committed and
  pushed. It also saves local edits to the file under a private ref, not in the
  shared stash list, and restores only that file, only once.

- [#2350](https://github.com/KingInYellows/yellow-plugins/pull/2350)
  [`4e0519d`](https://github.com/KingInYellows/yellow-plugins/commit/4e0519db03b8745c4e34c916aac27123854c4ecc)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/semgrep:fix`
  no longer loses a save made while it sets local edits aside. It restores edits
  only in the worktree they came from, and leaves the file alone when they
  overlap the fix, so a batch can go on.

## 4.2.14

### Patch Changes

- [#2220](https://github.com/KingInYellows/yellow-plugins/pull/2220)
  [`39bd3dc`](https://github.com/KingInYellows/yellow-plugins/commit/39bd3dccaaa70ce6eb84d74577c16fb0b1dcf654)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Clarify stash
  restoration on each fix exit. Restore the Step 5 stash on exit unless a later
  step explicitly requires keeping it. Leave unrelated stashes alone.

- [#2174](https://github.com/KingInYellows/yellow-plugins/pull/2174)
  [`d11da9c`](https://github.com/KingInYellows/yellow-plugins/commit/d11da9c5d1f304bd5ff70d0dcc58be374671636a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Stop losing
  findings, drafts and queued updates when something goes wrong.
  - `/debt:audit` checks every finding in a scanner's result. A malformed
    finding counts as a failed scan, so the pending todos of that category are
    kept. When a deleted todo can't be put back, the audit stops and names the
    folder that still holds it.
  - `/semgrep:fix` shows, applies and commits the same frozen copy of the fix,
    and the commit holds only the fixed file. With Graphite it now also submits,
    and it stops when other files are staged.
  - `/browser-test:test`, `/browser-test:explore` and `/browser-test:report` run
    one at a time in a checkout. A draft issue stays marked as unconfirmed
    unless GitHub clearly created nothing, and a lock left by a stopped run is
    taken over.
  - The ruvector memory manager flushes its queue through a script. The counts,
    the digest and the entries come from one copy, only one flush can run, and
    entries added during a flush are kept.

- [#2197](https://github.com/KingInYellows/yellow-plugins/pull/2197)
  [`0fa628f`](https://github.com/KingInYellows/yellow-plugins/commit/0fa628fe6f0123ca3f3d6740a5e76247ccfdbb96)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Refresh plugin
  READMEs, CLAUDE.md files and reference docs so they match the current code.

- [#2266](https://github.com/KingInYellows/yellow-plugins/pull/2266)
  [`0637ecd`](https://github.com/KingInYellows/yellow-plugins/commit/0637ecdfd51b00eca26c800fd081f44f567f6355)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Test that a
  failed Graphite submission keeps the local commit and a hook that changes the
  approved fix blocks GitHub submission.

- [#2229](https://github.com/KingInYellows/yellow-plugins/pull/2229)
  [`59ec054`](https://github.com/KingInYellows/yellow-plugins/commit/59ec0547fc3a67ba6c4ad8f3871eab1891166abf)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Shorten
  yellow-semgrep descriptions and lead with the task that selects each entry.
  Separate one finding by ID from batch work, status and scan requests.

- [#2270](https://github.com/KingInYellows/yellow-plugins/pull/2270)
  [`c6216fc`](https://github.com/KingInYellows/yellow-plugins/commit/c6216fcfc557ce5e863097124449a97bd6adf4b4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Warn about
  shared stashes when a dirty target blocks a fix. Document how to check for an
  earlier restore and recover by object ID.

## 4.2.13

### Patch Changes

- [#2153](https://github.com/KingInYellows/yellow-plugins/pull/2153)
  [`719b220`](https://github.com/KingInYellows/yellow-plugins/commit/719b220328814e362b7426233f845033ab3f8271)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Approvals now
  cover exactly what was shown.
  - `/debt:audit` replaces the pending todos only of categories whose scanner
    finished with a valid v2.0 result. The findings of a failed or partial
    scanner are kept, a todo edited during the delete is put back, and a second
    question shows the new list.
  - `/debt:fix` names the receiving branch, lists files that changed while the
    fixer ran, says when the todo is closed, and cleans up when the todo was
    closed meanwhile.
  - `/semgrep:fix` makes every fix on a private copy and writes only the change
    you approved. It stops when the file, branch or commit changed since the
    proposal.
  - `/browser-test:test` and `/browser-test:explore` no longer offer issues from
    an earlier run's results. Drafts are filed in batches of 50, under a lock,
    and a draft that was sent without an answer from GitHub is not sent again.
  - `/semgrep:fix`, `/semgrep:fix-batch`, `/browser-test:test` and
    `/browser-test:explore` no longer paste their argument into a shell command.

## 4.2.12

### Patch Changes

- [#2105](https://github.com/KingInYellows/yellow-plugins/pull/2105)
  [`3a92871`](https://github.com/KingInYellows/yellow-plugins/commit/3a9287154bc82cde1f3c6944b9f3936eaa57ff6f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Ask for
  approval where the user can see it. These agents held a confirmation question
  that Claude Code never shows from a subagent. `/debt:fix`, `/debt:audit`,
  `/semgrep:fix` and the browser-test commands now ask themselves, and apply
  only what was shown. `devin-orchestrator` creates no session without a
  spending cap from you, and `ruvector-memory-manager` leaves its queue alone
  until you approve the flush. `/debt:audit` waits for its scanners through host
  notifications instead of the removed TaskOutput tool, and works when
  `CLAUDE_PLUGIN_ROOT` is not exported.

## 4.2.11

### Patch Changes

- [#2005](https://github.com/KingInYellows/yellow-plugins/pull/2005)
  [`ea74f1c`](https://github.com/KingInYellows/yellow-plugins/commit/ea74f1c8e9e53abc4c7732214cd9a5edebe44966)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Make the
  missing-file branch in `/semgrep:fix` valid in Bash and zsh while preserving
  the existing choices for a deleted or renamed file (CLAUDE-322).

## 4.2.10

### Patch Changes

- [#1984](https://github.com/KingInYellows/yellow-plugins/pull/1984)
  [`c33fce6`](https://github.com/KingInYellows/yellow-plugins/commit/c33fce60d384452642638c731ed625f9652c069a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Commands and
  skills no longer lose shell positional parameters when invoked with arguments.
  Claude Code replaces bare `$0`-`$9` in command and skill text with the
  arguments, so shell fences now use `${1}` and awk programs use `$(1)`
  (CLAUDE-418).

- [#1991](https://github.com/KingInYellows/yellow-plugins/pull/1991)
  [`1e99aa8`](https://github.com/KingInYellows/yellow-plugins/commit/1e99aa8c398963327670b09ecfdcb6782cb18cd2)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Move the MCP
  launchers and helper scripts from `bin/` to `scripts/` so these plugins can be
  used on claude.ai, which refuses a plugin with files in `bin/`
  (`claude plugin validate --strict` fails on it from Claude Code 2.1.336). MCP
  `command` paths, the cross-plugin `lc-cache-*` callers in yellow-core's
  best-practices-researcher, docs and tests now point at `scripts/`.

## 4.2.9

### Patch Changes

- [#1436](https://github.com/KingInYellows/yellow-plugins/pull/1436)
  [`0b24dbc`](https://github.com/KingInYellows/yellow-plugins/commit/0b24dbc9fb146448ae548e2973908230dc2cb85c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Eval-gated
  model swaps from the Phase 3 leftovers eval (CLAUDE-194): `scan-verifier`
  moves to haiku/low, `staging-promoter` to haiku/medium, and
  `audit-synthesizer` from opus/high to sonnet/medium. `/semgrep:fix` Step 9 now
  treats a verifier answer with no `Verification:` verdict (empty or refused)
  like "Cannot verify" and offers to commit with the new
  `unverified (no verifier result)` trailer, instead of reading it as a pass.

- [#1461](https://github.com/KingInYellows/yellow-plugins/pull/1461)
  [`00b823c`](https://github.com/KingInYellows/yellow-plugins/commit/00b823c9fefe7cf1601483e30e3eda815ffb09e9)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Stop pairing
  `--config auto` with `--metrics off`, which current semgrep refuses.
  `/semgrep:scan` and the post-fix `scan-verifier` now scan with the `p/default`
  ruleset (override with `YELLOW_SEMGREP_CONFIG`); the verifier also adds the
  target rule so it is always checked (CLAUDE-195).

## 4.2.8

### Patch Changes

- [`9792007`](https://github.com/KingInYellows/yellow-plugins/commit/9792007055fd59cfacba07908afadf8a2933239c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Active-install
  sibling lookups (`run-github-stack-runtime.js`, yellow-review's
  `lib/sibling-plugin.sh`, yellow-core's `worktree-restack.sh`) now rank a
  `local`-scoped `installed_plugins.json` entry above a `project`-scoped one for
  the same `projectPath`, matching Claude Code's local > project > user
  precedence, and canonicalize `projectPath` and the cwd before comparing them,
  so a project recorded through a symlink still matches.

## 4.2.7

### Patch Changes

- [`b0787eb`](https://github.com/KingInYellows/yellow-plugins/commit/b0787eb94203744b9ce216600668d247a7fb272b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Sibling-plugin
  lookups in the installed cache now prefer the active install recorded in
  `installed_plugins.json` over the highest numeric version directory, so a
  rolled-back plugin no longer runs an orphaned newer cache copy. This covers
  `lib/run-github-stack-runtime.js`, yellow-review's `lib/sibling-plugin.sh` and
  the git-worktree restack adapter lookup. A project-scoped install applies
  inside its project; the highest version stays the fallback when the file or
  entry is missing or unusable.

- [`9b000b5`](https://github.com/KingInYellows/yellow-plugins/commit/9b000b552796820fb8169e41e3db34bfe715ded0)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Fix
  `READY_GITHUB` stack operations in the installed plugin cache. Commands,
  skills and agents called
  `${CLAUDE_PLUGIN_ROOT}/../github-workflow/lib/github-stack-runtime.js`, which
  exists only in the source tree; the cache is
  `<marketplace>/<plugin>/<version>/`. They now call
  `lib/run-github-stack-runtime.js`, which finds the runtime in either layout
  (highest numeric cached version) and reports `RUNTIME_NOT_FOUND` with a
  recovery action when github-workflow is absent.

## 4.2.6

### Patch Changes

- [`c01968c`](https://github.com/KingInYellows/yellow-plugins/commit/c01968ceb89d4d7f1d826c73d76a447b9c9ecd55)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Pin explicit
  models and effort levels on agents that used to inherit the lead session's
  model, so MCP wrappers and lookups run on Haiku 5.5 and diagnosis, fix,
  browser-test and Codex wrapper agents run on Sonnet instead of Opus or Fable.
  Restore `effort: high` on the three yellow-core Opus reviewers (Opus 5.5
  defaults to medium) and give `scan-verifier` an explicit `effort: medium`. Run
  the SessionStart compound drain on Haiku (override with
  `COMPOUND_DRAIN_MODEL`; an invalid value falls back to Haiku with a warning),
  and record the drain's `claude -p` exit status in its log, with a warning when
  the drain took none of the entries it was handed.

## 4.2.5

### Patch Changes

- [`9809c4d`](https://github.com/KingInYellows/yellow-plugins/commit/9809c4d24202af368482ccc3c7429d00da0c497c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - fix: follow-ups
  from the review ledger of the merged council synthesis staging and
  setup-command PRs.
  - `yellow-council`: `/council` step 5a reports a stale state file it reclaims,
    checks the removal and tells lock contention apart from a state file it
    cannot write or hard-link. A failed 5d resume or 5e run now routes through
    the Cancel block instead of paying for a whole fan-out that 5a would then
    refuse. The Cancel block, Steps 7 to 9 and `council_synth_abort` unlink the
    state file only when this run claimed it (`SYNTH_STATE_CLAIMED`), so a
    symlink or foreign entry that 5a refused is left alone, and they remove it
    even when the staging directory cannot be removed; 5e and
    `council_synth_abort` release the state claim before they remove the staging
    directory, so a directory that cannot be removed no longer blocks later
    runs. A non-writable staging directory is repaired with `chmod -R u+rwx` and
    retried once, otherwise the warning names the manual command. The 24-hour
    figure is documented as the sweep's eligibility threshold, and the
    stale-state reclaim race is recorded as a known residual. `synthesis.bats`
    records the staging directories each 5a run creates instead of diffing a
    directory listing.
  - `yellow-research`: `/research:setup` 401 messages name the userConfig and
    keychain key. A rejected shell key reports `UNVERIFIED` rather than
    `INVALID` when a keychain or userConfig key may take precedence and cannot
    be inspected. Step 3.5 checks Perplexity visibility through ToolSearch only
    and does not promote on visibility alone, because a changed key needs a
    Claude Code restart. The shell-env wording says Claude Code must have been
    launched with the key exported. A Perplexity `UNVERIFIED` status with a
    passed shell key stays pending until Step 3.5 sees the MCP tools; Step 4
    then promotes it to
    `PRESENT (validated via MCP startup — effective credential source unconfirmed; …)`
    and counts it as active only if the key was not changed this session. A
    rejected shell key is never promoted on visibility alone and stays
    `UNVERIFIED` with a restart-and-rerun instruction.
  - `yellow-research`, `yellow-devin` and `yellow-semgrep`: the jq-less fallback
    in `has_userconfig` matches only a non-empty string value for the option
    inside the same plugin object, like the jq path, so a leftover empty
    `"exa_api_key": ""` entry no longer downgrades a passing shell key to
    `UNVERIFIED`. `has-userconfig.bats` covers the empty, whitespace,
    other-provider and jq-absent cases.
  - `yellow-browser-test` and `yellow-core`: web-app detection recognizes dotted
    Cargo dependency keys such as `axum.workspace = true` and a trailing TOML
    comment after a dependency-table header, the outside-git fallback is the
    working directory, and a discoverer that finds no web app falls through to
    manual configuration. `web-app-signals.bats` covers the mirrored block.

## 4.2.4

### Patch Changes

- [`e3589fc`](https://github.com/KingInYellows/yellow-plugins/commit/e3589fca291ef429c87654047913c4d1c6a5726a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  fix(yellow-semgrep): `/semgrep:setup` detects a userConfig `semgrep_app_token`
  stored in the credentials store (`.pluginSecrets`) and under
  `<name>@yellow-plugins` plugin ids, and no longer reports jq exit 4 (key
  absent) as a parse error. The SessionStart credential-status hook now locates
  yellow-core in the installed plugin cache, so `credential-status.json` is
  written for `/setup:all`.

## 4.2.3

### Patch Changes

- [`81189d7`](https://github.com/KingInYellows/yellow-plugins/commit/81189d79e855529134be73946702f3350148c736)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Make shell
  blocks work when Claude Code's Bash tool runs them under zsh:
  - yellow-codex, yellow-semgrep: the setup version check used `read -a` into
    0-based arrays; under zsh it errored and always reported the installed
    version as new enough. It now compares with awk (same results in both
    shells).
  - gt-workflow: `gt-cleanup` parses flags by shifting positional parameters
    (its 0-based index loop missed `--dry-run` and `--stale-days` under zsh);
    `gt-setup` no longer loops over `path` (tied to `$PATH` in zsh).
  - github-workflow, yellow-devin: NUL-/newline-delimited read loops replace
    bash-only `mapfile`.
  - yellow-linear: `/linear:delegate` no longer assigns `path`, which clobbered
    `$PATH` under zsh before the idempotency-key hashing ran.
  - yellow-devin: the session-status example no longer assigns the read-only zsh
    parameter `status`.
  - yellow-browser-test, yellow-research, yellow-review, yellow-semgrep, and
    gt-workflow: redirects that overwrite a file created by `mktemp` use `>|`,
    which zsh's `noclobber` would otherwise refuse.

## 4.2.2

### Patch Changes

- [`ac9831f`](https://github.com/KingInYellows/yellow-plugins/commit/ac9831f647b322c83d16db8489e028b5d3ffba6b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  docs(CLAUDE.md): currency sweep across all plugin CLAUDE.md files — fix stale
  counts and archived-plan paths, replace hardcoded Graphite conventions with
  the `/stack:status` provider rule, correct MCP tool namespaces and dependency
  tables, and add per-plugin Testing sections.

## 4.2.1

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

- [`e239b34`](https://github.com/KingInYellows/yellow-plugins/commit/e239b3462d7c65e866d87dc27197b0167dc0e0d7)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Rename the
  skill frontmatter key `user-invokable` to `user-invocable` in every SKILL.md.
  Claude Code (verified against 2.1.259) parses only `user-invocable`; the `k`
  spelling this repo standardised on was silently ignored, so every internal
  skill declared `user-invokable: false` still appeared in the `/` menu. The
  validator gains RULE 20 (error tier) rejecting the old key so it cannot creep
  back through stale templates.

- [`2f39283`](https://github.com/KingInYellows/yellow-plugins/commit/2f39283d69689e9d03c00db8094c058765df1621)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Modernise the
  authoring surface for current Claude Code and the Claude 5 generation. The
  agent-authoring validator now accepts the `fable` model alias and full
  `claude-*` model IDs (V2), understands the post-2.1.63 `Agent` tool name in
  `Agent(bareword):` shorthand checks, and adds RULE 21 — a warning-tier line
  ceiling for commands (500) and agents (300) so the next progressive-disclosure
  pass has a scoreboard. The `tools:` / `allowed-tools:` lists, the `Task(` call
  sites and the tool name in prose are renamed from the legacy `Task` to `Agent`
  (the alias still works), and the pseudo-YAML `Task:` dispatch labels are swept
  as well. The `debt-conventions` scanner template now matches the shipped
  scanners (`model: sonnet`, `effort: low`).

## 4.2.0

### Minor Changes

- [#716](https://github.com/KingInYellows/yellow-plugins/pull/716)
  [`d422f55`](https://github.com/KingInYellows/yellow-plugins/commit/d422f55472f16bc14503236d7b64de5e9de4b15f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `semgrep:fix`
  now resolves the active stacked-PR provider once via `stack-provider-router`
  before committing, instead of hardcoding Graphite. The Graphite path is
  unchanged.

## 4.1.5

### Patch Changes

- [#676](https://github.com/KingInYellows/yellow-plugins/pull/676)
  [`339ccf4`](https://github.com/KingInYellows/yellow-plugins/commit/339ccf42a0a4be59176e994ec9531c988fa391e1)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Residual P2
  fixes from the #670–#672 sweep-all batch: guard the `resolve-pr`
  branch-verification redirect against zsh noclobber (`2>|`); drop drifting hard
  pattern-counts from yellow-codex redaction prose; add the missing "Cannot
  verify — semgrep CLI not found" branch (and `unverified` commit trailer) to
  `/semgrep:fix`; bound memory-manager flush retries at 3 attempts per entry;
  centralize the council reviewers' Write-grant rationale in the
  council-patterns skill; feed the gemini council pack via stdin (ARG_MAX) and
  guard the opencode pack size; cap reviewer FINDINGS output at 200 lines /
  20000 bytes.

## 4.1.4

### Patch Changes

- [#671](https://github.com/KingInYellows/yellow-plugins/pull/671)
  [`4b35a76`](https://github.com/KingInYellows/yellow-plugins/commit/4b35a760a354e06ab3b845a19ce0e2ba878e3b20)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Correctness,
  contract-wording, and sweep-completeness follow-ups deferred from the PR
  #666/#667 review loops
  - yellow-ruvector: memory-manager queue rewrite retains entries whose
    processing failed (failed `file_change` re-index included), not only failed
    `hooks_remember` stores.
  - yellow-semgrep: `/semgrep:fix` verify-outcome language aligned with
    scan-verifier's findings-at-modified-lines WARNING contract.
  - yellow-ci: runner-diagnostics SSH rule now covers its own Step 3
    connectivity check ("Steps 3 and 4").
  - yellow-mempalace: `/mempalace:kg` closet definition moved out of the render
    placeholder into prose.
  - yellow-devin: devin-orchestrator documents the non-interactive default for
    the `max_acu_limit` question; devin-workflows tier table points at the
    in-file M3 definition.
  - yellow-debt / yellow-linear: bare "(M3)" jargon rewritten to
    confirmation-gate plain language (same class as the PR #666 sweep).
  - yellow-core: `/plan:complete` states rules inline instead of citing the
    maintainer-local MEMORY.md; the AskUserQuestion `Other`-label rule is
    standardized to one canonical phrasing across `decompose`, `expand-shell`,
    `spec`, and `work`, with expand-shell's `Other` option moved last to match
    its siblings.

## 4.1.3

### Patch Changes

- [#666](https://github.com/KingInYellows/yellow-plugins/pull/666)
  [`5a0b9c5`](https://github.com/KingInYellows/yellow-plugins/commit/5a0b9c5190885e45927aa9afd63a779e69bacd67)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Prompt-quality
  correctness pass across instructional markdown, driven by the updated
  prompting-guidance research (docs/research/best-practices/
  gpt-claude-latest-model-prompting-guidance.md and its 2026-07-27 addendum).

  Fixes fall into four classes: (1) dangling or stale references — archived plan
  paths, a nonexistent MCP tool name, "MEMORY.md" citations that do not resolve
  for installed users, undefined jargon like "(M3)" and "the keystone"; (2)
  contradictions between paired files — dedup-threshold drift (0.85 vs the
  canonical 0.82), revert/retry option mismatches, doc claims the referenced
  code disproves; (3) ambiguous or unactionable instructions — AskUserQuestion
  free-text options not labeled `Other`, undefined shell variables in
  illustrative bash, branches with no specified check; (4) Codex-exposed
  gt-workflow skills assuming Claude-only primitives (AskUserQuestion, the Skill
  tool) with no host branch — each now carries an "On Codex" fallback, with
  generated codex/ artifacts regenerated. No command interfaces changed.

## 4.1.2

### Patch Changes

- [#634](https://github.com/KingInYellows/yellow-plugins/pull/634)
  [`c7b5ae2`](https://github.com/KingInYellows/yellow-plugins/commit/c7b5ae251853e8e3c1f95872b0752bc1083d2ab5)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Audit doc-drift
  sweep (2026-07-09 full-marketplace audit, Wave 4): add the three standard
  SKILL.md headings (`## What It Does` / `## When to Use` / `## Usage`) to the 8
  skills flagged by RULE 15b — yellow-ci `ci-conventions`
  - `diagnose-ci`, yellow-codex `codex-patterns`, yellow-composio
    `composio-patterns`, yellow-core `create-agent-skills`, yellow-docs
    `docs-conventions`, yellow-research `research-patterns`, yellow-semgrep
    `semgrep-conventions` — clearing every RULE 15b advisory warning. Also adds
    Ceramic to yellow-research's marketplace.json description (mirroring
    plugin.json), and fixes the root README MCP counts against mechanical counts
    (nine MCP-bundling plugins, six yellow-research servers) with a one-line
    yellow-mempalace deprecation footnote under the MCP table.

## 4.1.1

### Patch Changes

- [#534](https://github.com/KingInYellows/yellow-plugins/pull/534)
  [`70a5148`](https://github.com/KingInYellows/yellow-plugins/commit/70a5148a24e5213ed4a69fb21e3ba2ac8af36782)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - refactor:
  de-duplicate install-script helpers via a build-time generator

  The `version_gte()` semver comparator and the color-output helpers
  (`error`/`warning`/`success` + the `RED/GREEN/YELLOW/NC` constants) were
  copy-pasted byte-identically across the plugin install scripts (debt findings
  014/015/036/037).
  - `scripts/snippets/install-helpers.sh` +
    `scripts/snippets/install-version-gte.sh` — canonical sources, single point
    of truth.
  - `scripts/sync-shell-snippets.js` — generator that injects each canonical
    snippet into the consuming install scripts between
    `# >>> generated: <name> >>>` / `# <<< generated: <name> <<<` sentinel
    markers. `pnpm generate:snippets` regenerates; `pnpm validate:snippets` (and
    now `pnpm validate:schemas`, run in CI) fails on drift.
  - `install-codex.sh` and `install-semgrep.sh` embed both snippets;
    `install.sh` (yellow-ruvector) and `install-ast-grep.sh` (yellow-research)
    embed `install-helpers` only. yellow-ruvector keeps its own `version_lt` (a
    distinct comparator); yellow-research does not need version comparison.

  No behavior change — the embedded blocks are byte-identical to the prior
  inline copies. Gates: `generate:snippets` + `validate:snippets` (drift caught
  on tamper, clean on sync), `validate:plugins`, shellcheck, bash -n.

- [#533](https://github.com/KingInYellows/yellow-plugins/pull/533)
  [`c42f470`](https://github.com/KingInYellows/yellow-plugins/commit/c42f470babb5c71ac0c8fe5d1fba98edc7f9ca12)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - refactor: dedup
  yellow-research MCP wrappers and credential-status hook scaffold

  Consolidates two families of copy-pasted shell (debt findings 011/012/013 and
  024/025).
  - **011/012/013** — the three
    `yellow-research/bin/start-{exa,perplexity, tavily}.sh` MCP wrappers carried
    a byte-identical userConfig→env resolution block. Extracted to
    `bin/lib/resolve-mcp-key.sh` (`resolve_mcp_key VAR`); each wrapper is now ~4
    lines plus its distinct `npx` invocation. New `tests/resolve-mcp-key.bats`
    (5 tests).
  - **024/025** — `yellow-research` and `yellow-semgrep`'s
    `hooks/write-credential-status.sh` shared a ~40-line scaffold (version read,
    field classification, status write, `{"continue": true}` exit). Extracted to
    `credential_hook_scaffold` in `yellow-core/lib/credential-status.sh`; both
    hooks are now down to a source-guard plus the plugin-specific field-spec
    list. New `credential_hook_scaffold` tests in `credential-status.bats` (4
    tests).

  Both hooks still emit `{"continue": true}` on every path. Gates:
  `validate:plugins`, Bats (resolver 5, credential-status 16), shellcheck — all
  green.

## 4.1.0

### Minor Changes

- [#511](https://github.com/KingInYellows/yellow-plugins/pull/511)
  [`08c644d`](https://github.com/KingInYellows/yellow-plugins/commit/08c644dfecfc880121a761b457a0a5932215515f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  fix(yellow-semgrep): honor shell env as fallback for SEMGREP_APP_TOKEN

  The previous `plugin.json` env block set `SEMGREP_APP_TOKEN` directly to
  `${user_config.semgrep_app_token}`, which OVERWROTE any pre-existing shell env
  `SEMGREP_APP_TOKEN` with an empty string when the user dismissed the
  userConfig prompt. Power users on multi-host fleets who set the token in
  `.zshrc` / direnv / a secrets manager were silently downgraded to a broken MCP
  server.

  This change introduces `bin/start-semgrep.sh` (mirroring the canonical
  yellow-research/yellow-morph wrapper pattern) that resolves the token in this
  precedence order:
  1. userConfig value (preferred)
  2. Shell env `SEMGREP_APP_TOKEN` (fallback)
  3. Unset entirely (MCP sees "absent" not "empty string")

  Also adds a SessionStart hook (`hooks/write-credential-status.sh`) emitting
  `credential-status.json` per the protocol introduced in the previous
  yellow-core PR. `/setup:all` will consume this to render an accurate
  classification for yellow-semgrep without probing the keychain.

## 4.0.4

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

## 4.0.3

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

## 4.0.2

### Patch Changes

- [`fa03464`](https://github.com/KingInYellows/yellow-plugins/commit/fa0346466d40a10510a379438e6995daffb90ea3)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Close the
  semgrep-mcp-migration plan after runtime tool-list verification against the
  built-in `semgrep mcp` server (semgrep v1.154.0): drop `semgrep_whoami` from
  the documented MCP tool surface (it is not exposed by the built-in server) and
  rewrite the stale "whoami does not work with API tokens" caveat in `CLAUDE.md`
  and `README.md` to point at REST `GET /api/v1/me` as the authoritative
  token-validation path. Affects
  `plugins/yellow-semgrep/{CLAUDE.md,README.md,commands/semgrep/setup.md}`.
  Documentation-only — no behavior changes.

## 4.0.1

### Patch Changes

- [`01cc4c0`](https://github.com/KingInYellows/yellow-plugins/commit/01cc4c0246115a5bd3a60d26b956eed90626456b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add deliberate
  model routing and per-repo plugin lint script

  **Model routing** — set explicit models on 5 agents/commands where the default
  `inherit` is wasteful or insufficient:
  - `model: haiku` on pure display/status commands (`debt:status`,
    `semgrep:status`) — matches precedent in `ci:status`. Low reasoning needs
    don't require Sonnet-level inference.
  - `model: opus` on heavy-reasoning agents: `architecture-strategist` (SOLID /
    coupling analysis), `research-conductor` (multi-source synthesis),
    `audit-synthesizer` (cross-scanner merging with severity scoring).

  Caveats documented in the plan:
  - GitHub Issue #14863 — verify Haiku + `tool_reference` block support in
    current Claude Code version; affected agents only use Bash/Skill/
    AskUserQuestion so low risk.
  - GitHub Issue #29768 — model inheritance bug; setting `model:` explicitly
    (not relying on inherit) avoids this.

  **Plugin lint script** — introduces `scripts/lint-plugins.sh`, a shell-only
  lint that validates agent frontmatter (name/description/tools), flags the
  `memory: true` mistake (correct form is a scope string), and verifies skill
  references resolve to an existing SKILL.md. Wired into CI via
  `.github/workflows/lint-plugins.yml`.

  The lint currently reports 0 errors and 0 warnings — all `memory: true`
  occurrences were migrated to valid scope strings in prior stack PRs (#253 and
  #255), so this lint lands clean on day one.

## 4.0.0

### Major Changes

- [#259](https://github.com/KingInYellows/yellow-plugins/pull/259)
  [`160f021`](https://github.com/KingInYellows/yellow-plugins/commit/160f02182e5e37d66658fcd1d567893bf3026e0e)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Roll out
  userConfig-based credential storage across five plugins, replacing or
  augmenting shell environment variable lookups with Claude Code userConfig.
  - **yellow-semgrep** (BREAKING): `SEMGREP_APP_TOKEN` is now read from
    `userConfig.semgrep_app_token` instead of the shell environment variable.
    Users who supplied the token only via `SEMGREP_APP_TOKEN` in their shell
    profile must re-enter it via the userConfig prompt (run `/semgrep:setup`);
    the shell env path no longer feeds the MCP server at startup.
  - **yellow-research** (BREAKING): All three API keys (`PERPLEXITY_API_KEY`,
    `TAVILY_API_KEY`, `EXA_API_KEY`) are migrated to userConfig. Existing users
    who relied solely on shell env vars must answer the userConfig prompt to
    continue using the plugin; run `/research:setup` to re-enter credentials.
  - **yellow-devin** (additive): HTTP-MCP userConfig declaration added for
    `devin_service_user_token` and `devin_org_id`. The shell env fallback
    (`DEVIN_SERVICE_USER_TOKEN`, `DEVIN_ORG_ID`) continues to work; no action
    required for current users.
  - **yellow-core** (additive): New `mcp-health-probe` skill defining a
    canonical three-state MCP health classification (OFFLINE / DEGRADED /
    HEALTHY) for `/<plugin>:status` commands. The existing
    `mcp-integration-patterns` skill is split into three focused sub-skills for
    narrower auto-invocation: `memory-recall-pattern`,
    `memory-remember-pattern`, and `morph-discovery-pattern`. The umbrella
    `mcp-integration-patterns` skill is retained until consumers migrate. The
    `/setup:all` env-variable dashboard gains a `check_key()` helper that
    reports shell env vs userConfig state per credential.

## [3.0.0] - 2026-04-17

### Major Changes

- **Breaking:** `SEMGREP_APP_TOKEN` now read from `userConfig` by the MCP
  server. Migrated `mcpServers.semgrep.env.SEMGREP_APP_TOKEN` from shell env
  interpolation (`${SEMGREP_APP_TOKEN}`) to Claude Code's native `userConfig`
  (`${user_config.semgrep_app_token}`). The key is marked sensitive and prompts
  at plugin-enable time, stored in the system keychain. Fixes the "MCP silently
  fails to start on fresh install because the shell env var wasn't exported
  before launching Claude Code" failure mode.
- Curl-based REST calls in `/semgrep:*` commands continue to read the shell
  `SEMGREP_APP_TOKEN` — keep both sources in sync or run `/semgrep:setup`.
- `/semgrep:setup` Step 2 now accepts either source: shell `SEMGREP_APP_TOKEN`
  **or** userConfig `semgrep_app_token`. When only userConfig is configured, the
  curl-based connectivity probe is skipped (shell env is the path of record for
  curl in this plugin).

### Migration (existing users)

- Run `claude plugin update yellow-semgrep@yellow-plugins`. Claude Code detects
  the new `userConfig` field and prompts for the token on next plugin enable.
  Answer the prompt to migrate. The MCP will then start correctly without a
  Claude Code restart.
- If the prompt is skipped, the MCP will see an empty token and fail to start.
  Fix by running `/semgrep:setup` or toggling the plugin.
- Power users who maintained a pure shell-env setup can continue by leaving
  userConfig unset **and** adding a wrapper script as the
  `mcpServers.semgrep.command` (see yellow-morph's `bin/start-morph.sh` for a
  reference pattern), but this path is unsupported in 3.0.0.

## 2.0.1

### Patch Changes

- [`31da4b1`](https://github.com/KingInYellows/yellow-plugins/commit/31da4b14740f8eea7fc45501b94a2151c5a36009)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Fix shell
  portability and reliability in setup scripts. Replace bash-only version_gte()
  with POSIX-compatible implementation in install-codex.sh and
  install-semgrep.sh. Add fnm/nvm activation before Node version check and guard
  against fnm multishell ephemeral npm prefix in install-codex.sh. Fix dashboard
  reliability in setup:all by replacing Python heredoc with python3 -c,
  snapshotting tool paths to prevent PATH drift, and using find|xargs instead of
  find|while for plugin cache detection. Add web-app pre-flight check to
  browser-test:setup.

## 2.0.0

### Major Changes

- [`3603a9e`](https://github.com/KingInYellows/yellow-plugins/commit/3603a9e850cfdc7f55ad93db38f85686dcbd8462)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - #
  yellow-semgrep MCP migration

  BREAKING (MCP): migrate the plugin from deprecated `uvx semgrep-mcp` to the
  built-in `semgrep mcp` subcommand, requiring Semgrep CLI v1.146.0+ with
  version-aware setup and install diagnostics.

All notable changes to this plugin are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [1.1.0] - 2026-03-10

### Minor Changes

- [`1c183f3`](https://github.com/KingInYellows/yellow-plugins/commit/1c183f3529250822df87180b5c9e69dadc2830a0)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  auto-install with confirmation for semgrep CLI and ast-grep binary in setup
  commands

---

## [1.0.0] - 2026-03-04

### Added

- Initial release — Semgrep security finding remediation via hybrid MCP + REST
  API architecture.
- Commands: `/semgrep:setup`, `/semgrep:status`, `/semgrep:scan`,
  `/semgrep:fix`, `/semgrep:fix-batch`.
- Agents: `finding-fixer` (autofix-first with LLM fallback), `scan-verifier`
  (post-fix regression detection).
- Skill: `semgrep-conventions` with API patterns, triage state mappings, fix
  strategy decision tree, and security rules.
- References: `api-reference`, `fix-patterns`, `triage-states`.

---

**Maintained by**: [KingInYellows](https://github.com/KingInYellows)
