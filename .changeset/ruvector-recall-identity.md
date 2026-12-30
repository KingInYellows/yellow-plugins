---
'yellow-ruvector': patch
---

Discard a recall refresh when the worker detects a change to the store or its
worktree link. If the initial key lookup fails, SessionStart skips cached recall
and refresh and logs one warning without exposing paths or memories. Existing
valid cache keys stay unchanged.
