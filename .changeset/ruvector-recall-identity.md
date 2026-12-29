---
'yellow-ruvector': patch
---

Prevent a store swap during a refresh from saving the replacement's memories
under the original key. SessionStart skips cached recall and refresh when the
key lookup fails and logs one warning without exposing paths or stored memories.
Existing valid cache keys stay unchanged.
