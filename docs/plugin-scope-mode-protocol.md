# Plugin Scope/Mode Interface Protocol

The scope and mode conventions that yellow-plugins command surfaces currently
share. This document records CURRENT behavior — it is descriptive, not
aspirational; every contract below is derived from a shipped surface (the tables
normalize source prose into structured form; the command files remain
authoritative). Coverage is the review-pipeline and workflow command family —
unrelated surfaces with their own flag grammars (e.g. `/docs:diagram [scope]`)
are out of frame. Sibling of `docs/plugin-credential-status-protocol.md` (same
descriptive-not-aspirational framing; that doc lists its adopters and
non-adopters inside its closing section rather than as top-level headings).

**Non-goal (explicit):** unifying the divergent semantics documented below is
future work, not part of the PR that introduced this document. Where two
surfaces disagree, this document records the disagreement; it does not resolve
it.

## Interface 1: `--non-interactive` flag

Suppresses human gates for unattended invocation. Callers that pass the flag
accept responsibility for pushes and skipped confirmation prompts.

### Contract

| Property                   | Value                                                                                                                                                                                                                                                                                                                                                                           |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Token                      | exactly `--non-interactive`, whitespace-separated in `$ARGUMENTS`                                                                                                                                                                                                                                                                                                               |
| Parsing                    | split on whitespace; remove the flag token; any OTHER `--`-prefixed token is a hard error (`unknown flag`)                                                                                                                                                                                                                                                                      |
| Default                    | OFF                                                                                                                                                                                                                                                                                                                                                                             |
| Effect (`/review:pr`)      | suppresses the push-confirmation prompt and the "save learnings" prompt (P2 memory writes are skipped, not prompted) — the command file's flag handling names the exact gate steps                                                                                                                                                                                              |
| Effect (`/review:resolve`) | suppresses the spawn-cap, CONFLICT, issue-filing, verify-command, and push-confirmation gates; each falls back to an unattended rule: the spawn-cap, CONFLICT, and push rules live in `plugins/yellow-review/commands/review/resolve-pr.md` Steps 4-6, while the issue-filing and verify-command write rules live in `plugins/yellow-review/references/resolve/dispositions.md` |

Defined identically in `plugins/yellow-review/commands/review/review-pr.md` Step
1 and `plugins/yellow-review/commands/review/resolve-pr.md` Step 1.

