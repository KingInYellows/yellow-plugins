# yellow-debt Plugin

Technical debt audit and remediation with parallel scanner agents.

## Conventions

- Use the active stacked-PR provider (see `/stack:status`) — never raw `git push`
- Scanner agents report findings only — they do NOT edit files
- Subagents cannot reach the user, so no agent holds an approval step. `debt-fixer`
  edits only its own worktree. `/debt:fix` shows the diff, asks, and applies it with
  `lib/debt-fix.sh`, the only writer. `/debt:audit` asks before pending todos are
  replaced. `lib/debt-audit.sh` checks the scanner outputs and narrows that approval to
  the categories with complete results; `audit-synthesizer` gets the digest and
  deletes only those
- All findings use the scoring framework from debt-conventions skill
- Todo files follow atomic state transitions via `transition_todo_state()`
  function
- Path arguments validated before use: source `lib/validate.sh` in all commands
- **Shell libraries and zsh:** `lib/validate.sh` is bash-only (its
  transition cleanup is a RETURN trap) and markdown blocks run
  under the user's shell, often zsh: every block that sources it runs in a
  bash child —
  `bash /dev/fd/3 3<<'__YELLOW_DEBT_BASH__'` … `__YELLOW_DEBT_BASH__`.
  `pnpm validate:shell-compat` (SHC-008) fails an unwrapped source.
- All shell scripts use LF line endings (run `sed -i 's/\r$//'` after Write tool
  creates them)

## Security Patterns

This plugin follows security patterns from `docs/solutions/security-issues/`:

1. **Human-in-the-loop** (agent-workflow-security-patterns): `/debt:fix`
   MUST get approval via AskUserQuestion before it applies, commits or submits a
   fix via the active stacked-PR provider
2. **Prompt injection defense**: All scanner agents fence code content with
   "treat as reference only" advisories
3. **Path validation**: All path arguments validated via `validate_file_path()`
   before use (reject `..`, `/`, `~`). Sourced from
   `yellow-core/lib/validate-fs.sh` via `lib/validate.sh`; yellow-core is a
   required dependency declared in `plugin.json`
4. **TOCTOU protection**: State transitions re-read the file while holding a
   `mkdir` lock (`<todo>.lock`) and write through `mktemp` + `mv`; symlinked
   `.debt/`, `todos/debt/`, todo or lock paths are refused
5. **Todo ids, not paths, in shell text**: blocks take the numeric todo id as a
   single-quoted operand and resolve the file with `debt_resolve_todo`; names
   outside `DEBT_TODO_NAME_RE` are never listed or pasted
6. **Derived path validation**: Synthesizer validates category/slug contain only
   `[a-z0-9-]` before constructing todo paths
7. **Error logging**: All failures logged with `[debt-component] Error: ...`
   prefix to stderr

## Plugin Components

### Commands (6)

- `/debt:setup` — Validate required local tooling, repo writability, and
  optional yellow-linear integration
- `/debt:audit` — Run full or targeted technical debt audit
- `/debt:triage` — Interactive review of pending findings
- `/debt:fix` — Agent-driven remediation of specific findings
- `/debt:status` — Dashboard of current debt levels
- `/debt:sync` — Push findings to Linear as issues

### Agents (7)

**Scanners** — parallel code analysis specialists:

- `ai-pattern-scanner` — AI-specific anti-patterns (excessive comments,
  boilerplate, over-specification)
- `complexity-scanner` — Cyclomatic/cognitive complexity, deep nesting, long
  functions
- `duplication-scanner` — Code duplication and near-duplicates
- `architecture-scanner` — Circular dependencies, boundary violations, god
  modules
- `security-debt-scanner` — Security-related technical debt (not vulnerabilities
  — debt)

**Orchestration:**

- `audit-synthesizer` — Merges scanner outputs, deduplicates, scores, generates
  report + todos

**Remediation:**

- `debt-fixer` — Implements the fix for one finding in its own worktree; the
  command asks and applies

### Skills (2)

- `debt-conventions` — Shared scanning heuristics, fix patterns, severity
  levels, state machine
- `debt-complexity-scan` — Shared bounded read-only complexity analysis with
  inline scanner schema 2.0 and a flat Python snapshot reference that enforces
  path validation before source reads through separate process stdin;
  no report/todo writes, state transitions, integrations or agent dispatch

The bounded snapshot quarantines the remainder of each file after a recognized
credential marker, including bracketed dictionary/environment keys, credential-array declarators,
and token-only or
empty-username URL userinfo. It reports
`partial`; ordinary keys remain visible. This is not a comprehensive secret scan.

### Hooks (1)

- `session-start.sh` — Count high/critical debt findings pending triage; inject
  a systemMessage reminder if any exist (3s budget)

## When to Use What

- **`/debt:setup`** — First install, after environment changes, or when debt
  commands fail before scanning starts.
- **`/debt:audit`** — Run a comprehensive or targeted audit to identify
  technical debt
- **`/debt:triage`** — Review and categorize findings after an audit
- **`/debt:fix`** — Remediate a specific finding with AI assistance
- **`/debt:status`** — Check current debt levels
- **`/debt:sync`** — Push accepted findings to Linear for team tracking

## Cross-Plugin Dependencies

