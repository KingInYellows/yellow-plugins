# yellow-morph

Intelligent code editing and search via
[Morph Fast Apply](https://docs.morphllm.com) and
[WarpGrep](https://docs.morphllm.com/sdk/components/warp-grep/tool).

## Installation

```bash
/plugin marketplace add KingInYellows/yellow-plugins
/plugin install yellow-morph@yellow-plugins
```

## Quick Start

```
# Configure API key and verify prerequisites
/morph:setup

# Check API health and tool availability
/morph:status
```

Once configured, morph tools are available automatically — no explicit
invocation needed. Claude will prefer `edit_file` for large edits and
`codebase_search` for intent-based code discovery.

## Commands

| Command         | Description                                        |
| --------------- | -------------------------------------------------- |
| `/morph:setup`  | Check prerequisites, configure API key, verify MCP |
| `/morph:status` | Show API health and MCP tool availability          |

## How It Works

- **Fast Apply** (`edit_file`) — high-accuracy code merging for complex,
  multi-line edits. 98%+ accuracy at 10,500+ tok/s, scaling to 1,500-line files.
- **WarpGrep** (`codebase_search`) — intent-based code discovery that
  answers "how does X work?" queries without indexing. Sub-6 second average.

See [CLAUDE.md](CLAUDE.md) for detailed tool preference rules, domain separation
with ruvector, cost/credit details, and privacy notes.

## Prerequisites

- **ripgrep** (`rg`) — required by WarpGrep for local search
- **Node.js 22.22.0 or later** — the wrapper runs `npm ci` and then
  `exec node …/@morphllm/morphmcp/dist/index.js` (no npx)
- **Morph API key** — obtain from https://morphllm.com (free tier: 250K
  credits/month). Answer the `userConfig` prompt at plugin-enable time; a
  shell `MORPH_API_KEY` export is accepted as a fallback.
- **Network access** to api.morphllm.com (port 443)

Background setup and the launcher share an install lock. On timeout,
check the reported PID file and retry once the installer exits. Removing
a live lock can let two installers overwrite the same dependencies.

Behind a proxy, the installer forwards the uppercase and lowercase forms of
`HTTP_PROXY`, `HTTPS_PROXY`, `ALL_PROXY`, and `NO_PROXY`. For a custom CA,
set `NODE_EXTRA_CA_CERTS`, `SSL_CERT_FILE`, or `npm_config_cafile`.

## Privacy

Both tools send code to Morph's API servers (api.morphllm.com). Free/Starter
tiers retain data for 90 days. Enterprise offers zero-data-retention (ZDR) mode.
See https://morphllm.com/privacy for details.

## License

MIT
