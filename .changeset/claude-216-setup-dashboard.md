---
'yellow-core': patch
---

Reduce the context loaded by `/setup:all`. Run the dashboard from the installed
plugin, require a positive answer before setup, and refresh readiness after the
last selected setup. Exclude unknown rows and inactive providers from the
menu. Cancellation ends tool calls and gives a partial summary, including
during a statusline refresh. Preview the statusline before changing its
script, and finish any requested backup before replacement.
