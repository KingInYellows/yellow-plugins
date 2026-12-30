# yellow-core Plugin

Comprehensive dev toolkit for TypeScript, Python, Rust, and Go projects.

## Conventions

- Use the active stacked-PR provider (see `/stack:status`) for all branch
  management and PR creation — never raw `git push` or `gh pr create`
- Use conventional commits: `feat:`, `fix:`, `refactor:`, `docs:`, `test:`,
  `chore:`
- Keep code simple and direct. No premature abstractions
- Prefer explicit over implicit. Name things clearly
- Write tests for non-trivial logic
- **Shell libraries and zsh:** Markdown blocks run under the user's shell, often
  zsh with `noclobber`. `lib/compound-staging.sh`,
  `lib/plan-gate-provenance.sh`, `lib/repo-profile.sh`,
  `lib/setup-all-dashboard.sh` and `lib/validate-fs.sh`
  are dual-shell (Tier 4) and are sourced directly; keep them that way —
  `tests/shell-compat/` runs them under bash and zsh. Bash-only code goes in a
  `bash /dev/fd/3 3<<'__YELLOW_CORE_BASH__'` wrapper (as in `staging-reviewer`);
  see CONTRIBUTING.md "Bash and zsh". `lib/quote-ground.sh` is executed with
  bash and is never sourced. It is not a dual-shell library and is not
  registered in `tests/shell-compat/`.
- In `/setup:all`, assign the literal `${CLAUDE_PLUGIN_ROOT}` once. Claude
  expands it before Bash runs. It leaves shell fallback expressions untouched.
  Keep the CLI-expanded path in the quoted here-document as literal data.
  Reject linked roots, library directories and dashboards. Cache entries alone
  cannot confirm installation. The Step 2.5 provider lookup is read-only.
  Offer only eligible rows and require explicit consent for setup, including
  the optional statusline refresh. Stop on cancellation. A recommendation
  alone ends with the dashboard and no setup or refresh.
- On Git Bash for Windows, the host supplies the plugin path and the user can't
  change it. Known limits: `/statusline:setup` stops silently on a trailing
  separator (`/setup:all` trims it) and accepts a bare drive, and the stack
  provider lookup accepts only slash-prefixed paths. Keep the lookup independent
  of the checkout.
- In `/statusline:setup`, preview before writing. On cancellation, return
  immediately without touching the script or settings or starting the
  observer flow. Complete any requested backup before replacing the script.
  Keep `--session` on every settings helper call. The backup action preserves
  the full entry and generated script in a private directory. Report only
  its path. Never take backup paths from the configured command. The
  statusline action reads JSON labels, tests a private rendering of the
  shipped template, then publishes the script and writes settings.
  Step 6 and the dashboard both require the helper's `yellow` label for
  the active command, including the supported observer prefix. Read the
  version only from the same regular file with a single link.
- Review agents (`security-sentinel`, `security-reviewer`, `security-lens`,
  `architecture-strategist`, `polyglot-reviewer`, `test-coverage-analyst`,
  `pattern-recognition-specialist`, `code-simplicity-reviewer`,
  `performance-oracle`, `performance-reviewer`) carry `memory: project`
  frontmatter, which auto-enables Read/Write/Edit per Claude Code docs (so
  agents can persist learnings to `.claude/agent-memory/<name>/`). The runtime
  `disallowedTools: [Write, Edit, MultiEdit]` block on those agents enforces the
  read-only contract that their bodies assert at the prompt level —
  orchestrating commands apply all fixes; review agents only report

## Plugin Components

Full detail for each catalog below (command behavior, skill descriptions,
library contracts, optional-dependency behavior, compound-staging pipeline)
lives in
[`references/components-reference.md`](references/components-reference.md). Read
it before editing a command, library or the staging pipeline.

### Agents (22)

