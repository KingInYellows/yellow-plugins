---
'yellow-goal': patch
---

Fix the remaining error-reporting gaps for approved goal runs.

- An engine message that is too long to check for credentials is withheld. It
  was cut first, which could leave the first words of a credential in the
  report.
- A run that could not be started no longer says that the approval may be used.
  A failed attempt to stop a running engine no longer says that the engine could
  not be executed, and an unexpected error after the start no longer hides that
  the approval may be used.
- The spend watch ignores lookalike types such as `run. spend`, and it treats a
  spend record that is not valid UTF-8 as a spend of unknown cost.
- Engine messages can no longer contain the `---` that ends a quoted block.
