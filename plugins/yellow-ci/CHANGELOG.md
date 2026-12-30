# Changelog

## 1.5.18

### Patch Changes

- [#2212](https://github.com/KingInYellows/yellow-plugins/pull/2212)
  [`a4e608a`](https://github.com/KingInYellows/yellow-plugins/commit/a4e608aadbc18d451b805e7eca752741b999d19d)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Clarify CI
  artifact handling and runner selection. Keep the artifact fences, redaction
  rules and canonical runner config format. Name the diagnostics agent for F02,
  F04 and F09.

- [#2197](https://github.com/KingInYellows/yellow-plugins/pull/2197)
  [`0fa628f`](https://github.com/KingInYellows/yellow-plugins/commit/0fa628fe6f0123ca3f3d6740a5e76247ccfdbb96)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Refresh plugin
  READMEs, CLAUDE.md files and reference docs so they match the current code.

- [#2280](https://github.com/KingInYellows/yellow-plugins/pull/2280)
  [`502daab`](https://github.com/KingInYellows/yellow-plugins/commit/502daabe37217a480932c98afca9e52e6d2bc585)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Runner
  placement previews reject names containing consecutive dots, as the inventory
  check already requires. The setup guide explains how missing routing hints
  affect recommendations.

## 1.5.17

### Patch Changes

- [#2150](https://github.com/KingInYellows/yellow-plugins/pull/2150)
  [`45be868`](https://github.com/KingInYellows/yellow-plugins/commit/45be86821ef19d7e58ab1802b3b5f8ab8d6c2461)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Saving a
  documentation draft keeps TOML (`+++`) front matter at the top of the page,
  and keeps the access control list and extended attributes of the file it
  replaces where the system's `cp` can copy them. The preview tells text that
  only looks like an escaped fence marker from a real one, and the agent's notes
  are shown inside a fence. `workflow-optimizer` puts the workflow text of each
  proposal inside the begin and end lines that its own rules ask for.

## 1.5.16

### Patch Changes

- [#2120](https://github.com/KingInYellows/yellow-plugins/pull/2120)
  [`797e749`](https://github.com/KingInYellows/yellow-plugins/commit/797e74998f307b17e961adcb3927523650f6e463)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Ask for
  approval where the user can see it. `/docs:generate` and `/docs:refresh` now
  show each draft themselves, ask, and save only what was shown. Before, their
  agent held a question that Claude Code never shows from a subagent. The
  `workflow-optimizer` agent returns numbered edits for you to choose from
  instead of applying them.

- [#2079](https://github.com/KingInYellows/yellow-plugins/pull/2079)
  [`bfd26bf`](https://github.com/KingInYellows/yellow-plugins/commit/bfd26bfd52c4a0376c2060d5b7b7cce312fa48fe)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/ci:setup-self-hosted` now asks for approval itself. The `runner-assignment`
  agent could not reach the user, so it returns recommendations and no longer
  has `Edit`. The command previews the exact `runs-on` changes, asks, and
  applies only the approved rows, skipping any job that changed since the
  preview.

## 1.5.15

### Patch Changes

- [#1976](https://github.com/KingInYellows/yellow-plugins/pull/1976)
  [`adc18ed`](https://github.com/KingInYellows/yellow-plugins/commit/adc18ed97ebcc317595171c6ac7ac24c6900f755)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Trigger-first
  descriptions for the `/ci:*` commands, skills and agents (yellow-ci 4,515 →
  3,599 characters), with a new `yellow-ci:diagnose` trigger eval set.

- [#1984](https://github.com/KingInYellows/yellow-plugins/pull/1984)
  [`c33fce6`](https://github.com/KingInYellows/yellow-plugins/commit/c33fce60d384452642638c731ed625f9652c069a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Commands and
  skills no longer lose shell positional parameters when invoked with arguments.
  Claude Code replaces bare `$0`-`$9` in command and skill text with the
  arguments, so shell fences now use `${1}` and awk programs use `$(1)`
  (CLAUDE-418).

## 1.5.14

### Patch Changes

- [#1941](https://github.com/KingInYellows/yellow-plugins/pull/1941)
  [`6683f71`](https://github.com/KingInYellows/yellow-plugins/commit/6683f716141e631fea9ca351ae45e426be88af81)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - The
  SessionStart hook no longer prints a false "Cannot start a CI refresh" warning
  when a refresh finishes during the marker check. A `--separate-git-dir`
  checkout now shares its CI result cache with its worktrees, a set `GH_REPO` is
  part of the cache key, a worktree `.git` file is trusted only when its git dir
  points back at it, and a different repository re-cloned at the same path no
  longer shows the old one's failures.

- [#1962](https://github.com/KingInYellows/yellow-plugins/pull/1962)
  [`8695a70`](https://github.com/KingInYellows/yellow-plugins/commit/8695a70822f6fc46468389413887518b1d5d5ebe)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/review:all`
  under Graphite now reads `gt log short --stack`, so its stack scope covers
  only the current stack instead of every tracked branch.

  yellow-core now owns the `## Stack Decomposition` format contract in a new
  `stack-decomposition-format` skill. `stack-decompose` loads it instead of
  restating it, and gt-workflow's `gt-stack-plan` loads it on Claude Code;
  gt-workflow's Codex skill and output style keep copies with the same body.
  `/flow:plan` gains `Edit`, so replacing an existing decomposition no longer
  prompts for permission.

  Docs: the yellow-core README describes `/flow:work` resume for ticked and
  unticked items, and the yellow-ci CLAUDE.md says caches without a repository
  fingerprint skip the re-clone check.

- [#1959](https://github.com/KingInYellows/yellow-plugins/pull/1959)
  [`0230059`](https://github.com/KingInYellows/yellow-plugins/commit/023005990850543ca633d6216971226234935703)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Refresh plugin
  READMEs and CLAUDE.md files: yellow-ci session-start cache, yellow-core
  stack-provider and resume notes, and provider-neutral stack wording in
  yellow-review.

## 1.5.13

### Patch Changes

- [#1932](https://github.com/KingInYellows/yellow-plugins/pull/1932)
  [`274763f`](https://github.com/KingInYellows/yellow-plugins/commit/274763fcd4fc82ade1ba52455f0402cd44c86d1b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - SessionStart
  now shows a cached CI result for up to 7 days with its age ("as of 3 h ago")
  instead of hiding it after 1 hour, so someone who starts one session a day
  still sees CI failures. Git worktrees share their main checkout's cache, the
  background refresh logs why it skipped or failed, and an unwritable data
  directory prints a warning instead of silently disabling the refresh.

## 1.5.12

### Patch Changes

- [#1891](https://github.com/KingInYellows/yellow-plugins/pull/1891)
  [`a20b7f7`](https://github.com/KingInYellows/yellow-plugins/commit/a20b7f7ed1f469720cb09c14c4848f1a5af5df93)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - SessionStart no
  longer calls `gh` in the foreground. It reads the result cache first and
  refreshes it in a detached background process, so a cache miss costs about 55
  ms p95 instead of 1.2-1.5 s and a hit about 48 ms instead of 300 ms. Results
  are shown for 10 minutes, shown and refreshed up to 1 hour, then only
  refreshed (was a 60 s TTL) (CLAUDE-369).

## 1.5.11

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

## 1.5.10

### Patch Changes

- [`5469d7f`](https://github.com/KingInYellows/yellow-plugins/commit/5469d7f31858770b9f4390638e64aba84a499f12)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Documentation
  cleanup. `learnings-researcher` now names `/review:all` instead of the retired
  `/review:review-all`. The gt-workflow, yellow-ci, and yellow-devin READMEs
  document `/gt-merge`, `/ci:report-linear`, `/ci:setup-self-hosted`, and
  `/devin:review-prs`, which shipped without README entries. The github-workflow
  README links the stacked-PR plan at its `plans/complete/` path.

## 1.5.9

### Patch Changes

- [`7b9405b`](https://github.com/KingInYellows/yellow-plugins/commit/7b9405b07dacdb16aa99c21ab70528439f057bf4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Bring
  yellow-ci's CI-log redactor and yellow-core's `cs_redact_secrets` to the same
  set of credential shapes. yellow-ci now also masks `ASIA`/`ABIA`/`ACCA` AWS
  keys, Anthropic, OpenAI, Slack, Stripe, Hugging Face, Tavily (`tvly-`),
  Perplexity (`pplx-`) and Semgrep (`sgp_`) keys, credentials in URL userinfo,
  and bare `Basic <base64>` payloads (decoded to tell a `user:pass` from prose),
  in `lib/redact.sh` and in the four skill references that inline its pipeline.
  yellow-core now also masks `gho_`, `ghr_`, `ghu_` and `pypi-` tokens. A new
  parity test fails when either redactor gains a labelled pattern the other
  lacks, or when an inline copy drifts from `redact.sh`.

## 1.5.8

### Patch Changes

- [`85766df`](https://github.com/KingInYellows/yellow-plugins/commit/85766df25bfc66b93bb3b1423e6309b82de43197)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Guard shell
  blocks that parse `ls`, `ps`, `df` or `top` output against user aliases
  (`ls=eza`, `ps=procs`). Plan listings in `/flow:work`, `/flow:review` and
  `/flow:decompose` now go through `command find -H … -exec ls -t {} +`, so an
  aliased `ls` no longer makes them report "no plans" and zsh's `nomatch` error
  no longer leaks on an empty `plans/`. `/plan:status` and
  `/flow:pick-next-shell` get the same `find` existence check, and the
  archived-plan count in `/plan:status` uses it too, so symlinked plans are
  counted and dotfiles are skipped. The codex status listing, the browser-test
  process check, the yellow-debt scanner and yellow-research code-researcher
  cache-directory permission checks, the yellow-ci remote probes, and the
  ruvector and worktree `.ruvector/` checks use `command`.

## 1.5.7

### Patch Changes

- [`8e64f62`](https://github.com/KingInYellows/yellow-plugins/commit/8e64f621fbdc5feffd5ca3a4382043dc3e5eb7d4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Suppress
  automatic Claude-command migration in Codex manifests so installed skills stay
  within each plugin's catalog allowlist.

- [`8e64f62`](https://github.com/KingInYellows/yellow-plugins/commit/8e64f621fbdc5feffd5ca3a4382043dc3e5eb7d4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Document
  verified Codex 0.157.0 hook lifecycle behavior and the requirement to review
  and trust installed hook definitions. Keep Graphite MCP startup separate from
  account authentication and skill activation.

- [`8e64f62`](https://github.com/KingInYellows/yellow-plugins/commit/8e64f621fbdc5feffd5ca3a4382043dc3e5eb7d4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Carry shared
  author/identity metadata and validated Codex invocation policy. Enforce
  explicit-only thermonuclear selection on the pinned host.

- [`8e64f62`](https://github.com/KingInYellows/yellow-plugins/commit/8e64f621fbdc5feffd5ca3a4382043dc3e5eb7d4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Move CI
  diagnosis, runner health, and Graphite setup details into flat skill-local
  references while preserving validation, sanitization, shell self-containment,
  and confirmation gates.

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

## 1.5.6

### Patch Changes

- [`9ad2fd2`](https://github.com/KingInYellows/yellow-plugins/commit/9ad2fd241602bc0307f56c7bb1e2b178a7273d52)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/ci:setup-runner-targets`: the merged-cache block's fence now starts at
  column 0. Its body sat at column 0 inside a list-item fence indented two
  spaces, so CommonMark renderers ended the fence at the first line and showed
  the shell comments as headings.

- [`383c5b1`](https://github.com/KingInYellows/yellow-plugins/commit/383c5b1b509585f1a536814e7f4f0673dbc47f15)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Make shell
  blocks work when Claude Code's Bash tool runs them under zsh:
  - yellow-ruvector: `/ruvector:setup` and `/ruvector:status` blocks that source
    `lib/install-ruvector.sh` or `hooks/scripts/lib/resolve.sh` now run in a
    bash child (`bash /dev/fd/3 3<<'TAG'`); both libraries use bash-only
    constructs (`BASHPID`, `${!…}`, `BASH_SOURCE`).
  - yellow-ci: the runner-targets merge block runs in a bash child, and the
    `/ci:setup` and `/ci:setup-runner-targets` validation instructions call the
    bash-only `validate.sh` through `bash -c`. `ci-runner-health` no longer
    declares `local status` (read-only in zsh). `redact.sh` is now tested under
    both shells.
  - yellow-ci: `fence_log_content` printed no begin fence under bash — bash's
    `printf` read the `---` format as an option — leaving CI logs wrapped in an
    unbalanced injection fence. It now prints both fence lines.

- [`86b8e23`](https://github.com/KingInYellows/yellow-plugins/commit/86b8e23ea411f89c3f935ef1fc1fbdf0998c177d)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Document the
  bash/zsh contract for sourced shell libraries in each plugin's CLAUDE.md:
  which libraries are bash-only and must be sourced in a
  `bash /dev/fd/3 3<<'TAG'` child, and which are dual-shell.

- [`86b8e23`](https://github.com/KingInYellows/yellow-plugins/commit/86b8e23ea411f89c3f935ef1fc1fbdf0998c177d)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Document each
  plugin's shell tier under a consistent `**Shell libraries and zsh:**` note in
  its CLAUDE.md: which libraries are dual-shell or bash-only, and how blocks
  stay runnable under zsh.

- [`86b8e23`](https://github.com/KingInYellows/yellow-plugins/commit/86b8e23ea411f89c3f935ef1fc1fbdf0998c177d)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Follow-up zsh
  fixes from review:
  - Bash-only blocks now run as `bash /dev/fd/3 3<<'TAG'`, which the stacked-PR
    providers' git-push hook can inspect (the earlier
    `bash -c "$(cat <<'TAG' …)"` form was refused as unverifiable) and which
    keeps the caller's stdin.
  - gt-workflow: `gt-setup`'s version check split the version into a 0-based
    array and passed every version under zsh; it now compares with awk.
  - yellow-core: `/flow:compound --in-pr` no longer loses `gh pr view` to zsh's
    `noclobber` (`2>|` onto its mktemp file).
  - yellow-composio: the usage counter writes through a fresh `mktemp` name
    rather than a fixed `.tmp` a repo could ship as a symlink.
  - yellow-ci: validation one-liners single-quote the value.

## 1.5.5

### Patch Changes

- [`ac9831f`](https://github.com/KingInYellows/yellow-plugins/commit/ac9831f647b322c83d16db8489e028b5d3ffba6b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  docs(CLAUDE.md): currency sweep across all plugin CLAUDE.md files — fix stale
  counts and archived-plan paths, replace hardcoded Graphite conventions with
  the `/stack:status` provider rule, correct MCP tool namespaces and dependency
  tables, and add per-plugin Testing sections.

## 1.5.4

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

- [`05a6ff4`](https://github.com/KingInYellows/yellow-plugins/commit/05a6ff48450ebbf5d82194a98867febf871f39e4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Expose
  `yellow-thermonuclear-review` — and only that skill — to the Cursor and Codex
  distribution targets. `catalog/plugins/yellow-review.json` sets
  `targets.codex.enabled: true`, adds a `targets.cursor` block, and pins both to
  `skillAllowlist: ["yellow-thermonuclear-review"]`; the generated trees are
  emitted by `pnpm generate:manifests` and contain the one SKILL.md per host, no
  agents, no commands, and no other skill.

  The rubric is the only part of this feature that is host-portable. The
  persona's tool restriction and the orchestrator's `<file-line-counts>`
  injection are Claude Code mechanisms with no equivalent on either target,
  which is why the report-only rails, the untrusted-input handling, and the
  fail-closed size rule are authored into the skill body rather than the agent
  frontmatter — the generator copies only `SKILL.md` plus a flat
  `references/*.md` from inside `skills/<name>/` and normalises frontmatter to
  `name` + `description`, so anything outside that never ships.

  Also documents the MIT attribution inline for the same reason: a relative path
  to a plugin-root licence file would dangle in every distributed copy.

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

## 1.5.3

### Patch Changes

- [#716](https://github.com/KingInYellows/yellow-plugins/pull/716)
  [`d422f55`](https://github.com/KingInYellows/yellow-plugins/commit/d422f55472f16bc14503236d7b64de5e9de4b15f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Reword
  CLAUDE.md's PR-creation convention to point at the resolved active stacked-PR
  provider (`/stack:status`) instead of naming `gt submit` specifically. No
  functional change.

## 1.5.2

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

## 1.5.1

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

## 1.5.0

### Minor Changes

- [#664](https://github.com/KingInYellows/yellow-plugins/pull/664)
  [`a2a3935`](https://github.com/KingInYellows/yellow-plugins/commit/a2a3935b9cee0e0e0bab2953518efb4b91c589e8)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Codex-pilot
  shell 05: yellow-ci becomes the third Codex-enabled plugin (read-mostly
  close-out), producing the final canonical marketplace order
  `[gt-workflow, yellow-core, yellow-ci]`. Its six operational commands
  (`ci-setup`, `ci-setup-runner-targets`, `ci-status`, `ci-diagnose`,
  `ci-lint-workflows`, `ci-runner-health`) become thin `Skill` wrappers over new
  host-neutral canonical skills, joined by the two existing reference skills
  (`ci-conventions`, `diagnose-ci`) — eight skills exposed to Codex.
  `failure-analyst`/`runner-diagnostics` diagnosis is folded inline into the
  `ci-diagnose`/`ci-runner-health` skill bodies as host-neutral prose with a
  built-in Codex `worker`/`explorer` delegation section (the agents stay
  Claude-only). The `SessionStart` hook was ported from `session-start.sh` to a
  dependency-free cross-host Node runtime, proven byte/semantic-equivalent via a
  golden-fixture parity harness (both entrypoints, 9 scenarios) before the bash
  script was deleted; runtime cache writes were relocated to a plugin-data dir
  with a read-only legacy fallback (R38). Host-neutral skill bodies keep the
  exposure lint clean while the `.claude/`-rooted config and env-var handling
  stay in the non-linted command-wrapper/lib/hook layer (R31 × R15).
  `ci-conventions`'s `references/` were relocated out of the skill directory so
  it is generator-clean. `plugin_hooks` remains `removed` on codex-cli 0.144.x,
  so the carried Codex hook is inert; `allow_implicit_invocation` is now honored
  on 0.144.6 but deferred (blocked by this repo's SKILL.md-only generator).

  <!-- markdownlint-disable-file MD041 -->

## 1.4.6

### Patch Changes

- [#633](https://github.com/KingInYellows/yellow-plugins/pull/633)
  [`99dd605`](https://github.com/KingInYellows/yellow-plugins/commit/99dd605cbf72e9ec138627c56bd51224ac985017)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - fix:
  `/ci:setup-self-hosted` spawned the runner-assignment agent with a colon-less
  `subagent_type: "runner-assignment"`, which the Task runtime cannot resolve;
  now uses the fully-qualified `yellow-ci:ci:runner-assignment` form.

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

## 1.4.5

### Patch Changes

- [#572](https://github.com/KingInYellows/yellow-plugins/pull/572)
  [`2cca221`](https://github.com/KingInYellows/yellow-plugins/commit/2cca2214b65ad82b8e52c41b813010c4de5eeb0b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - fix: replace
  stale Linear MCP tool name in /ci:report-linear (`create_issue` → `save_issue`
  with `team`/`labels` params); add executable validation snippets to /ci:setup
  (sources `validate_ssh_host`/`validate_ssh_key_path` via
  `${CLAUDE_PLUGIN_ROOT}`); wire failure-analyst log fetch through
  `redact_secrets` instead of a prose-only redaction instruction

## 1.4.4

### Patch Changes

- [#530](https://github.com/KingInYellows/yellow-plugins/pull/530)
  [`27af862`](https://github.com/KingInYellows/yellow-plugins/commit/27af8620ffeeb797cd0e3ac7edbf58511f9d10dc)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - refactor:
  decompose god functions in yellow-ci shell libs and scripts/

  Decomposes seven flagged complexity hotspots (debt audit findings 005, 018,
  020, 027, 028, 030, 031) — pure extraction, no behavior change. Each refactor
  is covered by characterization or pre-existing tests run before and after.
  - `resolve-runner-targets.sh`: extract `rt_atomic_write()` (deduplicates the
    two tmp+rename cache writes) and `emit_runner_json()` (the JSON-build loop)
    out of the ~213-line `resolve_runner_targets()`. New characterization suite
    `tests/resolve-runner-targets.bats` (8 tests) committed first.
  - `validate.sh`: flatten `validate_ssh_host()`'s 4-deep IPv4 nesting into
    `_validate_private_ipv4()`; split `validate_runner_targets_file()` into
    `_rt_check_yaml_syntax()`, `_rt_check_runner_names()`,
    `_rt_check_target_counts()`.
  - `scripts/validate-agent-authoring.js`: decompose the 225-line top-level scan
    into `validateAgentFile()`, `buildTwoToThreeSegmentMap()`,
    `validateSubagentReferences()`, `validateCommandFiles()`, and a `main()`.
  - `scripts/lint-plugins.sh`: extract the nested skill-reference block into
    `check_skill_references()`.
  - `scripts/backfill-solution-frontmatter.js`: split `processEntry()` into
    `computeAdditions()` + `writeEntry()`; split `fmGetScalar()`'s 3 YAML-form
    branches into `resolveScalarValue()`.

  All gates green: yellow-ci Bats (147 tests), `pnpm test:integration` (99),
  `pnpm lint`, shellcheck.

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

- [#529](https://github.com/KingInYellows/yellow-plugins/pull/529)
  [`8a004b7`](https://github.com/KingInYellows/yellow-plugins/commit/8a004b7f30dcd0b9858f027b7cb5f57d120d398c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - refactor:
  extract validate_file_path to shared yellow-core/lib/validate-fs.sh

  `validate_file_path()` (and `canonicalize_project_dir()`) were copy-pasted
  across `yellow-ci`, `yellow-ruvector`, and `yellow-debt` with divergent
  implementations — a security fix to one copy was easily missed in the others
  (debt audit findings 002/003/004).
  - `plugins/yellow-core/lib/validate-fs.sh` — new canonical home for both
    functions, sourced via `${CLAUDE_PLUGIN_ROOT}/../yellow-core/lib/` per the
    `credential-status.sh` precedent. Canonical impl = yellow-ruvector's
    (separate `canonicalize_project_dir`, `tr -d` newline detection, explicit
    symlink-escape block) plus two deliberate enhancements: optional `$2`
    project root with git-toplevel fallback (yellow-debt callers rely on it),
    and internal root canonicalization for reliable containment checks.
  - The three plugins' local `lib/validate.sh` files now source the shared
    helper with a `[ -f ]` guard and keep only their plugin-specific validators.
  - `plugins/yellow-core/tests/validate-fs.bats` — canonical test suite; each
    plugin's `validate.bats` sources the shared lib directly.

  Review pass follow-ups in this PR:
  - Idempotency guard (`_VALIDATE_FS_LOADED`) added to validate-fs.sh so
    double-sourcing (test setup + runtime hook chain) is safe.
  - yellow-debt declares yellow-core as a required `dependencies` entry; the
    consuming `lib/validate.sh` now warns to stderr when the helper is absent
    rather than letting callers fail silently at exit 127.
  - AGENTS.md and `plugins/yellow-{core,debt,ruvector}` docs updated to point to
    the new shared lib (parallel to the credential-status.sh precedent).
  - `ruvector-conventions` SKILL.md updated to describe the actual `cd+pwd -P` /
    `realpath` validation (no longer `realpath -m`).

## 1.4.3

### Patch Changes

- [`b52d058`](https://github.com/KingInYellows/yellow-plugins/commit/b52d0583f1afd9cc11259b8e4eac62a124596623)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add explicit
  `model:` and `effort:` frontmatter to 8 phase-1 agents to escape the
  inheritance trap on narrow-role agents and add chain-of-thought depth to
  synthesizers/orchestrators.
  - `product-lens-reviewer` (yellow-docs): `model: sonnet` (matches sibling
    reviewers' explicit tiering)
  - `gemini-reviewer`, `opencode-reviewer` (yellow-council): `model: haiku` +
    `effort: low` — CLI relay agents that do no reasoning
  - `learnings-researcher` (yellow-core): `model: haiku` + `effort: low` — BM25
    retrieval, no synthesis; called on every `/review:pr` and `/workflows:plan`
  - `runner-assignment` (yellow-ci): `model: haiku` + `effort: low` —
    deterministic label-matching against fixed runner taxonomy
  - `audit-synthesizer` (yellow-debt): `effort: high` (model already `opus`) —
    cross-scanner deduplication and confidence gating benefit from extended CoT
  - `research-conductor` (yellow-research): `effort: high` (model already
    `opus`) — multi-source fan-out routing involves ambiguous decomposition
  - `brainstorm-orchestrator` (yellow-core): `model: sonnet` + `effort: high` —
    iterative dialogue with research integration; Sonnet is the structured-
    orchestration ceiling

## 1.4.2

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

## 1.4.1

### Patch Changes

- [`13bc50d`](https://github.com/KingInYellows/yellow-plugins/commit/13bc50dda24a384aae78d7340baa8e866cb2791c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - X-01 (audit
  2026-05-07): declare cross-plugin MCP dependencies in three consumer manifests
  that silently require yellow-linear's MCP at runtime. Surfaces install-time
  coupling that previously failed opaquely as "MCP tool not found".

  **yellow-debt:** `/debt:sync` uses
  `mcp__plugin_yellow-linear_linear__create_issue` to push debt findings to
  Linear as issues.

  **yellow-ci:** `/ci:report-linear` uses the same Linear MCP tool to create
  issues from CI failure diagnoses.

  **yellow-chatprd:** `/chatprd:link-linear` uses it to bridge ChatPRD documents
  to Linear issues.

  All three deps are declared `optional: true` (matches npm
  `peerDependenciesMeta` semantics: declared as soft deps for
  audit/documentation purposes; consumers degrade gracefully when yellow-linear
  is absent — the Linear-specific commands surface "plugin not installed" rather
  than crashing).

  The schema extension (`schemas/plugin.schema.json`) and validator addition
  (RULE 11 in `scripts/validate-plugin.js`) ship in the same PR but do not
  require a changeset (root-level files, no plugin touches).

  ⚠️ External smoke gate: do NOT tag a release until a fresh
  `claude plugin install` smoke test confirms Claude Code's remote validator
  accepts the new `optional` and `reason` fields. Local CI passing does NOT
  guarantee remote validator acceptance — see
  `docs/solutions/build-errors/userconfig-type-title-remote-validator-drift.md`
  for the precedent on local-vs-remote validator drift.

## 1.4.0

### Minor Changes

- [`01cc4c0`](https://github.com/KingInYellows/yellow-plugins/commit/01cc4c0246115a5bd3a60d26b956eed90626456b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  prompt-injection hardening to debt scanners and CI agents

  Adds the CRITICAL SECURITY RULES + content-fencing block (already present in
  yellow-core and yellow-review review agents) to 5 yellow-debt scanners
  (ai-pattern, architecture, complexity, duplication, security-debt) and 4
  yellow-ci agents (failure-analyst, workflow-optimizer, runner-assignment,
  runner-diagnostics). These agents read untrusted content (source code, CI
  logs, workflow files) and benefit from the same injection-defense posture as
  the review agents.
  - yellow-debt scanners use the canonical pattern from yellow-core review
    agents (`--- code begin ---` fence, "code comments" wording) which matches
    the `debt-conventions` skill.
  - yellow-ci agents use artifact-typed delimiters (`--- begin ci-log ---`,
    `--- begin workflow-file: <name> ---`, `--- begin runner-output: ... ---`)
    defined in the `ci-conventions` skill, since CI agents process logs and
    workflow files rather than source code.

## 1.3.0

### Minor Changes

- [#255](https://github.com/KingInYellows/yellow-plugins/pull/255)
  [`3b4025e`](https://github.com/KingInYellows/yellow-plugins/commit/3b4025e8c1af062223ea8db4bf6b067f439156c6)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  prompt-injection hardening to debt scanners and CI agents

  Adds the CRITICAL SECURITY RULES + content-fencing block (already present in
  yellow-core and yellow-review review agents) to 5 yellow-debt scanners
  (ai-pattern, architecture, complexity, duplication, security-debt) and 4
  yellow-ci agents (failure-analyst, workflow-optimizer, runner-assignment,
  runner-diagnostics). These agents read untrusted content (source code, CI
  logs, workflow files) and benefit from the same injection-defense posture as
  the review agents.
  - yellow-debt scanners use the canonical pattern from yellow-core review
    agents (`--- code begin (reference only) ---` fence, "code comments"
    wording) which matches the `debt-conventions` skill.
  - yellow-ci agents use artifact-typed delimiters (`--- begin ci-log ---`,
    `--- begin workflow-file: <name> ---`, `--- begin runner-output: ... ---`)
    defined in the `ci-conventions` skill, since CI agents process logs and
    workflow files rather than source code.

## 1.2.0

### Minor Changes

- [`095f325`](https://github.com/KingInYellows/yellow-plugins/commit/095f3255d7402b45d22f6d10f33a7665590c67e3)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add layered
  runner targets configuration system with new `/ci:setup-runner-targets`
  command, global/per-repo config resolution, session-start hook routing
  summary, and semantic scoring in runner-assignment agent.

All notable changes to this plugin are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [1.1.0] - 2026-02-25

### Fixed

- Remove unsupported `changelog` key from plugin.json that blocked installation
  via Claude Code's remote validator.

---

## [1.0.0] - 2026-02-18

### Added

- Initial release — CI failure diagnosis, workflow linting, and runner health
  management for self-hosted GitHub Actions runners.

---

**Maintained by**: [KingInYellows](https://github.com/KingInYellows)
