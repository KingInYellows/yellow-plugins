# yellow-claudemod

## 0.1.5

### Patch Changes

- [#1984](https://github.com/KingInYellows/yellow-plugins/pull/1984)
  [`c33fce6`](https://github.com/KingInYellows/yellow-plugins/commit/c33fce60d384452642638c731ed625f9652c069a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Commands and
  skills no longer lose shell positional parameters when invoked with arguments.
  Claude Code replaces bare `$0`-`$9` in command and skill text with the
  arguments, so shell fences now use `${1}` and awk programs use `$(1)`
  (CLAUDE-418).

## 0.1.4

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

## 0.1.3

### Patch Changes

- [#1809](https://github.com/KingInYellows/yellow-plugins/pull/1809)
  [`b51a9e7`](https://github.com/KingInYellows/yellow-plugins/commit/b51a9e7e60f99caa95d629384807c76ac4625da5)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Claude Code
  2.1.323 follow-ups (CLAUDE-338): yellow-claudemod declares
  `engines["claude-code"]: ">=2.1.301"` and imports `./policy` without a `.ts`
  extension, clearing the new TS5097 validator warning. The git-worktree
  manager, the review-gate shadow run and yellow-agy now name the Claude Code
  Bash sandbox when `git worktree add` or `remove` fails read-only.

## 0.1.2

### Patch Changes

- [`4d9a767`](https://github.com/KingInYellows/yellow-plugins/commit/4d9a767b6d0f079ae4311e2b45d93e201f2e69b6)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Run ledger key
  pruning beside the write chain, one prune at a time, so a store call that
  never answers while pruning no longer holds up later spawns' rows.

## 0.1.1

### Patch Changes

- [`01a3f04`](https://github.com/KingInYellows/yellow-plugins/commit/01a3f04780d82387ef741e9efe34055d5c8b674d)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - The spawn
  ledger now keeps each session's rows under its own store key, so concurrent
  sessions no longer overwrite each other, and keeps the eight most recent
  sessions. A store call that never settles can no longer stall a subagent
  spawn: each ledger write gives up after 2 seconds. `/claudemod-status` says
  when the session's last ledger write failed. `/claudemod:setup` reports an
  installed but disabled plugin as disabled, with the command to enable it.

## 0.1.0

### Minor Changes

- [`f795c6f`](https://github.com/KingInYellows/yellow-plugins/commit/f795c6fae25869cb250dae0441c06cb1378fbf63)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  yellow-claudemod (experimental, Claude Code 2.1.301 or later), the first
  plugin in this marketplace that is a Claude Code mod: a TypeScript hooks
  module rather than command hooks. It records every subagent spawn (the agent,
  the model asked for, the model it ran on, the fullest usage window) and shows
  them with `/claudemod-status`. With `downshift_enabled` on (off by default),
  eight Opus-tier reviewers and synthesizers run on Sonnet once a Max usage
  window passes `downshift_threshold` (default 80%); security-sentinel, forks,
  resumes and calls that name a model are never changed. `/claudemod:setup`
  checks the Claude Code version. `/setup:all` now covers the plugin.