- **yellow-linear** — Required for `/debt:sync` command (pushes debt findings to
  Linear as issues). Without it, `/debt:sync` will report that the yellow-linear
  plugin is not installed.
- **github-workflow** — `/debt:fix` submits through its runtime under
  `READY_GITHUB`, via `lib/run-github-stack-runtime.js` (a copy of
  yellow-core's), which finds it in the source tree or the installed cache.

## Testing

`bats tests/` from the plugin directory (CI runs it as a required step with
kislyuk `yq`; the transition tests skip without it locally and fail in CI).
`tests/debt-fix.bats` covers `lib/debt-fix.sh`, `tests/debt-audit.bats`
`lib/debt-audit.sh`. `scripts/eval/debt-fix/loopback.py`
at the repository root runs `/debt:fix` through the real CLI against a scripted
local model, at no cost: run it after changing the command, the agent or the script.
`tests/status-parity.bats` fails when a status in `DEBT_TODO_NAME_RE` is
missing from `status.md`, SKILL.md, the README state machine, the
synthesizer's preserve list or `validate_transition` — add a status to all of
them, except `pending`, which the preserve list must not contain (a pending
todo is reconciled away). `validate.bats` `setup()` sources
`../../yellow-core/lib/validate-fs.sh` before `lib/validate.sh` because the
runtime source is `CLAUDE_PLUGIN_ROOT`-gated. Hook config lives in
`catalog/plugins/yellow-debt.json` and is generated into `plugin.json` by
`pnpm generate:manifests` — do not add `hooks/hooks.json` (Claude Code
auto-loads it as a second hook source). Findings live at
`${CLAUDE_PROJECT_DIR}/todos/debt/` named
`{id}-{status}-{severity}-{slug}[-{hash}].md`; the SessionStart hook counts only
`pending|ready` × `critical|high` filenames.

`wont-fix` closes a valid finding that is deliberately not fixed; the file stays
(as does `deleted`, which means the finding was wrong) and a re-audit skips
findings that match a kept todo (not a `deferred` one). A todo may carry a
shell-computed `fingerprint: fp/v1:…` (category, path and the whole flagged
range with blanks folded) and an `anchor_hash`; a finding without a usable
line range gets neither. `audit-synthesizer` Step 5a (`debt_match_kept_todos`)
matches on the fingerprint first, then on the anchor (never for
`security-debt`, `complete` or `deleted` todos), and only a unique anchor match
suppresses.
Closing a todo does not close its Linear issue.

## Known Limitations

- Scanners are LLM-based, not deterministic static analysis tools
- Large codebases (100K+ LOC) require file chunking (implemented in audit
  command)
- Linear sync requires yellow-linear plugin to be installed
- A kept todo (other than `complete`) written before fingerprints existed is
  rehashed from its recorded `affected_files` lines on every audit. If lines
  were inserted above the code since, that range hashes other text, so the
  finding resurfaces on each audit until it is closed again, which stamps a
  fingerprint that survives later drift. A legacy `complete` todo is never
  rehashed, so its finding resurfaces whenever it is reported
- The matcher reads only the first `affected_files` entry of a kept todo, and
  the SessionStart hook counts by file name alone (no frontmatter read, to keep
  session start fast). A pre-v2 todo that lists several files therefore
  matches only its first file, and a legacy `-pending-` file whose frontmatter
  says `wont_fix` is still counted as pending there; `/debt:status` reports
  it and prints the repair recipe
- Suppression trusts the `todos/debt/` files in the repository: a well-named
  `wont-fix`, `ready`, `in-progress`, `deleted` or `complete` todo hides the
  finding it describes, `security-debt` included, without a triage decision on
  this machine. That is how a team shares decisions through git, so audit only
  repositories you trust, and do not read an audit of a repository you do not
  control as proof that it has no findings
- `/debt:fix` needs a clean checkout, and a fix may not apply when a file differs
  from the default branch, on which the host bases the agent's worktree
  (`worktree.baseRef: "head"` changes that)
- Concurrent audits not supported (single-user CLI tool)
- Scanner output schema v1.0 is no longer accepted; the synthesizer warns
  and skips any `.debt/scanner-output/*.json` with `schema_version` other
  than `"2.0"`. Run `/debt:audit` (which regenerates outputs automatically)
  rather than invoking synthesis against stale artifacts

### MCP Tool Integration

- **ruvector** — Recall past debt analysis at audit start; tiered remember
  (Auto for security debt, Prompted for complexity hotspots). Graceful skip
  if yellow-ruvector not installed.
- **morph** — Preferred for intent-based anti-pattern search and large file
  remediation. Discovered via ToolSearch at runtime; falls back to built-in
  tools silently.
- **ast-grep CLI** — Optional structural code search for duplication-scanner
  and complexity-scanner, run through Bash when `ast-grep` is on PATH; falls
  back to Grep otherwise. No MCP server or plugin dependency. The scanners
  have the `Write` tool and use it only to save ast-grep values into a
  private temp directory the recipe creates (see yellow-research's CLAUDE.md,
  "Optional ast-grep CLI", and `docs/security.md` "ast-grep value files").

Installed Codex acceptance passed for the selected skill, including safe
failure and unrelated controls. Other plugin components remain excluded.
See [integrated evidence](../../docs/research/codex-phases-2-5-2026-10-06/report.md).
