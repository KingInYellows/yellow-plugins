# Agent turn limits and project instructions

The December 13 audit of `3e4b9fb6a` found 79 pinned agents with explicit
effort and no `maxTurns` or `omitClaudeMd` settings. The
[model policy](model-routing-policy.md) covers the other three agents,
`codex-executor`, `claude-reviewer` and `devin-orchestrator`, which inherit the
session model. Production defaults remain unchanged. No savings were measured.

The [archive](agent-frontmatter-runtime.md#selecting-a-cap) column shows
completed handbacks followed by the range of distinct assistant messages in
parentheses. A dash means no qualifying trace. The 119 handbacks cover 30
agents and give starting points for sizing trials. The archive establishes
neither the quality of the work nor the host's exact turn counter.

- **Retain** leaves 11 workflows uncapped for a specific reason. Revisit when
  a caller can bound the conversation, checkpoint progress or guarantee
  cleanup after a cutoff.
- **Trial** marks unfinished evaluation. The 68 cap trials name a workload
  that could expose a cutoff. The five separate instruction trials concern
  leaf agents whose inputs might carry all required policy.
- **Keep** leaves project instructions enabled for the 74 agents whose
  decisions depend on local rules. The last column names the dependency.

Before changing either field, apply the
[eval gate](../../CONTRIBUTING.md#eval-gate) and register the relevant
baseline and quality bar. Change one field at a time. For caps, compare
completion, handback contents and quality on the same cases, including the
hard cases below. Record cap exhaustion and check any writes or cleanup.
For omission, confirm the caller carries every required rule and include a
case whose correct answer depends on a project rule.

When adopting a field, replace the trial in its column with the exact
setting (`maxTurns: N` or `omitClaudeMd: true`) and link the passing
evaluation. The offline suite checks the role links and settings.

Start the proposed 16-turn simplicity trial with a diff over 300 gross changed
lines under normal [PR routing](../../plugins/yellow-review/commands/review/review-pr.md)
and exercise the [work simplification pass](../../plugins/yellow-core/commands/flow/work.md)
as well. Verify that the intended reviewer actually ran. The
[clean-install check](agent-frontmatter-runtime.md#local-clean-install-check)
only establishes that the host honors the fields.

## yellow-browser-test

| Agent | Archive | Turn cap | Project instructions |
| --- | --- | --- | --- |
| [app-discoverer](../../plugins/yellow-browser-test/agents/testing/app-discoverer.md) | — | Trial a workspace with two dev servers and a login redirect. Require the right route map. | Keep project launch commands and auth setup. |
| [test-reporter](../../plugins/yellow-browser-test/agents/testing/test-reporter.md) | — | Retain through per-issue confirmation and filing. A partial batch can leave submitted issues unreported. | Keep filing conventions and screenshot disclosure rules. |
| [test-runner](../../plugins/yellow-browser-test/agents/testing/test-runner.md) | — | Trial a multi-route run and an exploratory detour. Require all findings and screenshot paths in the results file. | Keep local test accounts, permitted routes and restrictions on writes. |

## yellow-ci

| Agent | Archive | Turn cap | Project instructions |
| --- | --- | --- | --- |
| [failure-analyst](../../plugins/yellow-ci/agents/ci/failure-analyst.md) | — | Trial a failed matrix build with two distinct log signatures and an incomplete log. | Keep CI job conventions for distinguishing infrastructure from application failures. |
| [runner-assignment](../../plugins/yellow-ci/agents/ci/runner-assignment.md) | — | Retain through per-job review and approved workflow edits. An interrupted change can split a runner migration. | Keep project runner labels and placement restrictions. |
| [workflow-optimizer](../../plugins/yellow-ci/agents/ci/workflow-optimizer.md) | — | Trial an approved multi-file cache change and a declined suggestion. Check the full diff. | Keep action pinning and cache key requirements. |
| [runner-diagnostics](../../plugins/yellow-ci/agents/maintenance/runner-diagnostics.md) | — | Trial a runner fault with ambiguous local evidence and a declined remote check. | Keep host access restrictions and the approved diagnostics path. |

## yellow-codex

| Agent | Archive | Turn cap | Project instructions |
| --- | --- | --- | --- |
| [codex-analyst](../../plugins/yellow-codex/agents/research/codex-analyst.md) | — | Trial a cross-module query and a CLI refusal. Check the answer and fallback status. | Keep limits on which project files can be shared with the CLI. |
| [codex-reviewer](../../plugins/yellow-codex/agents/review/codex-reviewer.md) | 3 (4–4) | Trial both a timeout and a malformed reply. Check all six return fields and the output file handoff. | Keep repository review policy and rules for forwarding diffs. |

## yellow-core

| Agent | Archive | Turn cap | Project instructions |
| --- | --- | --- | --- |
| [best-practices-researcher](../../plugins/yellow-core/agents/research/best-practices-researcher.md) | 4 (7–9) | Trial conflicting guidance for two library versions. Check source authority and applicability. | Keep project versions and dependency constraints. |
| [git-history-analyzer](../../plugins/yellow-core/agents/research/git-history-analyzer.md) | — | Trial a file renamed twice and a reverted change. Require attribution to the original decision. | Keep repository branch and history conventions. |
| [learnings-researcher](../../plugins/yellow-core/agents/research/learnings-researcher.md) | 7 (3–5) | Trial a plan with matching solutions and a conflicting rule pack. Require a fenced advisory. | Keep local rule precedence and solution categories. |
| [repo-research-analyst](../../plugins/yellow-core/agents/research/repo-research-analyst.md) | 5 (9–49) | Trial a monorepo spanning docs, packages and implementations. Include breadth comparable to the 49-message trace. | Keep local structure and ownership conventions under investigation. |
| [architecture-strategist](../../plugins/yellow-core/agents/review/architecture-strategist.md) | 3 (12–19) | Trial a dependency inversion spanning several packages. All observed runs exceeded ten messages. | Keep permitted dependency direction and public API commitments. |
| [code-simplicity-reviewer](../../plugins/yellow-core/agents/review/code-simplicity-reviewer.md) | 10 (3–8) | Trial 16 turns on large diffs. Check both needless abstractions and legitimate extension points. | Keep exceptions where a local contract requires the apparent extra layer. |
| [pattern-recognition-specialist](../../plugins/yellow-core/agents/review/pattern-recognition-specialist.md) | 3 (5–8) | Trial a new plugin with colliding names and a valid exception to a common file pattern. | Keep the local naming and frontmatter rules used to judge drift. |
| [performance-oracle](../../plugins/yellow-core/agents/review/performance-oracle.md) | 7 (3–8) | Trial a hot path crossing a query loop and a cache. Check both memory and I/O tradeoffs. | Keep workload assumptions and latency limits. |
| [performance-reviewer](../../plugins/yellow-core/agents/review/performance-reviewer.md) | 3 (3–4) | Trial a PR where a loop looks expensive but cache hits bound the work. Check for false alarms. | Keep local performance budgets and known data sizes. |
| [polyglot-reviewer](../../plugins/yellow-core/agents/review/polyglot-reviewer.md) | 10 (4–9) | Trial a change across a typed API and a consumer in a second language. Check both sets of idioms. | Keep repository exceptions to each language's conventions. |
| [security-lens](../../plugins/yellow-core/agents/review/security-lens.md) | — | Trial a design with several user roles and an unstated data retention assumption. | Keep local privacy requirements and documented trust boundaries. |
| [security-reviewer](../../plugins/yellow-core/agents/review/security-reviewer.md) | 3 (4–6) | Trial a PR where a permission check is delegated to another module. Check findings against the full call path. | Keep project authorization requirements. |
| [security-sentinel](../../plugins/yellow-core/agents/review/security-sentinel.md) | 7 (6–13) | Trial a broad audit across data access layers. Include work comparable to the 13-message case. | Keep project policy for handling restricted data. |
| [test-coverage-analyst](../../plugins/yellow-core/agents/review/test-coverage-analyst.md) | — | Trial a suite split across unit and integration directories. Check for gaps hidden by mocks. | Keep the project's test matrix and coverage expectations. |
| [brainstorm-orchestrator](../../plugins/yellow-core/agents/workflow/brainstorm-orchestrator.md) | — | Retain for open-ended clarification. The user's answers determine how many rounds precede the draft. | Keep product constraints and the project's brainstorm format. |
| [knowledge-compounder](../../plugins/yellow-core/agents/workflow/knowledge-compounder.md) | — | Retain while gathering parallel reports and updating the solution and its index. A cutoff can leave those writes inconsistent. | Keep solution categories, naming and index rules. |
| [learning-extractor](../../plugins/yellow-core/agents/workflow/learning-extractor.md) | — | Trial one extraction from a long session with two unrelated fixes. Check that the report stays on the assigned question. | Keep solution categories and local naming rules. |
| [session-historian](../../plugins/yellow-core/agents/workflow/session-historian.md) | — | Trial a decision split across two session archives with a third source unavailable. | Keep project scope and restrictions on quoting private history. |
| [spec-flow-analyzer](../../plugins/yellow-core/agents/workflow/spec-flow-analyzer.md) | 4 (1–3) | Trial a multi-role journey with cancellation and reentry. Check omitted states as well as the happy path. | Keep domain terms and supported user roles. |
| [staging-promoter](../../plugins/yellow-core/agents/workflow/staging-promoter.md) | — | Trial a retry after a solution write but before its index update. Verify one solution and one index entry. | Keep project paths, slug rules and the Session Notes format. |
| [staging-reviewer](../../plugins/yellow-core/agents/workflow/staging-reviewer.md) | — | Retain while draining a variable queue. A cutoff after claiming several entries can defer their scoring and promotion. | Keep local ledger, exclusion and promotion policies. |
| [staging-scorer](../../plugins/yellow-core/agents/workflow/staging-scorer.md) | — | Trial a full transcript excerpt and an existing Session Notes match. Verify promotion, skip and quarantine decisions separately. | Trial omission only with the relevant project notes and scoring rules supplied in full. |

## yellow-council

| Agent | Archive | Turn cap | Project instructions |
| --- | --- | --- | --- |
| [gemini-reviewer](../../plugins/yellow-council/agents/review/gemini-reviewer.md) | — | Trial an incomplete CLI response. Check the verdict, redaction and cleanup of temporary inputs. | Keep limits on forwarding repository content to the council. |
| [opencode-reviewer](../../plugins/yellow-council/agents/review/opencode-reviewer.md) | — | Retain while the agent owns persistent session cleanup. An early return can leave the session behind. | Keep restrictions on external review and session data. |

## yellow-debt

| Agent | Archive | Turn cap | Project instructions |
| --- | --- | --- | --- |
| [debt-fixer](../../plugins/yellow-debt/agents/remediation/debt-fixer.md) | — | Retain from approval through validation. Stopping after an edit can leave an accepted debt item partially fixed. | Keep approved scope, test commands and restrictions on touching unrelated work. |
| [ai-pattern-scanner](../../plugins/yellow-debt/agents/scanners/ai-pattern-scanner.md) | — | Trial a mix of generated boilerplate and hand-written comments. Check false positives and the complete findings file. | Keep exemptions for generated sections and required comments. |
| [architecture-scanner](../../plugins/yellow-debt/agents/scanners/architecture-scanner.md) | — | Trial a cycle crossing several module boundaries. Require the entire dependency path. | Keep the intended component boundaries and dependency exceptions. |
| [complexity-scanner](../../plugins/yellow-debt/agents/scanners/complexity-scanner.md) | — | Trial nested branching spread across helpers. Check that findings identify the actual decision points. | Keep project complexity thresholds and excluded files. |
| [duplication-scanner](../../plugins/yellow-debt/agents/scanners/duplication-scanner.md) | — | Trial near-duplicates across packages alongside deliberately mirrored code. Check grouping. | Keep the project's generated copy and synchronization rules. |
| [security-debt-scanner](../../plugins/yellow-debt/agents/scanners/security-debt-scanner.md) | — | Trial deprecated configuration beside an approved compatibility setting. Check debt classification. | Keep the supported versions and deprecation policy. |
| [audit-synthesizer](../../plugins/yellow-debt/agents/synthesis/audit-synthesizer.md) | — | Retain while replacing approved pending todos. A cutoff after deletion can leave the replacement set incomplete. | Keep local todo states, suppression rules and report paths. |

## yellow-docs

| Agent | Archive | Turn cap | Project instructions |
| --- | --- | --- | --- |
| [doc-auditor](../../plugins/yellow-docs/agents/analysis/doc-auditor.md) | — | Trial a workspace with stale setup steps and missing module documentation. Check both gaps. | Keep the required documentation inventory and source of truth. |
| [diagram-architect](../../plugins/yellow-docs/agents/generation/diagram-architect.md) | — | Trial a scoped revision with a disputed dependency. Require evidence for each revised edge. | Keep diagram conventions and subsystem boundaries. |
| [doc-generator](../../plugins/yellow-docs/agents/generation/doc-generator.md) | — | Retain through the user's revision rounds. The agreed draft and permission to write can change with each reply. | Keep documentation location, style and provenance requirements. |
| [adversarial-document-reviewer](../../plugins/yellow-docs/agents/review/adversarial-document-reviewer.md) | — | Trial a long plan with a flawed premise near the end. Check whether objections cite the relevant requirements. | Keep project constraints that can invalidate a plan's premises. |
| [coherence-reviewer](../../plugins/yellow-docs/agents/review/coherence-reviewer.md) | — | Trial a long document with conflicting definitions and a broken cross-reference. | Trial omission on a self-contained document after supplying project terminology and accepted aliases. |
| [design-lens-reviewer](../../plugins/yellow-docs/agents/review/design-lens-reviewer.md) | — | Trial a multi-step flow missing a recovery state. Check the interaction and accessibility scores separately. | Keep the local design system and accessibility requirements. |
| [feasibility-reviewer](../../plugins/yellow-docs/agents/review/feasibility-reviewer.md) | — | Trial a phased migration with an unavailable dependency and a missing error path. | Keep build prerequisites and the project's rollout constraints. |
| [product-lens-reviewer](../../plugins/yellow-docs/agents/review/product-lens-reviewer.md) | — | Trial a proposal with competing user goals. Check that the recommendation addresses the stated audience. | Keep product priorities and commitments outside the document. |
| [scope-guardian-reviewer](../../plugins/yellow-docs/agents/review/scope-guardian-reviewer.md) | — | Trial a plan mixing an optional framework with a required prerequisite. Check the priority order. | Keep work already committed by the roadmap. |
| [security-lens-reviewer](../../plugins/yellow-docs/agents/review/security-lens-reviewer.md) | — | Trial a plan with several third-party handoffs. Check the completeness of its data handling assumptions. | Keep local restrictions on which data may leave the project. |

## yellow-linear

| Agent | Archive | Turn cap | Project instructions |
| --- | --- | --- | --- |
| [linear-explorer](../../plugins/yellow-linear/agents/research/linear-explorer.md) | — | Trial a broad search with a narrowed follow-up and overlapping results. Check duplicates and cited issue IDs. | Keep workspace and team scope for cross-project queries. |
| [linear-issue-loader](../../plugins/yellow-linear/agents/workflow/linear-issue-loader.md) | — | Trial an ambiguous branch identifier and a rate-limited lookup. Check for a clean stop. | Trial omission only when the caller supplies the branch, valid team mapping and issue scope. |
| [linear-pr-linker](../../plugins/yellow-linear/agents/workflow/linear-pr-linker.md) | — | Retain through linking and separately approved status updates. A cutoff can leave the issue and PR out of sync. | Keep the repository's Linear team and PR linking policy. |

## yellow-research

| Agent | Archive | Turn cap | Project instructions |
| --- | --- | --- | --- |
| [code-researcher](../../plugins/yellow-research/agents/research/code-researcher.md) | — | Trial a library question needing a second source. Check that the inline answer uses the installed API version. | Keep dependency pins and supported runtimes. |
| [research-conductor](../../plugins/yellow-research/agents/research/research-conductor.md) | — | Trial a mixed-source query with a delayed provider. Check fallback, citations and the terminal report handoff. | Keep external source restrictions and report destinations. |

## yellow-review

| Agent | Archive | Turn cap | Project instructions |
| --- | --- | --- | --- |
| [adversarial-reviewer](../../plugins/yellow-review/agents/review/adversarial-reviewer.md) | 3 (25–53) | Trial large diffs with several independent failure scenarios. The longest trace used 53 messages, the shortest 25. | Keep project invariants that define a genuine failure. |
| [agent-cli-readiness-reviewer](../../plugins/yellow-review/agents/review/agent-cli-readiness-reviewer.md) | 3 (7–21) | Trial a command family with mixed interactive defaults. Require all seven ratings even on work like the 21-message case. | Keep project rules for noninteractive use and machine output. |
| [agent-native-reviewer](../../plugins/yellow-review/agents/review/agent-native-reviewer.md) | 3 (4–11) | Trial a UI change with actions spread across multiple tools. Check for missing context even on longer runs. | Keep the project's required parity between user and agent actions. |
| [cli-readiness-reviewer](../../plugins/yellow-review/agents/review/cli-readiness-reviewer.md) | 3 (4–6) | Trial a flag rename affecting prompts and output formatting. Check scripted callers too. | Keep compatibility commitments for existing CLI users. |
| [code-simplifier](../../plugins/yellow-review/agents/review/code-simplifier.md) | 3 (4–6) | Trial a second pass after overlapping fixes. Check simplification preserves behavior and prior fixes. | Keep the local interfaces the simplified code must preserve. |
| [comment-analyzer](../../plugins/yellow-review/agents/review/comment-analyzer.md) | 3 (12–31) | Trial documentation changes spanning several implementations. Size the trial for at least the observed 31 messages. | Keep authoritative API sources and required documentation sections. |
| [comment-reviewer](../../plugins/yellow-review/agents/review/comment-reviewer.md) | 3 (4–8) | Trial a work branch with redundant narration alongside a necessary rationale. Check the latter survives. | Keep required annotations and explanations of project workarounds. |
| [correctness-reviewer](../../plugins/yellow-review/agents/review/correctness-reviewer.md) | 3 (6–8) | Trial a state transition with several callers and a late error. Check the result against the intended behavior. | Keep required invariants and caller guarantees. |
| [maintainability-reviewer](../../plugins/yellow-review/agents/review/maintainability-reviewer.md) | 3 (3–6) | Trial a cross-module refactor with dead code and intentional indirection. Check both judgments. | Keep the project's module boundaries and naming conventions. |
| [plugin-contract-reviewer](../../plugins/yellow-review/agents/review/plugin-contract-reviewer.md) | 3 (5–9) | Trial a renamed entry point with consumers in several plugins. Check that every affected contract is covered. | Keep host-specific identifiers and tool declaration rules. |
| [pr-test-analyzer](../../plugins/yellow-review/agents/review/pr-test-analyzer.md) | 3 (4–5) | Trial a behavioral diff with a passing happy path and missing failure coverage. Check the cited tests. | Keep required test tiers and project fixtures. |
| [previous-comments-reviewer](../../plugins/yellow-review/agents/review/previous-comments-reviewer.md) | 3 (2–2) | Trial a long PR discussion with outdated, open and already-fixed comments. The three short traces cannot cover that mix. | Keep local reasons to decline a requested change. |
| [project-compliance-reviewer](../../plugins/yellow-review/agents/review/project-compliance-reviewer.md) | 3 (5–7) | Trial a nested plugin with a local exception to a root convention. Check which rule applies. | Keep the CLAUDE.md and AGENTS.md instructions this role audits. |
| [project-standards-reviewer](../../plugins/yellow-review/agents/review/project-standards-reviewer.md) | 3 (10–18) | Trial a diff touching several rule packs and shells. Include the 18-message tail when sizing the cap. | Keep project standards and the base branch's rule precedence. |
| [reliability-reviewer](../../plugins/yellow-review/agents/review/reliability-reviewer.md) | 3 (4–8) | Trial an asynchronous job spanning an external call and a retry queue. Check the final failure path. | Keep timeout, retry and operational requirements. |
| [silent-failure-hunter](../../plugins/yellow-review/agents/review/silent-failure-hunter.md) | 2 (4–5) | Trial a fallback chain where only the last step reports an error. Require the correct diagnosis. | Keep the project's distinction between expected fallback and reportable failure. |
| [test-value-reviewer](../../plugins/yellow-review/agents/review/test-value-reviewer.md) | 3 (4–5) | Trial apparently duplicate tests guarding different environments. Check that each distinct guarantee survives. | Keep the supported environment matrix and required regression tests. |
| [thermonuclear-reviewer](../../plugins/yellow-review/agents/review/thermonuclear-reviewer.md) | — | Trial the opt-in pass on tangled conditions with a justified exception. Check scope and precision. | Keep the repository's reviewer selection and accepted structural exceptions. |
| [type-design-analyzer](../../plugins/yellow-review/agents/review/type-design-analyzer.md) | — | Trial a public type change with construction and validation in different files. Check invariant coverage. | Keep public type compatibility and ownership conventions. |
| [pr-comment-resolver](../../plugins/yellow-review/agents/workflow/pr-comment-resolver.md) | — | Retain through the consolidated edit and one result per thread. A cutoff can leave a changed file with no thread accounting. | Keep project edit rules and validation requirements. |
| [review-gate-verifier](../../plugins/yellow-review/agents/workflow/review-gate-verifier.md) | — | Trial one finding that needs tracing callers and one without sufficient evidence. Require a cited or unverifiable verdict. | Trial omission with caller-supplied review rules. Include a rule that refutes an apparent finding. |

## yellow-ruvector

| Agent | Archive | Turn cap | Project instructions |
| --- | --- | --- | --- |
| [ruvector-memory-manager](../../plugins/yellow-ruvector/agents/ruvector/memory-manager.md) | — | Trial a partial queue flush and retry. Check confirmation, retained failures and duplicate handling. | Keep local persistence and disclosure restrictions on stored notes. |
| [ruvector-semantic-search](../../plugins/yellow-ruvector/agents/ruvector/semantic-search.md) | — | Trial a missing index and a fallback search. Check references against the requested scope. | Keep project search exclusions and generated directory rules. |

## yellow-semgrep

| Agent | Archive | Turn cap | Project instructions |
| --- | --- | --- | --- |
| [finding-fixer](../../plugins/yellow-semgrep/agents/semgrep/finding-fixer.md) | — | Trial a declined change and a multi-step approved edit. Require the final diff to match the approval. | Keep project approval and allowed edit boundaries. |
| [scan-verifier](../../plugins/yellow-semgrep/agents/semgrep/scan-verifier.md) | — | Trial the narrow and full reports with a changed-line warning. Check all reported statuses. | Trial omission only after the caller supplies all project exclusions and the exact verification scope. |
