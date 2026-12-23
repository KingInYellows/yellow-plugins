---
'yellow-codex': minor
'yellow-council': patch
---

Send Codex exactly the diff `/council review` packed, or nothing.
`codex-reviewer` accepts an optional pinned commit and diff ID, builds the diff
from that commit, and returns `UNAVAILABLE` without calling Codex when the diff
differs or `HEAD` has moved. `/council` passes both. It also notices a file
saved while the pack is being built, so Codex cannot read newer contents than
the other reviewers.
