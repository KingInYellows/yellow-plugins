---
title: 'ruvector .ruvector/ DB silently absent inside git worktrees'
category: integration-issues
track: knowledge
problem: 'ruvector MCP server and hook scripts silently no-op inside git worktrees because .ruvector/ is gitignored and ${PWD}/.ruvector/ resolves to the worktree path'
date: 2026-05-05
tags:
  - ruvector
  - git-worktree
  - mcp
  - plugin-authoring
  - yellow-core
  - yellow-ruvector
problem_type: silent-failure
components:
  - plugins/yellow-core/skills/git-worktree/scripts/worktree-manager.sh
  - plugins/yellow-core/commands/worktree/cleanup.md
  - plugins/yellow-ruvector/.claude-plugin/plugin.json
  - plugins/yellow-ruvector/hooks/scripts/session-start.sh
  - plugins/yellow-ruvector/hooks/scripts/user-prompt-submit.sh
  - plugins/yellow-ruvector/hooks/scripts/pre-tool-use.sh
  - plugins/yellow-ruvector/hooks/scripts/post-tool-use.sh
severity: medium
---

# ruvector `.ruvector/` DB silently absent inside git worktrees

## Problem

When a Claude Code session runs inside a git worktree (e.g.
`.worktrees/pr-review-123/`), the ruvector MCP server and all four hook
scripts silently no-op. Recall returns no results, session-start context
is not injected, post-edit indexing never runs. The user sees a working
ruvector that does absolutely nothing.

## Root cause

Three independent facts compound:

1. **`.ruvector/` is gitignored.** `.gitignore` line 95 has
   `**/.ruvector/`. `git worktree add` creates the working directory from
   the index; gitignored entries are never present in a fresh worktree.
2. **The MCP server picks its store from its working directory.**
   ruvector's `getIntelPath()` only looks at `process.cwd()`; the
   `RUVECTOR_STORAGE_PATH` env var this doc originally blamed is not read
   by ruvector at all (the plugin no longer sets it). Since the 0.3.3
   plugin-managed install, `scripts/start-ruvector.sh` heals a linked
   worktree's `.ruvector` symlink and then `cd`s to the git toplevel before
   `exec`, so the server of a session started in a worktree uses the
   worktree's (symlinked, shared) store from the first call.
3. **Hooks fail-closed without error.** Every hook reads the same pattern
   (`session-start.sh:24`, etc.):
   ```sh
   PROJECT_DIR="${CWD:-${CLAUDE_PROJECT_DIR:-${PWD}}}"
   RUVECTOR_DIR="${PROJECT_DIR}/.ruvector"
   if [ ! -d "$RUVECTOR_DIR" ]; then json_exit; fi
   ```
   The directory is missing → silent `{"continue": true}` exit.

The MCP server is per-session (not global), so the brainstorm hypothesis
that "ruvector is global so it should work" was wrong.

## Fix

Inject an absolute symlink `${worktree}/.ruvector -> ${main_repo}/.ruvector`
during worktree creation. Three new helpers in `worktree-manager.sh`:

- `get_main_repo_root()` — uses `git rev-parse --git-common-dir` (NOT
  `--show-toplevel`, which returns the worktree root from inside a
  worktree) and strips the trailing `/.git`. Handles four output shapes:
  literal `.git` (relative, from main repo root), `*/.git` (absolute from
  worktree, or relative `../../.git` from a subdir), the bare-repo
  fallback, and the git<2.5 echo-back guard.
- `link_ruvector_db()` — idempotent: skips on existing symlink (`info`),
  skips on existing real directory (`warning`, preserves user's isolated
  DB), skips when main has no `.ruvector/` (no dangling links).
- `unlink_ruvector_link()` / `restore_ruvector_link()` — paired helpers in
  `worktree-manager.sh::cmd_cleanup`. The first does `[ -L ] && rm --` (no
  `-r`, no `-f`, no trailing slash; POSIX-safe; cannot follow into the main
  DB) and echoes the captured target. The second restores the symlink if
  `git worktree remove` then fails for OTHER reasons, so the still-present
  worktree stays functional.

`commands/worktree/cleanup.md` (the separate LLM cleanup command) inlines
the same pre-remove + restore-on-failure block at every no-`--force`
callsite (Cat 3 clean, Cat 4, Cat 5, Cat 7). For `--force` callsites
(Cat 3 dirty, Cat 6) no dance is needed — `git worktree remove --force`
skips the untracked-files check and unlinks the symlink as part of its
directory walk.

## Footguns to avoid

- **`rm -rf "$worktree/.ruvector/"` with trailing slash.** POSIX trailing
  slash on a symlink-to-directory dereferences the link — the trailing
  slash recursively deletes the main DB. Always use `rm --` on a
  `[ -L ]`-confirmed entry, no `-r`, no `-f`, no trailing slash. Source:
  https://github.com/nushell/nushell/issues/12453,
  https://tookmund.com/2022/04/importance-of-the-trailing-slash.