Unattended issue creation is deliberate and capped: under the flag,
`/review:resolve` files a follow-up issue only for a thread its resolver marked
out of scope with a one-line reason, at most 3 per PR per run (the rest stay
open as blocking), deduped by a marker in the issue body. It is the first
non-interactive `gh issue create` in the repo; every other issue path (for
example `yellow-browser-test`'s `test-reporter`) stays gated. Likewise
`resolve_pr.verify_command` runs unattended only when
`resolve_pr.verify_unattended: true` is set, `yellow-plugins.local.md` is
untracked and ignored (so a committed config value is never executed without a
human, and the file does not trip the clean-tree check), and the fix touches no
runner files.

Known gap (current behavior, recorded not resolved — see the non-goal above):
`--non-interactive` does NOT suppress `/review:pr` Step 9a's
knowledge-compounder dispatch, which fires whenever P0/P1/P2 findings exist;
that agent's own M3 confirmation uses AskUserQuestion before any solution-doc
write, so a fully-unattended caller can still encounter one prompt. (Step 9b's
memory writes ARE non-interactive-aware: P2 recording is skipped rather than
prompted.)

### Adopters

| Surface                 | Role                                              |
| ----------------------- | ------------------------------------------------- |
| `/review:pr`            | accepts the flag (definition site)                |
| `/review:resolve`       | accepts the flag (definition site)                |
| `/review:sweep`         | forwards the flag to both commands above          |
| `/review:sweep-all`     | forwards via `/review:sweep` per PR               |
| `/review:resolve-stack` | forwards to `/review:resolve` per PR in the stack |

### Non-adopters (interactive-only surfaces)

`/review:all`, `/flow:work`, `/flow:review`, `/flow:compound`, `/debt:audit`,
and all setup commands have no `--non-interactive` mode today. Their gates
(AskUserQuestion checkpoints, push confirmations) are always live.
(`/review:all` has its own scope grammar — Interface 5 below.)

## Interface 2: `--in-pr` flag

Switches `/flow:compound` from live-conversation sourcing to PR-context sourcing
(PR body + commit subjects) so a solution doc can co-ship with the code change.

### Contract

| Property     | Value                                                                                                                    |
| ------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Token        | literal `--in-pr` anywhere in whitespace-separated `$ARGUMENTS`                                                          |
| Parsing      | detect, then STRIP from the user hint before forwarding the remainder (`--in-pr extra context` forwards `extra context`) |
| Default      | OFF (standard mode: live conversation is the source)                                                                     |
| Precondition | on a feature branch with an open PR                                                                                      |

Defined in `plugins/yellow-core/commands/flow/compound.md` Step 2.

### Adopters

`/flow:compound` only. No other surface accepts `--in-pr`.

## Interface 3: Debt scanner file interface

Scope/mode for `/debt:audit` scanners is passed via a file contract rather than
flags: the orchestrator writes plain-text scope files (`.debt/file-list.txt`,
`.debt/scanners-to-run.txt`, and optional `.debt/severity-filter.txt`), each
scanner agent writes findings JSON conforming to the Scanner Output Schema v2.0
to `.debt/scanner-output/`, and the synthesizer merges the JSON files.

### Contract

Canonical definition: `plugins/yellow-debt/skills/debt-conventions/SKILL.md` §
"Scanner Output Schema (v2.0)". This protocol doc does not duplicate the schema
— the skill is the single source; consult it for field-level detail (`category`,
`severity`, `effort`, `failure_scenario`, etc.).

### Adopters

The five yellow-debt scanner agents plus `audit-synthesizer`. This is a
file-based interface, deliberately different from Interfaces 1–2: scanner output
is machine-merged, so a structured file beats flag plumbing.

## Interface 4: Positional-type detection (`/flow:review`)

`/flow:review` dispatches on the TYPE of its positional argument instead of a
mode flag.

### Contract

| Argument shape                                                 | Route                                                                  |
| -------------------------------------------------------------- | ---------------------------------------------------------------------- |
| existing file path                                             | session-level review mode                                              |
| path-like but missing (ends `.md`, starts `./`/`../`/`plans/`) | error + list recent plans, stop                                        |
| PR number / URL / branch name                                  | redirect to `/review:pr` (yellow-review), with install notice fallback |

Defined in `plugins/yellow-core/commands/flow/review.md` Step 1 ("Argument
Disambiguation").

### Adopters

`/flow:review` only. The two nearest comparisons do not dispatch across types:
`/review:pr` accepts PR#/URL/branch/blank but resolves every shape to the same
PR-number extraction and downstream route, and `/flow:work` validates a single
expected type (a plan path). `/review:all`'s `scope=` values are keyword
dispatch, not type dispatch (Interface 5 below).

## Interface 5: `scope=` keyword values (`/review:all`)

`/review:all` selects its PR set via a positional `scope` keyword rather than a
flag.

### Contract

Canonical definition: `plugins/yellow-review/commands/review/review-all.md` Step
1 ("Resolve PR List") — `stack` (the default when the argument is empty or
"stack") walks the current Graphite stack base→tip, `all` reviews every open
non-draft PR authored by the caller, and a numeric `PR#` is a single-PR
convenience alias. This doc does not restate the per-scope resolution steps; the
command file is the single source.

### Adopters

`/review:all` only. It does not accept `--non-interactive` (its push gates are
always live). Its `scope=stack` traversal follows the shared `stack-traversal`
skill, while the `scope=all` and `scope=PR#` branches are review-all-specific
(per the command file's own inline comment).

## Interface 6: `--report-only` flag (`/review:pr`)

Reports findings without changing the tree. For callers that run review as a
step inside a workflow that does not own the checkout.

### Contract

| Property | Value                                                                                                                                                                                                                                           |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Token    | exactly `--report-only`, whitespace-separated in `$ARGUMENTS`                                                                                                                                                                                   |
| Parsing  | same as Interface 1; combines with `--non-interactive`                                                                                                                                                                                          |
| Default  | OFF: a direct `/review:pr <PR>` applies fixes                                                                                                                                                                                                   |
| Effect   | runs Steps 1, 3a–6 and 10 and the Step 6 ledger write; skips the clean-tree check, checkout, fix application, simplifier pass, commit/push and knowledge compounding. `git status`, HEAD and the current branch are unchanged                   |
| Tree     | reviews in place when HEAD is already the verified PR head and the tree is clean; otherwise reads a detached worktree of the PR head under the git common dir (`skills/pr-review-workflow/scripts/report-only-root`), removed before the report |

Defined in `plugins/yellow-review/commands/review/review-pr.md` Step 1 and
`plugins/yellow-review/references/review-pr/report-only.md`.

### Callers

| Caller                                       | Passes `--report-only` | Why                                                                                        |
| -------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------ |
| direct `/review:pr`, `/flow:review` redirect | no                     | the user's own review loop fixes every P1                                                  |
| `/review:sweep`, `/review:sweep-all`         | no                     | their job is a merge-ready PR; `/review:resolve` then settles the threads the fixes answer |
| `/flow:work` Phase 5                         | yes                    | the review is a step inside the work run; findings go back to the user to act on           |

### Installed versions without the flag

The flag exists since yellow-review 3.14.0. An older version rejects it or
ignores it, and a version that ignores it applies fixes. A caller that needs a
read-only review therefore checks the active install's manifest first
(`plugins/yellow-core/lib/review-report-only.js`) and skips the review when the
plugin is missing, too old, or can't be identified. It never retries without the
flag, because that is a request to apply fixes.

## RECOMMENDED (not yet uniform): diff-scope vs file-scope

turbo's skill conventions define a scope interface worth adopting for FUTURE
surfaces that operate on "the current change": resolve scope in three branches —
explicit path argument → that file; dirty working tree → the diff; clean tree →
the branch diff against trunk. The concrete 3-branch shape lives in the EXTERNAL
turbo project's `claude/skills/simplify-code/SKILL.md` — not a file in this
repository; the citation trail is recorded in
`plans/tier-2-structural-optimizations.md`.

No yellow-plugins surface implements this today — `/review:pr` always diffs a
PR, `/flow:review` takes a plan file, `/debt:audit` scans a tree. This section
is a recommendation for new surfaces, explicitly marked not-yet-uniform;
adopting it on existing surfaces is out of scope (see the non-goal at the top).

## Adding a new scope/mode surface

1. Prefer one of the six interfaces above over inventing a new flag grammar;
   `--non-interactive` parsing (Interface 1) is the template for any new boolean
   mode flag (exact token, whitespace split, unknown-flag hard error, OFF
   default).
2. Add a one-line "conforms to / diverges from" cross-reference in the new
   command file pointing at this document.
3. Record any deliberate divergence here in the same PR.
