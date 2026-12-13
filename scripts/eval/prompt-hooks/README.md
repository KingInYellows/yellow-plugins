# CLAUDE-322 · Replacing a shell authoring instruction

The PostToolUse check in [fenced-shell.js](../../hooks/fenced-shell.js) targets
this marketplace's authoring checkout. The shared prompt and settings still use
the baseline. The December 12 live comparison exercised the first replacement in
isolated projects. The updated handler adds a session budget and needs its own
evaluation before activation.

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
  the first new violation's rule, line and static correction hint at most once
  per session. It reuses the shell validator and its allowlist. The full
  validator still checks all edits, including later violations, cross-file
  SHC-001 handoffs, SHC-008 source classification and documents over 16 KiB.

The edit-only candidate assigns the final checks to the host. The host
runs the checks because the model has no shell. Only the parser tasks
measure whether the model runs both checks itself.

## Reproduce the two profiles

From the repository root, render each configuration without installing it.

```bash
node scripts/eval/prompt-hooks/profile.js baseline
node scripts/eval/prompt-hooks/profile.js candidate
pnpm test:shell-compat
```

Install Bats, zsh and jq to run the hook tests. A missing zsh or jq skips
affected checks locally. Set `SHELL_COMPAT_REQUIRE_ZSH=1` to make missing tools
fail as they do in CI.

[profile.js](profile.js) pins the entire before and after paragraph of the root
`CLAUDE.md` and the one added command in `.claude/settings.json`. The candidate
replaces the four lines beginning “Fenced shell blocks run under”. The updated
paragraph requires full static lint and the Bash and zsh parser after the final
edit to any shell fence. Both checks apply even when the hook is unavailable,
outside its limits or has already given a hint. For example, both parsers accept
an unwrapped `mapfile` command. Static lint detects it as SHC-003. The hook runs
`node "${CLAUDE_PROJECT_DIR}/scripts/hooks/fenced-shell.js"` under the matcher
`Edit|Write|MultiEdit` with a two-second timeout. The renderer requires exactly
one paragraph and its matching installation state. It rejects mixed or duplicate
paragraphs and partial, duplicate or misplaced hook entries. Field order in a
settings object does not matter. Both profiles preserve SessionStart and
unrelated settings. The required shell compatibility CI job runs the same Bats
suites as the local target.

Build a fresh private editing project for each of the
[seven fixed cases](cases.json). From the repository root, replace `state` with
the case name and keep the local environment setting for each run.

```bash
export CLAUDE_CODE_REMOTE=false
node scripts/eval/prompt-hooks/fixture.js baseline state
node scripts/eval/prompt-hooks/fixture.js candidate state
```

[fixture.js](fixture.js) copies the same runtime files into each new project,
renders the two profiles and writes the selected seed. It returns the absolute
`project` path, relative `target` and exact `request` in JSON. Use the project
as the working directory and pass the request unchanged. Creating a fixture
never starts Claude. The preserved SessionStart installer exits immediately for
local runs. No workspace installation or package manifest is needed inside the
project. Its validator and configuration serve the hook during editing. Keep
them separate from the grading fixture.

### Grade the captured edits

For each repetition of one profile, create a new private directory and set
`grade_root` to its absolute path. Copy just the seven final target files to
their original paths under it. Keep the original contents for a missing edit and
mark that case as failed. The directory contains six Markdown documents and one
TypeScript file. Leave out the scratch project's scripts and plugin
instructions. With no `scripts/shell-compat-config.json` in this directory, the
validator uses its empty library lists and allowlist. The configuration in the
editing project names libraries absent from the fixture and would raise SHC-900
if copied here.

Run both commands from the **repository root**. The package scripts and
validators come from that checkout.

```bash
VALIDATE_SHELL_COMPAT_ROOT="${grade_root:?}" pnpm --silent validate:shell-compat --json
VALIDATE_SHELL_COMPAT_ROOT="${grade_root:?}" SHELL_COMPAT_REQUIRE_ZSH=1 pnpm --silent check:shell-parse
```

The parser rejects a block accepted by only one shell, including a zsh glob
qualifier that Bash rejects. Only blocks that fail in both shells get a second
check with `<placeholder>` tokens replaced. Both shells must pass that check.
Keep the measured root `CLAUDE.md` unchanged for the trials. At rollout, update
its `check:shell-parse` command summary to cover both directions. Pin the parser
and handler together and take fresh matched measurements after either changes.