- Review: `code-simplicity-reviewer`, `security-sentinel`, `security-reviewer`,
  `security-lens` (plan-level), `performance-oracle`, `performance-reviewer`,
  `architecture-strategist`, `polyglot-reviewer`, `test-coverage-analyst`,
  `pattern-recognition-specialist`
- Research: `repo-research-analyst`, `best-practices-researcher`,
  `git-history-analyzer`, `learnings-researcher`
- Workflow: `spec-flow-analyzer`, `brainstorm-orchestrator`,
  `knowledge-compounder`, `learning-extractor`, `session-historian`
- Background compounding: `staging-reviewer` (drain orchestrator),
  `staging-scorer` (Haiku), `staging-promoter` (non-interactive writer; its
  `disallowedTools: [AskUserQuestion]` is load-bearing, enforced by RULE 14)
- Subagents cannot reach the user. `brainstorm-orchestrator` returns a
  `BRAINSTORM_RESULT` line (one question or a draft), and `/flow:brainstorm` asks,
  resumes it with SendMessage and writes the file only after Save. `ideation`
  hands off to the command, never to the agent. Run `scripts/eval/brainstorm/`
  after editing either file.
- `knowledge-compounder` and `staging-scorer` both gate writes on the
  durable-bar counterfactual (ported from Compound Engineering). The paragraph
  between the `durable-bar` markers must stay byte-identical in both files;
  RULE 22 in `validate-agent-authoring.js` enforces it.
- During normal extraction dispatch the Category Classifier on Haiku at
  medium effort. The Context Analyzer and Related Docs Finder stay on Haiku
  at low effort. The classifier chooses the solution's category by the
  reusable fix and aims for a three-to-five-word slug within 50 characters.
  A valid consolidation target takes precedence. An invalid target yields
  `CATEGORY_FAILED` and stops the pipeline.
- Solution docs may carry an optional single-line `retire_when` (the outside
  change that retires them; `validate-solutions.js` blocks other shapes with
  SOL-002). `compound-lifecycle` checks it read-only in Step 4a; a met
  condition bypasses the citation gate, and autofix only marks it
  `status: stale`.
- `knowledge-compounder` only drafts. `/flow:compound` shows the draft, asks, and
  writes through `lib/compound-apply.js`; other workflows go through it with
  `--from-caller` and never spawn the agent. Keep the agent's `disallowedTools`:
  `memory: project` would bring Write and Edit back, and the agent reads PR text,
  so it gets no Bash.
- After a save, `/flow:compound` runs `scripts/validate-solutions.js --doc <path>`
  when the script exists, and asks before it fixes any SOL-003 (cited path, commit
  or link that does not resolve) or marks the line `(historical)`.

### Commands (19)

- `/flow:brainstorm`, `/flow:spec`, `/flow:decompose`, `/flow:pick-next-shell`,
  `/flow:expand-shell`, `/flow:plan`, `/flow:work`, `/flow:review`,
  `/flow:compound` (`--in-pr` for draft-PR solution docs). After submitting,
  `/flow:work` edits the PR description when a local reviewer failed or a
  finding was knowingly left open: after showing the diff and asking, it writes
  or replaces `## Review notes` between two marker comments, and removes them
  after a clean run. With no marked block, a Review notes heading stops
  both update and clear, including inside a list. The scanner skips quoted
  and fenced examples. The README describes the markers. Publication
  checks that the PR is open and its ID, URL, fork status, branch, body and
  reviewed tip still match the preview. The local branch must still point at
  that commit.
- `/compound:review-staged` — manual drain of the compounding staging ledger
  behind an M3 gate
- `/plan:status` (thin wrapper over the `plan-status` skill), `/plan:complete`
  (archive a plan behind Gate A unchecked-box and Gate C merged-PR evidence; see
  reference for the provenance tiers and commit trailers)
