# yellow-debt

Technical debt audit and remediation plugin for Claude Code.

## Overview

The bounded `debt-complexity-scan` skill redacts recognized credential markers,
including bracketed dictionary and environment keys, and all later lines in the
same file. Such scans return `partial`. This does not replace a secret scanner.

The `yellow-debt` plugin runs comprehensive technical debt audits using 5
parallel specialized scanner agents, produces prioritized markdown reports with
actionable todo files, and provides remediation workflows including interactive
triage, agent-driven fixes, and Linear issue sync.

## Problem

AI coding tools generate functional code that accumulates technical debt through
patterns invisible to traditional linting:

- **Excessive commenting** that inflates cognitive load
- **By-the-book implementations** ignoring domain-specific context
- **Refactoring avoidance** — no method extraction or consolidation
- **Over-specification** of edge cases that never occur in practice
- **Bugs déjà-vu** — same bugs replicated across files

## Solution

**Scanner Fleet Architecture** — 5 parallel specialized agents that analyze your
codebase:

1. **AI Pattern Scanner** — Detects AI-specific anti-patterns (excessive
   comments, boilerplate, over-specification)
2. **Complexity Scanner** — Finds high cyclomatic/cognitive complexity, deep
   nesting, god functions
3. **Duplication Scanner** — Identifies code duplication and near-duplicates
4. **Architecture Scanner** — Detects circular dependencies, boundary
   violations, god modules
5. **Security Debt Scanner** — Finds security-related technical debt (not active
   vulnerabilities)

## Commands

### `/debt:setup`

Validate required local tooling, repo writability, and optional yellow-linear
integration before running debt workflows.

```bash
/debt:setup
```

### `/debt:audit [path] [--category <name>] [--severity <level>]`

Run a comprehensive or targeted technical debt audit.

```bash
# Full codebase audit
/debt:audit

# Audit specific directory
/debt:audit src/

# Run only complexity scanner
/debt:audit --category complexity

# Filter to high severity findings
/debt:audit --severity high
```

**Output:**

- Audit report at `docs/audits/YYYY-MM-DD-audit-report.md`
- Todo files at `todos/debt/NNN-pending-SEVERITY-slug.md`

### `/debt:triage [--category <name>] [--priority <level>]`

Interactively review and prioritize pending findings.

```bash
# Triage all pending findings
/debt:triage

# Triage only complexity findings
/debt:triage --category complexity

# Triage high priority findings
/debt:triage --priority p1
```

**Actions:** Accept (→ ready), Reject (→ deleted), Defer (→ deferred with
reason), Won't fix (→ wont-fix with reason; a valid finding you are deliberately
not fixing, kept so a re-audit does not bring it back)

### `/debt:fix <id | path>`

Agent-driven remediation of a specific finding with human approval. The agent
works in its own git worktree, so your checkout does not change before you
approve.

```bash
# Fix a specific todo by id or path
/debt:fix 042
/debt:fix todos/debt/042-ready-high-complexity.md
```

**Safety:** Shows the exact diff and asks before anything is applied, committed
or submitted. It refuses changes outside the finding's `affected_files`, and
refuses to apply when the branch changed after you saw the diff. Run it on a
clean branch that is not the default branch.

### `/debt:status [--json]`

Dashboard of current debt levels.

```bash
# View dashboard
/debt:status

# Machine-readable output
/debt:status --json
```

### `/debt:sync [--team <name>] [--project <name>]`

Push accepted findings to Linear as issues.

```bash
# Sync all ready findings to Linear
/debt:sync

# Override team/project
/debt:sync --team Engineering --project Tech-Debt
```

**Requirements:** yellow-linear plugin must be installed.

## Workflow

1. **Validate setup**: `/debt:setup` to verify required tools and repo
   writability
2. **Run audit**: `/debt:audit` to scan your codebase
3. **Review findings**: `/debt:triage` to accept/reject/defer/won't fix
4. **Fix issues**: `/debt:fix <id>` for agent-assisted remediation
5. **Track progress**: `/debt:status` to see current state
6. **Sync to Linear**: `/debt:sync` for team visibility

## Todo File Format

Each finding becomes a todo file with:

