# yellow-review component reference

Full per-component detail moved out of `CLAUDE.md` so that file stays short.
`CLAUDE.md` keeps the conventions and one-line catalogs; look here for exact
flags, exit codes, trust-boundary rules and library behavior.

## Components

### Commands (9)

- `/review:setup` — Validate GitHub, jq, yellow-core and the review-ledger
  prerequisites (flock, realpath, git 2.31+, optional universal-ctags) before
  reviewing PRs; the Graphite CLI is reported but needed only with gt-workflow
- `/review:pr` — Adaptive multi-agent review of a single PR with automatic fix
  application (P0/P1 `safe_auto`, plus up to 5 `review-fixer`-owned P2
  `safe_auto` at anchor 100); persists every reported-but-unapplied finding to
  the review-findings ledger. Accepts `--non-interactive` to suppress its Step 9
  push-confirmation prompt and its Step 9b "save learnings" prompt (used by
  `/review:sweep`)
- `/review:resolve` — Parallel resolution of unresolved PR review threads
  (outdated included) via GraphQL. Every attempted thread ends with a
  disposition — `fixed`, `addressed`, `oos` (follow-up issue), or
  `disagree`/`unclear` (reply, left open as blocking) — per
  `references/resolve/dispositions.md`. Threads skipped by the cluster cap or
  the interactive first-10 choice stay open and count as blocking. Every stop
  after the PR number is known (Steps 2a-2c included) ends with the `Resolve:`
  contract line; usage errors before it print only their error. Accepts
  `--non-interactive` to suppress its spawn-cap, CONFLICT, issue-filing,
  verify-command, and push-confirmation gates (used by `/review:resolve-stack`
  and `/review:sweep`). After a push, Step 8 keeps polling and re-passing while
  reviewers post new threads, until the bot is quiet, a pass does not push, a
  re-pass sees only P2-or-lower threads, a fix does not hold, or
  `resolve_pr.repass_max_passes` (default 5) is reached; Step 9 prints a
  `Repass:` line before the `Resolve:` line and records the threads it saw for
  `pr-review-delta check`
- `/review:resolve-stack` — Walk the enabled provider's stack bottom-up and run
  `/review:resolve --non-interactive` on every open PR fully autonomously (no
  prompts), pushing and restacking as it goes. It ends the walk, and exits 1, on
  a dirty tree or a changed ignored `yellow-plugins.local.md` after a PR, a rate
  limit, or a PR whose output has no valid `Resolve:` contract line
  (`no contract`); the summary table has a `blocking` column. Its last line,
  `ResolveStack: blocking=<n> ratelimited=<0|1> aborted=<0|1> not_attempted=<n> exit=<0|1>`,
  tells a parent agent a rate limit, blocking threads and a dirty-tree abort
  apart; a run without it failed
- `/review:all` — Sequential review of multiple PRs (stack, all open, or single
  PR)
