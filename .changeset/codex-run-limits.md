---
'yellow-codex': patch
---

Isolated Codex runs now always name the web search mode, so a `live` setting in
`/etc/codex/config.toml` no longer applies. `--timeout` covers the isolation
check and the model run together, and `/codex:setup` no longer reports success
when `CODEX_SMOKE_MODEL` hides a `model` setting that real runs cannot use.
