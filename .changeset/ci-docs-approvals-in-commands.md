---
'yellow-ci': patch
'yellow-docs': patch
---

Ask for approval where the user can see it. `/docs:generate` and `/docs:refresh`
now show each draft themselves, ask, and save only what was shown. Before, their
agent held a question that Claude Code never shows from a subagent. The
`workflow-optimizer` agent returns numbered edits for you to choose from instead
of applying them.
