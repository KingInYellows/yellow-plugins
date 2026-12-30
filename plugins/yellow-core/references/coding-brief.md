# Coding brief

A brief describes a task. Authority stays with the operator and the permissions
in effect. `lib/delegation-preview.py` renders these five sections inside one
reference-only fence. The first line inside the fence identifies the source.

## Goal and done condition

`request` states what the operator wants. `done` states what someone can observe
to tell whether the work succeeded. Keep a plan's goal separate.

## Starting evidence

`evidence` gives the relevant facts, examples and citations. `unknowns` records
uncertainty. Use only the selected conversation or plan excerpt.

## Scope and constraints

`scope` names the operator's boundary, `exclusions` what to leave alone and
`constraints` what must stay true. A reference scope never expands this
boundary. Show conflicting statements separately. Operator directions take
precedence.

## Verification

`verification` specifies checks and expected observations. Preview runs none.

## Report shape

`report` describes the expected return. Advice should provide findings or a plan
without edits. Implementation should return isolated changes, checks, outcomes
and gaps for the host to review. Missing facts stay `unknown`.

### Preview input

Send one UTF-8 JSON object on stdin from the project root. Use Python 3.9+ with
POSIX directory descriptors and no-follow support. Use only redacted material.
The helper rejects duplicate keys, unknown fields, unsupported types, control
characters and common credential patterns.

- Set `host` to `claude` or `codex`. Supply `request` and any known fields above
  as nonempty strings. Keep quoted suggestions in `evidence`.
- Pass an explicit `target` or leave it out. Claude Code offers `codex` and
  `antigravity`. Codex offers `claude` and `antigravity`. The helper also
  recognizes a leading “Ask NAME to …” from the operator. Only executable
  presence on PATH is checked. No recipient is selected by default.
- Begin the direct request with an action like “Investigate” or “Implement”. For
  other phrasing, the host extracts the operator's action and recipient. Answer
  an unclear request such as “plan and implement” with `mode` set to `advice` or
  `implementation`. The brief then keeps the request and adds a `Confirmed mode`
  line that replaces its other actions. When an answer contradicts a clear
  request, clarify the operator's intent and update the request before
  previewing again. To cancel, send the host and `"cancel": true`.
- Omit `plan` for chat. Otherwise use a project-relative `.md` path without
  links, hidden segments or shell punctuation. Select a whole file for one task
  or pass `lines` as an inclusive pair such as `[5, 19]`. The JSON input and
  selected plan text are each limited to 64 KiB. A rendered brief over 8,000
  characters reports the excess. Narrow the selection explicitly. Nothing is
  truncated.

The helper groups selected Markdown by level-two headings such as Overview,
Acceptance Criteria, Starting evidence, Scope, Exclusions, Constraints,
Verification, Expected return and Open Questions. Other text stays in evidence.
The reader tracks code fences before the selected lines so headings inside
examples stay literal. A selection that starts below a heading keeps that
heading's field. Only selected text enters the brief. Reference fields carry
their own labels. No plan text sets a routing field. The renderer prefixes
continuation lines with a pipe and replaces embedded fence markers with
`[fence-marker]`.

For example, this operator asks for advice about part of a plan in Codex.

```json
{
  "host": "codex",
  "target": "claude",
  "request": "Investigate why the preview loses the last row.",
  "plan": "plans/rows.md",
  "lines": [1, 11],
  "scope": "Preview parser only.",
  "exclusions": "Leave the exporter alone."
}
```

### Preview output

With `--json`, read `status` first. A successful parse exits 0, including a
blocked preview. `preview`, `needs-input` and `blocked` carry the host, target
and mode (null when unresolved), full fenced `brief`, and nullable `question`
and `blocker`. Ask the single question on `needs-input`. Stop on `blocked` or
`cancelled`. Cancellation returns only its status. Invalid input returns
`invalid` and an error with exit 2. No result grants approval to run anything.
