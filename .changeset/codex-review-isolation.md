---
'yellow-codex': minor
'yellow-council': patch
---

Codex reviews no longer start your MCP servers. The setting that was meant to
turn them off did nothing, so a hidden instruction in a diff could have reached
their tools. `/codex:review`, the Codex reviewer in `/review:pr` and `/council`,
`codex-analyst` and the `/codex:setup` test now run Codex like rescue does:
read-only, without MCP servers, apps, plugins, hooks or command rules. They stop
with a reason when `config.toml` sets `profile`, `openai_base_url`,
`chatgpt_base_url`, `oss_provider` or a `model_provider` other than `openai`, or
when system config adds MCP servers. `/review:pr` and `/council` then go on
without Codex. `web_search = "disabled"` in `config.toml` still turns web search
off, now for rescue too; `web_search = "live"` no longer applies to these runs.
