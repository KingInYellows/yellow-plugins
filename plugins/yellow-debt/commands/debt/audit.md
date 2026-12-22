---
name: debt:audit
description: "Run comprehensive technical debt audit with parallel scanner agents. Use when you need to assess codebase health, identify AI-generated debt patterns, or scan for technical debt."
argument-hint: '[path] [--category <name>] [--severity <level>]'
allowed-tools:
  - Bash
  - Read
  - Write
  - Agent
  - AskUserQuestion
  - TaskStop
---

# Technical Debt Audit Command

Runs a comprehensive technical debt audit by launching 5 parallel scanner
agents, then synthesizing results into a prioritized report with actionable todo
files.

## Arguments

- `[path]` — Optional path to limit scan scope (default: entire codebase)
- `--category <name>` — Run only specific scanner: ai-pattern, complexity,
  duplication, architecture, security-debt
- `--severity <level>` — Filter output to minimum severity: critical, high,
  medium, low

## Step 1: Prepare

Replace each placeholder on the `bash /dev/fd/3` line with the matching
command argument, single-quoted. Pass `'.'` as the path when none was given. Omit the
`'--category' '<category>'` and `'--severity' '<severity>'` operand pairs when
those flags are absent. Stop with an error instead of running the block if any
value contains a single quote.