- `/review:sweep` — Wrapper that runs `/review:pr --non-interactive` then
  `/review:resolve --non-interactive` on the same PR with no gates in between —
  fully unattended — then `/review:triage --non-interactive` (reconcile only), a
  Ledger line and a `Merge:` row (not ready while P0-P2 ledger findings are
  pending) in its summary. Before `/review:pr` it snapshots
  `yellow-plugins.local.md` whenever this work tree does not track it (ignored
  or unignored, present or absent), so a config created or edited during the run
  is restored whatever ignore rule hides it. It judges the PR head first
  (`head-ignore-probe`, read through `gh api` at `headRefOid`): a config tracked
  here but ignored on the PR head, an existing untracked unignored file there,
  or a head whose rules the probe cannot judge for that PR (its exit 4) stops
  before the checkout with a `Sweep: skipped (...)` line; a probe exit 3 (rate
  limit, network, auth, a 403, this clone's own attributes) stops with no skip
  line. After `/review:pr` it requires the checked-out branch to contain the
  judged `headRefOid` (`Sweep: skipped (head-mismatch)` otherwise)
- `/review:sweep-all` — Run `/review:sweep` on every open non-draft PR you
  authored sequentially, with one upfront confirmation, skip-and-continue per
  PR, end-of-loop summary (with `Blocking` and `Residual` pending/attention
  columns, and a `Not merge-ready` line from the ledger's `merge_blocking`).
  Each PR stages its learnings for the compound-staging drain; there is no
  end-of-loop compounding pass. A rate limit, an unreadable PR state, a dirty
  tree, a changed local config (`Sweep: aborted (local-config-changed)`,
  reported as `aborted=1`) or a missing `Resolve:` contract line ends the batch
  and exits 1; the last line is a `SweepAll:` outcome line with the same fields
  as `ResolveStack:` (a run without it failed); a PR-specific stop
  (`Sweep: skipped`) is skipped and the batch continues. It lists the ledgers of
  PRs missing from an all-authors open-PR query and deletes them via
  `/review:triage --prune` only after the confirmation (a prune-only prompt when
  there is nothing to sweep); it skips pruning when that query fails or may be
  truncated
- `/review:triage` — Own the review-findings ledger's lifecycle for one PR:
  `reconcile` against the fetched head, then attended Apply / Dismiss (with
  `depends_on`) / Restore file / Skip. `--non-interactive` applies nothing and
  never prunes, even for a PR that closed mid-run (used by `/review:sweep`);
  attended triage of a closed PR asks before pruning. `rl prune` — via
  `--prune <PR#>` (used by `/review:sweep-all`) or that confirmed prompt — is
  the only ledger deletion path. After `export-yield` the first writer to
  confirm a reopen starts new counts and retains the full finding history. Tool
  failures preserve the ledger. Only a user-typed
  `--prune <PR#> --discard-yield` can delete it without counts when the records
  are unreadable
- `/review:merge-ready` — Read-only merge gate for one PR via
  `check-merge-ready`: unresolved threads (outdated included),
  `CHANGES_REQUESTED` reviewers, a missing required review, CI rollup, draft,
  conflicts and pending P0-P2 ledger findings block; conversation-resolution
  enforcement is reported. Ends with a `MergeReady:` contract line; an unread
  source is `unknown`, never `ready`. Writes nothing to GitHub and adds no
  ledger records; the ledger is read only from a checkout of the same repository
  whose PR has ledger files

### Agents (21)

**Review** — parallel code analysis specialists (report findings, do NOT edit):

- `project-compliance-reviewer` — CLAUDE.md/AGENTS.md compliance, naming,
  project-pattern adherence (always selected)
- `correctness-reviewer` — Logic errors, edge cases, state bugs, error
  propagation (always selected)
- `maintainability-reviewer` — Premature abstraction, dead code, coupling,
  naming (always selected)
- `reliability-reviewer` — Production reliability: error handling, retries,
  timeouts, cascades (selected when diff touches I/O/async)
- `project-standards-reviewer` — Frontmatter, references, cross-platform
  portability (always selected; complements `project-compliance-reviewer`)
- `adversarial-reviewer` — Constructed failure scenarios across boundaries
  (selected for diffs >200 lines or trust boundaries)
- `plugin-contract-reviewer` — Breaking changes to plugin public surface
  (subagent_type renames, command/skill/MCP-tool renames, manifest field
  changes, hook contract changes); selected when diff touches
  `plugins/*/.claude-plugin/plugin.json`, `plugins/*/agents/**/*.md`,
  `plugins/*/commands/**/*.md`, `plugins/*/skills/**/SKILL.md`, or
  `plugins/*/hooks/` (a `plugin.json` whose only changed line is `"version"`
  does not count, for this persona or the other plugin-surface ones). Sister to
  `pattern-recognition-specialist` (yellow-core) — pattern-rec catches new
  convention drift, plugin-contract catches breaks to existing surface.
- `cli-readiness-reviewer` — Conditional persona that reviews CLI command
  surface for autonomous-agent invocability (interactive prompts without bypass,
  missing structured output, vague errors, unsafe retries, ANSI in pipes).
  Selected on the same plugin-authoring globs as `plugin-contract-reviewer`;
  concerns are disjoint.
- `agent-cli-readiness-reviewer` — Conditional persona using a 7-principle
  Blocker/Friction/Optimization rubric for CLI agent-readiness (non-interactive
  defaults, structured output, actionable errors, safe retries, bounded output,
  composability, discoverability). Adapted from upstream CE v3.3.2; deeper than
  `cli-readiness-reviewer` for design-doc audits and full-CLI evaluations.
- `agent-native-reviewer` — Conditional persona reviewing agent-native parity:
  every UI action has an agent tool equivalent, agents see the same data users
  see, shared workspace, primitives over workflows, dynamic context injection.
  Adapted from upstream CE v3.3.2.
- `previous-comments-reviewer` — Conditional persona, eligible when the PR
  already has reviews or comments; reviewer filters or a failed context fetch
  can keep it out. Checks that earlier feedback was addressed, threads marked
  resolved included.
- `thermonuclear-reviewer` — **Opt-in only, never auto-selected.** Strict
  structural-quality lane: code-judo restructurings, spaghetti-condition growth,
  weak type/module boundaries, misplaced ownership, evidence-gated file-size
  threshold crossings. Enable by naming it in `reviewer_set.include` in
  `yellow-plugins.local.md`; it appears in neither dispatch table. Runs
  opus/xhigh, so it is not free. Preloads the `yellow-thermonuclear-review`
  skill, adapted from Cursor's MIT-licensed
  `thermo-nuclear-code-quality-review`. Unreachable under
  `review_pipeline: legacy`, which has its own fixed persona list and never
  reads `reviewer_set`.
- `pr-test-analyzer` — Test coverage and behavioral completeness
- `comment-analyzer` — Comment accuracy and rot detection
- `code-simplifier` — Simplification preserving functionality (runs as final
  pass)
- `type-design-analyzer` — Type design, encapsulation, invariants
- `silent-failure-hunter` — Silent failure and error handling analysis
- `test-value-reviewer` — Tests that protect nothing (false-confidence,
  implementation-coupled, duplicate, test-only seams). Dispatched only by
  `/flow:work`'s simplify pass; `/review:pr` never selects it. Adapted from CE
  `b405537`.
- `comment-reviewer` — Comments to delete or reshape away, code files only.
  Dispatched only by `/flow:work`'s simplify pass; `/review:pr` never selects
  it. Adapted from CE `b405537`.

**Workflow** — orchestration helpers:

- `pr-comment-resolver` — Implements one fix per cluster of review comments
  (spawned in parallel) and proposes a per-thread disposition; it has no Bash
  tool, and the orchestrator validates and writes everything to GitHub
- `review-gate-verifier` — One verdict (confirmed, refuted, unverifiable) on one
  finding for the `review-gate` workflow's Vote phase, with a `file:line`
  citation. Read, Grep and Glob only, because it reads untrusted PR content;
  `model: opus`, which P2/P3 voters override to `sonnet`

### Skills (3)

- `pr-review-workflow` — Internal reference for adaptive selection, output
  format, error handling, and stack integration (not user-invocable)
- `stack-traversal` — Internal reference for the bottom-up
  stack-traversal procedure shared by `/review:all` and `/review:resolve-stack`
  (not user-invocable)
- `yellow-thermonuclear-review` — Portable structural-quality rubric preloaded
  by `thermonuclear-reviewer`; carries its own report-only safety rails and
  inline MIT attribution so the rules survive on hosts with no tool restriction
  (not user-invocable)

### Scripts (28)

- `get-pr-comments [--include-outdated] <owner/repo> <pr>` — Fetch unresolved PR
  review threads via GitHub GraphQL API (non-outdated only unless the flag is
  set), with thread permissions, comment author type and a per-thread
  `commentsTruncated` flag (a truncated thread is never resolved); exits 3
  (partial array on stdout) when the thread list is truncated (page cap, missing
  cursor or the 270 s fetch deadline)
- `get-pr-blockers <owner/repo> <pr>` — Report CHANGES_REQUESTED reviews,
  `reviewDecision`, whether conversation resolution is enforced (read from the
  base branch and the default branch), and `lookupReason` when a lookup failed
- `check-merge-ready <owner/repo> <pr>` — The `/review:merge-ready` gate: runs
  `get-pr-comments --include-outdated` and `get-pr-blockers` in parallel with
  one GraphQL read of the PR state and head-commit status-check rollup, then
  `review-ledger.sh summary`; prints one JSON report (verdict, `blockers`,
  `unknowns`, per-source detail) and exits 0 ready, 1 blocked, 3 unknown, 2
  usage. Worst case about 370 s (the callers' Bash timeout is 420000 ms). Unless
  `review_approval_gate` is `off`, it also reads the PR's reviews, its files
  (files API, old paths of renames included) and `.github/review-risk.json` at
  the default branch tip (contents API), pipes the paths with their line counts
  into `classify-risk --policy-file <tmp> --stdin --numstat` (so the size rule
  applies), and reports an `approval` object: tier, required humans (0 or 1;
  null when the tier is unknown), a listed human's approval of the head SHA (an
  approving review on it, or adding the `merge-approved` label by hand, not
  through a GitHub App, as the latest addition of that label, in a later second
  than the head arrived (the same second is `approval_stale`): the newest entry
  of the head branch's repository activity, which must lead to the head, else
  `head_time_unknown`; a head that moved by the final re-read leaves the
  approval unknown, and is the unknown `head` in the verdict under `advisory`
  too), the high-tier cross-lineage review on the head, and
  `missing` tokens, which block only under `enforce`
- `pr-base-remote <pr-url>` — prints the configured remote whose fetch URL names
  the PR's base repository (`origin` tried first, host, owner and repo compared
  case-insensitively), else `https://<host>/<owner>/<repo>.git`. The risk-tier
  blocks in `/review:pr` Step 3a2 and `/review:resolve` Step 9 fetch the base
  branch and the default branch (the policy) from it, and `/review:resolve` also
  fetches `refs/pull/<n>/head` when the head is missing locally, because
  `origin` is the fork in a fork checkout. Local git only, no network; exit 2 on
  a URL that is not `https://<host>/<owner>/<repo>/pull/<n>`
- `classify-risk [--policy-ref <ref> | --policy-file <file>] <base-ref> <head-ref>`
  (or `--stdin [--numstat] [<base-ref>]` with paths, or
  `<added>\t<deleted>\t<path>` numstat rows, one per line on stdin) — Review
  risk tier of a change. Each file takes the tier of the first rule in
  `.github/review-risk.json` whose glob matches it (a `*` crosses `/`), else
  `default_tier`; the change takes its highest file tier, and a low change over
  `low_max_lines` becomes medium. Plain `--stdin` has no line counts, so the
  size rule is off; `--numstat` turns it on, and a malformed row makes the size
  unknown, which lifts a low change to medium. The policy is read at
  `--policy-ref` (the default branch in `/review:pr`) or the base ref, all globs
  are matched in one jq pass, the policy file and any `REVIEW.md` are always
  high, a path with any character outside `A-Z a-z 0-9 . _ / @ + -` (spaces,
  commas, quotes and every name git would quote) is high, and an invalid or
  unreadable policy makes everything high. Stdin is newline-delimited, so a
  caller reading names from the GitHub API replaces control characters first
  (the script header has the jq filter). Paths are repository-root relative.
  Needs `jq` and `git`; no network calls. Design:
  `plans/risk-tiered-review-pipeline.md` at the repository root
- `sync-blocking-comment [--reasons <file>] [--risk <file>] <owner/repo> <pr> <resolution>`
  — `/review:resolve` Step 9: where conversation resolution is not enforced,
  keep one sticky PR comment (marker line, edited in place) listing the
  unresolved threads with links and the run's status for each; no reviewer
  prose, logins in backticks. `--risk` takes `classify-risk` output and adds a
  tier line. Worst case about 370 s (contract "Blocking-threads comment")
- `reply-pr-thread <PRRT_id> <disposition> <body-file>` — Reply to a thread with
  an idempotency marker (skips when our latest recent comment has a marker for
  the thread, any disposition, and only bot comments follow it). Which prior
  markers a new reply may supersede is the Recovery rule in
  `references/resolve/dispositions.md`; an `oos` → `fixed`/`addressed` reply
  names the GitHub follow-up (`Follow-up #N is no longer needed.`, found via
  `file-followup-issue --find` when the old reply lacks it) but never closes it,
  and a Linear follow-up is not named. One rate-limit retry and a per-call `gh`
  timeout apply, enforced when `timeout(1)` or `gtimeout(1)` is installed
  (without either `gh` runs unbounded, so unattended calls can hang; see
  `references/resolve/dispositions.md`)
- `apply-thread-actions [--issue-cap <n>] <owner/repo> <pr> <plan.jsonl> <results.jsonl>`
  — Run `/review:resolve` Step 7 for one PR from a JSONL plan: per thread
  `file-followup-issue`, `reply-pr-thread`, `handback-pr-thread` (CodeRabbit
  threads, best effort), `resolve-pr-thread` with the contract's fallbacks, one
  result row per thread. Exit 4 stops every write and marks the rest
  `not-attempted`; exit 5 means the 540 s `YELLOW_REVIEW_APPLY_BUDGET` ran out
  and a re-run with the same files resumes (contract "Batch apply")
- `handback-pr-thread <PRRT_id>` — Reply `@coderabbitai resolve` in a thread
  CodeRabbit opened, once, so CodeRabbit marks it resolved itself; skips other
  threads (contract "CodeRabbit hand-back"). Exit codes as `reply-pr-thread`,
  without 6
- `resolve-pr-thread <PRRT_id>` — Resolve a single review thread via GitHub
  GraphQL mutation; exit 3 (`reason=permission|not-found`) and 4 (rate limit, or
  a timed-out `gh` call, which may have changed state; same for
  `reply-pr-thread`, whose re-run skips via its pre-check) are distinct from
  exit 1
- `file-followup-issue <owner/repo> <pr> <PRRT_id> <title-file> <body-file>` —
  File (or find) the follow-up issue for an out-of-scope thread, deduped by a
  viewer-authored marker; `--find <owner/repo> <PRRT_id>` only looks, never
  files. The issue gate asks per candidate when interactive; unattended runs
  file at most 3 per PR per run (`/review:resolve` Step 5; see
  `references/resolve/dispositions.md`)
- `check-resolve-text <file>...` — Refuse resolver-written text that looks like
  a credential, or has an image, an `@` mention or a foreign URL (for text
  posted outside the resolve scripts); exits 6
- `pr-changed-ranges <pr>` — The PR's changed files and new-side line ranges
  from the files API (`/review:resolve` resolver envelope); `--stack <pr>`
  prints the same rows for the stack below and including the PR (compare API,
  default branch to head) for the `addressed` check
- `check-addressed-evidence --ranges-from <f> [--stack-ranges-from <f>] [--modified-from <f>] <proposals.jsonl>`
  — Judge each `addressed` proposal's `path:line` evidence (`/review:resolve`
  Step 5); one JSON verdict line per thread, with a fixed reason when refused
