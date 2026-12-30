# yellow-ruvector

Persistent vector memory and semantic code search for Claude Code agents via
[ruvector](https://github.com/ruvnet/ruvector).

## Installation

```
/plugin marketplace add KingInYellows/yellow-plugins
/plugin install yellow-ruvector@yellow-plugins
```

## Quick Start

```bash
# Set up ruvector in your project
/ruvector:setup

# Index your codebase for semantic search
/ruvector:index

# Search by meaning, not just keywords
/ruvector:search "authentication logic"

# Record a learning for future sessions
/ruvector:learn "Always mock JWT tokens with future expiry in tests"

# Check ruvector health
/ruvector:status
```

## Commands

| Command                         | Description                                            |
| ------------------------------- | ------------------------------------------------------ |
| `/ruvector:setup`               | Verify/install the plugin-managed ruvector and initialize `.ruvector/` |
| `/ruvector:index [path]`        | Index codebase for semantic search (always repo-wide; `path` only narrows the preview) |
| `/ruvector:search <query>`      | Search codebase by meaning using vector similarity     |
| `/ruvector:status`              | Show health, DB stats, queue, and embedder provenance  |
| `/ruvector:learn [description]` | Record a learning, mistake, or pattern                 |
| `/ruvector:memory [filter]`     | Browse and search stored memories                      |
| `/ruvector:related <file>`      | Files most often edited together with a file (co-edit history) |
| `/ruvector:seed-solutions`      | Seed ERROR-FIX memory from `track: bug` solution docs  |

## Embedder provenance (`/ruvector:status`)

Step 6 compares the store's `embeddingProvenance` stamp against the active
embedder reported by `hooks reembed --dry-run`. Verdicts:

- **`FRESH`** — No store file, or no stamp and no vectors yet
- **`UNSTAMPED`** — Vectors exist but no stamp; writes are refused
- **`OK`** — The five enforced fields match (`embedderKind`, `modelId`,
  `dimension`, `normalize`, `prefixPolicy`); extra stamp keys are ignored
- **`MISMATCH`** — At least one enforced field differs; run the printed
  `hooks reembed` + restart steps
- **`UNKNOWN`** — Cannot compare safely (no GNU-compatible `timeout`/`gtimeout`
  on PATH, dry-run timeout/SIGKILL/nonzero exit, older CLI without object
  `targetProvenance`, or jq compare failure). Exit 137 is reported as SIGKILL
  without assuming the 90 s deadline elapsed.

When `hooks_remember` is refused (ADR-210) but recall still works, start
here — `PROVENANCE: MISMATCH` / `UNSTAMPED` prints the remediation block.

## Agents

| Agent                      | Trigger                                                               |
| -------------------------- | --------------------------------------------------------------------- |
| `ruvector-semantic-search` | "Find similar code", "search by concept", "where is X implemented"    |
| `ruvector-memory-manager`  | "Remember this", "what did we learn about X", "flush pending updates" |

## How It Works

- **Semantic search:** Code is chunked and embedded using all-MiniLM-L6-v2 (384
  dims). Search queries are embedded and compared via vector similarity.
- **Agent memory:** Learnings are stored through `hooks_remember(content, type)`
  and retrieved with `hooks_recall(query, top_k)`.
- **Co-edit tracking:** `PostToolUse` on Edit/Write/MultiEdit notes which
  files one session edits within a minute of each other and counts those
  pairs in `.ruvector/coedit.json` (plugin-owned, jq only). The first time a
  session edits a file, `PreToolUse` mentions up to 3 files usually edited
  with it (seen together at least 3 times). "First time" is tracked for the
  session's 200 most recently suggested files, so a file edited again after
  more than 200 others were suggested can be mentioned again. `/ruvector:related <file>` lists
  up to 50 by count. Hooks no longer write memories; recalled and suggested text is
  untrusted reference context.
- **Error→fix memory:** `/ruvector:seed-solutions` imports a repo's
  `track: bug` solution docs as `ERROR-FIX:` entries so debugging and
  review flows can recall past fixes semantically. Seeding is manual —
  re-run it after new solution docs land.
- **Session recall:** at session start, the hook injects the last successful
  background refresh for this store (results scoring 0.3 or
  more, as plain bullets, under 2 KB) as untrusted reference context, then
  refreshes it in the background for the next session. The session start
  never waits for the model load. Set `RUVECTOR_RECALL_MIN_SCORE` (0-1) to
  move the floor. Ordinary writes keep the cache warm. A replacement store,
  a remount with a new device ID, or switching between GNU and BSD `stat`
  can leave the first session without cached results. Each new key gets its
  own refresh. A linked worktree can refresh the cache when its link
  points directly to the absolute physical store path. Relative or
  indirect links can still read a verified cache. Use the main checkout
  to refresh it. The worker discards a result when the store identity or
  worktree link changes. Moving the store, main checkout or an ancestor of
  the link target away and back can leave a change time that reveals the
  move. The worker keeps the old cache if it detects this or if both the
  store directory and its parent change. An
  ordinary file creation in just one directory can still refresh the cache.
  A refresh must contain one JSON object. The worker keeps the old cache
  if the fields it would save exceed 65,536 bytes including the final newline.
  Among workers using the shared lock, only the latest launch can publish.
  A worker from before a live upgrade may still write the same cache.
  The next refresh is normally due 60 seconds after launch.
  A busy lock or slow stamp check skips launch and keeps cached context.
  Only the detached publisher retries a busy lock, once after 0.2 seconds.
  With `flock`, the empty `.refresh.lock` file stays in place between uses.
  Without it, the hook uses a directory at the same path that names its owner
  process. The next due refresh removes that directory once the owner has
  exited. If a lock names no owner or another host, or `flock` is no longer
  installed, stop all sessions and workers using the cache before moving the
  abandoned lock aside.
  A timeout during Git discovery leaves missing or dangling links alone.
  A stalled compatibility check for GNU `timeout` falls back to the
  portable watcher.
  If discovery or store validation times out, or a key lookup fails, the
  hook skips cached recall and refresh and logs `store identity unavailable`
  once on stderr. Check
  that `stat` reports a birth time and `cksum` works. A busy filesystem can
  also trigger this warning if any directory lookup during validation or
  either utility exceeds its 0.2 second budget. An absent or rejected
  store stays quiet.
- **MCP integration:** ruvector runs as a stdio MCP server, discovered via
  ToolSearch. `scripts/start-ruvector.sh` starts it from the git toplevel, so
  sessions launched from a subdirectory or a new worktree use the project
  store.
- **Plugin-managed install:** the plugin pins ruvector in its own
  `package.json`/`package-lock.json` and installs it into the plugin data
  dir on first use (a SessionStart hook does this in the background). The MCP
  server and every hook run that one copy — no global `npm install -g`, and
  no version skew between them. The launcher and background job share
  locks for installation and model downloads. A warm-up that loses the
  lock before handoff skips the download. If setup is busy, let the
  current job finish before retrying.

## Requirements

- Node.js 20 or later (ruvector 0.3.3)
- npm (for the first install) and network access for the first install and
  the first ONNX model download (~90MB)
- jq

## Configuration

Storage is in `.ruvector/` at the project root (automatically gitignored). No
external services or API keys required.

## Troubleshooting

| Issue                | Solution                                                 |
| -------------------- | -------------------------------------------------------- |
| "ruvector not found" / hooks do nothing | Run `/ruvector:setup` (installs into the plugin data dir; Node 20+) |
| "ONNX model unavailable or unverified (offline?): starting without hooks_recall, hooks_remember and hooks_pretrain" | The ONNX model could not download; the next session with network restores recall and writes |
| Old memories missing after upgrading | A store in a subdirectory from older sessions — `/ruvector:status` lists it as `nested store:` |
| Empty search results | Run `/ruvector:index` first                              |
| Slow first search    | Normal — MCP cold start takes 300-1500ms                 |
| MCP server fails to start on a first install ("timed out after 20s waiting for another ruvector install") | Run `/ruvector:setup` to install first. On a slow network raise `MCP_TIMEOUT` (milliseconds, default 30000) and `RUVECTOR_INSTALL_WAIT` (seconds, default 20) together, e.g. `60000` and `50`. With `MCP_TIMEOUT` unset, the observed spawn-to-handshake window is about 26 s |
| Queue growing large  | Check `/ruvector:status`; ask Claude to flush it with the `ruvector-memory-manager` agent, which first reports what it would flush so you can approve (no hook drains the queue) |
| Cursor blocks Shell / edits | Re-run `/ruvector:setup`, then start a new Cursor session |
| `hooks_remember` refused / "store is hash-embedded" at session start | Run `/ruvector:status` — `PROVENANCE: MISMATCH` / `UNSTAMPED` prints the `hooks reembed` + restart steps (status diagnoses; the reembed + restart is the fix) |

`ruvector hooks init` writes empty-stdout PreToolUse commands into
`~/.claude/settings.json`. Cursor treats that as invalid JSON and blocks
Shell and file edits. `/ruvector:setup` wraps those commands with dual-client
allow JSON. Do not re-run `ruvector hooks init` afterward. Its other entries
(`hooks post-edit`, `post-command`, `session-start`, …) run the global binary
and can stamp a fresh store hash; `/ruvector:setup` lists them and, after
asking, removes them (a `settings.json.bak-<time>` backup is kept).

### Interrupted queue flush

If processing stopped before every entry was accounted for, avoid a plain
`finish`. It treats every line outside the failure list as complete. If you
know which lines of `entries.jsonl` were stored, add `--done <lines>` (such as
`1-40,42`, or `none`) after the digest. `finish` then clears only those and
keeps the entries that were never tried. Otherwise cancel the flush.

Let the memory manager handle the queue. If the worker has stopped and left a
lock, run the installed helper from the affected project. Substitute the
absolute path to the installed yellow-ruvector plugin and the digest
approved for the interrupted flush.

```bash
bash "/absolute/path/to/yellow-ruvector/scripts/queue-flush.sh" cancel '<approved-digest>'
```

This keeps the whole queue, so check for writes
that already succeeded before approving a retry.

The lock is `.ruvector/pending-updates.lock` in the checkout that owns the
queue, which is the main checkout when you work in a linked worktree. Look
inside it before any cleanup:

- **`moved.jsonl` is there.** It may be the only copy of the queue. Preserve
  the lock directory and reconcile that copy with any newer queue entries
  first. `cancel` refuses to run while it exists.
- **You no longer have the approved digest.** Read it from the `digest` file.
  The digest that `check` prints describes the current queue, so it does not
  match once another entry was added.
- **There is no `digest` file.** The flush stopped while it was starting, and
  `cancel` cannot clear the lock. The queue itself is unchanged. Once you are
  sure that no flush is running, move the lock directory aside.

## License

MIT
