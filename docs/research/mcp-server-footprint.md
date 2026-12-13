# Shipped MCP server footprint

Measured November 23, 2026 against yellow-plugins `b5be57b65`. Eight marketplace
plugins register 13 MCP servers. Seven plugins declare 12 inline. The eighth,
gt-workflow, points to a separate file that declares Graphite. Eight servers
returned raw tool lists. The authenticated Claude client reported counts for
four more; one count comes solely from vendor docs.
[Implementation plan](../../plans/mcp-server-footprint.md).

| Plugin          | Server          | Instructions B | Input schemas B | Tool descriptors B |         Tools | Discovery wording in first 4,096 characters                                                                                                                                 |
| --------------- | --------------- | -------------: | --------------: | -----------------: | ------------: | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| gt-workflow     | graphite        |              0 |             614 |              3,980 |             2 | None supplied.                                                                                                                                                              |
| yellow-composio | composio-server |              — |               — |                  — | 12 via client | Unknown. Anonymous initialization returned 401. The vendor documents seven meta-tools. [Connect tools](https://docs.composio.dev/docs/composio-connect)                     |
| yellow-devin    | devin           |              — |               — |                  — | 20 documented | Unknown. Anonymous initialization returned 401. Published count excludes legacy aliases. [Available tools](https://docs.devin.ai/work-with-devin/devin-mcp#available-tools) |
| yellow-linear   | linear          |              — |               — |                  — | 78 via client | Unknown. Anonymous initialization returned 401. Record the OAuth scope when measuring this endpoint. [Linear MCP](https://linear.app/docs/mcp)                              |
| yellow-morph    | morph           |              0 |           1,693 |              3,945 |             2 | None supplied.                                                                                                                                                              |
| yellow-research | ceramic         |              — |               — |                  — |  1 via client | Unknown. Anonymous initialization returned 401.                                                                                                                             |
| yellow-research | deepwiki        |          3,926 |             748 |              1,709 |             3 | Yes. The opening says “AI-powered documentation for GitHub repositories”; the prefix names the public wiki tools and describes private-only tools.                          |
| yellow-research | exa             |              0 |           6,436 |              9,285 |             7 | None supplied.                                                                                                                                                              |
| yellow-research | parallel        |              — |               — |                  — |  4 via client | Unknown. Anonymous initialization returned 401. [Upstream Task MCP](https://github.com/parallel-web/task-mcp/tree/bc0daf6b76cf0e403c0c3aeac15ff67452adf018)                 |
| yellow-research | perplexity      |            616 |           3,861 |              7,388 |             4 | Yes. The opening says “web-grounded search, research, and reasoning” and names which tool to use for URLs, cited answers, deep research and analysis.                       |
| yellow-research | tavily          |              0 |           6,452 |              7,378 |             5 | None supplied.                                                                                                                                                              |
| yellow-ruvector | ruvector        |              0 |        804 / 94 |        1,408 / 363 |         5 / 2 | None supplied in either profile. Full allowlist first, fresh-store guard second.                                                                                            |
| yellow-semgrep  | semgrep         |              0 |           3,075 |             54,079 |             7 | None supplied.                                                                                                                                                              |

A dash marks a field the probe could not measure. On the five 401 rows, the
installed Claude Code 2.1.330 client's `mcp_status` control request reported
tool counts for four matching authenticated URLs. Composio reported server
version 0.1.0, Linear 1.0.2, Parallel 1.0.5 and Ceramic 1.23.3. These counts
describe that client's access on the measurement date. Its status response omits
raw tool schemas and initialization instructions. Devin reported `needs-auth`,
so its count comes from vendor documentation. For those five byte measurements,
repeat raw initialization and pagination with an authorized MCP client that
exposes both fields, and record its scope and service version. A discovery
result of “None supplied” means the measured instruction string had zero bytes.
Descriptions on individual tools still provide a separate discovery surface.

## How to repeat the measurement

[`scripts/eval/mcp-footprint/probe.py`](../../scripts/eval/mcp-footprint/probe.py)
measures the bytes in steps 2 to 4 below; the discovery-wording review in step 3
stays manual, and the probe keeps the first 4,096 characters of the instructions
for it. `probe.py list` prints the 13 catalog servers,
`probe.py catalog --markdown` probes every HTTP server and prints table rows,
and `probe.py stdio --name <server> -- <command>` probes one stdio server.
`catalog` keeps only the tools a server's `enabled_tools` allowlist names, while
`http` counts every tool returned; none of the 13 catalog servers sets an
allowlist today, so both modes count the same tools. On December 3, 2026 its
anonymous `catalog` run reproduced the DeepWiki schema and descriptor bytes and
tool count above; DeepWiki's instructions had shrunk to 3,786 bytes.

To fill the five dashed rows, run it where the credentials live. Put each
service's Authorization header value in `MCP_FOOTPRINT_AUTH_<SERVER>`, where
`<SERVER>` is the server name uppercased with every other character turned into
`_` (`composio-server` reads `MCP_FOOTPRINT_AUTH_COMPOSIO_SERVER`; for example
`MCP_FOOTPRINT_AUTH_LINEAR="Bearer <api key>"`, or `Name: value` for a service
that wants another header) and run
`probe.py catalog --only composio-server devin linear parallel ceramic`. The
value goes only to that server's URL, never follows a redirect, is refused for a
plain `http://` URL (except loopback hosts, for local tests), and is never
printed. Record the key's scope beside each row, because the tool list can
depend on it.

1. Read the marketplace plugin sources and resolve each generated Claude
   manifest’s `mcpServers` object or file path. For the file-backed Graphite
   definition, read the plugin’s `.mcp.json`.
2. Send JSON-RPC `initialize` (client protocol `2025-03-26`, empty client
   capabilities), then `notifications/initialized` and `tools/list`. Follow
   every `nextCursor` before measuring. Use newline-delimited JSON for stdio or
   Streamable HTTP with JSON and SSE response support. No provider tool
   invocation is needed.
3. Count UTF-8 bytes in `initialize.result.instructions` (absent means zero).
   Examine the first 4,096 Unicode code points for wording that tells the client
   when to select this server or search for its tools.
4. Serialize with Python
   `json.dumps(value, ensure_ascii=False, separators=(',', ':'))` and encode in
   UTF-8. “Input schemas” sums the serialized `inputSchema` objects. “Tool
   descriptors” counts the compact array of all returned tool objects, including
   names, descriptions, schemas, annotations, array brackets and commas. Exclude
   transport envelopes, headers and cursors. These are protocol sizes; a client
   can defer schema loading, so session token use needs a separate observation.

The local probes used disposable working directories and homes. Packages and
flags came from the shipped wrappers. Placeholder keys allowed credential-gated
local packages to list their tools. HTTP probes were anonymous; the separate
client status query used existing sessions. Local package versions were `gt`
1.8.6, Morph 0.8.181, Exa 3.1.8, Perplexity 0.8.2, Tavily 0.2.17, RuVector 0.3.3
and Semgrep CLI 1.154.0. DeepWiki advertised server version 4.0.2. Graphite and
Semgrep depend on the installed CLI, so record its version on repeat runs.

Morph used `WORKSPACE_MODE=true` and disabled `github_codebase_search`. Exa used
the seven-tool manifest wrapper selection. RuVector exposed its five configured
tools with the explicit hash embedder. Replaying the fresh-store guard’s
effective allow/deny lists returned `hooks_stats` and `hooks_capabilities`. The
guard also depends on model readiness, so report which profile was sampled.

## CLI overlap and follow-ups

- Retain the two Graphite MCP tools (`run_gt_cmd` and `learn_gt`) for the
  supported Claude Code and Codex installations. With built-in tools disabled on
  Claude Code, a loopback model fixture dispatched both tools against the real
  server (fixture-directed invocation, not autonomous model tool selection);
  Codex coverage verified app-server registration and direct
  `mcpServer/tool/call` execution in a read-only thread, not a shell-disabled
  model turn. See the
  [December parity check](#graphite-parity-check-2026-12-06).
- Semgrep’s supply-chain tool accounts for 40,675 of 54,079 descriptor bytes.
  The plugin already invokes `semgrep scan` and separately consumes platform
  findings. A tested six-tool profile saves 40,676 descriptor bytes. Keep the
  full default for new supply-chain scans.
  [CLI parity measurements](semgrep-mcp-cli-parity.md).
- Composio offers a CLI-based plugin, but the shipped yellow-composio workflows
  discover and invoke MCP meta-tools. A switch would introduce a new required
  interface. The endpoint’s authenticated schema size is still unknown.
  [Composio agent plugins](https://docs.composio.dev/docs/agent-plugins)

### Graphite parity check, 2026-12-06

**Decision.** Keep the existing shared `.mcp.json` registration. Shell-based
skills can use the CLI directly. A client without a shell uses `run_gt_cmd` for
stack inspection and `learn_gt` for discovery. Removing either tool would remove
a capability exercised below. Both hosts currently load this same declaration.
[CLAUDE-386](https://linear.app/kinginyellow/issue/CLAUDE-386)

**Fixture.** On Linux/WSL, initialize a disposable Git repository on `main` with
one commit and run `gt init --trunk main --no-interactive`. Create `lower` from
`main`, commit on it, then run `gt track --parent main --no-interactive`. Create
`upper` from `lower`, commit on it, then run
`gt track --parent lower --no-interactive`. The repository had no remote. Use
its absolute path as the `cwd` for direct CLI calls and for `run_gt_cmd`.

| Check                                     | Result                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Direct CLI and stdio MCP, Graphite 1.7.20 | After trimming trailing whitespace, `branch info`, `log short --no-interactive` and `guide workflow --no-interactive` returned identical text through both routes. The log listed upper, lower and main in order.                                                                                                                                                                                        |
| Claude Code 2.1.335                       | A fresh profile loaded the checkout's yellow-core and gt-workflow plugins. With built-in tools disabled, a loopback model fixture requested the registered Graphite tools and Claude returned the same three-branch log and solo-developer guide from the real server. This confirms fixture-directed tool dispatch, not autonomous model selection from a task prompt.                                  |
| Codex CLI 0.172.0 (app-server RPC)        | Installed gt-workflow from the local marketplace in a fresh profile. Direct app-server coverage reported both tools under `gt-workflow@yellow-plugins` and invoked each via `mcpServer/tool/call` in a read-only thread, returning the same log and guide. This verifies registration and direct RPC execution, not that a Codex model turn selects and invokes both tools with its shell tool disabled. |
| Discovery and footprint                   | The two compact descriptors occupied 3,958 bytes on gt 1.7.20 (the table above records 3,980 on 1.8.6). The standalone `learn_gt` guide was 35,304 UTF-8 bytes. The shell's `gt guide workflow` quick-start was 8,280 bytes after trimming.                                                                                                                                                              |
| Setup and doctor                          | The gt-setup prerequisite report and setup-all dashboard use the existing gt 1.6.7 minimum for MCP availability. Keep that check and the CLI fallback below that version.                                                                                                                                                                                                                                |

This experiment exercised local reads and discovery on plugin checkout
`ac1c055be` (`plugins/yellow-core` and `plugins/gt-workflow`). With built-in
tools disabled on Claude Code, the loopback fixture verified fixture-directed
tool invocation rather than autonomous model tool selection from a task prompt;
the Codex check covered direct app-server registration and `mcpServer/tool/call`
RPC execution without testing a shell-disabled model turn. To repeat both host
parity checks on the disposable three-branch repository at `<repo>` (with
`gt 1.7.20` on `PATH` alongside the checkout's plugins at `ac1c055be`), isolate
each client profile. Compare `run_gt_cmd` output with the same `gt` subcommands
run directly (identical after trimming trailing whitespace). Check `learn_gt` on
its own: it returns the standalone guide (35,304 bytes on 1.7.20), not the
8,280-byte `gt guide workflow` quick-start, so a different size is expected.

- **Claude Code host recipe.** Launch a fresh profile (`CLAUDE_CONFIG_DIR`)
  pointing `ANTHROPIC_BASE_URL` at a local loopback server with built-in tools
  disabled (disallowing `Bash`/`Read`/`Edit`/etc. via `--tools ""`) and both
  `yellow-core` and `gt-workflow` plugins loaded from checkout `ac1c055be`. The
  loopback server used here was an uncommitted one-off: any local Messages API
  stand-in works if its first reply is `tool_use` blocks for `run_gt_cmd`
  (`branch info`, then `log short --no-interactive`, each with `cwd` `<repo>`)
  and `learn_gt`, and its second reply is plain text. Check the session's tool
  results: the log lists `upper`, `lower` and `main`, and `learn_gt` returns the
  guide.
- **Codex app-server recipe.** Start `codex app-server` against a fresh
  `CODEX_HOME` with the local marketplace `gt-workflow@yellow-plugins` plugin
  installed from `ac1c055be`, open a thread (`thread/start` with `read-only`
  sandbox, `never` approval policy, `cwd` `<repo>`), and send
  `mcpServer/tool/call` requests for `run_gt_cmd` and `learn_gt`. Compare the
  `run_gt_cmd` stack with the direct CLI output, and check that `learn_gt`
  returns the standalone guide.

The fixture did not exercise remote submission or merge. Existing stacks
continue to use their selected Graphite provider for those operations.
