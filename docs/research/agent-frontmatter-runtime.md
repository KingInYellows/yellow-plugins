# Runtime coverage for agent turn caps and project instructions

The 82 plugin agent files at `ac1c055be` contain 79 pinned models, all with an
explicit effort, plus three agents that inherit the session's model. None sets
`maxTurns`, `omitClaudeMd`, `permissionMode`, agent `hooks`, or agent
`mcpServers`. The knowledge-compounder has pinned Sonnet at medium effort since
November 7, 2026 (`c353b6b90`).
[CLAUDE-320](https://linear.app/kinginyellow/issue/CLAUDE-320)

## Local clean-install check

Run `/usr/bin/python3 -m unittest discover -s scripts/eval/frontmatter` for
the offline tests with PyYAML. These generate all six direct and forked command
pairs from the shipped files and need no Claude Code installation. The smoke checks
the argument inside the expanded user text block containing the command
heading. The warm-up, command and follow-up must share one session ID.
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
markers and return both successful tool results under the expected IDs. The
capped child must report the one-turn limit. A launch receipt, a failed Read
or an early exit cannot count as success.

| Installed plugin agent | Child requests observed on Claude Code 2.1.335 | Project marker in child requests |
| --- | ---: | --- |
| Uncapped control | 3 | Present in all 3 |
| `maxTurns: 1` | 1 | Present |
| `omitClaudeMd: true` | 3 | Absent from all 3 |

On December 12, 2026, the parent retained its project marker and each child
used the requested Haiku model. All six direct commands took one main turn
and the next turn used the command model. All six foreground forks took zero
main turns, ran on their pinned model with the supplied argument and resumed
on Opus. These scripted replies verify dispatch and field handling only.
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

A December 12 recount verified the disposition tables against all 79 pinned
agent paths at `fcf692228`. The same 119 handbacks qualified. Of 100 additional
finished pinned-agent records under 39 other local project directories
matching the repository name, 76 lacked a corresponding trace and 24 lacked
a final `SubagentHandback`. None could extend the sample. Missing transcripts
cannot establish either completion quality or a safe turn limit.

Twenty handbacks across eight agents took more than ten messages. For 49 of
the 79 pinned agents the archive had no qualifying trace. Retain the current
settings while sizing and grading candidates. For a first bounded trial, use
16 turns for code-simplicity-reviewer and include the largest representative
diffs. Record completions, handbacks, cap exhaustion, recall, and false
positives on the same baseline and candidate cases. For each subsequent agent
use its own tail and real fixtures, or document its exception when evidence
is unavailable. Historical model-swap verdicts vary model or effort and do
not grade this change.

Audit `omitClaudeMd` separately. An eligible leaf must receive every required
rule through its caller, instructions, and tools. Include one case with a
repository-specific rule and inspect the final output. Three archived
report-only reviews included both the code-simplicity and previous-comments
reviewers. None of their six traces included an explicit repository-rule
control, so they cannot establish the effect of omitting project instructions.
Keep project
instructions for agents that read or apply project policy. Register the
unchanged-build noise floor and quality bar before editing an installed agent.
The clean-install smoke alone cannot qualify any production cap or omission.
[Repository eval gate](../../CONTRIBUTING.md#eval-gate)

## Per-agent cap dispositions

The first trial targets one agent. For the other observed agents, retain the
uncapped setting until the proposed cap can be graded against representative
work. The observed maximum is a lower bound on the turns a future successful run
may need. Each row identifies a separate decision.

| Pinned agent | Completed handbacks | Observed turns | Disposition |
| --- | ---: | ---: | --- |
| `yellow-codex:review:codex-reviewer` | 3 | 4–4 | Retain uncapped pending a graded trial |
| `yellow-core:research:best-practices-researcher` | 4 | 7–9 | Retain uncapped pending a graded trial |
| `yellow-core:research:learnings-researcher` | 7 | 3–5 | Retain uncapped pending a graded trial |
| `yellow-core:research:repo-research-analyst` | 5 | 9–49 | Retain uncapped pending a graded trial |
| `yellow-core:review:architecture-strategist` | 3 | 12–19 | Retain uncapped pending a graded trial |
| `yellow-core:review:code-simplicity-reviewer` | 10 | 3–8 | Trial at 16 on large diffs; live evaluation pending |
| `yellow-core:review:pattern-recognition-specialist` | 3 | 5–8 | Retain uncapped pending a graded trial |
| `yellow-core:review:performance-oracle` | 7 | 3–8 | Retain uncapped pending a graded trial |
| `yellow-core:review:performance-reviewer` | 3 | 3–4 | Retain uncapped pending a graded trial |
| `yellow-core:review:polyglot-reviewer` | 10 | 4–9 | Retain uncapped pending a graded trial |
| `yellow-core:review:security-reviewer` | 3 | 4–6 | Retain uncapped pending a graded trial |
| `yellow-core:review:security-sentinel` | 7 | 6–13 | Retain uncapped pending a graded trial |
| `yellow-core:workflow:spec-flow-analyzer` | 4 | 1–3 | Retain uncapped pending a graded trial |
| `yellow-review:review:adversarial-reviewer` | 3 | 25–53 | Retain uncapped pending a graded trial |
| `yellow-review:review:agent-cli-readiness-reviewer` | 3 | 7–21 | Retain uncapped pending a graded trial |
| `yellow-review:review:agent-native-reviewer` | 3 | 4–11 | Retain uncapped pending a graded trial |
| `yellow-review:review:cli-readiness-reviewer` | 3 | 4–6 | Retain uncapped pending a graded trial |
| `yellow-review:review:code-simplifier` | 3 | 4–6 | Retain uncapped pending a graded trial |
| `yellow-review:review:comment-analyzer` | 3 | 12–31 | Retain uncapped pending a graded trial |
| `yellow-review:review:comment-reviewer` | 3 | 4–8 | Retain uncapped pending a graded trial |
| `yellow-review:review:correctness-reviewer` | 3 | 6–8 | Retain uncapped pending a graded trial |
| `yellow-review:review:maintainability-reviewer` | 3 | 3–6 | Retain uncapped pending a graded trial |
| `yellow-review:review:plugin-contract-reviewer` | 3 | 5–9 | Retain uncapped pending a graded trial |
| `yellow-review:review:pr-test-analyzer` | 3 | 4–5 | Retain uncapped pending a graded trial |
| `yellow-review:review:previous-comments-reviewer` | 3 | 2–2 | Retain uncapped pending a graded trial |
| `yellow-review:review:project-compliance-reviewer` | 3 | 5–7 | Retain uncapped pending a graded trial |
| `yellow-review:review:project-standards-reviewer` | 3 | 10–18 | Retain uncapped pending a graded trial |
| `yellow-review:review:reliability-reviewer` | 3 | 4–8 | Retain uncapped pending a graded trial |
| `yellow-review:review:silent-failure-hunter` | 2 | 4–5 | Retain uncapped pending a graded trial |
| `yellow-review:review:test-value-reviewer` | 3 | 4–5 | Retain uncapped pending a graded trial |

The other 49 pinned agents retain an explicit exception because the sampled
archive contains no completed handback for them. The table uses the plugin and
the remaining two segments of each agent identifier.

| Plugin | Agents retaining the exception |
| --- | --- |
| `yellow-browser-test` | `testing:app-discoverer`, `testing:test-reporter`, `testing:test-runner` |
| `yellow-ci` | `ci:failure-analyst`, `ci:runner-assignment`, `ci:workflow-optimizer`, `maintenance:runner-diagnostics` |
| `yellow-codex` | `research:codex-analyst` |
| `yellow-core` | `research:git-history-analyzer`, `review:security-lens`, `review:test-coverage-analyst`, `workflow:brainstorm-orchestrator`, `workflow:knowledge-compounder`, `workflow:session-historian`, `workflow:staging-promoter`, `workflow:staging-reviewer`, `workflow:staging-scorer` |
| `yellow-council` | `review:gemini-reviewer`, `review:opencode-reviewer` |
| `yellow-debt` | `remediation:debt-fixer`, `scanners:ai-pattern-scanner`, `scanners:architecture-scanner`, `scanners:complexity-scanner`, `scanners:duplication-scanner`, `scanners:security-debt-scanner`, `synthesis:audit-synthesizer` |
| `yellow-docs` | `analysis:doc-auditor`, `generation:diagram-architect`, `generation:doc-generator`, `review:adversarial-document-reviewer`, `review:coherence-reviewer`, `review:design-lens-reviewer`, `review:feasibility-reviewer`, `review:product-lens-reviewer`, `review:scope-guardian-reviewer`, `review:security-lens-reviewer` |
| `yellow-linear` | `research:linear-explorer`, `workflow:linear-issue-loader`, `workflow:linear-pr-linker` |
| `yellow-research` | `research:code-researcher`, `research:research-conductor` |
| `yellow-review` | `review:thermonuclear-reviewer`, `review:type-design-analyzer`, `workflow:pr-comment-resolver`, `workflow:review-gate-verifier` |
| `yellow-ruvector` | `ruvector:memory-manager`, `ruvector:semantic-search` |
| `yellow-semgrep` | `semgrep:finding-fixer`, `semgrep:scan-verifier` |