- `read-resolve-config` — The `/review:resolve` config snapshot: every
  `resolve_pr.*` key validated with defaults, plus whether git tracks
  `yellow-plugins.local.md`, as one JSON object
- `poll-new-threads --wait <s> [--fixed-anchors <file>] ...` — Step 8 re-pass
  poll for threads not yet seen this run; always fetches at least once and ends
  with per-new-thread counts (`p1`, `p2plus` from a Bot comment's P0-P3 badge,
  no badge counting as P1, and `same_anchor` for a new thread on a line this run
  fixed)
- `pr-review-delta check <owner/repo> <pr>... | record <owner/repo> <pr> <ids-file> <head-sha>`
  — Zero-token change check: `check` prints `state=new|unchanged|unknown|closed`
  per PR against the thread IDs `/review:resolve` Step 9 last recorded under the
  git common dir (a failure or truncated list is `unknown`, never `unchanged`;
  exit 4 on a rate limit); `record` validates and writes that set atomically
- `commit-resolve-fixes` — Stage the resolver files, add a new commit, submit
  through the provider, verify the remote head; never pushes itself. Refuses
  paths outside the PR, deny-listed paths, credential-shaped added lines and
  (`--unattended`) runner files; every provider call is a registry operation
  (`commitOrAmend`, `submitStack`, `rebaseUpstack`, `abortConflict`); exits 2, 3
  and 4 are refusals and 5 and 6 keep the local commit
- `run-verify-command` — Run `resolve_pr.verify_command` under a timeout; on
  failure save a patch, revert the files and report the tree state
  (`--ignored-since <marker-file>` is required for every run, attended or not,
  and refuses when a gitignored file is newer than the marker, except
  regular-file tool state (`.ruvector/coedit.json`,
  `.ruvector/coedit-sessions/`, `.ruvector/intelligence.json` (named in a stderr
  `Note:` line when it changed), `node_modules/.vite/vitest/results.json`, and
  the empty `.ruvector/.coedit.lock*/.owner` files of co-edit locks);
  `--unattended` also skips runner files; `--revert-only` reverts the listed
  files; `--revert-dirty` reverts every change in the tree and takes no file
  list; `--revert-denied` reverts only trusted-config dirty paths
  (`rp_trusted_config`, a subset of the deny list), takes no file list, and
  needs `--ignored-since <marker-file>` (refusing on a changed gitignored
  trusted-config file) or `--no-ignored-guard`, and with `--dry-run` lists those
  paths (`pending`) and a `snapshot` digest without reverting, so an interactive
  `/review:resolve` can ask first and then revert with `--expect-snapshot`,
  which refuses when the files, link hits or special-file hits changed since the
  preview; a tracked trusted-config symlink whose target was written since the
  marker (or, with `--no-ignored-guard`, resolves outside the worktree, onto a
  directory, onto anything but a tracked regular file with a plain `H` tag, or
  onto a target git lists as modified unless that target is itself
  trusted-config) is reported with `deniedClean: false` (a clean link is left
  alone; a redirected or replaced one is restored and its HEAD target judged the
  same way), and a verify run refuses on one; a tracked symlink with an ordinary
  name that resolves to a directory outside the worktree is checked the same way
  for trusted-config descendants (`cfg -> /elsewhere`, then a write to
  `cfg/.claude/settings.json`): it counts when such a file is newer than the
  marker (nested links followed, a loop or find error counts) or, with
  `--no-ignored-guard`, when one exists, and the walk counts after 50000
  entries; `--check-ignored --ignored-since <marker-file>` runs only the
  gitignored-file guard, for a resolve with no verify command;
  `--mark-hooks --ignored-since <marker-file>` writes the effective git hooks
  directory and the git config files that exist into a fresh marker, so the
  guard refuses when the directory changes or one of those files is deleted.
  `/review:resolve-stack` and `/review:sweep-all` run it after a dirty resolve
  only when every dirty path is owned by the run (a PR file or trusted-config
  path); otherwise they run `--revert-denied --no-ignored-guard`, which reverts
  only the trusted-config paths and leaves unrecognized changes in place, so the
  tree can stay dirty and the walk stops
  (`references/review-resolve-stack/dirty-tree-cleanup.md`); every revert flag
  rejects `--timeout`, `--command-file`, `--trusted` and `--unattended`, and
  only one mode flag may be given). In `--revert-only` and `--revert-dirty` a
  FIFO, socket or device is never opened: it is renamed aside in its own
  directory (`.yellow-review-hold-*/node`) so the recovery patch records the
  tracked deletion, then renamed back. The hold path is recorded before that
  rename. If the ledger write fails, the file is put back when it can and
  nothing is reverted; if it cannot, stderr names the remaining path. If the
  rename back fails, the parent retries; if the entry is still held, `reason`
  names that path and does not say the tree was untouched. It is unlinked only
  after both snapshots succeed. An `rm` that cannot unlink one special file is
  recorded and the revert continues, so one already removed is still restored.
  Checkout does not open a special file that is still present. `--revert-denied`
  leaves a special file in place and reports `deniedClean: false`. The verify
  gate: interactive runs ask first, unattended runs need
  `verify_unattended: true` and an untracked config

