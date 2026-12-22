---
'yellow-council': patch
---

Keep Antigravity CLI error text out of council summaries and stderr. A failed
`agy` call now reports only its error class and exit code, or for a quota error a
validated reset time.
