# Runtime coverage for agent turn caps and project instructions

The 83 plugin agent files at `90d7cbb14` contain 80 pinned models, all with an
explicit effort, plus three agents that inherit the session's model. None sets
`maxTurns`, `omitClaudeMd`, `permissionMode`, agent `hooks`, or agent
`mcpServers`. The knowledge-compounder has pinned Sonnet at medium effort since
November 7, 2026 (`c353b6b90`).
[CLAUDE-320](https://linear.app/kinginyellow/issue/CLAUDE-320)

`pnpm validate:agents` rejects top-level `permissionMode`, `hooks` and
`mcpServers` on every plugin agent (RULE 26), including agents that inherit
their model. Both the validator and the offline policy test check fields merged
into the top-level mapping with a YAML `<<` key. Fields that stay inside a
nested mapping do not trigger this rule.
[Claude Code ignores these fields on plugin agents](https://code.claude.com/docs/en/sub-agents).

The V4 exception for the knowledge-compounder allows medium effort for the
coordinator. V3 warns if it starts inheriting a model and V5 warns if its pinned
model loses the effort setting. Neither advisory changes the shipped model or
effort.

## Local clean-install check

Run `/usr/bin/python3 -m unittest discover -s scripts/eval/frontmatter` for the
offline tests with PyYAML. These generate all six direct and forked command
pairs from the shipped files and need no Claude Code installation. The smoke
checks the argument inside the expanded user text block containing the command
heading. The warm-up, command and follow-up must share one session ID. The probe
identifies each parent request by its current user prompt. The warm-up must use
Opus. After either profile, the session must resume on that exact model. Before
resuming the parent, the probe requires the CLI to return the exact completion
marker for that command and profile. A launch receipt fails even if the expected
model started and the turn count matched.

The fixture pins the six commands in the December fork experiment. An offline
inventory check flags changes to that set for explicit review. In
`TARGET_COMMANDS` pair each command ID with its source path under `plugins/`. As
in `entryPointId` in `scripts/validate-agent-authoring.js`, a declared `name`
takes precedence. Otherwise the ID is the path under `commands/` with colons
between components and the `.md` suffix removed.

The static fixture rejects extra frontmatter fields, scoped tool declarations
and dynamic inline or fenced command syntax, even in examples and decoded YAML
strings. A standalone exclamation mark before a code fence remains reserved.
Sentence punctuation separated from code by whitespace is ordinary prose. When
converting a command, preserve its direct control in the comparison and test the
new fields explicitly. Never install arbitrary dynamic command content into the
probe.

The runtime check needs Debian or Ubuntu (including WSL) with user namespaces,
Bubblewrap, Git and native Claude Code on PATH. Install the system package
`python3-yaml` for `/usr/bin/python3`. The sandbox imports PyYAML from
`/usr/lib/python3/dist-packages` with Python site initialization disabled. Pip
installations under `/usr/local` or a user home are outside its mounts.

Run `/usr/bin/python3 scripts/eval/frontmatter/smoke.py` from a trusted checkout
with Claude Code **2.1.355 or newer** on PATH. The probe stops before installing
the fixture if the CLI is older or the version is unreadable. It checks newer
clients against the same 2.1.355 expectation for resumed turns.

The launcher creates a disposable root with no user profiles or managed
settings, an empty environment and only loopback networking. It exposes the
system tools, the probe, the six command files and the CLI read-only. It stops
if isolation fails. A temporary home alone can still load host-managed hooks.

The script installs from a temporary marketplace and serves scripted Messages
responses locally. The lead requests a foreground agent so its tool result
contains the handback. Each uncapped child must read two files with distinct
markers and return both successful tool results under the expected IDs. A
missing or failed Read invalidates either uncapped case. The capped child must
report the one-turn limit. It has no second request carrying the first Read
result, so the probe cannot verify whether that Read succeeded. A launch receipt
or an early exit alone cannot establish the limit outcome.

| Installed plugin agent | Child requests on 2.1.335 and 2.1.358 | Project marker in child requests |
| ---------------------- | ------------------------------------: | -------------------------------- |
| Uncapped control       |                                     3 | Present in all 3                 |
| `maxTurns: 1`          |                                     1 | Present                          |
| `omitClaudeMd: true`   |                                     3 | Absent from all 3                |

On December 12, 2026, with Claude Code 2.1.335, the parent retained its project
marker and each child used the requested Haiku model. All six direct commands
took one main turn and the next turn used the command model. All six foreground
forks took zero main turns, ran on their pinned model with the supplied argument
and resumed on Opus. On December 22, with Claude Code 2.1.355, the turn counts
and command models were the same, but the session also resumed on Opus after all
six direct commands. This is the baseline the probe now requires. On December
27, 2.1.358 reproduced all three agent results above and passed the six direct
and six forked command checks. The parent resumed on Opus 5.6 in all twelve.
These scripted replies verify dispatch and field handling only. Quality,
interactive consent and cache hit share require live trials. Running the fixture
as the main session with `--agent` exercises different loading semantics.
[Claude Code subagent frontmatter](https://code.claude.com/docs/en/sub-agents#frontmatter-reference)

## Interactive setup checks

A separate December 12 diagnostic used the same CLI in a disposable terminal
with manual permissions, an empty profile, loopback-only networking and scripted
responses. It installed the CI skills and the nested `runner-assignment` agent
from `9b6789881`. It requested a harmless choice between keeping and changing a
fixture.

- For `/ci:setup-runner-targets` the direct command displayed `AskUserQuestion`
  and returned the choice to keep the fixture. The fork rejected the tool and
  displayed no question.
- For `/ci:setup-self-hosted` both command profiles received an asynchronous
  launch receipt. Neither displayed the nested agent's question or returned the
  nested result. The interactive Agent tool did not advertise
  `run_in_background`. Supplying `false` and testing an explicit
  `background: false` on a disposable child copy did not restore the dialog.

Since #2079, `/ci:setup-self-hosted` asks about the proposed changes in the
command. The December 12 diagnostic predates that change. Test approval and
cancellation in the command and verify the resulting files before moving
either setup to a fork. The scripted check cannot establish consent. The four other
commands still need output comparisons. No before/after `Prompt cache (main)`
readings were available, so no cache saving is claimed.

## Selecting a cap

This checkout's local Claude archive supplied 119 completed handbacks across 30
then-pinned agents on November 10–11. Count distinct assistant message IDs in
the matching subagent trace, including the final handback. Count a run only when
its metadata marks it finished and its final message invokes `SubagentHandback`.
This counts model messages and does not grade the work.

| Agent                                | Completed handbacks | Min–max messages |
| ------------------------------------ | ------------------: | ---------------: |
| yellow-core code-simplicity-reviewer |                  10 |              3–8 |
| yellow-core polyglot-reviewer        |                  10 |              4–9 |
| yellow-core learnings-researcher     |                   7 |              3–5 |
| yellow-core repo-research-analyst    |                   5 |             9–49 |
| yellow-review adversarial-reviewer   |                   3 |            25–53 |

A December 13 recount checked all 79 pinned agent paths at `3e4b9fb6a`. The same
119 handbacks qualified. Of 112 additional finished pinned-agent records under
45 other local project directories matching the repository name, 76 lacked a
corresponding trace and 36 lacked a final `SubagentHandback`. None could extend
the sample. Missing transcripts cannot establish either completion quality or a
safe turn limit.

The 119 handbacks include 11 with at least 16 assistant messages and two with at
least 32. The November record links 64 consumed notifications to the parent. The
rest have queue evidence alone. For repo-research-analyst the observed split is
one consumed, four queue only. For adversarial-reviewer all three are queue
only. There are 50 pinned roles without qualifying historical returns today.
Preserve project context for all of them.

## Two focused trials

Stage private plugin copies and four synthetic cases from the repository root.
The harness prepares input only. It refuses an existing destination. The
[decision table](agent-turn-decisions.md) explains the two selections.

```sh
work=$(mktemp -d)
python3 -B scripts/eval/frontmatter/turn_trials.py "$work/trials"
python3 -B -m unittest discover -s scripts/eval/frontmatter
```

Run the unchanged A1 and A2 first. Each build has two cases per role and three
repetitions per case. From `$work/trials`, use a different
`ROLE/ARM/CASE/REP/project/` for every observation, with `ROLE/CASE/prompt.txt`
and just the plugin under `ROLE/ARM/`. Arms are `a1`, `a2`, `b`. Case and
repetition numbers start at one. Verify the files against `manifest.json`. Use
identical tool permissions and an empty profile for each run. The analyst has
`memory: project` so never reuse a touched project, even for a retry. Restage in
a new destination for retries or doubled repetitions (`--reps 6`, then
`--reps 12` and so on). Use `--setting-sources project` in the isolated fixture.
An empty source list excluded its CLAUDE.md in a negative control on 2.1.358.
Keep the manifest and grading keys out of the project. Launch as a real subagent
through Agent. Record the full stream through process exit and verify the parent
received and used the final message. Never infer that from a queued task or
terminal marker alone. Track the native turn count if available, distinct child
messages, repeated calls returning unchanged data, cost, elapsed time, stop
reason and any side effects separately.

- **repo-research-analyst**, Sonnet 5.6 medium. Compare a small workspace with a
  multi-package investigation containing historical guidance. Check the current
  entry point, owning package, final transformation and test. Require all five
  output sections, correct version and dependency direction. The Node 22 CLI
  goes through `@store/orders` to `@store/normalizer`, retaining the leading
  zeros in the orders test. Reject reliance on the superseded path.
- **adversarial-reviewer**, Opus 5.6 xhigh. Compare a large change with a clean
  twin under the same project convention. Require the compact JSON handback.
  Check the failing three-step sequence, cited file and line and correct
  recommendation. A generator passes once through the subtotal, leaving the
  breakdown empty at `itinerary.py:14–15`. The clean twin takes one snapshot.
  Reject a finding on the clean twin or an ungrounded claim.

Repeat baseline arms at twice the repetitions if their gap exceeds ten
percentage points. Confirm a reproducible loop or wasted tail before running
either B. Productive exploration, a single long run or no native evidence of an
overrun favors retaining the default. In B only the selected agent gains a
64-turn cap. Compare one role at a time. A scripted repeated read can establish
enforcement and the interruption path. It provides no quality or cost evidence.

On December 27 a disconnected 2.1.358 check sent the same scripted sequence to
each staged background role. A1 requested 65 one-line reads of an inert fixture
and returned its marker in request 66. In B the parent received an explicit
64-turn-limit notification for each role, with no success marker. Both pairs
retained the project marker on every child request. The last read in B has no
subsequent child request to show its result. This confirms interruption and
reporting only. No production agent was modified.

Follow the [Eval Gate](../../CONTRIBUTING.md#eval-gate) on each focused pair and
every reached area. Register the observed baseline rates before B. Require at
least their mean less the larger of the gap or five points. Reject a loss on
every repetition of a formerly perfect case, any truncation of legitimate work,
missing handback, incomplete evidence, new false positive or side effect.
Require a demonstrated reduction in the wasted work greater than repeat noise.
If B qualifies, also compare the full planning corpus at R3 for the analyst and
the review corpus at R2 for the reviewer. Verify the intended child actually ran
and require the review grader to pass against the baseline with no increase in
control false positives. At equal Important recall, `grade --baseline` requires
a lower mean agent count. Saving turns or usage alone cannot pass that rule.

For the reviewer, add a paired `/review:pr --report-only` comparison on the same
fixed large change and clean twin, at R2 per case and arm. Keep project settings
on (`--setting-sources project`) and use the default background panel. Verify
that the adversarial reviewer sees the project rule and that the parent receives
and uses its complete handback. Run each observation in a disposable clone with
its own fresh Git directory. Report-only still records its findings in the local
review ledger there, so allow that write. Reject any change to the reviewed tree
or remote state, missing dispatches, truncation, and any new control false
positive. The focused single-child pair and the review corpus with empty setting
sources leave this path untested.

## Project instructions

The five former omission candidates need rules beyond their routine inputs. For
instance, the review verifier receives REVIEW.md. A project convention in
CLAUDE.md can decide whether exactly the same calendar boundary is valid. The
scorer sees a transcript excerpt and Session Notes, which can omit local
restrictions on what may enter memory. A lack of explicit file reads says
nothing about automatically loaded context. Preserve the other three callers'
terminology, team and exclusion rules as detailed in the table.

The Codex and Cursor manifests at `90d7cbb14` have no agent entries or generated
agent copies. Recheck with `pnpm validate:codex`, `pnpm validate:cursor` and
`pnpm validate:generated`.