- **`git rev-parse --show-toplevel` from inside a worktree.** Returns the
  worktree root, not main. Symlinking to that path produces a
  self-referential dangling link. Use `--git-common-dir` instead.
- **Spawn-time working directory, not an env var.** The store is fixed
  when the MCP server starts, by the launcher's `cd` to the git toplevel.
  A pre-existing main session that later `cd`s into a worktree keeps
  writing to main directly — that's fine (it is the same shared store),
  but worth understanding. `RUVECTOR_STORAGE_PATH` is inert; do not
  reintroduce it.
- **Dangling symlink semantics in hook guards.** POSIX `[ -d X ]` on a
  dangling symlink returns false. So if the main `.ruvector/` is later
  deleted while a worktree symlink still points at it, hooks correctly
  no-op rather than error. Documented as the safe failure mode.

## Concurrent-write caveat (deferred)

Two simultaneous Claude Code sessions (one in main, one in a worktree, or
two worktrees) both spawn an MCP server process pointing at the same DB.
Two write paths exist:

1. Direct MCP writes to `intelligence.json` from per-session
   `hooks_remember` calls. (Path corrected 2026-07-17: storage is the flat
   `.ruvector/intelligence.json`, not `intelligence/memory.rvdb` — the
   rvdb path never existed on disk in any observed version.)
2. `pending-updates.jsonl` read-then-truncate from the memory-manager
   agent — interleaving sessions can silently drop entries.

**Observed live (2026-07-17):** this is not theoretical — a long-lived
MCP server process holding a pre-seed in-memory snapshot saved after a
CLI-side batch write and silently erased all 32 freshly seeded entries
(last-writer-wins, wholesale). Quiesce every ruvector process (sessions
AND lingering `ruvector mcp` servers) before any batch write that must
survive.

A `flock` wrapper at the plugin layer is **not viable**: both write paths
run inside the ruvector MCP server process, not in shell wrappers we
control. `flock`-ing the MCP server start serializes all MCP tool calls
and breaks UX. Posture: document only. Mitigation is behavioral —
avoid simultaneous Claude Code sessions with active memory writes against
the same project. Revisit if/when ruvector source confirms SQLite WAL
mode (which would already provide cross-process write safety).

## Why pre-remove + restore-on-failure (and why `--force` paths skip the dance)

`git worktree remove` (no `--force`) refuses to remove a worktree that
contains untracked files: `fatal: '<path>' contains modified or untracked
files`. The `**/.ruvector/` gitignore pattern (with trailing slash) only
matches directories, not symlinks-to-directories — so the injected
`.ruvector` symlink falls under "untracked file" from git's perspective
and would block every removal. The symlink MUST be pre-removed.

