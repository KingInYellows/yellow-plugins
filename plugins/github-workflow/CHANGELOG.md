# github-workflow

## 0.8.1

### Patch Changes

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

## 0.8.0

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

## 0.7.1

### Patch Changes

- [#1993](https://github.com/KingInYellows/yellow-plugins/pull/1993)
  [`75980b1`](https://github.com/KingInYellows/yellow-plugins/commit/75980b1c404cbc3ac249ff7274bef37e78a925f8)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Rewrite every
  github-workflow command and skill description trigger-first (CLAUDE-326),
  lowering the plugin from 3,729 to 3,322 description characters.

- [#2004](https://github.com/KingInYellows/yellow-plugins/pull/2004)
  [`3b04adf`](https://github.com/KingInYellows/yellow-plugins/commit/3b04adfc9769f592643f5aa543268853e0ec7d50)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Clarify
  Graphite skill invocation and qualify Graphite references in workflow
  guidance. Check both declared and path-derived command and skill names for
  collisions and reject qualified Claude slash forms in Codex-exposed skills.

## 0.7.0

### Minor Changes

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

## 0.6.0

### Minor Changes

- [#1872](https://github.com/KingInYellows/yellow-plugins/pull/1872)
  [`8c1b8e7`](https://github.com/KingInYellows/yellow-plugins/commit/8c1b8e7415460cefbb5913ff712a83bba9156622)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Harden stack
  and single merges (CLAUDE-361). The `merge` preview now reads the landing set
  from the Stacks REST API the way `gh stack merge` does, so a branch that
  exists only on GitHub is shown, and a confirmed merge requires the previewed
  `repository` and `previewToken` and is refused when the set, a head commit,
  the base or the method changed. A hostless `GH_REPO` uses gh's default host
  from `hosts.yml`. `merge-single` also checks the Stacks API for stack
  membership, lists open pull requests built on its branch, and lands a pull
  request into a release or hotfix branch only when that base is named with
  `--base`.

### Patch Changes

- [#1856](https://github.com/KingInYellows/yellow-plugins/pull/1856)
  [`c8da6d4`](https://github.com/KingInYellows/yellow-plugins/commit/c8da6d425f118f544c386f2246e293b84e27de53)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - github-workflow
  `merge` names the repository gh-stack would merge in and refuses an ambiguous
  one, a URL for another repository, or a repository that changed since the
  preview; `merge-single` reports where the head branch lives so a fork branch
  is not taken for a Graphite one. yellow-core reads gh-stack prerelease
  versions, and `/setup:all` checks git 2.36+ for the GitHub provider
  (CLAUDE-347).

## 0.5.0

### Minor Changes

- [#1841](https://github.com/KingInYellows/yellow-plugins/pull/1841)
  [`fe68e55`](https://github.com/KingInYellows/yellow-plugins/commit/fe68e5518ccd428c8e85a8b3d786663063be0ac1)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  `/github-stack:merge-single` for an ordinary, unstacked pull request. The
  adapter's new `merge-single` operation takes a pull request number and an
  explicit merge method, refuses a draft, a closed pull request and one GitHub
  reports as part of a stack, and merges only the head commit that was
  confirmed. `/github-stack:merge` now points an ordinary pull request to it
  instead of the repository's merge page.

- [#1819](https://github.com/KingInYellows/yellow-plugins/pull/1819)
  [`32f60d9`](https://github.com/KingInYellows/yellow-plugins/commit/32f60d97c39e347d21de4b82d1d6804886a91cd1)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Make
  GitHub-native stacked pull requests the recommended provider and bring the
  integration up to `gh-stack` 0.3.0.

  github-workflow: `add` no longer passes `--remote` (gh-stack rejects it),
  `init` adopts existing branches bottom to top and refuses a wrong order, a new
  `push` operation, `merge` reduces a pull request URL to its number, and a
  retargeted base is reported as `BASE_CHANGE_UNCONFIRMED` instead of success
  (`--accept-base-change` needs confirmation). The amend skill rebases the
  branches above before re-submitting, submit registers an untracked branch as a
  one-branch stack, the merge preview lists every pull request that will land,
  and setup offers the extension upgrade.

  yellow-core: the tooling probe reports `github/gh-stack` older than 0.3.0 or
  Git older than 2.36 as not ready, `UNSELECTED` recommends
  `/stack:select github` without selecting it, and `/setup:all` reports an
  outdated extension. Adds `docs/stacked-prs-native-migration.md`.

## 0.4.0

### Minor Changes

- [#1641](https://github.com/KingInYellows/yellow-plugins/pull/1641)
  [`6dbd1aa`](https://github.com/KingInYellows/yellow-plugins/commit/6dbd1aa12ef0f2d89424614577360212eb380ca2)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `smart-submit`
  and `github-stack-submit` add a `## New concepts` section to the commit body
  (and so the PR description) when a change introduces a new, load-bearing term
  not already in the repo's `CONCEPTS.md` as of `HEAD`, and add nothing for a
  routine change (CLAUDE-220). `smart-submit` now passes the commit message to
  `gt` from a temp file and fences the staged diff as untrusted content.

## 0.3.7

### Patch Changes

- [`5469d7f`](https://github.com/KingInYellows/yellow-plugins/commit/5469d7f31858770b9f4390638e64aba84a499f12)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Documentation
  cleanup. `learnings-researcher` now names `/review:all` instead of the retired
  `/review:review-all`. The gt-workflow, yellow-ci, and yellow-devin READMEs
  document `/gt-merge`, `/ci:report-linear`, `/ci:setup-self-hosted`, and
  `/devin:review-prs`, which shipped without README entries. The github-workflow
  README links the stacked-PR plan at its `plans/complete/` path.

## 0.3.6

### Patch Changes

- [`fef5fee`](https://github.com/KingInYellows/yellow-plugins/commit/fef5feea992c3ce4eea07b0afcc145fceb9725bc)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - feat: add
  `/worktree:restack` to restack a stack whose branches are checked out in
  separate worktrees.

  A provider has to check a branch out to rebase it, and git refuses while
  another worktree holds that branch. `/worktree:restack` records each stack
  worktree's branch, detaches it, runs one restack through the active stacked-PR
  provider (routed by `stack-provider-router`), and restores every worktree. A
  conflict pauses the run with the stack worktrees detached and locked;
  `--continue` and `--abort` resume, and `--submit` submits through the provider
  afterwards. GitHub needs gh-stack 0.2.0 or newer, which rebases across
  worktrees itself, so nothing is detached there. The engine is
  `skills/git-worktree/scripts/worktree-restack.sh` (per-run state under the git
  common dir, re-validated on every read, restore never forces a checkout),
  covered by `skills/git-worktree/tests/worktree-restack.bats`. GitHub restacks
  pass `--timeout-ms 600000` through `github-stack-runtime.js` (the adapter
  default remains 120 s for other callers; a value that is not a positive
  integer is refused) and keep recovery state when the adapter reports
  `SPAWN_FAILURE`. `--remote <name>` (GitHub) names the remote gh-stack rebases
  and submits against; with several remotes and no valid `remote.pushDefault`,
  preflight refuses instead of letting `start` fail after the plan was
  confirmed. The remote is kept in the state file across a pause.

## 0.3.5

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

## 0.3.4

### Patch Changes

- [`ac9831f`](https://github.com/KingInYellows/yellow-plugins/commit/ac9831f647b322c83d16db8489e028b5d3ffba6b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  docs(CLAUDE.md): currency sweep across all plugin CLAUDE.md files — fix stale
  counts and archived-plan paths, replace hardcoded Graphite conventions with
  the `/stack:status` provider rule, correct MCP tool namespaces and dependency
  tables, and add per-plugin Testing sections.

## 0.3.3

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

## 0.3.2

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

## 0.3.1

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

## 0.3.0

### Minor Changes

- [#716](https://github.com/KingInYellows/yellow-plugins/pull/716)
  [`d422f55`](https://github.com/KingInYellows/yellow-plugins/commit/d422f55472f16bc14503236d7b64de5e9de4b15f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add the full
  `github-stack:*` command surface (plan, submit, amend, sync, nav, cleanup,
  merge) and the `github-stack-runtime.js` adapter that backs them. All mutating
  `gh stack` calls now go through the adapter's argument-array-only, validated,
  confirmation-gated execution — no command or skill invokes `gh stack <verb>`
  directly. `modify`/`switch` remain unsupported (TUI-only upstream); conflict
  recovery uses `rebase --continue`/`--abort`.

- [#716](https://github.com/KingInYellows/yellow-plugins/pull/716)
  [`d422f55`](https://github.com/KingInYellows/yellow-plugins/commit/d422f55472f16bc14503236d7b64de5e9de4b15f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  `check-git-push` (PreToolUse) and `check-commit-message` (PostToolUse) hooks,
  mirroring `gt-workflow`'s safety net — previously a repo with only the GitHub
  provider enabled had no raw-`git push` block at all.

## 0.2.0

### Minor Changes

- [#712](https://github.com/KingInYellows/yellow-plugins/pull/712)
  [`495d3f7`](https://github.com/KingInYellows/yellow-plugins/commit/495d3f74a8843e8415e5124d5e763b6f2dfcf722)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Establish the
  stacked-PR provider foundation so a repository can eventually choose exactly
  one provider — Graphite (`gt-workflow`) or GitHub native stacks
  (`github-workflow`) — with no silent fallback between them.

  **yellow-core** gains the provider-neutral surface:
  - `/stack:status` — classifies provider state as `UNSELECTED`,
    `READY_GRAPHITE`, `READY_GITHUB`, `CONFLICT`, `CONFIG_MISMATCH`,
    `MANAGED_CONFLICT`, or `PARTIAL_TOOLING`. Read-only.
  - `/stack:select` — switches the active provider through
    `claude plugin install|enable|disable` after showing the exact commands,
    refuses managed-scope conflicts, never edits settings JSON, and directs the
    user to `/reload-plugins`.
  - `stack-provider-router` and `stack-provider-guard` skills.
  - `lib/stack-provider-state.js` — the single owner of the seven states and of
    switch planning, covered by deterministic fixture tests.
  - `/setup:all` now documents alternative provider groups and offers setup for
    the enabled provider only, so no user is asked to configure both.

  **github-workflow** is a new provider skeleton: `/github-stack:setup` and
  `/github-stack:status` verify `gh`, authentication, and that the installed
  `gh stack` extension is the official `github/gh-stack` (three third-party
  lookalikes expose the same command name). No MCP server, no hooks, and no
  `gh stack` operation is invoked.

  Foundation only — stack creation, submission, amendment, synchronisation,
  cleanup, and merging are not implemented, `flow:work` is unchanged, and the
  repository's Graphite workflow is untouched. See
  `plans/stacked-pr-provider-abstraction.md` and
  `docs/research/2026-08-16-github-native-stacks-vs-graphite.md`.
