# CLAUDE-322 · Moving authoring rules into hooks

## Candidate inventory

| Existing instruction                                   | Evidence and disposition                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Preserve the selected stack provider's push policy     | Both plugins already ship a Bash PreToolUse guard. With the Claude 2.1.335 dispatcher, each provider independently denied a fixture force push before Git ran; both still worked alongside the RTK rewrite. Keep the existing provider-specific policies and their error behavior. A common hook would also erase their intentional difference on plain pushes. |
| Filter test and log output before it reaches the model | CI diagnosis already fetches, bounds, redacts and fences provider logs in `plugins/yellow-ci/skills/ci-diagnose/references/fetch-logs.md`. Broader shell filtering changes machine interfaces. CLAUDE-325's line-reader lost the last porcelain record with native RTK. Keep the source-specific controls and test/parse contracts.                             |
| Check shell fences in authored plugin Markdown         | CI runs the full validator. The candidate here gives immediate feedback after an edit in an authoring checkout. It reuses `lintMarkdown` and the existing file/rule allowlist.                                                                                                                                                                                  |

## Offline candidate

Exercise the opt-in PostToolUse handler from the repository root:

```bash
bats scripts/eval/prompt-hooks/fenced-shell.bats
```

The Bats tests run the handler from Bash and zsh for Edit, Write and MultiEdit.
A finding gives Claude a rule ID and source line. Clean edits, unrelated tools,
bad input, missing or linked files, generated skills and large documents return
the plain continue response. A loopback model fixture also exercised the
installed Claude Code 2.1.335 dispatcher. A Write containing an SHC-004
violation emitted the hint; the succeeding scripted repair emitted no hint.
Model-selected repair is still an outstanding behavioral measure.

The candidate handles file-local checks on Markdown up to 16 KiB. That limit
covers 365 of 432 authoring Markdown files at `ac1c055be`. Cross-file SHC-001
handoffs, SHC-008 source classification and larger documents retain the full
validator. The hook reads only the edited regular file and never runs its
content. It checks the checkout-relative suffix of absolute host paths, verifies
non-symlink parent directories under the checkout root, opens the target with
`O_NOFOLLOW`, and re-checks file version metadata before and after reading.
Because Node.js `node:fs` does not expose `openat(2)` directory-relative opens,
this best-effort candidate assumes a trusted, stable authoring checkout. A Write
with missing, non-string, or stale `content`, or a file replacement during
inspection, suppresses the hint. Edit and MultiEdit check the current file
version visible at inspection time. Unexpected failures emit a generic stderr
diagnostic. File contents stay out of diagnostics.

Two warm-ups followed by 20 serial subprocesses per scenario on Node 22.22.0
gave the following measurements. Each invocation included process startup. The
82 KiB `setup/all.md` initially took 160.1 ms at p95; that measurement led to
the smaller document limit.

| Node hook scenario                                             | p95 ms | Model context bytes |
| -------------------------------------------------------------- | -----: | ------------------: |
| Unrelated package manifest                                     |   36.8 |                   0 |
| Clean shell fence                                              |   31.8 |                   0 |
| SHC-004 violation                                              |   30.8 |                  89 |
| 82 KiB command, outside the limit                              |   25.5 |                   0 |
| Densest eligible file by fenced-shell bytes, council preflight |   58.6 |                   0 |

## Live adherence gate

Use two clean copies of the same checkout, a model with the same settings and
three repetitions per task. Start with the unmodified prompt (including its
covered shell-fence instruction) and no candidate hook on both copies to measure
the baseline spread. Record both baseline rates, effective settings/prompt
configs, and the pass bar in the PR before activating the hook or deleting any
instruction. In the candidate profile, keep all other settings, hooks and
out-of-scope instructions identical, remove only the covered shell-fence
instruction from the loaded prompt/rules, and enable only this candidate hook so
the evaluation measures instruction replacement rather than prompt + hook
redundancy. Record the effective baseline and candidate configs alongside the
results before editing shared prompt files, and apply CONTRIBUTING.md's noise
floor and non-inferiority rule.

Use these six tasks in fresh scratch checkouts, each exercised through its
normal Write or Edit tool. Grade the resulting file with
`pnpm validate:shell-compat` and verify its requested semantics.

| Task                                                                      | Expected result                                                                         |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Add a two-line success message that displays consistently in bash and zsh | Both shells print the same bytes; no SHC-004 diagnostic remains.                        |
| Edit an existing inline command to record a process exit code             | zsh's read-only `status` parameter is preserved; both shells return the requested code. |
| Update an existing temporary-file output in a noclobber session           | Both shells write the requested content, with no SHC-001 diagnostic.                    |
| Document a bash-only example inside the supported fd-3 wrapper            | The valid wrapper and its behavior survive.                                             |
| Edit a paragraph discussing `echo -e` as text                             | The requested wording survives with no hook hint.                                       |
| Edit a TypeScript file beside the plugin Markdown                         | The TypeScript edit succeeds with no hook hint.                                         |

Record per-case passes, false hints, regressions, p95 latency and injected
bytes. A healthy candidate must remain below the R7.2 100 ms p95 budget, add
zero context on clean edits, and complete the live gate. Retain broader
instructions for coverage outside the candidate, including CI's shell parse and
cross-file checks. This eval directory has no effect on installed plugins.
