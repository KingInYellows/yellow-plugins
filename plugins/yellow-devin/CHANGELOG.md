# Changelog

## 3.0.14

### Patch Changes

- [#2215](https://github.com/KingInYellows/yellow-plugins/pull/2215)
  [`68b80f9`](https://github.com/KingInYellows/yellow-plugins/commit/68b80f9068a02bc7a184c91cef5aa8c664f8f49c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Clarify Devin
  cap and wiki privacy checks. Keep an invalid cap from starting a session.
  Verify public visibility before sending a question to DeepWiki.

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

- [#2169](https://github.com/KingInYellows/yellow-plugins/pull/2169)
  [`b8a2d09`](https://github.com/KingInYellows/yellow-plugins/commit/b8a2d09bcc4a59fddc73cbb900b2a04238ad45e3)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Fix the
  hand-off from `/linear:delegate` to `/devin:delegate`.
  - Issue text that mentions `--tags` or `--max-acu` can no longer change the
    session's tags or spending cap: options now come first, and everything after
    a standalone `--` is the prompt.
  - A long issue is shortened to 7000 characters for Devin, so the repository
    context that `/devin:delegate` adds still fits its limit of 8000.
  - The duplicate check finds active sessions by Linear issue tag, so another
    issue's session is no longer offered. Titles now start with the issue ID.
  - `linear-pr-linker` names the pull request when it asks about a lowercase
    issue ID, and stops if a different branch is checked out when it runs again.

  In gt-workflow, `smart-submit` no longer asks about a Linear line on branches
  such as `chore/node-20-upgrade` when trunk's commits link only to other team
  keys. On Codex, which has no question tool, it asks with a numbered list.

- [#2183](https://github.com/KingInYellows/yellow-plugins/pull/2183)
  [`118b237`](https://github.com/KingInYellows/yellow-plugins/commit/118b23774df3940a41f218e2055cbea87e52818a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/devin:delegate` passes the task through a file. Issue text no longer goes
  through shell source, and the prompt length, title, tags and ACU limit are
  checked by the block that builds the request. After an uncertain create it
  asks before sending again.

  `/linear:delegate` removes credentials from an https origin URL before it goes
  into the packet or to Cursor.

- [#2256](https://github.com/KingInYellows/yellow-plugins/pull/2256)
  [`532e577`](https://github.com/KingInYellows/yellow-plugins/commit/532e57728ffe9cf012f2707310e544e83d514269)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Verify the
  author and full text of a Devin PR comment before accepting a retry. Protect
  pending comments across drafts and report uncertain message delivery when a
  successful HTTP response cannot confirm the session.

- [#2197](https://github.com/KingInYellows/yellow-plugins/pull/2197)
  [`0fa628f`](https://github.com/KingInYellows/yellow-plugins/commit/0fa628fe6f0123ca3f3d6740a5e76247ccfdbb96)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Refresh plugin
  READMEs, CLAUDE.md files and reference docs so they match the current code.

- [#2223](https://github.com/KingInYellows/yellow-plugins/pull/2223)
  [`73d6822`](https://github.com/KingInYellows/yellow-plugins/commit/73d6822649ff9118f355c2e8c7c4a571d7baa237)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Shorten
  yellow-devin descriptions and lead with the task that selects each entry.
  Route single handoffs separately from active-session messages and iterative
  plan review.

## 3.0.13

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

## 3.0.12

### Patch Changes

- [#1984](https://github.com/KingInYellows/yellow-plugins/pull/1984)
  [`c33fce6`](https://github.com/KingInYellows/yellow-plugins/commit/c33fce60d384452642638c731ed625f9652c069a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Commands and
  skills no longer lose shell positional parameters when invoked with arguments.
  Claude Code replaces bare `$0`-`$9` in command and skill text with the
  arguments, so shell fences now use `${1}` and awk programs use `$(1)`
  (CLAUDE-418).

## 3.0.11

### Patch Changes

- [#1673](https://github.com/KingInYellows/yellow-plugins/pull/1673)
  [`e00e41c`](https://github.com/KingInYellows/yellow-plugins/commit/e00e41c8f30380f5fb1c25a9a1bb8fc5d4c74697)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Persona
  reviewers now return anchor-25-and-below findings at that anchor instead of
  dropping them, so `/review:pr` and `/review:all` suppress and count them at
  the single confidence gate. `/devin:review-prs` applies the same gate after
  collecting persona findings. (CLAUDE-256)

## 3.0.10

### Patch Changes

- [#1466](https://github.com/KingInYellows/yellow-plugins/pull/1466)
  [`b575e4d`](https://github.com/KingInYellows/yellow-plugins/commit/b575e4d43a6d7bd72c39b68c58232f3a9b716c2c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Move the
  command reference table from `commands/devin/README.md` to `docs/commands.md`.
  Claude Code loaded the old file as a stray `/devin:README` slash command
  (CLAUDE-201).

## 3.0.9

### Patch Changes

- [`5469d7f`](https://github.com/KingInYellows/yellow-plugins/commit/5469d7f31858770b9f4390638e64aba84a499f12)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Documentation
  cleanup. `learnings-researcher` now names `/review:all` instead of the retired
  `/review:review-all`. The gt-workflow, yellow-ci, and yellow-devin READMEs
  document `/gt-merge`, `/ci:report-linear`, `/ci:setup-self-hosted`, and
  `/devin:review-prs`, which shipped without README entries. The github-workflow
  README links the stacked-PR plan at its `plans/complete/` path.

## 3.0.8

### Patch Changes

- [`9792007`](https://github.com/KingInYellows/yellow-plugins/commit/9792007055fd59cfacba07908afadf8a2933239c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Active-install
  sibling lookups (`run-github-stack-runtime.js`, yellow-review's
  `lib/sibling-plugin.sh`, yellow-core's `worktree-restack.sh`) now rank a
  `local`-scoped `installed_plugins.json` entry above a `project`-scoped one for
  the same `projectPath`, matching Claude Code's local > project > user
  precedence, and canonicalize `projectPath` and the cwd before comparing them,
  so a project recorded through a symlink still matches.

## 3.0.7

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

## 3.0.6

### Patch Changes

- [`35d1367`](https://github.com/KingInYellows/yellow-plugins/commit/35d1367507f25cb915406cdd3db545b8f94769d8)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Record why
  `codex-executor`, the council `claude-reviewer` and `devin-orchestrator` keep
  `model: inherit`: each acts for the lead session, so it runs on the lead's
  model. The note sits at the top of each agent body.

## 3.0.5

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

## 3.0.4

### Patch Changes

- [`e3589fc`](https://github.com/KingInYellows/yellow-plugins/commit/e3589fca291ef429c87654047913c4d1c6a5726a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  fix(yellow-devin): `/devin:setup` detects userConfig credentials stored in the
  credentials store (`.pluginSecrets`) and under `<name>@yellow-plugins` plugin
  ids, and no longer reports jq exit 4 (key absent) as a parse error. Steps 3-4
  now skip the curl probes when either credential is missing from the shell,
  instead of sending an empty token or org ID.

## 3.0.3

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

## 3.0.2

### Patch Changes

- [`ac9831f`](https://github.com/KingInYellows/yellow-plugins/commit/ac9831f647b322c83d16db8489e028b5d3ffba6b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  docs(CLAUDE.md): currency sweep across all plugin CLAUDE.md files — fix stale
  counts and archived-plan paths, replace hardcoded Graphite conventions with
  the `/stack:status` provider rule, correct MCP tool namespaces and dependency
  tables, and add per-plugin Testing sections.

## 3.0.1

### Patch Changes

- [`901d917`](https://github.com/KingInYellows/yellow-plugins/commit/901d917f8f3510d7abda2872a8ca0fda2761f725)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - The PreToolUse
  `git push` backstop now reads `tool_input.command`. It previously read a
  root-level `command` that no host sends (a field path carried over from the
  deleted `check-git-push.sh`), so a real Claude Code or Codex PreToolUse
  payload containing `git push` was allowed through. The parity fixtures now use
  the real nested envelope, and a new fixture pins the old flat shape as
  non-blocking. A present-but-non-string `tool_input.command` now fails closed
  instead of being coerced to an allow. github-workflow's sibling policy file
  changes only in its comments (it already read the nested path).
  `/devin:review-prs`'s degraded-mode "Fix locally" path (`GT_AVAILABLE` false
  or PR in `GT_DEGRADED_PRS`) now stops after the local commit instead of
  running a raw `git push`, since this guard denies that command under
  `READY_GRAPHITE`; it records the PR as committed-but-unsubmitted in the final
  summary instead.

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

## 3.0.0

### Major Changes

- [#726](https://github.com/KingInYellows/yellow-plugins/pull/726)
  [`575f8cd`](https://github.com/KingInYellows/yellow-plugins/commit/575f8cd83ab3afc63174af8254029b7070957876)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - yellow-devin is
  now a legacy provider: catalog lifecycle marks it
  legacy/manual-install/security-fixes-only with yellow-cursor as its named
  replacement, and the bundled public DeepWiki MCP server moves to
  yellow-research (canonical home). `/devin:wiki` remains as a compatibility
  shim that discovers the yellow-research DeepWiki server (falling back to older
  bundled installs) and points users at yellow-research when neither is present.
  All Devin session commands keep working unchanged; existing users can keep
  delegating through Devin by enabling yellow-devin and selecting it as the
  remote-agent provider (or passing `--provider devin` to `/linear:delegate`).

## 2.4.1

### Patch Changes

- [#723](https://github.com/KingInYellows/yellow-plugins/pull/723)
  [`26ddc35`](https://github.com/KingInYellows/yellow-plugins/commit/26ddc355aa98b90e7de88ede7d599fa8a2b83f56)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Resolve the PR
  #716 review findings that survived onto main: route READY_GITHUB through the
  github-stack command surface in the provider router; fix flow:work's GitHub
  linear continuation to stage before `add`; add missing Skill tool grants (plus
  validator RULE 19 enforcing them); close the check-git-push space-separated
  `--git-dir`/`--work-tree`/`--namespace` bypass; harden skill shell transport
  (validated targets, NUL-delimited staging arrays, file-based commit messages,
  pre-staged credential review, untrusted-content fencing); resolve the
  stacked-PR provider before enumeration/adoption in stack-traversal,
  resolve-stack, and review-all; gate debt-fixer todo completion on commit AND
  submit success in both provider branches with affected-file path validation;
  and gate devin review-prs' `gt track` on READY_GRAPHITE.

## 2.4.0

### Minor Changes

- [#716](https://github.com/KingInYellows/yellow-plugins/pull/716)
  [`d422f55`](https://github.com/KingInYellows/yellow-plugins/commit/d422f55472f16bc14503236d7b64de5e9de4b15f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `devin:review-prs` now resolves the active stacked-PR provider once via
  `stack-provider-router` before committing, instead of hardcoding Graphite. The
  Graphite path is unchanged.

## 2.3.7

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

- [#677](https://github.com/KingInYellows/yellow-plugins/pull/677)
  [`ac7db42`](https://github.com/KingInYellows/yellow-plugins/commit/ac7db42e1cb01f1169267e0a69213b8efb40b0d5)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Rework
  devin-orchestrator's `max_acu_limit` cap flow as two explicit branches
  - Interactive: after two invalid cap inputs, a third AskUserQuestion offers an
    explicit `Launch uncapped` option plus preset caps — an uncapped session is
    reachable only via that explicit selection, never as a fall-through default
  - Non-interactive: honored only when the spawn prompt explicitly declares
    non-interactive mode (documented input, not a runtime inference); a declared
    caller whose cap fails validation gets a refused session with the invalid
    cap in the failure report instead of a silent uncapped launch
  - The two `Cap:` report render sites now carry branch-accurate strings

## 2.3.6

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

## 2.3.5

### Patch Changes

- [#578](https://github.com/KingInYellows/yellow-plugins/pull/578)
  [`ce54fc9`](https://github.com/KingInYellows/yellow-plugins/commit/ce54fc948ac938ee231494d2d8b5d6c53dd1f243)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - fix:
  disambiguate devin-orchestrator vs /devin:delegate triggers (orchestrator =
  multi-round plan-implement-review-fix loop from an existing plan; delegate =
  one-shot session, each now points at the other); narrow /devin:wiki trigger to
  external GitHub repositories; remove the wiki body's "discover tool names via
  ToolSearch, names may differ" instruction that contradicted the pinned
  allowed-tools frontmatter

## 2.3.4

### Patch Changes

- [#555](https://github.com/KingInYellows/yellow-plugins/pull/555)
  [`28944cc`](https://github.com/KingInYellows/yellow-plugins/commit/28944cc6c578de973bb6d5904e7ffc76f3267172)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  fix(yellow-devin): mark `devin_org_id` userConfig as sensitive (#271)

  Flips `userConfig.devin_org_id.sensitive` from `false` to `true` in
  `plugins/yellow-devin/.claude-plugin/plugin.json`. The org ID pairs with the
  service-user token in every Devin V3 API call, narrows the auth target if
  leaked, and previously lived in `~/.claude/settings.json` in plaintext.
  Marking it sensitive routes storage to the system keychain and enables
  transcript redaction.

  **Migration note:** existing users may be re-prompted once for the org ID
  after upgrading. The shell-env fallback (`DEVIN_ORG_ID`) remains intact for
  power users and CI; no command behavior changes. The interactive validation
  output in `/devin:setup` is unaffected (the `sensitive` flag controls storage
  and transcript redaction, not the validation echo shown to the active user as
  they type).

  Source: PR #259 multi-agent review (code-reviewer P3, security-sentinel L1).

## 2.3.3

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

## 2.3.2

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

## 2.3.1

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

## 2.3.0

### Minor Changes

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

## [2.2.0] - 2026-04-17

### Minor Changes

- **Adopt `userConfig` for credential entry.** `DEVIN_SERVICE_USER_TOKEN`
  (sensitive) and `DEVIN_ORG_ID` (non-sensitive — IDs are not secrets) are now
  declared as `userConfig` fields in `plugin.json`. Claude Code prompts for them
  at plugin-enable time and stores the token in the system keychain (or
  `~/.claude/.credentials.json` at 0600 perms on Linux). Commands still read the
  shell env vars for curl invocations, so existing shell-env setups continue to
  work unchanged — userConfig is an additive UX improvement, not a breaking
  change. `/setup:all` now classifies the plugin READY when either source is
  present.
- `/devin:setup` now emits a dual-source drift WARNING when userConfig is
  configured but the corresponding shell env var is empty, noting that
  `/devin:*` curl-based commands will return 401 until the shell export is also
  added.

### Migration (existing users)

- No action required for existing shell-env setups — they continue working
  unchanged. `DEVIN_SERVICE_USER_TOKEN` and `DEVIN_ORG_ID` shell exports are
  still read by all `/devin:*` commands.
- Recommended for new installs: answer the userConfig prompt at plugin enable so
  the token is keychain-backed and Claude Code's MCP env substitution handles
  authentication for the MCP server without a shell export. **`/devin:*`
  curl-based commands still need the same values exported in the shell** — they
  do not read userConfig directly. In this release the two sources remain
  independent for backward compat: keychain backs the MCP, shell env backs the
  curl-based commands. Power users who want the curl path to work without a
  shell export can author a thin per-command CLI bridge that resolves the
  credential from the keychain at invocation time — see yellow-morph's
  `bin/start-morph.sh` for a reference pattern of that shape.

## 2.1.2

### Patch Changes

- [#255](https://github.com/KingInYellows/yellow-plugins/pull/255)
  [`3b4025e`](https://github.com/KingInYellows/yellow-plugins/commit/3b4025e8c1af062223ea8db4bf6b067f439156c6)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Set memory
  scope on workflow orchestrators; sharpen overlap descriptions

  Add `memory: project` to 4 workflow orchestrators (brainstorm-orchestrator,
  knowledge-compounder, spec-flow-analyzer in yellow-core; devin-orchestrator in
  yellow-devin) so they accrue cross-session learning per project. The correct
  frontmatter form is a scope string (`user`/`project`/`local`), not the boolean
  `memory: true` used elsewhere in the codebase.

  Also correct invalid `memory: true` to `memory: project` on the remaining 12
  agents that were not covered by the parent PR's review-agent sweep:
  yellow-core (repo-research-analyst, git-history-analyzer, security-reviewer,
  performance-reviewer, security-lens, session-historian), yellow-research
  (code-researcher, research-conductor), yellow-docs (doc-auditor,
  doc-generator, diagram-architect), and yellow-review
  (project-compliance-reviewer). After this PR, no agent in the repository
  declares the invalid `memory: true`.

  Note on tool surface: per Claude Code docs, `memory: <scope>` automatically
  enables Read/Write/Edit so agents can persist learnings to
  `.claude/agent-memory/<name>/`. For yellow-review's review agents — which the
  plugin's CLAUDE.md documents as "report findings, do NOT edit project files
  directly" — the prompt-level read-only contract remains the source of truth;
  the orchestrating `/review:pr` command applies all fixes. The implicit
  Write/Edit grant is required for memory persistence and does not reflect a
  change in agent responsibility.

  Sharpen the `description:` trigger clauses for two overlap pairs:
  - security-sentinel (active vulnerabilities) vs security-debt-scanner (debt
    patterns that could become vulnerabilities)

  The code-simplicity-reviewer vs code-simplifier pair already had clear
  pre-fix/post-fix trigger clauses — no change needed there.

## 2.1.1

### Patch Changes

- [`9c01fbf`](https://github.com/KingInYellows/yellow-plugins/commit/9c01fbf4f95973bdeab77a67eb4b68d62d0bdc29)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Fix 403 error
  when sending messages to Devin sessions by adding ManageOrgSessions permission
  probe to setup and PR comment fallback to message/review-prs commands

## 2.1.0

### Minor Changes

- [`f2e890a`](https://github.com/KingInYellows/yellow-plugins/commit/f2e890aff6868a7926eab930c20dbddc33c2683f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add a
  `/devin:review-prs` command for discovering Devin-authored PRs in the current
  repository, triaging review findings, and choosing whether to fix them locally
  or send remediation back to Devin.

All notable changes to this plugin are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [2.0.1] - 2026-02-25

### Fixed

- Remove unsupported `changelog` key from plugin.json that blocked installation
  via Claude Code's remote validator.

---

## [2.0.0] - 2026-02-23

### Added

- Add devin-orchestrator agent for multi-step plan-implement-review cycles.

### Changed

- Migrate to Devin V3 API. Breaking change: all session management endpoints
  updated.

---

## [1.0.0] - 2026-02-18

### Added

- Initial release — Devin.AI integration for multi-agent workflows: delegate
  tasks, research codebases, orchestrate plan-implement-review chains.

---

**Maintained by**: [KingInYellows](https://github.com/KingInYellows)
