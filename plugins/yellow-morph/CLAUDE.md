# yellow-morph Plugin

Intelligent code editing and search via Morph Fast Apply and WarpGrep.

## MCP Server

- **morph** — Stdio transport via `scripts/start-morph.sh`, which runs
  `node @morphllm/morphmcp@0.8.181` from a per-user install in
  `${CLAUDE_PLUGIN_DATA}/node_modules/`.
- Requires a Morph API key configured via plugin `userConfig` (Claude Code
  prompts for it at plugin-enable time and stores it in the system keychain
  or `~/.claude/.credentials.json`). No shell `export MORPH_API_KEY` required,
  and no Claude Code restart needed after setup.
- Tools: `mcp__plugin_yellow-morph_morph__edit_file`,
  `mcp__plugin_yellow-morph_morph__codebase_search`
- Lifecycle: starts on first MCP tool call, shuts down on session end
- First-ever call may be slow (20-40s cold start: `npm ci` runs once to
  install morphmcp into the plugin data dir). A SessionStart hook
  (`hooks/scripts/prewarm-morph.sh`) runs the same install in parallel so
  the wait usually happens at session start instead of on first MCP call.
  Subsequent sessions reuse the cached install and start in seconds.

## Tool Preference Rules

### edit_file (Fast Apply) vs built-in Edit

- Prefer `mcp__plugin_yellow-morph_morph__edit_file` when the change spans 3+
  non-contiguous lines OR when the target file exceeds 200 lines
- Continue using built-in Edit for small, precise single-line replacements where
  the exact old_string is known and unique
- Never use `mcp__plugin_yellow-morph_morph__edit_file` for non-code files (.md,
  .json, .yaml, .yml, .toml, .env, .xml, .ini, .cfg) — always use built-in Edit
  for these
- Fast Apply accepts "lazy edit snippets" with `// ... existing code ...`
  markers — the AI specifies what changes, morph handles the merge
- Scales to 1,500-line files at 99.2% accuracy

### codebase_search (WarpGrep) vs built-in Grep

