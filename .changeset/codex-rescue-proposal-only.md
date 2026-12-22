---
'yellow-codex': minor
---

Codex can no longer edit files during a rescue. `/codex:rescue` and the Codex
option of `/flow:work` now run Codex read-only, without your MCP servers, apps,
plugins, hooks or command rules, and Claude applies the proposal only after you
approve it. Rescue stops with a reason when `config.toml` sets `profile`,
`openai_base_url`, `chatgpt_base_url`, `oss_provider` or a `model_provider`
other than `openai`, or when system config adds MCP servers.