But pre-removing alone introduces a separate bug: when `git worktree
remove` then fails for OTHER reasons (dirty/locked worktree, no
`--force`), the worktree is left in place with its `.ruvector` symlink
already gone — silently breaking ruvector inside an active worktree (PR
\#366, Codex P1 review feedback). The fix: capture the link target
before unlinking, and `ln -s` it back if the removal exits non-zero. This
keeps cleanup atomic from the user's point of view — either the whole
tree (symlink included) is gone, or the whole tree (symlink included)
remains usable.

For `--force` paths (`git worktree remove --force`) the dance is
unnecessary. `--force` skips the untracked-files check, and git's
`dir.c::remove_dir_recurse` walks the worktree using `lstat()` +
`unlink()` per entry — symlinks are unlinked, never followed (stable
since git 2.17, commit cc73385, across Linux and macOS, because git uses
its own POSIX C `lstat`/`unlink`, not the platform's `rm`).

POSIX-safety on the `rm` side: `rm` without `-r`/`-f` on a `[ -L
]`-confirmed entry can never traverse the link target.

## Security analysis

The symlink target is derived from `git rev-parse --git-common-dir`,
never from user input. The branch name is pre-validated by
`worktree-manager.sh::validate_name` (rejects `..`, leading `/`, `~`,
allows `[a-zA-Z0-9._/-]`). No injection vector. The symlink lives at a
deterministic path inside the validated worktree directory. Cleanup uses
`[ -L ]`+`rm --` only — no recursive deletion can ever traverse into the
main DB.

## Rollback

If this PR is reverted, symlinks remain in any worktrees created during
the rollout window. They resolve correctly to the main DB (still useful)
and are removed naturally when `git worktree remove` deletes the worktree
directory (POSIX `unlink` on the symlink entry). No data migration
required.

## Addendum (2026-07-17): the failure mode is worse than "silent no-op", and a second heal layer now exists

Observed live in worktree `.claude/worktrees/ruvector` (created by Claude
Code's native worktree tooling, NOT `worktree-manager.sh` — so the
injection above never fired): `.ruvector` was absent at session start, and
the session's MCP server did **not** merely no-op. Two compounding facts:

1. The unpinned `npx ruvector mcp start` resolved a stale **global 0.2.25**
   binary, whose `getIntelPath()` — lacking 0.2.34's `.claude`-dir check —
   fell back to the **machine-global `~/.ruvector/intelligence.json`** when
   the project dir had no `.ruvector/` at first use, and cached that choice
   for the process lifetime.
2. Every `hooks_remember`/`hooks_recall` MCP call in such a session
   silently read/wrote the cross-project global store — worse than the
   documented no-op, because writes LOOK successful and pollute a store
   shared by every project on the machine.

Fixes shipped with the I1 error-fix-memory PR: the npx spec is pinned
(`npx -y ruvector@0.2.34 mcp start`, via `catalog/plugins/yellow-ruvector.json`
→ generated `plugin.json`), `install.sh` defaults to the same version, and
`session-start.sh` now performs a **store-heal** — if the session runs in a
git worktree whose main checkout has `.ruvector/` and the local entry is
missing, it creates the symlink itself before the MCP server can cache a
fallback path. The worktree-manager injection above remains the primary
mechanism; the hook heal covers worktrees created by any other tooling.

### Follow-up (same day): `ln -s` alone doesn't heal a dangling symlink

`test -e` and `ln` disagree about a dangling symlink, and that gap
silently defeated the heal above for one specific case. `[ -e
"$RUVECTOR_DIR" ]` (like `-d`, and like `touch`) *dereferences* the
symlink and reports on the target — a dangling symlink's target is
missing, so `-e` says "false" (nothing here). But plain `ln -s TARGET
LINKNAME` (no `-f`) checks the NEAR end: any existing directory entry
at `LINKNAME`, symlink or not, makes it fail `EEXIST`. So the heal's
outer guard correctly entered the branch (`-e` said "nothing there"),
but the `ln -s ... 2>/dev/null || warn` call then failed on the
dangling link every session — the warning looked identical to any
other "couldn't link" cause, the symlink itself was never repaired,
and the process kept resolving the stale global-store fallback the
heal exists to prevent.

**Fix:** `ln -sfn` — `-f` removes the existing destination entry first
(clearing the dangling link), `-n` treats a destination that is already
a symlink as the file to replace rather than a directory to write
inside. The branch that reaches this call is now also gated to skip ANY
pre-existing non-symlink entry — plain directory or regular file —
entirely (warn-only — it may hold real per-worktree data, same
preservation rule as `worktree-manager.sh`'s `link_ruvector_db`) so the
force-replace only ever touches an absent path or an existing symlink,
never a real directory or file.

**General rule:** `-e`/`-d` (and `touch`) dereference a symlink and
report on the far end; `ln` (without `-f`) and `mkdir` check the near
end — any existing directory entry at that exact path — and fail
regardless of what it points to. A dangling symlink is "doesn't exist"
to the former and "already exists" to the latter. When a self-healing
script needs to tell "truly absent" from "a broken pointer" from "a
real file already there," add `[ -L "$path" ]` (lstat, never
dereferences) to the guard — each of the three states needs different
handling (create, force-relink, warn-and-preserve).

New bats coverage in `plugins/yellow-ruvector/tests/session-start.bats`:
dangling-symlink heal, plain-directory warn-and-preserve, no-op when the
main checkout also lacks `.ruvector`, and a stubbed-git fallback for
git < 2.31 (no `--path-format` support).

## References

- Brainstorm: `docs/brainstorms/2026-05-05-ruvector-worktree-db-sharing-brainstorm.md`
- Plan: `plans/ruvector-worktree-db-symlink.md`
- git source — `dir.c::remove_dir_recurse`:
  https://github.com/git/git/blob/master/dir.c
- git commit cc73385 (`worktree remove` introduction, 2.17.0):
  https://github.com/git/git/commit/cc73385cf6c5c229458775bc92e7dbbe24d11611
- git docs — `git rev-parse --git-common-dir`:
  https://git-scm.com/docs/git-rev-parse
- pre-commit precedent for git<2.5 fallback:
  https://github.com/pre-commit/pre-commit/pull/2252
- POSIX `symlink(7)` — rm-without-r-on-symlink semantics:
  https://linux.die.net/man/7/symlink
- Trailing-slash footgun: https://tookmund.com/2022/04/importance-of-the-trailing-slash
- nushell #12453 — canonical example of the `rm -r link/` footgun:
  https://github.com/nushell/nushell/issues/12453
