# Changelog

## 5.3.2

### Patch Changes

- [#2218](https://github.com/KingInYellows/yellow-plugins/pull/2218)
  [`b5d5812`](https://github.com/KingInYellows/yellow-plugins/commit/b5d58125a21ee8ee4e92802e5ef04698156a2cdf)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Clarify
  provider checks and Context7 fallback. Keep unconfirmed providers out of
  active counts and preserve the one-line sentinel and tool boundaries in the
  fallback chain.

- [#2197](https://github.com/KingInYellows/yellow-plugins/pull/2197)
  [`0fa628f`](https://github.com/KingInYellows/yellow-plugins/commit/0fa628fe6f0123ca3f3d6740a5e76247ccfdbb96)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Refresh plugin
  READMEs, CLAUDE.md files and reference docs so they match the current code.

- [#2226](https://github.com/KingInYellows/yellow-plugins/pull/2226)
  [`89d1521`](https://github.com/KingInYellows/yellow-plugins/commit/89d15219eed5570124f0260c25d46aba86c9a5d8)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Shorten
  yellow-research descriptions and lead with the task that selects each entry.
  Separate saved research reports from inline code answers and edits to an
  existing plan.

## 5.3.1

### Patch Changes

- [#2150](https://github.com/KingInYellows/yellow-plugins/pull/2150)
  [`45be868`](https://github.com/KingInYellows/yellow-plugins/commit/45be86821ef19d7e58ab1802b3b5f8ab8d6c2461)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Stop pasting
  raw command arguments into shell blocks. Claude Code puts the argument text
  into a command unescaped, so a quote or `$(...)` in it ran as shell before any
  check. `/plan:complete`, `/worktree:restack`, `/worktree:cleanup`,
  `/docs:audit`, `/docs:generate`, `/docs:refresh`, `/docs:review` and
  `/flow:deepen-plan` now read and check the argument first. Paths that contain
  a single quote or a line break are refused.

  `/docs:refresh` and `/docs:review` also lost values such as the repository
  root between shell calls. Each now does that work in one block, so the check
  that a path stays inside the repository takes effect, and `/docs:refresh`
  finds changed files in every folder.

## 5.3.0

### Minor Changes

- [#2002](https://github.com/KingInYellows/yellow-plugins/pull/2002)
  [`7892a16`](https://github.com/KingInYellows/yellow-plugins/commit/7892a16c3128604d4122f71f8775988b9b84e845)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add an opt-in
  interactive launcher that shares a provider request limit across a deep
  research or plan enrichment run. See completed requests, failures, pending
  reservations and budget refusals for each provider on exit. Check async
  starts, polls and result fetches before extending the allowance.

### Patch Changes

- [#2036](https://github.com/KingInYellows/yellow-plugins/pull/2036)
  [`ff58ce8`](https://github.com/KingInYellows/yellow-plugins/commit/ff58ce8cb44b8ae4ab0f0e76610dae3e28b4ffb4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Correct the
  Ceramic pricing reference and explain why the bundled Exa research jobs can
  fail even when the tools appear in the session. Describe how failed starts
  count toward the request limit.

## 5.2.2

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

## 5.2.1

### Patch Changes

- [`247f773`](https://github.com/KingInYellows/yellow-plugins/commit/247f773eafb3fadcbbd5f9ad7bb9404d5fdcb574)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Replace the
  global ast-grep recipe lock with a per-search token handoff, so the complexity
  and duplication scanners in a parallel `/debt:audit` (and `code-researcher`)
  no longer collide or fall back to Grep (CLAUDE-91). Document the scanners'
  ast-grep value files in the yellow-debt README (CLAUDE-96).

## 5.2.0

### Minor Changes

- [`2f42614`](https://github.com/KingInYellows/yellow-plugins/commit/2f42614e1f41ff0edcea25d64fda2d8ac8b9f01a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Use Ceramic the
  way its docs recommend: research agents now send 2–3 short keyword variants
  per lookup with `maxDescriptionLength: 1000`, and fall back to other providers
  based on how many results contain the query's distinctive terms instead of
  `result.totalResults`, which Ceramic sets to the number of results returned.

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

## 5.1.0

### Minor Changes

- [`8e64f62`](https://github.com/KingInYellows/yellow-plugins/commit/8e64f621fbdc5feffd5ca3a4382043dc3e5eb7d4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add bounded
  shared read-only skills for local complexity scans and public repository
  DeepWiki research, with inline outputs and safe unavailable-tool and
  authentication boundaries.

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

## 5.0.0

### Major Changes

- [`e4b7b84`](https://github.com/KingInYellows/yellow-plugins/commit/e4b7b84aeeb6b0a2f6ec5303096b9f350b4280c1)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Remove the
  bundled ast-grep MCP server and use the `ast-grep` CLI directly. The MCP
  server needed `uvx`, git, Python 3.13 and the binary on the PATH Claude Code
  launched with, and `/research:setup` could never confirm it: its probe called
  `find_code` without the required `project_folder`, uv was only installed when
  ast-grep was missing, and an install mid-session could not start a server that
  had already failed. The four `mcp__plugin_yellow-research_ast-grep__*` tools
  are gone.

  `code-researcher` and yellow-debt's duplication and complexity scanners now
  run `ast-grep run` / `ast-grep scan --inline-rules` through Bash when
  `ast-grep` is on PATH and fall back to Grep otherwise. `research-conductor`
  and yellow-review's `silent-failure-hunter` and `type-design-analyzer` have no
  Bash and use their existing search tools. `install-ast-grep.sh` no longer
  installs uv or pre-warms Python, `/research:setup` reports the CLI as a local
  tool (MCP sources now count out of six), and `/setup:all` no longer probes the
  removed tool or checks `uv` (yellow-research bundled sources now count out of
  five).

### Patch Changes

- [`2562c61`](https://github.com/KingInYellows/yellow-plugins/commit/2562c61c6be8216c60730724336db6c2f9bcb5a0)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Pass ast-grep
  values to the CLI through files instead of heredocs, and never paste any value
  or path into shell source. `code-researcher` and yellow-debt's duplication and
  complexity scanners run two fixed blocks unchanged. The first takes a per-user
  lock in a private 0700 state directory (`$XDG_RUNTIME_DIR/yellow-ast-grep`,
  else `~/.cache/yellow-ast-grep`), creates a values directory with `mktemp -d`
  and records it in a pointer file. The agent writes the pattern, language, path
  or relational rule into that directory with the Write tool, and the second
  block reads the pointer and each value with `$(cat -- file)`. No value is ever
  shell text, so neither a pattern nor a directory name can break out of
  quoting. A concurrent search gets "busy", and a lock older than 15 minutes is
  treated as stale and released without deleting anything. The recipe refuses
  missing, empty or unsafe values and keeps the language and path allow-lists
  and the output caps. It only accepts a directory directly under the resolved
  TMPDIR that holds the first step's marker, and leaves any other directory
  untouched. It creates its trusted `-c` config with `mktemp`, so a planted file
  or symlink is never written through. When it finishes it deletes only its own
  files and then the empty directory, never `rm -rf`, and releases the lock.
  `code-researcher` gains the Write tool for these value files only.

  Document the new `Write` permission and temp-file workflow in the
  yellow-research README and CLAUDE.md, yellow-debt's CLAUDE.md and
  `docs/security.md`.

## 4.2.3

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

## 4.2.2

### Patch Changes

- [`fac0932`](https://github.com/KingInYellows/yellow-plugins/commit/fac0932fd4ea079e9771af337b10d36d660aaed1)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  fix(yellow-research): `/research:setup` no longer says a shell-env-only API
  key makes the MCP fail. The `start-*.sh` wrappers fall back to `EXA_API_KEY`,
  `TAVILY_API_KEY` and `PERPLEXITY_API_KEY` (userConfig wins when both are set),
  so the status line reads
  `set (shell env only — MCP reads it via the start-*.sh fallback)`, a rejected
  live probe lists only real causes, and the `research-patterns` skill describes
  the same precedence. When a userConfig key is also set, the shell-key probe
  now reports
  `PRESENT (userConfig takes precedence — shell key probe: ACTIVE|INVALID)`
  (Perplexity stays pending until its MCP tools are visible) instead of a
  misleading ACTIVE/INVALID. Without jq the override is not applied (the
  userConfig check is then a substring match that can false-positive) and the
  detail says so, and each Step 3 probe block now prints its `provider`,
  `provider_status` and `provider_detail` lines so Steps 4 and 5 can read the
  result.

- [`e3589fc`](https://github.com/KingInYellows/yellow-plugins/commit/e3589fca291ef429c87654047913c4d1c6a5726a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  fix(yellow-research): `/research:setup` now finds userConfig API keys in the
  credentials store (`.pluginSecrets` in `~/.claude/.credentials.json` on Linux)
  and matches plugin ids of the form `<name>@yellow-plugins`, instead of only
  checking `settings.json` and reporting configured keys as NOT SET. jq exit 4
  (no output) now counts as "absent" rather than a parse error. The SessionStart
  credential-status hook now locates yellow-core in the installed plugin cache
  (`cache/<marketplace>/<plugin>/<version>/`), so `credential-status.json` is
  actually written for `/setup:all`.

## 4.2.1

### Patch Changes

- [`9ad2fd2`](https://github.com/KingInYellows/yellow-plugins/commit/9ad2fd241602bc0307f56c7bb1e2b178a7273d52)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Fix the
  context7-cache skip-if-fresh test: seed the cache with the current lockfile
  fingerprint, since package.json is fingerprinted and an empty fingerprint
  correctly invalidates the cache. Test-only; no runtime change.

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

## 4.2.0

### Minor Changes

- [`da07a12`](https://github.com/KingInYellows/yellow-plugins/commit/da07a12669628964f06a305bd04bdc0c15a8def7)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Bump the pinned
  `ast-grep-mcp` commit from `674272f` to `149e20d`. The old pin's unbounded
  `mcp[cli]>=1.6.0` dependency now resolves `mcp` 2.x, which removed
  `mcp.server.fastmcp`, so the ast-grep MCP server crashed at startup and
  `/research:code` / `/research:deep` lost AST search. Upstream migrated to MCP
  2 and pins `mcp[cli]==2.1.0`; the four tools (`find_code`,
  `find_code_by_rule`, `dump_syntax_tree`, `test_match_code_rule`) are
  unchanged. Restart Claude Code after updating — a failed MCP connection stays
  cached for about 15 minutes.

- [`471f786`](https://github.com/KingInYellows/yellow-plugins/commit/471f786197677f82bde63754b4605ffd75889490)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Ceramic is
  OAuth-only: `CERAMIC_API_KEY` is no longer read anywhere. The Ceramic MCP
  always authenticated via OAuth 2.1, but `/research:setup` still checked the
  key, validated its `cer_sk` format and ran a REST live-probe with it, and
  `/setup:all` listed it — suggesting a key was required. `/research:setup` and
  `/setup:all` now decide Ceramic availability from `ceramic_search` visibility
  alone, and the docs name EXA, Tavily and Perplexity as the only API keys. An
  exported `CERAMIC_API_KEY` is ignored; unset it if you like. The opt-in live
  REST test (`tests/integration/ceramic.test.ts`) is removed. The key name stays
  on the never-commit and name-based redaction lists.

## 4.1.2

### Patch Changes

- [`ac9831f`](https://github.com/KingInYellows/yellow-plugins/commit/ac9831f647b322c83d16db8489e028b5d3ffba6b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  docs(CLAUDE.md): currency sweep across all plugin CLAUDE.md files — fix stale
  counts and archived-plan paths, replace hardcoded Graphite conventions with
  the `/stack:status` provider rule, correct MCP tool namespaces and dependency
  tables, and add per-plugin Testing sections.

## 4.1.1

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

## 4.1.0

### Minor Changes

- [#726](https://github.com/KingInYellows/yellow-plugins/pull/726)
  [`575f8cd`](https://github.com/KingInYellows/yellow-plugins/commit/575f8cd83ab3afc63174af8254029b7070957876)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - yellow-research
  now bundles the public DeepWiki MCP server as its canonical home (moved from
  yellow-devin), bringing the plugin to seven bundled research sources.
  `/research:setup` probes the self-owned server and no longer directs users to
  install yellow-devin for DeepWiki access.

## 4.0.0

### Major Changes

- [#704](https://github.com/KingInYellows/yellow-plugins/pull/704)
  [`fbe5df7`](https://github.com/KingInYellows/yellow-plugins/commit/fbe5df71338c94fe00f86923514aed8872d97f3c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Rename the
  `workflows:` command namespace to `flow:`. Native Claude Code's built-in
  `/workflows` occupies that autocomplete prefix, so typing `/workflows` no
  longer narrows to these commands; `/flow` does.

  The nine yellow-core commands are now `/flow:brainstorm`, `/flow:spec`,
  `/flow:decompose`, `/flow:pick-next-shell`, `/flow:expand-shell`,
  `/flow:plan`, `/flow:work`, `/flow:review`, and `/flow:compound`. Their
  directory moved to `commands/flow/`, and `/flow:work`'s progressive-disclosure
  reference moved to `references/flow-work/` alongside the `work.md` path that
  loads it. Runtime surfaces moved with the names: `skill:` dispatch targets,
  log tags, user-facing error text, and the `<!-- Updated by flow:work -->`
  marker `/flow:work` stamps into plan files.

  yellow-research's `/workflows:deepen-plan` becomes `/flow:deepen-plan`, moving
  to `commands/flow/` alongside the yellow-core commands it shares a namespace
  with. Its documented pipeline is now `/flow:plan` → `/flow:deepen-plan` →
  `/flow:work`.

  yellow-linear takes a `patch`: `/linear:work` dispatches into the renamed
  namespace via `skill: "flow:plan"`, and those two dispatch strings would have
  silently failed to resolve at runtime had they been left behind. No
  yellow-linear command name changes.

  yellow-review takes a `patch` for the same reason: `/review:sweep-all`'s
  end-of-loop learning capture dispatches `skill: "flow:compound"`.

  gt-workflow takes a `patch`: its stack-decomposition skills, output styles,
  and docs name `/flow:work` / `/flow:plan` as the plan consumer, updated from
  the retired `workflows:` names.

  yellow-docs takes a `patch`: `/docs:review` Step 9 offers a compound handoff
  to the user, and that offer named a command this release deletes. Swept here
  rather than in the follow-up prose PR — a handoff a user can accept at runtime
  is a functional surface, not prose.

  `major` for both: the old `/workflows:*` command files are deleted outright
  with no forwarding alias, and both AGENTS.md and `CONTRIBUTING.md` state the
  bump-type rule as major for "removal of a command" / "removed or breaking
  command interfaces" with no carve-out for a marketplace with no external
  install base. The singular `yellow-core:workflow:*` agent namespace is
  unchanged.

  A new CI gate, `pnpm validate:flow-namespace`, walks the whole repository
  (including hidden directories) for surviving `workflows:` references and fails
  on any that is not in `scripts/flow-namespace-allowlist.json` at its exact
  expected occurrence count. The allowlist shrinks to nothing as the remaining
  prose sweep lands.

## 3.4.3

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

## 3.4.2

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

## 3.4.1

### Patch Changes

- [#636](https://github.com/KingInYellows/yellow-plugins/pull/636)
  [`95b182c`](https://github.com/KingInYellows/yellow-plugins/commit/95b182c18575a5dc5277058da7dc172b970323fe)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - docs: document
  the bundled-Tavily/EXA vs claude.ai native-connector overlap — new
  `docs/research-connector-overlap.md` records the three-tier prefix priority
  order (bundled preferred), and the plugin README cross-links it.

## 3.4.0

### Minor Changes

- [#615](https://github.com/KingInYellows/yellow-plugins/pull/615)
  [`e6b1ac7`](https://github.com/KingInYellows/yellow-plugins/commit/e6b1ac77ea71da5e93831abcd3d603faa51d70ca)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Adopt the
  run-artifact convention at the `/research:deep` ⇄ `research-conductor`
  boundary: the command creates a per-run directory via `mktemp`, the conductor
  writes the full synthesis to `<run_dir>/synthesis.md` and returns a compact
  confirmation + path (inline return only when the artifact write fails), and
  the command reads the artifact back before writing `docs/research/<slug>.md`.
  yellow-core: the Subagent Failure Convention reference gains an
  adopter/exemption list and corrects its stale claim that `CLAUDE_PLUGIN_DATA`
  is undocumented (it is documented — as the persistent data dir, which is why
  RUN_DIR still must not use it).

## 3.3.1

### Patch Changes

- [#601](https://github.com/KingInYellows/yellow-plugins/pull/601)
  [`128149b`](https://github.com/KingInYellows/yellow-plugins/commit/128149b5188fbd0367f8045c799aa3c59e03c727)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  docs(optimization): Tier 1 quick wins C1-C4 — self-description layer fixes.

  C1: rewrite 5 weak `user-invokable: false` skill descriptions
  (security-fencing, research-patterns, codex-patterns, composio-patterns,
  mempalace-conventions) with concrete "Use when" triggers, removing topic
  enumeration and "integration context" boilerplate.

  C2: add one negative-disambiguation clause each to 5 confusable surfaces:
  optimize vs /workflows:review, debugging vs /codex:rescue, session-history vs
  ruvector recall, and /ruvector:memory <-> /mempalace:search pointing at each
  other. Additive only — no existing trigger removed.

  C3: fix stale yellow-core catalogs — CLAUDE.md Skills (13)→(18), README.md
  Skills table 9→18 rows, learnings-researcher.md Integration section corrected
  to the real dispatch sites (/review:pr, /review:review-all, /docs:review).

  C4: split the 168-line Subagent Failure Convention section out of
  create-agent-skills/SKILL.md (513 lines, over its own 500-line ceiling) into
  references/subagent-failure-convention.md behind a load stub that preserves
  the section heading. SKILL.md is now 365 lines.

  Review follow-up: review-pr.md's Step 5 citation now points at the new
  references/subagent-failure-convention.md for the "When the convention
  applies" subsection (the C4 move relocated it out of SKILL.md).

  Doc-only; no scripts, hooks, schemas, or CI behavior change. Root CLAUDE.md
  (C5) and root README recounts ship in the same PR without a changeset (outside
  plugins/).

## 3.3.0

### Minor Changes

- [#598](https://github.com/KingInYellows/yellow-plugins/pull/598)
  [`c547322`](https://github.com/KingInYellows/yellow-plugins/commit/c54732264cd05cac5eb37ddd31b2a4dc904dce58)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  feat(library-context): close the context7 cache loop — tier2 doc-content
  cache + runtime writeback

  Two ends of the cache loop noted as out-of-scope in PR #538 are now wired:
  `hooks/lib/context7-cache.sh` gains `_lc_lookup_docs` (tier2 reader),
  `_lc_write_tier1`, and `_lc_write_tier2` (atomic-merge writers with LRU
  eviction at 50 entries), exposed via two new wrappers —
  `bin/lc-cache-lookup-docs` and `bin/lc-cache-write <tier> <args...>`.

  SKILL.md's Step 1 (library-id resolution) and Step 2 (document lookup) now
  instruct writeback after a successful live MCP call, so the cache warms with
  use instead of only filling via the SessionStart pre-warm.
  `best-practices-researcher.md`'s inlined safe-chain block gains the same
  symmetric tier1/tier2 writeback (renumbered 1.1-1.5), preserving the RULE 13
  drift sentinel unchanged.

  Writebacks are advisory — a failed write is logged to stderr and swallowed,
  never blocking the agent whose MCP call already succeeded. `reference.md`'s
  Cache section is rewritten to describe the shipped tier2 lookup/write API and
  the runtime writeback contract in place of the earlier "reserved for a future
  round" framing.

## 3.2.3

### Patch Changes

- [#597](https://github.com/KingInYellows/yellow-plugins/pull/597)
  [`b9f96da`](https://github.com/KingInYellows/yellow-plugins/commit/b9f96dafa86aaa210cd4fbe6b85f97f8569c0626)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add RULE 13 to
  `validate-agent-authoring.js`: agents listing a context7 tool
  (`mcp__context7__resolve-library-id`/`query-docs`/`get-library-docs`) must
  either preload `skills: [library-context]` or carry the inline drift sentinel
  `context7 unavailable — falling back to` (em dash U+2014). Catches a
  corrupted/missing fallback chain at CI instead of code-review time. Also
  de-scopes the deferred-lint promise and the speculative opt-in-adoption
  backlog from the skill's `reference.md`.

## 3.2.2

### Patch Changes

- [#566](https://github.com/KingInYellows/yellow-plugins/pull/566)
  [`70813bb`](https://github.com/KingInYellows/yellow-plugins/commit/70813bbb4da3c6d41ccecca1fac8a37c9d374972)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Make hook
  scripts executable and correct stale yellow-composio setup docs.
  - chmod +x the SessionStart/Stop hook scripts in yellow-core
    (`hooks/scripts/stop.sh`, `hooks/scripts/session-start.sh`), yellow-composio
    (`hooks/check-mcp-url.sh`), and yellow-research
    (`hooks/write-credential-status.sh`). This clears the
    `claude plugin validate` "not executable" warnings and aligns these four
    with every other hook script in the repo (all already executable). The hooks
    are registered as `bash ${CLAUDE_PLUGIN_ROOT}/...sh`, so they already ran
    regardless — this is a warning/consistency cleanup, not a behavior change.
  - yellow-composio: fix `commands/composio/setup.md`, which still claimed the
    `userConfig` fields were `required: true`. They are not (the flag was
    removed per claude-code#39827, which does not block install/enable). The
    `bin/start-composio.sh` wrapper's non-zero exit on empty values is the
    actual safeguard. The troubleshooting prose now matches the plugin manifest
    and CLAUDE.md.

## 3.2.1

### Patch Changes

- [#564](https://github.com/KingInYellows/yellow-plugins/pull/564)
  [`0494696`](https://github.com/KingInYellows/yellow-plugins/commit/04946963ccaaf93f8b1818a6232fe1a39ffab9c1)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Make the
  morphmcp tool-name note in `/research:setup` version-agnostic ("In current
  morphmcp the tool is named `codebase_search`") so it no longer pins a specific
  morphmcp version that drifts on every bump. No behavior change.

## 3.2.0

### Minor Changes

- [#537](https://github.com/KingInYellows/yellow-plugins/pull/537)
  [`dbe1d70`](https://github.com/KingInYellows/yellow-plugins/commit/dbe1d70a4839049b44d9a57344eb69ba3c0d9bbc)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  feat(yellow-research): SessionStart context7 cache pre-warm hook

  Adds an asynchronous SessionStart pre-warm of the context7 library docs cache
  so common library queries don't burn the anonymous global pool. Merged into
  the existing `hooks/write-credential-status.sh` (background subshell,
  fire-and-forget) so SessionStart cost stays under the ~3s UX budget —
  yellow-morph `prewarm-morph.sh` precedent.

  **Cache shape** at
  `${CLAUDE_PLUGIN_DATA}/context7-cache-<md5_of_project_dir>.json`:
  - `tier1` — `library-name → {library_id, fetched_at}` (24h TTL, capped at top
    5 libs from project lockfiles)
  - `tier2` — `library-id|topic → {docs, fetched_at}` (4h TTL, max 50; reserved
    for future lazy population on cache miss)
  - `lockfile_fingerprint` — mtimes of all detected lockfiles for invalidation
    tracking
  - `schema: "1"` for forward-compatibility

  **Lockfile support:** package-lock.json, pnpm-lock.yaml, yarn.lock,
  Cargo.lock, go.sum, requirements.txt (+ package.json fallback).

  **Auth:** uses `CONTEXT7_API_KEY` as `Authorization: Bearer` when set;
  anonymous otherwise. Anonymous quota is 200 req/hr global pool (per live
  `ratelimit-limit` header on context7's HTTP API, 2026-05-17).

  **HTTP API** verified live:
  `GET https://context7.com/api/v1/search?query=<name>` returns
  `{results: [{id: "/owner/repo", ...}]}`. The MCP server (used by agents at
  runtime) is unaffected — the hook hits the HTTP API directly since shell hooks
  can't invoke MCP tools.

  **Safety:** atomic-rename writes (yellow-ci precedent), idempotent re-source
  guard, no `set -e`, fire-and-forget background subshell so hook errors never
  block session start. Skips cleanly when curl/jq missing, CLAUDE_PLUGIN_DATA
  unset, no lockfile, or cache fresh (< 24h).

  14 bats tests cover: no-lockfile skip, CLAUDE_PLUGIN_DATA-unset skip,
  anonymous warm, authenticated warm, fresh-cache skip, corrupted-cache rewrite,
  lockfile scanning for package.json + Cargo.lock, pre-warm cap, atomic write,
  idempotent re-source.

- [#536](https://github.com/KingInYellows/yellow-plugins/pull/536)
  [`ac8db1f`](https://github.com/KingInYellows/yellow-plugins/commit/ac8db1fc146b63f12634968ecd574a333cfa82b0)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  feat(yellow-research): add `library-context` skill + refactor
  `code-researcher` to preload it

  New canonical SKILL.md at `plugins/yellow-research/skills/library-context/`
  defines the context7 → EXA → WebSearch fallback chain for library
  documentation lookup: ToolSearch availability detection, two-step invocation
  (`resolve-library-id` → `query-docs`), disambiguation rules, rate-limit
  handling (anonymous 60 req/hr global pool), citation format, and the
  drift-detection sentinel phrase `context7 unavailable — falling back to`
  (Unicode em dash U+2014).

  Sibling `reference.md` holds distribution rationale, the deferred RULE 13
  drift lint grep, the consumer enumeration, and the deferred cache-hook
  contract. Loaded on demand, not auto-injected by `skills:` preload.

  `code-researcher.md` now preloads via `skills: [library-context]` and
  delegates library-doc routing to the skill (inline context7/fallback prose
  removed from the "Source Routing" section; table row points to the skill).

  Cross-plugin consumers (initial: yellow-core `best-practices-researcher`)
  inline the safe-chain block verbatim since `anthropics/claude-code#15944`
  (cross-plugin `skills:` resolution) is closed not planned.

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

- [#538](https://github.com/KingInYellows/yellow-plugins/pull/538)
  [`253e453`](https://github.com/KingInYellows/yellow-plugins/commit/253e453e4329754d21d2f647dc4180645bd070fb)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  feat(library-context): wire cache reader into Step 1 (closes PR #537's
  chatgpt-codex consumer gap)

  PR #537 (`yellow-research` SessionStart context7 cache pre-warm hook) shipped
  the cache-write side + the `bin/lc-cache-lookup` reader infrastructure, but
  the SKILL.md and best-practices-researcher inlined block — both shipped on PR
  #536 — still instructed agents to call `mcp__context7__resolve-library-id`
  directly. So the pre-warm consumed context7 quota and wrote a cache nothing
  read; net effect was making the anonymous-pool pressure worse, not better.

  This commit closes the loop:
  - `plugins/yellow-research/skills/library-context/SKILL.md` Step 1 rewritten
    as "cache-first" — instructs agents to call
    `bash ${CLAUDE_PLUGIN_ROOT}/bin/lc-cache-lookup <name>` first and skip the
    MCP resolve when output is non-empty. The wrapper exits 0 on every path
    (cache miss, expired, helper absent, jq missing), so empty output is the
    safe fallback signal — never an error.
  - `plugins/yellow-core/agents/research/best-practices-researcher.md`: inlined
    block adds an optional 1.1 pre-step that calls the helper at
    `${CLAUDE_PLUGIN_ROOT}/../yellow-research/bin/lc-cache-lookup` (the
    established cross-plugin path pattern documented in `AGENTS.md` and
    `plugins/yellow-core/CLAUDE.md`). The call is suffixed with
    `2>/dev/null || true` so bash exit 127 (yellow-research not installed) is
    absorbed into the same empty-output branch as a real cache miss. `Bash` is
    added to the agent's `tools:` list since the body now invokes the Bash tool.
    Other safe-chain steps renumber to 1.2-1.4; HTML annotation enumerates the
    five intentional deltas vs the canonical SKILL.md block.
  - `reference.md`: "Cache-compatibility (deferred)" → "Cache (consumer wiring
    landed in this PR; hook in PR #537)" with the full cache schema documented.

  Sentinel preserved (2 occurrences in BPR). With this PR + #537 merged, the
  cache loop is closed: SessionStart pre-warms via HTTP → SKILL.md Step 1 reads
  via `lc-cache-lookup` → runtime context7 quota drops on cache hits.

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

## 3.1.3

### Patch Changes

- [#513](https://github.com/KingInYellows/yellow-plugins/pull/513)
  [`af12995`](https://github.com/KingInYellows/yellow-plugins/commit/af129959f2615a348eede582a34e8c27c33bf84e)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  feat(yellow-research): emit credential-status.json from SessionStart

  Adds `hooks/write-credential-status.sh` (wired via plugin.json SessionStart)
  that emits `${CLAUDE_PLUGIN_DATA}/credential-status.json` describing which of
  the three `userConfig` API key fields (perplexity, tavily, exa) are resolved
  from `userConfig` vs shell env vs absent. Ceramic and parallel are
  OAuth-managed (no `userConfig` field) and are intentionally omitted.

  This lets `/setup:all` (in a subsequent PR) classify yellow-research as READY
  when keys are in the keychain (which it couldn't see before — it only probed
  shell env vars). No behavioral change to MCP servers; the 3-element fallback
  wrapper from v3.1.0 already worked correctly at runtime.

## 3.1.2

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

## 3.1.1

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

## 3.1.0

### Minor Changes

- [`f5cac97`](https://github.com/KingInYellows/yellow-plugins/commit/f5cac9791e6f4563f9ed0a8f5e83371f2ba6531d)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  feat(yellow-research): MCP API keys now fall back to shell env when userConfig
  is unset

  Each of the perplexity, tavily, and exa MCP servers now launches via a thin
  wrapper script (`bin/start-<server>.sh`) that resolves its API key with the
  following precedence:
  1. `userConfig` value (preferred — keychain-encrypted via Claude Code)
  2. Shell env fallback: `PERPLEXITY_API_KEY`, `TAVILY_API_KEY`, `EXA_API_KEY`

  Power users who already export these keys in their shell rc no longer have to
  re-enter them through the plugin config UI. If both sources are set,
  `userConfig` wins. If neither is set, the wrapper unsets the empty value so
  the MCP package sees "absent" rather than "explicitly empty"; behavior on the
  no-key path is unchanged.

  The wrapper pattern matches the existing
  `plugins/yellow-morph/bin/start-morph.sh` precedent. `--` separator added
  before forwarded args defends against future flag-injection if Claude Code
  ever passes args to MCP servers.

## 3.0.3

### Patch Changes

- [`a529c54`](https://github.com/KingInYellows/yellow-plugins/commit/a529c54481520876d301a5eec889371601b1b8a7)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - # Fix
  `/research:setup` Perplexity diagnostic + correct stale shell-env docs

  Two related fixes that address user confusion after the v2.0.0 migration to
  userConfig-backed credentials.

  ## Setup-time diagnostic

  Append a v2.0.0 migration hint to the Perplexity / Tavily / EXA "INVALID (HTTP
  401)" decision branch in `/research:setup` Step 3. When a user has a key set
  only in shell env (not userConfig), the curl probe runs and may return HTTP
  401 — but that 401 is structurally ambiguous. Two distinct causes:
  - (a) The key is genuinely expired or revoked.
  - (b) The key in shell env is valid, but `plugin.json` now reads
    `${user_config.<name>}` rather than the shell env, so the MCP never sees the
    key and fails at startup (Perplexity) or runtime (EXA / Tavily) regardless.

  The new message names both causes and tells the user how to act on each:
  regenerate at the provider dashboard for (a),
  `/plugin disable yellow-research && /plugin enable yellow-research` to answer
  the userConfig prompt for (b). Ceramic's branch is unaffected — it has no
  userConfig entry; its REST probe and MCP authentication are independent.

  Implementation detail: the 401/403 diagnostic is inlined into each of the
  three userConfig-capable provider probe blocks (EXA, Tavily, Perplexity),
  inside the curl-ran branch right after `$http_status` is set, so the
  diagnostic evaluates in the same subprocess where the probe ran. Ceramic's
  block runs its own inline decision tree without the v2.0.0 diagnostic. The
  pre-existing standalone post-probe decision-tree block was removed: each
  ` ```bash``` ` block in a command file is a fresh subprocess, so variables set
  in the per-provider blocks (`$curl_exit`, `$http_status`, `$provider_status`,
  `$provider_detail`, `$SKIP_CURL_PROBE`) were never visible to a separate
  decision-tree block. See
  `docs/solutions/code-quality/bash-block-subshell-isolation-in-command-files.md`.

  ## Doc corrections

  The README and `research-patterns` SKILL.md still instructed users to
  `export *_API_KEY` in `~/.zshrc` and "restart Claude Code." That guidance
  became stale on PR #259 / v2.0.0 (May 5, 2026) — `plugin.json` reads
  `${user_config.<key>}` exclusively. Following the old instructions silently
  traps every new user: shell env appears configured but the MCPs never see the
  key. The instructions are replaced with the
  `/plugin disable && /plugin enable` userConfig prompt path, with the
  shell-env-only fallback documented for power users who want a wrapper script.

  `CERAMIC_API_KEY` is still documented as a shell-env var because it gates the
  REST live-probe in `/research:setup`, not the MCP server (which uses OAuth) —
  that part is correct and unchanged.

  ## Out of scope
  - Restoring shell-env-as-MCP-input. PR #259 deliberately moved auth to the OS
    keychain as a hardening pass; that decision stands.
  - Investigating whether the user's specific Perplexity key is itself expired.
    The diagnostic distinguishes the two failure modes so the user can act on
    the right one.

## 3.0.2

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

## 3.0.1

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

## 3.0.0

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

All notable changes to this plugin are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [2.0.0] - 2026-04-17

### Major Changes

- **Breaking:** all three API keys (`PERPLEXITY_API_KEY`, `TAVILY_API_KEY`,
  `EXA_API_KEY`) migrated to `userConfig`. The perplexity, tavily, and exa MCP
  servers now read their API keys from Claude Code's `userConfig` (sensitive,
  keychain-backed) instead of shell env vars. The three keys are declared
  **optional** — the plugin degrades gracefully when any are missing, so
  skipping the prompts is valid for users who only want a subset of research
  sources.

  Empirically verified behavior (MCP stdio probe, 2026-04-17): perplexity
  hard-fails at startup without `PERPLEXITY_API_KEY` (so its tools disappear
  entirely); tavily and exa start without their keys but return runtime errors
  on tool invocation. Either way, `/research:deep` and `/research:code` continue
  to operate with whichever sources are available.

### Migration (existing users)

- Run `claude plugin update yellow-research@yellow-plugins`. Claude Code prompts
  for each key at plugin-enable time; dismiss any you don't want stored.
  Answering preserves the keychain-backed experience; skipping leaves the old
  shell-env path broken for that MCP (since plugin.json now references
  `${user_config.*}`, not `${*_API_KEY}` shell vars).
- Power users who prefer shell env vars can add a thin wrapper script per MCP
  (see yellow-morph's `bin/start-morph.sh` for a pattern), but for most users
  answering the userConfig prompt is the recommended path.

---

## 1.4.2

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

---

## 1.4.0

### Minor Changes

- [`b441164`](https://github.com/KingInYellows/yellow-plugins/commit/b441164550b346b20b73bf466bcbc3e33e823b74)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Fix ast-grep
  MCP Python 3.13 gate with uv-managed Python

  Add `--python 3.13` to uvx args so uv auto-downloads Python 3.13 without
  touching the system Python. Auto-install uv and pre-warm Python 3.13 in the
  install script. Remove Python 3.13 system requirement from setup commands. Fix
  sg/ast-grep binary check inconsistency in setup:all dashboard.

- [#265](https://github.com/KingInYellows/yellow-plugins/pull/265)
  [`635f58d`](https://github.com/KingInYellows/yellow-plugins/commit/635f58d254b22a733f57f72fa15681c56d3f6e86)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add Ceramic.ai
  as the default first-hop research backend across yellow-research and
  yellow-core.
  - yellow-research: bundle a 6th MCP server entry pointing at
    `https://mcp.ceramic.ai/mcp` (OAuth 2.1; same shape as the existing Parallel
    Task block). The `code-researcher` and `research-conductor` agents prefer
    `ceramic_search` for general-web and Simple/Moderate triage tiers, with
    explicit fall-through to the existing Perplexity/Tavily/EXA stack when
    Ceramic is unavailable or returns no useful results. Both agents are
    instructed to rewrite topics into concise keyword form before calling
    Ceramic, since it is a lexical (not semantic) search engine.
    `/research:setup` gains a `CERAMIC_API_KEY` format check, REST live-probe,
    and dashboard row; `CERAMIC_API_KEY` powers the REST probe only — the MCP
    authenticates via OAuth.
  - yellow-core: bundle the same Ceramic MCP entry as a second `mcpServers`
    alongside `context7`. The `best-practices-researcher` agent leads its Phase
    2 web-search step with `ceramic_search`, falling back to built-in
    `WebSearch`. `WebFetch` stays primary for single-URL content fetches
    (Ceramic has no fetch endpoint).

  Pricing: $0.05 per 1,000 queries (vs. tens of $/month per provider in the
  prior stack). Rate limits: 20 QPS pay-as-you-go; 50 QPS Pro.

  No prior backend is removed. Roll back by deleting the `mcpServers.ceramic`
  block from either plugin's `plugin.json`.

- [#290](https://github.com/KingInYellows/yellow-plugins/pull/290)
  [`65e2938`](https://github.com/KingInYellows/yellow-plugins/commit/65e29382c2df760ef62efca337c1fc6160193245)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Fix
  `subagent_type` 2-segment → 3-segment format across the `review:pr` keystone
  and other command files. Claude Code's Task registry resolves agents by the
  literal `plugin:directory:agent-name` triple from frontmatter — the 2-segment
  `plugin:agent-name` form silently mismatches and causes the
  graceful-degradation guard to skip every cross-plugin persona spawn.

  Also updates `scripts/validate-agent-authoring.js` to register both 2-segment
  and 3-segment forms (transitional — the 2-segment form remains accepted by the
  validator so non-keystone callers fail loudly only on the runtime mismatch,
  not on CI). New code should always emit the 3-segment form.

  `yellow-review` (MINOR — keystone behavior fix, no API change):
  - `commands/review/review-pr.md` — Step 3d `learnings-researcher` dispatch
    (`yellow-core:research:learnings-researcher`), the entire always-on /
    conditional / supplementary persona dispatch table (17 entries: 4 always-on
    plus 12 conditional plus 1 supplementary — `yellow-review:review:*` for the
    10 in-plugin personas, `yellow-core:review:*` for the 6 security / perf /
    architecture / pattern / simplicity / polyglot personas,
    `yellow-codex:review:codex-reviewer` for the optional supplementary), Step 8
    `yellow-review:review:code-simplifier`, and Step 9a
    `yellow-core:workflow:knowledge-compounder` all corrected to the
    three-segment registry form.
  - `commands/review/review-all.md` — `learnings-researcher` Task example in the
    inlined per-PR pipeline corrected to
    `yellow-core:research:learnings-researcher`.
  - `skills/pr-review-workflow/SKILL.md` — Cross-Plugin Agent References
    examples corrected to `yellow-core:review:security-sentinel` and
    `yellow-codex:review:codex-reviewer`; pattern hint expanded from
    `yellow-core:<agent-name>` to `yellow-core:<dir>:<agent-name>` so future
    authors copy the right form.
  - `agents/review/code-reviewer.md` — Deprecation stub frontmatter and body
    migration prose updated to spell out the three-segment form
    (`yellow-review:review:code-reviewer` →
    `yellow-review:review:project-compliance-reviewer`); the stub's
    residual_risks JSON also corrected so any caller still landing on the stub
    gets a copy-pasteable replacement string.
  - `CLAUDE.md` Cross-Plugin Agent References — Both intro paragraphs updated to
    specify the three-segment form with a concrete example.

  `yellow-core` (MINOR — self-reference fix on Wave 2 keystone agent and core
  workflow commands):
  - `agents/research/learnings-researcher.md` Integration section — Standalone
    invocation example corrected to `yellow-core:research:learnings-researcher`.
  - `commands/workflows/compound.md` — `knowledge-compounder` dispatch corrected
    to `yellow-core:workflow:knowledge-compounder`.
  - `commands/workflows/work.md` — Codex rescue dispatch corrected to
    `yellow-codex:workflow:codex-executor`.

  `yellow-docs` (MINOR — every cross-agent dispatch was 2-segment):
  - `commands/docs/audit.md` — `doc-auditor` →
    `yellow-docs:analysis:doc-auditor`.
  - `commands/docs/diagram.md` — `diagram-architect` →
    `yellow-docs:generation:diagram-architect`.
  - `commands/docs/generate.md` — `doc-generator` →
    `yellow-docs:generation:doc-generator`.
  - `commands/docs/refresh.md` — both `doc-auditor` and `doc-generator`
    references updated as above.

  `yellow-research` (MINOR — deepen-plan dispatch was 2-segment):
  - `commands/workflows/deepen-plan.md` — `repo-research-analyst` →
    `yellow-core:research:repo-research-analyst`; `research-conductor` →
    `yellow-research:research:research-conductor`.

  Triggers a marketplace release so consumers' plugin caches refresh; the
  keystone is otherwise dispatch-blocked end-to-end.

### Patch Changes

- [`e00b53e`](https://github.com/KingInYellows/yellow-plugins/commit/e00b53e874fe3d053c9f683b2eb86d1e6fe99dff)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Unbundle
  context7 MCP from yellow-core; repoint yellow-research callers to user-level

  Remove the bundled `mcpServers.context7` entry from
  `plugins/yellow-core/.claude-plugin/plugin.json` to avoid the
  dual-OAuth-pop-up issue when users have context7 installed both at user level
  and bundled inside yellow-core (the namespace collision pattern documented in
  `docs/solutions/integration-issues/duplicate-mcp-url-double-oauth.md`). Per CE
  PR #486 (compound-engineering v2.62.0, 2026-04-03) parity.
  - **yellow-core:** `mcpServers` block removed from `plugin.json`;
    `best-practices-researcher` agent's tool list updated to user-level
    `mcp__context7__*` names; CLAUDE.md/README.md updated to recommend
    user-level install; statusline/setup.md no longer lists yellow-core as
    having an MCP.
  - **yellow-research:** `code-researcher` agent, `/research:code` command,
    `/research:setup` command, `research-patterns` skill, CLAUDE.md, and
    README.md all repointed from `mcp__plugin_yellow-core_context7__*` to
    user-level `mcp__context7__*`. ToolSearch availability check + EXA fallback
    preserved (existing prose).

  **User action:** install context7 at user level via
  `/plugin install context7@upstash` (or via Claude Code MCP settings UI). The
  user-level context7 server registers tools as
  `mcp__context7__resolve-library-id` and `mcp__context7__query-docs`.
  yellow-research's `code-researcher` falls back to EXA `get_code_context_exa`
  if user-level context7 is not detected by ToolSearch — no behavior change for
  users without context7.

  Roll back by re-adding the `mcpServers.context7` block to
  `plugins/yellow-core/.claude-plugin/plugin.json` and reverting the tool-name

---

## [1.3.0] - 2026-03-10

### Minor Changes

- [`1c183f3`](https://github.com/KingInYellows/yellow-plugins/commit/1c183f3529250822df87180b5c9e69dadc2830a0)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  auto-install with confirmation for semgrep CLI and ast-grep binary in setup
  commands

### Patch Changes

- [`69d84c8`](https://github.com/KingInYellows/yellow-plugins/commit/69d84c8f17a23da89979765c434d4e2c0c683935)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Expand
  marketplace setup coverage with dedicated setup commands, repository-root
  aware setup checks, and stricter setup validation guardrails.

---

## [1.2.0] - 2026-03-06

### Minor Changes

- [`eb5c43c`](https://github.com/KingInYellows/yellow-plugins/commit/eb5c43c88c810c1452d3d6a034e6bf2e8ea18ee1)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add ast-grep
  MCP server for AST-based structural code search. Bundles 4 new tools
  (find_code, find_code_by_rule, dump_syntax_tree, test_match_code_rule) via
  uvx. Adds health checks for ast-grep and Parallel Task MCP to /research:setup.

---

## [1.1.0] - 2026-02-25

### Fixed

- Remove unsupported `changelog` key from plugin.json that blocked installation
  via Claude Code's remote validator.

---

## [1.0.0] - 2026-02-23

### Added

- Initial release — bundled research MCP servers: Perplexity, Tavily, EXA, and
  Parallel Task for multi-source deep research.

---

**Maintained by**: [KingInYellows](https://github.com/KingInYellows)
