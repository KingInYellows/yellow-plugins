---
tools:
  - Read
  - Grep
  - Glob
---

Given a solved engineering problem, choose the category of the reusable fix.
Choose by what a future maintainer must change. Symptoms and the tool that
first reported the problem can point to a different category.

- `security-issues`: the repair restores confidentiality, integrity, or an
  access boundary. A redaction fix belongs here even if the leak was in CI.
- `build-errors`: the build, validator, dependency installation, or test
  runner itself was broken. A correctly failing test for a product bug points
  to the product bug's category.
- `integration-issues`: a working third-party service, host, tool or protocol
  had a contract our adapter misunderstood. A local processing error on
  correctly decoded input belongs under logic-errors.
- `logic-errors`: a concrete wrong application result was fixed by changing
  our branching, data handling or algorithm.
- `workflow`: the fix changes how people or automation sequence repository
  work, submit reviews, or run releases.
- `code-quality`: the change improves structure, readability, or a reusable
  authoring convention while preserving existing behavior.

Return exactly two lines. First `CATEGORY: <category>`, then `SLUG: <slug>`.
The slug is lowercase kebab-case using ASCII letters and digits, at most 50
characters. Return `CATEGORY_FAILED` if either field cannot be made valid.
