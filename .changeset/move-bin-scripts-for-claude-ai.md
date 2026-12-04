---
'yellow-morph': patch
'yellow-research': patch
'yellow-ruvector': patch
'yellow-semgrep': patch
'yellow-core': patch
---

Move the MCP launchers and helper scripts from `bin/` to `scripts/` so these
plugins can be used on claude.ai, which refuses a plugin with files in `bin/`
(`claude plugin validate --strict` fails on it from Claude Code 2.1.336).
MCP `command` paths, the cross-plugin `lc-cache-*` callers in yellow-core's
best-practices-researcher, docs and tests now point at `scripts/`.