```bash
# lib/validate.sh is bash-only: run this block in bash even when the Bash
# tool's shell is zsh (bash reads the script from fd 3, so stdin stays free).
bash /dev/fd/3 '<path-or-.>' '--category' '<category>' '--severity' '<severity>' 3<<'__YELLOW_DEBT_BASH__'
set -euo pipefail

# Source validation library
# shellcheck source=../../lib/validate.sh
. "${CLAUDE_PLUGIN_ROOT}/lib/validate.sh"

# Parse arguments - normalize path before validation
RAW_PATH_FILTER="${1:-.}"

# Normalize path to prevent injection and handle relative paths
if [ "$RAW_PATH_FILTER" != "." ]; then
  PROJECT_ROOT=$(git rev-parse --show-toplevel)
  PATH_FILTER=$(realpath -m -- "$RAW_PATH_FILTER") || {
    printf 'ERROR: Failed to normalize path "%s"\n' "$RAW_PATH_FILTER" >&2
    exit 1
  }
  PATH_FILTER=$(realpath -m --relative-to="$PROJECT_ROOT" -- "$PATH_FILTER")
else
  PATH_FILTER="."
fi

CATEGORY_FILTER=""
SEVERITY_FILTER=""

shift || true
while [ $# -gt 0 ]; do
  case "${1}" in
    --category)
      CATEGORY_FILTER="${2}"
      validate_category "$CATEGORY_FILTER" || {
        printf 'ERROR: Invalid category "%s". Must be: ai-pattern, complexity, duplication, architecture, security-debt\n' "$CATEGORY_FILTER" >&2
        exit 1
      }
      shift 2
      ;;
    --severity)
      SEVERITY_FILTER="${2}"
      validate_severity "$SEVERITY_FILTER" || {
        printf 'ERROR: Invalid severity "%s". Must be: critical, high, medium, low\n' "$SEVERITY_FILTER" >&2
        exit 1
      }
      shift 2
      ;;
    *)
      printf 'ERROR: Unknown argument "%s"\n' "${1}" >&2
      exit 1
      ;;
  esac
done

# Validate normalized path
validate_file_path "$PATH_FILTER" || {
  printf 'ERROR: Invalid path "%s" (path traversal detected)\n' "$PATH_FILTER" >&2
  exit 1
}

# Verify path exists
if [ "$PATH_FILTER" != "." ] && [ ! -e "$PATH_FILTER" ]; then
  printf 'ERROR: Path "%s" does not exist\n' "$PATH_FILTER" >&2
  exit 1
fi

# Check git status (warn if uncommitted changes, don't block)
if ! git diff-index --quiet HEAD -- 2>/dev/null; then
  printf 'WARNING: You have uncommitted changes. Audit results may include work-in-progress code.\n' >&2
fi

# A cloned repository can ship .debt/ or its files as symlinks; refuse
# rather than write through them. debt_write_file writes via mktemp + mv.
debt_refuse_symlinks .debt .debt/scanner-output .debt/file-list.txt \
  .debt/scanners-to-run.txt .debt/severity-filter.txt \
  .debt/surviving-findings.json .debt/fingerprints.json || exit 1

# Create scanner output directory
mkdir -p .debt/scanner-output || {
  printf '[audit] ERROR: Failed to create .debt/scanner-output/\n' >&2
  exit 1
}
if [ -n "$(find .debt/scanner-output -type l -print -quit)" ]; then
  printf '[audit] ERROR: .debt/scanner-output/ contains symlinks; remove them first\n' >&2
  exit 1
fi

# Determine file list using extension-based filtering (performance optimization)
# Filters for common source code extensions instead of using file --mime-type
printf '[audit] Enumerating files...\n' >&2
{ git ls-files -z "$PATH_FILTER" 2>/dev/null | \
  grep -zE '\.(ts|tsx|js|jsx|py|rs|go|rb|java|c|cpp|h|hpp|cs|php|swift|kt|scala|sh|bash|zsh|md|yaml|yml|json|toml|sql)$' || true; } | \
  tr '\0' '\n' | debt_write_file .debt/file-list.txt || {
  printf '[audit] ERROR: Failed to write .debt/file-list.txt\n' >&2
  exit 1
}

if [ ! -s .debt/file-list.txt ]; then
  printf '[audit] Warning: No source files found in %s\n' "$PATH_FILTER" >&2
  exit 0
fi

FILE_COUNT=$(wc -l < .debt/file-list.txt)
printf '[audit] Found %d source files to scan\n' "$FILE_COUNT" >&2

# Determine which scanners to run
if [ -n "$CATEGORY_FILTER" ]; then
  SCANNERS=("${CATEGORY_FILTER}")
else
  SCANNERS=(ai-pattern complexity duplication architecture security-debt)
fi

# Persist the scanner plan for the command body to orchestrate directly.
printf '[audit] Launching %d scanner(s)...\n' "${#SCANNERS[@]}" >&2
printf '%s\n' "${SCANNERS[@]}" | debt_write_file .debt/scanners-to-run.txt || exit 1
if [ -n "$SEVERITY_FILTER" ]; then
  printf '%s\n' "$SEVERITY_FILTER" | debt_write_file .debt/severity-filter.txt || exit 1
  printf '[audit] Severity filter: %s (written to .debt/severity-filter.txt)\n' "$SEVERITY_FILTER" >&2
else
  rm -f .debt/severity-filter.txt
fi
printf '[audit] Prepared scanner list in .debt/scanners-to-run.txt\n' >&2
# A new audit replaces the pending todos. Step 2 asks about exactly this set.
PENDING=$(debt_pending_digest) || exit 1
PENDING_LIST=$(debt_pending_todos 2>/dev/null) || exit 1
printf 'pending: %s\n' "${PENDING:-none}"
[ -z "$PENDING_LIST" ] || printf '%s\n' "$PENDING_LIST"
__YELLOW_DEBT_BASH__
```

## Step 2: Approve Replacing the Pending Todos

The block printed `pending: none`, or a digest and the pending todos. With `none`,
go on to Step 3. With no `pending:` line there is nothing to scan: report its
message and stop.

Otherwise use AskUserQuestion before any scanner starts: "This audit replaces the N
pending findings from the last one. Delete them once the new results are ready?"

- **Delete and run the audit**
- **Stop** — keep them, for example to run `/debt:triage` first

Only that first answer approves the deletion, and only for the digest printed. On
"Stop", a missing or unclear answer, an error, or no AskUserQuestion in this
session, say "Audit stopped. The pending findings are unchanged." and stop.

## Step 3: Run the Scanners

1. Remove the old output of the scanners that run now, so that it can't stand in
   for one that fails. The other scanners' output is kept:

   ```bash
   while IFS= read -r s; do
     rm -f -- ".debt/scanner-output/$s-scanner.json" || exit 1
     printf '%s\n' "$s"
   done < .debt/scanners-to-run.txt
   ```

   If this fails, report the error and stop. No todos were deleted.