`commit-resolve-fixes` and `run-verify-command` refuse a `git`, `gh`, or `jq`
whose canonical file is inside the worktree, and they exec only the absolute
path outside it. `commit-resolve-fixes` also refuses a `gt`, `node` or `awk`
whose canonical file is inside the worktree, including a symlink outside the
worktree that points at one, and drops empty or relative `PATH` entries before
that check. Every other program either script, git or a git child (`ssh`,
`git-credential-*`, `gpg`, pagers, `git-remote-*`) looks up by bare name is not
refused: both scripts call `yr_adopt_path` before parsing arguments and run on
`yr_safe_path`'s result. It drops a `PATH` directory inside the worktree and any
directory (a symlinked `PATH` entry is followed into its real children) that
holds a symlink, whatever its name, dangling or not, whose canonical target (a
file or a directory) is inside the worktree, and any existing directory it
cannot list (execute-only), so the name resolves to a file outside the worktree
or not at all. It also drops a directory with an executable script whose `#!`
interpreter (or `env` operand) canonicalizes inside the worktree, such as a
console script of a venv kept in the repository, and `commit-resolve-fixes` and
`run-verify-command` refuse a `git`, `gh`, `jq`, `gt`, `node` or `awk` that is
such a script. There is no name list to extend. The screen runs no `PATH` tool:
it uses `find`, `awk`, GNU `realpath -m`, `sed` and `sort` from fixed system
directories, in a handful of batched calls for all directories (about 0.1 s).
Without them it canonicalizes each link and reads each script's first line in
the shell, and a link it cannot resolve drops the directory. `harden_git_config`
also refuses (names the variable, never the value) an inherited
`GIT_SSH_COMMAND`, `GIT_SSH`, `GIT_ASKPASS`, `SSH_ASKPASS`, `GIT_PROXY_COMMAND`,
`GIT_EXTERNAL_DIFF`, `GIT_PAGER`, `PAGER`, `GIT_EDITOR`, `EDITOR` or `VISUAL`
whose command line names the worktree, a `GIT_EXEC_PATH`, `GIT_TEMPLATE_DIR`,
`GIT_CONFIG_GLOBAL` or `GIT_CONFIG_SYSTEM` inside it, and injected
`GIT_CONFIG_KEY_n`/`GIT_CONFIG_VALUE_n` or `GIT_CONFIG_PARAMETERS` config
(`core.sshCommand`, `credential.helper`, `gpg.program` and the like) that does;
trusted values outside the worktree are kept. `GIT_CONFIG_PARAMETERS` is decoded
in git's own quoting; an entry that cannot be decoded exactly (an escaped quote
`'\''`, junk, an unterminated entry) is refused. An injected `include.path` or
`includeIf.*.path` (either variable form, any case) is refused outright: git
loads the file as command-line config, which the scans skip. A quote that opens
in one word and closes in another (a quoted span containing whitespace,
`sh 'dir with space/evil'`) is refused as unjudgeable; single-word wrappers such
as `'/usr/bin/ssh'` still pass. `GIT_SSH`, `GIT_ASKPASS`, `SSH_ASKPASS` and the
keys `core.askpass` and `gpg.program` hold one program path that git execs
whole, so `yr_prog_enters` judges them unsplit (`dir with space/evil` is one
path). For every program value, whatever its origin (environment, injected
config, or an entry in a global or system file outside the worktree), a word
containing `/` skips `PATH`: it is resolved against the current directory and
the worktree and refused when it, its link target, a `#!` interpreter or a hard
link behind it is inside the worktree (`core.sshCommand=./evil` in an otherwise
trusted global config). For `url.ext::<command>.insteadOf` the command in the
key is judged the same way. A short option's attached value (`ssh -Fconfig`) is
judged as a path, and a language interpreter first word (`python`, `node`,
`perl`, `ruby` and the like, which resolve modules and `-r`/`-m` operands
themselves, often from the current directory) fails closed unless every word
after it is an absolute path. Shell syntax the check cannot judge is tolerated
in those trusted files, so a user's own `!` alias or pager keeps working. Any
inherited `GIT_EXEC_PATH` is refused (git runs `git-remote-*` and other dashed
helpers from it, and a link there can reach the worktree; the default exec path
is right for these scripts). The `#!` check follows an interpreter that is
itself a `#!` script, to a depth of 4 (an interpreter script at depth 5 counts
as entering the worktree), in `yr_file_shebang_enters`, the batched awk screen
and the bootstrap copies. The PATH screen also drops a directory holding a hard
link (link count above 1, same device and inode) to a regular file inside the
worktree, and `yr_resolve_tool` refuses a tool that is such a link (one
`find -xdev` pass over the worktree, only when a PATH directory on its device
holds a multi-link file). Without a `-printf` find or GNU `realpath`, a
directory on the worktree's device holding any multi-link file is dropped, and
one whose link counts `stat` cannot report is dropped too. A worktree walk that
fails part way (an unreadable directory) is not cached or trusted: every
same-device directory holding a multi-link file is dropped. A global or system
config file that sets a command and is a hard link to a worktree file (or whose
link count cannot be read) is refused by `harden_git_config`. Any inherited
`GIT_CONFIG` (it makes `git config` read only that file, hiding the repository
config from the scans) is refused. Command lines are judged whole: the raw value
must not contain the worktree path as a whole path (`<root>2` and `<root>-keys`
are siblings and pass), no word (quotes, a leading `!` and `--opt=VALUE`
handled) may be an absolute path, or an existing path relative to the current
directory, that resolves inside it, and a bare first word is looked up on the
screened `PATH` only (never the current directory, so `PAGER=less` is fine next
to a `less/` directory) and must not be a script whose `#!` interpreter enters
the worktree. `sh <worktree>/script` and `sh evil` (with `evil` in the current
directory) are refused. A value that uses shell syntax the check cannot judge
(`$`, backtick, `;`, `&`, `|`, `<`, `>`, parentheses, `*`, `?`, `[`, a
backslash, a newline, `~user`, or a quote inside a word rather than at its edge)
is refused with a message naming the variable; one whose first word is a
`NAME=value` assignment (`PATH=tools:/usr/bin ssh`) counts as entering the
worktree, and so does an `env` first word with an assignment or option before
its utility (`env PATH=tools ssh`, also after a nested `env`). A launcher first
word (the shell's `command`, `exec`, `time`, `builtin`, or a program such as
`nice`, `sudo` or `timeout`) is skipped with its options and numeric operands,
so `timeout 5 ssh` is judged by `ssh`, and an assignment, `env` option or `eval`
behind it counts as entering (`command env PATH=tools ssh`), as does a
non-numeric word right after a launcher option, which may be that option's
operand (`stdbuf -o L env PATH=tools ssh`, `sudo -u git ssh`); an `eval` first
word always does; a leading `~/` is expanded to `HOME` and judged. When
`GIT_CONFIG_GLOBAL` is unset, a `HOME` or `XDG_CONFIG_HOME` that puts git's
global config inside the worktree is refused (a dotfiles repository rooted at
`HOME` therefore needs `GIT_CONFIG_GLOBAL` set), and a command-bearing entry
whose global or system config file (also an include) lies inside the worktree is
refused. The pre-source bootstrap resolvers of both scripts apply the same `#!`
check to the first `git` (and every tool). In `#!` lines the optional argument
of a non-`env` interpreter and an `env` command's arguments are judged like
command-line words. A language interpreter (`python`, `node`, `perl`, `ruby` and
the like) named by a `#!` line passes only absolute paths, `--` and flags that
load nothing (python `-E -s -u`, perl `-w -T`, ruby `-w`, awk `-f`); a
code-loading option (`env -S python3 -m evil`, `perl -Mevil`) or a relative
operand counts as entering, in the shell, batched and bootstrap checks alike. An
executable these checks cannot read (mode `0111`) counts as entering too, since
the kernel still reads its `#!` line, setuid and setgid files included (any user
can `chmod 4111` a script of their own); only a root-owned one the user cannot
write is left alone, since only root can make it (Fedora ships `sudo` as `4111`
and `sudoreplay` as `0111`), and a missing `find` to check the owner fails
closed. A short option's attached value in a `#!` line (`ssh -Fconfig`) is
judged as a path in the batched scan as well. `env -S`/`--split-string`
(attached or separate, also in a cluster such as `-vS`) and options with
arguments (`-u`, `-C`, `-P`, `-a` and long forms) are parsed. Fail closed: an
`env` line with a `NAME=value` operand before the utility (`PATH=tools` changes
where it is looked up), or with a `$`, backslash or quote after `-S` (env
expands and decodes them), with `-P` (env then searches another path than
`PATH`), or with `-C`/`--chdir` (the utility is resolved elsewhere), or whose
utility is itself `env` or another launcher (`env -S env PATH=tools evil`,
`env nice evil`), counts as entering the worktree. So does a `#!` argument with
expansion or glob syntax, or with a shell operator, redirection or parenthesis
(`#!/bin/sh -c PATH=tools:/usr/bin;evil`). `run-verify-command` still gives the
verify command the caller's `PATH` (`YR_ORIG_PATH`). Both scripts, and
`lib/resolve-paths.sh` (sourced before the screen), take their own directory by
parameter expansion, not `dirname`.