```markdown
---
id: '042'
status: pending
priority: p2
category: complexity
severity: high
effort: small
confidence: 0.85
scanner: complexity-scanner
audit_date: '2026-02-13'
affected_files:
  - src/services/user-service.ts:45-89
linear_issue_id: null
deferred_until: null
deferred_reason: null
wont_fix_reason: null
fingerprint: 'fp/v1:0f3a9c27d1b84e65'
anchor_hash: 'a3f2b1c49d0e7788'
resurfaced_from: null
---

# High Cyclomatic Complexity in UserService

## Finding

[Description of the issue]

## Failure Scenario

[One-to-two-sentence concrete production failure: trigger → execution path →
user-visible or operational outcome. Sourced from the scanner's
`failure_scenario` field (v2.0 schema). Empty if the scanner emitted `null`.]

## Context

[Code snippet]

## Fix

[How to fix it. Sourced from the scanner's `fix` field (v2.0 schema; renamed
from v1.0 `suggested_remediation`).]

## Effort Estimate

**Small** (30min-2hr): Extract 2-3 methods, flatten nesting.
```

**Schema mapping:** the on-disk `affected_files` array key is intentionally
retained for backward compatibility with `debt-fixer.md` and `lib/debt-fix.sh`;
see the "v2.0 → todo frontmatter mapping" table in `audit-synthesizer.md` Step 7
for the full v2.0 (in-memory) → frontmatter (on-disk) mapping.

## State Machine

```
pending → ready/deleted/deferred
ready → in-progress/deleted
in-progress → complete/ready
deferred → pending
pending/ready/in-progress/deferred → wont-fix
wont-fix → pending
```

`wont-fix` closes a valid finding you are deliberately not fixing and keeps its
file, as `deleted` does; the difference is meaning (`deleted` says the finding
was wrong). Triage offers it for pending findings. To close one that is already
`ready`, `in-progress` or `deferred`, use the wrapped recipe in the
`debt-conventions` skill or in `/debt:triage` "Triage Decisions"
(`transition_todo_state` run from the git root in a bash child that sources
`lib/validate.sh`). Closing a todo does not touch its Linear issue: close that
by hand.

A re-audit skips a new finding that matches a kept todo (every status except
`pending` and `deferred`) by `fingerprint`, a hash of the category, path and
flagged code (blanks folded), so a closed finding does not come back. When
nothing matches exactly, a unique todo with the same category and path whose
`anchor_hash` is the hash of the first substantive line of the new range also
suppresses it, so an edit elsewhere in the range can still be skipped; that
fallback never applies to `security-debt`, nor to `complete` or `deleted` todos.
A todo without a stored fingerprint is rehashed from its recorded range at match
time (except `complete`), so it can still suppress an unchanged finding; a
finding without a usable line range gets none, and a tie resurfaces. A
`deferred` finding is not skipped: it comes back as a new pending todo while the
code still has the problem.

All state transitions are atomic and TOCTOU-safe: they hold a `mkdir` lock,
write through `mktemp`, and refuse symlinked `.debt/`, `todos/debt/` and todo
paths.

## Dependencies

- **Required**: git, jq, yq, realpath, plus the enabled stacked-PR provider's
  tooling for `/debt:fix`: Graphite CLI `gt` with gt-workflow
  (`READY_GRAPHITE`), or the github-workflow plugin (`READY_GITHUB`)
- **Optional**: yellow-linear plugin (for `/debt:sync`)
- **Optional**: the `ast-grep` CLI. When it is on PATH, the complexity and
  duplication scanners use it for structural matches; otherwise they use Grep.
- **github-workflow provider**: under `READY_GITHUB`, stack operations run its
  `lib/github-stack-runtime.js` through this plugin's
  `lib/run-github-stack-runtime.js`, which finds it in a source checkout or the
  active installed version (the newest cached one when that is unknown). Without
  it they report `RUNTIME_NOT_FOUND` and tell you to install it or run
  `/stack:select`.

**Note on yq**: This plugin is compatible with kislyuk/yq (Python-based YAML
processor). Todo files are markdown with YAML frontmatter, which requires
special handling via the `extract_frontmatter()` and `update_frontmatter()`
helpers in `lib/validate.sh`. These functions extract the YAML section before
passing to yq, ensuring compatibility across different yq implementations.

## Installation

```
/plugin marketplace add KingInYellows/yellow-plugins
/plugin install yellow-debt@yellow-plugins
```

## Configuration

No configuration required. Optional Linear sync settings stored in
`.debt/linear-config.json`.

## Security

- All path arguments validated (rejects `..`, `/`, `~`)
- Scanner agents include prompt injection fencing
- `/debt:fix` asks for approval; the fix agent cannot ask, run commands or
  commit
