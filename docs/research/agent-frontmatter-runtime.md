# Runtime coverage for agent turn caps and project instructions

The 82 plugin agent files at `ac1c055be` contain 79 pinned models, all with an
explicit effort, plus three agents that inherit the session's model. None sets
`maxTurns`, `omitClaudeMd`, `permissionMode`, agent `hooks`, or agent
`mcpServers`. The knowledge-compounder has pinned Sonnet at medium effort since
November 7, 2026 (`c353b6b90`).
[CLAUDE-320](https://linear.app/kinginyellow/issue/CLAUDE-320)

## Local clean-install check

Run `python3 scripts/eval/frontmatter/smoke.py` with PyYAML available to Python
and Claude Code and Git on PATH. Run `python3 -m unittest discover -s
scripts/eval/frontmatter` for the offline harness regression tests without Claude
Code. The script installs a generated plugin from a temporary local marketplace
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
