---
'yellow-council': patch
---

`/council` no longer lets Codex review a different diff from the other
reviewers. Codex joins `review` only, gets the exact base, and is reported as
unavailable when the diff was truncated or the checkout changed. `review` now
uses the full configured upstream (such as `other/team/topic`), stops when that
upstream is not fetched, and honours `--base` under zsh.
