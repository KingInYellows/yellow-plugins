---
'yellow-codex': patch
'yellow-council': patch
---

`/council review` no longer lets Codex read files saved while it runs: with a
pinned commit, `codex-reviewer` starts Codex in a private copy of the touched
files as committed. `/council` skips Codex when the installed yellow-codex is
too old to pin the diff, and each scope step prints its own `CODEX_SCOPE=` word.