2. In one response, launch one Agent per printed scanner with subagent type
   `yellow-debt:scanners:<scanner>-scanner` and `run_in_background: true`. In the
   same response start the deadline: a background Bash call `sleep 1800` described
   as "Scanner deadline".
3. Each prompt tells the agent to read `.debt/file-list.txt`, write findings to
   `.debt/scanner-output/<scanner>-scanner.json`, and, if
   `.debt/severity-filter.txt` exists, keep to that minimum severity.

**Wait for every scanner to end.** A launch receipt is not a result. The host
reports each end with a completion notification, in any order, in this turn or a
new one. Match it to its scanner by the task ID on the receipt. While one is
missing and the deadline has not completed, end the turn with "Waiting for <n> of
<N> scanners." Do not poll, sleep in the foreground, or start the synthesizer. If
the timer can't start or fails, keep waiting and tell the user that they can stop
the wait. If the Agent tool returns reports instead of receipts, no wait is needed.

Then sort each scanner once, by its first notification:

- **Done:** it ended as `completed` and its own output file is a JSON object
  with `schema_version` "2.0" and a `findings` array, which may be empty. Check
  the file yourself. Never open a path that a result names.
- **Failed:** any other end, or no valid output file. Delete its output file, even a
  valid one, so that the synthesizer does not read partial results.
- **Missing:** no notification at the deadline. Stop it with TaskStop and delete its
  output file, which may be half written.

Stop the timer if it is still running. Log each failed or missing scanner as
`[audit] Warning: <scanner> failed — proceeding with partial results`. If more than
half did not finish, abort: report them, keep `.debt/scanner-output/`, and delete no
todos.

## Step 4: Synthesize

If a scanner failed or is missing and Step 1 printed a digest, first ask with
AskUserQuestion: "<scanners> did not finish. Their pending findings would be deleted
with no new results. Go on?" Options: **Delete and finish the report**, **Stop**. On
anything but the first, say that the pending findings are unchanged and stop.

Launch `yellow-debt:synthesis:audit-synthesizer`. It merges
`.debt/scanner-output/`, writes the report to
`docs/audits/YYYY-MM-DD-audit-report.md` and creates the todo files in
`todos/debt/`. Name the failed and missing scanners in its prompt, and put this
line on its own, with the approved digest or `none`:

```text
approved-pending: <digest>
```

It runs in the background, so end the turn with "Waiting for the synthesizer." until
its completion notification arrives. Then:

- `AUDIT_NEEDS_APPROVAL pending=<digest> count=<N>`: the pending todos changed while
  the audit ran, and nothing was deleted. Ask the Step 2 question again for this
  count. On approval launch the synthesizer again with that digest. The scanner
  outputs are still valid.
- It failed, or named no report: say so and use "Synthesis failure" below.
- Otherwise show its summary. When a scanner failed or is missing, call the audit
  partial and never say that its category is clean.

## Example Usage

```bash
# Full codebase audit
$ARGUMENTS

# Audit specific directory
$ARGUMENTS src/

# Run only complexity scanner
$ARGUMENTS --category complexity

# Filter to high severity findings
$ARGUMENTS --severity high

# Combined: audit src/ for high+ complexity issues
$ARGUMENTS src/ --category complexity --severity high
```

## Output

- Scanner outputs: `.debt/scanner-output/<scanner>-scanner.json`
- Audit report: `docs/audits/YYYY-MM-DD-audit-report.md` (generated by
  synthesizer)
- Todo files: `todos/debt/NNN-pending-SEVERITY-slug.md` (generated by
  synthesizer)

## Error Handling

**Scanner failures**: If ≤50% of scanners fail, audit continues with partial
results. If >50% fail, audit aborts.

**Synthesis failure**: Scanner outputs preserved in `.debt/scanner-output/` for
manual inspection or retry.

**File enumeration failure**: Usually indicates path doesn't exist or isn't
tracked by git.

## Recovery

If audit fails:

1. Check `.debt/scanner-output/` for scanner outputs
2. Re-run with `--category <name>` to retry specific scanner
3. Check logs for error messages with `[audit]` prefix
