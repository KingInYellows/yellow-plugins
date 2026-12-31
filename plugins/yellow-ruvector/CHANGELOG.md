# Changelog

## 2.1.6

### Patch Changes

- [#2339](https://github.com/KingInYellows/yellow-plugins/pull/2339)
  [`e94bb69`](https://github.com/KingInYellows/yellow-plugins/commit/e94bb69b155d0b2107917e26ed9e75da03f5523b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `queue-flush.sh finish` takes `--done <lines>`. It then clears only the
  entries named as done and keeps the ones that were never tried, without
  counting that as a failed attempt. The memory manager does not pass it yet.

## 2.1.5

### Patch Changes

- [#2219](https://github.com/KingInYellows/yellow-plugins/pull/2219)
  [`0898c25`](https://github.com/KingInYellows/yellow-plugins/commit/0898c25a6f2e64c512d158ba120aca1de6c4ff30)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Clarify memory
  retries and seeding safeguards. Fence solution documents, preserve the rules
  for retries and fresh sessions, and check store identity before seeding.

- [#2259](https://github.com/KingInYellows/yellow-plugins/pull/2259)
  [`bafb65c`](https://github.com/KingInYellows/yellow-plugins/commit/bafb65c1b27ff61940e7b665c32d2bedfbb82981)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Keep install
  and model locks exclusive during stale recovery. Preserve the next owner's
  lock if background handoff fails, including on macOS Bash 3.2.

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

- [#2182](https://github.com/KingInYellows/yellow-plugins/pull/2182)
  [`efec238`](https://github.com/KingInYellows/yellow-plugins/commit/efec23896d8d7690775b351f281121ec06ebcdd9)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Close narrow
  races in the background locks.
  - The compound drain and capture locks are released only by the run that holds
    them. A drain or capture that ran past the stale limit no longer removes the
    lock of the session that replaced it, and a symlink at a lock path is
    removed without touching what it points to.
  - The Morph and ruvector install locks appear with their owner's pid already
    in them, so a paused installer can't lose its lock or overwrite the next
    one's.
  - Clearing a stale Morph install lock leaves it alone when another install has
    taken it in the meantime.

- [#2290](https://github.com/KingInYellows/yellow-plugins/pull/2290)
  [`2816fb3`](https://github.com/KingInYellows/yellow-plugins/commit/2816fb327551ffc6061e524f1078e54643217da2)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Give parallel
  edits time to acquire the session lock in the co-edit test on busy runners.

- [#2263](https://github.com/KingInYellows/yellow-plugins/pull/2263)
  [`365451c`](https://github.com/KingInYellows/yellow-plugins/commit/365451cd5ca3eb1407c007fbadc4c1f3bcdb9645)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Document and
  test cancellation after an interrupted flush. Cancellation keeps the queue
  intact, including pending retries and entries added during the flush.

- [#2298](https://github.com/KingInYellows/yellow-plugins/pull/2298)
  [`87a2a47`](https://github.com/KingInYellows/yellow-plugins/commit/87a2a477cb22fcf19d4f75bb4803c62fe1f4d670)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Discard a
  recall refresh when the worker detects a change to the store or its worktree
  link. If the initial key lookup fails, SessionStart skips cached recall and
  refresh and logs one warning without exposing paths or memories. Existing
  valid cache keys stay unchanged.

- [#2307](https://github.com/KingInYellows/yellow-plugins/pull/2307)
  [`9c847f9`](https://github.com/KingInYellows/yellow-plugins/commit/9c847f9324f462b1797d7c12d0d428f0a787a47a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Keep the last
  readable recall cache when a worker returns multiple documents, exceeds 65,536
  bytes after normalization, or finishes after a newer launch. Let sessions
  start if Git discovery, store validation or the timeout utility stalls. Keep
  both GNU and BSD identity checks from holding the response pipe open. Leave
  missing and dangling links alone on timeout. Keep cached context available if
  the refresh stamp check stalls. Protect a paused publisher through the cache
  rename and release the hook response even when store lookup stays blocked. On
  systems without `flock`, remove a refresh lock left by a process that has
  exited.

- [#2221](https://github.com/KingInYellows/yellow-plugins/pull/2221)
  [`b5c891b`](https://github.com/KingInYellows/yellow-plugins/commit/b5c891bf0734e68a414b12da37f401b426790dc2)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Shorten
  yellow-ruvector descriptions and lead with the task that selects each entry.
  Distinguish semantic code search from memory recall, indexing and co-edit
  history.

## 2.1.4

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

## 2.1.3

### Patch Changes

- [#2055](https://github.com/KingInYellows/yellow-plugins/pull/2055)
  [`23b2427`](https://github.com/KingInYellows/yellow-plugins/commit/23b2427222ea437a32567b28a0ed96cf387d6625)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - yellow-core:
  the research cache helpers also resolve in a yellow-research install from
  before its `bin/` to `scripts/` move, instead of silently missing.
  yellow-ruvector: list the install library apart from the five scripts.

## 2.1.2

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

## 2.1.1

### Patch Changes

- [#1911](https://github.com/KingInYellows/yellow-plugins/pull/1911)
  [`4f2725e`](https://github.com/KingInYellows/yellow-plugins/commit/4f2725ec32c1a20669abbe65520d97037724d0aa)
  Thanks [@cursor](https://github.com/apps/cursor)! - Fix a flaky SessionStart
  test: wait for the old co-edit cursor temp to be swept before asserting it is
  gone, instead of checking it as soon as the other two temps disappear. The
  test's other temp-sweep checks keep running.

## 2.1.0

### Minor Changes

- [#1895](https://github.com/KingInYellows/yellow-plugins/pull/1895)
  [`ba7d3f0`](https://github.com/KingInYellows/yellow-plugins/commit/ba7d3f0f99cf4b390013b77748d2e068060cb3c9)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Session start
  no longer waits for a semantic recall (CLAUDE-368). The hook injects the
  recall a background job saved at the previous session start, then refreshes it
  in the background: p95 about 90 ms instead of 1.6 s. Only results scoring 0.3
  or more are injected (`RUVECTOR_RECALL_MIN_SCORE` moves the floor), as plain
  bullets instead of the CLI's JSON, and the block stays under 2 KB. A project's
  first session after upgrading injects no recall.

  Co-edit recording writes `.ruvector/coedit.json` in a detached job, so an edit
  that records a pair returns in about 60 ms instead of 110-120 ms (CLAUDE-372).

### Patch Changes

- [#1904](https://github.com/KingInYellows/yellow-plugins/pull/1904)
  [`13d3727`](https://github.com/KingInYellows/yellow-plugins/commit/13d3727a762071214eda892e1cca53d84df802e1)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Prevent
  SessionStart from injecting a previous store’s cached memories when a new
  store occupies the same path. Ordinary writes to the existing store preserve
  its warm recall. Update the hook documentation and cover detached co-edit
  updates under contention and timeout.

## 2.0.7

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

## 2.0.6

### Patch Changes

- [#1832](https://github.com/KingInYellows/yellow-plugins/pull/1832)
  [`bffc2d6`](https://github.com/KingInYellows/yellow-plugins/commit/bffc2d6503414bb939429deb2af8ee501a8878ab)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Make the
  co-edit session and store locks exclusive on Ubuntu 26.04. Its uutils `mkdir`
  can report success to two racing callers, so a lock is now held by whoever
  also creates `<lock>/.owner` under noclobber (an `O_EXCL` create done by the
  shell). Unlock and the reclaim-marker sweep remove the owner file first.

## 2.0.5

### Patch Changes

- [`978cf1d`](https://github.com/KingInYellows/yellow-plugins/commit/978cf1dfcaa85894f7a76dc4c5370e63d5d529fb)
  Thanks [@cursor[bot]](https://github.com/cursor%5Bbot%5D)! - Make the
  busy-store co-edit bats case deterministic. It started two background edits a
  fixed 20ms apart and required the later path to be the session's last file, so
  on a busy runner the later edit could finish first. The test now starts the
  second edit only after the first has saved its session state, which keeps the
  check that a waiting edit releases its session lock.

## 2.0.4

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

## 2.0.3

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

## 2.0.2

### Patch Changes

- [`192f761`](https://github.com/KingInYellows/yellow-plugins/commit/192f76173880f54cb3c1b5f4898277f3c2ccc5c2)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Lower the
  `RUVECTOR_INSTALL_WAIT` default from 25 s to 20 s so the launcher's wait stays
  under Claude Code's measured ~26 s MCP startup timeout, and make the timeout
  hint name both `MCP_TIMEOUT` and `RUVECTOR_INSTALL_WAIT`.

## 2.0.1

### Patch Changes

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

## 2.0.0

### Major Changes

- [`3a42691`](https://github.com/KingInYellows/yellow-plugins/commit/3a4269196c143c604a3503dc94535159df205199)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - **Breaking:**
  requires Node.js 20+; the global `ruvector` binary is no longer used,
  `scripts/install.sh` is removed, and the UserPromptSubmit and Stop hooks are
  removed.

  Upgrade to ruvector 0.3.3 as a plugin-managed install. The plugin now pins
  ruvector in its own `package.json` + committed `package-lock.json` and
  installs it into the plugin data dir (`$CLAUDE_PLUGIN_DATA`, or
  `${XDG_DATA_HOME:-~/.local/share}/yellow-ruvector`): one `install-<lockhash>`
  dir per lockfile plus an atomic `current` symlink, via
  `npm ci --ignore-scripts` under `env -i`. The MCP server and every hook run
  that one copy, so a global `npm install -g ruvector` is no longer needed or
  used, and the CLI can no longer skew from the MCP pin. 0.3.3 fixes the
  non-atomic store write race (RuVector#995).

  The MCP server now starts through `bin/start-ruvector.sh`, which installs if
  needed (waiting for a running prewarm), heals a linked worktree's `.ruvector`
  symlink, and starts the server from the git toplevel — sessions launched from
  a subdirectory or a fresh worktree use the project store in the same session.
  When a fresh store has no embedding stamp and the ONNX model cannot be
  downloaded (offline), the server starts without `hooks_remember` so its hash
  fallback cannot stamp the store hash/64d (ADR-210).

  Session recall is now one semantic `hooks recall` at SessionStart (6s hook
  budget) instead of hash-embedded recall that compared 64d queries against 384d
  vectors; the per-prompt UserPromptSubmit hook is removed. A new SessionStart
  prewarm hook installs ruvector and downloads the model in the background.
  `/ruvector:setup`, `/ruvector:status` (install, nested-store, read-only-mode,
  and leftover-global-hook checks), and `/ruvector:seed-solutions` use the
  plugin-managed CLI through the new `scripts/ruvector-cli.sh`;
  `scripts/install.sh` is removed. Requires Node.js 20+.

  The `Stop` hook is removed: `hooks session-end` only exported metrics, yet it
  rewrote the whole store every turn and raced the MCP server's saves, and with
  the plugin-managed CLI it would now run for every user.

### Minor Changes

- [`32bd67b`](https://github.com/KingInYellows/yellow-plugins/commit/32bd67b9b960fc249479883ed981ee3215c90e8e)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Stop writing
  memories from hooks and record co-edits instead. The PostToolUse hook no
  longer calls ruvector's `hooks post-edit` / `hooks post-command`: each call
  stored a near-empty hash-embedded memory ("successful edit of ts in project",
  "npm test succeeded"), which cluttered recall, was refused on ONNX-stamped
  stores, and on a fresh store was the write that stamped it hash/64d so every
  later `hooks_remember` was refused (ADR-210). Their co-edit tracking never
  recorded anything (ruvector keeps `lastEditedFile` per process). The hook now
  records "files edited together" pairs in a plugin-owned
  `.ruvector/coedit.json` with jq only (no Node start; ~3x faster), using
  per-session state so concurrent sessions and worktrees never pair each other's
  edits, atomic writes under bounded locks, and a cap of 1000 file pairs (2000
  directed entries, and under 1 MB). MultiEdit is read from its top-level
  `tool_input.file_path` (the old `edits[].file_path` never matched). The Stop
  hook (`hooks session-end`, which rewrote the whole store every turn) and the
  PostToolUseFailure registration are removed; no plugin hook writes
  `intelligence.json` any more.

- [`26c9dfe`](https://github.com/KingInYellows/yellow-plugins/commit/26c9dfe64d89123f3b5d24a909bd2fd001e78d12)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Surface co-edit
  history. The first time a session edits a file (tracked for the session's 200
  most recently suggested files, so an older one can be suggested again), the
  PreToolUse hook now adds up to 3 files usually edited together with it (seen
  together at least 3 times, still existing) as fenced `additionalContext` — jq
  only, no ruvector CLI or Node start. Partner names from
  `.ruvector/coedit.json` are re-validated before they reach model context
  (inside the project, existing files, no control characters). New
  `/ruvector:related <file>` command lists the top 50 partners with counts. The
  PreToolUse hook no longer runs ruvector's `hooks pre-edit` /
  `hooks pre-command` (their output was always discarded) and no longer fires on
  Bash.

### Patch Changes

- [`3a42691`](https://github.com/KingInYellows/yellow-plugins/commit/3a4269196c143c604a3503dc94535159df205199)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  yellow-ruvector: the MCP launcher leases its pinned install so a concurrent
  prune from another plugin version skips it until the server starts;
  remove-legacy-hooks treats a quoted executable word
  (`"/usr/local/bin/ruvector" hooks post-edit`) as a ruvector invocation.
  yellow-core: `/setup:all` probes every yellow-ruvector data-dir candidate
  instead of stopping at the first, so a stale broken one no longer hides a
  healthy install.

- [`32bd67b`](https://github.com/KingInYellows/yellow-plugins/commit/32bd67b9b960fc249479883ed981ee3215c90e8e)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  yellow-ruvector: a failed swap of the `current` install link puts a real
  directory it moved aside back instead of deleting it, and `/ruvector:status`
  bounds its `timeout`/`gtimeout` compatibility probe so a stalled wrapper
  cannot hang it. yellow-core: `/setup:all` ignores a relative `XDG_DATA_HOME`,
  like the launcher, so it never runs a `cli.js` found under the current project
  directory.

## 1.3.3

### Patch Changes

- [`60764cb`](https://github.com/KingInYellows/yellow-plugins/commit/60764cb540963ef5c2f4e038e1fd93dbf521fa67)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Read the
  documented Claude hook payloads and keep the ruvector pin at 0.2.34.
  UserPromptSubmit uses the string field `prompt` and ignores `user_prompt`;
  non-string values are not recall queries. Recalled text for UserPromptSubmit
  and SessionStart is model context in `hookSpecificOutput.additionalContext`.
  The SessionStart embedder provenance note stays on `systemMessage`.
  PostToolUse and PostToolUseFailure record a bash or edit outcome only when the
  event supplies an explicit success or an `Exit code N` failure. A missing
  status, an interrupt, or a bare error is not submitted upstream. Setup,
  status, and upgrade instructions stay on `ruvector@0.2.34`.

- [`60764cb`](https://github.com/KingInYellows/yellow-plugins/commit/60764cb540963ef5c2f4e038e1fd93dbf521fa67)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Launch the
  ruvector MCP server with an explicit `RUVECTOR_MCP_ALLOW` list of the five
  tools this plugin calls. Do not set `RUVECTOR_MCP_PROFILE`. On ruvector 0.2.34
  an empty or misspelled policy exposes every tool, and a profile unions extra
  tools into the allowlist. `hooks_remember` stays allowed. The pin stays
  `ruvector@0.2.34`.

## 1.3.2

### Patch Changes

- [`ac9831f`](https://github.com/KingInYellows/yellow-plugins/commit/ac9831f647b322c83d16db8489e028b5d3ffba6b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  docs(CLAUDE.md): currency sweep across all plugin CLAUDE.md files — fix stale
  counts and archived-plan paths, replace hardcoded Graphite conventions with
  the `/stack:status` provider rule, correct MCP tool namespaces and dependency
  tables, and add per-plugin Testing sections.

## 1.3.1

### Patch Changes

- [`9d22360`](https://github.com/KingInYellows/yellow-plugins/commit/9d22360ea4908164bc19babb3c99e26820467fce)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/ruvector:status` provenance check: a dry-run that exits 137 is now reported
  as `UNKNOWN` with SIGKILL wording that names both possible causes (the 5 s
  `--kill-after` grace after an ignored TERM, or an external signal such as the
  OOM killer) instead of asserting the 90 s deadline elapsed. The
  `OK`/`MISMATCH` verdict now compares only the five stamp fields upstream
  `compareProvenance` enforces (`embedderKind`, `modelId`, `dimension`,
  `normalize`, `prefixPolicy`), projecting both sides by plain key indexing (a
  present `false` is kept; missing and explicit `null` compare equal), so an
  informational extra key on either side no longer flips a healthy store to
  `MISMATCH` while a missing enforced field still does; a dry-run with no
  `targetProvenance` at all is `UNKNOWN` rather than a null compare. New
  `tests/status-provenance.bats` drives the extracted block with a stubbed
  `npx`. The ADR-210 solution doc gains a "Non-atomic store write race" section
  (symptom, verified ruvector 0.2.34 / 0.2.41 / 0.3.1 write sites, recovery from
  the `.corrupt-<epoch>` quarantine, avoidance).

## 1.3.0

### Minor Changes

- [`22be229`](https://github.com/KingInYellows/yellow-plugins/commit/22be229125eae257a8faad89f530d65b14127425)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Detect an
  embedder-provenance mismatch. A `.ruvector` store stamped by the pre-0.2.34
  hash embedder (64d) refuses every `hooks_remember` under the default
  onnx-minilm embedder (384d) while `hooks_recall` keeps working, so the write
  loss was silent. `session-start.sh` now adds one
  `[ruvector] store is hash-embedded …` line to the SessionStart `systemMessage`
  (jq only, silent for unstamped stores and when `RUVECTOR_EMBEDDER=hash` /
  `RUVECTOR_ONNX=0`), and `/ruvector:status` gains a
  `PROVENANCE: FRESH | OK | MISMATCH | UNSTAMPED | UNKNOWN` step (verdict
  computed in the command's bash block from a whole-stamp comparison with
  `hooks reembed --dry-run`'s `targetProvenance`, bounded at 90 s plus a 5 s
  kill grace) that prints the reembed + restart remediation. A stamp-less store
  that already holds vectors is reported too (`ERR_LEGACY_STORE_READONLY`).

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

- [`f0c818d`](https://github.com/KingInYellows/yellow-plugins/commit/f0c818d893721ccdd37b4239872761d3c731ded1)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Remove the
  `yellow-mempalace` plugin. It was deprecated in favor of `yellow-ruvector` as
  the single standard memory system (see `docs/memory-routing-protocol.md`);
  this completes that follow-up by deleting `plugins/yellow-mempalace/`, its
  catalog source, and its marketplace/setup-all references, and drops the
  now-dead `/mempalace:search` cross-reference from `/ruvector:memory`'s
  description.

- [`e239b34`](https://github.com/KingInYellows/yellow-plugins/commit/e239b3462d7c65e866d87dc27197b0167dc0e0d7)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Rename the
  skill frontmatter key `user-invokable` to `user-invocable` in every SKILL.md.
  Claude Code (verified against 2.1.259) parses only `user-invocable`; the `k`
  spelling this repo standardised on was silently ignored, so every internal
  skill declared `user-invokable: false` still appeared in the `/` menu. The
  validator gains RULE 20 (error tier) rejecting the old key so it cannot creep
  back through stale templates.

## 1.2.6

### Patch Changes

- [#716](https://github.com/KingInYellows/yellow-plugins/pull/716)
  [`d422f55`](https://github.com/KingInYellows/yellow-plugins/commit/d422f55472f16bc14503236d7b64de5e9de4b15f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Reword
  CLAUDE.md's submission convention to point at the resolved active stacked-PR
  provider (`/stack:status`) instead of naming `gt submit` specifically. No
  functional change.

## 1.2.5

### Patch Changes

- [#718](https://github.com/KingInYellows/yellow-plugins/pull/718)
  [`f7206e2`](https://github.com/KingInYellows/yellow-plugins/commit/f7206e29bf0338a824a52f47e44b0a3fa3d043cd)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Stop Cursor
  from blocking Shell and file edits when leftover `ruvector hooks init`
  PreToolUse commands print empty stdout. Plugin hooks now emit dual-client
  allow JSON, setup creates `.ruvector/` without `hooks init`, and a repair
  script wraps existing empty-stdout PreToolUse entries.

## 1.2.4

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

## 1.2.3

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

## 1.2.2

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

## 1.2.1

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

## 1.2.0

### Minor Changes

- [#647](https://github.com/KingInYellows/yellow-plugins/pull/647)
  [`a505cce`](https://github.com/KingInYellows/yellow-plugins/commit/a505cce81880c0100a63bf313f9fd0800397e6aa)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Error→fix
  institutional memory (I1 MVP) + storage-scoping foundation fixes.
  yellow-ruvector: new `/ruvector:seed-solutions` command batch-seeds
  `ERROR-FIX:` entries from track:bug solution docs (idempotent, ADR-210
  unlock/version-alignment guidance, intel_path project-scoping gate); MCP
  server pinned to `npx -y ruvector@0.2.34` via catalog (stale 0.2.25 global
  resolution silently wrote the machine-global ~/.ruvector store from worktree
  sessions); install.sh defaults to the same pin; session-start.sh heals a
  worktree's missing or dangling `.ruvector` symlink — resolving the worktree
  root even from nested launch dirs — before the MCP server can cache a fallback
  store path (11 new bats tests incl. version-pin and 0.40-floor drift guards);
  canonical Error→Fix protocol section + calibrated 0.40 retrieval floor in
  memory-query SKILL.md; storage-path doc drift fixed. yellow-core: debugging
  skill gains step 1.4 (query institutional memory between trace and
  hypothesis-forming) with the full inlined guard pattern and a causal-chain
  guard.

## 1.1.8

### Patch Changes

- [#632](https://github.com/KingInYellows/yellow-plugins/pull/632)
  [`59cc3d4`](https://github.com/KingInYellows/yellow-plugins/commit/59cc3d42e001c88452e55a20750999b94f91fd89)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - fix: enforce
  hook time budgets on the npx-fallback path. post-tool-use.sh now requires the
  direct `ruvector` binary (npx resolution ~2700ms blows the 1s watchdog) — same
  skip-npx pattern as pre-tool-use.sh. session-start.sh drops its npx fallback
  and timeout-wraps each of its three CLI calls (0.9s resume + 0.8s per recall,
  `--kill-after=0.1`, deterministic 2.8s worst case inside the 3s watchdog) via
  fixed per-call caps, so `{"continue": true}` always lands in time. New
  `tests/session-start.bats` proves the contract against a hanging binary (first
  bats suite in the repo simulating a hang, not just a failure);
  post-tool-use.bats gains a no-npx-fallback regression test.

## 1.1.7

### Patch Changes

- [#609](https://github.com/KingInYellows/yellow-plugins/pull/609)
  [`00f60b5`](https://github.com/KingInYellows/yellow-plugins/commit/00f60b54e761770665cb8683a4754ecc984521f1)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Memory-router
  decision (Tier 2 C11, maintainer-decided): yellow-ruvector is the standard
  memory system; yellow-mempalace is deprecated pending removal. Generic trigger
  phrases ("remember this", "record a decision", "add a fact", generic recall)
  no longer auto-route to mempalace — `memory-archivist`, `/mempalace:search`,
  `/mempalace:navigate`, `/mempalace:kg`, and `palace-navigator` descriptions
  are narrowed to explicit `/mempalace:*` / palace / KG invocation, and
  `/ruvector:learn`'s description reciprocally claims "record a decision" /
  "save a memory" / "add a fact" so those phrases route somewhere. The full
  routing table and rationale are recorded in `docs/memory-routing-protocol.md`;
  mempalace's CLAUDE.md and README carry deprecation banners. Actual plugin
  removal and palace-data migration are a follow-up plan; explicit mempalace
  commands keep working until then.

- [#606](https://github.com/KingInYellows/yellow-plugins/pull/606)
  [`3c54894`](https://github.com/KingInYellows/yellow-plugins/commit/3c54894cc7aa8495cd7743e6109ce600b91811ee)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Memory-protocol
  drift control (Tier 2 C7): declare yellow-ruvector's `memory-query` skill the
  canonical home of the ruvector protocol constants and put the duplicated
  copies under a CI drift lint.
  - `memory-query/SKILL.md` gains a Canonical Source header; yellow-core's
    `memory-recall-pattern`, `memory-remember-pattern`, and
    `mcp-integration-patterns` are marked replicas (their old self-canonical
    "Design reference" blockquotes rewritten)
  - A single ASCII sentinel line carrying the constants (recall top_k=5 / score
    < 0.5 / top-3 / 800-char truncation / dedup top_k=1 / 0.82) is
    byte-identical in all four files
  - New RULE 16 in `scripts/validate-agent-authoring.js` fails CI when the
    sentinel line diverges in any copy, a declared file lacks the sentinel or is
    missing entirely, or an undeclared plugins/ file carries one (containment);
    the surrounding prose restatements of the constants remain a manual sweep
  - The ~10 consuming command files are documented as out of CI scope
    (context-adapted paraphrases), with two divergences recorded:
    `ruvector/search.md` top_k=10 (intentional) and `ruvector/learn.md` missing
    dedup (open maintainer question, not silently fixed)

## 1.1.6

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

## 1.1.5

### Patch Changes

- [#576](https://github.com/KingInYellows/yellow-plugins/pull/576)
  [`d0273a3`](https://github.com/KingInYellows/yellow-plugins/commit/d0273a369835a7d689fd37d3b0616afbb9e138e6)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - fix: collapse
  the /ruvector:setup description from a wrapped multi-line single-quoted scalar
  to a single line — Claude Code's frontmatter parser silently truncates
  multi-line description values, which can blank the command's marketplace
  listing

## 1.1.4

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

## 1.1.3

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

## [1.1.2] - 2026-03-10

### Patch Changes

- [`91908d9`](https://github.com/KingInYellows/yellow-plugins/commit/91908d935feb46fbb447a67eae997e5f491e3c05)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add MCP warmup
  and retry-once patterns to all consuming commands for ruvector integration
  consistency. Harden install.sh and setup.md to require global binary in PATH.

---

## [1.1.1] - 2026-03-06

### Patch Changes

- [`c6b5a9b`](https://github.com/KingInYellows/yellow-plugins/commit/c6b5a9b473cb95df73e3c867d9b6c649b98b28ab)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Fix hooks.json
  sync with plugin.json: add missing PreToolUse hook entry, update PostToolUse
  matcher to include MultiEdit. Replace broken `npx ruvector hooks verify` in
  setup.md with direct script checks.

---

## [1.1.0] - 2026-02-25

### Fixed

- Remove unsupported `changelog` key from plugin.json that blocked installation
  via Claude Code's remote validator.

---

## [1.0.0] - 2026-02-18

### Added

- Initial release — persistent vector memory and semantic code search for Claude
  Code agents via ruvector MCP server.

---

**Maintained by**: [KingInYellows](https://github.com/KingInYellows)
