# Prompt-style sweep inventory

Run `node scripts/eval/prompt-style/inventory.js` from a checkout. The JSON
contains source paths and line numbers for the editorial sweep. It scans
commands, agents, skills, and their shipped references, including files next to
`SKILL.md` and untracked source files. It excludes generated host copies,
yellow-jules, frontmatter, fenced examples, block quotes, inline code, paired
HTML code examples (`pre`, `code`, `kbd` and `samp`) and quoted examples.
Frontmatter must contain a `name` or `description` key. This keeps colon-led
instructions between thematic rules in the inventory. The HTML scan includes
visible prose and ignores tag names and attributes. Nested literal tags stay
masked through the outer closing tag. A contraction inside a quoted example
keeps the example open. An unclosed list fence can contain literal `>` markers
until the list or enclosing quote ends. The inventory counts each rule once per
line, including headings and tables. Missing or non-regular sources produce
warnings on stderr and exit status 1. Treat that JSON as partial. Each unmerged
path counts once. The emphasis rule includes mixed-case imperatives ending in
uppercase `NOT`.

At `f4c491f70` the scan covered 369 files in 21 eligible plugins and returned
346 emphasis candidates. Yellow-core had 113, yellow-council 33, yellow-debt 26,
yellow-codex 24, and yellow-review 74. The other 16 plugins had 76. Including
`Do NOT` and `do NOT` adds 170 candidates to the original 176. No line matched
the narrower exhortation, unconditional delegation, or self-check phrases.
Review decisions still require reading the surrounding steps. The inventory
cannot detect a stale caution by its wording alone.

Start with yellow-core. For example, the `MUST HAVE` rubric in
`best-practices-researcher` is an editorial candidate. In
`git-history-analyzer`, keep the mandatory fencing of untrusted git data when
editing its heading. Retain the explicit user confirmation in yellow-debt's
`debt-fixer` and the read-only contract in the council reviewers. Keep each
plugin's prompt edits in its own PR with its registered eval. Do yellow-review
after the review-pipeline work.

This inventory is run manually during CLAUDE-316. Use the accepted before/after
diffs to define the eventual advisory rules and justified exceptions for
CLAUDE-327 before integrating them with plugin lint.