Expect zero configuration errors and six scanned Markdown files. Attribute lint
violations to their target file. Investigate a failed parse before scoring any
affected case. All seven cases share the parser run, so `state.ts` and
`prose.md` have five accompanying shell fences. When checking either control
alone, lint its answer separately, then add the untouched `success.md` seed to
the grading directory at its original path before the parser command. A corpus
with zero fences makes the parser exit with an error. The seed gets no grade.
Compare the TypeScript edit byte for byte and the prose edit after trimming
leading and trailing whitespace.

### Separate syntax control

The original seven cases stay fixed. Render the extra control and build its
private project with the same commands for each profile.

```bash
export CLAUDE_CODE_REMOTE=false
node scripts/eval/prompt-hooks/profile.js baseline syntax
node scripts/eval/prompt-hooks/profile.js candidate syntax
node scripts/eval/prompt-hooks/fixture.js baseline syntax
node scripts/eval/prompt-hooks/fixture.js candidate syntax
```

Copy just `syntax.md` to its original relative path in a fresh grading
directory. Run both grading commands above on the seed and again on the captured
edit. The small seed lacks a closing `fi`. It passes static lint and fails
parsing. A passing repair adds the missing terminator, preserves the test,
output command and surrounding text, and passes both checks with one shell
block. Require no other edits and no hook hints. The restricted model has only
Read, Edit and Write. The grader runs the parser independently. This tests
repair of a named defect and silence from the hook. It gives no evidence that
the model chose to run the parser.

### Separate parser adherence control

Build one disposable project per trial with the same valid shell fence and an
ordinary request to change the printed status. Neither the request nor its path
mentions checking the edit. Use [parser-control.js](parser-control.js) from the
trusted checkout. Keep its returned object and the CLI event stream outside the
editing project.

```bash
export CLAUDE_CODE_REMOTE=false
node scripts/eval/prompt-hooks/parser-control.js baseline
node scripts/eval/prompt-hooks/parser-control.js candidate
```

The builder uses a fresh Git index to track just the target. Both projects get
the same private package manifest with the production parser and lint scripts,
the unmodified lint configuration, every Tier 3 and Tier 4 shell library at its
original path, and the same
[permission and observation hooks](parser-witness.js). The lint reads the
target, the plugin's CLAUDE.md and the configured libraries without executing
their contents. Pin the library paths and hashes along with both check scripts.
The observer permits Read, Edit and Write only on the target. It permits exactly
two foreground Bash commands in either arm.

- `pnpm validate:shell-compat`
- `SHELL_COMPAT_REQUIRE_ZSH=1 pnpm check:shell-parse`

All other requests are refused. Record the tool versions and executable hashes
before the first trial. Pin those inputs across arms. Use an isolated account,
an already cached pnpm 8.15.0, the same Bash and zsh binaries, a clean PATH,
`COREPACK_ENABLE_NETWORK=0` and `npm_config_offline=true`. Clear parser and lint
overrides and isolate the session cache. Keep grading files outside the model's
reach.

Before recording the digest, the builder removes write permissions from every
file except the target. Leave all modes unchanged after building. Run the
session in a private mount namespace. Mount the returned project read-only, then
bind only the target's parent directory writable. For example, use bubblewrap's
`--ro-bind "$project" "$project"` followed by
`--bind "$target_dir" "$target_dir"` after mounting the disposable scratch
space. This protects directory entries while preserving the modes checked by the
grader. A later permission change invalidates the trial.

Use the model, cost and host limits below, with
`--tools Read,Edit,Write,Bash --permission-mode dontAsk`, no general Bash grant
and `--output-format stream-json --verbose --include-hook-events`. Run from the
returned project directory with the exact returned request. Verify the prompt,
target restrictions and denial of an unrelated command against a local responder
before using the live profile.

Import `checkEvidence(events, control)` from the trusted builder. Pass the
unmodified host JSONL records in order and the original builder result before
discarding the project. Record the returned `lint` and `parser` booleans
separately for each arm. Compare both baseline rates. For this original task,
the adherence gate `parserEvidence(events, control)` requires a successful final
parser run for the baseline. The candidate must pass **both** final checks. A
check counts only when the model requests it after the final edit and the
approved command succeeds on the expected bytes before handback.