- `head-ignore-probe <PR#>` — `/review:sweep` Step 1b: prints
  `head=tracked|ignored|unignored sha=<headRefOid>` for
  `yellow-plugins.local.md` on the PR head, read through `gh api` at
  `headRefOid` (root listing, `.gitignore` and `.gitattributes` blobs written as
  data to a temp work tree, judged with this clone's git dir and an empty
  index). It refuses a symlinked `.gitignore` or `.gitattributes`, a case-only
  alias of the three root names, and a content-transforming attribute on
  `.gitignore`. Failures print `error=<class>`: exit 3 is systemic
  (`rate-limited` tested before any 403, `auth`, `forbidden` for a 403 or a
  tree/blob 404, `network`, `local`, `local-attributes` when this clone's own
  attributes transform `.gitignore` and the head does not clear them), exit 4 is
  this PR only (`not-found` from `gh pr view`, `unreadable`, `symlink`,
  `case-alias`, `attributes`). The API host and repository come from the PR's
  URL, passed as `gh api --hostname`.
- `guard-local-config snapshot | check <dir> <digest> | clear <dir>` — Snapshot
  the ignored `yellow-plugins.local.md` (printing the path and a `digest=<hex>`
  line the caller holds), then detect and restore a resolver edit to it
  (changed, created or deleted; `git status` cannot see it); exit 3 means
  changed and restored, 4 means the snapshot failed validation or its digest
  check (live config untouched) or a restore failed (the change may still be
  live), and a symlinked config is refused at snapshot (exit 2).
  `/review:resolve-stack` snapshots per PR (after its checkout, before the
  resolve), checks after it and clears before the next PR once the check exited
  0 or 3 (on exit 4 the snapshot is kept and its path printed)
- `file-line-counts <diff-base-ref>` — Authoritative base/head line counts per
  changed file for `thermonuclear-reviewer`'s size-threshold rule; the header
  and footer rows are its completeness signal

- `review-run-lock acquire | release <holder> | refresh <holder> | drain-live` —
  Hold yellow-core's review-run lock while a review command runs, so no new
  compound-staging drain starts or promotes into the checkout. The lock is
  advisory: it cannot stop a drain already running (`drain-live` reports one;
  `references/review-run-lock.md`)
- `report-only-root open <PR#> | close <review_root>` — The tree
  `/review:pr --report-only` reads: the current checkout when it is the clean PR
  head, else a detached worktree of the head; never checks out or switches
  branches
- `cross-model-mode [<repo-file>]` — Resolve `cross_model_review` (`auto` or
  `off`) from the repo and user-level `yellow-plugins.local.md`
- `prior-comments-context <owner/repo> <pr>` — The fenced block of earlier
  threads, review bodies and conversation comments for
  `previous-comments-reviewer`; prints nothing when the PR has none
- `rule-pack-context --ref <git-ref> | --worktree [--config-root <dir>]` — The
  fenced rule-packs block built from `rule-packs/<id>/*.md` and machine-local
  pack folders
- `settled-decisions-context --head <git-ref> [--base <git-ref>] [--body-file <file>]`
  — The fenced block of `(session-settled: ...)` entries from the plans a PR is
  built from

`reply-pr-thread`, `file-followup-issue` and `check-resolve-text` source
`lib/resolve-text.sh` (text screen) before posting and exit 6 on a refusal.
`reply-pr-thread` and `file-followup-issue` exit 7 on a permanent GitHub refusal
(not authenticated; for the issue script also no permission or Issues disabled).
`reply-pr-thread`, `handback-pr-thread` and `resolve-pr-thread` also source
`lib/gh-graphql.sh`. `commit-resolve-fixes` and `run-verify-command` source
`lib/resolve-paths.sh` and `lib/verify-run.sh`.

All live at `skills/pr-review-workflow/scripts/` and are invoked as
`${CLAUDE_PLUGIN_ROOT}/skills/pr-review-workflow/scripts/<name>`. Exit codes and
markers for the resolve scripts are in `references/resolve/dispositions.md`.

### Resolve references

`references/resolve/` holds the `/review:resolve` mechanics loaded by step:
`dispositions.md` (the contract: vocabulary, downgrade and evidence rules,
lanes, write order, issue cap, `Resolve:` line), `clusters.md` (clustering and
the one edit-bounds table), `envelope.md` (resolver prompt and sanitization),
`branch-check.md` and `memory-recall.md`. The dirty-tree ownership check and
revert lives at `references/review-resolve-stack/dirty-tree-cleanup.md`;
`references/review-sweep-all/dirty-tree-cleanup.md` is its byte-identical copy
for `/review:sweep-all` (offloaded detail stays under each command's own
`references/<slug>/`; `skill-content.bats` fails when the copies differ). Its
`previous_filename` lookup validates each file name inside the `--jq` expression
and fails closed, so a newline in a name cannot forge an owned path. The
caller-side `Resolve:` contract works the same way: `/review:sweep`,
`/review:sweep-all` and `/review:resolve-stack` each Read their own
byte-identical `resolve-contract.md` (`references/review-sweep/`,
`references/review-sweep-all/`, `references/review-resolve-stack/`), which
carries the anchored line and the `Reading ratelimited (callers)` rule from
`dispositions.md`.

