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

## Advisory plugin lint

`pnpm lint:plugins` and the Lint Plugins workflow use this same inventory. Each
warning names the rule and location without quoting the prompt. Style warnings
are advisory. An incomplete scan or a hard frontmatter error still fails the
command. The inventory CLI above continues to show every match.

Review emphatic imperatives, exhortations such as “be thorough” or “be
conservative”, blanket delegation and whole-answer self-checks. Preserve
concrete checks before a resolve, merge or revert. The patterns are lexical. For
example, a quoted task sent to an agent, a named unconditional pre-pass or a
`MANDATORY` heading can still need human review.

### Reviewing exceptions

Each group in [the exception list](../../prompt-style-exceptions.yml) has a
rule, a reason and the SHA-256 digest of the first matched source line without
its line ending. Each exact `path:line` maps to the SHA-256 digest of the
complete file. Inspect the matched text and its context against the authoring
requirement. Check the path, line and rule in the raw inventory, then use
`sha256sum` on the reviewed file. Any edit, including a moved line, requires
another review. Remove obsolete entries. Invalid or duplicate records disable
the list with a warning. A stale record warns and grants no exception. Never
refresh the list mechanically after a sweep.

The provisional CLAUDE-327 review at `0ce7a5ac3` identified 68 exact matches in
50 agents. The
[agent authoring guide](../../../plugins/yellow-core/skills/create-agent-skills/SKILL.md)
requires the 50 literal security headings. Seventeen opening sentences match the
[code template](../../../plugins/yellow-core/skills/security-fencing/SKILL.md)
verbatim. The
[review workflow](../../../plugins/yellow-review/skills/pr-review-workflow/SKILL.md)
requires the original comment resolver wording. These exceptions cover only the
indicated lines. They make no claim that the surrounding blocks match. The other
278 findings in 125 files include 29 adapted openings and remain visible. Finish
CLAUDE-316 and recheck the accepted changes against main before adopting this
rule. Zero unexplained warnings is the completion bar.
