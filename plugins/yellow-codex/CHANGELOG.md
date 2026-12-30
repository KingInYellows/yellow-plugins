# yellow-codex

## 0.7.1

### Patch Changes

- [#2287](https://github.com/KingInYellows/yellow-plugins/pull/2287)
  [`a2f7b16`](https://github.com/KingInYellows/yellow-plugins/commit/a2f7b169d6981c081a6185c5fe2017fd3103bd4c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Check that
  failed Codex reviews report the expected verdict and never hand off a file for
  the next step.

- [#2262](https://github.com/KingInYellows/yellow-plugins/pull/2262)
  [`b4df892`](https://github.com/KingInYellows/yellow-plugins/commit/b4df892f245593878e98f99d35c2a5bc754631d8)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Refuse
  ambiguous missing rescue paths when a subdirectory or Git diff prefix could
  hide a save to an existing file. Explain how to handle skipped edits.

- [#2210](https://github.com/KingInYellows/yellow-plugins/pull/2210)
  [`c882c5d`](https://github.com/KingInYellows/yellow-plugins/commit/c882c5d78323c78ddcbadbbadc4c2068c19c92a9)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - State read-only
  Codex roles and output contracts once. Keep agent output fenced and tagged.
  Validate the base ref before shell substitution and pass rescue text as data.

- [#2185](https://github.com/KingInYellows/yellow-plugins/pull/2185)
  [`70b413a`](https://github.com/KingInYellows/yellow-plugins/commit/70b413a1ec09a4c0f053060d5c87c0cf89511b41)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/council review` no longer lets Codex read files saved while it runs: with a
  pinned commit, `codex-reviewer` gives Codex a private copy of the touched
  files as committed, and takes `AGENTS.md` from the base. `/council` skips
  Codex when the installed yellow-codex is too old to do that, and each scope
  step prints its own `CODEX_SCOPE=` word.

  An isolated Codex run turns web search off when the system config is a folder,
  also when `awk` is gawk.

- [#2170](https://github.com/KingInYellows/yellow-plugins/pull/2170)
  [`140bd26`](https://github.com/KingInYellows/yellow-plugins/commit/140bd2660178bb87865cd63e8e850899525b69ee)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Temporary files
  get a random name on macOS too. `mktemp` templates in the Codex and council
  agents, `/codex:*`, `/council` and the debugging skill now end in their X's;
  stock macOS used a suffixed template such as `name-XXXXXX.txt` literally, so a
  second or parallel run would fail or share the file. When a council reviewer
  cannot write its fenced output file, `/council` now records `ERROR` for it
  instead of a vote with no evidence behind it.

- [#2197](https://github.com/KingInYellows/yellow-plugins/pull/2197)
  [`0fa628f`](https://github.com/KingInYellows/yellow-plugins/commit/0fa628fe6f0123ca3f3d6740a5e76247ccfdbb96)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Refresh plugin
  READMEs, CLAUDE.md files and reference docs so they match the current code.

- [#2191](https://github.com/KingInYellows/yellow-plugins/pull/2191)
  [`3828f0b`](https://github.com/KingInYellows/yellow-plugins/commit/3828f0b26b74bbf15a143a9442c55d899e544e3f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/codex:rescue`
  checks each file again right before its first edit. A file that was saved
  after the state check is skipped and reported, and the others are still
  applied. A proposal that names a path outside the working tree or inside
  `.git` is refused.

- [#2230](https://github.com/KingInYellows/yellow-plugins/pull/2230)
  [`2e94d85`](https://github.com/KingInYellows/yellow-plugins/commit/2e94d85af767d8b39f2f432f10b09a1749999c66)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Shorten
  yellow-codex descriptions and lead with the task that selects each entry.
  Distinguish a Codex review from debugging, analysis, setup and council
  requests.

## 0.7.0

### Minor Changes

- [#2156](https://github.com/KingInYellows/yellow-plugins/pull/2156)
  [`6d31993`](https://github.com/KingInYellows/yellow-plugins/commit/6d31993452daee06bfb8dce36a4ec3806297eef8)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Send Codex
  exactly the diff `/council review` packed, or nothing. `codex-reviewer`
  accepts an optional pinned commit and diff ID, builds the diff from that
  commit, and returns `UNAVAILABLE` without calling Codex when the diff differs
  or `HEAD` has moved. `/council` passes both. It also notices a file saved
  while the pack is being built, so Codex cannot read newer contents than the
  other reviewers.

### Patch Changes

- [#2160](https://github.com/KingInYellows/yellow-plugins/pull/2160)
  [`06c82af`](https://github.com/KingInYellows/yellow-plugins/commit/06c82afec5106745fb3fc8fcf4d436277c62075d)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Close gaps in
  the check that a Codex rescue target has not moved. It now notices a save that
  changes only line endings, works in a repository path that contains `:`, stops
  when Git cannot list its marked files, and names the path to fix when Git
  cannot add one. `/codex:rescue` collects every approval before it checks and
  edits.

- [#2162](https://github.com/KingInYellows/yellow-plugins/pull/2162)
  [`a417394`](https://github.com/KingInYellows/yellow-plugins/commit/a41739490fc7eda6a73feda8ac23d45708fae305)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Isolated Codex
  runs now always name the web search mode, so a `live` setting in
  `/etc/codex/config.toml` no longer applies. `--timeout` covers the isolation
  check and the model run together, and `/codex:setup` no longer reports success
  when `CODEX_SMOKE_MODEL` hides a `model` setting that real runs cannot use.

- [#2147](https://github.com/KingInYellows/yellow-plugins/pull/2147)
  [`f6dae38`](https://github.com/KingInYellows/yellow-plugins/commit/f6dae3873a3099972e6724c7a92000e0ae7c5763)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Stop
  recommending `gpt-5.3-codex` for a large diff. OpenAI lists it as deprecated,
  and the plugin's size limit is a fixed estimate that no model choice lifts.
  The advice is now to review by file group and say which files each review
  covered.

## 0.6.0

### Minor Changes

- [#2103](https://github.com/KingInYellows/yellow-plugins/pull/2103)
  [`c6f314b`](https://github.com/KingInYellows/yellow-plugins/commit/c6f314b3390bd62fbe06580c4d934edf63bb8845)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Codex can no
  longer edit files during a rescue. `/codex:rescue` and the Codex option of
  `/flow:work` now run Codex read-only, without your MCP servers, apps, plugins,
  hooks or command rules, and Claude applies the proposal only after you approve
  it. Commands that Codex runs no longer see your environment variables, except
  basics such as `PATH`. Rescue stops with a reason when `config.toml` sets
  `profile`, `openai_base_url`, `chatgpt_base_url`, `oss_provider` or a
  `model_provider` other than `openai`, when system config adds MCP servers, or
  when Git cannot record the state of the files (Git 2.31 or later is needed).

- [#2122](https://github.com/KingInYellows/yellow-plugins/pull/2122)
  [`1a30c26`](https://github.com/KingInYellows/yellow-plugins/commit/1a30c26a77ee2bc13efd5a87b613434e1df87608)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Codex reviews
  no longer start your MCP servers. The setting that was meant to turn them off
  did nothing, so a hidden instruction in a diff could have reached their tools.
  `/codex:review`, the Codex reviewer in `/review:pr` and `/council`,
  `codex-analyst` and the `/codex:setup` test now run Codex like rescue does:
  read-only, without MCP servers, apps, plugins, hooks or command rules. They
  stop with a reason when `config.toml` sets `profile`, `openai_base_url`,
  `chatgpt_base_url`, `oss_provider` or a `model_provider` other than `openai`,
  or when system config adds MCP servers. `/review:pr` and `/council` then go on
  without Codex. `web_search = "disabled"` in `config.toml` still turns web
  search off, now for rescue too; `web_search = "live"` no longer applies to
  these runs.

### Patch Changes

- [#2099](https://github.com/KingInYellows/yellow-plugins/pull/2099)
  [`e04806c`](https://github.com/KingInYellows/yellow-plugins/commit/e04806ce2662d8d9333d44f9a980320d44a8be51)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Cover the
  automatic diff size stop, standalone warning and recovery paths with offline
  Codex and Git stand-ins.

## 0.5.4

### Patch Changes

- [#1984](https://github.com/KingInYellows/yellow-plugins/pull/1984)
  [`c33fce6`](https://github.com/KingInYellows/yellow-plugins/commit/c33fce60d384452642638c731ed625f9652c069a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Commands and
  skills no longer lose shell positional parameters when invoked with arguments.
  Claude Code replaces bare `$0`-`$9` in command and skill text with the
  arguments, so shell fences now use `${1}` and awk programs use `$(1)`
  (CLAUDE-418).

## 0.5.3

### Patch Changes

- [#1713](https://github.com/KingInYellows/yellow-plugins/pull/1713)
  [`c353b6b`](https://github.com/KingInYellows/yellow-plugins/commit/c353b6b909e7d57b1146e4f1a48035b10253d638)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `codex-reviewer` now runs its Codex step with a 6-minute Bash tool timeout and
  waits on the command if Claude Code moves it to the background. Codex reviews
  take 3-4 minutes, and at the tool's default 120 s timeout the background agent
  returned before Codex finished, with no verdict.

## 0.5.2

### Patch Changes

- [#1648](https://github.com/KingInYellows/yellow-plugins/pull/1648)
  [`7aa6bfb`](https://github.com/KingInYellows/yellow-plugins/commit/7aa6bfb66b220beedf20fedaa380011df134cbea)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add a
  `cross_model_review: auto | off` switch to `yellow-plugins.local.md`. With
  `off`, `/review:pr` never selects `codex-reviewer` and says so in Coverage,
  and `/council` runs only the Claude reviewer unless the user's message for
  that run names the external reviewers. `off` in either the repo or the
  user-level file wins, so a PR head cannot lift a user's `off`; an unrecognized
  value counts as `off`. New `cross-model-mode` script in yellow-review
  (CLAUDE-217).

## 0.5.1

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

## 0.5.0

### Minor Changes

- [`a767c16`](https://github.com/KingInYellows/yellow-plugins/commit/a767c16a321f663d396a2996817736d895adaebf)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - codex-reviewer
  findings now carry an `Evidence:` line quoting the cited source line, so
  `/council` can verify Codex findings against the file instead of filing every
  one under Unverified Claims. The review schema gains a nullable `evidence`
  field and the Codex prompt asks for the line verbatim; a missing, over-long or
  private-key line is written as `Evidence: N/A — <reason>`.

## 0.4.0

### Minor Changes

- [`8e64f62`](https://github.com/KingInYellows/yellow-plugins/commit/8e64f621fbdc5feffd5ca3a4382043dc3e5eb7d4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  host-neutral offline Cursor plan validation and bounded local Codex readiness
  skills. Preserve the remote-spend, credential, recursion and memory
  boundaries; neither skill launches remote agents or makes a nested model
  request.

### Patch Changes

- [`35d1367`](https://github.com/KingInYellows/yellow-plugins/commit/35d1367507f25cb915406cdd3db545b8f94769d8)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Record why
  `codex-executor`, the council `claude-reviewer` and `devin-orchestrator` keep
  `model: inherit`: each acts for the lead session, so it runs on the lead's
  model. The note sits at the top of each agent body.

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

## 0.3.0

### Minor Changes

- [`136afa0`](https://github.com/KingInYellows/yellow-plugins/commit/136afa03eb943407c11dff8c56d4a7fd6fe4a28b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - feat:
  quota-exhaustion handling and OpenCode fourth-lineage routing for the
  four-reviewer council.
  - `yellow-council`: a new `QUOTA_EXHAUSTED` verdict, excluded from synthesis
    like `UNAVAILABLE`, returned by each reviewer with the parsed reset ETA,
    `confidence=N/A`, `fenced_output_path=/dev/null` and an empty findings
    block. The headline reads `<reviewer> quota exhausted (<ETA>)`. Detection is
    error-string driven: gemini matches `RESOURCE_EXHAUSTED` only, opencode
    matches provider quota text and HTTP 402, and `/council` classifies a failed
    claude spawn against Claude's session, weekly and Opus limit strings.
    Transient rate limits and HTTP 529 stay `ERROR`. `/dev/null` is accepted
    only under this verdict at the Step 7 appendix, and the unlink loops skip
    it.
  - `yellow-council`: `COUNCIL_OPENCODE_MODEL` selects the OpenCode model by
    presence. Unset routes to `openrouter/deepseek/deepseek-v4-pro`, set but
    empty passes no `--model` (V1), and a non-empty value is passed verbatim. A
    missing model, an unauthenticated provider or HTTP 401 returns `UNAVAILABLE`
    naming the fix (other statuses, including 403, stay `ERROR`). `/council`
    Step 2b (after mode dispatch, so help and `fleet` never start opencode)
    prints each slot's resolved model and lineage, warns without blocking on a
    lineage collision or a missing OpenRouter credential, and the report header
    carries a `Models` row. `/council:setup` checks for an OpenRouter
    credential. The routing spike on opencode 1.18.34 is recorded in
    `docs/spikes/opencode-cli-format-json-2026-05-04.md`.
  - Upgrade note: with `COUNCIL_OPENCODE_MODEL` unset the OpenCode slot now
    needs OpenRouter auth (`opencode auth login --provider openrouter`). Without
    it the slot returns `UNAVAILABLE` where V1 ran. Set
    `COUNCIL_OPENCODE_MODEL=""` to keep V1 behaviour, or
    `COUNCIL_OPENCODE_MODEL=opencode/deepseek-v4-pro` for OpenCode Zen.
  - `yellow-codex`: `codex-reviewer` returns `QUOTA_EXHAUSTED` for
    `insufficient_quota`, `model_cap_exceeded`, `usage_limit_reached` and the
    ChatGPT-plan "hit your usage limit" wording, checked before the transient
    `rate_limit_exceeded` arm. Compatibility: the verdict and its `/dev/null`
    path are read by `yellow-review` and `yellow-council`, so release those with
    (or before) this `yellow-codex` version. A `/review:pr` from before this
    change reads the stub's empty findings pair as "Codex found nothing" and
    would try to `rm -f` `/dev/null`.
  - `yellow-review`: `/review:pr` treats a codex `QUOTA_EXHAUSTED` as a skipped
    reviewer and unlinks only an exact `/tmp/council-codex-fenced-*.txt` path,
    never `/dev/null`.

## 0.2.17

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

## 0.2.16

### Patch Changes

- [`ac9831f`](https://github.com/KingInYellows/yellow-plugins/commit/ac9831f647b322c83d16db8489e028b5d3ffba6b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  docs(CLAUDE.md): currency sweep across all plugin CLAUDE.md files — fix stale
  counts and archived-plan paths, replace hardcoded Graphite conventions with
  the `/stack:status` provider rule, correct MCP tool namespaces and dependency
  tables, and add per-plugin Testing sections.

## 0.2.15

### Patch Changes

- [`fbe9c04`](https://github.com/KingInYellows/yellow-plugins/commit/fbe9c04177548a289ecc6b1ff72789e84b9923d9)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `README.md`
  gains a "Model Selection" section: no `-m` by default, resolution is
  `CODEX_MODEL` → `~/.codex/config.toml` `model` → account default,
  `CODEX_SMOKE_MODEL` affects `/codex:setup` only, and what the
  `Codex rejected model <name>` (HTTP 400) message means. `/codex:review` now
  redacts its diagnostics before applying the byte cap — the API error message
  is extracted uncapped and the 500-byte `head -c` runs after the redaction awk
  (matching `/codex:rescue` and `/codex:setup`), so a credential that straddled
  the old 400-byte cut can no longer surface as an unredacted fragment. The
  plugin's first bats suite, `tests/redaction.bats`, pins that order by
  extracting the awk program from `review.md` at run time.

## 0.2.14

### Patch Changes

- [`9758512`](https://github.com/KingInYellows/yellow-plugins/commit/97585121a76b15000c7d44d96bbb15d7a04d459b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Install Codex
  CLI as the standalone binary OpenAI now ships instead of the npm package.
  `scripts/install-codex.sh` keeps the Homebrew cask path on macOS and otherwise
  downloads and runs the official installer
  (`https://chatgpt.com/codex/install.sh`) non-interactively, which verifies the
  release archive's SHA-256 digest, links `~/.local/bin/codex` and adds that
  directory to the shell profile; native Windows is pointed at the PowerShell
  installer. The Node.js 22+ prerequisite, the npm `--prefix` fallbacks and the
  nvm/fnm handling are gone. `/codex:setup`, the README and CLAUDE.md describe
  the new install paths, and the CI Codex install verification job uses the same
  installers on both its ubuntu and Windows legs (the npm package's missing
  `@openai/codex-win32-x64` optional dependency had been failing the Windows
  leg).

- [`a753ebe`](https://github.com/KingInYellows/yellow-plugins/commit/a753ebee4abbbecdf41aac5db21a7d1018918296)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Drop the
  hardcoded `gpt-5.4` model default. Every `codex exec` site now passes
  `${CODEX_MODEL:+-m} ${CODEX_MODEL:+"$CODEX_MODEL"}` — the flag appears only
  when `CODEX_MODEL` is set, so codex resolves the model from
  `~/.codex/config.toml` and then the account default (OpenAI lists `gpt-5.4` /
  `gpt-5.4-mini` as legacy and ChatGPT-account auth rejects them with HTTP 400,
  exit 1). `/codex:setup`'s smoke test probes the same no-`-m` shape
  (`CODEX_SMOKE_MODEL` forces a model for the probe only, retried without it on
  a 400) and reports timeouts and 400s distinctly. Every `--json` site now
  captures stdout and stderr into one diagnostics file — with `--json` the API
  refusal is a stdout JSONL `{"type":"error"}` event — and reads only those
  events: model rejection is diagnosed by name at every site (`codex-reviewer`
  returns `verdict=UNAVAILABLE`), rate limits are detected again, and the
  generic arm prints a bounded, fenced, redacted excerpt instead of a raw dump.
  All sixteen `mktemp` + plain `>`/`2>` redirects in the plugin are now
  `>|`/`2>|` so the commands run under zsh `noclobber`. The reviewer's 6-key
  return contract is unchanged.

- [`b2e2f6e`](https://github.com/KingInYellows/yellow-plugins/commit/b2e2f6e10bdadbc06fa59436d3c6981ceab5f45e)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Correct the
  shared 6-key reviewer-contract note in `CLAUDE.md`: it listed only
  yellow-council's Gemini and OpenCode reviewers, omitting `claude-reviewer`,
  which has held a council slot since the four-reviewer rollout. One of seven
  reviewer-roster claims across the repo that had gone stale without any
  reviewer being added; the new `scripts/validate-council-roster.js` gate now
  blocks this class of drift.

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

## 0.2.13

### Patch Changes

- [#706](https://github.com/KingInYellows/yellow-plugins/pull/706)
  [`91c755c`](https://github.com/KingInYellows/yellow-plugins/commit/91c755cc10c016e1618c46b0dc757a06aadcaf72)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Sweep the
  remaining prose references to the retired `workflows:` command namespace under
  `plugins/` — 59 references across 23 files in 5 plugins — so every documented
  invocation matches the `flow:` names the commands actually carry.
  Documentation only; no behavior changes.

  Five plugins, not the seven the migration plan predicted, and not the eight an
  earlier draft of this changeset claimed. The list is re-derived from this
  commit's own diff rather than trusted, and it shrank twice during review as
  references that turned out to be functional rather than prose were pulled
  forward into the parent PR: `gt-workflow` and `yellow-research` (agent and
  skill instructions), then `yellow-docs` (a `/docs:review` handoff a user can
  accept at runtime). All three carry their bumps in the parent PR's changeset.
  Listing them here would publish new versions of plugins this commit does not
  touch.

  Two findings worth recording:
  - **The gate could not see the glob form.** `plugins/yellow-core/CLAUDE.md`
    documented the namespace as `` `/workflows:*` ``, which
    `scripts/validate-flow-namespace.js` matched against none of its ten
    enumerated command names. It was found by hand, which is exactly the "sweep
    misses N+1" mode the gate exists to prevent. The matcher now also bans the
    collective forms `workflows:*` and `workflows:<cmd>`.
  - **The glob rule needed a `(?!\*)` guard.** Markdown bold places `**`
    immediately after a colon-terminated phrase —
    `**Template-driven workflows:**` — which a bare `\*` alternative matches as
    `workflows:` plus `*`. Three such false positives appeared the moment the
    rule was added; a real glob is never followed by a second asterisk.

  The sweep used `perl`, not `sed`, so the replacement could carry the same
  `(?![a-z-])` tail guard the gate matches with. The singular
  `yellow-core:workflow:*` agent namespace is untouched throughout.

## 0.2.12

### Patch Changes

- [#700](https://github.com/KingInYellows/yellow-plugins/pull/700)
  [`df24cd4`](https://github.com/KingInYellows/yellow-plugins/commit/df24cd4ec438366617b07df23bc9b4353e372096)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Harden the six
  items deferred from the #695/#697/#698 review stack: validate BASE_REF against
  a branch-name allowlist before shell substitution in /codex:review; unify
  every inline stderr-peek redaction block onto the canonical 11-pattern list
  with a mutation-safe PEM state machine; make /codex:review Step 4b credential
  redaction JSON-aware so it no longer corrupts the structured REVIEW_OUTPUT;
  cut the codex-reviewer FINDINGS cap only at complete finding-record boundaries
  with per-record field-shape validation (plus a committed Step 6 conformance
  test); make the codex-patterns review snippet's consume-before-rm ordering
  explicit; and fence extracted reviewer summaries at council.md's synthesis
  consumption site.

## 0.2.11

### Patch Changes

- [#698](https://github.com/KingInYellows/yellow-plugins/pull/698)
  [`b11467b`](https://github.com/KingInYellows/yellow-plugins/commit/b11467bfde96ff83df1045cb1d8241079bfdfeaf)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Migrate
  `/codex:review` off the broken `codex exec review` invocation onto the
  canonical plain `codex exec` + strict-mode `--output-schema` pattern that
  `codex-reviewer.md` and `codex-patterns/SKILL.md` established in #697:
  pre-written diff file named in the prompt, fail-closed empty-diff and
  schema-missing guards, anti-injection diff framing, `</dev/null` stdin
  handling, and out-of-range priority diagnostics. Closes the last `exec review`
  invocation site in the plugin (its `--output-schema` was silently ignored on
  every model, so the "may be structured JSON" parsing branch was dead text).
  Also re-widens the CLAUDE.md convention bullet to cover both review surfaces
  now that both conform.

- [#697](https://github.com/KingInYellows/yellow-plugins/pull/697)
  [`1374672`](https://github.com/KingInYellows/yellow-plugins/commit/137467287e06471411ea7f20329b5aaedab1fc19)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Fix
  `codex-reviewer` so its structured output actually arrives. Step 4 invoked
  `codex exec review`, which silently ignores `--output-schema` and always
  writes its own hardcoded prose to `-o` — so Step 6's `jq` parsing found no
  `findings[]`/`overall_correctness` and every Codex review degraded to
  UNKNOWN/no-findings while appearing healthy.

  Step 4 now uses plain `codex exec`, which honours `--output-schema`. Because
  plain `exec` has no `--base` selector, the diff is written to a temp file and
  named in the prompt rather than fetched by Codex itself — instructing Codex to
  run `git diff` made it explore the repository until the 300s timeout expired
  (measured: 66 tool calls, exit 124, no output). The file-based form converges
  in 3-4 minutes and scopes the review to exactly what Step 3 already
  size-checked.

  `schemas/review-findings.json` is rewritten for OpenAI strict
  structured-output mode (`additionalProperties: false` on every object, every
  key listed in `required`, nullable unions for optional fields). Step 6's `jq`
  is unchanged — `null` and absent behave identically under `//`.

  Also in this change:
  - `</dev/null` on the invocation: plain `exec` appends stdin to the prompt and
    blocks waiting for EOF if stdin is left attached.
  - A fail-closed guard when the schema file is missing from the installation,
    rather than silently falling back to unparsable prose.
  - `$DIFF_FILE` cleanup on every exit path.
  - Fixed the `FINDINGS` byte-cap guard: `wc -l` counts newlines, so a cut
    landing mid-second-line leaves exactly one and the `-gt 1` test wrongly
    returned the chopped tail. Now `-ge 1`, which accepts dropping one complete
    line when the cut lands exactly on a boundary — preferable to emitting a
    truncated one.
  - Corrected the docs that asserted `exec review`'s `-o` file already contains
    this JSON, and the "may be ignored with certain model variants" note — the
    subcommand, not the model, is the deciding factor.

- [#695](https://github.com/KingInYellows/yellow-plugins/pull/695)
  [`83b273a`](https://github.com/KingInYellows/yellow-plugins/commit/83b273a047b4a56a33e552b4d3e92e8b1f135b59)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Normalize
  `codex-reviewer` onto the structured 6-key return contract
  (`verdict=`/`confidence=`/`summary=`/`fenced_output_path=`/
  `findings_block_begin`...`findings_block_end`) already used by
  yellow-council's Gemini and OpenCode reviewers. Every exit path — success,
  diff-too-large, binary missing, timeout, auth failure, argument-parse error,
  rate limit, and other CLI errors — now returns a structured verdict block
  instead of free-text prose, fixing a silent bug where every Codex leg of
  `/council` degraded to `verdict=ERROR` via the parser's default fallback.

## 0.2.10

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

## 0.2.9

### Patch Changes

- [#670](https://github.com/KingInYellows/yellow-plugins/pull/670)
  [`67865ad`](https://github.com/KingInYellows/yellow-plugins/commit/67865ade25dd455e5fdbf46f35f081ccf937b586)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Security
  follow-ups deferred from the PR #666/#667 review loops
  - yellow-council: `gemini-reviewer` now stages the untrusted council pack via
    the Write tool (bounded to `$PACK_FILE`) instead of a fixed-delimiter
    heredoc, matching the `opencode-reviewer` conversion — closes the heredoc
    delimiter collision on attacker-influenced pack text.
  - yellow-codex: `/codex:rescue` fails loudly when the staged task-description
    file is missing or empty, and `[ESCAPED]`-substitutes literal
    task-description fence delimiters in the untrusted text before interpolation
    so a pasted bug report cannot break out of the injection fence.

## 0.2.8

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

## 0.2.7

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

## 0.2.6

### Patch Changes

- [#628](https://github.com/KingInYellows/yellow-plugins/pull/628)
  [`811ae11`](https://github.com/KingInYellows/yellow-plugins/commit/811ae114f1bd4eb75cda5c5bb8d40149ceb5b9f5)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - fix: codex-cli
  0.140.0 rejects `-a`/`-s` on `exec review` (and `-a` on plain `exec`) at
  argument parse, silently emptying every Codex review leg. All invocation sites
  now set posture via `-c` config overrides (`approval_policy="never"`,
  `sandbox_mode="read-only"` on review), verified end-to-end on 0.140.0 and
  proven to override a permissive `~/.codex/config.toml`. Adds
  `-c 'mcp_servers={}'` to `exec review` invocations (MCP OAuth-stall
  mitigation), distinguishes exit-2 argument-parse errors from authentication
  failures in every error handler, and bumps the documented CLI floor to
  v0.140.0. The setup quick test now skips execution when neither API-key nor
  Codex-login authentication is configured, and the canonical review guidance no
  longer combines targeted selectors with the mutually-exclusive positional
  prompt.

## 0.2.5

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

## 0.2.4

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

## 0.2.3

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

## 0.2.2

### Patch Changes

- [`42eb0ef`](https://github.com/KingInYellows/yellow-plugins/commit/42eb0ef7f1316b2f332d22ada5c6f2a26d1c3438)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - # Fix auth
  detection for Codex CLI v0.118+ across `/codex:setup` and `/codex:status`

  Replace the `~/.codex/auth.json` file-existence check in `/codex:setup` Step 2
  and `/codex:status` Step 4 with a `codex login status` probe. The Rust-based
  CLI (v0.118+) stores OAuth state in the OS keyring (libsecret on Linux,
  Keychain on macOS, Credential Manager on Windows) rather than `auth.json`, so
  the old check reported "not configured" for every authenticated user on a
  current CLI.

  `codex login status` is the canonical, version-stable probe — it reads from
  wherever the installed CLI persists credentials and returns a string like
  `Logged in using ChatGPT` or `Not logged in`. The grep match is anchored to
  `^logged in` so the negative case `Not logged in` is not silently classified
  as authenticated. Both commands fall through to a "legacy auth.json found"
  note when the file still exists (for users on pre-v0.118 CLIs) and to "not
  configured" otherwise.

  Companion doc updates:
  - `plugins/yellow-codex/skills/codex-patterns/SKILL.md` — Authentication
    Methods table updated: ChatGPT OAuth row points to OS keyring with
    `codex login status` as the state probe; legacy `auth.json` retained as a
    separate row for pre-v0.118. Prose corrected to scope `codex login status`
    to OAuth/keyring state; API key auth is checked via
    `[ -n "$OPENAI_API_KEY" ]`.
  - `plugins/yellow-codex/CLAUDE.md` — Required Environment section rewritten to
    describe the keyring-based storage and the `codex login status` probe.

  No agent or command behavior changes — `codex exec` invocations are unaffected
  (they read auth from wherever the CLI resolves it).

## 0.2.1

### Patch Changes

- [`ab3f2d3`](https://github.com/KingInYellows/yellow-plugins/commit/ab3f2d365c911d8f5bdeff9f9cf0f141f254fb03)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Enable true
  parallel execution for multi-agent review sessions

  Add `background: true` to 15 agents (7 in yellow-core/agents/review, 6 in
  yellow-review/agents/review, plus
  `yellow-core/agents/research/best-practices-researcher` and
  `yellow-review/agents/workflow/pr-comment-resolver`) and update four
  orchestrator commands (`review-pr.md`, `resolve-pr.md`, `work.md`, `audit.md`)
  to explicitly require `run_in_background: true` on each Task invocation, with
  explicit wait gates (TaskOutput / TaskList polling) before any step that
  consumes agent output. Frontmatter flag alone is insufficient — the spawning
  call must also run in the background for agents to run concurrently rather
  than serially.

  Memory field changes: drop the prior `memory: true` from review and research
  agents (it was a no-op and re-adding a scope value would silently activate
  per-spawn MEMORY.md injection of up to ~25 KB across 13+ parallel agents). Set
  `memory: project` only on the three workflow orchestrators
  (`brainstorm-orchestrator`, `knowledge-compounder`, `spec-flow-analyzer`),
  where MEMORY.md context is intentional and the spawn fan-out is small.
  Auditing the broader `memory:` activation across review agents remains a Phase
  1.5 follow-up (plan open question 8).

## 0.2.0

### Minor Changes

- [`4f5cfff`](https://github.com/KingInYellows/yellow-plugins/commit/4f5cfff69febeb50853dbd49130eb452ce9d30a8)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  yellow-codex plugin wrapping OpenAI Codex CLI with review, rescue, and setup
  workflows. Patch yellow-review to spawn codex-reviewer as an optional
  supplementary reviewer, and patch yellow-core to surface yellow-codex
  readiness plus delegate codex:setup from /setup:all.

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

## 0.1.0

### Minor Changes

- Initial release: plugin scaffold, setup command, review command,
  codex-reviewer agent
