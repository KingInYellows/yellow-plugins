# Runtime coverage for agent turn caps and project instructions

The 82 plugin agent files at `ac1c055be` contain 79 pinned models, all with an
explicit effort, plus three agents that inherit the session's model. None sets
`maxTurns`, `omitClaudeMd`, `permissionMode`, agent `hooks`, or agent
`mcpServers`. The knowledge-compounder already pins Sonnet at medium effort.
[CLAUDE-320](https://linear.app/kinginyellow/issue/CLAUDE-320)

## Local clean-install check

Run `python3 scripts/eval/frontmatter/smoke.py` with Claude Code and Git on
PATH. The script installs a generated plugin from a temporary local marketplace
and runs it against a loopback Messages endpoint with a dummy key. It gives the
child a file to read and scripts two Read requests followed by a text response.
The endpoint records which turns contain a marker from the test project's
CLAUDE.md. Synthetic token counters and replies are unsuitable for evaluating
cost or answer quality.

| Installed plugin agent | Child requests observed on Claude Code 2.1.335 | Project marker in child requests |
| --- | ---: | --- |
| Uncapped control | 3 | Present in all 3 |
| `maxTurns: 1` | 1 | Present |
| `omitClaudeMd: true` | 3 | Absent from all 3 |

The parent retained its project marker and each child used the requested Haiku
model. This exercises nested agents through the Agent tool. Running the fixture
as the main session with `--agent` exercises different loading semantics.
[Claude Code subagent frontmatter](https://code.claude.com/docs/en/sub-agents#frontmatter-reference)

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

A blanket cap of 10 would interrupt observed long runs. The other 49 pinned
agents had no matching completed trace in this archive. Retain the current
settings while sizing and grading candidates. For a first bounded trial, use
16 turns for code-simplicity-reviewer and include the largest representative
diffs. Record completions, handbacks, cap exhaustion, recall, and false
positives on the same baseline and candidate cases. For each subsequent agent
use its own tail and real fixtures, or document its exception when evidence
is unavailable. Historical model-swap verdicts vary model or effort and do
not grade this change.

Audit `omitClaudeMd` separately. An eligible leaf must receive every required
rule through its caller, instructions, and tools. Include one case with a
repository-specific rule and inspect the final output. Keep project
instructions for agents that read or apply project policy. Register the
unchanged-build noise floor and quality bar before editing an installed agent.
The clean-install smoke alone cannot qualify any production cap or omission.
[Repository eval gate](../../CONTRIBUTING.md#eval-gate)
