# yellow-research Plugin

Deep research plugin with 6 bundled MCP servers. Three workflows:
`/research:code` (inline, fast), `/research:deep` (multi-source, saved to
`docs/research/`), and `/flow:deepen-plan` (enrich plans with codebase +
external research).

## MCP Servers

All tool names follow `mcp__plugin_yellow-research_<server>__<tool>`.

### perplexity — `userConfig.perplexity_api_key`

- `perplexity_ask` — Quick factual answers
- `perplexity_search` — Web-grounded search
- `perplexity_research` — Deep multi-source research
- `perplexity_reason` — Step-by-step reasoning

### tavily — `userConfig.tavily_api_key`

- `tavily_search` — Real-time web search
- `tavily_extract` — Extract content from URLs
- `tavily_crawl` — Systematic site crawl
- `tavily_map` — Structured site map
- `tavily_research` — Deep research mode

### exa — `userConfig.exa_api_key`

Default-on tools (enabled by EXA by default):

- `web_search_exa` — General neural web search
- `get_code_context_exa` — Code examples, GitHub, Stack Overflow, docs

The `tools=` argument lives in `scripts/start-exa.sh` (not `plugin.json`) and
currently enables all seven exa tools, including these heavier ones:

- `company_research_exa` — Company/org research
- `web_search_advanced_exa` — Full-control search with date/domain filters
- `crawling_exa` — Full content of a specific URL
- `deep_researcher_start` and `deep_researcher_check` — Listed by the pinned
  server, but both use the [retired Research API](https://exa.ai/docs/reference/deprecations#research-api)
  (HTTP 410). A start reservation alone does not confirm a job exists.

### parallel — OAuth (auto-managed by Claude Code)

- `createDeepResearch` — Launch async research; returns task ID
- `createTaskGroup` — Parallel enrichment for multiple items
- `getResultMarkdown` — Retrieve completed research report
- `getStatus` — Poll async task status before retrieving results

### ceramic — OAuth 2.1 (auto-managed by Claude Code; first use opens browser)

- `ceramic_search` — Lexical web search ([pricing](https://www.ceramic.ai/pricing)).
  Pay-as-you-go allows 20 queries per second across the organization.
  English only, keyword queries, optional `maxResults`
  (1–20) and `maxDescriptionLength` (1,000–8,000 characters).

The Ceramic MCP at `https://mcp.ceramic.ai/mcp` authenticates via OAuth 2.1 —
**no API key in plugin.json**, same shape as `parallel`. Browser pops on first
`ceramic_search` use; token cached and auto-refreshed thereafter.

No Ceramic API key is read anywhere: `/research:setup` and `/setup:all` decide
Ceramic availability from `ceramic_search` visibility alone. On WSL or headless
hosts where the browser callback fails, authenticate with
`claude mcp login plugin:yellow-research:ceramic --no-browser` in a separate
terminal — it needs a TTY, so never run it through `!` or the Bash tool, and
paste the callback URL (a one-time code) only into that terminal.

Ceramic is **lexical**, not semantic — Perplexity/Tavily/EXA-neural still handle
conversational queries and synthesis. The research-conductor, code-researcher
and yellow-core best-practices-researcher agents send 2–3 short keyword variants
per lookup with `maxDescriptionLength: 1000`, and fall through to the other
providers when Ceramic is unavailable or fewer than 3 results contain the
query's main entity plus at least one other distinctive term.
`result.totalResults` is not a relevance signal: Ceramic returns up to 10
results for almost any query. See
`https://docs.ceramic.ai/api/search/best-practices.md`.

### deepwiki — No API key (public repos only)

- `ask_question` — AI-powered Q&A about a repository's indexed wiki
- `read_wiki_structure` — list documentation topics for a repository
- `read_wiki_contents` — view full documentation for a repository

The DeepWiki MCP at `https://mcp.deepwiki.com/mcp` is a public, no-auth HTTP
endpoint — same shape as `parallel`, no OAuth or API key needed. Public repos
only; there is no private-repo path through this server. `/devin:wiki`
(yellow-devin) is a backward-compatible entrypoint that discovers these tools
via ToolSearch and calls them if yellow-devin is still installed alongside
yellow-research — DeepWiki's canonical home is here.

## Request allowance

The optional `scripts/research-budget.py` launcher runs a single `research:deep`
or `flow:deepen-plan` workflow with a provider request allowance, including the
native Exa and Tavily connectors. The local probe uses a separate budget,
read-only project and profile mounts, and disposable `TMPDIR` space for startup
hooks. Bubblewrap and libseccomp isolate host services. Only the allowed request
may dispatch. Claude must block the exhausted request and a simulated hook
process failure. The launcher reports reservations, host results including
failures, pending requests and budget refusals by provider on exit. Its
`async_requests` counts Exa and Parallel starts, polls, fetches and refusals
separately. Missing results stay pending and consume a slot. When a budgeted run
exhausts its allowance, use the evidence already collected. Only the user can
extend the allowance with a fresh answer to the launcher's terminal prompt.
Queued input and invalid entries leave the allowance unchanged.

## Conventions

- **Slug format:** `[a-z0-9-]` only, max 40 chars, auto-generated from topic
- **Output path:** `docs/research/<slug>.md` (dir created if missing)
- **Code research:** Always inline — never saves a file
- **Deep research:** Always saves — suggests `/flow:compound` for major findings
- **Graceful degradation:** Skip unavailable MCPs; continue with rest
- **Slug collisions:** Append `-2`, `-3` suffix if file exists
- **After install:** Verify actual tool names with ToolSearch — never trust
  LLM-generated names. MCP names in agents/commands may need updating.

## Plugin Components

### Commands

- `/research:setup` — Check which API keys and MCP sources are configured and
  active
- `/research:code [topic]` — Inline code research: delegates to code-researcher,
  returns synthesized answer in-context. No file saved.
- `/research:deep [topic]` — Multi-source deep research: conductor decides
  fan-out strategy, saves to `docs/research/<slug>.md`.
- `/flow:deepen-plan [plan path]` — Enrich an existing plan with codebase
  validation and external research, annotating inline. Optional step between
  `/flow:plan` and `/flow:work`.

### Agents

- `research-conductor` — Routes /research:deep queries. Triages complexity
  (simple/moderate/complex) and dispatches parallel or sequential queries.
- `code-researcher` — Inline code research. Routes by query type: library docs →
  Context7, code examples → EXA, recent → Perplexity.

### Skills

- `research-public-repo` — Shared read-only public repository Q&A with DeepWiki,
  inline status/answer/source JSON and a flat packaged contract. Discover host
  tool names; do not read credentials, upload local code, invoke other sources,
  save reports or dispatch agents. Codex's selected slice exports only DeepWiki
  and omits Claude credential-status hooks and userConfig expansion.
- `research-patterns` — Reference conventions for authoring yellow-research
  output: slug naming, report format, save location, source selection, API key
  setup, graceful degradation, and when to compound findings.
- `library-context` — Canonical fallback chain for library documentation lookup
  (context7 → EXA → WebSearch); preloaded by within-plugin `code-researcher` via
  `skills:` frontmatter, inlined verbatim by cross-plugin consumers (initial:
  yellow-core `best-practices-researcher`). Sibling `reference.md` holds
  implementer notes (distribution rationale, the RULE 13 drift lint — shipped in
  `scripts/validate-agent-authoring.js` — and the tier1/tier2 cache lookup +
  runtime-writeback API); read on demand, not auto-injected by `skills:`
  preload.

## Optional ast-grep CLI

`code-researcher` (and yellow-debt's duplication and complexity scanners) run
the `ast-grep` CLI through Bash for structural code search when
`command -v ast-grep` succeeds, and fall back to Grep otherwise. It is a plain
binary, not an MCP server: no uv, Python, or restart is involved.
`/research:setup` offers `scripts/install-ast-grep.sh` (npm `@ast-grep/cli`);
alternatives are `brew install ast-grep`, `cargo install ast-grep --locked`, or
`pip install ast-grep-cli`. Agents check for `ast-grep` only, since `sg`
collides with shadow-utils on Linux. `research-conductor` has no Bash, so it
routes repo-local AST questions to `/research:code`.

**Write permission and temp files.** `code-researcher` holds `Write` solely to
save ast-grep values (`pattern`, `lang`, `target` or `rule`). A tool grant
cannot be path-scoped, so the limit is an instruction in the agent: write only
into the directory the first recipe block prints, and never save research output
(results stay inline). The first block creates a `mktemp -d` values directory
under TMPDIR, records it under a per-search token in a 0700 directory
(`$XDG_RUNTIME_DIR` or `~/.cache`, under `yellow-ast-grep`), and prints the
directory and token. The agent puts that token, and nothing else, into the
second block, which finds the values directory through the token's record, reads
the values as data, runs ast-grep with a trusted `-c` config, deletes only its
own files plus the empty directory (never `rm -rf`) and drops the record.
Concurrent searches never share state; a record older than 15 minutes counts as
abandoned. See `docs/security.md` "ast-grep value files".

## Required Credentials

Each of the three API keys (perplexity, tavily, exa) is **optional** — the
plugin degrades gracefully when any are missing. Each key is declared as an
optional sensitive `userConfig` field in `plugin.json`. On first enable (or
after `claude plugin update yellow-research`), Claude Code prompts for each key.
Answer the prompts for the sources you want; dismiss the others. Values are
stored in the system keychain (or `~/.claude/.credentials.json` at 0600 perms on
minimal Linux).

Each MCP server is launched via a thin wrapper in `scripts/start-<server>.sh` that
resolves the API key with the following precedence:

1. `userConfig` value (preferred — keychain-encrypted)
2. Shell env fallback: `PERPLEXITY_API_KEY`, `TAVILY_API_KEY`, `EXA_API_KEY`

This means power users who already export the keys in their shell rc do not have
to re-enter them via `userConfig`. If both are set, `userConfig` wins. If
neither is set, the wrapper unsets the empty value so the MCP package sees
"absent" not "explicitly empty"; behavior then differs by server. Perplexity's
MCP hard-fails at startup so its tools are unavailable, while Tavily and EXA
start successfully and surface a runtime error on the first tool call.

**Scope note (security):** the resolved API key is exported into the MCP process
environment and is therefore visible to any subprocess the MCP server spawns
(e.g., a `node` child or a tool that shells out). This matches the morph and
other-MCP precedent, but consumers handling high-sensitivity keys should prefer
the `userConfig` keychain path over shell exports — the keychain isolates the
value to Claude Code's substitution engine and keeps it out of generic
shell-process leaks.

The **parallel** server uses OAuth — Claude Code handles authentication
automatically (no API key needed). You'll be prompted to authorize on first use.

## Required Dependencies

- **yellow-core >= 1.17.1** (`dependencies` in `plugin.json`, `optional: false`)
  — `hooks/write-credential-status.sh` (SessionStart, 3s budget) sources
  `yellow-core/lib/credential-status.sh` to emit `credential-status.json` for
  `/setup:all` and pre-warm the Context7 cache; it no-ops without yellow-core.

## Testing

`bats tests/` from the plugin directory — `context7-cache.bats`,
`resolve-mcp-key.bats` (the shared key resolver `scripts/lib/resolve-mcp-key.sh`
that all three MCP wrappers source), `ast-grep-recipe.bats`,
`has-userconfig.bats` and `write-credential-status.bats`.

The broker tests in `research-budget.bats` run without bubblewrap. Only the
launcher fixtures require bubblewrap with private network, IPC and process
namespaces plus libseccomp 2.5 or newer. The required Linux CI job sets
`YELLOW_RESEARCH_REQUIRE_BWRAP=1` to fail if it is unavailable.

## Optional Dependencies

These external tools improve research quality but are not required:

- **Context7 MCP (user-level)** — provides `mcp__context7__resolve-library-id`
  and `mcp__context7__query-docs` for official library docs. Used by
  `/research:code` for library queries; falls back to EXA when absent. Install
  at user level: `/plugin install context7@upstash` (or via Claude Code MCP
  settings UI). yellow-core no longer bundles context7 (removed 2026-04-29 to
  avoid the dual-OAuth pop-up issue when users had context7 at user level too).
- **yellow-core plugin** — provides the `repo-research-analyst` agent used by
  `/flow:deepen-plan` for codebase validation. Skips codebase research if not
  installed. Install: `/plugin marketplace add KingInYellows/yellow-plugins`
  (select yellow-core)
- **grep MCP** — provides `mcp__grep__searchGitHub` for GitHub code search via
  grep.app (web-based GitHub search). This is distinct from the optional
  ast-grep CLI, which does local AST-based code search. Used by `/research:code`
  and `/research:deep`. No API key required. Configure globally in Claude Code
  MCP settings.
- **yellow-morph plugin** (preferred) — provides WarpGrep
  (`mcp__plugin_yellow-morph_morph__codebase_search`) for agentic codebase
  search. Replaces the global `filesystem-with-morph` MCP. When both are
  installed, yellow-morph's plugin-namespaced tool is preferred. Install:
  `/plugin marketplace add KingInYellows/yellow-plugins` (select yellow-morph)
- **filesystem-with-morph MCP** (legacy) — provides WarpGrep
  (`mcp__filesystem-with-morph__codebase_search`) for agentic codebase and
  GitHub search. No API key required. Configure globally in Claude Code MCP
  settings. When yellow-morph is installed, prefer the plugin-namespaced tool
  instead.

Without these, the plugin degrades gracefully: Context7 falls back to EXA,
`searchGitHub` is simply skipped, deepen-plan runs external research only.
`/research:setup` reports all optional sources as UNAVAILABLE with install
instructions.

## Git Operations

This plugin does not perform git operations. Graphite commands and git workflows
do not apply.

## When to Use What

- `/research:setup` — First install, after adding API keys, or to diagnose
  degraded sources
- `/research:code` — Actively coding, need quick answer about a library or API
- `/research:deep` — Need a comprehensive report saved for later reference
- `/flow:deepen-plan` — Have a plan from `/flow:plan` that needs deeper
  validation before `/flow:work`
- `research-conductor` auto-triggers via `/research:deep` and
  `/flow:deepen-plan` — do not call directly
- `code-researcher` auto-triggers via `/research:code` — do not call directly

Installed Codex acceptance passed for the selected skill, including safe failure
and unrelated controls. Other plugin components remain excluded. See
[integrated evidence](../../docs/research/codex-phases-2-5-2026-10-06/report.md).
