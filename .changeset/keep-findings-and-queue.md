---
'yellow-debt': patch
'yellow-semgrep': patch
'yellow-browser-test': patch
'yellow-ruvector': patch
---

Stop losing findings, drafts and queued updates when something goes wrong.

- `/debt:audit` checks every finding in a scanner's result. A malformed finding
  counts as a failed scan, so the pending todos of that category are kept. When
  a deleted todo can't be put back, the audit stops and names the folder that
  still holds it.
- `/semgrep:fix` shows, applies and commits the same frozen copy of the fix, and
  the commit holds only the fixed file. With Graphite it now also submits, and
  it stops when other files are staged.
- `/browser-test:test`, `/browser-test:explore` and `/browser-test:report` run
  one at a time in a checkout. A draft issue stays marked as unconfirmed unless
  GitHub clearly created nothing, and a lock left by a stopped run is taken
  over.
- The ruvector memory manager flushes its queue through a script. The counts,
  the digest and the entries come from one copy, only one flush can run, and
  entries added during a flush are kept.
