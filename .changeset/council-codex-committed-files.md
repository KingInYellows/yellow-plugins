---
'yellow-codex': patch
'yellow-council': patch
---

`/council review` no longer lets Codex read files saved while it runs: with a
pinned commit, `codex-reviewer` gives Codex a private copy of the touched files
as committed, and takes `AGENTS.md` from the base. `/council` skips Codex when
the installed yellow-codex is too old to do that, and each scope step prints its
own `CODEX_SCOPE=` word.

An isolated Codex run turns web search off when the system config is a folder,
also when `awk` is gawk.