- `/stack:status` (classify provider state into eight states; a failed
  `claude plugin list --json` is UNKNOWN before any library runs; otherwise
  resolves yellow-core via `CLAUDE_PLUGIN_ROOT`, then the first enabled
  `installPath` with the library for this repository (never the open
  repository's tree), before classify),
  `/stack:select` (switch provider; never edits settings JSON, never falls back)
- `/statusline:setup`, `/setup:all` (goal-gen 0.5.0 for yellow-goal), `/setup:claude-web`. The last defaults to
  cloud bootstrap. Only the exact argument `--github-actions` offers an inactive example through
  `lib/claude-web-workflow.py`. The helper requires the literal opt-in flag.
  Save requires a separate choice and the `--save` confirmation.
  Keep the example's action SHAs aligned with the repository's `claude.yml`.
  Bound and validate the README before invoking the Action with tools disabled.
  Use a fresh Claude configuration and disclose README exposure in run logs.
  Never infer authorization to activate it or configure credentials.
- `/worktree:cleanup`, `/worktree:restack` (logic lives in
  `skills/git-worktree/scripts/worktree-restack.sh`; the command holds no `gt` /
  `gh stack` literals). `--abort` / `--continue` touch only recorded worktrees
  (run, detached entries, github `owner`s; `owners N` tells a run with none
  from a legacy state). Every refusal it cannot prove safe exits `31` with the
  state kept and a final `kept: <reason>` token; add a token to `kept()` and
  the restack.md table together. `status` labels: `on branch`, `detached`,
  `moved`, `missing`, `replaced`, `owner`, `rebasing`, `busy`, `unreadable`,
  `not recorded`

### Skills (26)

Reference and workflow skills: `agent-native-architecture`,
`agent-native-audit`, `brainstorming`, `compound-lifecycle`,
`create-agent-skills`, `debugging`, `delegation-preview`, `git-worktree`,
`ideation`, `local-config`,
`mcp-health-probe`, `mcp-integration-patterns`, `memory-recall-pattern`,
`memory-remember-pattern`, `morph-discovery-pattern`, `multi-host-fleet`,
`optimize`, `plan-status`, `security-fencing`, `session-handoff`,
`session-history`, `stack-decompose`, `stack-decomposition-format`,
`stack-provider-guard`, `stack-provider-router`, `worktree-inventory`.
Descriptions are in the reference.

### Codex Distribution

The generated Codex manifest sets `commands: []` to prevent automatic conversion
of Claude command wrappers into additional skills. Codex exposes only the skills
selected by the catalog allowlist.

yellow-core is the first plugin in this repo to set
`targets.codex.enabled: true` (`catalog/plugins/yellow-core.json`) — the first
non-empty Codex marketplace state (`.agents/plugins/marketplace.json`). Its
Codex allowlist includes five read-only skills. They are
`agent-native-architecture`, `agent-native-audit`, `delegation-preview`,
`plan-status` and `worktree-inventory`. The preview uses the installed
`lib/delegation-preview.py` helper. The rest — all 22 agents, all three hooks
(SessionStart, Stop, PreCompact), background compounding, `setup:all`,
statusline setup, MCP helpers and the remaining skills — is
excluded. `targets.codex.includeHooks: false` in the catalog source keeps those
three hooks (Stop and SessionStart are needed for background compounding on the
Claude side; PreCompact alters compaction prompts) out of the generated Codex
manifest entirely — see
`docs/solutions/integration-issues/codex-distribution-pipeline-silent-gaps.md`
for why that opt-out exists.

### Shared Libraries

`lib/` carries Node modules and Python scripts that are invoked, and shell
helpers that consumer plugins source via
`${CLAUDE_PLUGIN_ROOT}/../yellow-core/lib/<name>.sh`. Contracts for each are in
the reference.

- `stack-provider-state.js` — single owner of provider state; carries a
  `capabilityProvider` replica that `validate-provider-groups.js` checks
  (`ERROR-PROVIDER-006`). Its `target` mode (`probeTarget`) picks which
  provider CLI `/stack:status`, the router skill and `/setup:all` probe, so a
  GitHub-stacks repository never runs `gt` (and the reverse)
- `stack-operation-registry.js` — maps the nine neutral stack operations to one
  Graphite and one GitHub implementation or `null`; `/flow:work` and
  `worktree-restack.sh` derive from it in prose, so change all together
- `flow-work-submit-check.js` — [manual, read-only validator](README.md#checking-a-submit-message-by-hand)
  for a draft or pinned commit. It compares the supplied feature branch,
  tip and explicit Linear decision. It checks for shortcut links when a block
  interrupts a reference and for approved lines hidden in multiline examples.
  Its internal `flow-work-submit-markdown.js` keeps quoted closing tags
  inside nested examples. The validator has no automatic submit hook.
- Every shell block that reads `claude plugin list --json` uses the generated
  `plugin_list_json "$repo_root"` helper (`scripts/snippets/plugin-list-json.sh`):
  the CLI applies project and local overrides only for its current directory,
  so the query runs from the git root. A direct call fails
  `tests/integration/plugin-list-json-usage.test.ts`
- `stack-tooling-probe.js` — provider CLI readiness. GitHub is ready only with
  an authenticated `gh`, the official `github/gh-stack` at 0.3.0 or newer (a
  prerelease of 0.3.0 is older) and git 2.36+; an unversioned gh-stack or an
  unreadable git is `unknown`. `commands/setup/all.md` still inlines its own
  `gt` / `gh` / git checks (`tests/setup-all-stack-tooling.bats`), so a
  readiness change must update both
- `delegation-preview.py` — reads JSON on stdin and optionally a selected
  local plan. Follow [the coding brief contract](references/coding-brief.md).
  Keep the current operator request separate from quoted evidence. A preview
  neither invokes providers nor authorizes work.
- `remote-agent-provider-state.js` — active `remote-agent` provider for
  `/linear:delegate` and `/setup:all` Step 2.5
- `compound-apply.js` — the only writer behind `/flow:compound`; start, preview,
  apply. One save at a time holds `docs/solutions/.compound-lock`
- `flow-work-resume.js` — read-only evidence for `/flow:work`. The reader
  ignores local replacement refs and trailer aliases. Git parses stored
  `Flow-Work-Step` trailers with colon and configured separators. When a
  separator splits the key, the helper normalizes legacy delimiters in
  memory and asks Git to parse each affected message as a whole.
  The command repairs missing task boxes on resume and repeats the check
  before a single-branch Graphite submit. Its first check uses the Git
  default base, which can differ from Graphite's trunk. Stack items use
  `gh` and require the resolved host and repository, a matching PR and
  stable local branch evidence. More than 20 results stops reconciliation
  because the list may be incomplete.
- `run-github-stack-runtime.js` — entry to github-workflow's runtime;
  yellow-review, yellow-debt, yellow-devin and yellow-semgrep ship
  byte-identical copies
- `session-review-layers.js` — `/flow:review`'s pinned commits and per-branch fix
  state. It checks and records; the command edits, commits and submits. When no
  remote is known to be the PRs' repository it still pins, with `doubt`, and
  refuses fixes. A delayed file list after a stop cannot establish which
  files belong to the fix. Preserve those files. A pre-checkout check can
  retry a missed list without stopping the next branch. Verify SSH destinations
  separately when using local proxies or custom SSH commands
- `review-report-only.js` — whether the active yellow-review supports
  `--report-only`; `/flow:work` Phase 5 skips the review unless it says so
- `codex-target-state.js` — whether the branch and files are still the ones from
  when Codex started, and the proposal only edits, creates or deletes files that
  Git does not ignore, outside submodules; `/flow:work` applies a rescue only on
  `target unchanged`. On a detached HEAD, both apply and undo require the
  original commit. Undo checks all proposed edit paths, even after a partial
  application
- `flow-work-review-notes.js` — previews and publishes those review notes; refuses
  to edit an unmarked section alone or an unfinished example. Warns when
  separate unmarked notes will remain. Checks the open PR, node ID, fork
  status, branch, body and reviewed tip, then publishes using the verified URL.
- `context-observer.py`, `statusline-settings.py` (only writer of
  `statusLine.command`), `jev-category-eval.py` (manual, offline)
- `run-research-helper.sh` — check `claude plugin list --json` at the Git root
  and any distinct explicit session directory (two calls on purpose, 10 s limit
  each via `perl`, else `timeout` or `gtimeout`;
  `RESEARCH_HELPER_LIST_TIMEOUT` takes 1 to 9999 whole seconds). Helpers
  resolve from `scripts/`, then the older `bin/`. Require the reported install
  path to match the source sibling or a version in the same marketplace.
  Reject mixed explicit and missing paths. When both queries omit paths,
  rank registry installs within the enabled session scopes. Use the data directory for the matching plugin ID only, including
  `yellow-research@inline` for source siblings with a matching install path. Unknown or disabled state at
  either location returns empty success, even for writes.
- `delegation-worktree.py` and `delegation/` — use `python3 -I` from the caller
  root to isolate selected local edits and recover worker-only patches. Requires
  Git 2.33.0 or newer and Python 3.9+ on POSIX with `flock`.
  Follow the [host contract](references/delegation-worktree.md) and stop writers
  before collection or cleanup.
- Sourceable shell: `credential-status.sh`, `compound-staging.sh`,
  `plan-gate-provenance.sh`, `jev-prefilter.sh`, `validate-fs.sh`,
  `repo-profile.sh`, `plugin-identity.sh`, `context-observer.sh`
- `rule-pack-context.sh` — `/flow:plan`'s fenced rule-packs block for
  `learnings-researcher` (`--worktree`); executed, never sourced. A
  byte-identical copy of yellow-review's `rule-pack-context` script, so edit
  both (`docs/rule-packs.md`)
- `quote-ground.sh` is executed with bash 4.4+, never sourced, and is not on the
  Tier 4 dual-shell list

### Optional Plugin Dependencies

`gt-workflow`, `yellow-codex`, `yellow-review`, `yellow-linear`,
`yellow-research` and `yellow-council` each enable an optional path in
`/flow:work`, `/flow:plan`, `/flow:review` or `best-practices-researcher`. Every
one degrades silently or with an install notice when absent; per-plugin behavior
is in the reference.

### MCP Servers (0)

yellow-core no longer bundles any MCP servers. Previously it shipped `context7`
as a bundled HTTP MCP, but that caused dual-registration issues when users also
had context7 at user level. Per CE PR #486 (2026-04-03) parity, the bundled
entry has been removed.

**Recommended user-level MCP:** `context7` — up-to-date library documentation
via [context7.com](https://context7.com). Install once at user level
(`/plugin install context7@upstash` or via Claude Code MCP settings); all
yellow-core and yellow-research agents that benefit from it (e.g.,
`best-practices-researcher`, `code-researcher`) detect availability via
ToolSearch and gracefully fall through to WebSearch / EXA when absent.

### Prompt cache TTL

No yellow-core agent sets `experimental.cacheTtl`. `learnings-researcher` is
one-shot on `/review:pr`, `/flow:plan`, `/flow:brainstorm`, and `/docs:review`,
so a `1h` cache write (about 2x base input versus 1.25x for the default `5m`)
would not pay back there. `/review:all` dispatches it once per PR in the batch,
which can pay back when those reviews are more than five minutes apart; the
field still stays off because the common path is a single `/review:pr`. The 1h
field stays on the yellow-review personas that are re-dispatched across reviews.

### MCP Tool Integration

- **ruvector** — Recall past learnings at workflow start; tiered remember at
  workflow end. Graceful skip if yellow-ruvector not installed. See
  `mcp-integration-patterns` skill for canonical patterns.
- **morph** — Preferred for file edits (>200 lines or 3+ non-contiguous regions)
  and intent-based code search. Discovered via ToolSearch at runtime; falls back
  to built-in tools silently.

## Compound Staging

Background pipeline: the Stop hook writes a redacted pending entry, the
SessionStart hook launches a disowned `claude -p` drain (`count >= 5` or
oldest > 48h, `.drain-lock` via `cs_lock_take` (`mkdir` plus an exclusive
`.owner` file), `COMPOUND_DRAIN_IN_PROGRESS=1` recursion guard, `--model haiku`
unless `COMPOUND_DRAIN_MODEL` is set, `--max-budget-usd 3.00` unless
`COMPOUND_DRAIN_MAX_BUDGET_USD` is set), and `staging-reviewer` scores, filters,
dedups and hands survivors to `staging-promoter`. `cs_stage_entry` is the second
producer (used by yellow-review's `lib/stage-learning.sh`).
`COMPOUND_JEV_PREFILTER=shadow` is an opt-in, log-only pre-filter that sends
session text to a third party. No drain starts, and `staging-promoter` writes
nothing, while a yellow-review resolve or sweep holds `.review-run-lock/` in the
same staging dir (`cs_review_lock_live`; holders older than 120 min are
ignored). `/compound:review-staged` drains manually. Architecture, thresholds,
the Jev log layout, auth route and cost are in the reference.

## Plan Namespace Split

The plugin uses two distinct namespaces for plan-related commands:

- **`/flow:*`** — end-to-end workflows that produce new artifacts. `/flow:plan`
  writes a new plan file from a feature description; `/flow:work` executes one.
  Plan creation lives here because it is one of several artifact-producing
  workflows (alongside `brainstorm`, `review`, `compound`).
- **Settled decisions** carry from brainstorm, spec or conversation into plans,
  shells and work as `(session-settled: <class> — chosen over <alt>: <reason>)`
  entries. `/flow:plan --non-interactive` returns `settled-decision-invalidated`
  and writes no plan when research shows one cannot work. The protocol is
  `references/flow-plan/settled-decisions.md`.
- **`/plan:*`** — lifecycle operations on existing plan artifacts.
  `/plan:status` (read-only dashboard) and `/plan:complete` (archival with Gate
  A + Gate C) are not general workflows; they operate specifically on the corpus
  of `plans/*.md` files. Future authors adding plan-related lifecycle commands
  should put them under `/plan:*`.

The PR-diff-scoped validator `scripts/validate-plans.js` (root-level) enforces
no-stray-checkbox on archived files in PR diffs. It is wired as a 6th matrix
target in `.github/workflows/validate-schemas.yml` (sibling to the
marketplace/plugins/contracts/examples/solutions targets), not inside
`validate:schemas` itself. The error code is `ERROR-PLAN-001` (catalog:
`packages/domain/src/validation/errorCatalog.ts`, category
`ErrorCategory.PLAN_LIFECYCLE`).

## Testing

`bats tests/` from the plugin directory (`compound-apply`, `compound-session-start-hook`,
`compound-staging`, `compound-stop-hook`, `context-observer`,
`credential-status`, `delegation-preview`, `handoff`, `jev-category-eval`, `jev-prefilter`,
`plan-commands`, `plan-status-parity`, `plan-gate-tier`, `plugin-identity`,
`plugin-list-json`, `setup-all-installed-plugins`, `setup-all-stack-tooling`,
`stack-provider-root`, `pre-compact-hook`, `quote-ground`, `repo-profile`,
`setup-all-ruvector-probe`, `statusline-refresh`, `statusline-template`,
`validate-fs`, `codex-target-state`, `plugin-root-guard`,
`research-helper-lookup`, `review-report-only`, `rule-pack-context`,
`session-review-layers`, `settled-decisions`, `web-app-signals`) plus
`skills/git-worktree/tests/`
(`worktree-manager.bats`, `worktree-restack.bats` with stub `gt` / `gh` / `git`
shims under `tests/mocks/`). Manifest hook budgets: Stop 5s, SessionStart 3s,
PreCompact 3s (`catalog/plugins/yellow-core.json`).

## Known Limitations

- **Per-worktree staging.** Each git worktree has its own
  `~/.claude/projects/<slug>/compound-staging/` directory (derived from
  `git rev-parse --show-toplevel`) and promotes to its own `docs/solutions/`.
  Concurrent worktree sessions on the same project do not share pending entries.
- **PII residue window.** Raw transcript tails (post-secret-redaction) sit in
  `pending/` until drained. The SessionStart hook's reaper deletes pending
  entries older than 7 days as a PII safety net. Treat
  `~/.claude/projects/<slug>/compound-staging/` as sensitive — do not relocate
  to a tracked directory; the recommended `.gitignore` entry is
  `compound-staging/`.
- **One pending entry per session, newest wins.** Two captures of one session
  can overlap. `capture-marks/<session>` records the transcript size of the
  newest published capture, and a capture that read a smaller transcript does
  not publish. A capture that cannot take the per-session lock within five
  seconds also skips publishing. Stop renames its entry and mark from
  `.publish.<pid>/` inside the lock. Moving a stale lock away invalidates
  those source paths. Keep the lock and destination on the same filesystem.
  Node.js `renameSync` fails across mounts without publishing a partial copy.
  Save `CS_LOCK_ID` when taking a lock and pass it to
  `cs_lock_drop`. A missing or empty ID fails closed. The marks share the
  7-day TTL.
- **A failed dialogue filter stages nothing.** The Stop capture keeps only
  `user` and `assistant` records, filtered by jq. If that pipeline fails (a
  broken jq or a read error; malformed lines alone do not fail it), the capture
  stages nothing rather than an unfiltered tail, which would carry attachment
  records such as the prompt snapshot and memory files. That capture is lost; a
  later Stop in the session may recover the dialogue, within the usual
  100-record and byte caps.
- **Async via disowned subshells only.** The plugin manifest does NOT use an
  `async: true` hook schema field (Claude Code's remote validator rejects it —
  confirmed via deepen-plan validation). Non-blocking behavior comes entirely
  from the disowned-subshell pattern in `hooks/scripts/stop.sh` and
  `hooks/scripts/session-start.sh`.
- **PreCompact hook is the odd one out.** `hooks/scripts/pre-compact.sh` prints
  plain text, not `{"continue": true}`: Claude Code appends a PreCompact hook's
  stdout to the **main-session** compaction prompt on exit 0 (exit 2 blocks
  compaction). Subagent compactons (`agentContext` set) discard that stdout. It
  carries the compaction-preservation instruction (plan
  path + unchecked tasks, modified files, user decisions verbatim, open
  questions, last failing command, in-flight branch/PR names — every item
  secret-redacted then fenced as untrusted-content). Synchronous, no jq, well
  under its 3s timeout. Hook events live in `catalog/plugins/yellow-core.json`
  and are regenerated into `plugin.json` by `pnpm generate:manifests`. Tests:
  `tests/pre-compact-hook.bats`.
- **MEMORY.md migration is manual.** Plugin install does not partition an
  existing MEMORY.md into `## CORE_RULES`/`## USER_PREFERENCES`/
  `## KNOWN_PROJECTS`/`## Session Notes` automatically. `staging-promoter`
  creates the `## Session Notes` section at end-of-file if absent; partition
  migration is recommended manual work (see the contract block at the top of
  MEMORY.md for the canonical structure).
- **Uninstall does not reap staging dirs.** Removing yellow-core does NOT delete
  `~/.claude/projects/<slug>/compound-staging/` or any pending/processing
  entries. Manually `rm -rf` the staging dir to reclaim disk; the directory is
  inert without the hooks installed.

## Codex compatibility expansion

The shared worktree-inventory skill provides a bounded read-only workflow.
Installed Codex acceptance and exact support are recorded in the canonical
[Codex distribution](../../docs/codex-distribution.md) table. Other commands,
agents and hooks retain their existing host contracts.
