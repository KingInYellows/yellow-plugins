---
'yellow-debt': patch
'yellow-semgrep': patch
'yellow-browser-test': patch
'yellow-devin': patch
'yellow-ruvector': patch
---

Ask for approval where the user can see it. These agents held a confirmation
question that Claude Code never shows from a subagent. `/debt:fix`,
`/debt:audit`, `/semgrep:fix` and the browser-test commands now ask themselves,
and apply only what was shown. `devin-orchestrator` creates no session without a
spending cap from you, and `ruvector-memory-manager` leaves its queue alone
until you approve the flush. `/debt:audit` waits for its scanners through host
notifications instead of the removed TaskOutput tool, and works when
`CLAUDE_PLUGIN_ROOT` is not exported.