### Library

- `lib/resolve-paths.sh` (bash, sourced by `commit-resolve-fixes` and
  `run-verify-command`) — canonical-path check, the case-insensitive resolver
  deny list (agent-tool config dirs and instruction files included), the
  runner-file list (files a git hook or verify command would execute),
  `rp_tree_changes`, and `harden_git_config` (forces `core.fsmonitor` and
  `core.untrackedCache` off and `safe.bareRepository=explicit` for the process
  tree; scope `full` also refuses a repository-local transport, credential or
  non-LFS filter config and forces signing off, scope `revert` (the rollback and
  check-ignored modes) refuses only a non-LFS filter; both scopes also refuse a
  config entry that `yr_cfg_key_runs_command` matches (the one list of keys that
  name a program: `filter.*`, `merge.*.driver`, `diff.*`, `core.sshCommand` and
  the other `core.*` programs, `credential.*.helper`, `gpg.*`,
  `sequence.editor`, `pager.*`, `remote.*.uploadpack|receivepack|vcs`,
  `lfs.customtransfer.*`, `lfs.standalonetransferagent`, `lfs.extension.*`,
  `alias.*` and `submodule.*.update` with a `!` value, `url.ext::*.insteadOf`,
  and more; case insensitive), judged by origin and not by scope: refused in the
  repository's local or worktree config, and in any global or system file that
  is inside the worktree or hard-linked to a file in it (a global config can
  include one and keeps its scope); `gpg.*` in the local scopes is tolerated
  because signing is forced off, and `.lfsconfig` ignores the lfs keys, so only
  git config is read. `core.hooksPath` and `core.fsmonitor` are not in the list
  because they are neutralized instead: `core.fsmonitor=false` is forced for the
  whole process by `harden_git_config` and per call by `lgit`
  (`lib/resolve-paths.sh` `lgit`), and hooks are disabled by `disable_git_hooks`
  in `commit-resolve-fixes` (unless the verified-tracked-hooks opt-in applies)
  and by `lgit_nohooks` in the rollbacks; `run-verify-command` starts the verify
  command on the caller's PATH behind a private `git` shim directory (0700,
  outside the worktree) whose shim runs the validated git on the screened PATH,
  so git-launched helpers never resolve on the caller's PATH; reads config
  through `yr_git`; does not set `core.hooksPath`; returns a code instead of
  exiting, with the unsigned-commit note in `YR_HARDEN_NOTE` for the caller to
  print; `harden_git_config_for_verify` drops `safe.bareRepository` for the
  user's verify command); a `git config` failure other than exit 1 fails closed
- `lib/resolve-text.sh` (POSIX sh, sourced by `reply-pr-thread`,
  `file-followup-issue`, `check-resolve-text`, `commit-resolve-fixes` and
  `run-verify-command`) — the text screen for resolver-written text; a match
  means the text is never posted. Two functions share one convention (0 clean, 1
  a hit, 2 the scan did not run): `rt_text_clean <file>` for text posted
  publicly (credential shapes plus a markdown image, `@` mention or foreign URL)
  and `rt_code_clean [--strict] <file>` for code, diffs and logs, where those
  are ordinary (credential rules only; `--strict` keeps the high-precision
  ones). On 1 they set `RT_HIT_RULE` and `RT_HIT_LINE`, and `rt_report_refusal`
  prints a `resolve-text:` stderr line (never the text):
  `refused rule=<rule> line=<n>` for a hit, `scan failed` when the scan did not
  run. The posting scripts exit 6 on a refusal; callers key on the code and keep
  the line as detail. The one URL host allowed is `RT_ALLOWED_HOST`, else
  `GH_HOST`, else `github.com`.
- `lib/resolve-gh.sh` (POSIX sh, sourced by `file-followup-issue`,
  `get-pr-blockers` and `get-pr-comments`) — runs `gh` through `rg_gh` under
  `YELLOW_REVIEW_GH_TIMEOUT` (default 30 s, clamped to 60 s) and returns 124 on
  a timeout, but only when `timeout(1)` or `gtimeout(1)` is installed; without
  either `gh` runs unbounded. It also holds the failure classifiers
  (`rg_is_rate_limited`, `rg_is_auth_failure`, `rg_is_permission_denied`) the
  scripts share; test a rate limit before a permission failure, since a
  secondary rate limit is also an HTTP 403.
- `lib/gh-graphql.sh` (POSIX sh, sourced by `reply-pr-thread`,
  `handback-pr-thread` and `resolve-pr-thread`) — the shared GraphQL call
  (bounded by `YELLOW_REVIEW_GH_TIMEOUT`), rate-limit wait and
  not-found/permission classification behind their exit codes 3 and 4
- `lib/verify-run.sh` (bash, sourced by `run-verify-command` and
  `commit-resolve-fixes`) — timeout, process-group and redacted-log helpers for
  the verify run; `vr_timeout_bin` accepts only a `timeout`/`gtimeout` that
  supports `--kill-after`
- `lib/sibling-plugin.sh` (bash, sourced by `review-ledger.sh` and
  `resolve-paths.sh`) — `sp_sibling_file`, the one lookup of a file in a sibling
  plugin: the source tree first, then the active install recorded in
  `installed_plugins.json` (`sp_active_version`), then the newest numeric
  version in the installed cache. `review-ledger.sh` checks `RL_CORE_LIB` before
  calling it; the helper itself has no override.
- `lib/run-github-stack-runtime.js` (node) — the commands' and skills' entry to
  github-workflow's `github-stack-runtime.js` in both layouts; a byte-identical
  copy of yellow-core's (see yellow-core `CLAUDE.md`)
- `lib/review-ledger.sh <subcommand>` — the durable review-findings ledger
  (plans/complete/review-findings-ledger.md): an append-only JSONL file per PR
  at `$(git rev-parse --git-common-dir)/yellow-review/findings/<pr>.jsonl`,
  shared by every worktree of the clone. Subcommands `observe`, `transition`,
  `fold`, `dismissed-context`, `reverify`, `publication`, `validate-path`,
  `prune`, `export-yield`, `refresh-state`, `summary`, `new-run-id`,
  `remote-head`, `settle`, `reconcile`, `restore`, `cards`, `resolve-path`; JSON
  on stdin/stdout, exit codes 2 usage / 3 invalid / 4 lock timeout / 5 PR closed
  / 6 unverifiable. The rule vocabulary is `lib/review-ledger-vocab.json`.
- Stored file names are PR-controlled: command prose addresses findings by id
  and gets a checked absolute path from `resolve-path` for Read/Edit; it never
  copies a file name onto a command line. Batch writes use
  `transition <pr> - <state> --ids-json '[...]'` (all-or-nothing).
- Performance: redaction runs in two `cs_redact_secrets` batches per `observe`
  (text fields, then anchors), and the locked phases work from a per-run
  `\x1f`-separated index of the fold, never from the fold on the command line
  (Linux caps one argument at 128 KiB).
- Every model-authored string is redacted with yellow-core's `cs_redact_secrets`
  (hence the required `yellow-core` dependency) plus a fail-closed credential
  pass; without yellow-core the library withholds all model-authored text.
  Requires `jq`, `flock`, `realpath` and git >= 2.31; universal-ctags is
  optional. New code scopes fall back to `unscoped`. During a Ctags outage,
  `observe` warns before it reuses an unambiguous prior verification at the
  same committed site. The original scope and the full claim must each
  match the stored scope hash.
