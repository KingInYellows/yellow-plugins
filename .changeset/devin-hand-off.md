---
'yellow-linear': patch
'yellow-devin': patch
'gt-workflow': patch
---

Fix the hand-off from `/linear:delegate` to `/devin:delegate`.

- Issue text that mentions `--tags` or `--max-acu` can no longer change the
  session's tags or spending cap: options now come first, and everything after a
  standalone `--` is the prompt.
- A long issue is shortened to 7000 characters for Devin, so the repository
  context that `/devin:delegate` adds still fits its limit of 8000.
- The duplicate check finds active sessions by Linear issue tag, so another
  issue's session is no longer offered. Titles now start with the issue ID.
- `linear-pr-linker` names the pull request when it asks about a lowercase issue
  ID, and stops if a different branch is checked out when it runs again.

In gt-workflow, `smart-submit` no longer asks about a Linear line on branches
such as `chore/node-20-upgrade` when trunk's commits link only to other team
keys. On Codex, which has no question tool, it asks with a numbered list.
