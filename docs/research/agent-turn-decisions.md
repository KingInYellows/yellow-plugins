# Agent turn limits and project instructions

The December 27 inventory at `90d7cbb14` has 80 pinned agents with explicit
effort, including learning-extractor. None sets a turn cap or skips project
instructions. Three more inherit the model, codex-executor, claude-reviewer
and devin-orchestrator. See the [model policy](model-routing-policy.md).
This table records decisions about the pinned agents. It changes no settings.

The [archive](agent-frontmatter-runtime.md#selecting-a-cap) column gives
completed handbacks and the range of distinct assistant messages. A dash
means no qualifying sample. The 119 returns across 30 roles came from a
single parent session. Only 64 have a recorded notification consumed by the
parent. A message count cannot establish host turns, answer quality or
whether useful work had stopped.

- **Retain** leaves 78 roles uncapped. Revisit if a trace shows repeated
  work without progress, a missing handback or a costly loop. An external
  wait is better bounded by its own timeout.
- **Trial** selects the only two roles with a recorded return over 32
  messages. Both had at least three returns of 16 messages or more. These
  observations select workloads. They establish no actual runaway. The
  proposed 64 is a test boundary above both observed maxima. It has no
  guarantee of headroom in actual host turns.
- **Keep** preserves project instructions for all 80. For each of the five
  former omission candidates the caller lacks a rule that can change the
  answer. Reconsider only with a complete transfer of the applicable policy
  and a paired project-rule control.

Use the [two focused trials](agent-frontmatter-runtime.md#two-focused-trials)
before considering a change under the [Eval Gate](../../CONTRIBUTING.md#eval-gate).
Adopt a setting only after a passing comparison, then link its results and
record the exact field value here.

## yellow-browser-test

| Agent | Archive | Turn cap | Project instructions |
| --- | --- | --- | --- |
| [app-discoverer](../../plugins/yellow-browser-test/agents/testing/app-discoverer.md) | — | Retain uncapped — A second dev server or redirect can legitimately extend discovery before there is a usable route map. | Keep project launch commands and auth setup. |
| [test-reporter](../../plugins/yellow-browser-test/agents/testing/test-reporter.md) | — | Retain uncapped — Route counts, report and issue drafts must agree before the caller can offer to file them. | Keep filing conventions and screenshot disclosure rules. |
| [test-runner](../../plugins/yellow-browser-test/agents/testing/test-runner.md) | — | Retain uncapped — Route count and browser waits drive length. First measure actual exploratory runs in the model comparison. | Keep local test accounts, permitted routes and restrictions on writes. |

## yellow-ci

| Agent | Archive | Turn cap | Project instructions |
| --- | --- | --- | --- |
| [failure-analyst](../../plugins/yellow-ci/agents/ci/failure-analyst.md) | — | Retain uncapped — The number of failing jobs governs how many logs need checking before a diagnosis. | Keep CI job conventions for distinguishing infrastructure from application failures. |
| [runner-assignment](../../plugins/yellow-ci/agents/ci/runner-assignment.md) | — | Retain uncapped — Every job needs a placement or a reason to leave it alone in the final proposal. | Keep project runner labels and placement restrictions. |
| [workflow-optimizer](../../plugins/yellow-ci/agents/ci/workflow-optimizer.md) | — | Retain uncapped — Checking overlapping cache proposals across files prevents an unusable combined edit. | Keep action pinning and cache key requirements. |
| [runner-diagnostics](../../plugins/yellow-ci/agents/maintenance/runner-diagnostics.md) | — | Retain uncapped — A slow runner probe calls for a transport timeout. A turn count does not bound its duration. | Keep host access restrictions and the approved diagnostics path. |

## yellow-codex

| Agent | Archive | Turn cap | Project instructions |
| --- | --- | --- | --- |
| [codex-analyst](../../plugins/yellow-codex/agents/research/codex-analyst.md) | — | Retain uncapped — The external CLI does the long work. Cutting the wrapper can discard its answer or refusal. | Keep limits on which project files can be shared with the CLI. |
| [codex-reviewer](../../plugins/yellow-codex/agents/review/codex-reviewer.md) | 3 (4–4) | Retain uncapped — All three returns used four messages. Truncation can lose the required six-field result. | Keep repository review policy and rules for forwarding diffs. |

## yellow-core

| Agent | Archive | Turn cap | Project instructions |
| --- | --- | --- | --- |
| [best-practices-researcher](../../plugins/yellow-core/agents/research/best-practices-researcher.md) | 4 (7–9) | Retain uncapped — The four short returns give no reason to cut verification of version-specific sources. | Keep project versions and dependency constraints. |
| [git-history-analyzer](../../plugins/yellow-core/agents/research/git-history-analyzer.md) | — | Retain uncapped — Renames and reversions require following earlier commits to attribute a decision correctly. | Keep repository branch and history conventions. |
| [learnings-researcher](../../plugins/yellow-core/agents/research/learnings-researcher.md) | 7 (3–5) | Retain uncapped — Seven returns ended by five messages. A late rule-pack conflict can reverse a match. | Keep local rule precedence and solution categories. |
| [repo-research-analyst](../../plugins/yellow-core/agents/research/repo-research-analyst.md) | 5 (9–49) | Trial 64 turns on a multi-package search and a small control. Three of five runs reached 16 messages, one reached 49. | Keep local structure and ownership conventions under investigation. |
| [architecture-strategist](../../plugins/yellow-core/agents/review/architecture-strategist.md) | 3 (12–19) | Retain uncapped — All three reviews needed 12–19 messages. Tracing a dependency to its owner is expected work. | Keep permitted dependency direction and public API commitments. |
| [code-simplicity-reviewer](../../plugins/yellow-core/agents/review/code-simplicity-reviewer.md) | 10 (3–8) | Retain uncapped — Ten completed returns took 3–8 messages. The proposed 16-turn test has no observed overrun to address. | Keep exceptions where a local contract requires the apparent extra layer. |
| [pattern-recognition-specialist](../../plugins/yellow-core/agents/review/pattern-recognition-specialist.md) | 3 (5–8) | Retain uncapped — All three ended by eight messages. A local exception can explain apparent drift. | Keep the local naming and frontmatter rules used to judge drift. |
| [performance-oracle](../../plugins/yellow-core/agents/review/performance-oracle.md) | 7 (3–8) | Retain uncapped — Seven completed returns took at most eight messages. Isolate the model comparison first. | Keep workload assumptions and latency limits. |
| [performance-reviewer](../../plugins/yellow-core/agents/review/performance-reviewer.md) | 3 (3–4) | Retain uncapped — Three short returns leave no evidence of repeated work tracing bounded cache hits. | Keep local performance budgets and known data sizes. |
| [polyglot-reviewer](../../plugins/yellow-core/agents/review/polyglot-reviewer.md) | 10 (4–9) | Retain uncapped — Ten returns ended by nine messages despite following contracts across languages. | Keep repository exceptions to each language's conventions. |
| [security-lens](../../plugins/yellow-core/agents/review/security-lens.md) | — | Retain uncapped — Data boundaries can cross several roles. Cutting the design review can drop the final handoff. | Keep local privacy requirements and documented trust boundaries. |
| [security-reviewer](../../plugins/yellow-core/agents/review/security-reviewer.md) | 3 (4–6) | Retain uncapped — The three returns took 4–6 messages including checks in other modules. | Keep project authorization requirements. |
| [security-sentinel](../../plugins/yellow-core/agents/review/security-sentinel.md) | 7 (6–13) | Retain uncapped — Seven returns ended by 13 messages. The next comparison isolates the model on the same workload. | Keep project policy for handling restricted data. |
| [test-coverage-analyst](../../plugins/yellow-core/agents/review/test-coverage-analyst.md) | — | Retain uncapped — Separate unit and integration suites can supply complementary coverage for one behavior. | Keep the project's test matrix and coverage expectations. |
| [brainstorm-orchestrator](../../plugins/yellow-core/agents/workflow/brainstorm-orchestrator.md) | — | Retain uncapped — Each round ends in a question or a draft. The user and research choices determine the next round. | Keep product constraints and the project's brainstorm format. |
| [knowledge-compounder](../../plugins/yellow-core/agents/workflow/knowledge-compounder.md) | — | Retain uncapped — A useful proposal depends on collecting the extractions and reconciling draft destinations. | Keep solution categories, naming and index rules. |
| [learning-extractor](../../plugins/yellow-core/agents/workflow/learning-extractor.md) | — | Retain uncapped — The caller already scopes the job to one extraction. No repeated search is documented. | Keep solution categories and local naming rules. |
| [session-historian](../../plugins/yellow-core/agents/workflow/session-historian.md) | — | Retain uncapped — Finding the reason for a reversal may require tracing a decision through several session archives. | Keep project scope and restrictions on quoting private history. |
| [spec-flow-analyzer](../../plugins/yellow-core/agents/workflow/spec-flow-analyzer.md) | 4 (1–3) | Retain uncapped — Four returns finished within three messages. A cutoff risks omitting reentry or cancellation paths. | Keep domain terms and supported user roles. |
| [staging-promoter](../../plugins/yellow-core/agents/workflow/staging-promoter.md) | — | Retain uncapped — A cutoff between writing a solution and updating its index can leave an incomplete promotion. | Keep project paths, slug rules and the Session Notes format. |
| [staging-reviewer](../../plugins/yellow-core/agents/workflow/staging-reviewer.md) | — | Retain uncapped — A claimed batch must be drained or released. Stopping midway risks stranding queue entries. | Keep local ledger, exclusion and promotion policies. |
| [staging-scorer](../../plugins/yellow-core/agents/workflow/staging-scorer.md) | — | Retain uncapped — One bounded excerpt and one score or skip give little opportunity for repeated work. | Keep project instructions — The batch summary and Session Notes do not include all local exclusions on durable notes. |

## yellow-council

| Agent | Archive | Turn cap | Project instructions |
| --- | --- | --- | --- |
| [gemini-reviewer](../../plugins/yellow-council/agents/review/gemini-reviewer.md) | — | Retain uncapped — The external verdict needs redaction and a complete return even if the client is slow. | Keep limits on forwarding repository content to the council. |
| [opencode-reviewer](../../plugins/yellow-council/agents/review/opencode-reviewer.md) | — | Retain uncapped — The wrapper owns session cleanup. A cutoff before deletion could leave a live session. | Keep restrictions on external review and session data. |

## yellow-debt

| Agent | Archive | Turn cap | Project instructions |
| --- | --- | --- | --- |
| [debt-fixer](../../plugins/yellow-debt/agents/remediation/debt-fixer.md) | — | Retain uncapped — The caller needs validation and a reviewable diff from the isolated worktree for the one accepted item. | Keep approved scope, test commands and restrictions on touching unrelated work. |
| [ai-pattern-scanner](../../plugins/yellow-debt/agents/scanners/ai-pattern-scanner.md) | — | Retain uncapped — Sampling fewer files can confuse required generated comments with unnecessary boilerplate. | Keep exemptions for generated sections and required comments. |
| [architecture-scanner](../../plugins/yellow-debt/agents/scanners/architecture-scanner.md) | — | Retain uncapped — A dependency cycle may close in a different package. The complete path is the evidence. | Keep the intended component boundaries and dependency exceptions. |
| [complexity-scanner](../../plugins/yellow-debt/agents/scanners/complexity-scanner.md) | — | Retain uncapped — Counting branches across helpers needs the surrounding function before a threshold is meaningful. | Keep project complexity thresholds and excluded files. |
| [duplication-scanner](../../plugins/yellow-debt/agents/scanners/duplication-scanner.md) | — | Retain uncapped — Checking intentional mirrors requires both copies and their generating source. | Keep the project's generated copy and synchronization rules. |
| [security-debt-scanner](../../plugins/yellow-debt/agents/scanners/security-debt-scanner.md) | — | Retain uncapped — Version and compatibility exceptions need verification before recording a deprecation. | Keep the supported versions and deprecation policy. |
| [audit-synthesizer](../../plugins/yellow-debt/agents/synthesis/audit-synthesizer.md) | — | Retain uncapped — Replacing authorized pending todos and writing their report must finish together. | Keep local todo states, suppression rules and report paths. |

## yellow-docs

| Agent | Archive | Turn cap | Project instructions |
| --- | --- | --- | --- |
| [doc-auditor](../../plugins/yellow-docs/agents/analysis/doc-auditor.md) | — | Retain uncapped — The required inventory grows with the workspace. A partial pass can mark an existing document missing. | Keep the required documentation inventory and source of truth. |
| [diagram-architect](../../plugins/yellow-docs/agents/generation/diagram-architect.md) | — | Retain uncapped — A disputed edge needs evidence in both components before drawing the revised diagram. | Keep diagram conventions and subsystem boundaries. |
| [doc-generator](../../plugins/yellow-docs/agents/generation/doc-generator.md) | — | Retain uncapped — The caller needs a complete redacted draft or matching replacement passages before seeking approval. | Keep documentation location, style and provenance requirements. |
| [adversarial-document-reviewer](../../plugins/yellow-docs/agents/review/adversarial-document-reviewer.md) | — | Retain uncapped — A later constraint can invalidate an early objection. Scope follows the document length. | Keep project constraints that can invalidate a plan's premises. |
| [coherence-reviewer](../../plugins/yellow-docs/agents/review/coherence-reviewer.md) | — | Retain uncapped — Checking a definition against distant cross-references requires the full document. | Keep project instructions — The document can omit aliases defined in the project glossary. They affect contradiction findings. |
| [design-lens-reviewer](../../plugins/yellow-docs/agents/review/design-lens-reviewer.md) | — | Retain uncapped — The complete interaction path including recovery determines the accessibility assessment. | Keep the local design system and accessibility requirements. |
| [feasibility-reviewer](../../plugins/yellow-docs/agents/review/feasibility-reviewer.md) | — | Retain uncapped — Dependency and rollback checks span phases. A partial pass can miss a prerequisite. | Keep build prerequisites and the project's rollout constraints. |
| [product-lens-reviewer](../../plugins/yellow-docs/agents/review/product-lens-reviewer.md) | — | Retain uncapped — Comparing the proposed outcome with each stated audience is bounded by the supplied proposal. | Keep product priorities and commitments outside the document. |
| [scope-guardian-reviewer](../../plugins/yellow-docs/agents/review/scope-guardian-reviewer.md) | — | Retain uncapped — Prerequisites and optional scope must be distinguished across the whole plan. | Keep work already committed by the roadmap. |
| [security-lens-reviewer](../../plugins/yellow-docs/agents/review/security-lens-reviewer.md) | — | Retain uncapped — A late data-sharing step may change the privacy assessment of earlier steps. | Keep local restrictions on which data may leave the project. |

## yellow-linear

| Agent | Archive | Turn cap | Project instructions |
| --- | --- | --- | --- |
| [linear-explorer](../../plugins/yellow-linear/agents/research/linear-explorer.md) | — | Retain uncapped — Search breadth and pagination govern the work before issue IDs can be deduplicated. | Keep workspace and team scope for cross-project queries. |
| [linear-issue-loader](../../plugins/yellow-linear/agents/workflow/linear-issue-loader.md) | — | Retain uncapped — One validated identifier and a bounded lookup leave little repeated work to prevent. | Keep project instructions — A branch key and inferred team do not carry the repository’s routing exceptions. |
| [linear-pr-linker](../../plugins/yellow-linear/agents/workflow/linear-pr-linker.md) | — | Retain uncapped — The link, duplicate check and status proposal need a consistent final handback to the caller. | Keep the repository's Linear team and PR linking policy. |

## yellow-research

| Agent | Archive | Turn cap | Project instructions |
| --- | --- | --- | --- |
| [code-researcher](../../plugins/yellow-research/agents/research/code-researcher.md) | — | Retain uncapped — Checking the installed version against a fallback source can be necessary for a correct API example. | Keep dependency pins and supported runtimes. |
| [research-conductor](../../plugins/yellow-research/agents/research/research-conductor.md) | — | Retain uncapped — The shared request limit constrains provider use. Interrupting a poll could leave paid work uncollected. | Keep external source restrictions and report destinations. |

## yellow-review

| Agent | Archive | Turn cap | Project instructions |
| --- | --- | --- | --- |
| [adversarial-reviewer](../../plugins/yellow-review/agents/review/adversarial-reviewer.md) | 3 (25–53) | Trial 64 turns on a large change and a clean twin. All three returns took at least 25 messages and one took 53. | Keep project invariants that define a genuine failure. |
| [agent-cli-readiness-reviewer](../../plugins/yellow-review/agents/review/agent-cli-readiness-reviewer.md) | 3 (7–21) | Retain uncapped — Seven ratings can require following multiple command paths. Three returns ended by 21 messages. | Keep project rules for noninteractive use and machine output. |
| [agent-native-reviewer](../../plugins/yellow-review/agents/review/agent-native-reviewer.md) | 3 (4–11) | Retain uncapped — The three returns ended by 11 messages while comparing user and agent capabilities. | Keep the project's required parity between user and agent actions. |
| [cli-readiness-reviewer](../../plugins/yellow-review/agents/review/cli-readiness-reviewer.md) | 3 (4–6) | Retain uncapped — Three short returns do not justify truncating a scripted-caller compatibility check. | Keep compatibility commitments for existing CLI users. |
| [code-simplifier](../../plugins/yellow-review/agents/review/code-simplifier.md) | 3 (4–6) | Retain uncapped — Three returns ended by six messages. A partial cleanup can leave earlier fixes unverified. | Keep the local interfaces the simplified code must preserve. |
| [comment-analyzer](../../plugins/yellow-review/agents/review/comment-analyzer.md) | 3 (12–31) | Retain uncapped — Checking prose across implementations took up to 31 messages. No repeated, fruitless lookup was documented. | Keep authoritative API sources and required documentation sections. |
| [comment-reviewer](../../plugins/yellow-review/agents/review/comment-reviewer.md) | 3 (4–8) | Retain uncapped — Three returns ended by eight messages. Checking the reason for an annotation can prevent a false alarm. | Keep required annotations and explanations of project workarounds. |
| [correctness-reviewer](../../plugins/yellow-review/agents/review/correctness-reviewer.md) | 3 (6–8) | Retain uncapped — Three returns ended by eight messages including caller and error-path checks. | Keep required invariants and caller guarantees. |
| [maintainability-reviewer](../../plugins/yellow-review/agents/review/maintainability-reviewer.md) | 3 (3–6) | Retain uncapped — Three returns ended by six messages. Confirming a cross-module boundary distinguishes useful indirection. | Keep the project's module boundaries and naming conventions. |
| [plugin-contract-reviewer](../../plugins/yellow-review/agents/review/plugin-contract-reviewer.md) | 3 (5–9) | Retain uncapped — The three returns ended by nine messages despite checking consumers across plugins. | Keep host-specific identifiers and tool declaration rules. |
| [pr-test-analyzer](../../plugins/yellow-review/agents/review/pr-test-analyzer.md) | 3 (4–5) | Retain uncapped — Three returns used at most five messages. The failure-path check is part of the task. | Keep required test tiers and project fixtures. |
| [previous-comments-reviewer](../../plugins/yellow-review/agents/review/previous-comments-reviewer.md) | 3 (2–2) | Retain uncapped — Three two-message returns provide no long tail. Outdated threads still need disposition. | Keep local reasons to decline a requested change. |
| [project-compliance-reviewer](../../plugins/yellow-review/agents/review/project-compliance-reviewer.md) | 3 (5–7) | Retain uncapped — Three returns ended by seven messages. Nested instructions can change the verdict. | Keep the CLAUDE.md and AGENTS.md instructions this role audits. |
| [project-standards-reviewer](../../plugins/yellow-review/agents/review/project-standards-reviewer.md) | 3 (10–18) | Retain uncapped — Matching several base-branch rule packs can legitimately take the observed 18 messages. | Keep project standards and the base branch's rule precedence. |
| [reliability-reviewer](../../plugins/yellow-review/agents/review/reliability-reviewer.md) | 3 (4–8) | Retain uncapped — Three returns ended by eight messages. A retry chain needs its terminal outcome checked. | Keep timeout, retry and operational requirements. |
| [silent-failure-hunter](../../plugins/yellow-review/agents/review/silent-failure-hunter.md) | 2 (4–5) | Retain uncapped — Both returns ended by five messages. A later fallback can contain the only error report. | Keep the project's distinction between expected fallback and reportable failure. |
| [test-value-reviewer](../../plugins/yellow-review/agents/review/test-value-reviewer.md) | 3 (4–5) | Retain uncapped — Three returns ended by five messages. Different environments can explain apparent duplication. | Keep the supported environment matrix and required regression tests. |
| [thermonuclear-reviewer](../../plugins/yellow-review/agents/review/thermonuclear-reviewer.md) | — | Retain uncapped — The opt-in deep pass exists to follow tangled conditions. No runaway has been measured. | Keep the repository's reviewer selection and accepted structural exceptions. |
| [type-design-analyzer](../../plugins/yellow-review/agents/review/type-design-analyzer.md) | — | Retain uncapped — Construction and validation may live in different files. Both are needed to judge the invariant. | Keep public type compatibility and ownership conventions. |
| [pr-comment-resolver](../../plugins/yellow-review/agents/workflow/pr-comment-resolver.md) | — | Retain uncapped — Stopping during a consolidated edit can leave changed files without a result for each thread. | Keep project edit rules and validation requirements. |
| [review-gate-verifier](../../plugins/yellow-review/agents/workflow/review-gate-verifier.md) | — | Retain uncapped — A single vote needs either cited evidence or an explicit unverifiable result. A cutoff supplies neither. | Keep project instructions — The caller sends REVIEW.md. A separate CLAUDE.md invariant can reverse a verdict. |

## yellow-ruvector

| Agent | Archive | Turn cap | Project instructions |
| --- | --- | --- | --- |
| [ruvector-memory-manager](../../plugins/yellow-ruvector/agents/ruvector/memory-manager.md) | — | Retain uncapped — Stopping between storage acknowledgements and queue reconciliation can duplicate retries. | Keep local persistence and disclosure restrictions on stored notes. |
| [ruvector-semantic-search](../../plugins/yellow-ruvector/agents/ruvector/semantic-search.md) | — | Retain uncapped — One query and its missing-index fallback have a clear end without a measured overrun. | Keep project search exclusions and generated directory rules. |

## yellow-semgrep

| Agent | Archive | Turn cap | Project instructions |
| --- | --- | --- | --- |
| [finding-fixer](../../plugins/yellow-semgrep/agents/semgrep/finding-fixer.md) | — | Retain uncapped — The caller needs a complete minimal patch proposal before deciding whether to apply it. | Keep project approval and allowed edit boundaries. |
| [scan-verifier](../../plugins/yellow-semgrep/agents/semgrep/scan-verifier.md) | — | Retain uncapped — A slow external rescan needs a tool timeout. A partial verdict can hide a changed-line warning. | Keep project instructions — The target rule and modified lines do not convey all project exclusions and verification scope. |