- `/debt:audit` asks before it replaces pending todos from an earlier audit. It
  replaces only the categories it scanned completely: the pending todos of a
  scanner that failed or covered only part of the code are kept
- State transitions are atomic with file locks
- Scanner outputs excluded from version control
- ast-grep values go through temporary files, never shell text. The complexity
  and duplication scanners hold the `Write` tool only to save each search's
  `pattern`, `lang`, `target` or `rule` into a private `mktemp -d` directory
  under `TMPDIR`. A per-search record lives in a 0700 directory
  (`$XDG_RUNTIME_DIR` or `~/.cache`, under `yellow-ast-grep`), so parallel
  scanners do not block each other. After each search the scanner deletes only
  its own files and the empty directory (never `rm -rf`). The `Write` grant is
  not path-scoped: the limit is an agent instruction, not an enforced boundary.
  See `docs/security.md` "ast-grep value files".

## Performance

- **File enumeration**: 10K files in 5-10 seconds (extension-based filtering)
- **Deduplication**: 1000 findings in <1 second (O(n log n) algorithm)
- **Query performance**: 1000 findings in 10-15 seconds (optimized), 1-2 seconds
  (cached)
- **Parallel scanners**: All 5 run concurrently
- **Partial results**: Continues even if scanners fail (≤50% threshold)
- **Total audit time**: 30-60 minutes for large codebases (LLM scanner latency
  dominates)

## Known Limitations

- Scanners are LLM-based, not deterministic static analysis
- Large codebases (100K+ LOC) require chunking
- `/debt:fix` needs a clean checkout — commit/stash first
- Claude Code bases an agent's worktree on the default branch. If a file differs
  on your branch, the fix may not apply: set `worktree.baseRef` to `"head"` in
  the Claude Code settings
- Concurrent audits not supported (single-user CLI)

## Error Recovery

If a scanner fails:

1. Check `.debt/scanner-output/<scanner>.json` for error details
2. Re-run with `--category <name>` to retry that scanner
3. Partial results still available from successful scanners

If synthesis fails:

1. Scanner outputs preserved in `.debt/scanner-output/`
2. Re-run `/debt:audit` to retry synthesis
3. Check logs for specific error messages

If an older todo lacks `id`, `status`, `severity` or `priority` (it was written
before the current todo format), backfill them from the file name from the
repository root, with `PLUGIN` set to the installed yellow-debt directory:

```bash
CLAUDE_PLUGIN_ROOT="$PLUGIN" bash -c '. "$CLAUDE_PLUGIN_ROOT/lib/validate.sh" && debt_backfill_todos'
```

`debt_backfill_todos` adds only missing or empty fields, never changes a present
one, and takes the same per-todo lock as state transitions. It reports todos
missing `category` or `affected_files`, which cannot be derived, for a hand
edit. It leaves a todo unchanged and reports it when the priority is missing
and the severity is not a known one, or when filling a field would change
another one. A blank `status` takes the status in the file name, so a todo named
`pending` then counts as pending and an approved `/debt:audit` cleanup may
delete it. Before running the backfill, set the status by hand on any todo you
want to keep.

## License

MIT

## Shared read-only complexity skill

`debt-complexity-scan` inspects at most 20 local source files and 2,000 lines,
returning scanner schema 2.0 inline. Its packaged flat reference contains a
self-contained Python 3 snapshot program with executable path validation,
no-follow source reads and stdin-only JSON inputs. A process tool with separate
stdin and Python directory-descriptor support is required; there is no new
dependency installation. It needs no Graphite, jq/yq, MCP or sibling plugin. It
performs no fixes, todo transitions, report writes or Linear synchronization.
Codex support is limited to this skill after the installed-runtime gate passes;
the full Claude scanner fleet and SessionStart hook are outside that scope.
Missing snapshot facilities return an explicit error instead of findings.

Installed Codex acceptance passed for the selected skill, including safe failure
and unrelated controls. Other plugin components remain excluded. See
[integrated evidence](../../docs/research/codex-phases-2-5-2026-10-06/report.md).

Credential markers make the bounded snapshot return `partial` and redact the
rest of that source file, including for token-only or empty-username URL
userinfo and C/C++ credential-array declarators. It retains line numbers but
sacrifices later benign code rather than guessing expression endings across
languages. Other source files are scanned independently. Marker detection is not
a comprehensive secret scanner; exclude sources known to contain unmarked
credentials.
