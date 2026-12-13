---
'yellow-core': major
---

Breaking change: `/setup:claude-web` no longer writes an active
`.github/workflows/claude.yml`. To migrate, run the command with
`--github-actions` to preview and save an inactive manual workflow example with
an explicit choice of subscription or metered API authentication. Preserve
existing workflows on every run. To activate the example, follow the cloud
setup instructions in the plugin README, configure the protected environment,
then manually move `.github/claude.yml.example` to `.github/workflows/claude.yml`.