- Prefer `mcp__plugin_yellow-morph_morph__codebase_search` for
  intent-based queries ("how does authentication work?", "find error handling
  for payment failures", "what calls this function?")
- Continue using built-in Grep for exact pattern matching (regex, literal
  strings, known function names)
- WarpGrep runs in an isolated context window — does not pollute main context
- Completes in 3.8 steps average (sub-6 seconds)
- Auto-excludes node_modules, vendor, build output, .git

## Domain Separation: WarpGrep vs ruvector

When both yellow-morph and yellow-ruvector are installed:

- **WarpGrep** = "find code I haven't seen" — intent-based discovery, stateless,
  no indexing. Use for exploring unfamiliar code, finding callers, blast radius,
  and intent queries.
- **ruvector** = "recall something I learned before" — persistent memory,
  similarity search, indexed. Use for recalling past learnings, finding similar
  patterns, and session memory.

Routing rules:

- Discovery query about unseen code →
  `mcp__plugin_yellow-morph_morph__codebase_search`
- Recall query about past learning or similar pattern → ruvector tools
- If ruvector is not installed → WarpGrep handles all code search

## Graceful Degradation

- If `mcp__plugin_yellow-morph_morph__edit_file` fails (API error, timeout,
  credits exhausted): fall back to built-in Edit tool. Note the fallback
  briefly.
- If `mcp__plugin_yellow-morph_morph__codebase_search` fails: fall back
  to built-in Grep. Note the fallback briefly.
- If no Morph API key is configured (userConfig not answered and no shell
  `MORPH_API_KEY` fallback): MCP server does not start. All workflows continue
  with built-in tools. No error. `/morph:status` reports `OFFLINE`.
- Morph is an enhancement, never a dependency. No workflow should block on morph
  tool availability.

## Security and Privacy

- **Data transmission:** Both `mcp__plugin_yellow-morph_morph__edit_file` and
  `mcp__plugin_yellow-morph_morph__codebase_search` send code to
  Morph's API servers (api.morphllm.com)
- **Data retention:** Free/Starter tiers retain data for 90 days. Enterprise
  offers zero-data-retention (ZDR) mode.
- **Sensitive files:** Do not use WarpGrep to search files that may contain
  secrets (.env, credentials.json, private keys). Use built-in Grep for these.
- **API key:** Transmitted via headers (standard HTTPS). Never display in full.
  Setup shows only the first 4 characters for verification.
- **Privacy details:** https://morphllm.com/privacy

## Plugin Components

### Commands (2)

- `/morph:setup` — Check prerequisites, configure API key, verify MCP server
- `/morph:status` — Show API health and MCP tool availability

## Git Operations

This plugin does not perform git operations. Graphite commands and git workflows
do not apply.

## Install Architecture

- `lib/install-morphmcp.sh` is the shared primitive library sourced by the MCP
  wrapper (`scripts/start-morph.sh`), the SessionStart prewarm hook
  (`hooks/scripts/prewarm-morph.sh`), and `/morph:setup`.
- Install lock: `${CLAUDE_PLUGIN_DATA}/.install.lock` (`mkdir`, held by whoever
  links its already written `pid` file in first, since uutils `mkdir` is not
  exclusive under a race; stale-PID recovery, which leaves a lock alone once
  its pid, inode or mtime has changed, runs under a `.install.lock.reclaim.*`
  marker so that one waiter at a time clears a holding, and where a missing or invalid `pid`
  counts as stale only when it is unchanged a second later). The wrapper waits 20s, then
  fails and tells the user to `rm -rf` it — the most likely cause of "morph MCP
  won't start". The lock is released explicitly before `exec` because bash EXIT
  traps do not survive exec.
- SessionStart contract: manifest `timeout: 5`; every code path must print
  `{"continue": true}` or session startup blocks. Hook config lives in
  `catalog/plugins/yellow-morph.json` and is generated into `plugin.json` by
  `pnpm generate:manifests` — do not add `hooks/hooks.json`.
- `plugin.json` MCP env sets `DISABLED_TOOLS=github_codebase_search` and
  `WORKSPACE_MODE=true`. The installer passes HOME, PATH, proxy and CA settings
  and selected npm config names to `npm ci` under `env -i`. Keep the allowlist
  in `lib/install-morphmcp.sh` narrow because lifecycle scripts inherit it.
- `tests/shell-compat/` drives the lock and the `npm ci` environment under bash
  and zsh; the wrapper itself has no automated test.
- **Shell libraries and zsh:** `lib/install-morphmcp.sh` is dual-shell
  (Tier 4) because `/morph:setup` sources it into the user's shell, often
  zsh; `tests/shell-compat/` runs its driver under bash and zsh. Keep it
  free of bash-only constructs (CONTRIBUTING.md "Bash and zsh").

## Prerequisites

- ripgrep (`rg`) installed — required by WarpGrep for local search
- Node.js 22.22.0 or later — the wrapper runs `npm ci` into
  `${CLAUDE_PLUGIN_DATA}` and then `exec node …/@morphllm/morphmcp/dist/index.js`
  (no npx)
- Morph API key — answer the `userConfig` prompt at plugin-enable time
  (obtain a key from https://morphllm.com). A shell `MORPH_API_KEY` export
  remains supported as a fallback for power users.
- Network egress to api.morphllm.com (port 443)

## Cost Considerations

- Fast Apply: ~2,000-5,000 credits per edit (~$0.001-$0.005)
- WarpGrep: ~500-2,000 credits per search (~$0.001)
- Free tier: 250K credits/month, 200 requests/month
- Prefer built-in Edit and Grep for trivial operations to conserve credits

## Known Limitations

- Both tools require network connectivity — no offline mode
- Free tier: 250K credits, 200 requests/month (may exhaust in 1-3 active
  sessions)
- WarpGrep timeout: 30s default (configurable via MORPH_WARP_GREP_TIMEOUT env
  var)
- edit_file is not suitable for non-code files (configs, markdown, YAML)
- First install may take 20-40s (`npm ci` installs `@morphllm/morphmcp` into
  `${CLAUDE_PLUGIN_DATA}/node_modules/`); subsequent sessions reuse the cached
  install
- Code is sent to Morph's API — not suitable for air-gapped environments
