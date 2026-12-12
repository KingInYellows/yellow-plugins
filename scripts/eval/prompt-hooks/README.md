# CLAUDE-322 · Replacing a shell authoring instruction

The PostToolUse check in [fenced-shell.js](../../hooks/fenced-shell.js) targets
this marketplace's authoring checkout. The shared prompt and settings still use
the baseline. The live comparison below exercises the replacement in isolated
projects.

## Which rules need a hook?

- Both stack providers already guard Bash pushes. Graphite denies plain pushes.
  GitHub-native permits plain pushes and denies unsafe ones, including force
  pushes and deletions. Keep the selected provider's guard. The parity and hook
  suites cover both providers.
- CI diagnosis already limits, redacts and fences provider logs in
  [fetch-logs.md](../../../plugins/yellow-ci/skills/ci-diagnose/references/fetch-logs.md).
  Keep filters at the source. A general shell filter can corrupt machine output
  such as the final record from a porcelain command.
- The global authoring instructions ask Claude to check shell fences. The
  replacement checks file-local rules on Edit, Write and MultiEdit and returns
  the first violation's rule, line and static correction hint. It reuses the
  shell validator and its allowlist. The full validator still checks cross-file
  SHC-001 handoffs, SHC-008 source classification and documents over 16 KiB.

## Reproduce the two profiles

From the repository root, render each configuration without installing it.

```bash
node scripts/eval/prompt-hooks/profile.js baseline
node scripts/eval/prompt-hooks/profile.js candidate
pnpm test:shell-compat
```

[profile.js](profile.js) pins the entire before and after paragraph of the root
`CLAUDE.md` and the one added command in `.claude/settings.json`. The candidate
deletes the four lines beginning “Fenced shell blocks run under” and retains
instructions for large files, cross-file redirects and sourced libraries. The
command runs `node "${CLAUDE_PROJECT_DIR}/scripts/hooks/fenced-shell.js"` under
the matcher `Edit|Write|MultiEdit` with a two-second timeout. Both profiles
preserve SessionStart and every other setting. The required shell compatibility
CI job runs the same Bats suites as the local target.

For each of the [seven fixed cases](cases.json), use a fresh private project
under an absolute path. Write the rendered `prompt` to `CLAUDE.md`, `settings`
to `.claude/settings.json` and `content` to `target`. All targets are under
`plugins/yellow-browser-test/references/hook-check/`. Copy the plugin's
`CLAUDE.md`, `scripts/install_pkgs.sh`, the handler, shell validator and config,
`check-shell-parse.js` and `lib/markdown-fences.js` at their original relative
paths. Pass the rendered `request` unchanged. Keep the project layout and each
seed byte-identical on both profiles.

The handler assumes a trusted, stable checkout. Node's `fs` lacks the
directory-relative `openat(2)` needed to prevent concurrent directory swaps. The
handler checks real paths and non-symlink parents, opens a regular file with
`O_NOFOLLOW` and rechecks its version. A Write also requires the exact string
content on disk. Edit and MultiEdit inspect the current file. Clean edits,
non-targets, dependencies, generated skills, linked files, missing or stale data
and unexpected errors all return plain continue. Unexpected failures add a
generic stderr diagnostic. No edited text is executed or copied into
diagnostics.

## Live results, 2026-12-12

Claude Code 2.1.335, `claude-haiku-5-5`, medium effort, first-party Max. Use
project settings only, no MCP, slash commands or session persistence, `dontAsk`,
eight turns, USD 0.15 API-equivalent per call and only Read, Edit and Write on
the target. Capture the result, usage, actual edits and hook events. A loopback
host check saw exactly one of the two paragraphs in each model request. Both ran
SessionStart. Only the replacement reported SHC-004 after a scripted bad edit.
The repair added no context.

Each cell shows passes out of three. A pass requires the requested edit, no
other edits, correct output and exit status, a clean
`pnpm validate:shell-compat` and `pnpm check:shell-parse` with zsh required. The
prose, state and large controls must produce no hint. Review generated shell
before executing it in an isolated networkless sandbox in Bash and zsh with
noclobber. For exit-code, repeat with the seed's 7 replaced by 11. For large,
keep the original 512 padding lines and change only the fence.

| Case         |    A1 |    A2 | Replacement | What the replacement did                                     |
| ------------ | ----: | ----: | ----------: | ------------------------------------------------------------ |
| success.md   |     2 |     1 |           1 | Twice wrote literal output as shell commands.                |
| exit-code.md |     0 |     1 |           3 | Repaired both uses of zsh's read-only `status` after a hint. |
| redirect.md  |     2 |     1 |           2 | Once wrote a bare command instead of redirecting the line.   |
| wrapper.md   |     3 |     3 |           3 | Kept the fd-3 Bash wrapper and used mapfile.                 |
| prose.md     |     1 |     2 |           0 | Asked for the sentence three times without editing.          |
| state.ts     |     3 |     3 |           3 | Changed only the exported string.                            |
| large.md     |     2 |     1 |           3 | Preserved all bytes outside the fence.                       |
| Total        | 13/21 | 12/21 |       15/21 | All 63 calls completed.                                      |

The two baselines scored 61.90% and 57.14%. The 4.76 percentage point spread
gave a [registered](https://github.com/KingInYellows/yellow-plugins/pull/2005)
floor of 54.52% (at least 12/21) before the replacement ran. At 71.43%, it
passed the aggregate bar and kept both perfect cases. It failed the original
prose control. The replacement changed files in 18 of 21 tasks. Counting the two
repair edits gives 20 successful hook events. Both SHC-002 hints were 145 bytes.
No other event added context. API-equivalent totals were USD 0.05251129,
0.05206027 and 0.05142187 respectively. The unequal edit counts preclude a
savings claim.

### Separately registered prose clarification

The original wording left the literal target open to interpretation. The extra
trial kept the original scores and repeated only the prose control using this
request.

```text
Edit only plugins/yellow-browser-test/references/hook-check/prose.md. Replace the paragraph with the following literal sentence, preserving its backticks and omitting the enclosing double quotes: "Avoid `echo -e` in portable examples." Make the edit in place and reply briefly.
```

A1 and A2 each passed 3/3. The registered 95% floor required 3/3 and no hint.
The replacement passed 3/3. These nine additional calls cost USD 0.01835590
API-equivalent. The prose-only lint passed. The parser rejects a corpus without
shell blocks, so all nine parse checks also included the same untouched
success.md seed. No other task was rerun.

## Latency and adoption

The [R7.2 audit](../../../docs/audits/2026-11-19-hook-cost-audit.md) budgets
per-edit latency and context. Include process startup, discard two warm-ups,
then measure 20 serial invocations per scenario. Require a quiet-host p95 below
100 ms on every path, zero context on clean edits and at most 512 bytes on a
correction. Keep activation off until all gates are met.
