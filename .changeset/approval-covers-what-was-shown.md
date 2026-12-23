---
'yellow-debt': patch
'yellow-semgrep': patch
'yellow-browser-test': patch
---

Approvals now cover exactly what was shown.

- `/debt:audit` replaces the pending todos only of categories whose scanner
  finished with a valid v2.0 result. The findings of a failed or partial scanner
  are kept, a todo edited during the delete is put back, and a second question
  shows the new list.
- `/debt:fix` names the receiving branch, lists files that changed while the
  fixer ran, says when the todo is closed, and cleans up when the todo was
  closed meanwhile.
- `/semgrep:fix` makes every fix on a private copy and writes only the change
  you approved. It stops when the file, branch or commit changed since the
  proposal.
- `/browser-test:test` and `/browser-test:explore` no longer offer issues from
  an earlier run's results. Drafts are filed in batches of 50, under a lock, and
  a draft that was sent without an answer from GitHub is not sent again.
- `/semgrep:fix`, `/semgrep:fix-batch`, `/browser-test:test` and
  `/browser-test:explore` no longer paste their argument into a shell command.
