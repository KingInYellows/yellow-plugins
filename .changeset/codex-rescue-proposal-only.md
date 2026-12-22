---
'yellow-codex': minor
---

Codex can no longer edit files during a rescue. `/codex:rescue` and the Codex
option of `/flow:work` now run Codex read-only, without your MCP servers, apps,
plugins, hooks or command rules, and Claude applies the proposal only after you
approve it. Commands that Codex runs no longer see your environment variables,
except basics such as `PATH`. Rescue stops with a reason when `config.toml` sets `profile`,
`openai_base_url`, `chatgpt_base_url`, `oss_provider` or a `model_provider`
other than `openai`, when system config adds MCP servers, or when Git cannot
record the state of the files (Git 2.31 or later is needed).
