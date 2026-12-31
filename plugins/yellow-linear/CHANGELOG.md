# Changelog

## 2.3.9

### Patch Changes

- [#2340](https://github.com/KingInYellows/yellow-plugins/pull/2340)
  [`b24317f`](https://github.com/KingInYellows/yellow-plugins/commit/b24317fdd921b96aef429ba901c8a6d40e9ff3d3)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - When a status
  change needs confirmation, `/linear:sync` now also asks before it writes the
  PR link comment, so that cancelling leaves nothing behind. `/linear:work` now
  checks an issue's status by its type in the team's workflow, so renamed
  statuses get their warning.

## 2.3.8

### Patch Changes

- [#2217](https://github.com/KingInYellows/yellow-plugins/pull/2217)
  [`d031143`](https://github.com/KingInYellows/yellow-plugins/commit/d0311433ebbe60166368ff1d858e34f859e0ae4f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Clarify Linear
  validation before writes. Stop a batch on any invalid issue and fetch each
  team’s current statuses before using them.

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

- [#2292](https://github.com/KingInYellows/yellow-plugins/pull/2292)
  [`f7fcec7`](https://github.com/KingInYellows/yellow-plugins/commit/f7fcec7aee71cc48e6facddbb789ed04c986304a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Document when
  sync can post a comment and when custom workflow names can bypass the initial
  warning in work.

- [#2197](https://github.com/KingInYellows/yellow-plugins/pull/2197)
  [`0fa628f`](https://github.com/KingInYellows/yellow-plugins/commit/0fa628fe6f0123ca3f3d6740a5e76247ccfdbb96)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Refresh plugin
  READMEs, CLAUDE.md files and reference docs so they match the current code.

- [#2222](https://github.com/KingInYellows/yellow-plugins/pull/2222)
  [`0479f38`](https://github.com/KingInYellows/yellow-plugins/commit/0479f38c078850d30a8dc47fd7e0a3123f56782f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Shorten
  yellow-linear descriptions and lead with the task that selects each entry.
  Separate starting issue work from triage, remote delegation and status sync.

## 2.3.7

### Patch Changes

- [#2164](https://github.com/KingInYellows/yellow-plugins/pull/2164)
  [`793c6f2`](https://github.com/KingInYellows/yellow-plugins/commit/793c6f24982ae15e261fa4240a40b3225de00c78)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/review:sweep`
  checks a branch name before it goes into a `gh` command, and writes only the
  checked name there.

## 2.3.6

### Patch Changes

- [#2128](https://github.com/KingInYellows/yellow-plugins/pull/2128)
  [`0430e46`](https://github.com/KingInYellows/yellow-plugins/commit/0430e463b066045cd77535bb98e54f5f30f59959)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/flow:work`
  recognises the lowercase branch names Linear copies, such as
  `feature/claude-444-short-title`. An ordinary name such as `fix-12` looks the
  same, so it asks before it writes the closing line or updates the issue. The
  issue update after submitting now uses the same ID as the closing line, not an
  ID found elsewhere in the branch name.

- [#2112](https://github.com/KingInYellows/yellow-plugins/pull/2112)
  [`73a41a7`](https://github.com/KingInYellows/yellow-plugins/commit/73a41a74b5d60792340cf8c9b25c6ad27c17d6f9)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Recognise the
  lowercase branch names Linear copies, such as
  `feature/claude-444-short-title`. The Linear commands and agents accept the ID
  only when that issue exists; `smart-submit` asks before using it.
  `/linear:delegate` now takes exactly one whole issue ID and asks when the
  argument is anything else, so `CLAUDE-216-7` no longer becomes `CLAUDE-216`.
  The argument is also read now; its script always saw an empty one and used the
  branch's issue instead. The `linear-pr-linker` agent returns a status change
  as a proposal instead of asking a question that never reached you.

  The `/linear:plan-cycle` and `/linear:triage` menus no longer promise Devin
  when another remote agent is configured.

- [#2104](https://github.com/KingInYellows/yellow-plugins/pull/2104)
  [`c5360b7`](https://github.com/KingInYellows/yellow-plugins/commit/c5360b74d673bfc3ddd1fc9705bfc760ee2a0210)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Call other
  commands by the name Claude Code's Skill tool resolves, such as
  `yellow-linear:linear:work`. The short form (`linear:work`, `flow:plan`,
  `devin:delegate`, `worktree:cleanup`) failed with "Unknown skill".

## 2.3.5

### Patch Changes

- [#2050](https://github.com/KingInYellows/yellow-plugins/pull/2050)
  [`fccf6ce`](https://github.com/KingInYellows/yellow-plugins/commit/fccf6cef8ee452a4f2a70f8c4d5881f1407d44cb)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Linear issue
  IDs with six- and seven-letter team keys are recognised whole:
  `/linear:delegate CLAUDE-216` no longer looks up `LAUDE-216`. A longer key or
  number is left unresolved instead of being cut.

## 2.3.4

### Patch Changes

- [#1984](https://github.com/KingInYellows/yellow-plugins/pull/1984)
  [`c33fce6`](https://github.com/KingInYellows/yellow-plugins/commit/c33fce60d384452642638c731ed625f9652c069a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Commands and
  skills no longer lose shell positional parameters when invoked with arguments.
  Claude Code replaces bare `$0`-`$9` in command and skill text with the
  arguments, so shell fences now use `${1}` and awk programs use `$(1)`
  (CLAUDE-418).

- [#2004](https://github.com/KingInYellows/yellow-plugins/pull/2004)
  [`3b04adf`](https://github.com/KingInYellows/yellow-plugins/commit/3b04adfc9769f592643f5aa543268853e0ec7d50)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Clarify
  Graphite skill invocation and qualify Graphite references in workflow
  guidance. Check both declared and path-derived command and skill names for
  collisions and reject qualified Claude slash forms in Codex-exposed skills.

## 2.3.3

### Patch Changes

- [#1930](https://github.com/KingInYellows/yellow-plugins/pull/1930)
  [`2ad1422`](https://github.com/KingInYellows/yellow-plugins/commit/2ad1422aa578f045c4253c35470e11a84c367f04)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Read
  `claude plugin list --json` from the repository root in `/stack:status`,
  `/stack:select`, the stack-provider router and guard, `/setup:all`,
  `/statusline:setup`, `/claudemod:setup`, `/linear:setup` and
  `/linear:delegate`. The CLI applies project and local enable overrides only
  for its current directory, so from a subdirectory a project-level disable of a
  user-level plugin read as enabled (CLAUDE-392).

## 2.3.2

### Patch Changes

- [#1870](https://github.com/KingInYellows/yellow-plugins/pull/1870)
  [`22a88d6`](https://github.com/KingInYellows/yellow-plugins/commit/22a88d642fdab182bd50fc607d43e505e302ab3b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/linear:setup`
  judges the stack tool against the active stacked-PR provider: `gt` only for
  Graphite, the `gh-stack` extension for GitHub, and it points to
  `/stack:status` when the provider is unresolved. The README no longer lists
  `gt` as a general prerequisite. yellow-review's CLAUDE.md now says
  `commit-resolve-fixes` submits through its provider and verifies the remote
  head, so callers add no `git push` after it (CLAUDE-359).

- [#1863](https://github.com/KingInYellows/yellow-plugins/pull/1863)
  [`c77365d`](https://github.com/KingInYellows/yellow-plugins/commit/c77365dd99b0f82358712a504a9a576b08d9058f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Replace the
  `graphite-queue` label as the owner's merge approval with a new
  `merge-approved` label (CLAUDE-345). `check-merge-ready` counts it for medium
  and high tier PRs only when the latest addition of the label was made by a
  listed human by hand (the REST issue events report `performed_via_github_app`
  as null) after the head arrived; an addition made through a GitHub App never
  approves, and unreadable label events are the new `label_events_unknown`
  token. The report's Graphite-specific `queued` field and the merge-ready
  `Queue` row are gone. yellow-core's local-config schema and yellow-linear's
  README describe the new rule and the Graphite merge queue as one path among
  others.

## 2.3.1

### Patch Changes

- [#1769](https://github.com/KingInYellows/yellow-plugins/pull/1769)
  [`90c9d0f`](https://github.com/KingInYellows/yellow-plugins/commit/90c9d0fd7b2072bbb6d22aa94eac6327b3e52319)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - gt-workflow:
  the eight entry points (`gt-setup`, `smart-submit`, `gt-amend`,
  `gt-stack-plan`, `gt-cleanup`, `gt-sync`, `gt-nav`, `gt-merge`) are now
  user-invocable skills, and the same-named wrapper commands are removed. Claude
  Code resolved each command/skill pair to the wrapper, so the skill body was
  unreachable through the Skill tool. Type `/gt-workflow:<name>`, and pass the
  same qualified name to the Skill tool; a bare `/<name>` was not verified for a
  plugin skill and can be taken by one of your own commands.

  yellow-core and yellow-linear: `/flow:work`, `/flow:plan` and `/linear:work`
  invoke `gt-workflow:smart-submit` and `gt-workflow:gt-stack-plan` by their
  qualified names, `/setup:all` invokes `gt-workflow:gt-setup`, and the setup
  and status hints in yellow-core and yellow-review name `/gt-workflow:<name>`.

## 2.3.0

### Minor Changes

- [#1672](https://github.com/KingInYellows/yellow-plugins/pull/1672)
  [`0c8bc40`](https://github.com/KingInYellows/yellow-plugins/commit/0c8bc4097877f02adbda91c65f51dc8cbb42d0ac)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/linear:delegate` can hand a Linear issue to the local agent, yellow-agy
  (CLAUDE-261). The remote-agent classifier reports yellow-agy under
  `localAgent` and returns the new `READY_AGY` state when no remote-agent
  provider is enabled; yellow-agy sits outside the group's exactly-one rule, so
  it never causes a `CONFLICT`. `--provider agy` picks it in any other state.
  The agy branch runs a plan-only `delegate` on a new `agy/<ISSUE-ID>-r<rev>`
  branch under the owner's grant, and prints the owner's `authorize` line when
  none covers it. After 2026-11-11, `READY_JULES` points to yellow-agy.
  `setup:all` probes `agy_cli_resolved`, and `validate-provider-groups` checks
  the local agent at every consumer site.

## 2.2.2

### Patch Changes

- [#1527](https://github.com/KingInYellows/yellow-plugins/pull/1527)
  [`d6e961f`](https://github.com/KingInYellows/yellow-plugins/commit/d6e961ff124a1b04cf084ef9532529f230c486d3)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Mark
  yellow-jules deprecated. Google is winding Jules down: sessions can be
  finished until 2026-11-11, Jules is read-only after that, and it shuts down
  2026-12-31. The README, CLAUDE.md, marketplace description, catalog lifecycle
  status, and the `setup` and `delegate` commands now tell the user, with the
  Jules Tools export steps. `/jules:delegate` and the Jules branch of
  `/linear:delegate` stop before launching after 2026-11-11.

## 2.2.1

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

## 2.2.0

### Minor Changes

- [`305322e`](https://github.com/KingInYellows/yellow-plugins/commit/305322e36cc28d07c11fb423585a3a8d02ace1f0)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/linear:delegate` now launches Jules sessions. When yellow-jules is the
  resolved remote-agent provider, the command dry-runs the launch, finds an
  unexpired grant covering the repository, branch, and issue, previews it, and
  asks before launching. With no covering grant it prints the exact terminal
  command that writes one and stops without contacting Jules or posting a Linear
  comment. The Cursor and Devin paths are unchanged.

  The Jules block removes its packet directory on every early exit through an
  `EXIT` trap; only a dry run that found a covering grant keeps it for the
  confirmation.

### Patch Changes

- [`e09f7a8`](https://github.com/KingInYellows/yellow-plugins/commit/e09f7a8b17d5a1d8d5a267eb69dd651b9ee6d549)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Make Linear
  follow PRs landed through Graphite's merge queue. The queue closes PRs instead
  of merging them, so Linear's "PR merged" automation never fired.
  `smart-submit` and `/flow:work` now end the commit body with a Linear closing
  line (`Part of <ISSUE-ID>`, or `Closes <ISSUE-ID>` on the commit that
  completes the issue) taken only from the branch name's ID segment or the
  plan's `Linear:` field, and `gt-amend` keeps an existing line. `/linear:sync`,
  `/linear:sync-all` and `linear-pr-linker` no longer read a `CLOSED` PR whose
  `(#<number>)` squash commit is on the default branch as closed without merge;
  the check is the new tested `scripts/pr-landed.sh`, which answers `unknown`
  for a shallow clone, a mismatched origin or any fetch or log failure.
  `/linear:sync-all` now lists PRs with `--state all`. The Linear and GitHub
  setup steps are in the yellow-linear README.

## 2.1.0

### Minor Changes

- [`dab83f3`](https://github.com/KingInYellows/yellow-plugins/commit/dab83f3d724ea89bde1e86117ffbcbe324487a58)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/linear:delegate` accepts `--provider cursor|devin|jules` and maps
  `READY_JULES`, but Jules delegation is not available yet: when Jules resolves,
  the command stops with an explanation before writing a packet, asking for
  confirmation, posting a comment, or contacting Jules.

## 2.0.5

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

## 2.0.4

### Patch Changes

- [`d5b22d6`](https://github.com/KingInYellows/yellow-plugins/commit/d5b22d60c45236217a4c0d03e4a9f2d9e4b3d666)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Redact Linear
  MCP responses immediately after fetch, including cycle-path
  `list_cycles`/`list_issues` in `/linear:work` Step 1, before session display
  and worktree writes.

## 2.0.3

### Patch Changes

- [`ac9831f`](https://github.com/KingInYellows/yellow-plugins/commit/ac9831f647b322c83d16db8489e028b5d3ffba6b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  docs(CLAUDE.md): currency sweep across all plugin CLAUDE.md files — fix stale
  counts and archived-plan paths, replace hardcoded Graphite conventions with
  the `/stack:status` provider rule, correct MCP tool namespaces and dependency
  tables, and add per-plugin Testing sections.

## 2.0.2

### Patch Changes

- [`e239b34`](https://github.com/KingInYellows/yellow-plugins/commit/e239b3462d7c65e866d87dc27197b0167dc0e0d7)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Rename the
  skill frontmatter key `user-invokable` to `user-invocable` in every SKILL.md.
  Claude Code (verified against 2.1.259) parses only `user-invocable`; the `k`
  spelling this repo standardised on was silently ignored, so every internal
  skill declared `user-invokable: false` still appeared in the `/` menu. The
  validator gains RULE 20 (error tier) rejecting the old key so it cannot creep
  back through stale templates.

## 2.0.1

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

## 2.0.0

### Major Changes

- [#726](https://github.com/KingInYellows/yellow-plugins/pull/726)
  [`575f8cd`](https://github.com/KingInYellows/yellow-plugins/commit/575f8cd83ab3afc63174af8254029b7070957876)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/linear:delegate` is now provider-neutral: it resolves the `remote-agent`
  capability provider (Cursor preferred, Devin legacy) before any external
  mutation and launches through the provider-owned surface — the yellow-cursor
  CLI or `/devin:delegate` — instead of owning Devin credentials and REST calls
  itself. The command builds a provider-neutral delegation packet with fenced
  untrusted issue content, derives a stable idempotency key so retries cannot
  double-launch, confirms immediately before every billable launch, keeps the
  separate comment-posting confirmation with deduplication, and re-fetches the
  issue before any status transition. An explicit `--provider cursor|devin`
  argument resolves the both-enabled conflict state per invocation; every other
  non-ready provider state stops with actionable guidance and no mutation.

## 1.4.0

### Minor Changes

- [#716](https://github.com/KingInYellows/yellow-plugins/pull/716)
  [`d422f55`](https://github.com/KingInYellows/yellow-plugins/commit/d422f55472f16bc14503236d7b64de5e9de4b15f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `linear-pr-linker`, `linear:sync`, `linear:work`, and the `linear-workflows`
  skill now resolve the active stacked-PR provider once via
  `stack-provider-router` before committing or submitting, instead of hardcoding
  Graphite. The Graphite path is unchanged.

## 1.3.6

### Patch Changes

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

## 1.3.5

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

## 1.3.4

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

## 1.3.3

### Patch Changes

- [#630](https://github.com/KingInYellows/yellow-plugins/pull/630)
  [`ea6b47b`](https://github.com/KingInYellows/yellow-plugins/commit/ea6b47bbb51ab44431fcf3433d8896e7d4466fba)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - docs: correct
  both CLAUDE.md restatements of the `/linear:delegate` dependency — the command
  validates the `DEVIN_SERVICE_USER_TOKEN`/`DEVIN_ORG_ID` environment variables
  (delegate.md Step 1), not yellow-devin plugin presence; installing
  yellow-devin is one way to obtain the credentials, not a hard plugin
  dependency.

## 1.3.2

### Patch Changes

- [#570](https://github.com/KingInYellows/yellow-plugins/pull/570)
  [`97cea5f`](https://github.com/KingInYellows/yellow-plugins/commit/97cea5f21595ad8f839f01357a5b1097383b7b09)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - fix: migrate to
  current Linear MCP tool names — `create_issue`/`update_issue` → `save_issue`,
  `create_comment` → `save_comment`, `list_initiative_updates` →
  `get_status_updates`, `create_initiative_update` → `save_status_update` —
  across all command/agent bodies and allowed-tools lists, and update call prose
  to the upsert parameter names (`id`, `state`, `team`, `labels`, `project`).
  The old names no longer exist on the Linear MCP server, so every write
  operation failed with "tool not found".

## 1.3.1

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

All notable changes to this plugin are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## Unreleased

_No unreleased changes yet._

---

## [1.3.0] - 2026-03-10

### Minor Changes

- [`69d84c8`](https://github.com/KingInYellows/yellow-plugins/commit/69d84c8f17a23da89979765c434d4e2c0c683935)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Expand
  marketplace setup coverage with dedicated setup commands, repository-root
  aware setup checks, and stricter setup validation guardrails.
- Add `/linear:setup` to validate Linear MCP visibility, first-use OAuth
  readiness, and Graphite availability.

---

## [1.2.0] - 2026-03-06

### Minor Changes

- [`9a28a2d`](https://github.com/KingInYellows/yellow-plugins/commit/9a28a2dd7570f741c80c0eb07bdda32165ad5f14)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  `/linear:work` bridge command and cross-plugin integration connectors.
  yellow-linear gets a minor bump (new command), yellow-core and gt-workflow get
  patch bumps (behavioral additions to existing commands).

---

## [1.1.0] - 2026-02-25

### Fixed

- Remove unsupported `changelog` key from plugin.json that blocked installation
  via Claude Code's remote validator.

---

## [1.0.0] - 2026-02-18

### Added

- Initial release — Linear MCP integration with PM workflows for issues,
  projects, initiatives, cycles, and documents.

---

**Maintained by**: [KingInYellows](https://github.com/KingInYellows)
