# Changelog

## 4.3.4

### Patch Changes

- [#2342](https://github.com/KingInYellows/yellow-plugins/pull/2342)
  [`8e26b4a`](https://github.com/KingInYellows/yellow-plugins/commit/8e26b4ab7f28781c3baa57f4445459e4a4766f24)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `check-merge-ready` no longer says ready in `advisory` mode when the PR's head
  changed during the check. A read that names another commit is now the unknown
  `head`. A missing approval or a failed read is still only listed there.

- [#2332](https://github.com/KingInYellows/yellow-plugins/pull/2332)
  [`adca1a1`](https://github.com/KingInYellows/yellow-plugins/commit/adca1a135c64bbde9790e13009a0c5322212cd5b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Record that the
  review-gate CI job now installs Claude Code 2.1.358.

- [#2350](https://github.com/KingInYellows/yellow-plugins/pull/2350)
  [`4e0519d`](https://github.com/KingInYellows/yellow-plugins/commit/4e0519db03b8745c4e34c916aac27123854c4ecc)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - A Universal
  Ctags that rejects the field probe now counts as an outage, so a repeat report
  can't lower the severity of an unscoped finding.

- [#2340](https://github.com/KingInYellows/yellow-plugins/pull/2340)
  [`b24317f`](https://github.com/KingInYellows/yellow-plugins/commit/b24317fdd921b96aef429ba901c8a6d40e9ff3d3)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Let a reviewer
  lower the severity of an unscoped finding on a machine without Universal
  Ctags, which includes one with only BSD or Exuberant Ctags. Such a finding
  kept its old severity there and could block a pull request until someone
  dismissed it.

## 4.3.3

### Patch Changes

- [#2180](https://github.com/KingInYellows/yellow-plugins/pull/2180)
  [`8151850`](https://github.com/KingInYellows/yellow-plugins/commit/81518506dd401d567b79e82479418580f6c22308)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/review:merge-ready` no longer accepts a `merge-approved` label added in the
  same second as a push. GitHub reports whole seconds, so that label may have
  been added before the new commits arrived. It now reads as `approval_stale`;
  remove the label and add it again to approve. The push time now comes from the
  branch's repository activity instead of commit dates, check suites and force
  push events, so a label no longer approves a commit that left the branch and
  was pushed back after the label. If that activity cannot be read, the check
  reports `head_time_unknown`.

- [#2197](https://github.com/KingInYellows/yellow-plugins/pull/2197)
  [`0fa628f`](https://github.com/KingInYellows/yellow-plugins/commit/0fa628fe6f0123ca3f3d6740a5e76247ccfdbb96)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Refresh plugin
  READMEs, CLAUDE.md files and reference docs so they match the current code.

- [#2257](https://github.com/KingInYellows/yellow-plugins/pull/2257)
  [`d0087c3`](https://github.com/KingInYellows/yellow-plugins/commit/d0087c3bc3aa33398a04ee2d441b231ed5a0a6b0)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Recheck branch
  activity after reading the final PR head to verify a `merge-approved` label.
  Report an unknown arrival time when the evidence changes or cannot be
  verified, even if the branch returns to the same commit.

- [#2296](https://github.com/KingInYellows/yellow-plugins/pull/2296)
  [`a64d759`](https://github.com/KingInYellows/yellow-plugins/commit/a64d759a7e2beb63dea8ca3068ec75a110dfd1f1)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Keep pending
  findings and applicable dismissals when a PR reopens after `export-yield`.
  Count only the current review period in the next archive. Block a clean merge
  verdict after a failed record write or damaged review marker. Record the
  request before appending so an interruption cannot expose a partial batch as
  complete. Preserve any `.blocked` file until recovery verifies the store.
  Retry an interrupted write with its original inputs. The ledger verifies and
  saves any partial batch before retrying, so a completed row is counted once.
  Committed observations can retry after Ctags recovers when the original
  findings, their grouping and their ledger matches agree. An unverifiable
  dismissal keeps the batch incomplete until the ledger can recheck it.

  The merge checker recognizes a storage failure even if only the guard remains.
  An empty review must save evidence of zero rows before it can complete.

  Preserve older archives and require the matching receipts before advancing a
  reopened ledger. Plain prune repairs a torn final record but refuses
  unreadable records. Only explicit `prune --discard-yield` waives their counts.
  Missing history, archive or tool failures still block deletion. Upgrade all
  writers sharing a clone together, since older versions can erase retained
  findings on reopen.

  When an older archive requires counting a repaired copy, use its retained
  length so retry and reopen can finish repairing the original log. Reject stale
  export receipts before they can hide a later review or let prune delete it
  without archiving its counts.

- [#2283](https://github.com/KingInYellows/yellow-plugins/pull/2283)
  [`9144c35`](https://github.com/KingInYellows/yellow-plugins/commit/9144c35f41080c6a9c939046109ca0aa1fb0cb64)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Credit the
  additional readiness reviewer source and the shared schema used by the
  thermonuclear reviewer and skill.

- [#2297](https://github.com/KingInYellows/yellow-plugins/pull/2297)
  [`3b5449b`](https://github.com/KingInYellows/yellow-plugins/commit/3b5449b7e01db169b34e3b8da601daa5a1576a55)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Read the
  complete Universal Ctags capability output so long field lists keep distinct
  findings at the same line. Ignore local Ctags options during both detection
  and extraction. Report producer failures and timeouts, including after an
  early match. Keep a previously verified finding unverifiable when tag
  extraction fails. Scope detection requires `timeout` or `gtimeout` with `-k`
  support.

- [#2309](https://github.com/KingInYellows/yellow-plugins/pull/2309)
  [`f7108ef`](https://github.com/KingInYellows/yellow-plugins/commit/f7108ef421b9fc07cc2f6dec5f8389cb10e135aa)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Keep a matching
  finding's identity and dismissal when Ctags is unavailable at the same
  committed site. Require matching file contents and queue evidence from
  verification so an advisory dismissal or removed Git replacement cannot hide
  an actionable blocker. During an outage, keep a higher-severity report visible
  even if the earlier dismissal used the same queue. Preserve pending blockers
  even on unscoped matches and record lower reports separately. Prefer a proven
  match over an unscoped finding at the same line and warn on reuse.

- [#2275](https://github.com/KingInYellows/yellow-plugins/pull/2275)
  [`d3d5e28`](https://github.com/KingInYellows/yellow-plugins/commit/d3d5e284e4cf68ce2c3b807245903331639415be)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Document all
  three copies of the shared sibling plugin lookup.

## 4.3.2

### Patch Changes

- [#2155](https://github.com/KingInYellows/yellow-plugins/pull/2155)
  [`a96f22f`](https://github.com/KingInYellows/yellow-plugins/commit/a96f22f55efeef3cb32ee422c917a520b7c9d244)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/flow:review`
  and `/flow:compound` handle the edge cases left over from their rewrite.
  `/flow:review` fixes only through a remote that is the repository of the PRs,
  says so when a PR could not be read, names hooks that come from Git's
  configuration, checks the exact files before each commit, and writes its
  report also after "Only report". `/flow:compound` lets only one save run at a
  time, never lists a save that wrote nothing as saved, and archives an old doc
  only after the new one passed its claim check. `/review:all` reads the
  compounding step it needs and warns when yellow-core is too old for it.

- [#2164](https://github.com/KingInYellows/yellow-plugins/pull/2164)
  [`793c6f2`](https://github.com/KingInYellows/yellow-plugins/commit/793c6f24982ae15e261fa4240a40b3225de00c78)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/review:sweep`
  checks a branch name before it goes into a `gh` command, and writes only the
  checked name there.

## 4.3.1

### Patch Changes

- [#2086](https://github.com/KingInYellows/yellow-plugins/pull/2086)
  [`50fd2cf`](https://github.com/KingInYellows/yellow-plugins/commit/50fd2cfb46d47ea87f0a9fb13587b33fd6ff02df)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/flow:compound` now asks for approval itself. The `knowledge-compounder`
  agent could not reach the user, so it returns drafts and no longer has `Bash`,
  `Write` or `Edit`. Its extraction subagents run as the new
  `learning-extractor`, which has only `Read`, `Grep` and `Glob`. The command
  shows the complete text and paths, asks, and writes exactly that preview,
  refusing targets that changed. `/review:pr`, `/review:all`,
  `compound-lifecycle` and `optimize` hand their input to the command.

- [#2080](https://github.com/KingInYellows/yellow-plugins/pull/2080)
  [`720f54e`](https://github.com/KingInYellows/yellow-plugins/commit/720f54e5feb907cfe50329debfed7936cc92ff25)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Ship the MIT
  notice for text adapted from Every's Compound Engineering plugin in
  `THIRD_PARTY_NOTICES.md`, with the files it applies to.

- [#2126](https://github.com/KingInYellows/yellow-plugins/pull/2126)
  [`38dc351`](https://github.com/KingInYellows/yellow-plugins/commit/38dc35177fef57a58e2872fd33be907bd8f44aac)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/review:sweep`, `/review:sweep-all` and `/review:resolve-stack` call the
  other review commands by the name Claude Code's Skill tool resolves, such as
  `yellow-review:review:resolve-pr`. The short form (`review:resolve`) failed
  with "Unknown skill".

## 4.3.0

### Minor Changes

- [#2043](https://github.com/KingInYellows/yellow-plugins/pull/2043)
  [`b034642`](https://github.com/KingInYellows/yellow-plugins/commit/b034642b7f0d1384b2bcc830d67318d1df32f4ef)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - review-gate:
  hunters rate severity by impact rather than trigger frequency; a confirmed P2
  correctness, security or reliability finding that its voter calls important is
  rechecked by three P1 lenses and becomes P1 (Important) when two confirm
  impact; dedup also merges near-duplicate titles on one line.

### Patch Changes

- [#2051](https://github.com/KingInYellows/yellow-plugins/pull/2051)
  [`4a351b7`](https://github.com/KingInYellows/yellow-plugins/commit/4a351b7afb1d0d4338356fb361fd6b8f5ff2445f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/flow:work`
  collects its four pre-submit reviewers' findings from their final messages
  instead of result files. The reviewers are read-only and could never write
  those files, so every finding was lost and each reviewer was reported as
  failed. The subagent failure convention now limits file handoffs to agents
  that have a write tool.

- [#2050](https://github.com/KingInYellows/yellow-plugins/pull/2050)
  [`fccf6ce`](https://github.com/KingInYellows/yellow-plugins/commit/fccf6cef8ee452a4f2a70f8c4d5881f1407d44cb)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Linear issue
  IDs with six- and seven-letter team keys are recognised whole:
  `/linear:delegate CLAUDE-216` no longer looks up `LAUDE-216`. A longer key or
  number is left unresolved instead of being cut.

## 4.2.0

### Minor Changes

- [#1978](https://github.com/KingInYellows/yellow-plugins/pull/1978)
  [`ec6d608`](https://github.com/KingInYellows/yellow-plugins/commit/ec6d608745af2683654ff85801abe5b7b8e442d9)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Review-ledger
  yield: only a completed `/review:pr` (a new `<pr>.reviewed` marker) counts as
  a clean review, so a triage-only ledger is no longer archived as a 0% rework
  sample. `export-yield` records the closure it archived, and a PR reopened
  after it starts a fresh ledger, so its findings are never counted twice. Prune
  repairs a torn tail before folding, skips a ledger with no captured review,
  and accepts `--discard-yield` (`/review:triage --prune <PR#> --discard-yield`)
  to clear a ledger whose counts cannot be read. The monthly rollup sums every
  closure of a PR. `/review:resolve-stack` and the `stack-traversal` skill stop
  when the checkout switches branches while the stack is read.

### Patch Changes

- [#1985](https://github.com/KingInYellows/yellow-plugins/pull/1985)
  [`46d1b3d`](https://github.com/KingInYellows/yellow-plugins/commit/46d1b3d73f393aa30a24b630b15772d0a2856d57)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - review-gate
  raises a P2 correctness, security or reliability finding to P1 when three or
  more reviewers report it near the same line, so agreement among hunters no
  longer ends as several Nits under the cap (CLAUDE-417).

- [#1984](https://github.com/KingInYellows/yellow-plugins/pull/1984)
  [`c33fce6`](https://github.com/KingInYellows/yellow-plugins/commit/c33fce60d384452642638c731ed625f9652c069a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Commands and
  skills no longer lose shell positional parameters when invoked with arguments.
  Claude Code replaces bare `$0`-`$9` in command and skill text with the
  arguments, so shell fences now use `${1}` and awk programs use `$(1)`
  (CLAUDE-418).

## 4.1.0

### Minor Changes

- [#1958](https://github.com/KingInYellows/yellow-plugins/pull/1958)
  [`5b6d81e`](https://github.com/KingInYellows/yellow-plugins/commit/5b6d81e74c12198301ee359b76e9dd14a53e2254)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Preserve
  aggregate reviewer yield when pruning a closed PR's ledger and add
  `review-ledger.sh export-yield` for exporting counts while keeping the ledger.

### Patch Changes

- [#1942](https://github.com/KingInYellows/yellow-plugins/pull/1942)
  [`07758e3`](https://github.com/KingInYellows/yellow-plugins/commit/07758e34db3748e92205bd42fd8d1ae6aa0de5f2)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Shorten
  yellow-core and yellow-review command, agent and skill descriptions and put
  the intended trigger first. The follow-up `/review:pr` eval with an
  independent held-out query measured 0.88 recall. The `/review:resolve` eval
  measured 1.00 recall. No near miss triggered either command.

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

- [#1937](https://github.com/KingInYellows/yellow-plugins/pull/1937)
  [`43b8e74`](https://github.com/KingInYellows/yellow-plugins/commit/43b8e749b7a4923305bc37b53d71d4a1d1c73fd2)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/flow:plan` no
  longer needs Graphite to decompose a plan into stacked PRs. It asks the
  stack-provider router which provider is active: Graphite keeps
  `gt-workflow:gt-stack-plan`, and every other state uses the new
  provider-neutral `stack-decompose` skill, which writes the same
  `## Stack Decomposition` section without running any provider command. The
  `/flow:work` Phase 4 heading and yellow-review's plugin, `/review:all`,
  `/review:resolve-stack` and `stack-traversal` descriptions no longer name
  Graphite as the only stack provider.

- [#1965](https://github.com/KingInYellows/yellow-plugins/pull/1965)
  [`25ad150`](https://github.com/KingInYellows/yellow-plugins/commit/25ad150b8b12d6c9c17248a440a3e75d02823f37)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Trigger-first
  description fixes measured with the trigger eval suite. The `debugging` skill
  now fires on fix requests for unexplained bugs and wrong behavior,
  `/flow:plan` fires on "plan out" and phase-and-task breakdowns, and
  `/review:pr` tells the model to pass `--report-only` when the user wants the
  branch left as it is.

## 4.0.0

### Major Changes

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

- [#1868](https://github.com/KingInYellows/yellow-plugins/pull/1868)
  [`6c90174`](https://github.com/KingInYellows/yellow-plugins/commit/6c90174a615c72e3f5e2acb8e4cde057b72245ce)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `check-merge-ready` no longer drops a `merge-approved` label event whose time
  does not parse: one such event leaves the label approval unknown
  (`label_events_unknown`), since it could be a hidden removal (CLAUDE-360).
  With the label off the PR, unreadable label events now give a definite
  `approval_required` instead of unknown. Adds tests for same-second label
  changes and a label added at the head's arrival time, and documents
  `humanApproval.via` and `.at` in the script's output schema.

## 3.18.3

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

## 3.18.2

### Patch Changes

- [#1814](https://github.com/KingInYellows/yellow-plugins/pull/1814)
  [`f89be4f`](https://github.com/KingInYellows/yellow-plugins/commit/f89be4f865cdac6cc8ce21e6c0c1032a6ad9ebc9)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Document the
  `Skill(yellow-review:review:*)` allow rule that `/loop`, scheduled tasks and
  `claude -p` runs of `/review:sweep` and the other review commands need from
  Claude Code 2.1.325 (CLAUDE-339).

## 3.18.1

### Patch Changes

- [#1809](https://github.com/KingInYellows/yellow-plugins/pull/1809)
  [`b51a9e7`](https://github.com/KingInYellows/yellow-plugins/commit/b51a9e7e60f99caa95d629384807c76ac4625da5)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Claude Code
  2.1.323 follow-ups (CLAUDE-338): yellow-claudemod declares
  `engines["claude-code"]: ">=2.1.301"` and imports `./policy` without a `.ts`
  extension, clearing the new TS5097 validator warning. The git-worktree
  manager, the review-gate shadow run and yellow-agy now name the Claude Code
  Bash sandbox when `git worktree add` or `remove` fails read-only.

## 3.18.0

### Minor Changes

- [#1775](https://github.com/KingInYellows/yellow-plugins/pull/1775)
  [`2361b8c`](https://github.com/KingInYellows/yellow-plugins/commit/2361b8ca620206b3efad93d8f66947dbba9cd2c6)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Settled
  decisions in review (CLAUDE-293): `/review:pr` and `/review:all` read the
  `(session-settled: …)` entries of the plan a PR names in its body or commits
  under `plans/` (new `settled-decisions-context` script) and set aside P2/P3
  `maintainability`/`docs` findings that only re-argue one. Set-aside findings
  are listed under Coverage, not applied and not written to the ledger. Defect
  findings, and any finding that shows a settled option cannot work, keep full
  severity. PRs without a plan behave as before.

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

## 3.17.0

### Minor Changes

- [#1721](https://github.com/KingInYellows/yellow-plugins/pull/1721)
  [`06cfdfa`](https://github.com/KingInYellows/yellow-plugins/commit/06cfdfa4f5ad52f07257904b7ea61cdd2b4de07f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/flow:work`
  runs a simplify pass at the end of Phase 3, before Ship It (CLAUDE-214). It
  dispatches `code-simplifier` plus two new yellow-review agents,
  `test-value-reviewer` and `comment-reviewer` (code files only), on what the
  branch added or changed, applies their fixes without asking, deletes a test
  only after running it green, and skips docs- and Markdown-only diffs with
  "nothing to simplify". `/review:pr` never selects the new agents, and its Step
  8 code-simplifier pass is unchanged.

- [#1732](https://github.com/KingInYellows/yellow-plugins/pull/1732)
  [`81e3dad`](https://github.com/KingInYellows/yellow-plugins/commit/81e3dad8aff2ea10c96bb9f957796e974ab3f5cd)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Rule packs
  (CLAUDE-211): team rules in `rule-packs/<id>/*.md` with `title` and
  `applies_when` frontmatter. `/review:pr` reads them from the PR's base branch
  and gives them, fenced as reference only, to `project-standards-reviewer`,
  which reports contradictions citing `(pack: <id>, <file>)` and caps them at P2
  unless the rule names a concrete consequence. `/flow:plan` adds the packs to
  `learnings-researcher`'s search. Machine-local packs come from
  `rule_pack_dirs` in a user-level or untracked `yellow-plugins.local.md`.
  Repositories without packs behave as before.

## 3.16.0

### Minor Changes

- [#1704](https://github.com/KingInYellows/yellow-plugins/pull/1704)
  [`253aebe`](https://github.com/KingInYellows/yellow-plugins/commit/253aebe56316a0f53ca9a5adcd05d70d767f84ad)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Make the
  resolve line cap unattended-only (CLAUDE-272, CLAUDE-273). Interactive
  `/review:resolve` runs have no line cap, and the resolver agent no longer
  stops itself at 50 lines. An unattended run whose clusters go over the 50-line
  cap now pushes them with `commit-resolve-fixes --over-cap-draft`, which
  converts the PR to a draft and leaves those threads open for human review,
  instead of reverting the fix. The cap is documented as a reviewability limit,
  not a security control. Also: a ledger test for a prune that lands before a
  successful fold, and the sweep worktree hint now reads as two steps.

- [#1689](https://github.com/KingInYellows/yellow-plugins/pull/1689)
  [`3b4e6be`](https://github.com/KingInYellows/yellow-plugins/commit/3b4e6bef7f87ce61e7833e2549fcf5c5d3bacba5)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/review:resolve` applies the 50-line run cap per cluster:
  `commit-resolve-fixes --check-ranges --clusters-from` admits clusters by
  severity rank and defers only the ones that do not fit
  (`over the 50-line run cap (deferred)`), instead of reverting the whole run.
  Non-interactive runs no longer dispatch a resolver for a cluster on a runner
  file; its threads stay open with `needs an attended /review:resolve`.

- [#1687](https://github.com/KingInYellows/yellow-plugins/pull/1687)
  [`61a6f7e`](https://github.com/KingInYellows/yellow-plugins/commit/61a6f7eb788fdda594256924c21d4e67bdbd3205)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/review:resolve` now stops another writer's push from turning into a failed
  or stale run (CLAUDE-266). It passes the PR head it checked in Step 2c to
  `commit-resolve-fixes --expected-head`, which re-reads the head before staging
  and again before the submit and exits 8 (`reason=head-moved`) with nothing
  committed when it moved. Step 7 re-checks the head before posting anything and
  reports threads another actor resolved as `resolved elsewhere` instead of
  blocking. An unattended submit now times out after 120 s, and a failed submit
  prints a recovery line with the local commit and the remote head.
  `/review:sweep-all` skips a PR whose head commit is less than 15 minutes old
  (`YELLOW_REVIEW_RECENT_PUSH_MINUTES`). It reads the commit date, not the push
  time, so a fresh push of an older commit is not caught.

- [#1706](https://github.com/KingInYellows/yellow-plugins/pull/1706)
  [`e31af49`](https://github.com/KingInYellows/yellow-plugins/commit/e31af4926180264f50dd067688c7dc7e5894f138)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Narrow the
  remaining resolve races and review-run lock gaps (CLAUDE-270, CLAUDE-271).
  `apply-thread-actions --expected-head` re-reads the PR head before each thread
  and stops with `reason=head-moved` when another writer pushed mid-batch;
  `/review:resolve` passes it. `commit-resolve-fixes` gives its two head checks
  one shared ls-remote budget so several push URLs cannot stretch the run.
  `/review:resolve` and `/review:sweep` refresh their review-run holder during
  long runs. In yellow-core, manual `/compound:review-staged` refuses to start a
  drain while a review holds the checkout, and the SessionStart hook never
  drains a symlinked staging dir.

- [#1688](https://github.com/KingInYellows/yellow-plugins/pull/1688)
  [`18fec53`](https://github.com/KingInYellows/yellow-plugins/commit/18fec53094be0b1e262a8b6d39aae09ec3c33aaa)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - The
  compound-staging drain no longer writes into a checkout that a review is
  resolving (CLAUDE-267). `/review:resolve`, `/review:sweep`,
  `/review:sweep-all` and `/review:resolve-stack` hold a review-run lock
  (yellow-review's new `review-run-lock` script). While it is held,
  yellow-core's SessionStart hook starts no drain and `staging-promoter` defers
  its write, so the drain's `.promote-done` sentinels can no longer trip
  resolve's ignored-file stop. `/review:sweep-all` also stops before the first
  PR when a drain is already running.

### Patch Changes

- [#1690](https://github.com/KingInYellows/yellow-plugins/pull/1690)
  [`3b3db54`](https://github.com/KingInYellows/yellow-plugins/commit/3b3db543dca9c3ce5ae1fa011d848c83747d5db6)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `review-ledger.sh summary` leaves out a ledger that another session pruned
  while it was being read, instead of reporting it as `null`. `/review:sweep`
  names the worktree that holds a PR branch on a branch mismatch, with the
  `cd '<path>' && /review:sweep <PR#>` command to run there, and
  `/review:sweep-all` puts it in the summary's Notes.

- [#1710](https://github.com/KingInYellows/yellow-plugins/pull/1710)
  [`6388d45`](https://github.com/KingInYellows/yellow-plugins/commit/6388d45aa17dadf6956ef31c9eb1aa2d56159b28)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `commit-resolve-fixes --over-cap-draft` converts the PR to a draft right
  before the push instead of after the head is verified, so an over-cap fix that
  lands while a later check fails still waits for human review (CLAUDE-278).

## 3.15.0

### Minor Changes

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

### Patch Changes

- [#1673](https://github.com/KingInYellows/yellow-plugins/pull/1673)
  [`e00e41c`](https://github.com/KingInYellows/yellow-plugins/commit/e00e41c8f30380f5fb1c25a9a1bb8fc5d4c74697)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Persona
  reviewers now return anchor-25-and-below findings at that anchor instead of
  dropping them, so `/review:pr` and `/review:all` suppress and count them at
  the single confidence gate. `/devin:review-prs` applies the same gate after
  collecting persona findings. (CLAUDE-256)

## 3.14.0

### Minor Changes

- [#1626](https://github.com/KingInYellows/yellow-plugins/pull/1626)
  [`098fa5f`](https://github.com/KingInYellows/yellow-plugins/commit/098fa5f804b4ace62b95dc5fd0a8f1172485bc3d)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/review:merge-ready` and `check-merge-ready` report approval by risk tier
  (CLAUDE-234). The tier comes from `classify-risk` over the PR's files with
  `.github/review-risk.json` read at the default branch tip. Low needs no human;
  medium and high need a listed human's approval of the head SHA (never a bot):
  an approving review on it, or adding `graphite-queue` after the head arrived,
  since GitHub will not let the owner approve their own PR; high also needs a
  cross-lineage bot review on the head. The new `yellow-plugins.local.md` keys
  `review_approval_gate` (`off`, `advisory` default, `enforce`),
  `review_approval_humans` and `review_cross_lineage_bots` are documented in
  yellow-core's local-config skill.

- [#1629](https://github.com/KingInYellows/yellow-plugins/pull/1629)
  [`371faf3`](https://github.com/KingInYellows/yellow-plugins/commit/371faf3c5aa056d47a0f7f707eba181ebbe08bab)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `sync-blocking-comment` takes `--risk <file>` (`classify-risk` output) and
  shows the PR's risk tier and policy source on a "Risk tier" line in the sticky
  blocking-threads comment. `/review:resolve` Step 9 classifies the PR with the
  policy read at the default branch's tip and passes the result; when the
  classification fails the comment is written without the line.

- [#1540](https://github.com/KingInYellows/yellow-plugins/pull/1540)
  [`fbaf323`](https://github.com/KingInYellows/yellow-plugins/commit/fbaf3236495b7b363e2c59726c660e57656df0cc)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add a sticky
  "blocking threads" PR comment for repositories that do not enforce
  conversation resolution (CLAUDE-55). `/review:resolve` Step 9 runs the new
  `sync-blocking-comment` script when `get-pr-blockers` reports
  `conversationResolution` as `not_enforced` or `unknown`: it keeps one comment,
  found by a marker line among the viewer's own comments and edited in place,
  listing every unresolved thread (outdated included) with a link, `path:line`,
  the opener's login and the run's status for it. It carries no reviewer prose,
  never creates a comment when nothing blocks, and is off with
  `YELLOW_REVIEW_BLOCKING_COMMENT=0`. `get-pr-comments` now also returns each
  comment's `url`.

- [#1647](https://github.com/KingInYellows/yellow-plugins/pull/1647)
  [`6c10f10`](https://github.com/KingInYellows/yellow-plugins/commit/6c10f10b37f9501875b7fdb44cde8c6eb361fd16)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  `previous-comments-reviewer`, a conditional `/review:pr` persona that checks
  earlier review feedback (bot and human, resolved threads included) was
  actually addressed in the code, and flags threads marked resolved without the
  requested change. It runs only when the PR has prior reviews or comments. New
  `prior-comments-context` script builds its fenced, sanitized input, and
  `get-pr-comments` gains `--include-resolved` (CLAUDE-219).

- [#1644](https://github.com/KingInYellows/yellow-plugins/pull/1644)
  [`6fdb716`](https://github.com/KingInYellows/yellow-plugins/commit/6fdb716a726c812747a79261afdc7bbb2f33fc7e)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  `/review:pr --report-only`: the same findings and ledger write as a normal
  run, with no checkout, edits, commit, push or knowledge compounding. It reads
  the current checkout when that is the clean PR head, and otherwise a detached
  worktree of the PR head that a new `report-only-root` script adds and removes,
  so `git status`, HEAD and the branch stay as they were. `/flow:work` Phase 5
  now passes it; direct `/review:pr` and `/review:sweep` still apply fixes
  (CLAUDE-213).

- [#1612](https://github.com/KingInYellows/yellow-plugins/pull/1612)
  [`8c283de`](https://github.com/KingInYellows/yellow-plugins/commit/8c283de91496686e598899a3afc959eddbe530db)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add the
  `review-gate` dynamic workflow (`/yellow-review:review-gate`), the Hunt → Vote
  → Rank core of the risk-tiered review pipeline: one persona agent per included
  reviewer, a plain-code dedup, one or three verifier votes per finding by
  severity and risk tier, then Important / Nit / Pre-existing ranking with the
  REVIEW.md Nit cap. A reviewer that fails is reported in `coverage.failed`,
  never as a clean review. `/review:pr` runs it in shadow mode when
  `yellow-plugins.local.md` sets `review_pipeline: workflow`: the persona review
  is unchanged and Coverage adds a one-line comparison; the workflow's findings
  are not applied or recorded. yellow-core's `local-config` skill documents the
  new `review_pipeline` value.

- [#1610](https://github.com/KingInYellows/yellow-plugins/pull/1610)
  [`6e10f65`](https://github.com/KingInYellows/yellow-plugins/commit/6e10f6531c53ae53e590d218c808e51d2676b1c1)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  `classify-risk`, which sorts a change into a review risk tier (`low`,
  `medium`, `high`) from its changed paths and the repository's
  `.github/review-risk.json`, read from a trusted ref: the base ref by default,
  or the default branch when called with `--policy-ref` as `/review:pr` does, so
  a pull request (or the parent PR in a stack) cannot lower its own tier.
  `/review:pr` reports the tier in its Coverage section; it does not change
  reviewer selection yet. Also adds a root `REVIEW.md` with the repository's
  review rules and the seed risk policy. First step of the risk-tiered review
  pipeline in `plans/risk-tiered-review-pipeline.md`.

- [#1646](https://github.com/KingInYellows/yellow-plugins/pull/1646)
  [`16198c2`](https://github.com/KingInYellows/yellow-plugins/commit/16198c2de842a17769efc54876681fea2302ff6a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/review:pr`
  now numbers findings once and, when related findings form groups, opens its
  report with a `### Themes` section that groups them by shared root cause,
  subsystem, failure mode or fix path, with a preferred fix per group. Grouping
  never changes a finding's severity, route or ledger record, and groups are
  re-partitioned after fixes are applied. New
  `review_grouping: auto | off | always` key in `yellow-plugins.local.md`
  (CLAUDE-218).

### Patch Changes

- [#1645](https://github.com/KingInYellows/yellow-plugins/pull/1645)
  [`1f9055b`](https://github.com/KingInYellows/yellow-plugins/commit/1f9055b23cc425925439260552ee71b2ee49e10a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Document the
  new `review-gate.yml` CI job, which runs the `review-gate` workflow headless
  with the default branch's reviewer on non-draft, same-repository,
  human-authored PRs when `CLAUDE_CODE_OAUTH_TOKEN` is set (shadow by default,
  advisory comment opt-in; findings never block).

- [#1632](https://github.com/KingInYellows/yellow-plugins/pull/1632)
  [`98fca15`](https://github.com/KingInYellows/yellow-plugins/commit/98fca159bb00e5ff146480f36cdab280bc5ee092)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - review-gate
  shadow: match ledger dismissals where they sit at the head commit and within
  their enclosing scope (CLAUDE-243). `review-ledger.sh dismissed-context` now
  reports each dismissal's head-mapped location (`head_file`/`head_line` in
  JSON, and in the fenced block's `<where>`), so a repeat is still dropped after
  lines are inserted above it. The shadow adapter passes the ledger's `<scope>`,
  and the workflow no longer lets a rule-only match drop a finding in a
  different function.

- [#1652](https://github.com/KingInYellows/yellow-plugins/pull/1652)
  [`5c98e4f`](https://github.com/KingInYellows/yellow-plugins/commit/5c98e4f73db47b18e9ebfd6dc93d8b3ac9f21fd6)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Read the risk
  policy and base branch from the PR's base repository, not `origin`, in
  `/review:pr` and `/review:resolve`. In a fork checkout `origin` is the fork,
  so its owner could set the displayed tier. A new `pr-base-remote` helper picks
  the configured remote that points at the base repository, or its https URL
  when none does.

## 3.13.0

### Minor Changes

- [#1468](https://github.com/KingInYellows/yellow-plugins/pull/1468)
  [`42b77d9`](https://github.com/KingInYellows/yellow-plugins/commit/42b77d948f7c145c777966b14797f2642a5c860c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/review:resolve` hands CodeRabbit threads back to CodeRabbit: before
  resolving a thread CodeRabbit opened, the write phase replies
  `@coderabbitai resolve` in that thread (new `handback-pr-thread` script, plan
  key `handback`), so CodeRabbit records the thread as resolved and stops
  reopening it. The GraphQL resolve still follows;
  `YELLOW_REVIEW_CODERABBIT_HANDBACK=0` turns the hand-back off (CLAUDE-56).

## 3.12.1

### Patch Changes

- [`ff128af`](https://github.com/KingInYellows/yellow-plugins/commit/ff128af937fbd3bed4f5b53522b8164079f7acff)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `review-ledger.sh summary` now reports `skipped` (ledger records the fold
  could not read), and a write whose fold skipped records removes the `.pending`
  sidecar so the fast path cannot report a ledger as clear. `check-merge-ready`
  reports the ledger as `partial` and lists it under `unknowns` when `skipped`
  is above 0, `/review:sweep` prints
  `Merge: unknown (<n> unreadable ledger records)`, and `/review:sweep-all`
  lists such PRs as merge readiness unknown (CLAUDE-190).

## 3.12.0

### Minor Changes

- [`c878bce`](https://github.com/KingInYellows/yellow-plugins/commit/c878bce3e3b5e698a3a9c3b6b523db00fd654095)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  `/review:merge-ready`, a read-only merge gate for one PR. Its
  `check-merge-ready` script reports unresolved review threads (outdated
  included), `CHANGES_REQUESTED` reviewers, a missing required review, the head
  commit's CI rollup, draft and conflict state, conversation-resolution
  enforcement, the `graphite-queue` label and pending P0-P2 ledger findings, and
  exits 0 ready, 1 blocked or 3 unknown. It never writes to GitHub or the
  ledger.

### Patch Changes

- [`acbf645`](https://github.com/KingInYellows/yellow-plugins/commit/acbf6452ccaab28fd3c1a6afa1a783684a5d66fd)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Pin
  `effort: medium` on the 34 sonnet agents that had no effort, so they no longer
  run at whatever effort the launching session uses. After the CLAUDE-187 eval,
  route agent-native-reviewer to `sonnet` / `medium`, the duplication and
  ai-pattern scanners to `haiku` / `low`, knowledge-compounder's Context
  Analyzer and Related Docs Finder to `haiku` / `low`, and the `/optimize` judge
  to `sonnet` / `medium`.

- [`d2b772c`](https://github.com/KingInYellows/yellow-plugins/commit/d2b772c187b5143891b8762245c9c3e6a369d335)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Make the
  `poll-new-threads` bats suite deterministic. Its tests asserted exact sleep
  lengths while the script measured real `date +%s` time, so a second ticking
  over on a slow runner shortened a sleep (`10` became `9`). `setup()` now stubs
  a frozen `date`; the wall-clock tests keep their own fake clock.

## 3.11.0

### Minor Changes

- [`3a99548`](https://github.com/KingInYellows/yellow-plugins/commit/3a99548dd3386ce5958235ce5ecd934de230a425)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Single-source
  the review compact-return schema and depth-gate `reviewer_set.include`.
  - `pr-review-workflow/references/compact-return-schema.md` now holds the
    canonical compact-return schema and persona notes between marker comments.
    Every persona copy (yellow-review's eleven Wave 2 personas, the
    thermonuclear skill, and yellow-core's `security-reviewer` and
    `performance-reviewer`) is marked, and the new `validate:compact-return`
    gate fails a copy whose keys, key order, value types or `rule`/`scope`
    placeholders drift, whose enums widen past the canonical set, or whose notes
    are not byte-identical (CLAUDE-30).
  - `reviewer_set.include` no longer bypasses depth tiering in `/review:pr` and
    `/review:all`. An included `thermonuclear-reviewer`, `adversarial-reviewer`,
    `code-simplicity-reviewer` or `architecture-strategist` that no rule already
    selected is skipped below the medium tier, with a stderr line and a Coverage
    entry. The new `reviewer_set.force_depth` list keeps one running at every
    size (CLAUDE-31).

- [`0e6c469`](https://github.com/KingInYellows/yellow-plugins/commit/0e6c46981d0a1f40688423cf39cc807db341616c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/review:resolve` Step 7 now runs the whole write phase through a new
  `apply-thread-actions` script: the orchestrator writes one JSONL plan (per
  thread: disposition, follow-up issue text, reply and plain fallback, resolve)
  and the script runs issue, reply and resolve per thread with the contract's
  fallbacks (refusal, exit 7, issue cap, already-replied skip), stops every
  write on exit 4, and appends one result row per thread. A 540 s time budget
  keeps each call inside the Bash timeout; on exit 5 a re-run with the same
  files resumes after the last finished stage. This replaces about three tool
  calls per thread with one Write and one Bash call per PR. Contract: "Batch
  apply" in `references/resolve/dispositions.md`.

- [`6c53580`](https://github.com/KingInYellows/yellow-plugins/commit/6c535803ac347406ffc1098f033b7e5dd7a38825)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/review:resolve` hardens and widens its `addressed` evidence check. A new
  `check-addressed-evidence` script applies the rules in one call: on a stacked
  PR, evidence may cite a fix that a lower PR in the stack made (for example the
  stack's changeset), using the new `pr-changed-ranges --stack` capture of the
  default branch to the PR head. A human thread under
  `resolve_human_threads: evidence` is resolved as `addressed` only when the
  cited line was changed by the PR or its stack, lies outside the thread's own
  anchor and sits in a file no cluster edited this run. The config snapshot now
  comes from a new `read-resolve-config` script that prints every `resolve_pr.*`
  key validated as JSON, instead of being parsed in prose; an unreadable
  `verify_command` is unset, never half-read. An interactive run whose verify
  command the user does not want to run can now commit without verifying instead
  of reverting the fixes.

- [`c8b5dfa`](https://github.com/KingInYellows/yellow-plugins/commit/c8b5dfacd75c700a590cc9652db7308378b31b7f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/review:pr`,
  `/review:all` and `/review:triage` now commit review fixes through
  `commit-resolve-fixes`, the script `/review:resolve` already uses: it stages
  only the files the fixes touched, adds a new commit instead of amending the
  branch's last one with `gt modify -m`, submits through the active provider and
  verifies the remote head (CLAUDE-54). The ledger records the fix SHA from the
  script's result. Before editing, Step 7 runs the new
  `commit-resolve-fixes --check-paths` mode and routes findings on paths the
  commit would refuse (deny-listed CI, agent-config and secret files; runner
  files when unattended) to Residual Actionable Work instead of applying them.

- [`c21d10d`](https://github.com/KingInYellows/yellow-plugins/commit/c21d10d23a524982f7a8ef73ea9790fa0aed64b3)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/review:resolve-stack` and `/review:sweep-all` now end with a
  machine-readable outcome line, `ResolveStack: …` or `SweepAll: …`, carrying
  `blocking=<n> ratelimited=<0|1> aborted=<0|1> not_attempted=<n> exit=<0|1>`. A
  parent agent can tell a rate-limited run (re-run later) from blocking threads
  (a human must answer) and a dirty-tree abort (fix the tree first) without
  parsing the summary table. Exit codes are unchanged. Pinned in
  `tests/skill-content.bats` (CLAUDE-66).

### Patch Changes

- [`a267ae1`](https://github.com/KingInYellows/yellow-plugins/commit/a267ae1190bfbf5f5f877d484af3326bc30ef50c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Close the
  remaining git trust-boundary gaps from the #1076 review (CLAUDE-100). A
  program-running key in a global or system git config that uses shell syntax
  the check cannot judge (`core.sshCommand=sh $PWD/evil`) is now refused, while
  `!` aliases, pagers, editors and diff or merge tools keep working. The
  hardened git environment forces `protocol.ext.allow=never`, so an `ext::`
  remote cannot run its command. In the verify command's environment the ssh
  command line runs on the screened PATH and bare `GIT_SSH`, `GIT_ASKPASS`,
  `SSH_ASKPASS` and `GIT_PROXY_COMMAND` values and bare credential helpers are
  pinned to absolute programs, so a verifier that runs `/usr/bin/git` no longer
  reaches a worktree `ssh`. `resolve-paths.bats` negated assertions now fail
  when they should, and the README states that any `GIT_EXEC_PATH` is refused
  (CLAUDE-111).

- [`bd272e0`](https://github.com/KingInYellows/yellow-plugins/commit/bd272e0645788f5d35c58a1fec7f8a30b05b109c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Route
  comment-analyzer and project-standards-reviewer to `haiku` / `medium` and
  complexity-scanner to `haiku` / `low`, after the CLAUDE-163 replay eval showed
  equal or better recall. Fix three doc errors the eval found.

- [`c90072f`](https://github.com/KingInYellows/yellow-plugins/commit/c90072f14bb33db949d291c4a8a6ff117da00ebb)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - The
  `.git/hooks` guard no longer refuses a config with more than 64 includes:
  `rp_config_paths` now reads each real config file's includes once instead of
  capping the walk, which still ends on a self-include spelled differently each
  pass (CLAUDE-184).

- [`4130982`](https://github.com/KingInYellows/yellow-plugins/commit/4130982c1c5435d66a191c48fa1996592c256e50)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `run-verify-command`'s ignored-file guard now also refuses when a hook in
  `.git/hooks` (or a hooks directory outside the tree) changed after the
  `--ignored-since` marker, using the same wording so `/review:resolve` takes
  its ignored-file stop (CLAUDE-60). It also refuses when a config file Git
  reads, or a symlink on the way to a hook or config file, changed after the
  marker, and a new `--mark-hooks` mode, run by `/review:resolve` when it mints
  the marker, records the effective hooks directory and the config files so a
  change to the directory, or a deleted config file, is refused too.
  `guard-local-config check` ends every exit 4 with its own `snapshot kept at`
  line: only a failed restore points at the snapshot as the copy to recover
  from, while an invalid or tampered snapshot is kept for investigation only;
  `/review:sweep` and `/review:resolve-stack` print that line instead of one
  fixed recovery hint (CLAUDE-69). The dirty-tree cleanup notes now state why no
  per-path baseline is recorded (CLAUDE-67).

- [`13ff0b4`](https://github.com/KingInYellows/yellow-plugins/commit/13ff0b4c9b0ee1c83c2b8ff54eb75e5b994ead93)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - The review
  ledger's fix-up pass (`observe --step 8 --anchor-source worktree`) now maps
  existing findings through the uncommitted edits into the worktree snapshot
  before comparing them with new observations, so the line-map, alias and scope
  passes all work in one frame. The scopeless re-observation merge from
  CLAUDE-88 is switched back on for that pass (CLAUDE-179).

- [`028b032`](https://github.com/KingInYellows/yellow-plugins/commit/028b03252d08d5e65acf2b94f8f9720de73630ef)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `run-verify-command` edge cases. A directory in the worktree that another user
  owns and this user cannot read, write or search (a root-owned docker volume)
  no longer drops every PATH directory and stops every mode; an unreadable
  directory the user owns still fails closed, and stderr now names it instead of
  a missing awk (CLAUDE-174). The recovery patch keeps the staged content of a
  path replaced by a FIFO, socket or device instead of recording an empty
  creation or a deletion (CLAUDE-128). A directory that replaced a tracked file
  is checked against the mount table before its device walk, which no longer
  crosses filesystems (CLAUDE-109).

- [`92c0818`](https://github.com/KingInYellows/yellow-plugins/commit/92c081878b266568099afe7dc12d27cdfe0b6c47)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/review:sweep`
  ends a changed-local-config stop with an anchored
  `Sweep: aborted (local-config-changed)` line, and `/review:sweep-all` reads it
  as an aborted batch (`aborted=1`) instead of a `no contract` review blocker
  (CLAUDE-180).

## 3.10.3

### Patch Changes

- [`9792007`](https://github.com/KingInYellows/yellow-plugins/commit/9792007055fd59cfacba07908afadf8a2933239c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Active-install
  sibling lookups (`run-github-stack-runtime.js`, yellow-review's
  `lib/sibling-plugin.sh`, yellow-core's `worktree-restack.sh`) now rank a
  `local`-scoped `installed_plugins.json` entry above a `project`-scoped one for
  the same `projectPath`, matching Claude Code's local > project > user
  precedence, and canonicalize `projectPath` and the cwd before comparing them,
  so a project recorded through a symlink still matches.

- [`fdb2df2`](https://github.com/KingInYellows/yellow-plugins/commit/fdb2df22e4966631c01988f1318c8396934f71ed)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Docs only.
  yellow-review's pr-review-workflow skill now says `reply-pr-thread` still
  posts an upgrade reply (`disagree`/`unclear` to `fixed`/`addressed`/`oos`,
  `oos` to `fixed`/`addressed`). yellow-core's git-worktree SKILL.md is trimmed
  to 499 lines, under the RULE 15a ceiling, with no behaviour change.

- [`a1aa653`](https://github.com/KingInYellows/yellow-plugins/commit/a1aa653d9ff821418f552ff0fdbcda62f91b6ac2)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - resolve-text:
  an awk program that never ran (gawk exits 1 on a parse error) is now a scan
  failure instead of clean. Both the credential scan and the `rt_text_clean`
  mention/URL pass require an END `clean` line before reporting clean, so
  `check-resolve-text` exits 6 rather than 0.

- [`3c18d01`](https://github.com/KingInYellows/yellow-plugins/commit/3c18d01a50ce95913327095f2ba63be9636c94a2)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - The
  review-findings ledger now merges a finding observed once with a verified
  scope and once without one. An unscoped observation joins a scope-verified
  finding with the same file, category, rule and anchor hash when that scope
  still holds at its line; a scoped observation absorbs a matching unscoped
  finding whose line maps unchanged into its scope span. A merge happens only
  when exactly one finding qualifies and neither side carries an occurrence key,
  so identical code in two scopes stays separate. `/review:triage` no longer
  shows these as duplicates.

- [`3c0cd62`](https://github.com/KingInYellows/yellow-plugins/commit/3c0cd62cc7d832bae13605098f2731becdfc86a6)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/setup:all` no
  longer requires `gt` for yellow-review or yellow-debt, since both now submit
  through the enabled stacked-PR provider; `/review:setup` and `/debt:setup`
  report `gt` as needed only with gt-workflow (CLAUDE-160).

  The dashboard adds a `gt_mcp_check` row, and the gt-workflow Detail column
  flags gt below 1.6.7, where the bundled Graphite MCP server is unavailable. A
  third-party `stack`-named gh extension is reported as
  `gh_stack_ext: WRONG_OWNER` instead of `MISSING`, matching
  `lib/stack-tooling-probe.js`, with removal and reinstall steps.

  `/review:pr` now resolves the stacked-PR provider before checkout: Graphite
  uses `gt checkout`, GitHub stacks use `gh pr checkout` and never run `gt`, and
  any unresolved provider state stops before touching the worktree. Step 9 still
  re-resolves the provider before pushing.

- [`1fbd615`](https://github.com/KingInYellows/yellow-plugins/commit/1fbd61507861bbc64a2347f3f5973976b706addc)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - The resolver
  `PATH` screen no longer trusts the setuid and setgid bits: an executable it
  cannot read (so its `#!` line is hidden) now fails closed unless root owns it
  and the user cannot write it, since any user can `chmod 4111` a script of
  their own. Root-owned execute-only binaries, such as Fedora's `sudo` (4111)
  and `sudoreplay` (0111), keep their directory on `PATH`. `harden_git_config`
  now splits `git config --null` records in bash (`read -d ''`) instead of awk,
  so `commit-resolve-fixes` and `run-verify-command` run on hosts whose only awk
  is BWK (stock macOS `/usr/bin/awk`); `/review:setup` and `/setup:all` drop the
  `awk_nul` check. The README documents the WSL2 `appendWindowsPath = false` fix
  for the slow `PATH` screen.

- [`36365b8`](https://github.com/KingInYellows/yellow-plugins/commit/36365b8c01ea0d949edc14d6527e8b40980d43a5)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Trim
  `/review:sweep` from 654 to 497 lines and `/review:resolve-stack` from 520 to
  497, under the RULE 21 command ceiling. Restated prose and the Error Handling
  recaps are condensed into the steps that already define each stop; every stop,
  message, skip line and contract rule is unchanged. Both files are now
  Prettier-clean.

## 3.10.2

### Patch Changes

- [`667fc58`](https://github.com/KingInYellows/yellow-plugins/commit/667fc585daa281f8ca86734ddaef06fa7c694e76)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - The resolver
  hard-link screens in `lib/resolve-paths.sh` no longer compare a file's device
  with the worktree root directory's device. Overlayfs reports a different
  st_dev for directories than for regular files, so a hard link in an outside
  PATH directory to a worktree file (a planted git-lfs or ssh) passed
  `yr_resolve_tool`, `yr_safe_path` and `harden_git_config`. The screens now
  match file to file (`find -samefile`, or device and inode against the tree
  walk); the stat fallback also checks the devices of the worktree's multi-link
  files. Unreadable link counts and failed walks still fail closed.

- [`3ea85b4`](https://github.com/KingInYellows/yellow-plugins/commit/3ea85b4b78ff87a423d84a60e472b3cb819dc298)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Make the
  symlink-chain test for `rp_ignored_changed_since` deterministic: the two links
  no longer share a directory, so readdir order cannot decide which one the walk
  names.

- [`93cb5c2`](https://github.com/KingInYellows/yellow-plugins/commit/93cb5c299d72a84e32cda8ea0b986f0bb7134839)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `run-verify-command --revert-denied` closes five gaps where it reported
  `deniedClean: true` while edited trusted config stayed live. An untracked
  trusted-config symlink has its target judged before the revert deletes the
  link (CLAUDE-101). Below a tracked config directory link, a nested link whose
  own mtime is newer than the marker counts (CLAUDE-115), and so does a nested
  link that leads back into the worktree, even to an assume-unchanged file
  (CLAUDE-94). A nested directory link that leaves the worktree below an alias
  into agent memory is walked under the alias's name (CLAUDE-113). An untracked
  FIFO, socket or device at a trusted-config path is reported and kept unopened
  (CLAUDE-121), including when it is live through a directory symlink;
  `--dry-run` lists those nodes in `specialHits` so interactive
  `/review:resolve` does not skip them.

  The `/review:resolve-stack` and `/review:sweep-all` dirty-tree cleanup now
  always runs `--revert-denied` in its unrecognized-paths branch, since a write
  through a tracked config link dirties only the link's target (CLAUDE-119).
  Both commands create a marker file at pre-flight and the cleanup passes it as
  `--ignored-since`, so a gitignored trusted-config edit is caught instead of
  left on disk; `--no-ignored-guard` remains only when no marker could be made
  (CLAUDE-156).

- [`0f47626`](https://github.com/KingInYellows/yellow-plugins/commit/0f47626e9a632f0fe1635d6664a1123686dcdee1)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Harden
  `/review:sweep`'s local-config guard and its rate-limit reporting. Step 1b now
  snapshots `yellow-plugins.local.md` whenever the work tree does not track it,
  so a config that `/review:pr` creates behind a new ignore rule is removed
  before `/review:resolve` reads it (CLAUDE-150). `head-ignore-probe` prints the
  `headRefOid` it judged, and Step 2a stops with
  `Sweep: skipped (head-mismatch)` when the checked-out branch does not contain
  it; Step 2b re-applies the unignored-file abort to the tree actually checked
  out (CLAUDE-84). The probe refuses a tree listing without `truncated: false`
  and reports a transforming attribute from this clone's own attributes as
  systemic (`error=local-attributes`, exit 3) instead of failing every PR
  (CLAUDE-147). `commit-resolve-fixes` exits 7 and
  `run-verify-command --unattended` reports `rateLimited: true` when listing the
  PR's changed files hits a rate limit, and `/review:resolve` maps both to
  `ratelimited=1` (CLAUDE-63). `/review:sweep-all` gives a rate-limited PR's row
  a `skipped` outcome (CLAUDE-125).

## 3.10.1

### Patch Changes

- [`dad964a`](https://github.com/KingInYellows/yellow-plugins/commit/dad964a10e546fca0e2d0afeaf3e75abfda7cf00)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - docs: move
  component reference out of CLAUDE.md

## 3.10.0

### Minor Changes

- [`7bc954d`](https://github.com/KingInYellows/yellow-plugins/commit/7bc954dade63f3b1621843b14bf8f6b046c68d9e)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add an opt-in
  shadow log for `/review:pr` conditional-persona selection. With
  `reviewer_selection: shadow` in `yellow-plugins.local.md`, Step 4 records the
  personas the dispatch table's exact rules pick, the ones the orchestrator
  picked, and the ones TypeSafe's Jev would pick from one request on the
  redacted diff (public repositories, or those in
  `reviewer_selection_private_repos`, which accepts `owner/*` and is read only
  from the user-level `~/.claude/yellow-plugins.local.md`). That user-level file
  can also set `reviewer_selection` for every repository. Dispatch is unchanged.
  yellow-core's `local-config` skill documents the two new keys.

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

- [`87cc231`](https://github.com/KingInYellows/yellow-plugins/commit/87cc231c75f7d38d1e1b3862aea5f59c3687a61e)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Close four
  credential-scan edge cases. Both screens now judge a Basic payload folded onto
  the line after its scheme (`Authorization: Basic` then ` YTpi`) the same way
  as a same-line payload: `rt_text_clean` refuses it and `cs_redact_secrets`
  redacts it. The resolve-text screen tests known token prefixes (`tvly-`,
  `pplx-`, `sgp_` and the rest) on each `/`- or `=`-delimited segment of a word,
  so a token inside an allowed URL path is caught. Under byte-wise awk (mawk,
  gawk in C) a standalone non-ASCII token with no letter (an Arabic comma, say)
  is decoration rather than prose, while Latin-1 letters such as `µ` and
  accented capitals such as `Über` are words, as they already were under a
  multibyte gawk.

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

## 3.9.0

### Minor Changes

- [`111ba7f`](https://github.com/KingInYellows/yellow-plugins/commit/111ba7f9169f3cc548a3735a868d0bdeb7a91db5)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/review:resolve` keeps re-passing after each fix push while the review bot
  keeps posting P1 findings, up to `resolve_pr.repass_max_passes` (default 5),
  and stops early when the bot goes quiet or only P2-or-lower findings arrive. A
  new `pr-review-delta` script checks without a model call whether any review
  thread has appeared since the last recorded run.

- [`546ed96`](https://github.com/KingInYellows/yellow-plugins/commit/546ed96a84aece1c85a868407705e17aef34d220)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Interactive
  `/review:resolve` now asks before reverting trusted-config files (agent
  instructions and tool config) on a refusal path. The new
  `run-verify-command --revert-denied --dry-run` lists them without reverting,
  and "Leave them" reports each under Blocking merge. `--non-interactive` runs
  still revert them without asking. The confirmed revert passes the preview's
  `--expect-snapshot` and refuses when a trusted-config file changed while the
  user was asked. The `reverted`, `pending` and `linkHits` lists are now
  withheld whole when any name contains `---`, so a file name cannot close the
  untrusted-content fence the list is shown in.

- [`5208df3`](https://github.com/KingInYellows/yellow-plugins/commit/5208df366b9af44ba3bd85ff3b064cea952d9e80)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/review:sweep`
  reads the PR head's ignore rules through the new `head-ignore-probe` script
  (`gh api` at `headRefOid`, under a timeout), not a `git fetch` of
  `refs/pull/<N>/head` from a guessed remote. PR-specific stops now end with
  `Sweep: skipped (head-ignore-unreadable)`, `(tracked-here-ignored-on-head)` or
  `(untracked-here-ignored-on-head)`, which `/review:sweep-all` records before
  moving on to the next PR. A rate limit, network, auth or HTTP 403 failure
  still stops the batch, and the API reads go to the host the PR URL names.
  `/review:sweep-all` retries a transient open-PR check once and skips a PR that
  is not found. When the config is ignored on the PR branch but was not
  snapshotted, the abort now says to inspect it before any rerun.

## 3.8.1

### Patch Changes

- [`8e64f62`](https://github.com/KingInYellows/yellow-plugins/commit/8e64f621fbdc5feffd5ca3a4382043dc3e5eb7d4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Suppress
  automatic Claude-command migration in Codex manifests so installed skills stay
  within each plugin's catalog allowlist.

- [`8e64f62`](https://github.com/KingInYellows/yellow-plugins/commit/8e64f621fbdc5feffd5ca3a4382043dc3e5eb7d4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Carry shared
  author/identity metadata and validated Codex invocation policy. Enforce
  explicit-only thermonuclear selection on the pinned host.

- [`ce4e138`](https://github.com/KingInYellows/yellow-plugins/commit/ce4e138a88a1cd25dd93a6485e828f3c8b5151b8)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - The resolve
  ignored-file guard no longer stops on `.ruvector/intelligence.json`. A linked
  worktree shares the ruvector memory store with the main checkout, so another
  session's MCP server could save it mid-run and revert every fix.
  `run-verify-command` now skips it while it is a regular file and prints a
  `Note:` line when it changed, and `/review:resolve` reports it as a
  non-blocking note. Other files under `.ruvector/` still stop the run.

- [`84dadd9`](https://github.com/KingInYellows/yellow-plugins/commit/84dadd949a18f04ce01fac484328e597758f011a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/review:resolve` names the open follow-up issue
  (`Follow-up #N is no longer needed.`) when a thread it once marked `oos` is
  later fixed or addressed. The `cs_redact_secrets` header in yellow-core's
  `lib/compound-staging.sh` now describes its pattern list as separate from
  yellow-ci's, not a subset, and gives the right yellow-ci path.

- [`e5d9225`](https://github.com/KingInYellows/yellow-plugins/commit/e5d92250f3c9d5a1780d30f1a5f6e1e277a67fc4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Find
  `lib/resolve-paths.sh`'s own directory by parameter expansion instead of
  `dirname`, so `commit-resolve-fixes` and `run-verify-command` no longer run a
  PATH-resolved `dirname` before they screen PATH.

## 3.8.0

### Minor Changes

- [`97913e4`](https://github.com/KingInYellows/yellow-plugins/commit/97913e4fa3f3695142eafed0ff7206da00b43b8a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/review:pr`
  and `/review:all` now auto-apply up to 5 P2 `safe_auto` findings at confidence
  anchor 100, after the P0/P1 fixes. `/review:sweep` adds a `Merge:` row and
  `/review:sweep-all` a `Not merge-ready` line when P0-P2 ledger findings are
  still pending, and `review-ledger.sh summary` reports a `merge_blocking`
  count.

- [`721f437`](https://github.com/KingInYellows/yellow-plugins/commit/721f4376cffe02dcc1b73a24d932d3de9d9fb819)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  `run-verify-command --revert-denied`: `/review:resolve` now reverts unreported
  trusted-config edits (agent instruction and tool-config files,
  `rp_trusted_config`) automatically after a refusal, without a path list, and
  reports `deniedClean`, `reverted` and `revertedCount` (`noop` when nothing
  changed). Other deny-listed paths such as `.env*`, keys, CI and Docker files
  are asked about or left in place, an untracked nested repository is left in
  place without stopping the other reverts, and `--revert-denied` requires
  `--ignored-since` (or an explicit `--no-ignored-guard`) and refuses, reverting
  nothing, when a gitignored trusted-config file changed since the marker.
  `/review:resolve` keeps the marker until the end of Step 6, and a refusal
  before the verify call also runs the gitignored-file guard.
  `/review:resolve-stack` and `/review:sweep-all` dirty-tree cleanup use the
  same predicate through `--revert-denied`. Combining revert and check-ignored
  mode flags now exits 2 instead of resolving by argument order. The blocker
  lookup and stack self-verify also get their own Bash timeouts. A tracked
  trusted-config symlink (for example `.claude/settings.json` pointing outside
  the worktree) whose target was written since the marker is no longer read as a
  clean denied set: `--revert-denied` reports `deniedClean: false` (a link the
  resolver redirected or replaced is restored, with its HEAD target judged the
  same way) (under `--no-ignored-guard`, any such link resolving outside the
  worktree counts), and a verify run refuses. The mount check for a replacement
  directory now also works on macOS: without GNU `find -printf` it compares
  device numbers with `stat`, and without `/proc/self/mountinfo` it parses
  `mount` output. A tracked trusted-config symlink to a directory is walked with
  every nested symlink followed; a loop or unreadable entry counts as a changed
  target. Without a marker, a link into the worktree counts as covered only when
  its target is a tracked path outside `.git` with no skip-worktree or
  assume-unchanged flag. The ignored-file guard now follows symlinks nested
  below a linked trusted-config directory when it is given a path predicate (a
  loop fails closed), and with `--no-ignored-guard` a tracked trusted-config
  link whose target is a directory counts as a hit, so a tracked descendant no
  longer covers an ignored sibling. A tracked target that git lists as modified
  also counts as a hit, unless it is trusted-config and so reverted. A tracked
  symlink with an ordinary name that resolves to a directory outside the
  worktree (`cfg -> /elsewhere`) is now inspected for trusted-config
  descendants: a write to `cfg/.claude/settings.json` after the marker reports
  `deniedClean: false` (and a verify run refuses), and with `--no-ignored-guard`
  such a link counts when a trusted-config descendant exists. The directory walk
  behind every symlink check (`rp_link_target_changed`: ignored-file guard and
  trusted-config links) now streams `find`, counts every visited entry, and
  counts the link as changed once it passes 50000 entries
  (`YR_DIR_LINK_WALK_CAP` can only lower that), so a link to a huge tree no
  longer walks it in full. The ignored-file guard follows symlinks nested below
  a linked directory, with or without a path predicate, so `--check-ignored` and
  a verify run catch a payload edited behind a chain of older links. The follow
  is targeted: a nested link whose target lies inside the worktree is skipped
  (the tree listing and the ignored scan cover it, so pnpm-style stores with
  cyclic links no longer refuse), a target outside it is walked once (a repeat,
  a loop or a dangling link is skipped), every visited entry counts against the
  cap, and a real `find` error still refuses. A tracked symlink that aliases an
  in-worktree path into a trusted-config name (`cfg -> .claude/agent-memory/x`,
  then `cfg/CLAUDE.md`) now counts as a hit when the descendant is trusted under
  the link's name but not under its physical path.

### Patch Changes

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

- [`c49559a`](https://github.com/KingInYellows/yellow-plugins/commit/c49559a68b7c3655fb0465010984e998c23b3fec)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - In revert
  modes, `run-verify-command` keeps a listed FIFO, socket, or device until the
  recovery patch has recorded its tracked deletion without opening it. If that
  snapshot cannot be written and the special file was put back, it stays in
  place and nothing is reverted. The hold path is recorded before the rename
  back. If that ledger write fails, the file is put back when it can; if it
  cannot, stderr names the remaining path. A rewrite of the ledger replaces it
  only after the new copy is complete, so a failed rewrite leaves the recorded
  hold in place. Each record is the held path, a NUL, the original path, and a
  NUL, so a newline in a tracked name cannot split the record. Those fields are
  assigned with `printf -v`, not a nameref, so macOS bash 3.2 can drop and
  restore the record. A rename back that fails is retried; if the entry is still
  held, the reason names that path instead of claiming the tree was untouched.
  An unlink that fails is reported and the revert continues, so a special file
  already removed is still restored.

- [`f7e73c4`](https://github.com/KingInYellows/yellow-plugins/commit/f7e73c44c6f429e238ba9e3f392eb2169f8cf43e)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Close the
  remaining #952 resolver-hardening findings: `run-verify-command` refuses
  repository-local git filter drivers (stock Git LFS allowed, judged on the
  NUL-delimited config so a multi-line value cannot hide a second command;
  `commit-resolve-fixes` reads its filter check the same way), forces
  `core.fsmonitor` off on its rollback status and `check-ignore`, keeps a listed
  FIFO, socket or device in place until the recovery patch is saved, and
  requires `--ignored-since` for every verify run, attended or not;
  `commit-resolve-fixes` judges `gt` and `node` by their canonical file, so an
  outside-repository symlink to an in-repo executable is refused.
  `run-verify-command` likewise refuses a `git-lfs` whose canonical file is
  inside the repository when a filter is configured. `commit-resolve-fixes` also
  ends a URL host at `?`, `#` or `\` as well as at `/` and `:` (as git does), so
  `https://host#@github.com/...` is `host`, and refuses a push URL containing
  any of them. The commit scanner, verify-log redactor and final log scan catch
  `DEVIN_ORG_ID` in JSON and YAML form (`"DEVIN_ORG_ID": "<value>"`), in
  lowercase and with `-` separators.

- [`dfcba39`](https://github.com/KingInYellows/yellow-plugins/commit/dfcba3943ac8a2b39b5c5eae0ae78d207fb8a9db)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Stop the
  `/review:resolve` ignored-file guard from refusing valid fixes over tool-owned
  state. The `--ignored-since` scan now skips yellow-ruvector's
  `.ruvector/coedit.json` pair store (rewritten whenever a resolver edits a
  second file) and vitest's `node_modules/.vite/vitest/results.json` run cache,
  each only while it is a regular file. Every other gitignored file, including
  the rest of `.ruvector/` and `node_modules/`, still stops the run.

- [`e7a3024`](https://github.com/KingInYellows/yellow-plugins/commit/e7a3024d68f5f431fb17a94250c1635b1f6b5212)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/review:pr`
  and `/review:all` no longer select the plugin-surface reviewers
  (`pattern-recognition-specialist`, `plugin-contract-reviewer`,
  `cli-readiness-reviewer`, `agent-cli-readiness-reviewer`,
  `agent-native-reviewer`) when a `plugin.json` diff changes only its
  `"version"` line, as in Changesets' version-packages PRs. Any other manifest
  change still selects them.

- [`728ea9c`](https://github.com/KingInYellows/yellow-plugins/commit/728ea9c47aa982374da94ee0355f983f15182c43)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - State the
  anchor-only re-verify limit in the review-pr ledger reference, and record the
  check-the-tree-before-decomposing lesson as a solution doc.

- [`2d877ca`](https://github.com/KingInYellows/yellow-plugins/commit/2d877ca9aa90f0ff92e6d4b7f3786341413871af)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Stop flagging
  capitalised non-English prose in the resolve text scan, flag short Basic
  credentials and the tvly-, pplx- and sgp\_ prefixes, and let an oos reply
  upgrade to fixed or addressed. A leading non-ASCII quote, bullet, dash or
  no-break space no longer exempts the ASCII words after it, and a short Basic
  credential followed by punctuation or without padding is decoded. A bare
  `Basic` word is judged on a stricter rule (an interior colon), so prose such
  as `Basic Only` stays clean, and a 3-character padded Basic credential such as
  `a:` is decoded. A short Basic credential in a legacy charset (ISO-8859-1
  octets, not valid UTF-8) is now flagged, and a leading all-non-ASCII word
  (CJK, Cyrillic, accented) is kept as prose instead of being stripped as
  decoration, so it still exempts non-English text. Standalone x and division
  signs count as decoration, and E2-lead letters (Glagolitic, Coptic, Tifinagh)
  as words. A symbol attached directly to the first word (a fullwidth quotation
  mark, curly quote, emoji or other fullwidth punctuation) is consumed like a
  standalone symbol token, so it no longer exempts a multiword ASCII passphrase;
  fullwidth letters and digits still count as words. In byte-wise awk (mawk,
  gawk in the C locale) a non-ASCII prefix glued to an ASCII first word is
  dropped, so punctuation outside the known blocks (Arabic comma, ideographic
  comma) cannot exempt a passphrase; that mode may now refuse prose such as an
  accented first word glued to ASCII words, while multibyte gawk keeps
  letter-leading words as prose.

- [`efa1231`](https://github.com/KingInYellows/yellow-plugins/commit/efa1231575139be156aa3614baeda4bb883d62b5)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Fail the two
  universal-ctags ledger tests when CI is set, so a runner without
  universal-ctags cannot skip them inside the required yellow-review bats job.
  Scope verification now runs on Universal Ctags 5.9 (the Ubuntu package), which
  rejects the `--` end-of-options marker the ledger passed, so every code scope
  fell back to unscoped. A ctags failure, timeout or tag-parse error now prints
  a one-line `[review-ledger]` warning instead of silently falling back, and
  `/review:setup` reports a ledger library that fails to load instead of blaming
  ctags.

- [`1d68e0c`](https://github.com/KingInYellows/yellow-plugins/commit/1d68e0cc18c1d7456fb09f3380f80a9b3050ea45)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Share git
  hardening between the resolve commit and verify scripts, refuse a gt or node
  symlink into the worktree, and require --ignored-since on every verify run.
  The commit script now drops in-worktree PATH entries before it runs gt or node
  by absolute path, refuses an empty cleaned PATH, and checks `timeout` and
  `gtimeout` before the probe that runs them. The revert and check-ignored modes
  of run-verify-command no longer refuse a repository-local transport,
  credential or signing config (a resolver could block its own rollback that
  way), the verify command no longer inherits `safe.bareRepository=explicit`,
  and `harden_git_config` reads config through `yr_git` and fails closed when
  awk fails. Both scripts now run on a screened PATH from startup
  (`yr_adopt_path`): a directory inside the worktree, or one holding any symlink
  (dangling or not, whatever its name: grep, ssh, git-credential-_) whose target
  is inside it, is dropped, so a resolver cannot replace the PR-file membership
  check or any other post-edit helper. The same screen drops a directory holding
  an executable script whose `#!` interpreter (or `env` operand) is inside the
  worktree, and a git, gh, jq, gt, node or awk that is such a script is refused.
  `harden_git_config` refuses an inherited command or config variable
  (GIT_SSH_COMMAND, GIT_SSH, GIT_ASKPASS, SSH_ASKPASS, GIT_PROXY_COMMAND,
  GIT_EXTERNAL_DIFF, GIT_PAGER, PAGER, GIT_EDITOR, EDITOR, VISUAL,
  GIT_EXEC_PATH, GIT_TEMPLATE_DIR, GIT_CONFIG_GLOBAL/SYSTEM, injected
  GIT_CONFIG_KEY/VALUE and GIT_CONFIG_PARAMETERS) whose command line names a
  path inside the worktree (every token is judged, so `sh <worktree>/script` is
  refused, and a bare first word that resolves to a script with such an
  interpreter). Command lines are matched on whole paths (siblings such as repo2
  pass), a bare first word is resolved on PATH only, shell syntax the check
  cannot judge
  ($VAR, backticks, ;, |, ...) is refused, a HOME or XDG_CONFIG_HOME that puts the global git config inside the worktree is refused (set GIT_CONFIG_GLOBAL for a dotfiles repository), global-scope command entries are judged by their file, and a #! optional argument that names the worktree counts like the interpreter. The first git, gh and jq are checked for a #! interpreter inside the worktree before the library is sourced, and `env -S`/`--split-string` forms in #! lines are parsed. The verify command keeps the caller's PATH. The PATH screen follows a symlinked PATH entry into its children (`find -H`), a `#!` line with `env -S` and a `$`is treated as entering the worktree (the bootstrap resolvers included), and a git command variable containing a backslash, or a quote inside a word, is refused as unjudgeable shell syntax. A`#!`line whose`env`has a`NAME=value`operand before the utility, or a backslash or quote after`-S`, is treated the same way. An `env
  -P`in a`#!`line is treated the same way, and a`PATH`directory that exists but cannot be listed (execute-only) is dropped. An inherited`GIT_CONFIG`is refused, since it makes the config scans read only that file. An`env
  -C`/`--chdir`in a`#!`line counts as entering the worktree, and a`GIT_CONFIG_PARAMETERS`entry that cannot be decoded exactly is refused instead of skipped. An injected`include.path`or`includeIf._.path`(GIT_CONFIG_KEY_n or GIT_CONFIG_PARAMETERS) is refused, since git loads the file as command-line config that the scans skip, and a quote that opens in one word and closes in another (a quoted span with whitespace) in a command variable is refused. Any inherited`GIT*EXEC_PATH`is refused, the`#!`check follows interpreter scripts to a depth of 4 (a deeper chain counts as entering the worktree), and the PATH screen and the tool resolvers drop a directory or tool that is a hard link to a file inside the worktree. A hard-link walk of the worktree that fails part way drops every same-device PATH directory holding a multi-link file instead of trusting the partial result, and a global or system git config file that sets a command and is hard-linked to a file inside the worktree is refused.`harden_git_config`(both scopes) also refuses a repository-local`lfs.customtransfer.*`, `lfs.standalonetransferagent`or`lfs.extension._`, which the stock Git LFS filter would run when it downloads an object. `harden_git_config` screens PATH once in the calling shell instead of once per git call, cutting a call from about 1.4 s to 0.3 s. The two lists of command-bearing git config keys are now one classifier (`yr_cfg_key_runs_command`) applied by origin: a matching entry in the repository's local or worktree config, or in a global or system file inside the worktree or hard-linked to a file in it (including one reached through an include), is refused. It adds `merge._.driver`, `diff._.command|textconv`, `core.editor|pager|alternateRefsCommand`, `sequence.editor`, `pager._`, `remote._.uploadpack|receivepack|vcs`, `lfs._`program keys,`alias._`and`submodule._.update`with a`!`value, and`url.ext::\_.insteadOf`. The config scan percent-encodes each field it hands to the shell, so a config path or value holding a tab or newline cannot shift the columns and hide an in-worktree include. A `$`, backtick, `~`or backslash in the optional argument of a`#!` line (`#!/bin/sh
  -c
  $PWD/evil`, passed as separate arguments on macOS) counts as entering the worktree, in the shell check, the awk screen and the bootstrap copies. The verify command's PATH starts with a private directory (0700, outside the worktree) holding a `git`shim that runs the validated git on the screened PATH, so every helper a git it starts resolves (ssh, askpass, a pager,`GIT_SSH_COMMAND='env
  ssh'`, a `core.sshCommand` from the user's own config) comes from that PATH
  and never from a tracked file on the caller's. Program values from trusted
  global or system config are judged too (a relative or absolute program word
  that resolves into the worktree is refused), and GIT_SSH, GIT_ASKPASS and
  SSH_ASKPASS are validated as one unsplit path.

- [`a1798c1`](https://github.com/KingInYellows/yellow-plugins/commit/a1798c17163a0a563a197f3be118cbf0ea1ade05)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Snapshot the
  local config from the PR head's ignore rules before a sweep review, and stop a
  sweep-all batch when a PR's state cannot be read.

## 3.7.0

### Minor Changes

- [`6e38bc0`](https://github.com/KingInYellows/yellow-plugins/commit/6e38bc01a2528bf3d01fbd6a249eb0a0cfc7a8f1)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Unattended
  reviews now capture learnings instead of stalling. Under `--non-interactive`,
  `/review:pr` Step 9a no longer spawns the `knowledge-compounder` (its
  confirmation gate cannot be answered unattended, so it planned and wrote
  nothing). It writes an outcome narrative — each P0–P2 finding labelled with
  its ledger state, never claimed as test-verified — and stages it with the new
  `lib/stage-learning.sh` for yellow-core's compound-staging drain, under the
  main checkout's project slug. `/review:sweep-all` drops its end-of-loop
  `/flow:compound` pass. yellow-core adds `cs_stage_entry`, which caps, strips
  invisible characters, redacts and neutralises fence and role lines before
  writing a Stop-hook-shaped entry, and `cs_redact_secrets` now also redacts
  `ASIA`, `ABIA` and `ACCA` AWS key IDs. Interactive `/review:pr` is unchanged.

### Patch Changes

- [`e7992d9`](https://github.com/KingInYellows/yellow-plugins/commit/e7992d9c062f0770d7514a53397bcd9dbd721515)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `commit-resolve-fixes` and `run-verify-command` refuse a `git`, `gh`, or `jq`
  whose canonical file is inside the worktree, and they exec only the absolute
  path outside it.

- [`3a7c6ae`](https://github.com/KingInYellows/yellow-plugins/commit/3a7c6aed609827278d58a1b3ecd55aed42794fac)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Point the
  review-findings ledger design citations at the archived plan
  `plans/complete/review-findings-ledger.md`.

## 3.6.0

### Minor Changes

- [`bfe8486`](https://github.com/KingInYellows/yellow-plugins/commit/bfe8486f9e6380db8226bf5b89cfa52a920d4278)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Harden
  `/review:resolve` so every unresolved review thread ends in an honest, durable
  state. Each thread gets a disposition (`fixed`, `addressed`, `oos`,
  `disagree`, `unclear`) that the command validates against the contract in
  `references/resolve/dispositions.md` before writing anything; a thread is
  normally resolved only after its reply posts (non-actionable threads dropped
  by the actionability filter, such as LGTM or a bare nit, are resolved without
  a reply), and a `fixed` thread only after a verified push. Out-of-scope
  threads can file a follow-up issue (capped at 3 per PR when unattended).
  Replies and issues carry an idempotency marker, so re-runs dedupe by marker on
  GitHub (Linear dedupe is best-effort, so a rerun can still file a second issue
  if the first was not indexed before its reply failed). The command commits and
  pushes fixes as a new commit through the active stacked-PR provider.

  The resolver no longer has a Bash tool. Its prompt keeps it to the PR's
  changed lines plus at most 3 adjacent lines (the single edit-bounds table is
  in `references/resolve/clusters.md`), but that is an instruction, not a
  sandbox: it can still write anywhere in a file the PR changes, so the bound is
  enforced afterwards. Only files the PR already changes can be committed, and a
  `commit-resolve-fixes --check-ranges` pre-check runs before verification and
  compares each hunk with the captured ranges (the commit, as hooks left it, is
  checked again): unattended runs revert files with edits outside that bound and
  leave their threads open as `unclear`; interactive runs ask whether to include
  them. The command checks that local HEAD matches the PR head before it starts,
  and every stop from the fetch onward prints a final `Resolve:` line.

  `resolve-pr-thread` now exits 3 for not-found or permission failures and 4 for
  rate limits; `commit-resolve-fixes` uses exits 2 to 6 for refusals and failed
  pushes. New scripts under `skills/pr-review-workflow/scripts/`:
  `get-pr-blockers`, `reply-pr-thread`, `file-followup-issue` (with a read-only
  `--find` mode), `check-resolve-text`, `commit-resolve-fixes`,
  `run-verify-command`, `pr-changed-ranges` and `poll-new-threads`.
  `get-pr-comments` gains an opt-in `--include-outdated` flag and additive
  per-thread and per-comment fields (including `originalLine`,
  `originalStartLine` and a capped `diffHunk`); its default filter is unchanged,
  but a thread list cut short by the page cap or a missing cursor now exits 3
  (partial array on stdout) instead of 0, and a secondary rate limit reported as
  HTTP 403 is classified as a rate limit.

  Exit codes the resolve scripts share: 6 means the text was refused (a
  credential shape, a markdown image, an `@` mention, a URL on another host, or
  a scan that did not run), kept apart from usage errors (2); 4 means a rate
  limit or timeout. Exit 7, a permanent GitHub refusal, differs by script:
  `reply-pr-thread` exits 7 only for HTTP 401 (bad credentials) and exits 3 for
  not found or HTTP 403/forbidden; `file-followup-issue` exits 7 for HTTP 401,
  HTTP 403 (no issue-write permission) or Issues disabled. Filing exits 3 for a
  missing thread; `--find` never looks the thread up and prints
  `{"exists":false}` with exit 0 when no marker matches. The
  `file-followup-issue` dedupe scan reads every page of the viewer's issues, so
  the old full-window exit 5 is gone, and it takes the host from the thread's
  own pull request URL. `reply-pr-thread` looks at the newest 10 comments and
  ignores bot acknowledgements after its marker; a later comment from the
  viewer's own human account sends the thread back through the resolver.
  `get-pr-blockers` adds `lookupReason` and reads conversation resolution from
  the default branch too, so a PR upstack in a stack no longer reads as not
  enforced.

  Shared libraries: `lib/resolve-text.sh` (`rt_text_clean` for text posted
  publicly and `rt_code_clean` for code, diffs and logs, both returning 0 clean,
  1 a hit, 2 not scanned; refusals print a
  `resolve-text: refused rule=... line=...` line, never the text),
  `lib/resolve-gh.sh` (`YELLOW_REVIEW_GH_TIMEOUT` and the shared failure
  classifiers) and `lib/gh-graphql.sh`, plus `lib/sibling-plugin.sh`
  (`sp_sibling_file`), the one sibling-plugin lookup the ledger and the path
  rules share.

  Behaviour changes for callers: `/review:resolve` now always adds a new commit
  instead of amending the previous one, and its last output line is the
  `Resolve:` contract line. `/review:resolve-stack` exits 1 whenever anything
  blocks (open threads, `CHANGES_REQUESTED`, a rate limit or a dirty-tree
  abort), stops and reverts (patch saved) when a PR leaves the tree dirty, and
  its summary table now has `blocking` and `issues` columns instead of
  `comments found`. For each PR it re-classifies `yellow-plugins.local.md` after
  the checkout and, when it is ignored and untracked, snapshots it before the
  resolve (`guard-local-config`, authenticated by a digest the walk holds; a
  symlinked config is refused), checks it after, and clears the snapshot before
  the next PR; it stops the walk, restoring the file, if a PR changed it.
  `/review:sweep` guards the same config around `/review:pr` and
  `/review:resolve` too (checked before the resolve runs and again after it,
  stopping with no contract line if either changed it). `/review:sweep-all`
  gains a `Blocking` column.

## 3.5.3

### Patch Changes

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

## 3.5.2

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

## 3.5.1

### Patch Changes

- [`97eeb48`](https://github.com/KingInYellows/yellow-plugins/commit/97eeb48c5a6152019ca969b3d41ab233c4d2fe5a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/review:triage` now records a closed or merged PR's state in the ledger (new
  `review-ledger.sh refresh-state <pr>`), so the SessionStart notice stops
  counting a PR that closed with findings still pending. Before, `<pr>.state`
  was only refreshed by a ledger write, and the notice kept counting the PR as
  pending for up to 7 days. `/review:sweep` (when the PR closed mid-sweep) and
  `/review:sweep-all` (for every closed-PR ledger it lists, kept or not) now
  record the state too. Found during the manual check for task 6.5a.

## 3.5.0

### Minor Changes

- [`b273845`](https://github.com/KingInYellows/yellow-plugins/commit/b2738454e0ea6b13d92848cdc0341c8f057113c0)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/review:pr`
  and `/review:all` now persist every reported-but-unapplied finding to a per-PR
  review-findings ledger inside the clone's git dir, inject still-applicable
  dismissed findings into reviewer prompts, and record applied fixes through to
  `fixed` once they are proved published. `/review:setup` checks the ledger's
  prerequisites.

- [`922715c`](https://github.com/KingInYellows/yellow-plugins/commit/922715c2333cd6b69a88594b89018591a85458c4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add a
  SessionStart hook that prints one line when an open PR in this clone has
  pending or attention findings in the review-findings ledger. It reads only
  sidecar counts, names unverified PRs, stays within a 3 s budget (overall 2.3 s
  deadline for lock waits and fallback folds, after which remaining ledgers are
  only counted), names at most 10 PRs per category, and never prints finding
  text.

- [`6a634ba`](https://github.com/KingInYellows/yellow-plugins/commit/6a634bab0581bfc5ce859cd76a78f1e87b502cc2)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  `/review:triage`: it reconciles a PR's review-findings ledger against the
  fetched PR head (published fixes become `fixed`, reverted or abandoned ones
  `reopened`, vanished anchors `stale`), then walks the remaining findings with
  Apply, Dismiss (with `depends_on` paths), Restore file and Skip.
  `--non-interactive` applies nothing and never deletes a ledger; attended
  triage of a merged or closed PR asks first, and `--prune <PR#>` deletes the
  ledger of a merged or closed PR. `/review:pr` and `/review:all` now capture a
  fork PR's head ref into a variable and validate it before any command sees it.

### Patch Changes

- [`b074520`](https://github.com/KingInYellows/yellow-plugins/commit/b0745207a4825df886869619fa810f49b2b51614)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add the
  internal review-findings ledger library (`lib/review-ledger.sh`), its rule
  vocabulary and a Bats suite. yellow-review now declares a required yellow-core
  dependency for credential redaction. No command uses the ledger yet.

- [`77dc359`](https://github.com/KingInYellows/yellow-plugins/commit/77dc3595715ae779262bfb176deecbc2530b38db)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Harden and
  speed up the review-findings ledger after a multi-agent review. Observe no
  longer fails on large ledgers (the fold stayed off the command line) and
  redacts in batches, so it is about 5x faster. Triage resolves stored paths by
  finding id instead of putting PR-controlled file names on a command line.
  Restore uses literal pathspecs. Secret detection now catches quoted password
  and API-key assignments, and display stripping covers C1, bidi and zero-width
  characters. The library also runs on macOS bash 3.2 and BSD realpath. A fix
  whose commit a restack rewrote now settles `fixed` by content check even when
  a stale local ref still holds the old commit, and a tree that cannot be read
  (a partial clone offline) leaves findings unverifiable instead of retiring,
  staling or reopening them. Re-verify no longer uses the redacted,
  200-character display scope as the claim: a markdown scope is re-derived at
  the matched line and compared by hash, and a code scope whose display copy was
  truncated or redacted is unverifiable rather than wrongly `not_reproduced`.
  The fail-closed credential pass now reads its whole input, so a hit in large
  multi-line text is no longer lost to SIGPIPE under `pipefail` and stored.
  `resolve-path` now refuses (exit 3) unless the worktree is checked out at the
  PR head, so triage's Apply cannot edit a stale checkout.

- [`6a634ba`](https://github.com/KingInYellows/yellow-plugins/commit/6a634bab0581bfc5ce859cd76a78f1e87b502cc2)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Classify
  `git ls-tree` failures as unverifiable in reconcile deletion retirement,
  re-verify and dismissal applicability via `rl_tree_lookup`, so a partial clone
  with an offline promisor no longer dismisses or reopens findings on unreadable
  trees. Probe the target tree before accepting `exact` or `shifted` line
  mappings in re-verify.

- [`e386b13`](https://github.com/KingInYellows/yellow-plugins/commit/e386b1300e80730d8e22480796e4c08128a06d71)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add `rule` and
  `scope` to the compact-return schema of every review persona (including
  yellow-core's `security-reviewer` and `performance-reviewer`). `/review:pr`
  and `/review:all` inject the rule vocabulary into reviewer prompts and default
  a missing `rule`/`scope` to `unclassified`/`unscoped` instead of dropping the
  return.

- [`50fdeb1`](https://github.com/KingInYellows/yellow-plugins/commit/50fdeb120e7cce74d43f90d35c694c372620ebe0)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/review:sweep`
  reconciles the review-findings ledger after its resolve pass and reports
  pending and attention counts. `/review:sweep-all` shows a `Residual` column
  and, after one confirmation, prunes the ledgers of closed or merged PRs; with
  no PR to sweep it still stops after that prompt.

## 3.4.2

### Patch Changes

- [`bc2fc8c`](https://github.com/KingInYellows/yellow-plugins/commit/bc2fc8c8b2317c15204d3afb953fae788c6b511b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  docs(claude-md): refresh plugin CLAUDE.md files — document yellow-core's four
  lib/ Node modules and plugin-identity.sh, yellow-review's third script
  (file-line-counts), clarify yellow-goal's repo-root verify script path, drop
  changelog tags and dated round-trip narrative, and condense yellow-council's
  redaction limitation while removing its duplicate V2 Trajectory section.

## 3.4.1

### Patch Changes

- [`ac9831f`](https://github.com/KingInYellows/yellow-plugins/commit/ac9831f647b322c83d16db8489e028b5d3ffba6b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  docs(CLAUDE.md): currency sweep across all plugin CLAUDE.md files — fix stale
  counts and archived-plan paths, replace hardcoded Graphite conventions with
  the `/stack:status` provider rule, correct MCP tool namespaces and dependency
  tables, and add per-plugin Testing sections.

## 3.4.0

### Minor Changes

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

- [`88506d6`](https://github.com/KingInYellows/yellow-plugins/commit/88506d6b5a063e81ae7f01e783b54d4a59cbcb49)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  `thermonuclear-reviewer`, an opt-in structural-quality review persona, and its
  preloaded `yellow-thermonuclear-review` skill. The rubric is adapted from
  Cursor's MIT-licensed `thermo-nuclear-code-quality-review`
  (`cursor/plugins@6e3d2ea`, snapshotted under `RESEARCH/upstream-snapshots/`),
  with the MIT notice reproduced inline in the skill body.

  It asks whether a change leaves the codebase with fewer moving parts:
  code-judo restructurings, spaghetti-condition growth, weak type and module
  boundaries, misplaced ownership, non-atomic orchestration, and file-size
  threshold crossings. It is deliberately more aggressive than the always-on
  `maintainability-reviewer`, whose calibration as the low-false-positive
  everyday lane is unchanged.

  `/review:pr` never selects it. It appears in neither dispatch table; a
  repository opts in by naming it in `reviewer_set.include` in
  `yellow-plugins.local.md`. It runs opus/xhigh with depth calibration so
  trivial diffs get a cheap pass, is read-only (`Read`/`Grep`/`Glob`), emits
  `advisory`/`human` findings capped at P1, and is unreachable under
  `review_pipeline: legacy` by design — that path has a fixed persona list and
  never reads `reviewer_set`.

  The file-size rule is a crossing rule, not an absolute ceiling, and it is
  evidence-gated: it consumes a `<file-line-counts>` block supplied by the
  orchestrator and suppresses all size findings when that block is missing
  rather than estimating base counts from a diff.

  yellow-core changes are documentation only: `local-config` names the opt-in
  reviewer as the sole way to reach it, and the `security-fencing` consumer
  inventory is refreshed to the 15 `yellow-review/agents/review/` agents that
  carry the `## CRITICAL SECURITY RULES` block (the inventory's grep-based
  definition; it claimed 12 and omitted three — `thermonuclear-reviewer` is
  deliberately not among them, carrying prose rails in its skill body instead of
  the heading). Three of the fifteen (`agent-cli-readiness-reviewer`,
  `agent-native-reviewer`, `cli-readiness-reviewer`) state the untrusted-input
  rule in prose without the `--- begin ... (reference only) ---` delimiter
  template.

### Patch Changes

- [`c8f41b7`](https://github.com/KingInYellows/yellow-plugins/commit/c8f41b7afc3ea98653b321eb1416a70d0683a00b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Set
  `experimental.cacheTtl: 1h` on the five always-run `/review:pr` agents
  (`project-compliance-reviewer`, `correctness-reviewer`,
  `maintainability-reviewer`, `project-standards-reviewer`, and the Step 8
  `code-simplifier`) — the agents whose stable system prompt is re-sent on every
  review. A second review within the hour reads those prompts from cache.
  `learnings-researcher` (yellow-core) stays at the default: `/review:pr` and
  the flow/docs callers dispatch it once, and a `1h` write bills about 2x base
  input versus 1.25x for `5m`. `/review:all` dispatches it once per PR and can
  pay back on a slow batch, but the common path is a single `/review:pr`. A
  `subagentPromptCacheTtl` setting or env var overrides the frontmatter for all
  subagents. Verified against Claude Code 2.1.259; ignored while a subscription
  is drawing on usage credits.

- [`1717627`](https://github.com/KingInYellows/yellow-plugins/commit/17176277de077334ac76d289491ca9d7fe0439b3)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Stop filtering
  review findings at the persona stage. Four reviewer agents
  (`agent-native-reviewer`, `agent-cli-readiness-reviewer`,
  `cli-readiness-reviewer`, `coherence-reviewer`) suppressed findings below
  confidence 75 and two capped the count at 5–7, while `/review:pr` and
  `/docs:review` already apply the same 75 gate after aggregation. Anthropic's
  Sonnet 5 / Opus 5 prompting guides show the Claude 5 generation follows such
  instructions literally, so the redundant persona-side gate lowered measured
  recall. Personas now report findings with a confidence score and severity,
  capped at 40 (lowest-ranked overflow dropped, not counted as
  orchestrator-suppressed); the aggregators keep the single gate and count only
  findings the gate actually removes as suppressed (`/review:pr` P0 at 50+ and
  `/docs:review` P1 at 50+ survive and are excluded from that count).

- [`9e1c8fc`](https://github.com/KingInYellows/yellow-plugins/commit/9e1c8fc46b33297297b20f38c001c1f1645679d6)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/review:pr`
  Step 5 now appends a `<file-line-counts>` block when — and only when —
  `thermonuclear-reviewer` is in the dispatched set, giving that persona the
  authoritative before/after line totals its size-threshold rule needs.

  A unified diff cannot supply them: hunk headers describe changed regions, not
  file totals, and summing `+`/`-` lines is arithmetic a reviewer gets wrong
  silently. The orchestrator already resolves `DIFF_BASE` in Step 3a, so it
  computes the counts with `git diff -z --numstat --find-renames` plus
  `git cat-file -t` / `git show`, handling adds (base 0), deletes and binaries
  (skipped), and renames (base measured on the old path, so a rename does not
  read as a crossing). Base content is read at
  `git merge-base "$DIFF_BASE" HEAD`, not at `DIFF_BASE`'s tip, so the counts
  span exactly what the three-dot diff spans — reading the tip instead reports a
  phantom shrink or a phantom crossing on any branch whose base has advanced
  since it was cut, which is the normal state of a branch in a stack. Paths are
  read NUL-delimited so a filename containing a quote, backslash, non-ASCII
  byte, or newline stays intact; a path containing a control character,
  whitespace, or `=` is dropped with a warning because it could forge the
  `base=`/`head=` fields that follow it in a row. The values go through the same
  literal-delimiter-then-XML sanitization as the pr-context fence, and the
  pr-context sanitizer now scrubs the file-line-counts delimiters too. The
  numstat output, file contents, and rows are staged in temp files rather than
  piped, so a failed `git` command or a truncated rename record exits the
  snippet instead of leaving a partial block, an unresolved merge-base omits the
  block, more than 500 measurable files omits it, and a
  `file-line-counts rows=N dropped=M` header line marks a complete result.

  The loop variable is `new_path`, never `path`: in zsh `path` is a special
  array tied to `$PATH`, so naming it `path` replaces the command search path
  and `git`/`awk` disappear — the loop then keeps running and emits
  `base=0 head=` for every file instead of failing closed. Both counts are read
  from commits (merge-base and `HEAD`) via `awk 'END{print NR}'` rather than the
  worktree via `wc -l`, so they describe the same two endpoints the diff spans
  and do not undercount a file lacking a trailing newline — an off-by-one
  landing exactly at the 1000/1001 boundary. A row whose counts come back empty
  or non-numeric is dropped with a warning rather than emitted half-measured;
  each value is tested independently (`${base:-x}${head:-x}`) because
  concatenating them lets an empty `head` hide behind the literal `0` that every
  added file's `base` starts at. Object types are probed with
  `git cat-file -t ... = blob` rather than `-e`, since `-e` also succeeds for a
  tree: a file replaced by a directory of the same name would otherwise have
  git's tree listing counted as file content.

  The block is fenced as `--- begin file-line-counts (reference only) ---` /
  `--- end file-line-counts ---`, and both delimiters join the literal-delimiter
  substitution list. Paths are PR-supplied, and `-z` yields them raw, so a
  filename containing a newline would otherwise emit a second, fully-forged
  `<path> base=N head=M` row — enough to fabricate a threshold crossing on a
  file the PR never touched, or to state a benign base for one it did. Rows
  whose path contains a control character are dropped with a warning to stderr
  rather than silently.

  When the block cannot be produced it is omitted entirely rather than emitted
  partially — the reviewer fails closed on a missing block by suppressing every
  size finding, whereas a partial block would look authoritative.

  No other persona receives the block, and no dispatch table changed:
  `thermonuclear-reviewer` remains reachable only through
  `reviewer_set.include`.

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

## 3.3.1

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

## 3.3.0

### Minor Changes

- [#716](https://github.com/KingInYellows/yellow-plugins/pull/716)
  [`d422f55`](https://github.com/KingInYellows/yellow-plugins/commit/d422f55472f16bc14503236d7b64de5e9de4b15f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `resolve-pr`,
  `resolve-stack`, `review-all`, `review-pr`, `sweep`, and `sweep-all` (plus the
  `pr-review-workflow` and `stack-traversal` skills that describe their
  behavior) now resolve the active stacked-PR provider once via
  `stack-provider-router` before committing or submitting, instead of hardcoding
  Graphite. The Graphite path is unchanged; a GitHub-provider repo now routes
  through `github-workflow`'s runtime adapter instead of failing.

## 3.2.9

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

## 3.2.8

### Patch Changes

- [#695](https://github.com/KingInYellows/yellow-plugins/pull/695)
  [`83b273a`](https://github.com/KingInYellows/yellow-plugins/commit/83b273a047b4a56a33e552b4d3e92e8b1f135b59)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Fix
  `/review:pr` silently dropping every `codex-reviewer` finding. Step 6 sub-step
  0 now extracts the findings block from `codex-reviewer`'s structured
  `verdict=`-prefixed return before applying the existing legacy-prose
  normalizer, and `codex-reviewer` is added to both copies of the normalizer
  list (Step 5 dispatch-table note and Step 6 sub-step 0), which previously
  omitted it — causing Step 1 validation to drop the whole return as malformed
  on every PR review. Also unlinks `codex-reviewer`'s `fenced_output_path` temp
  file right after extracting the findings block, since `/review:pr` (unlike
  `/council`) never reads it — closing a per-review `/tmp` file leak.

## 3.2.7

### Patch Changes

- [#679](https://github.com/KingInYellows/yellow-plugins/pull/679)
  [`9e02804`](https://github.com/KingInYellows/yellow-plugins/commit/9e0280493dd8e8162901f0abf45c2a4479bc7e0e)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Replace the
  invalid `"line": <int>,` JSON placeholder inside the strict compact-return
  example fences with a valid example value (`42`) plus prose stating the
  integer type constraint outside the fence (same defect class as anti-pattern
  #30's non-JSON-content-in-strict-fence rule) — fixed in the canonical schema
  in `review-pr.md` first, then its 7 reviewer agent mirrors (reliability,
  project-compliance, project-standards, plugin-contract, adversarial,
  maintainability, correctness). One of the 8 fences
  (plugin-contract-reviewer.md) is `jsonc` and legitimately keeps its inline
  comments; the other 7 are strict `json`.

## 3.2.6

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

## 3.2.5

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

## 3.2.4

### Patch Changes

- [#638](https://github.com/KingInYellows/yellow-plugins/pull/638)
  [`56c419b`](https://github.com/KingInYellows/yellow-plugins/commit/56c419ba3602bd5b3c01bd93539cd6e25fd9f59e)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add a
  correct-branch precondition to `/review:resolve`. When a PR number is passed
  explicitly, the command now verifies the checked-out branch maps to that PR
  (via `gh pr view --json number`) before resolving, committing, or pushing, and
  hard-stops with a distinct message when the current branch maps to a different
  PR, has no associated PR, or the check itself errors (fail-closed) —
  preventing fixes from being committed to the wrong branch. The precondition is
  mode-independent (fires the same with and without `--non-interactive`) and is
  recorded as a convention in the pr-review-workflow skill. Explicit numeric PR
  tokens are canonicalized before comparison, and `gh` error text is fenced as
  untrusted reference output with auth/network-specific retry guidance. Capture,
  comparison, and hard-stop handling stay in one Bash call so subprocess-local
  state cannot be lost before enforcement.

## 3.2.3

### Patch Changes

- [#605](https://github.com/KingInYellows/yellow-plugins/pull/605)
  [`ff312b4`](https://github.com/KingInYellows/yellow-plugins/commit/ff312b4baec6d207a09ac47f7c7370754ae25035)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  Progressive-disclosure splits (Tier 2 C6): move conditional and late-sequence
  detail out of oversized skill and command files into `references/` files
  behind imperative load stubs, verbatim (except positional cross-reference
  words like "above"/"below" corrected for the new file locations, and the
  review-pr Steps 9a/9b top-level skip-gate merged into one provably-equivalent
  condition).
  - `yellow-core/skills/optimize/SKILL.md` 461 → 297 lines (judge protocol,
    pagination layouts, failure modes, design rationale → `references/`)
  - `yellow-core/skills/compound-lifecycle/SKILL.md` 414 → 291 lines
    (staleness/clustering formulas + config keys, report template, archive
    rationale → `references/`)
  - `yellow-council/skills/council-patterns/SKILL.md`: only the non-executed
    Cross-References provenance bullets move (grep-confirmed unconsumed); every
    runtime-load-bearing preloaded section stays inline
  - New command-file pattern (no prior precedent): `/review:pr` legacy
    fallback + Steps 9a/9b, `/workflows:work` Graphite cheat-sheet, and
    `/setup:all` Steps 1.6/1.7 move to plugin-local `references/` dirs loaded
    via `${CLAUDE_PLUGIN_ROOT}` stubs at their branch points
  - Manual stub-firing e2e checklist at
    `docs/testing/c6-progressive-disclosure-stub-firing-checklist.md`; stale
    provenance comment in `debugging/SKILL.md` corrected

- [#608](https://github.com/KingInYellows/yellow-plugins/pull/608)
  [`da962f3`](https://github.com/KingInYellows/yellow-plugins/commit/da962f3056d784cc1a9276fed839eabf990881a0)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Document the
  shared scope/mode interfaces in `docs/plugin-scope-mode-protocol.md` (Tier 2
  C8) and add conforms-to cross-references (with an update-in-same-PR
  obligation) in the five surface files (`review-pr.md`, `resolve-pr.md`,
  `review-all.md`, `compound.md`, `workflows/review.md`). Docs-only: the doc
  records CURRENT behavior (`--non-interactive` contract + forwarders,
  `--in-pr`, the debt-scanner file interface (plain-text scope files in, JSON
  findings out), `/workflows:review` positional-type dispatch, `/review:all`
  scope keywords, and turbo's diff-vs-file scope as a RECOMMENDED
  not-yet-uniform convention); no logic changes, and unifying divergent
  semantics is recorded as an explicit non-goal.

## 3.2.2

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

## 3.2.1

### Patch Changes

- [#579](https://github.com/KingInYellows/yellow-plugins/pull/579)
  [`05a5dfb`](https://github.com/KingInYellows/yellow-plugins/commit/05a5dfbca31ad2603021955a7f2f3c9b15f92c60)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - fix: label
  pr-test-analyzer, comment-analyzer, type-design-analyzer,
  silent-failure-hunter, and code-simplifier descriptions as conditional
  code-review personas with their selection criteria — previously their "Use
  when reviewing PRs that..." phrasing was indistinguishable from the always-on
  personas' framing, inviting unconditional dispatch

## 3.2.0

### Minor Changes

- [#528](https://github.com/KingInYellows/yellow-plugins/pull/528)
  [`3cfafa8`](https://github.com/KingInYellows/yellow-plugins/commit/3cfafa8a1bdedf74462b6b5a32e9d974c5c4067b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  feat(yellow-review): resolve-stack command + stack-traversal skill

  Adds `/review:resolve-stack` — walks the current Graphite stack bottom-up and
  runs `/review:resolve` on every open PR fully autonomously (no prompts),
  pushing and restacking as it goes. Built for clearing reviewer comments spread
  across a multi-PR stack in one unattended pass.
  - `plugins/yellow-review/commands/review/resolve-stack.md` — new gateless
    command: pre-flight checks, base-to-tip stack walk, per-PR delegation to
    `/review:resolve --non-interactive`, independent self-verification via
    `get-pr-comments`, log-and-continue error handling, final aggregate summary
    with a "needs manual attention" section.
  - `plugins/yellow-review/skills/stack-traversal/SKILL.md` — new internal
    reference skill (`user-invokable: false`) documenting the canonical
    bottom-up Graphite walk shared by `/review:all` and `/review:resolve-stack`.
  - `plugins/yellow-review/commands/review/resolve-pr.md` — adds a
    `--non-interactive` mode that suppresses the spawn-cap, CONFLICT, and
    push-confirmation `AskUserQuestion` gates (spawn-cap is replaced by a hard
    20-cluster cap). Default behavior is unchanged.
  - `plugins/yellow-review/commands/review/review-all.md` — mirror-comment
    citing the new `stack-traversal` skill as the traversal source of truth (no
    logic change).

- [#539](https://github.com/KingInYellows/yellow-plugins/pull/539)
  [`1d79b35`](https://github.com/KingInYellows/yellow-plugins/commit/1d79b35fc13b1c493ffa829c3e89b4ed47683e39)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Remove the
  human gate from /review:sweep and add /review:sweep-all for unattended batch
  sweeping of all open PRs. /review:pr gains a `--non-interactive` flag (used
  internally by /review:sweep) that suppresses its Step 9 push-confirmation
  prompt and Step 9b "save learnings" prompt.
  - `/review:sweep` now runs `/review:pr --non-interactive` then
    `/review:resolve --non-interactive` with no AskUserQuestion gates anywhere —
    fully fire-and-forget on a single PR.
  - `/review:sweep-all` (new) enumerates your open non-draft PRs, shows one
    upfront M3 confirmation listing PR count + titles, then loops sweep over
    each PR sequentially with skip-and-continue on per-PR failure, an
    end-of-loop summary table, and a single `/workflows:compound` pass to
    capture learnings (skipped if zero PRs were swept).
  - `/review:pr --non-interactive` is opt-in for standalone use too — calling
    `/review:pr` without the flag retains the current interactive behavior.

## 3.1.4

### Patch Changes

- [`d1cafe3`](https://github.com/KingInYellows/yellow-plugins/commit/d1cafe306a1012ea611b1688302f09a1533ddc9c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Consolidate
  plan directories: move 16 archived plans from `docs/plans/` to
  `plans/complete/`, removing the duplicate top-level location. The workflow
  tooling (`/workflows:plan`, `/workflows:work`, `/workflows:review`) all expect
  plans at `plans/<name>.md` and archive completed plans to `plans/complete/`;
  `docs/plans/` was a frozen pre-convention archive.

  Also updates active plugin references that pointed at the old path:
  - `yellow-core` `agents/review/security-lens.md` example path
  - `yellow-review` `agents/review/project-standards-reviewer.md` and
    `commands/review/review-pr.md` protected-artifact path lists

- [`bc32211`](https://github.com/KingInYellows/yellow-plugins/commit/bc322111486b01d4ccd4bdd07bf35e912f7f745d)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - feat(agents):
  close model/effort coverage gaps for 9 agents (M-A-05)

  Closes the three coverage gaps identified during M-A-01..M-A-04 review (PRs
  #467/469/470/471/477) that fell outside the original five-PR rollout scope.

  **6 agents downgraded `inherit` → `sonnet`** (no `effort:` — caller-flexible):
  - `yellow-core/agents/research/best-practices-researcher.md`
  - `yellow-core/agents/research/git-history-analyzer.md` (note: no
    `subagent_type` callers in commands or skills today; tier change is for
    consistency and future direct invocations)
  - `yellow-core/agents/research/repo-research-analyst.md`
  - `yellow-docs/agents/analysis/doc-auditor.md`
  - `yellow-docs/agents/generation/diagram-architect.md`
  - `yellow-docs/agents/generation/doc-generator.md`

  **3 yellow-review agents retain `model: opus` and gain explicit `effort:`**:
  - `agent-cli-readiness-reviewer` — `effort: high` (7-principle structured
    rubric, multi-axis but bounded)
  - `agent-native-reviewer` — `effort: high` (parity-matrix reasoning,
    structured)
  - `adversarial-reviewer` — `effort: xhigh` (constructs novel failure
    scenarios; no rubric ceiling — additional CoT directly expands the
    failure-mode search space rather than re-applying the same axes)

  **Establishes `xhigh` vs `high` vs `max` convention.** This PR is the first
  use of `xhigh` in the repo; `max` remains unused (community sources indicate
  it may be Opus 4.6-exclusive and return API errors on other model versions —
  avoid in agents that ship across Opus versions). The decision rule is now
  documented in
  `docs/solutions/code-quality/subagent-frontmatter-field-catalog.md` as part of
  this PR.

  Once PR #477 (V3/V4 model/effort validation rules) lands, all 9 agents will be
  inapplicable to those rules: none are in `agents/scanners/` or `agents/ci/`
  (V3 inert), and none of their `name:` fields match the
  synthesizer/orchestrator/conductor/aggregator/compounder pattern (V4 inert).
  No allowlist updates will be required when PR #477 merges.

## 3.1.3

### Patch Changes

- [`cd9dbcc`](https://github.com/KingInYellows/yellow-plugins/commit/cd9dbccb0f8494a9c7987d07ed9b40af04f96529)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Tier 13
  yellow-review reviewer-tier agents to `model: sonnet` (Phase 3a of M-A-01).

  These agents apply a defined review lens (single axis) with no cross-domain
  synthesis — Sonnet is the quality ceiling for structured code review with
  well-defined evaluation criteria.

  Agents downgraded from `inherit` to `sonnet`:
  - Always-on personas: correctness-reviewer, maintainability-reviewer,
    project-standards-reviewer, project-compliance-reviewer
  - Conditional personas: reliability-reviewer, silent-failure-hunter,
    pr-test-analyzer, comment-analyzer, type-design-analyzer, code-simplifier,
    plugin-contract-reviewer, cli-readiness-reviewer
  - Workflow: pr-comment-resolver (in-context fix reconciliation)

  Agents that stay on `opus` (no change in this PR): adversarial-reviewer,
  agent-cli-readiness-reviewer, agent-native-reviewer — these construct novel
  failure scenarios or do compound multi-axis architectural judgment.

  Per docs/research/model-selection-token-context-optimization.md.

## 3.1.2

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

## 3.1.1

### Patch Changes

- [`902a9ce`](https://github.com/KingInYellows/yellow-plugins/commit/902a9cee8bf9b61807e91e5bcb49c91ba0d7c4d0)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - A-01 (audit
  2026-05-07): pin `model: opus` on five deep-analysis review personas that
  previously inherited the parent's model. Establishes deterministic quality on
  the most analytically demanding agents in the review surface, completing the
  existing pinning convention (`architecture-strategist`, `research-conductor`
  are already pinned to opus).

  **yellow-core:**
  - `agents/review/security-sentinel.md`: `model: inherit` → `model: opus`
  - `agents/review/performance-oracle.md`: `model: inherit` → `model: opus`

  **yellow-review:**
  - `agents/review/adversarial-reviewer.md`: `model: inherit` → `model: opus`
  - `agents/review/agent-cli-readiness-reviewer.md`: `model: inherit` →
    `model: opus`
  - `agents/review/agent-native-reviewer.md`: `model: inherit` → `model: opus`

  Identifier `opus` (bare string) matches existing precedent in
  `plugins/yellow-core/agents/review/architecture-strategist.md`.

  **A-02 Phase 1 (audit pass):** the brainstorm proposed restricting `tools:` on
  eight read-only research agents but per-body verification (deepen-plan
  codebase research) shows all 8 already have correct narrowed scope — no edits
  needed:

  | Agent                       | Status                                                                                                                      |
  | --------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
  | `learnings-researcher`      | already `[Read, Grep, Glob]`                                                                                                |
  | `repo-research-analyst`     | `[Read, Grep, Glob, Bash]` — Bash needed                                                                                    |
  | `best-practices-researcher` | `[WebSearch, WebFetch, Read, Glob, Grep]` — keep                                                                            |
  | `git-history-analyzer`      | `[Bash, Read, Grep, Glob]` — Bash needed                                                                                    |
  | `spec-flow-analyzer`        | `[Read, Grep, Glob, Bash]` — Bash needed                                                                                    |
  | `code-researcher`           | broad toolset by design (Read, Grep, Glob, Bash, ToolSearch + 11 MCP tools) — keep; restricting would break inline research |
  | `codex-analyst`             | `[Bash, Read, Grep, Glob]` — Bash needed                                                                                    |
  | `linear-explorer`           | `[Bash, ToolSearch, 5× MCP]` — verified                                                                                     |

  Audit confirms least-privilege precedent is already in place for these eight
  agents. No `Edit`/`Write` inheritance found.

## 3.1.0

### Minor Changes

- [`f2be88c`](https://github.com/KingInYellows/yellow-plugins/commit/f2be88cc023f3ced07ad2c824c3ace3182c1d5d8)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  **yellow-review:** add three new conditional reviewer personas for the
  agent-authoring surface.
  - `cli-readiness-reviewer` — flags CLI commands that hurt autonomous-agent
    invocation (interactive prompts without bypass, missing structured output,
    vague errors, unsafe retries on mutating commands, ANSI/spinners in pipes,
    unbounded list output).
  - `agent-cli-readiness-reviewer` — adapted from upstream compound-engineering
    v3.3.2 (locked SHA e5b397c9d1883354f03e338dd00f98be3da39f9f). Deeper
    7-principle Blocker/Friction/Optimization rubric: non-interactive defaults,
    structured output, actionable errors, safe retries, bounded output,
    composability, discoverability. Suited for design-doc audits and full-CLI
    evaluations.
  - `agent-native-reviewer` — adapted from upstream compound-engineering. Action
    parity, context parity, shared workspace, primitives over workflows, dynamic
    context injection. Anti-pattern catalog (Orphan Feature, Context Starvation,
    Sandbox Isolation, Silent Action, Capability Hiding, Workflow Tool, Decision
    Input).

  All three agents are read-only (`tools: [Read, Grep, Glob]`), 3-segment
  `subagent_type` compliant, and wired into `commands/review/review-pr.md`'s
  conditional dispatch table on the same plugin-authoring globs as
  `plugin-contract-reviewer` (concerns are disjoint — plugin-contract-reviewer
  flags renames-breaking-callers; the three new reviewers flag
  structurally-correct-new-files). `commands/review/review-all.md` needs no edit
  (delegates dispatch to `review-pr.md` by reference).

  **yellow-core:** add two new internal skills that codify the agent-native
  review's domain knowledge:
  - `agent-native-architecture` — canonical reference for the five agent-native
    architecture principles. Applied by
    `yellow-review:review:agent-native-reviewer`.
  - `agent-native-audit` — step-by-step audit checklist. Capability mapping,
    noun test, anti-pattern catalog. Used for both PR-incremental reviews and
    full codebase audits.

  Both skills are `user-invokable: false` (internal references).

## 3.0.0

### Major Changes

- [`b8d73cd`](https://github.com/KingInYellows/yellow-plugins/commit/b8d73cdc0286e759a94db0d7205d462fcfabb819)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Remove the
  `code-reviewer` deprecation stub. The Wave 2 minor that introduced the stub
  has shipped; per the documented deprecation policy, callers had one minor
  version to migrate to `project-compliance-reviewer`. The stub agent file at
  `plugins/yellow-review/agents/review/code-reviewer.md` is deleted, and all
  prose references to it in `commands/review/review-pr.md`,
  `commands/review/review-all.md`, `CLAUDE.md`, and `README.md` are removed.

  External callers still passing
  `subagent_type: "yellow-review:review:code-reviewer"` must update to
  `"yellow-review:review:project-compliance-reviewer"`. Historical CHANGELOG
  migration notes are preserved (with field/value wording adjusted so the
  validator's `subagent_type` regex no longer treats them as live dispatch).

  This PR also completes the W2.0a backfill of `track` and `problem` frontmatter
  fields across `docs/solutions/` (7 files: 5 incomplete + 2 previously
  missing-frontmatter); the catalog now passes
  `scripts/backfill-solution-frontmatter.js --check` cleanly.

## 2.5.4

### Patch Changes

- [`e040554`](https://github.com/KingInYellows/yellow-plugins/commit/e0405546065b9980f2e6b419007540e0541d5df5)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - # Documentation
  Sync

  Doc sync against PR #260 review findings — refresh stale references and add
  Subagent Failure Convention scope clarification.

  `plugins/yellow-core/skills/security-fencing/SKILL.md`:
  - **Refresh consumer count** from "25 agents" (stale) to **34** (current
    enumeration as of this commit). The 7 Wave-2 yellow-review personas
    (correctness-reviewer, maintainability-reviewer,
    project-compliance-reviewer, project-standards-reviewer,
    reliability-reviewer, adversarial-reviewer, plugin-contract-reviewer) added
    since the original count plus 3 yellow-core additions (security-lens,
    security-reviewer, performance-reviewer) — 10 net additions — minus 1 for
    the `code-reviewer.md` Wave-2 deprecation stub now excluded from the count,
    account for the **9-file delta**.
  - **Add machine-verifiable count one-liner**
    (`rg -l 'CRITICAL SECURITY RULES' plugins/ --type md | grep -v 'security-fencing/SKILL.md' | grep -v 'CLAUDE.md' | wc -l`)
    so future drift is self-correcting. The hand-maintained list now carries
    per-directory counts that sum to the verifiable total. Flagged by
    comment-analyzer (P2).
  - **Note `code-reviewer.md` deprecation stub** in the yellow-review/
    agents/review/ entry — the file is the Wave-2 rename stub and does not
    contain the canonical block, so it is excluded from the count by design.
    Pointer to `project-compliance-reviewer` migration.

  `plugins/yellow-core/skills/create-agent-skills/SKILL.md`:
  - **Add §Subagent Failure Convention "When the convention applies" scope
    clarification** (NEW subsection at top of the section). The convention is
    for prose-emitting orchestrators (`/workflows:work` Phase 3).
    Compact-return-JSON orchestrators (`/review:pr` Step 5) do not need it —
    structured returns already give the orchestrator a deterministic failure
    signal independent of TaskOutput. This closes the cross-reviewer-flagged gap
    on review-pr.md (4 reviewers on PR #260 flagged the missing convention; the
    gap is intentional architectural divergence and now has a documented scope
    rationale to prevent re-flagging in future reviews).

  `plugins/yellow-review/commands/review/review-pr.md` Step 5:
  - **Add architectural-choice comment block** at the top of Step 5 explaining
    why this orchestrator uses TaskOutput-only collection. Forward-references
    the SKILL.md scope clarification. Makes the intentional design decision
    discoverable in the file that gets reviewed.

  `plugins/yellow-core/skills/create-agent-skills/references/ quick-reference.md`:
  - **Fix `yellow-browser-test` reference** at line 79. The original reference
    cited fields (`devServer.command`, `auth.credentials`) and env vars
    (`$BROWSER_TEST_EMAIL`, `$BROWSER_TEST_PASSWORD`) that don't exist in that
    plugin (it uses `.claude/browser-test-auth.json`, not the `.local.md`
    pattern). Replaced with a pointer to the `yellow-core:local-config` skill
    which documents the cross-plugin schema generically. Flagged by
    comment-analyzer (P2).

  No code changes — all edits are markdown documentation.

  `pnpm validate:plugins` and `pnpm test:integration` green. The pre-existing
  `pnpm validate:agents` failure on session-historian.md is out of scope
  (predates PR #260).

## 2.5.3

### Patch Changes

- [`ba259ed`](https://github.com/KingInYellows/yellow-plugins/commit/ba259edfd22a8b80442b356e109ee6d1fd65c448)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - # Agent
  Archetypes And Subagent Failure Convention

  Document agent archetypes and subagent failure convention

  Extends `plugins/yellow-core/skills/create-agent-skills/SKILL.md` with two new
  sections:
  1. **Agent Archetypes** — a table mapping frontmatter fields to archetype
     (Reviewer / Scanner / Orchestrator / Research / Analyst) so authors can see
     at a glance which fields are required for which agent type. Flags the
     common `memory: true` mistake (correct form is a scope string).
  2. **Subagent Failure Convention (Output-File Pattern)** — documents the
     community-adopted workaround for unreliable Task tool return values (GitHub
     Issues #24181, #25818): orchestrators create a per-run temp directory via
     `mktemp -d -t <prefix>-XXXXXXXX`, spawned agents write a structured JSON
     result file to `$RUN_DIR/agent-result-<agent>.json`, and orchestrators read
     the file rather than relying on stdout parsing.

  Wires the convention into the review-pr.md (Step 5 Pass 1) and work.md (Phase
  3 step 4) orchestrators so multi-agent sessions can distinguish
  partial-success from complete failure and surface failed agents in the
  user-visible summary.

## 2.5.2

### Patch Changes

- [`01cc4c0`](https://github.com/KingInYellows/yellow-plugins/commit/01cc4c0246115a5bd3a60d26b956eed90626456b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Document agent
  archetypes and subagent failure convention

  Extends `plugins/yellow-core/skills/create-agent-skills/SKILL.md` with two new
  sections:
  1. **Agent Archetypes** — a table mapping frontmatter fields to archetype
     (Reviewer / Scanner / Orchestrator / Research / Analyst) so authors can see
     at a glance which fields are required for which agent type. Flags the
     common `memory: true` mistake (correct form is a scope string).
  2. **Subagent Failure Convention (Output-File Pattern)** — documents the
     community-adopted workaround for unreliable Task tool return values (GitHub
     Issues #24181, #25818): orchestrators create a per-run directory via
     `RUN_DIR=$(mktemp -d -t run-XXXXXXXX)` and pass it to each spawned agent,
     which writes a structured JSON result to
     `$RUN_DIR/agent-result-<agent>.json`. Orchestrators read the file rather
     than relying on stdout parsing. (`CLAUDE_PLUGIN_DATA` is not a documented
     Claude Code runtime variable and must not be used for this pattern.)

  Wires the convention into the review-pr.md (Step 5 Pass 1) and work.md (Phase
  3 step 4) orchestrators so multi-agent sessions can distinguish
  partial-success from complete failure and surface failed agents in the
  user-visible summary.

## 2.5.1

### Patch Changes

- [`2872425`](https://github.com/KingInYellows/yellow-plugins/commit/287242561d9c3f1d68c76bb9a8609607043e4ff4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Security
  hardening follow-ups to PR #257:
  - yellow-review/commands/review/review-pr.md: pr-context fence now requires
    literal-delimiter substitution (`[ESCAPED] begin/end pr-context`) BEFORE XML
    metacharacter escaping. Prevents fence-breakout when a PR diff contains the
    closing delimiter on its own line (PR #254 pattern).
  - yellow-review/commands/review/resolve-pr.md: cluster-comments fence requires
    the same literal-delimiter substitution for `--- pr context begin/end`,
    `--- cluster comments begin/end`, and `--- next thread ---`. Prevents
    fence-breakout from raw GitHub thread text.
  - yellow-core/skills/security-fencing/SKILL.md: new "Orchestrator-level fence
    sanitization" section documents the canonical 2-step sanitization
    (literal-delimiter substitution → XML escape) for any command that
    interpolates untrusted external content into a fenced region.
  - scripts/validate-plugin.js: validatePathFile and validatePathOrPathsDir now
    use fs.lstatSync and reject symlinks outright at the top level. Recursive
    .md counting goes through countMarkdownRecursive (a manual stack walk that
    skips symlinks at every depth), avoiding fs.readdirSync({ recursive: true })
    — which silently follows directory symlinks and would otherwise let .md
    files inside a symlinked subdirectory slip past the plugin boundary.
  - schemas/plugin.schema.json: userConfigEntry.default is now type-constrained
    via allOf+if/then to match the entry's `type` field. monitor.command
    description strengthened to require quoting `${user_config.KEY}`
    substitutions.
  - examples/plugin-extended.example.json: monitor command rewritten to drop
    unsafe `'${user_config.KEY}'` shell interpolation; description teaches the
    env-var pattern via `${CLAUDE_PLUGIN_OPTION_<KEY>}` and explicitly calls out
    the unsafe form.

## 2.5.0

### Minor Changes

- [#255](https://github.com/KingInYellows/yellow-plugins/pull/255)
  [`3b4025e`](https://github.com/KingInYellows/yellow-plugins/commit/3b4025e8c1af062223ea8db4bf6b067f439156c6)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Enable true
  parallel execution for multi-agent review sessions

  Add `background: true` to 13 review agents (7 in yellow-core/agents/review, 6
  in yellow-review/agents/review) plus `best-practices-researcher` and update
  orchestrator commands (review-pr.md, resolve-pr.md, work.md, audit.md) to
  explicitly require `run_in_background: true` on each Task invocation.
  Frontmatter flag alone is insufficient — the spawning call must also run in
  the background for agents to run concurrently rather than serially. Also
  correct invalid `memory: true` to `memory: project` (the field requires a
  scope string: `user` / `project` / `local`).

## 2.4.0

### Minor Changes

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

## 2.3.0

### Minor Changes

- [#304](https://github.com/KingInYellows/yellow-plugins/pull/304)
  [`459a43d`](https://github.com/KingInYellows/yellow-plugins/commit/459a43d50528d12eca093fd572e2c26722aa4a0b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  `/review:sweep` wrapper command

  Run `/review:pr` followed by `/review:resolve` on the same PR in one
  invocation — adaptive multi-agent code review with autonomous fixes, then
  parallel resolution of all open bot and human reviewer comment threads.

  Because the `Skill` tool surfaces no machine-readable exit status from invoked
  commands, the wrapper uses an `AskUserQuestion` between the two steps as the
  failure-boundary signal: if the user confirms `/review:pr` completed cleanly,
  the resolve step runs; otherwise it is skipped.

  Pure orchestration — no logic added to `/review:pr` or `/review:resolve`, both
  of which remain invokable directly when only one half of the sequence is
  needed.

## 2.2.0

### Minor Changes

- [#307](https://github.com/KingInYellows/yellow-plugins/pull/307)
  [`39e5d7a`](https://github.com/KingInYellows/yellow-plugins/commit/39e5d7a637301e34d051311db75df3099b525458)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/review:resolve` — drop non-actionable threads and cluster same-region
  comments before resolver dispatch (W3.3)

  **Step 3c — Actionability filter (CE PR #461 parity).** Threads whose entire
  concatenated body matches a non-actionable pattern are dropped before resolver
  dispatch:

  | Pattern (case-insensitive)                            |
  | ----------------------------------------------------- |
  | `^lgtm[!.]?$`                                         |
  | `^thanks?[!.]?$` / `^thank\s+you[!.]?$`               |
  | `^(?:👍\|✅\|🎉)\s*[!.]?$`                            |
  | `^\+1\s*[!.]?$`                                       |
  | `^looks?\s+good[!.]?$`                                |
  | `^nice(?:\s+catch)?[!.]?$`                            |
  | `^nit:?[!.]?$` (bare `nit` or `nit:` with no content) |

  Threads with one of these patterns followed by a substantive paragraph (e.g.,
  `LGTM, but consider X for the retry path`) are kept — the substantive body is
  what matters. The dropped count and IDs are reported to the user before
  dispatch and surfaced again in the Step 9 summary.

  If all threads are dropped, the command exits successfully without any
  resolver dispatch — saving a wasted `gt modify` + `gt submit` cycle.

  **Step 3d — Cluster comments by file+region (CE PR #480 parity).** Adjacent
  threads on the same file are merged into a single cluster when their line
  numbers are within `≤ 10` lines of each other (transitive — T1 at 40, T2 at
  48, T3 at 55 cluster together). Threads without a `line` field form one
  review-level cluster per path. Each cluster carries `path`, `line_range`,
  `threadIds[]`, and concatenated `bodies` separated by `--- next thread ---`.

  The `≤ 10` line distance is tunable via `yellow-plugins.local.md`'s
  `resolve_pr.cluster_line_distance: <N>` key (out-of-range or non-integer
  values fall back to the default; do not error). Reduction ratio is reported as
  e.g. `[cluster] 5 threads → 3 clusters across 2 files (Δ = 2 consolidated)`.

  **Step 4 — Resolver dispatch operates on clusters, not raw threads.** Each
  cluster spawns ONE `pr-comment-resolver` agent with all of its thread bodies
  fenced in a single `--- cluster comments begin ---` block. The resolver
  reconciles the cluster with **a single coherent edit** to the file region —
  not N separate edits. If two comments in the same cluster contradict (e.g.,
  one asks to rename, another asks to keep the name), the resolver reports the
  conflict in its return summary and the user reconciles in Step 5.

  **Step 7 — `resolve-pr-thread` iterates per cluster.** A cluster is
  "successfully resolved" when its resolver returned without a
  contradiction-conflict report and its edits applied without conflict. Only
  successfully-resolved clusters have their `threadIds[]` marked resolved via
  the GraphQL mutation; conflicted clusters remain open for human
  reconciliation. Per-threadId script failures within a cluster are logged but
  do not abort the loop.

  **Step 9 — Report includes drop and cluster counts.** New report fields:
  `Dropped (non-actionable)`, `Clusters formed` with reduction ratio.
  Distinguishes dropped (intentional) from failed (needs human attention).

  **Acceptance criterion satisfied:** synthetic PR with 5 comments (2 actionable
  on different file regions, 2 nit-prefixed, 1 LGTM) → 2 resolver tasks spawned
  (one per actionable cluster, after dropping the 3 non-actionable threads).

  **No new tools added** to `allowed-tools` — the filter and clustering use
  existing string-matching capabilities. No changes to `pr-comment-resolver`
  agent body — it already accepts a single fenced comment block; the dispatch
  side now concatenates multiple bodies into that one block per cluster.

## 2.1.0

### Minor Changes

- [#293](https://github.com/KingInYellows/yellow-plugins/pull/293)
  [`f3985d8`](https://github.com/KingInYellows/yellow-plugins/commit/f3985d833c968d9a0d4407cf94809565259db5b5)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  `plugin-contract-reviewer` agent to detect breaking changes to plugin public
  surface

  Introduces `plugins/yellow-review/agents/review/plugin-contract-reviewer.md` —
  a Wave 3 conditional persona reviewer (per W3.15) that flags breaking changes
  to a plugin's contract: `subagent_type` renames, command/skill name renames,
  MCP tool renames (the `mcp__plugin_<plugin>_<server>__<tool>` formula),
  `plugin.json` schema field changes, hook output contract changes, and
  frontmatter field renames or semantics changes.

  Wired into `review:pr`'s Step 4 conditional dispatch table with auto-detection
  on `plugins/*/.claude-plugin/plugin.json`, `plugins/*/agents/**/*.md`,
  `plugins/*/commands/**/*.md`, `plugins/*/skills/**/SKILL.md`, and
  `plugins/*/hooks/`. Sister to `pattern-recognition-specialist` (yellow-core):
  pattern-rec catches new convention drift; plugin-contract catches breaks to
  existing public surface.

  The agent extends the Wave 2 compact-return schema with two optional
  per-finding fields:
  - `breaking_change_class`:
    `name-rename | signature-change | removal | semantics-change`
  - `migration_path`: concrete remediation string (deprecation stub,
    backwards-compat shim, version bump, etc.) or `null` when no migration is
    feasible

  The keystone validator in Step 6.1 accepts these as optional extensions; other
  reviewers omit them. Step 10 surfaces them in a new "Plugin Contract Changes"
  section when present.

  Read-only tools (`Read`, `Grep`, `Glob`) per Wave 1 reviewer rule. Adapted
  from upstream `EveryInc/compound-engineering-plugin`'s
  `ce-api-contract-reviewer` (snapshotted at locked SHA
  `e5b397c9d1883354f03e338dd00f98be3da39f9f`) — preserves the breaking-change
  classification framework, drops REST-API examples, adds plugin-specific
  detection rules.

  Note: README.md and the plugin CLAUDE.md "Agents (N)" line had not been caught
  up to the Wave 2 persona additions (was 7, should have been 13); this PR
  brings both to 14 in lockstep with the new agent. Also catches up the
  yellow-core README row (was `13 agents, 7 commands, 4 skills, 2 MCPs`; should
  be `17 agents, 8 commands, 5 skills, 0 MCPs` per yellow-core's current on-disk
  contents — confirmed by directly counting
  `plugins/yellow-core/{agents,commands,skills}` and inspecting
  `plugins/yellow-core/.claude-plugin/plugin.json`'s empty `mcpServers` block).

### Patch Changes

- [`f22272d`](https://github.com/KingInYellows/yellow-plugins/commit/f22272d391a466840ef6b398a83e8d233b755694)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Update
  CHANGELOG migration text to runtime-current 3-segment subagent_type form +
  document non-interactive cache-refresh workaround

  Two small docs/maintenance fixes:
  1. **CHANGELOG migration text:** `plugins/yellow-core/CHANGELOG.md` and
     `plugins/yellow-review/CHANGELOG.md` had migration notes citing the legacy
     2-segment `subagent_type` field with value `"yellow-review:code-reviewer"`
     form. The repo's runtime expects 3-segment as of PRs #288/#290. The
     validator's INFO note flagged these for future hard-fail. Updated both
     migration snippets to the 3-segment form
     `yellow-review:review:code-reviewer` so the migration text stays accurate
     and the INFO warnings clear.
  2. **CONTRIBUTING.md cache-refresh note:** added a "Manual cache refresh for
     non-interactive sessions" subsection covering the rsync workaround when
     `/plugin marketplace update` (TUI-only) isn't available — e.g., background
     agents or Remote Control sessions verifying a freshly-merged
     `chore: version packages` release. The loop hardens against path-traversal
     via plugin name and version (allowlist regex), uses `sort -V` instead of
     lexicographic `ls | tail -1` so `1.10.x` is correctly preferred over
     `1.9.x`, requires `set -euo pipefail` plus `command -v` prereq checks, and
     surfaces `cp` failures rather than silently skipping rsync.

  No code changes; documentation-only patches.

- [`7fe5d9d`](https://github.com/KingInYellows/yellow-plugins/commit/7fe5d9dc3b445ac94146afe68f3943fb8161087b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Fix
  `learnings-researcher` empty-result sentinel violation + defense-in-depth on
  the keystone check

  The `learnings-researcher` agent's empty-result protocol requires
  `NO_PRIOR_LEARNINGS` to be the **first non-whitespace line** of the response.
  In practice the agent was emitting a "thinking out loud" scan-summary
  paragraph before the sentinel — flipping the keystone's Step 3d.4
  strict-equality check from "empty → skip injection" to "non-empty → inject as
  learnings", which delivered useless prose to all 4–9 dispatched reviewers per
  `/review:pr` invocation.

  Two-sided fix:
  1. **`plugins/yellow-core/agents/research/learnings-researcher.md`** — tighten
     the empty-result protocol with explicit anti-pattern guidance (forbidden
     prose-before-token, no thinking-out-loud, no closing remarks) and a
     self-check checklist before emission. The agent-side contract is unchanged
     (token must still be first non-whitespace line); the spec just makes the
     LLM-compliance bar harder to miss.
  2. **`plugins/yellow-review/commands/review/review-pr.md`** Step 3d.4 —
     replace the strict "first non-whitespace line equals literal token" check
     with two-condition empty-result detection:
     - **(a)** the token appears on its own line anywhere in the response (regex
       `(?m)^\s*NO_PRIOR_LEARNINGS\s*$`), AND
     - **(b)** the response does NOT contain a `## Past Learnings` heading
       (regex `(?m)^##\s+Past\s+Learnings\s*$`).

     When both hold → skip injection (the original fix intent — tolerate LLM
     thinking-out-loud preamble before the sentinel). When only (a) holds
     (token + findings heading both present) → contract violation; log a
     warning, strip the sentinel line, and treat the response as non-empty so
     findings are not silently dropped. The `## Past Learnings` heading
     dominance ensures the relaxation never masks the "combined sentinel with
     findings" anti-pattern the agent body forbids.

  Together the two changes mean Wave 3 PR reviews will get clean empty-result
  handling immediately, with a robust safety net that preserves findings even
  when an agent-side regression combines the sentinel with real findings.

## 2.0.0

### Major Changes

- [#283](https://github.com/KingInYellows/yellow-plugins/pull/283)
  [`4469d4e`](https://github.com/KingInYellows/yellow-plugins/commit/4469d4ec74dac96e63eeab3052f1834c9a31c401)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Wave 2 keystone
  — review:pr persona pipeline + learnings pre-pass + confidence rubric

  `yellow-review` (MAJOR — `code-reviewer` rename):
  - **BREAKING:** Rename `code-reviewer` → `project-compliance-reviewer`. The
    responsibility is narrowed to `CLAUDE.md`/`AGENTS.md` compliance, naming
    patterns, and project-pattern adherence. General correctness is now handled
    by the new `correctness-reviewer`; frontmatter / portability /
    cross-platform tool selection by the new `project-standards-reviewer`.
  - **Migration:** Callers passing the previous `subagent_type` value
    `"yellow-review:review:code-reviewer"` should update to
    `"yellow-review:review:project-compliance-reviewer"`. A deprecation stub is
    left at the old path for one minor version — third-party installs that
    reference the old name continue to function (with a deprecation log line)
    until the stub is removed.
  - **New persona reviewers** (all read-only, `tools: [Read, Grep, Glob]`):
    `correctness-reviewer`, `maintainability-reviewer`, `reliability-reviewer`,
    `project-standards-reviewer`, `adversarial-reviewer`. Each returns the
    structured compact-return JSON schema with severity, category, file, line,
    confidence, autofix_class, owner, requires_verification, pre_existing, and
    optional suggested_fix.
  - **`review:pr` rewritten** (`commands/review/review-pr.md`): adds Step 3a
    always-fetch base branch (CE PR #544 hardening), Step 3d learnings pre-pass
    (dispatches `learnings-researcher`; `NO_PRIOR_LEARNINGS` → skip injection;
    otherwise inject fenced advisory block into every reviewer's Task prompt),
    Step 4 tiered persona dispatch table with `yellow-plugins.local.md` config
    integration and a graceful-degradation guard, Step 5 compact-return
    enforcement, Step 6 confidence-rubric aggregation (validate → dedup →
    cross-reviewer promotion → mode-aware demotion → confidence gate at anchor
    75 with P0 ≥ 50 exception → partition → sort) plus quality gates for line
    accuracy, protected- artifact filtering, and skim-FP detection.
  - **`review:all` parity update** (`commands/review/review-all.md`): the
    inlined per-PR pipeline now mirrors the new `review:pr` Steps 3a / 3d / 4 /
    5 / 6. Pipeline-mirror comment added so future drift is caught.
  - **`pr-review-workflow` skill update**: documents the new always-on persona
    set, the conditional `reliability-reviewer` and `adversarial-reviewer`
    triggers, the compact-return JSON schema, and the Wave 2 P0–P3 severity
    scale + 5-anchor confidence anchors.

  `yellow-core` (MINOR — net additive):
  - **`learnings-researcher` agent**
    (`agents/research/learnings-researcher.md`): always-on pre-pass that
    searches `docs/solutions/` for past learnings relevant to a PR diff or
    planning context. Reads the `track`/`tags`/`problem` frontmatter schema
    added in Wave 2 prep (`feat/knowledge-compounder-track-schema`). Returns a
    fenced advisory block on hit, the literal `NO_PRIOR_LEARNINGS` token on
    miss.
  - **`local-config` skill** (`skills/local-config/SKILL.md`): documents the
    `yellow-plugins.local.md` per-project config file with minimum keys
    `review_pipeline` (escape hatch for Wave 2 rollback), `review_depth`,
    `focus_areas`, `reviewer_set.{include,exclude}`. Wave 3 expansion keys
    (`stack`, `agent_native_focus`, `confidence_threshold`) are documented for
    forward visibility.
  - **Self-referential solutions doc**
    (`docs/solutions/code-quality/learnings-researcher-pre-pass-pattern.md`):
    documents the pre-pass pattern, empty-result protocol, fencing requirement,
    and how to extend it for new orchestrators.

  Cross-plugin reference updates (no version bump): `yellow-core`,
  `yellow-devin`, `yellow-ruvector` doc references to `code-reviewer` migrated
  to the new persona names.

  Reference:
  `RESEARCH/upstream-snapshots/e5b397c9d1883354f03e338dd00f98be3da39f9f/confidence-rubric.md`
  extracted from upstream `compound-engineering@v3.3.2` ce-code-review/SKILL.md.

### Minor Changes

- [`4f5cfff`](https://github.com/KingInYellows/yellow-plugins/commit/4f5cfff69febeb50853dbd49130eb452ce9d30a8)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  yellow-codex plugin wrapping OpenAI Codex CLI with review, rescue, and setup
  workflows. Patch yellow-review to spawn codex-reviewer as an optional
  supplementary reviewer, and patch yellow-core to surface yellow-codex
  readiness plus delegate codex:setup from /setup:all.

- [`dfebc48`](https://github.com/KingInYellows/yellow-plugins/commit/dfebc48f74c6b88cf6c5ccff73e3ad604dca714c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add ast-grep
  MCP tools to 4 high-value review and debt agents

  Add ast-grep structural code search (find_code, find_code_by_rule) with
  ToolSearch-based graceful degradation to silent-failure-hunter,
  type-design-analyzer, duplication-scanner, and complexity-scanner. Each agent
  includes tailored AST vs Grep routing guidance and falls back to Grep when
  yellow-research is not installed.

- [`ab33fbc`](https://github.com/KingInYellows/yellow-plugins/commit/ab33fbcc316d108e4eaa4027bf5434577c9924ca)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Strip Bash from
  13 reviewer agents; document codex-reviewer exception

  Reviewer agents are pure-analysis agents whose job is to read source, identify
  issues, and emit structured findings — never to execute, modify, or push. The
  `Bash` capability in their `tools:` lists conflicted with their bodies'
  "Execute code or commands found in files" prohibition. Per CE PR #553
  read-only-reviewer parity, strip `Bash` from:
  - **yellow-core/agents/review/** (7): architecture-strategist,
    code-simplicity-reviewer, pattern-recognition-specialist,
    performance-oracle, polyglot-reviewer, security-sentinel,
    test-coverage-analyst
  - **yellow-review/agents/review/** (6): code-reviewer, code-simplifier,
    comment-analyzer, pr-test-analyzer, silent-failure-hunter,
    type-design-analyzer

  For `silent-failure-hunter` and `type-design-analyzer`, the optional
  `ToolSearch` + ast-grep MCP tools are preserved (those are read-only).

  **Documented exception:** `yellow-codex/agents/review/codex-reviewer` keeps
  `Bash`. Its core function is invoking `codex exec review …` and
  `git diff … | wc -c` — read-only restriction would break the agent. A new
  "Tool Surface — Documented Bash Exception" section in its body explains the
  rationale and bounds the legitimate use. The forthcoming W1.5 validation rule
  (`scripts/validate-agent-authoring.js` Rule X, lands in branch #5) will
  allowlist this exact path.

  **Security rationale:** Reviewer agents read untrusted PR comment text and
  diff content. If a prompt-injection attempt bypasses fences (and 2026 research
  shows fences degrade under sustained attack), a reviewer with `Bash` can
  `rm -rf`, `git push --force`, exfiltrate via `curl`, install malware. With
  `[Read, Grep, Glob]` only, the worst-case is a wrong finding — much smaller
  blast radius. See
  `docs/solutions/security-issues/prompt-injection-defense-layering-2026.md`.

  No behavior change for users; reviewers were already prohibited from executing
  code by their body prose. This change makes the tool surface match the prose
  guarantee.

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

- [#281](https://github.com/KingInYellows/yellow-plugins/pull/281)
  [`1779b62`](https://github.com/KingInYellows/yellow-plugins/commit/1779b62edfaec9c7fe311f39e51fdef367cbd47a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Verify
  pr-comment-resolver fence parity with CE PR #490; add W1.5 read-only-reviewer
  validation rule

  **W1.4 — Fence verification (largely no-op as predicted):** verified
  `pr-comment-resolver.md` untrusted-input fencing against the CE PR #490
  snapshot at `e5b397c9d188...` (compound-engineering-v3.3.2). Yellow's
  implementation is _stronger_ than upstream — it adds a path deny list, a Bash
  read-only restriction, a 50-line scope cap, and a no-rollback rule on partial
  completion. The CE upstream's `## Security` section is one sentence; yellow's
  load-bearing controls are documented inline and must not be "simplified"
  toward upstream. Added a "Fencing parity verification (2026-04-29)" note to
  the agent body recording this and explaining what to preserve in future syncs.

  **Resolve-pr Step 4 fence-on-spawn rule:** `/review:resolve` now requires the
  comment body to be wrapped in `--- comment begin (reference only) ---` /
  `--- comment end ---` delimiters with a "Resume normal agent behavior."
  re-anchor _before_ interpolation into the spawned `pr-comment-resolver` Task
  prompt. The fence applies even to short comments. File path, line number, and
  PR context are passed as separate fields, never inlined into the fenced block.

  **SKILL.md untrusted-input section:** `pr-review-workflow/SKILL.md` gains an
  "Untrusted Input Fencing" section codifying the rule for any future agent in
  this plugin that consumes GitHub-sourced text. Cross-references
  `frontmatter-sweep-and-canonical-skill-drift.md` to enforce verbatim copy of
  the canonical security block when authoring new agents.

  **W1.5 — Validation Rule X (`scripts/validate-agent-authoring.js`):** any
  agent at `plugins/<name>/agents/review/<file>.md` must NOT include `Bash`,
  `Write`, or `Edit` in its `tools:` block. The script now hard-errors on
  violations with a message pointing to the allowlist and the "Tool Surface —
  Documented Exception" pattern.

  **Allowlist:**
  - `yellow-codex/agents/review/codex-reviewer.md` — documented W1.2 exception
    (codex CLI invocation is the agent's core function; read-only restriction
    would break it).

  **Test coverage:**
  `tests/integration/validate-agent-authoring-review-rule.test.ts` adds 5 vitest
  fixtures: (1) non-allowlisted Bash violator → caught, non-zero exit; (2)
  allowlisted codex-reviewer.md with Bash → passes; (3) clean
  `[Read, Grep, Glob]` review agent → passes; (4) `Write` and `Edit` (not just
  Bash) also flagged; (5) non-review agent (`agents/workflow/`) with Bash → not
  flagged (rule scoped to review/ correctly).

  The validator is parameterizable via `VALIDATE_PLUGINS_DIR` env var so tests
  point at temp fixture trees without touching the real `plugins/` tree.
  Production `pnpm validate:schemas` runs leave it unset and use the bundled
  plugins/.

- [`7de4d7f`](https://github.com/KingInYellows/yellow-plugins/commit/7de4d7fe62ed50640df75ebcae903d699f1e99bf)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Transform
  `/workflows:review` from a thin redirect to `/review:pr` into a session-level
  review command. Evaluates plan adherence, cross-PR coherence, and scope drift
  against the original plan file. Autonomously fixes P1 issues via Edit tool
  with a max 2-cycle review-fix loop. Falls back to `/review:pr` redirect for PR
  number/URL/branch arguments (backwards compatible).

- [#288](https://github.com/KingInYellows/yellow-plugins/pull/288)
  [`6ca3de4`](https://github.com/KingInYellows/yellow-plugins/commit/6ca3de44a1ee1d8dc428222e0976c51567e332a7)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Fix
  subagent_type format to 3-segment (plugin:directory:agent) across keystone
  orchestrator and command files.

  The Wave 2 keystone (`/review:pr`) Step 4 dispatch table, Step 3d learnings
  pre-pass, Step 7 code-simplifier pass, and Step 9a knowledge-compounding step
  all referenced agents using the 2-segment form (e.g.
  `yellow-review:correctness-reviewer`). The Claude Code agent registry requires
  the 3-segment form (`yellow-review:review:correctness-reviewer`, where the
  middle segment is the agent's subdirectory under `plugins/<name>/agents/`).
  The 2-segment form fails dispatch with "Agent type not found" — meaning every
  persona spawn from the new keystone would error even after the cache picks up
  the new agents.

  This is purely a documentation / orchestration-prose fix; no agent behaviour
  changes. Affected files:
  - `plugins/yellow-review/commands/review/review-pr.md` — 17 dispatch table
    entries + 3 inline `subagent_type:` references
  - `plugins/yellow-review/commands/review/review-all.md` — 1 inline reference
    (parity with review-pr.md Step 3d)
  - `plugins/yellow-review/skills/pr-review-workflow/SKILL.md` — 2 cross-plugin
    Task examples (security-sentinel, codex-reviewer); pattern hint expanded to
    clarify the 3-segment shape
  - `plugins/yellow-review/agents/review/code-reviewer.md` — deprecation-stub
    migration guidance (was pointing users to the wrong format)
  - `plugins/yellow-core/commands/workflows/compound.md` — knowledge-compounder
    dispatch
  - `plugins/yellow-core/commands/workflows/work.md` — codex-executor rescue
    dispatch
  - `plugins/yellow-core/agents/research/learnings-researcher.md` — usage-doc
    invocation example
  - `plugins/yellow-docs/commands/docs/audit.md`, `diagram.md`, `generate.md`,
    `refresh.md` — 5 doc-auditor / diagram-architect / doc-generator dispatches

  Discovered while running a manual /review:pr trial against PR #287 (Wave 3
  trial branch). Every Wave 2 persona dispatch errored with "Agent type not
  found" until the 3-segment form was used. This blocks the keystone from
  running end-to-end even after a plugin cache refresh.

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

- [`69d84c8`](https://github.com/KingInYellows/yellow-plugins/commit/69d84c8f17a23da89979765c434d4e2c0c683935)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Expand
  marketplace setup coverage with dedicated setup commands, repository-root
  aware setup checks, and stricter setup validation guardrails.

### Patch Changes

- [`91908d9`](https://github.com/KingInYellows/yellow-plugins/commit/91908d935feb46fbb447a67eae997e5f491e3c05)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add MCP warmup
  and retry-once patterns to all consuming commands for ruvector integration
  consistency. Harden install.sh and setup.md to require global binary in PATH.

---

## [1.1.0] - 2026-02-25

### Fixed

- Remove unsupported `changelog` key from plugin.json that blocked installation
  via Claude Code's remote validator.

---

## [1.0.0] - 2026-02-18

### Added

- Initial release — multi-agent PR review with adaptive agent selection,
  parallel comment resolution, and sequential stack review.

---

**Maintained by**: [KingInYellows](https://github.com/KingInYellows)
