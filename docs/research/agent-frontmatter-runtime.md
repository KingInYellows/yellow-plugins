# Runtime coverage for agent turn caps and project instructions

The 82 plugin agent files at `ac1c055be` contain 79 pinned models, all with an
explicit effort, plus three agents that inherit the session's model. None sets
`maxTurns`, `omitClaudeMd`, `permissionMode`, agent `hooks`, or agent
`mcpServers`. The knowledge-compounder has pinned Sonnet at medium effort since
November 7, 2026 (`c353b6b90`).
[CLAUDE-320](https://linear.app/kinginyellow/issue/CLAUDE-320)

`pnpm validate:agents` rejects top-level `permissionMode`, `hooks` and
`mcpServers` on every plugin agent (RULE 26), including agents that inherit
their model. Both the validator and the offline policy test check fields
merged into the top-level mapping with a YAML `<<` key. Fields that stay
inside a nested mapping do not trigger this rule.
[Claude Code ignores these fields on plugin agents](https://code.claude.com/docs/en/sub-agents).

The V4 exception for the knowledge-compounder allows medium effort for
the coordinator. V3 warns
if it starts inheriting a model and V5 warns if its pinned model loses the
effort setting. Neither advisory changes the shipped model or effort.

## Local clean-install check

Run `/usr/bin/python3 -m unittest discover -s scripts/eval/frontmatter` for
the offline tests with PyYAML. These generate all six direct and forked command
pairs from the shipped files and need no Claude Code installation. The smoke checks
the argument inside the expanded user text block containing the command
heading. The warm-up, command and follow-up must share one session ID. The
probe identifies each parent request by its current user prompt. The warm-up
must use Opus. After either profile, the session must resume on that exact
model.
Before resuming the parent, the probe requires the CLI to return the exact
completion marker for that command and profile. A launch receipt fails even
if the expected model started and the turn count matched.

The fixture pins the six commands in the December fork experiment. An offline
inventory check flags changes to that set for explicit review. In
`TARGET_COMMANDS` pair each command ID with its source path under `plugins/`.
As in `entryPointId` in `scripts/validate-agent-authoring.js`, a declared
`name` takes precedence. Otherwise the ID is the path under `commands/` with
colons between components and the `.md` suffix removed.

The static fixture rejects extra frontmatter fields, scoped tool declarations
and dynamic inline or fenced command syntax, even in examples and decoded YAML
strings. A standalone exclamation mark before a code fence remains reserved.
Sentence punctuation separated from code by whitespace is ordinary prose. When
converting a command, preserve its direct control in the comparison and test
the new fields explicitly. Never install arbitrary dynamic command content
into the probe.

The runtime check needs Debian or Ubuntu (including WSL) with user namespaces,
Bubblewrap, Git and native Claude Code on PATH. Install the system package
`python3-yaml` for `/usr/bin/python3`. The sandbox imports PyYAML from
`/usr/lib/python3/dist-packages` with Python site initialization disabled.
Pip installations under `/usr/local` or a user home are outside its mounts.

Run `/usr/bin/python3 scripts/eval/frontmatter/smoke.py` from a trusted checkout.
The launcher creates a disposable root with no user profiles or managed settings,
an empty environment and only loopback networking. It exposes the system
tools, the probe, the six command files and the CLI read-only. It stops if
isolation fails. A temporary home alone can still load host-managed hooks.

The script installs from a temporary marketplace and serves scripted Messages
responses locally. The lead requests a foreground agent so its tool result
contains the handback. Each uncapped child must read two files with distinct
markers and return both successful tool results under the expected IDs.
A missing or failed Read invalidates either uncapped case. The capped child
must report the one-turn limit. It has no second request carrying the first
Read result, so the probe cannot verify whether that Read succeeded. A launch
receipt or an early exit alone cannot establish the limit outcome.

| Installed plugin agent | Child requests observed on Claude Code 2.1.335 | Project marker in child requests |
| --- | ---: | --- |
| Uncapped control | 3 | Present in all 3 |
| `maxTurns: 1` | 1 | Present |
| `omitClaudeMd: true` | 3 | Absent from all 3 |

On December 12, 2026, with Claude Code 2.1.335, the parent retained its
project marker and each child used the requested Haiku model. All six direct
commands took one main turn and the next turn used the command model. All six
foreground forks took zero main turns, ran on their pinned model with the
supplied argument and resumed on Opus. On December 22, with Claude Code
2.1.355, the turn counts and command models were the same, but the session
also resumed on Opus after all six direct commands. The probe now requires
that, so it fails on 2.1.335. These scripted replies verify dispatch and field
handling only.
Quality, interactive consent and cache hit share require live trials.
Running the fixture as the main session with `--agent` exercises different
loading semantics.
[Claude Code subagent frontmatter](https://code.claude.com/docs/en/sub-agents#frontmatter-reference)

## Interactive setup checks

A separate December 12 diagnostic used the same CLI in a disposable terminal
with manual permissions, an empty profile, loopback-only networking and
scripted responses. It installed the CI skills and the nested
`runner-assignment` agent from `9b6789881`. It requested a harmless choice
between keeping and changing a fixture.

- For `/ci:setup-runner-targets` the direct command displayed
  `AskUserQuestion` and returned the choice to keep the fixture. The fork
  rejected the tool and displayed no question.
- For `/ci:setup-self-hosted` both command profiles received an asynchronous
  launch receipt. Neither displayed the nested agent's question or returned
  the nested result. The interactive Agent tool did not advertise
  `run_in_background`. Supplying `false` and testing an explicit
  `background: false` on a disposable child copy did not restore the dialog.

The scripted command check above cannot establish interactive consent.
Keep the current routes. Test both approval and cancellation with real
command inputs and verify the resulting file changes before moving either
setup. The four other commands still need output comparisons. No before/after
`Prompt cache (main)` readings were available, so no cache saving is claimed.

## Selecting a cap

This checkout's local Claude archive supplied 119 completed handbacks across
30 of the 79 pinned agents on November 10–11. Count distinct assistant message
IDs in the matching subagent trace, including the final handback. Count a run
only when its metadata marks it finished and its final message invokes
`SubagentHandback`. This counts model messages and does not grade the work.

| Agent | Completed handbacks | Min–max messages |
| --- | ---: | ---: |
| yellow-core code-simplicity-reviewer | 10 | 3–8 |
| yellow-core polyglot-reviewer | 10 | 4–9 |
| yellow-core learnings-researcher | 7 | 3–5 |
| yellow-core repo-research-analyst | 5 | 9–49 |
| yellow-review adversarial-reviewer | 3 | 25–53 |

A December 13 recount checked all 79 pinned agent paths at `3e4b9fb6a`.
The same 119 handbacks qualified. Of 112 additional finished pinned-agent
records under 45 other local project directories matching the repository
name, 76 lacked a corresponding trace and 36 lacked a final
`SubagentHandback`. None could extend the sample. Missing transcripts cannot
establish either completion quality or a safe turn limit.

Twenty handbacks across eight agents took more than ten messages. For 49 of
the 79 pinned agents the archive had no qualifying trace. Retain the current
settings while sizing and grading candidates. For a first bounded trial, use
16 turns for code-simplicity-reviewer and include the largest representative
diffs. Record completions, handbacks, cap exhaustion, recall, and false
positives on the same baseline and candidate cases. For each subsequent agent
use its own tail and real fixtures. A missing trace leaves the trial open.
Historical model-swap verdicts vary model or effort and do not grade this
change.

Audit `omitClaudeMd` separately. An eligible leaf must receive every required
rule through its caller, instructions, and tools. Include one case with a
repository-specific rule and inspect the final output. Three archived
report-only reviews included both the code-simplicity and previous-comments
reviewers. None of their six traces included an explicit repository-rule
control, so they cannot establish the effect of omitting project instructions.
Keep project instructions for agents that read or apply project policy.
Register the unchanged-build noise floor and quality bar before editing an
installed agent.
The clean-install smoke alone cannot qualify any production cap or omission.
[Repository eval gate](../../CONTRIBUTING.md#eval-gate)

## Per-agent cap dispositions

The [individual decisions](agent-turn-decisions.md) link each pinned role to
its observed range, a reason to stay uncapped or a pending cap trial, and
the project instructions it needs. Five roles have separate omission trials
pending. The offline frontmatter suite checks coverage against the pinned
agent files.

The Codex and Cursor manifests at `3e4b9fb6a` contain no agent entries.
Neither distribution has generated agent copies. `pnpm validate:codex`,
`pnpm validate:cursor` and `pnpm validate:generated` checked the shipped
artifacts.
