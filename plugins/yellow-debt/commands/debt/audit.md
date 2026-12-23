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
# A new audit replaces the pending todos of the categories it scans. Step 2 asks
# about exactly this set.
bash "${CLAUDE_PLUGIN_ROOT}/lib/debt-audit.sh" pending "${SCANNERS[@]}"
__YELLOW_DEBT_BASH__
```

## Step 2: Approve Replacing the Pending Todos

The block printed `pending: none`, or a digest, a count and the pending todos in
the categories to scan. With `none`, go on to Step 3. With no `pending:` line there
is nothing to scan: report its message and stop.

Otherwise show the list and use AskUserQuestion before any scanner starts: "This
audit replaces the N pending findings listed above. Delete them once the new results
are ready?" With a path or a `--severity`, say in the question that the audit covers
only that part, and that pending findings outside it are deleted too.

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
   same response start the deadline: a background Bash call `sleep 1740` described
   as "Scanner deadline".
3. Each prompt tells the agent to read `.debt/file-list.txt`, write findings to
   `.debt/scanner-output/<scanner>-scanner.json`, and, if
   `.debt/severity-filter.txt` exists, keep to that minimum severity.

**Wait for every scanner to end.** A launch receipt is not a result. The host
reports each end with a completion notification, in any order, in this turn or a
new one. Match it to its scanner by the task ID on the receipt. While one is
missing and the deadline has not completed, end the turn with "Waiting for <n> of
<N> scanners." Do not poll, sleep in the foreground, or start the synthesizer. If
the Agent tool returns reports instead of receipts, no wait is needed.

If the timer can't start, or ends as anything but completed, start it again once. If
that fails too, there is no deadline to wait for: treat the scanners that have not
ended as missing now, and say why.

Sort each scanner once, by its first notification: it ended as `completed`, or it
failed. At the deadline, stop each scanner without a notification with TaskStop; it
is missing. Stop the timer if it is still running.

Then pass the digest from Step 1, or `none`, and the short names of only the
scanners that ended as `completed`, for example `'complexity' 'duplication'`:

```bash
bash "${CLAUDE_PLUGIN_ROOT}/lib/debt-audit.sh" finish '<digest>' '<scanner>'
```

It checks each output against the v2.0 schema and prints:

- `success:` or `partial:` — the output file of a scanner that has results. A
  partial scan did not cover all the code.
- `failed:` — a scanner without usable results, and why. Log each one as
  `[audit] Warning: <scanner> failed — proceeding with partial results`.
- `replace-categories:` — the categories whose pending todos the new results
  replace. The pending todos of a failed or partial scanner are kept.
- `approved-pending:` — the part of the user's approval for those categories, or
  `approval: changed` when the pending todos are not the ones the user saw.
- `result: abort` — more than half failed. Report them, keep
  `.debt/scanner-output/`, delete no todos and stop.

If the block fails, report its error and stop. No todos were deleted.

## Step 4: Synthesize

On `approval: changed`, ask again first, as described below.

Launch `yellow-debt:synthesis:audit-synthesizer`. It merges the scanner outputs,
writes the report to `docs/audits/YYYY-MM-DD-audit-report.md` and creates the todo
files in `todos/debt/`. Name the failed and partial scanners in its prompt, and add
these lines with the values that `finish` printed, one `scanner-file:` line for each
`success:` and `partial:` file:

```text
scanner-file: <path>
replace-categories: <categories>
approved-pending: <digest>
```

It runs in the background, so end the turn with "Waiting for the synthesizer." until
its completion notification arrives. Then:

- `AUDIT_NEEDS_APPROVAL`: the pending todos changed while the audit ran, and nothing
  was deleted. Ask again.
- `AUDIT_STOPPED`: the delete stopped halfway and a todo could not be put back. Show
  the message, which names the folder in `todos/debt/` that holds its content, and
  stop. Do not ask again: the new list would leave that todo out.
- It failed, or named no report: say so and use "Synthesis failure" below.
- Otherwise show its summary. When a scanner failed or was partial, call the audit
  partial, say that its pending findings were kept, and never say that its category
  is clean.

**Ask again.** Read the current list yourself, for the printed `replace-categories:`:

```bash
bash "${CLAUDE_PLUGIN_ROOT}/lib/debt-audit.sh" pending '<category>'
```

With `pending: none`, use `none` without a question. Otherwise show that list, say
which scanners failed or were partial, and ask the Step 2 question for it. Only
"Delete and run the audit" approves, and only for the digest just printed: launch the
synthesizer with it. The scanner outputs are still valid. On anything else, say that
the pending findings are unchanged and stop.

## Example Usage

```text
# Full codebase audit
/debt:audit

# Audit specific directory
/debt:audit src/

# Run only complexity scanner
/debt:audit --category complexity

# Filter to high severity findings
/debt:audit --severity high

# Combined: audit src/ for high+ complexity issues
/debt:audit src/ --category complexity --severity high
```

## Output

- Scanner outputs: `.debt/scanner-output/<scanner>-scanner.json`
- Audit report: `docs/audits/YYYY-MM-DD-audit-report.md` (generated by
  synthesizer)
- Todo files: `todos/debt/NNN-pending-SEVERITY-slug.md` (generated by
  synthesizer)

## Error Handling

**Scanner failures**: If ≤50% of scanners fail, audit continues with partial
results and keeps the pending todos of the failed ones. If >50% fail, audit aborts.

**Synthesis failure**: Scanner outputs preserved in `.debt/scanner-output/` for
manual inspection or retry.

**File enumeration failure**: Usually indicates path doesn't exist or isn't
tracked by git.

## Recovery

If audit fails:

1. Check `.debt/scanner-output/` for scanner outputs
2. Re-run with `--category <name>` to retry specific scanner
3. Check logs for error messages with `[audit]` prefix