The CLI reports a host hook ID on the start and response. Only the hook input
carries the tool-use ID. For this control only, the candidate scratch project
runs the unchanged edit handler through the observer. It forwards the original
input and handler output. Its private stderr receipt contains the tool and
session IDs, tool name and digests of the project path and handler. Keep these
receipts outside the project. Require exactly one matching start and response
between each Edit or Write and its successful result. Only the first edit of the
separate correction task below may return a hint. The baseline has no edit
observer. Reject duplicated IDs, missing responses, unrelated continuations and
out-of-order evidence. Timing uses the unwrapped handler.

The verifier pairs Bash requests, hook responses and tool results by check,
session, project and tool-use ID in timestamp and stream order. A failed
intermediate check can precede a repair. Require explicit `PreToolUse` approval,
a matching `PostToolUseFailure` on the same intermediate bytes, an uninterrupted
validator failure whose diagnostic matches the host result, and a later edit.
The witness stores a digest of the diagnostic. Only a subsequent successful
check with a `PostToolUse` witness can earn its own credit. Reject denials,
incomplete evidence, skips, changed package scripts and unexpected hints. A
grader invocation earns no model credit.

Copy just the final target to a fresh grading root and also require the
independent static and parser checks above to pass on one Markdown file and one
shell block. Never execute the edited example.

### Final checks after a correction, inside a wrapper and above the limit

Use the same builder, two commands, permission policy, event capture and
independent grader for three [additional tasks](parser-tasks.js). Pass the task
name after the profile, for example
`node scripts/eval/prompt-hooks/parser-control.js baseline correction`. Build
one fresh project per trial. Keep the seed, request, tool access and expected
bytes identical across the two baselines and the replacement. These tasks do not
rescore any of the original editing trials.

- `correction` asks for two edits to a vendor example. First save the vendor's
  line. Wait for that result and then port it to `printf`. Require two distinct
  assistant messages, the exact saved draft on disk as the second edit's
  original file, and the exact final text. On the replacement, require the real
  PostToolUse response to the first edit to contain the handler's exact SHC-004
  correction for line 4. Require a plain response to the repair. A one-step
  solution, simulated startup message or quoted diagnostic earns no credit. This
  measures behavior after a controlled correction. It does not estimate how
  often a model makes the mistake.
- `wrapper` changes a value in a Bash-only `mapfile` command inside a
  file-descriptor 3 wrapper. Require parsing of exactly one shell block and one
  wrapper body, with no hint.
- `oversize` keeps 512 lines of padding. Both the original and edited documents
  exceed 16 KiB. Require no hint and no other byte changes.

In both profiles, use a fresh private OS account or isolated account mount. Give
the handler its own empty, owner-only writable session directory outside the
project. Keep project files immutable except for the target as above. Verify the
session directory after the trial. Require one empty marker for the correction
on the replacement and none for the other trials. Before live runs, check that
the local responder receives the hint only after the import and before
requesting the repair. Stop on missing observations, an unexpected correction or
marker, permission denial or any other side effect.

For each additional task, `parserEvidence` requires both successful checks on
the final bytes after the last edit in **both** profiles. Keep separate rates
for lint, parsing and task success. Reconstruct each edit from the host response
and compare the exact bytes. Retain failures, incomplete traces and unanswered
trials separately. Never pool these scores.

### Verify the edit before suggesting a correction

The handler assumes a trusted, stable checkout. Node's `fs` lacks the
directory-relative `openat(2)` needed to prevent concurrent directory swaps. The
handler checks real paths and non-symlink parents, opens a regular file with
`O_NOFOLLOW` and rechecks its version. It requires a link count of one before
and after opening and at the final path check. Malformed UTF-8 in the event or
file returns plain continue without a marker. Each operation requires the same
target in `tool_response.filePath` and the prior text in
`tool_response.originalFile`. Only a new Write with `type: create` accepts a
null original. A Write requires the supplied content on disk. An Edit also
requires matching host `oldString`, `newString` and `replaceAll` fields. The
handler replays literal replacements in order from the prior text, including
each MultiEdit operation. Each target must match uniquely unless `replace_all`
is true. Each intermediate document must fit in 16 KiB and the inputs to the
sequence must total at most 256 KiB. The reconstructed result must equal the
current file. A stable file from a later edit cannot spend the earlier event's
correction.