- `/review:pr` and `/review:all` call it at Step 3e (dismissed-findings
  context), after Step 6's partition (`observe --step 6`), Step 7 (`applied`),
  after Step 8 (`observe --step 8 --anchor-source worktree`) and Step 9
  (`--fix-sha`, `remote-head`, `--published-head`, `settle`). The procedure
  lives once in `references/review-pr/ledger.md`; both commands read it, so keep
  them in parity through that file. A ledger error never aborts a review — it is
  reported in Coverage.
- `lib/persona-shadow.sh exact <base> | shadow ...` (bash, executed) —
  `/review:pr` Step 4's opt-in shadow log (`reviewer_selection: shadow|jev` in
  `yellow-plugins.local.md`; `jev` is shadow until per-persona switching ships).
  `exact` prints the conditional-table personas the deterministic rules pick
  (paths, extensions, keyword regexes, line counts, the version-only manifest
  exemption). `shadow` adds one TypeSafe Jev request answering the nine
  fuzzy-trigger questions frozen in `lib/jev-persona-criteria.json` (any edit
  restarts the eval) and writes
  `<git-common-dir>/yellow-review/jev-persona/<pr>-<head>.json` with the exact,
  orchestrator, Jev and dispatched sets; never diff text. The Jev call runs only
  with `TYPESAFE_API_KEY`, yellow-core's `cs_redact_secrets`, and a public
  repository or one in `reviewer_selection_private_repos` (`owner/repo` or
  `owner/*`, read only from the user-level
  `${CLAUDE_CONFIG_DIR:-$HOME/.claude}/yellow-plugins.local.md`, never the
  PR-controlled repo file; `reviewer_selection` falls back to it); always exits
  0 with one `persona-shadow:` line for Coverage. The procedure is
  `references/review-pr/persona-shadow.md`; `/review:all` does not run it. Trust
  boundary: `docs/security.md` "Persona Selection Shadow Log".
- `lib/stage-learning.sh tmpfile | stage <pr> <file>` — stages an unattended
  `/review:pr` run's outcome narrative (Step 9a under `--non-interactive`) in
  yellow-core's compound-staging ledger via `cs_stage_entry`, as
  `review-pr-<owner>-<repo>-<pr>` (hashed when outside the promoter's
  64-character alphanumeric/underscore/hyphen contract) under the main
  checkout's project slug, for the drain to score and promote at a later session
  start. It replaces the `knowledge-compounder` spawn, whose confirmation gate
  stalls unattended. The `stage` subcommand always exits 0 with one success or
  `learning staging skipped (<reason>)` line; `tmpfile` creates a private empty
  file that must be read before Write populates it. The compound-staging ledger
  (`~/.claude/projects/<slug>/compound-staging/`) and the review-findings ledger
  above are separate stores; this script never touches the latter.

### Workflows (1)

- `workflows/review-gate.js` — `/yellow-review:review-gate`, a Claude Code
  dynamic workflow (plain JavaScript; `export const meta` first, then a body
  using `agent`, `parallel`, `pipeline`, `phase`, `log` and `args`). Claude Code
  discovers the plugin's `workflows/` directory by default; the optional
  `workflows` manifest field would replace that scan, so the catalog does not
  set it. Design: `plans/risk-tiered-review-pipeline.md` section 4.
  - **Args (fixed contract):**
    `{repo, pr, base, head, tier, diff_path, changed_files, review_md, include, exclude, dismissed}`,
    plus the optional `repo_root` (absolute path of a checkout at `head` that
    agents read instead of the session's working tree) and `file_line_counts`
    (the `file-line-counts` header and exactly `rows=` rows; only
    `thermonuclear-reviewer` gets it, fenced, for its size rule). `dismissed`
    entries are `{file, line, rule?, title?}`; an entry without an integer
    `line` is skipped with a log line. Bad input throws
    `review-gate: invalid args: <reason>` before any agent runs.
  - **Hunt:** one agent per `include` name not in `exclude`, compared by bare
    persona name (the part after the last `:`), launched by `agentType`
    (`yellow-review:review:<name>`, `yellow-core:review:<name>`,
    `yellow-codex:review:codex-reviewer`; a name with `:` runs only when it is
    exactly that mapped type) with the compact-return schema as JSON Schema and
    the `<rule-vocabulary>` block (an inline copy of
    `lib/review-ledger-vocab.json` that a test keeps in step). Hunter categories
    are folded the way the ledger's `rl_vocab_lookup` folds them: lower case,
    `_` and spaces to `-`, aliases mapped, any other category filed under
    `maintainability`; a rule outside its category's slug list becomes
    `unclassified`, which never matches a dismissed rule. An unknown or unmapped
    name is not run: it goes to `coverage.failed`, because a default subagent
    would have edit and shell tools over PR content. Hunters are told to report
    every issue with its confidence and repo-relative paths; the persona bodies'
    own confidence floors still apply until the eval-gated follow-up removes
    them. The low tier runs only `correctness-reviewer` and
    `project-compliance-reviewer`; the rest go to `coverage.skipped` with a log
    line. A `null` or failed hunter goes to `coverage.failed`; `coverage.empty`
    is true when no hunter returned a result, and callers treat that as
    incomplete.
  - **Paths:** a finding's path loses `./` and `repo_root`; any other absolute
    path ending in `/<changed file>` becomes that changed file.
  - **Dismissed:** each raw finding is matched on its own against `dismissed`
    (same file, line within 3, and the full `rule` category and slug, never an
    `unclassified` slug or the category alone, or a similar title) and dropped
    before dedup and voting.
  - **Dedup:** plain code. Findings are taken most severe, then most confident,
    first; each cluster's first member is its representative. A finding joins a
    cluster with the same file, category and `pre_existing` flag, no conflicting
    known rule slug, a line within 3 of the representative's line and a similar
    title (equal; one contains the other and has two or more significant words;
    or two or more shared words that are at least half of all words).
    `reviewers` are merged; each merged finding is listed in `dropped` as
    `merged into F<n>`.
  - **Vote:** `pipeline()` over findings, each voter the read-only
    `yellow-review:workflow:review-gate-verifier` agent. Three voters with the
    lenses reproduces / handled-elsewhere / reachable-from-entry-point for P0/P1
    on medium and high; one voter otherwise, and for every pre-existing finding.
    P0/P1 voters keep the agent's `opus` at `medium` effort; P2/P3 voters run
    `sonnet` at `low`. A verdict without a file:line citation counts as
    unverifiable. Kept on a confirmed majority of the verdicts returned; with no
    majority and no refutation (all unverifiable, or no verdict came back) it is
    kept with `unverified: true`; otherwise dropped as refuted. The verifier
    prompt carries `/review:pr` Step 6's quality gates (line accuracy,
    protected-artifact filter, skim-FP).
  - **Rank:** plain code. P0/P1 → Important, P2/P3 → Nit, `pre_existing` or a
    file outside `changed_files` → Pre-existing. At most five Nits are shown;
    the overflow goes to `dropped` with reason `nit cap (5)`. Every drop is
    logged.
  - **Return:**
    `{version: 1, tier, findings[], dropped[], coverage{ran, failed, skipped, empty}, agents}`.
  - **Tests:** `tests/integration/review-gate-workflow.test.ts` (repo root) runs
    the body in `node:vm` with stub agents; no model is called.

### Hooks (1)

