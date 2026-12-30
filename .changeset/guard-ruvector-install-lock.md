---
'yellow-ruvector': patch
---

Keep install and model locks exclusive during stale recovery. Preserve the next
owner's lock if background handoff fails, including on macOS Bash 3.2.