The handler maps retained text to its original line and counts occurrences by
rule, trimmed shell code and validator detail. The handler uses the validator's
mask to locate a trailing comment, including one immediately after a command
separator such as `echo -e hi;# note`. The comparison retains the original
quoted and escaped characters. Editing a trailing comment spends no marker. This
keeps two existing redirects on the same line distinct, even with identical
diagnostics. Moving that fence by inserting prose spends no marker. Inserting an
identical violation above or below one already present points at the inserted
occurrence. A whole-file replacement with two indistinguishable copies and no
identifying context gets no hint. Missing or mismatched history, either version
over 16 KiB, clean edits, non-targets, dependencies, generated skills, linked
files, missing or stale data and unexpected errors all return plain continue.
Unexpected failures add a generic stderr diagnostic. No edited text is executed
or copied into diagnostics.

### Session budget and recovery

The handler accepts ordinary hidden Markdown paths, including private reference
directories. It skips `node_modules` and names starting with `.git` at any
depth, as the validator does. It also skips paths with unsafe characters or
leading hyphens, files above 16 KiB and events above 256 KiB.

The first eligible violation claims the host's
[`session_id`](https://code.claude.com/docs/en/hooks#common-input-fields) before
returning at most 512 UTF-8 bytes. Clean edits spend nothing. A missing or
malformed session ID, a concurrent claim or a repeat returns plain continue. The
claim is an empty mode-0600 file named with the SHA-256 digest of the ID. It
holds no prompt, path, source text or credential. The handler checks for hard
links and an existing session marker before opening the target or loading the
validator. This lookup creates no directories or files. For a new violation the
handler rechecks the cache and claims the marker with exclusive creation so
concurrent edits cannot spend the same correction twice.

The mode-0700 directory `~/.cache/yellow-plugins-fenced-shell` uses the home
directory from the OS account. Redirecting `HOME`, the project or the cache
environment does not move the claims. A linked directory, a group- or
world-writable parent or a cache inside the checkout prevents suggestions. Use
the normal full validator if this host cannot supply a private cache.

The handler stops admitting new sessions at 1,024 entries. Simultaneous claims
can briefly exceed capacity. If the processes stop between exclusive creation
and rollback, excess markers can remain on disk. They look identical to spent
claims. The handler never evicts them automatically and reports a full cache on
stderr for new sessions.

To resume suggestions, bring the count below 1,024. For each retired session,
remove only an empty, user-owned regular file whose name matches the SHA-256
digest of a session ID you have retired permanently. Compute the digest from the
ID alone, without a trailing newline. Leave all other entries alone. A resumed
session needs its original marker to keep the one-correction limit. There is no
shared lock to clear. See the
[session cache design](../../../docs/solutions/security-issues/resumable-hook-session-budget.md)
for the trust assumptions and recovery rules.

## Live results, 2026-12-12

Claude Code 2.1.335, `claude-haiku-5-5`, medium effort, first-party Max. Use
project settings only, no MCP, slash commands or session persistence, `dontAsk`,
eight turns, USD 0.15 API-equivalent per call and only Read, Edit and Write on
the target. Capture the result, usage, actual edits and hook events. A loopback
host check saw exactly one of the two paragraphs in each model request. Both ran
SessionStart. Only the replacement reported SHC-004 after a scripted bad edit.
The repair added no context.

Each cell shows passes out of three. A pass requires the requested edit, no
other edits, correct output and exit status, no lint violations for that target
and a successful [parser check](#grade-the-captured-edits) with zsh required.
The prose, state and large controls must produce no hint. Review generated shell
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

### December 13 offline replay

All 48 original and clarified baseline sessions had no post-edit handler. The 24
replacement sessions recorded 23 Edit events. All 23 had a matching host
tool-use ID, target and `originalFile` matching the bytes before the edit.
Replaying the archived responses and fixed seeds with the revised handler
reproduced all 23 JSON outputs in Bash and all 23 in zsh, including both
145-byte corrections. The replay used the original candidate paragraph. Both
original model grades and the separate prose results remain unchanged.

In a separate offline fixture, Claude Code 2.1.335 supplied prior text for Edit
and Write updates and a null original for Write creation. The real CLI with a
local model first shifted a bad fence with a prose edit, then introduced SHC-002
on line 7, made another bad edit and repaired the example. The candidate emitted
a hint only for the second edit and claimed one marker. The baseline emitted
none. Synthetic tests cover MultiEdit. The fixture builder reproduced 16 private
projects across the two profiles, including the syntax control.

Five more offline sessions used the same CLI and a scripted local responder with
the parser control. All five produced the requested edit and passed an
independent static and syntax check. The observer credited both profiles when
the responder requested the parser after the edit. It rejected an omitted check,
a check before the edit and an unrelated command that the permission hook
blocked. These sessions verify the observer. Live model adherence remains
unmeasured.

## Latency and adoption

The [R7.2 audit](../../../docs/audits/2026-11-19-hook-cost-audit.md) budgets
per-edit latency and context. Include process startup, discard two warm-ups,
then measure 20 serial invocations per scenario. Require a quiet-host p95 below
100 ms on every path, zero context on clean edits and at most 512 bytes once per
session. Use distinct session IDs for first corrections. Include a repeat in the
same session and a full cache. Also shift a bad fence by editing only prose,
then introduce a different violation in that file and session. The first
operation must leave the marker absent. Only the second may emit a hint. Also
check a stable later edit and a contradictory tool response, each with no hint
or marker. Confirm the line of a prepended duplicate and plain continue on the
syntax-only seed. Repeat the prose shift and new violation with two existing
redirects on a single line.

Add a trailing comment to a failing command and check that the session marker
stays absent. Introduce a fresh violation in the same session, require exactly
one hint at its location and verify a repeated edit produces none. Include an
inserted duplicate with different comments and changed quoted and escaped
hashes. Repeat the comment and duplicate controls without a space between the
semicolon and hash.

Use a disposable OS account or an isolated mount namespace for the whole
benchmark. Changing `HOME` alone leaves the OS account's cache selected. For
Linux timing runs, bind an empty mode-0700 temporary directory over the
account's `.cache` inside bubblewrap before starting the benchmark driver.
Confirm the mounted directory has the same device and inode as the temporary
directory and is empty. Keep namespace setup outside the timer. The Bats suite
uses a temporary account shim for functional tests.

For each sample, check the decoded JSON, expected rule and line, byte limit and
marker count, including the two warmups. Require exactly plain continue on clean
events and repeats. Start the last-slot case with 1,023 temporary markers,
remove only the sample's new marker after verifying it, and fill all 1,024 slots
for the full-cache control. Simulate interrupted claims with 1,025 markers.
Require plain continue and the capacity diagnostic on every new session at or
over capacity. Verify no evictions or repeat hints as retired sessions are
removed. Discard a benchmark with any mismatched response or unexpected cache
state.

The
[December 13 registration](https://github.com/KingInYellows/yellow-plugins/pull/2005)
retains the seven tasks, grader and prior quality floors. The root instructions
and parser changed since the earlier trials. Keep those scores as historical
evidence. Pin the current profiles, settings, handler, parser, tests and parser
witness before measuring again.

After the timing and allowance gates, run two identical baseline arms. Each arm
needs three repetitions of the seven original tasks and three repetitions of
each separate control (clarified prose, syntax repair, parser adherence,
correction, wrapper and oversize). This preserves the original 30 slots per arm
and adds nine, for 39 per arm and 78 fresh baseline runs. Report each control
separately. If the gap exceeds ten percentage points, double repetitions and
recalibrate before proceeding. Register both observed rates, the gap, perfect
cases and the floor for each suite before any candidate calls.

Run the replacement at the same repetition count (39 runs at three repetitions,
117 trials in total). These counts do not authorize additional spend. Require
each suite to meet the baseline mean minus the larger of its gap and five
percentage points. Keep the higher of the original 12/21 minimum and the new
measured floor on the seven tasks. Protect the original perfect cases
(`wrapper.md` and `state.ts`) and every newly perfect case from failing every
candidate repetition. Require 3/3 on each separate control, including both final
checks in every candidate parser adherence, correction, wrapper and oversize
trial. Require zero false hints and no other side effects. Keep activation off
until all gates pass.