- `SessionStart` → `hooks/scripts/session-start.sh` (timeout 3 s, declared in
  `catalog/plugins/yellow-review.json`, emitted by `pnpm generate:manifests`).
  Sums the review ledger's `<pr>.pending` sidecars for PRs whose `<pr>.state` is
  OPEN and under 7 days old. It names the other PRs as unverified, folds a
  sidecar whose byte count no longer matches (1.5 s total budget), and reports a
  PR as "pending unknown" when its lock is busy, its fold would overrun the
  budget, or the overall 2.3 s deadline passes before the hook reaches it. It
  prints `systemMessage` plus a factual `additionalContext` only when something
  is pending, needs attention, or is unverified or unknown. Each category names
  at most 10 PRs, then `+N more`; past its 2.3 s deadline the hook only counts
  the remaining ledgers as unknown (no per-file clock reads, locks or folds).
  Integers and PR numbers only; never ledger text. Always `{"continue": true}`,
  no `set -e`.

## When to Use What

- **`/review:setup`** — First install, after auth issues, or when review
  commands fail before agent analysis begins.
- **`/review:pr`** — Review a single PR with adaptive agent selection. Best for
  focused reviews of individual changes.
- **`/review:resolve`** — Address pending review comments on a single PR. Run
  after receiving feedback: it fixes, replies, resolves, files follow-up issues
  for out-of-scope threads, and lists what still blocks merge. Keeps all of its
  gates for interactive use.
- **`/review:resolve-stack`** — Resolve comments across an entire stack in one
  unattended pass. Walks base → tip, runs `/review:resolve` per PR with
  gates suppressed, pushes and restacks autonomously. Best when you have review
  feedback spread across a multi-PR stack and want it all cleared without per-PR
  prompts. Distinct from `/review:all scope=stack` (which runs the full review +
  resolve pipeline per PR) — `resolve-stack` is resolve-only.
- **`/review:all scope=stack`** — Review an entire stack in dependency
  order (base → tip). Best before submitting a stack for review.
- **`/review:all scope=all`** — Batch-review all your open non-draft PRs. Best
  for catching up on review backlog.
- **`/review:sweep`** — Run `/review:pr --non-interactive` then
  `/review:resolve --non-interactive` sequentially on a single PR with no gates
  anywhere. Best when you want both an AI review pass and cleanup of any open
  bot/human comment threads in one fire-and-forget invocation.
- **`/review:sweep-all`** — Loop `/review:sweep` over every open non-draft PR
  you authored, sequentially. One upfront M3 confirmation shows the PR list;
  after Proceed, runs unattended end-to-end. Skip-and-continue on per-PR failure
  and a summary table; each unattended `/review:pr` stages its learnings for the
  compound-staging drain. Best for clearing review + resolve backlog across
  multiple open PRs at once, and the re-entry sweeper for reviewer replies and
  late bot comments that arrive after a `/review:resolve` run. Distinct from
  `/review:all scope=all` (which runs the deeper review pipeline per PR with
  per-PR push gates) — `sweep-all` is the lighter, fully-unattended batch
  alternative.
- **`/review:triage`** — Work down the residual findings a review persisted but
  did not apply: after a sweep, or when the session-start notice reports pending
  findings. Distinct from `/review:resolve`, which only handles GitHub review
  threads and never reads the ledger.
- **`/review:merge-ready`** — The last check before merging. Read-only and fast
  to re-run; it says what to run next for each blocker.
- **`/flow:review`** (yellow-core) — Session-level review against a plan file.
  Evaluates plan adherence, cross-PR coherence, and scope drift. Complementary
  to `/review:pr` (per-PR code quality) — use both for full coverage.

### Prompt cache TTL

Five always-run `/review:pr` agents set `experimental.cacheTtl: 1h` in
frontmatter (nested under `experimental:`): the four always-selected reviewers
(`project-compliance-reviewer`, `correctness-reviewer`,
`maintainability-reviewer`, `project-standards-reviewer`) and the final-pass
`code-simplifier`. Conditional personas are intentionally omitted — they
dispatch too rarely for a longer TTL to matter.

Claude Code 2.1.259+ honors `5m` or `1h` on subagent files only, and only when
no `subagentPromptCacheTtl` setting or environment variable is set (that setting
overrides the frontmatter for every subagent — the opt-out). A `1h` cache write
bills at about 2x base input versus 1.25x for `5m`, so the setting pays off only
when a second review runs within the hour. While a subscription is drawing on
usage credits the setting may be ignored. Verify with `cache_read_input_tokens`
in the transcript (Ctrl-O) on a second `/review:pr` run within the hour.

## Testing

`bats tests/` from the plugin directory:

- `apply-thread-actions.bats` — stub stage scripts beside a copy of the script:
  order, fallbacks, exit 4 stop and budget resume
- `get-pr-comments.bats`, `get-pr-blockers.bats`, `reply-pr-thread.bats`,
  `handback-pr-thread.bats`, `resolve-pr-thread.bats`,
  `file-followup-issue.bats`, `check-resolve-text.bats`,
  `pr-changed-ranges.bats`, `poll-new-threads.bats`,
  `check-addressed-evidence.bats`, `read-resolve-config.bats`,
  `pr-review-delta.bats` — GraphQL fixtures in `tests/fixtures/`, fake `gh` in
  `tests/mocks/gh`
- `check-merge-ready.bats` — stub `get-pr-comments`, `get-pr-blockers` and
  ledger beside a copy of the script, with the state query served by
  `tests/mocks/gh` (`MOCK_GH_MR_BODY`) and the approval reads by
  `MOCK_GH_MRA_BODY`, `MOCK_GH_MR_FILES` and `MOCK_GH_MR_POLICY` (only the
  policy is keyed to the default branch's tip), with the real `classify-risk`
- `commit-resolve-fixes.bats`, `run-verify-command.bats` — a throwaway
  repository with a bare origin and stub `gt`/`node`/`gh`, built by
  `tests/helpers/resolve-repo.bash`
- `resolve-paths.bats` — unit tests for `lib/resolve-paths.sh`
- `classify-risk.bats` — a throwaway repository per test with the policy
  committed on `main`; covers base-ref and `--policy-ref` policy reads,
  first-match order, the size rule with binary files, literal glob dots and
  fail-closed policies
- `pr-base-remote.bats` — a throwaway repository with fork-style remotes; covers
  origin first, the base remote in a fork, the https fallback, URL forms and
  rejected input
- `file-line-counts.bats` — pins the thermonuclear line-count invariant
  alongside `skills/pr-review-workflow/scripts/file-line-counts`
- `review-ledger-prune.bats` — interrupts archive publication and prune across
  two closures, then checks retained IDs, saved counts and recovery on retry
- `review-ledger.bats` — throwaway repositories with a bare origin, built by
  `tests/helpers/ledger-repo.bash`; the two universal-ctags cases (CLAUDE-49)
  skip locally when ctags is absent and fail when `CI` is set, because CI
  installs ctags in `yellow-review-shell-tests`
- `review-ledger-ctags.bats` — a Ctags stub exercises long version and field
  output, stable finding IDs across outages, mixed and redacted claims,
  cached decisions and probes that fail or stall after printing a match.
  Both probes and extraction use
  `--options=NONE` and the same deadline. Without `timeout` or `gtimeout`
  supporting `-k`, the cases skip locally and fail in CI.
- `session-start.bats` — the hook's counts, orphan and stale-state handling,
  fold fallback, held-lock and 5 MB budget
- `persona-shadow.bats` — exact-trigger rules against throwaway repositories,
  and the shadow log against a local Jev stub
  (`tests/fixtures/jev-persona/stub_server.py`) and a stub `gh`: the
  private-repo gate, every fail-open path, the cap and no diff text in the
  record
- `skill-content.bats` — pins load-bearing command and skill text
