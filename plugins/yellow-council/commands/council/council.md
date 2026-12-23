---
name: council
# prettier-ignore
description: "On-demand cross-lineage code review fanning out to an in-process Claude reviewer plus the Codex (via yellow-codex), Gemini, and OpenCode CLIs in parallel for advisory consensus. Modes: plan | review | debug | question."
argument-hint: '<plan|review|debug|question> [args]'
allowed-tools:
  - Bash
  - Read
  - Grep
  - Glob
  - Agent
  - AskUserQuestion
  - Write
skills:
  - council-patterns
---

# /council — Cross-Lineage Code Review

Fan out a context pack to up to four reviewers in parallel — an in-process
Claude reviewer plus the Gemini and OpenCode CLIs, and for `review` the Codex
CLI, which reviews the same diff — synthesize their verdicts inline, and persist the full report to `docs/council/<date>-<mode>-<slug>.md`.

Output is **advisory and on-demand only** — never blocks merges, never
auto-commits, never auto-triggers. The user decides what to do with the
verdicts.

Read `council-patterns` skill for canonical CLI invocation patterns, per-mode
pack templates, redaction rules, slug derivation, timeout handling, and atomic
file write conventions.

**Done when** Step 10 has printed the synthesis, or the Step 8 Cancel path has
cleaned up. A failure that stops the run reports the reference's error line.

## How to run this command

The steps below are an ordered spine. Each step names the reference that holds
its exact procedure, under `${CLAUDE_PLUGIN_ROOT}/references/council/`.

- **Read a step's reference when you enter that step**, with the Read tool, and
  follow it exactly. A read made before that step does not satisfy it, and a
  reference you hand to a subagent is not one you have read.
- **If a reference cannot be read, stop** before the action it governs and
  report the path that failed. Never rebuild a step's rules from memory.
- **Run context.** Claude Code fills values into this file but not into the
  references, so you fill them in. The plugin root is `${CLAUDE_PLUGIN_ROOT}`,
  and the invocation arguments are exactly `$ARGUMENTS` (nothing between the
  backticks means no arguments). Before you run a reference block, replace every
  plugin-root placeholder in it (the name CLAUDE_PLUGIN_ROOT inside a dollar
  sign and braces) with that root. Replace every quoted arguments placeholder
  (the name ARGUMENTS after a dollar sign, inside double quotes), quotes
  included, with the arguments as one single-quoted shell word: wrap them in `'`
  and write each `'` inside them as `'\''`, so quotes, `$(...)` and backticks in
  the arguments stay inert text. Change nothing else: positional parameters in a
  block are its own shell variables.
- **Subshell isolation.** Each `bash` block runs as a fresh subprocess.
  Variables, functions and `cd` do not persist across blocks. A block that needs
  `GIT_ROOT`, `MODE` or `REST` re-derives them at its top, and a value one block
  prints that a later block needs is carried as a literal the reference names.
- **Publishing is gated.** Staging, state and temp files the steps write before
  Step 8 are allowed; copying the report into `docs/council/` happens only after
  the Step 8 `AskUserQuestion`. Output is advisory: never commit, push or
  auto-fix.
- When anything fails, read `references/council/failure-modes.md` for the
  required behavior and the configuration variables.
- When a step before Step 8 says to run the Step 8 Cancel cleanup block, read
  `references/council/save.md` at that point and run that block from it. This is
  the one case where you read a later step's reference early.

## Workflow

1. **Pre-flight, arguments, lineage** (Steps 1, 2 and 2b). Read
   `references/council/preflight.md`. Check the required tools and shell,
   dispatch on the mode (bare `/council` prints help and exits), and print the
   `COUNCIL_MODELS` line and egress mode. Stop on any pre-flight error.
2. **Pack assembly** (Step 3). Read `references/council/pack.md`. Validate the
   mode's inputs, build the context pack, measure it and cap it at 100K bytes.
   An empty review diff stops the run before any reviewer starts. For `review`,
   keep the last `CODEX_SCOPE=` line it prints.
3. **Fan-out** (Step 4). Read `references/council/fan-out.md`. Mint the claude
   fenced path, apply the Codex scope gate, spawn the eligible reviewers in one
   message, then parse, classify and record every slot in the state file.
4. **Synthesis** (Step 5, parts 5a to 5e). Read
   `references/council/synthesis.md`. Stage, normalize and anonymize, run Pass A
   and Pass B, then assemble and de-anonymize with the report template it holds.
5. **Slug and report** (Steps 6 and 7). Read `references/council/report.md`.
   Derive the slug and target path, then stage, write and assemble the full
   report with every reviewer's redacted output.
6. **Confirm and save** (Steps 8 and 9). Read `references/council/save.md`. Ask
   with `AskUserQuestion` before saving the report; on Cancel run its cleanup.
   On Save, copy the assembled report into `docs/council/` and clean up.
7. **Inline output** (Step 10). No reference. Print the synthesis report
   (Headline, Agreement, Disagreement, Summary) to the user. Do not paste raw
   reviewer outputs inline; give the file path:

   ```text
   $SYNTHESIS_MD

   Full reviewer outputs and detailed findings: $REPORT_PATH
   ```

   This is the final output of the command. Exit 0.
