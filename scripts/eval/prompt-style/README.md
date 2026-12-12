# Prompt-style sweep inventory

Run `node scripts/eval/prompt-style/inventory.js` from a checkout. The JSON
contains source paths and line numbers for the editorial sweep. It scans
commands, agents, skills, and their shipped references, including files
next to `SKILL.md` and untracked source files. It excludes generated host copies, yellow-jules, frontmatter,
fenced examples, block quotes, inline code and quoted examples.
It counts each rule once per source line, including headings and tables.
Missing or non-regular sources produce warnings on stderr. Reconcile each
warning before treating the inventory as complete.

At `fcf692228` the scan covered 369 files in 21 eligible plugins and returned
176 emphasis candidates. Yellow-core had 51, yellow-council 18, yellow-debt
17, yellow-codex 21, and yellow-review 28. The other 16 plugins had 41.
No line matched the narrower exhortation, unconditional delegation, or
self-check phrases. Review decisions still require reading the surrounding
steps: this inventory cannot detect a stale caution by its wording alone.

Start with yellow-core. For example, the `MUST HAVE` rubric in
`best-practices-researcher` is an editorial candidate. In
`git-history-analyzer`, keep the mandatory fencing of untrusted git data
when editing its heading. Retain the explicit user confirmation in
yellow-debt's `debt-fixer` and the read-only contract in the council reviewers.
Keep each plugin's prompt edits in its own PR with its registered eval.
Do yellow-review after the review-pipeline work.

This inventory is run manually during CLAUDE-316. Use the accepted before/after
diffs to define the eventual advisory rules and justified exceptions for
CLAUDE-327 before integrating them with plugin lint.
