# Changelog

## 2.3.1

### Patch Changes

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

- [#2197](https://github.com/KingInYellows/yellow-plugins/pull/2197)
  [`0fa628f`](https://github.com/KingInYellows/yellow-plugins/commit/0fa628fe6f0123ca3f3d6740a5e76247ccfdbb96)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Refresh plugin
  READMEs, CLAUDE.md files and reference docs so they match the current code.

- [#2301](https://github.com/KingInYellows/yellow-plugins/pull/2301)
  [`59d7161`](https://github.com/KingInYellows/yellow-plugins/commit/59d71618d561751cf2a7ab178ccc7e9e64f3e9da)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Document the
  branch and issue arguments for `--linear-line`, including how to omit a line.
  Explain how to submit existing commits with the GitHub adapter or Graphite
  settings and when to check resume trailers. The Graphite guide now checks for
  remote commits missing from the local branch before any restack.

## 2.3.0

### Minor Changes

- [#2166](https://github.com/KingInYellows/yellow-plugins/pull/2166)
  [`4cc8fc9`](https://github.com/KingInYellows/yellow-plugins/commit/4cc8fc9d9cc387586ba738bd3a6c51d0fec90f84)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/flow:work`
  now passes the Linear line it settled with you to the submit skill, so the
  last commit keeps it and you are not asked twice. `smart-submit` and
  `/github-stack:submit` take it as
  `--linear-line <branch> part-of|closes <ISSUE-ID>` (or `none`) and stop before
  staging when it does not fit the checked-out branch. In stack mode, the review
  now always covers the top pull request, and revising the plan settles the
  Linear lines again and names submitted pull requests whose line is now wrong.

### Patch Changes

- [#2168](https://github.com/KingInYellows/yellow-plugins/pull/2168)
  [`943c9ac`](https://github.com/KingInYellows/yellow-plugins/commit/943c9ac0f204ab424fbc1ba049a1ff61fa13afa6)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - On Graphite, a
  resumed `/flow:work` no longer risks repeating a finished step. `smart-submit`
  replaces the last commit's message and used to drop the `Flow-Work-Step` lines
  that a resume reads; it now keeps them as the last paragraph. `/flow:work`
  keeps them in its own final commits too, and ticks any committed step's empty
  box before it submits, in case an older gt-workflow drops them.

## 2.2.5

### Patch Changes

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

## 2.2.4

### Patch Changes

- [#2050](https://github.com/KingInYellows/yellow-plugins/pull/2050)
  [`fccf6ce`](https://github.com/KingInYellows/yellow-plugins/commit/fccf6cef8ee452a4f2a70f8c4d5881f1407d44cb)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Linear issue
  IDs with six- and seven-letter team keys are recognised whole:
  `/linear:delegate CLAUDE-216` no longer looks up `LAUDE-216`. A longer key or
  number is left unresolved instead of being cut.

## 2.2.3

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

## 2.2.2

### Patch Changes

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

## 2.2.1

### Patch Changes

- [#1918](https://github.com/KingInYellows/yellow-plugins/pull/1918)
  [`8220d84`](https://github.com/KingInYellows/yellow-plugins/commit/8220d84a0d48ae36a45bc46a6084220b3b93b894)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  github-workflow's `check-git-push` hook now allows a plain `git push`
  (including `git push -u origin <branch>`) and blocks only force pushes,
  `--mirror` and branch deletes, which can break a pull request stacked on the
  branch. A push the hook cannot read in full is still blocked, and pushing a
  branch in a gh-stack stack gets a reminder to run `/github-stack:sync`.
  gt-workflow's hook is unchanged; its copy of the shared push detector gains
  the `analyzeGitPushCommand` export.

## 2.2.0

### Minor Changes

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

## 2.1.0

### Minor Changes

- [#1641](https://github.com/KingInYellows/yellow-plugins/pull/1641)
  [`6dbd1aa`](https://github.com/KingInYellows/yellow-plugins/commit/6dbd1aa12ef0f2d89424614577360212eb380ca2)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `smart-submit`
  and `github-stack-submit` add a `## New concepts` section to the commit body
  (and so the PR description) when a change introduces a new, load-bearing term
  not already in the repo's `CONCEPTS.md` as of `HEAD`, and add nothing for a
  routine change (CLAUDE-220). `smart-submit` now passes the commit message to
  `gt` from a temp file and fences the staged diff as untrusted content.

## 2.0.9

### Patch Changes

- [`5469d7f`](https://github.com/KingInYellows/yellow-plugins/commit/5469d7f31858770b9f4390638e64aba84a499f12)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Documentation
  cleanup. `learnings-researcher` now names `/review:all` instead of the retired
  `/review:review-all`. The gt-workflow, yellow-ci, and yellow-devin READMEs
  document `/gt-merge`, `/ci:report-linear`, `/ci:setup-self-hosted`, and
  `/devin:review-prs`, which shipped without README entries. The github-workflow
  README links the stacked-PR plan at its `plans/complete/` path.

## 2.0.8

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

## 2.0.7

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

## 2.0.6

### Patch Changes

- [`9ad2fd2`](https://github.com/KingInYellows/yellow-plugins/commit/9ad2fd241602bc0307f56c7bb1e2b178a7273d52)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - git-push hook
  detector:
  - A shell whose script is `/dev/fd/N`, `/dev/stdin` or `/proc/self/fd/N` is
    read only when that descriptor has a heredoc, here-string, pipe or `N< <(…)`
    on the same command; otherwise the command is refused as unverifiable
    (`exec 3<<'X' … X` then `bash /dev/fd/3` used to pass unread).
  - `git -c alias.x='!bash /dev/fd/3' x 3<<'T'`, `GIT_SSH_COMMAND=` and `PAGER=`
    values now keep the command's heredoc context, so a push inside it is
    caught; a pager or editor reading its own stdin is refused.
  - `case` pattern lists (`*)`, `R*|C*)`) and `$((…))` arithmetic are no longer
    read as commands, so about 120 markdown shell blocks — including the six
    wrapped yellow-debt and yellow-ruvector blocks — stop tripping the "could
    not verify" refusal.

- [`86b8e23`](https://github.com/KingInYellows/yellow-plugins/commit/86b8e23ea411f89c3f935ef1fc1fbdf0998c177d)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Document each
  plugin's shell tier under a consistent `**Shell libraries and zsh:**` note in
  its CLAUDE.md: which libraries are dual-shell or bash-only, and how blocks
  stay runnable under zsh.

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

## 2.0.5

### Patch Changes

- [`d5b22d6`](https://github.com/KingInYellows/yellow-plugins/commit/d5b22d60c45236217a4c0d03e4a9f2d9e4b3d666)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Stop
  `/flow:plan` from re-emitting untrusted Linear issue titles into plan
  metadata; emit validated issue IDs only and teach `/gt-stack-plan` to parse
  ID-only `## Linear Issues` lines.

## 2.0.4

### Patch Changes

- [`bc2fc8c`](https://github.com/KingInYellows/yellow-plugins/commit/bc2fc8c8b2317c15204d3afb953fae788c6b511b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  docs(claude-md): refresh plugin CLAUDE.md files — document yellow-core's four
  lib/ Node modules and plugin-identity.sh, yellow-review's third script
  (file-line-counts), clarify yellow-goal's repo-root verify script path, drop
  changelog tags and dated round-trip narrative, and condense yellow-council's
  redaction limitation while removing its duplicate V2 Trajectory section.

- [`e913209`](https://github.com/KingInYellows/yellow-plugins/commit/e9132094c42751343d8e59a8b669dd59fcf0bcca)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - docs: correct
  stale stack-registry comments — `stack-operation-registry.js`, yellow-core
  `CLAUDE.md` and gt-workflow `CLAUDE.md` no longer claim a `/stack:<name>`
  command per neutral operation (only `/stack:status` and `/stack:select` exist;
  only the registry's test loads it, and `/flow:work` mirrors its entries in
  prose).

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

- [`c937650`](https://github.com/KingInYellows/yellow-plugins/commit/c937650bd4ca8180acb803082d1e664f22ed92d8)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - The PreToolUse
  `git push` backstop in both stacked-PR providers now tokenises the Bash
  command instead of matching a substring regex. A new
  `hooks/scripts/lib/git-push-detector.js` (byte-identical copy in each plugin,
  enforced by `tests/integration/git-push-detector-parity.test.ts`) lexes the
  command into shell words and simple-command segments — quotes including
  `$'…'`, `$(…)`/backtick and `<(…)` substitution, redirections, heredocs and
  here-strings, pipes (including into `{ }`/`if` groups), reserved words,
  brace/glob expansion — so `/usr/bin/git push`, `git -C dir push`,
  `git -C "$(pwd)" push`, `git 2>&1 push`, `g"i"t pu\sh`, `bash -c "git push"`,
  `{ git push; }`, `echo 'git push' | bash`, `bash <(echo git push)`,
  `bash <<EOF | tee`, `git $'push'`, `git {push,origin}`,
  `sudo`/`su -c`/`env -S`/`timeout`/`flock`/`xargs` wrappers,
  `git -c core.pager='git push' log`, `PAGER='git push' git log`,
  `/usr/lib/git-core/git-push` and `git -- push` are all denied, while quoted
  literals (`echo "git push"`), heredoc bodies fed to non-shell commands and
  comments are allowed. Shell nesting deeper than three levels, more than
  sixteen wrapper layers, a runtime-computed program name or subcommand
  (`$(which git) push`, `xargs -I{} git {}`), a shell fed by an opaque pipe
  (`curl … | sh`, `echo -e … | sh`) and a non-sh shell's `-c` string (`fish -c`)
  are denied outright, and any parser error fails closed. github-workflow
  additionally denies a present-but-non-string `tool_input.command` (mirroring
  gt-workflow) instead of coercing it to an empty string; absent `tool_input`
  and unparseable envelopes still fail open as documented. Both plugins' hook
  `timeout` values rise from 1 s to 5 s so a cold Node start on a slow disk
  cannot time the backstop out (the parity suite bounds the detector at < 500 ms
  per 64 KB adversarial input and < 256 MB over the set).

## 2.0.1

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

## 2.0.0

### Major Changes

- [#716](https://github.com/KingInYellows/yellow-plugins/pull/716)
  [`d422f55`](https://github.com/KingInYellows/yellow-plugins/commit/d422f55472f16bc14503236d7b64de5e9de4b15f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  `dependencies: ["yellow-core"]`. **Breaking:** a standalone `gt-workflow`
  install without `yellow-core` will now fail to enable — `claude plugin enable`
  refuses when a declared dependency is missing. Required so `/gt-merge` and the
  provider-router pattern have `yellow-core`'s `stack-operation-registry.js` and
  `stack-provider-router` skill available. Also adds `/gt-merge`
  (`gt merge -c`), closing the registry's previously missing Graphite `merge`
  operation.

## 1.6.2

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

## 1.6.1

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

- [#667](https://github.com/KingInYellows/yellow-plugins/pull/667)
  [`4d34f11`](https://github.com/KingInYellows/yellow-plugins/commit/4d34f110ce47bc62a53dc0d6a20ade26c5c7de91)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Review-schema
  definitions, Codex reference sidecars, and gt-cleanup split
  - yellow-review: define `residual_risks`/`testing_gaps` as
    aggregator-populated demotion buckets in the `pr-review-workflow` skill;
    annotate the fields in all 10 structured persona JSON examples; correct the
    legacy-format rosters in `review-pr.md` (two places) and `review-all.md`
    that falsely listed `security-reviewer` and `performance-reviewer` as
    legacy-prose emitters.
  - yellow-core: fix `performance-reviewer` and `security-reviewer` output
    schema — both emitted a 7-field shape that fell between the legacy-prose
    normalizer and structured-schema validation, so `review-pr.md` Step 6.1
    dropped their entire returns on every review that selected them. Both now
    emit the 10-field compact-return contract. Also annotate the demotion-bucket
    fields in both agents.
  - gt-workflow: split `gt-cleanup` SKILL.md (561 → 359 lines, under the RULE
    15a ceiling) by moving PR Status Lookups, Actionable Category mechanics, and
    the Worktree Cleanup Offer into `references/*.md` behind skill-relative Read
    stubs. Content restructure only — no interface change. Codex artifacts
    regenerated with the new reference sidecars.

## 1.6.0

### Minor Changes

- [#661](https://github.com/KingInYellows/yellow-plugins/pull/661)
  [`de669b8`](https://github.com/KingInYellows/yellow-plugins/commit/de669b89c3ad04b3bc6fcccbe8fd4fb39fa1d27f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Codex-pilot
  shell 04: gt-workflow becomes a full-surface cross-host plugin. All seven
  commands are now thin wrappers over canonical skills (`gt-setup`, `gt-nav`,
  `gt-stack-plan`, `gt-sync`, `smart-submit`, `gt-amend`, `gt-cleanup`), joined
  by three skill-only components with no command wrapper (`audit-review`,
  consolidating the three quick-audit prompts previously duplicated in
  `smart-submit`/`gt-amend`; `stack-decomposition-format` and
  `stack-plan-style`, cross-host copies of the two `output-styles/*.md` files).
  The `graphite` MCP server declaration moved from an inline `mcpServers` object
  to a shared `.mcp.json` file reference. The two bash PreToolUse/PostToolUse
  hooks (`check-git-push.sh`, `check-commit-message.sh`) were rewritten as a
  cross-host Node runtime (host-agnostic policy modules, a snake_case/camelCase
  envelope adapter, and per-host thin entrypoints), proven behavior-equivalent
  via a golden-fixture parity harness before the bash scripts were deleted.
  `targets.codex.enabled: true` exposes all ten skills to Codex, verified via a
  live install/inspect/uninstall round-trip against codex-cli 0.144.6.

  <!-- markdownlint-disable-file MD041 -->

## 1.5.4

### Patch Changes

- [#577](https://github.com/KingInYellows/yellow-plugins/pull/577)
  [`1caef28`](https://github.com/KingInYellows/yellow-plugins/commit/1caef289da017cd915ab3e46c6482d8349623335)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - fix: rewrite
  the descriptions of gt-amend, gt-cleanup, gt-nav, gt-sync, and smart-submit to
  include explicit "Use when..." trigger phrases and a when-NOT-to-use pointer
  to the neighboring command — previously 5 of 7 commands described what they
  ARE rather than when to fire, causing under-triggering in conversational
  routing; also collapses gt-amend's multi-line description scalar
  (silent-truncation hazard)

## 1.5.3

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

## 1.5.2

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

## 1.5.1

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

## 1.5.0

### Minor Changes

- [`2a3eec7`](https://github.com/KingInYellows/yellow-plugins/commit/2a3eec795a89a5497cd524fa2b9e2cfb2e18fc13)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add two
  platform-level guards motivated by the Graphite merge-queue research:
  - `gt-setup` Phase 1 now detects whether GitHub native merge queue is
    configured for the repo and emits a soft advisory if so. Graphite and GitHub
    native queue are incompatible — running both causes Graphite to restart CI
    on queued commits and may produce out-of-order merges. Detection uses
    `gh api graphql` to query `repository.mergeQueue.url`. Fail-open on any
    error (`COULD NOT CHECK`) so setup is never blocked.
  - `gt-cleanup` now distinguishes "closed without merging" from "merged" in the
    Closed PR category. When any PR for the branch has `state == "CLOSED"`
    (queue ejection, abandoned PR, or any close-without-land — `gh pr list`
    represents merged PRs as `state == "MERGED"`, so `CLOSED` is by itself
    unambiguous), the branch is tagged and a count warning appears in "Delete
    all" mode, plus a per-branch `closed (no merge — verify before deleting)`
    line in "Review individually" mode. Adds `mergedAt` to the existing
    `gh pr list --json` call (requested set is `state,mergedAt`) for display use
    only — no new API requests.

  Both changes apply to **all** Graphite users, not just users of Graphite's
  optional merge queue. No new dependencies. No breaking changes.

## 1.4.0

### Minor Changes

- [`88d7434`](https://github.com/KingInYellows/yellow-plugins/commit/88d7434839385322197d22eb67cc939d3bc3fcd4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  `/gt-cleanup` command for branch cleanup and divergence reconciliation. Scans
  local branches for staleness (orphaned, closed PR, aged out) and bidirectional
  divergence (behind/ahead of remote), with category-based cleanup actions using
  `gt delete`, `gt get`, and warn-only for unpushed branches. Complements
  `/gt-sync` which handles merged branches.

- [`b9c6e5b`](https://github.com/KingInYellows/yellow-plugins/commit/b9c6e5bf422027828c99c0537aa4597d604af100)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Expand
  `/gt-setup` from validation-only into a 3-phase AI agent configuration wizard:
  prerequisite validation, guided Graphite CLI settings (branch prefix, pager,
  dates, submit body), and convention file + PR template generation. Update
  consumer commands (`/smart-submit`, `/gt-amend`, `/gt-stack-plan`) to read
  `.graphite.yml` for repo-level behavior overrides. Add `.graphite.yml` and PR
  template checks to `/setup:all` dashboard.

### Patch Changes

- [`1741901`](https://github.com/KingInYellows/yellow-plugins/commit/17419010b0ef8a278684f8f146d7dc86ea005840)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - # Summary

  feat(yellow-core): add /worktree:cleanup command for smart git worktree
  cleanup

  New `/worktree:cleanup` command in yellow-core that scans all git worktrees,
  classifies them into 7 categories (missing directory, locked, branch merged,
  stale, clean-active, dirty, detached HEAD), and removes stale worktrees with
  appropriate safeguards.

  Also adds Phase 6 to `/gt-cleanup` in gt-workflow to offer triggering
  `/worktree:cleanup` via Skill tool with graceful degradation.

## 1.3.0

### Minor Changes

- [`2775f9b`](https://github.com/KingInYellows/yellow-plugins/commit/2775f9ba0617e6c9cf1f83cc4e604ebc8ee3b450)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Repurpose
  gt-stack-plan as plan-only decomposition tool. Removes branch creation phase
  (Phase 3) and writes structured `## Stack Decomposition` section to plan files
  instead. Branches are created just-in-time during `workflows:work` execution.

### Patch Changes

- [`d791c9c`](https://github.com/KingInYellows/yellow-plugins/commit/d791c9c208abd62c4673c7f0522b2e4cdb341bf6)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Migrate
  branch-push `git push` references to `gt submit --no-interactive` across
  operational docs. Tag pushes remain unchanged. Adds Graphite callout to
  git-auth.md.

- [`474795e`](https://github.com/KingInYellows/yellow-plugins/commit/474795e8964d358acb047e392b56620a65e817ea)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add stack
  decomposition output format contract defining the structured markdown
  interface between gt-stack-plan (producer) and workflows:work (consumer).

All notable changes to this plugin are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## Unreleased

_No unreleased changes yet._

---

## [1.2.0] - 2026-03-10

### Minor Changes

- Add Graphite MCP server (stdio via `gt mcp`) as bundled MCP server in
  plugin.json. Extend `/gt-setup` to validate gt CLI version 1.6.7+ for MCP
  availability. Update CLAUDE.md with MCP tool documentation.
- Add `/gt-setup` to validate Graphite CLI availability, auth detection, and
  repo initialization before running workflow commands.

- [`69d84c8`](https://github.com/KingInYellows/yellow-plugins/commit/69d84c8f17a23da89979765c434d4e2c0c683935)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Expand
  marketplace setup coverage with dedicated setup commands, repository-root
  aware setup checks, and stricter setup validation guardrails.

---

## [1.1.1] - 2026-03-06

### Patch Changes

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

- Initial release — Graphite-native workflow commands for stacked PRs, smart
  commits, sync, and stack navigation.

---

**Maintained by**: [KingInYellows](https://github.com/KingInYellows)
