# yellow-core

Dev toolkit with review agents, research agents, and workflow commands for
TypeScript, Python, Rust, and Go.

## Install

```
/plugin marketplace add KingInYellows/yellow-plugins
/plugin install yellow-core@yellow-plugins
```

Codex exposes only `agent-native-architecture`, `agent-native-audit`,
`delegation-preview`, `plan-status`, and `worktree-inventory`. Its generated
manifest sets `commands: []` to prevent extra
skills from Claude command wrappers. See
[Codex distribution](../../docs/codex-distribution.md).

## Prerequisites

- Git
- `jq` and Node.js on the hook `PATH`, for the Stop hook that stages session
  learnings. Without either one the hook prints a warning and stages nothing.
- Stack provider: GitHub-native stacks (`github-workflow`) are recommended. Graphite (`gt`) stays supported for stacks already submitted with it. This repository plans to finish moving off Graphite by 2026-12-28; see [the migration guide](../../docs/stacked-prs-native-migration.md)
- For the GitHub stacked-PR provider: an authenticated `gh`, the official `github/gh-stack` extension at 0.3.0 or newer, and git 2.36 or newer. `/stack:status` and `/setup:all` report an older gh-stack or git as not ready, and a gh-stack with no version or a git whose version cannot be read as unknown.
- github-workflow plugin (optional): under `READY_GITHUB`, stack operations run its `lib/github-stack-runtime.js` through this plugin's `lib/run-github-stack-runtime.js`, which finds it in a source checkout or the active installed version (the newest cached one when that is unknown). Without it they report `RUNTIME_NOT_FOUND` and tell you to install it or run `/stack:select`.

## Preview a local delegation

Use `yellow-core:delegation-preview` in Claude Code or Codex. For example,
ask “Preview a handoff to Codex to investigate the missing last row. Leave
the exporter alone.” Or ask “Preview a delegation to implement the parser
fix in plans/rows.md.” An unnamed task gets a fresh recipient choice, even
if only one CLI is present. A missing recipient leaves the brief intact.

To try both examples from this plugin directory, use Python 3.9+ on a POSIX
host. Neither requires Linear, Git, credentials or an installed delegate.

```bash
cd tests/fixtures/delegation-preview
python3 -I -B ../../../lib/delegation-preview.py < chat.json
python3 -I -B ../../../lib/delegation-preview.py < plan.json
```

Add `--json` for the [coding brief contract](references/coding-brief.md).
Only the selected material belongs in the preview. Keep secrets out. The
helper checks for local executables without running them. It creates no
branch, worktree, ticket or job.

## Commands

| Command                 | Description                                                        |
| ----------------------- | ------------------------------------------------------------------ |
| `/flow:brainstorm` | Explore requirements through dialogue and research before planning |
| `/flow:spec`       | Draft a requirements spec (stable `R1..Rn` IDs + design) to `plans/specs/<slug>.md` via guided dialogue; entry point for multi-subsystem projects |
| `/flow:decompose`  | Break a spec into dependency-ordered shell files in `plans/shells/` with a blocking R-id coverage gate; single-shell specs bail out to `/flow:plan` |
| `/flow:pick-next-shell` | Pick the lowest-numbered shell whose `depends_on` are archived in `plans/complete/`, expand it, and halt for a fresh `/flow:work` session; reports cycles and the terminal state |
| `/flow:expand-shell` | Expand one shell into a concrete `- [ ]` checkbox plan in `plans/`, verifying `Consumes` against the live codebase and deleting the shell only after approval |
| `/flow:plan`       | Transform feature descriptions into structured plans; carries settled decisions forward and stops when research invalidates one; stack decomposition uses `gt-stack-plan` on `READY_GRAPHITE` with tooling confirmed and `stack-decompose` otherwise |
| `/flow:work`       | Execute work plans systematically; resumes a partly done plan, with or without Graphite (stack-mode resume needs a ready provider). Ticked items: one whose branch was deleted is skipped automatically once its PR is verified merged, otherwise it asks whether to re-execute or skip it. Unticked items: one whose open PR matches its branch, base and tip is skipped; a merged PR whose branch was deleted and whose head this checkout built asks whether to mark it done or rebuild it; a branch with no PR stops reconciliation; an item with no branch and no PR is built; a mismatched or unreadable PR stops reconciliation. When a local reviewer failed or a finding was knowingly left open, it shows the change and, once you agree, writes a `## Review notes` section into the submitted PR's description, replacing only a [marked section](#earlier-review-notes) and keeping the rest |
| `/flow:review`     | Session-level review of plan adherence, cross-PR coherence, and scope drift. Asks before it fixes, tests or pushes P1 findings, and always writes a report when there are P1 or P2 findings |
| `/flow:compound`   | Document a recently solved problem to compound knowledge. Shows the complete draft and its paths, and writes only after you choose Save. Pass `--in-pr` while on a feature branch with an open PR to draft the doc + MEMORY.md line from the PR body and commits (the default pattern in CONTRIBUTING.md "Solution Docs") |
| `/compound:review-staged` | Manually drain the background-compounding staging ledger (M3-gated) |
| `/plan:status`          | Read-only dashboard of `plans/` (open) and `plans/complete/` (archived) with per-file checkbox progress |
| `/plan:complete`        | Archive a completed plan with two safety gates: Gate A scans for unchecked task boxes; Gate C verifies merged-PR evidence in three tiers — file-provenance (commit-to-PR lookup, with a commit-subject fallback for Graphite merge-queue PRs that stay closed; see `lib/plan-gate-provenance.sh`) first, then a strict slug match, then a loose token-coverage fallback |
| `/stack:status`         | Report which stacked-PR provider is active and classify the state as `UNSELECTED`, `READY_GRAPHITE`, `READY_GITHUB`, `CONFLICT`, `CONFIG_MISMATCH`, `MANAGED_CONFLICT`, or `PARTIAL_TOOLING` (read-only) |
| `/stack:select`         | Select the active stacked-PR provider (`graphite` or `github`) at `user`/`project`/`local` scope — shows the exact `claude plugin` commands first, refuses managed-scope conflicts, never edits settings JSON, never falls back |
| `/statusline:setup`     | Generate and install an adaptive statusline for plugins; `observer` enables, refreshes or disables the opt-in context observer |
| `/setup:all`            | Check installed plugins, run the setups you choose, then refresh readiness. Recommendations, unknown status, inactive providers and stale cache entries stay out of the setup menu. The yellow-goal row requires goal-gen 0.5.0 |
| `/setup:claude-web`     | Prepare cloud session bootstrap files. Add `--github-actions` to review an optional inactive example. |
| `/worktree:cleanup`     | Scan git worktrees, classify by state, and remove stale worktrees with safeguards |
| `/worktree:restack` | Restack branches in separate worktrees; restore after; pause with `--continue` / `--abort` |

### Earlier review notes

After a review, `/flow:work` previews the change to the PR description and asks
before updating or clearing its marked notes. If a Review notes heading has
no markers and there are no marked notes, the preview stops. This includes
`## Review notes` and a heading underlined with dashes, even inside a list
item. Quoted and fenced examples remain untouched. Capitalization, extra
spaces and tabs between the words do not affect the warning.
Earlier versions used that heading without
identifying where the notes ended. The text below it may be yours.
If a marked block and an unmarked heading coexist, the helper warns that
the unmarked section will remain. Check it for stale notes before approving.
An unchanged preview needs no approval, so the command may omit this warning.
Clearing the managed block leaves that heading on its own, so later updates
will stop until you rename or mark it. If clearing stops, the existing text
remains on the PR.

The preview displays CR, CRLF and LF as line breaks. If the only difference
is the line endings in the marked notes, the preview says so. Approving that
update changes those line endings to LF.

Use ordinary spaces or tabs around table delimiters. If the preview asks
for a blank line before a list, separate it from the preceding table or
paragraph so the preview can tell which lines belong to a code example.

To keep your own section, rename the heading. To let a later run manage the
old notes, put these markers on separate lines with no indentation or
trailing spaces. Enclose just the heading and its notes. Leave any footer
outside. Close any unfinished code fence or HTML comment before retrying.

```md
<!-- flow:work review notes: start -->
## Review notes

Existing notes
<!-- flow:work review notes: end -->
```

The update requires the same open PR, URL, branch, reviewed commit and
description at the final check. A change requires a fresh preview. The edit
uses the verified PR URL even if the default repository changes after the check.

### Cloud setup

`/setup:claude-web` checks cloud bootstrap files, including
`.claude/settings.json` and `scripts/install_pkgs.sh`. It needs no Actions
workflow, API key or CI subscription token.

`/setup:claude-web --github-actions` also offers to preview a manual README
check. The example checks out only `README.md` and passes its text to the
model with tools disabled. A missing README gets a fixed summary without a
model call. The job rejects symlinks, non-regular files, invalid UTF-8, NUL
bytes and files over 16 KiB. The summary uses fixed labels to report whether
installation and usage guidance are present.

Setup skips repositories without a workflows directory, text references to the
Claude Action (including comments), occupied `claude.yml` or `claude.yaml` paths and existing examples.
Setup skips a workflow it cannot safely inspect, including files over 1 MiB.
Changing the worktree, example or authentication choice requires a fresh preview.
Saving the preview creates only `.github/claude.yml.example` outside workflow
discovery. Re-running preserves it. Setup never changes an installed workflow,
creates secrets or starts a run.

The [Claude Code Action](https://code.claude.com/docs/en/github-actions#manual-setup)
accepts a subscription token or a metered API key. The example uses its own
secret names. Subscription mode passes `CLAUDE_MANUAL_OAUTH_TOKEN` to
`claude_code_oauth_token`. API mode passes `CLAUDE_MANUAL_API_KEY` to
`anthropic_api_key`. OAuth alone cannot establish included usage. Check
[usage credits](https://code.claude.com/docs/en/costs#add-usage-credits-to-your-subscription),
plan limits and runner charges separately. Turn and budget caps limit a run
but cannot guarantee zero cost.

Leave the example inactive unless an owner approves the following steps.

GitHub Actions run logs can include the entire README in the resolved prompt.
Before enabling the example, verify that everyone with log access may read it.
The job uses a fresh Claude configuration directory for each run.

1. Review the pins, permissions, costs and trusted default branch. Protect that
   branch and restrict the `claude-manual` environment to it with required
   reviewers and self-review disabled. If those protections are unavailable,
   leave the example inactive.
2. Store only the chosen secret in that environment. Avoid same-named repository
   or organization secrets. Use a clean, isolated Linux runner with Git,
   Bash and Python 3 and without ambient credentials. Never expose the token
   to untrusted CI or a PR checkout.
3. Set the repository variable `CLAUDE_MANUAL_RUNNER` to the approved runner
   label. After reviewing the file, move it to `.github/workflows/claude.yml`
   on the default branch and set `CLAUDE_MANUAL_ENABLED` to `true`.
4. Check the usage box when dispatching from the protected default branch.
   A separate reviewer must approve the environment under the rules you set
   in step 1. A missing secret fails the job before the model runs.
   Retries require a fresh dispatch with new approval. Unset
   `CLAUDE_MANUAL_ENABLED` to block future runs.

### `/flow:work` rescue after a failed edit

Undo checks that the worktree and branch still match. With a detached
HEAD, it requires the original commit even if both commits have identical
files. If a proposed edit now points to a symlink or directory, undo stops.
This includes edits the rescue never reached. Review the applied changes
before reversing any by hand.

### `/worktree:restack` recovery

`--abort` and `--continue` act only on the worktrees the run recorded: the run
worktree, the worktrees Graphite detached, and for GitHub the worktrees that
held a restacked branch at start. A rebase in any other worktree is named and
left alone. Anything the script cannot prove safe fails closed: it exits `31`,
keeps the state, names each stuck worktree with a fix line, and ends with a
`kept: <reason>` token (listed in `commands/worktree/restack.md`). `--status`
labels each recorded worktree `on branch`, `detached`, `moved`, `missing`,
`replaced`, `owner`, `rebasing`, `busy` or `unreadable`, and an unrecorded one
`not recorded`.

### Isolated local work

A host can use the [delegation worktree helper](references/delegation-worktree.md)
to preview selected unfinished files, start a detached worktree at local HEAD
and recover a patch containing only worker edits. It requires Git 2.33.0 or
newer and Python 3.9+ on POSIX with `flock`. The host controls worker execution,
access and patch application.

## Statusline

In Git Bash on Windows, Claude Code passes the plugin path to these commands.
You can't pass one yourself, so these are known limits, not settings.
`/setup:all` and `/statusline:setup` accept a drive path such as
`C:/Users/me/plugins/yellow-core`. With a trailing slash or backslash,
`/setup:all` still works and `/statusline:setup` stops without a message. The
stack provider lookup accepts only slash-prefixed paths such as
`/c/Users/me/plugins/yellow-core`.

`/statusline:setup` copies a generated `yellow-statusline.py` into your Claude
config directory. That copy does not change when yellow-core updates, so re-run
`/statusline:setup` after an upgrade to pick up template fixes. The command
previews the change before writing. Cancel leaves the script and settings
alone and ends the refresh. Run `/statusline:setup observer` separately to
change just the observer.

Choosing **Back up existing and replace** creates a new private directory
under the config directory. It contains `statusLine.json` with the full
previous entry and, if present, the old `yellow-statusline.py`. It leaves
other commands and their arguments alone. To restore, put the saved script
back if one was saved and restore just the `statusLine` entry in
`settings.json`. Keep the backup private. Both the setup dashboard and
the final installation check verify that the configured command runs the
generated script, including through the supported observer. The final
check reports failure if a different command is active or the script
has links. The previous command and custom fields stay private.

After approval, setup tests a private executable copy with sample data.
An error, timeout or blank result leaves the active script and settings
unchanged. A successful test lets setup replace the script atomically,
then update settings. If only the settings write fails, the validated
script can already be installed. Check permissions before retrying.

Statusline 1.0.1 runs `git --no-optional-locks status`, so a refresh killed by
its 2-second timeout no longer leaves a stale `.git/index.lock` that blocks your
next commit. It also keeps one git cache per working directory, so sessions in
different repositories or worktrees stop showing each other's branch. Check the
installed version with:

```bash
grep '^STATUSLINE_VERSION' "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/yellow-statusline.py"
```

## Review safeguards

If Git cannot list untracked files when a `/flow:review` fix stops, the
first successful list can include your later saves. The review reports the
new files as having uncertain origin and holds the return to the original
branch while they remain untracked. Keep those files safe and inspect them
before resuming. Do not delete them to clear the warning. A replacement at
the same path stays uncertain until the review observes the path missing.

For an SSH alias, a failed or empty `ssh -G` result can still pass the
address check for a local proxy. The probe does not use Git's
`core.sshCommand` or `GIT_SSH_COMMAND`. Verify the effective destination
before approving any fix or push. When unsure, use a report-only review.

## Agents

### Review (10)

| Agent                              | Description                                                                                |
| ---------------------------------- | ------------------------------------------------------------------------------------------ |
| `code-simplicity-reviewer`         | YAGNI enforcement, simplification                                                          |
| `security-sentinel`                | Security audit, OWASP, secrets scanning                                                    |
| `security-reviewer`                | Review-time exploitable security vulnerabilities (companion to `security-sentinel`)        |
| `security-lens`                    | Plan-level security architect for planning documents and architecture proposals            |
| `performance-oracle`               | Bottlenecks, algorithmic complexity, scalability                                           |
| `performance-reviewer`             | Review-time runtime performance with anchored confidence rubric (companion to `performance-oracle`) |
| `architecture-strategist`          | Architectural compliance, design patterns                                                  |
| `polyglot-reviewer`                | Language-idiomatic review for TS/Py/Rust/Go                                                |
| `test-coverage-analyst`            | Test quality, coverage gaps, edge cases                                                    |
| `pattern-recognition-specialist`   | Anti-patterns, duplication, naming drift                                                   |

### Research (4)

| Agent                       | Description                                                                                  |
| --------------------------- | -------------------------------------------------------------------------------------------- |
| `repo-research-analyst`     | Repository structure, conventions                                                            |
| `best-practices-researcher` | External docs, community standards                                                           |
| `git-history-analyzer`      | Git archaeology, change history                                                              |
| `learnings-researcher`      | Searches `docs/solutions/` (and rule packs, from `/flow:plan`) for past learnings relevant to a PR diff or planning context |

### Workflow (8)

| Agent                    | Description                                                    |
| ------------------------ | -------------------------------------------------------------- |
| `spec-flow-analyzer`     | User flow analysis, gap identification                         |
| `brainstorm-orchestrator` | Works through a brainstorm topic with optional research and returns the next question or a draft; `/flow:brainstorm` asks and saves |
| `knowledge-compounder`   | Draft solution docs and MEMORY.md entries for solved problems; drafts only learnings that pass the durable-bar counterfactual, and writes nothing. `/flow:compound` shows the draft, asks and saves it |
| `session-historian`      | Cross-vendor session search across Claude Code (local JSONL), Devin (REST API via MCP), and Codex (local directory-per-session); BM25 + optional ruvector cosine + recency fused via Reciprocal Rank Fusion; secret redaction (AWS keys, GitHub tokens, API keys, JWTs, PEM blocks) before excerpts are returned |
| `staging-reviewer`       | Drain orchestrator for the background-compounding pipeline; spawned by the SessionStart hook's `claude -p` drain subshell |
| `learning-extractor`     | One extraction task for `knowledge-compounder`, with only Read, Grep and Glob |
| `staging-scorer`         | Haiku-backed rubric scorer for one transcript excerpt; structured JSON output with hardened prompt covering injection-attempt detection |
| `staging-promoter`       | Non-interactive writer that creates `docs/solutions/<category>/<slug>.md` and appends to MEMORY.md `## Session Notes` only (frontmatter `disallowedTools: [AskUserQuestion]` is load-bearing, enforced by RULE 14 in `scripts/validate-agent-authoring.js`) |

During normal extraction the compounder calls the Category Classifier on
Haiku at medium effort. It uses the repair to choose the solution's folder.
For example, a test that catches a parsing bug points to `logic-errors`.
Repairing a test harness that could not run points to `build-errors`. The
classifier favors a short filename and honors a valid target category
supplied during consolidation.

## Skills

| Skill                 | Description                                                                                                                                                       |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `agent-native-architecture` | Reference for five agent-native architecture principles: action parity, context parity, shared workspace, primitives over workflows, dynamic context injection (applied by `yellow-review:review:agent-native-reviewer`)                                            |
| `agent-native-audit`        | Step-by-step audit checklist for evaluating an existing codebase against agent-native principles — capability mapping, noun test, anti-pattern catalog                                                                                                              |
| `brainstorming`       | Reference guide for iterative brainstorm dialogues — question techniques, YAGNI, approach exploration, and research escalation                                    |
| `compound-lifecycle`  | Audit, refresh, and consolidate `docs/solutions/` with composite-scored staleness detection, BM25+cosine overlap clustering, and archive superseded entries; checks each `retire_when` condition read-only and never auto-applies a met one |
| `create-agent-skills` | Guidance for creating skills and agents: current-Claude-model body style, security-fencing for untrusted input, reviewer/scanner confidence-scored findings vs task-specific output for other archetypes, W1.5b `disallowedTools` on memory-backed read-only agents |
| `debugging`           | Systematic root-cause debugging with causal-chain gate, prediction-for-uncertain-links hypotheses, three-failed-attempts smart escalation, and conditional defense-in-depth |
| `delegation-preview` | Preview a coding brief and choose the local recipient and mode without launching a worker |
| `git-worktree`        | Git worktree management for parallel development                                                                                                                  |
| `ideation`            | Generate 3 grounded approaches via the Toulmin warrant contract and MIDAS filtering, then hand the winner to `/flow:brainstorm`                                   |
| `local-config`        | Defines the `yellow-plugins.local.md` per-project config file schema — per-project overrides for review pipeline behavior, reviewer set narrowing, depth controls, and focus-area filtering |
| `mcp-health-probe`    | Canonical MCP server health classification (OFFLINE / DEGRADED / HEALTHY plus PRESENT (untested) refinement) for `/<plugin>:status` commands                      |
| `mcp-integration-patterns` | Shared patterns for ruvector recall/remember and morph discovery integration — its protocol constants are a RULE 16-linted replica of yellow-ruvector's canonical `memory-query` skill |
| `memory-recall-pattern` | Recall-Before-Act pattern for ruvector — query past learnings via `hooks_recall` at workflow start                                                              |
| `memory-remember-pattern` | Tiered-Remember-After-Act pattern for ruvector — record learnings via `hooks_remember` at workflow completion with Auto/Prompted/Skip signal-strength tiers   |
| `morph-discovery-pattern` | Morph discovery + fallback pattern — discover `edit_file` and `warpgrep` at runtime via ToolSearch, fall back to Edit/Grep when yellow-morph is missing       |
| `multi-host-fleet`    | Multi-host plugin credential and config reference — canonical shell env var names for every credential-bearing plugin (new workstation, CI/devcontainer, fleet replication, secrets manager) |
| `optimize`            | Metric-driven optimization with parallel candidate variants and an LLM-as-judge analytic rubric (per-criterion 1-5 scoring + two-run order-swap + style-bias self-check); optional `/flow:compound` hand-off saves the winner as a solution doc after approval |
| `plan-status`         | Canonical read-only dashboard of `plans/` (open) and `plans/complete/` (archived) with per-file checkbox progress; the `/plan:status` command is a thin wrapper over this skill |
| `security-fencing`    | Canonical prompt-injection hardening block for agents that analyze untrusted content (source code, CI logs, workflow files) — single source of truth for the inlined `CRITICAL SECURITY RULES` block |
| `session-handoff`     | Write a measured, secret-redacted handoff note at `plans/handoff/<date>-<slug>.md` (identity, HEAD, dirty fingerprint, `context_at_capture` from the opt-in context observer) and resume only from an explicitly named note after a read-only preflight |
| `session-history`     | Cross-vendor session-history user surface — dispatches the `session-historian` agent against Claude Code + Devin + Codex backends with availability detection and graceful degradation per backend |
| `stack-decompose` | Provider-neutral stack decomposition for `/flow:plan`: writes a plan's `## Stack Decomposition` section (no branches, no provider command) unless Graphite is active with its tooling confirmed |
| `stack-decomposition-format` | Canonical format contract for a plan's `## Stack Decomposition` and `## Stack Progress` sections, shared by `stack-decompose`, gt-workflow's `gt-stack-plan` and `/flow:work` |
| `stack-provider-guard` | Enforces the stacked-PR provider invariants before any provider-changing action — exactly one enabled, managed scopes fail closed, no direct settings-JSON edits, no silent fallback |
| `stack-provider-router` | Resolves which stacked-PR provider is active from `stack-provider-state.js` (`CLAUDE_PLUGIN_ROOT`, then the first enabled `installPath` with the library for this repository; never the open repository's tree) and routes provider-specific work to it; a failed plugin list is UNKNOWN before any library runs, and any other non-READY state stops rather than guessing |
| `worktree-inventory` | Read-only list of Git worktrees with branch, detached, lock and prune status, for inspecting worktree locations or diagnosing isolation |

## Checking a submit message by hand

Use `lib/flow-work-submit-check.js` to check a draft before a manual commit
or an existing commit before a manual submission. It reads the current Git
checkout. It never commits or submits. Neither `/flow:work` nor the provider
skills run it automatically.

Run from the intended working tree with `core` pointing to the yellow-core
plugin directory. Record the exact branch, trunk and full lowercase commit
ID when you review the work. In the draft example, `before` holds that ID.
For the committed example, `approved` holds the full ID of the commit you
intend to submit. A new commit or amend needs its own review and ID.
Reusing the latest HEAD without checking it defeats the comparison.
Choose a branch whose name differs from trunk by more than letter case.

```sh
node "$core/lib/flow-work-submit-check.js" draft --tip "$before" --trunk main \
  --linear-line feat/ENG-123-login closes ENG-123 < message.txt
```

Draft mode checks the input before Git cleans up the message. For example,
with `commit.cleanup=strip` and `core.commentChar=C`, Git can remove the
`Closes` line and keep the step trailers. If cleanup or a hook may change
the message, review the saved commit and run `committed` with its approved
tip and the same decision before submitting.

```sh
node "$core/lib/flow-work-submit-check.js" committed --tip "$approved" --trunk main \
  --linear-line feat/ENG-123-login none
```

The examples show different decisions. Supply the decision you actually
made in either mode. `part-of ENG-123` requires `Part of ENG-123` and
`closes ENG-123` requires `Closes ENG-123`. Use `none` without an ID to
require no directive, even on a branch named for an issue. IDs match
`^[A-Z]{2,7}-[0-9]{1,6}$`. Other link phrases such as `Fixes ENG-123`
or `Refs ENG-123` cause a stop in every mode, even in examples, across
line breaks or with emphasis around individual words. The check looks
for issue IDs and destinations in common inline tags, Markdown links
and references, including links whose label has no ID. For example,
a malformed destination in `[ticket](see notes)` can still link to
an issue through a separate `[ticket]:` definition. The same can happen
if a list or heading interrupts a link title or reference label. Keep
each link in a single paragraph.

Separate the subject from the body with a blank line. A required link
occupies the last body line and may directly follow prose. Close code
fences and HTML examples first, including `<code>` and `<pre>` elements
that start after prose or span several lines. In prose, a closing tag
shown inside a code span, link title or image description leaves the
example open. A quoted attribute can also contain a literal closing tag,
even in a `<div>` or `<details>` block. A blank line can interrupt a wrapped attribute.
Use a fenced example to keep the directive visible. In raw HTML, close
comments on the same line. Use only spaces or tabs after a closing
fence. Leave Git's scissors marker out of the message because it can hide
later trailers. Only a separate paragraph of
`Flow-Work-Step: plans/example.md#1`, `Co-authored-by:` or `Signed-off-by:`
trailers may follow.

Use a shell without inherited Git command-line overrides. The checker
stops on runtime configuration from `GIT_CONFIG_COUNT` or
`GIT_CONFIG_PARAMETERS`. It also refuses `GIT_OBJECT_DIRECTORY` and
`GIT_ALTERNATE_OBJECT_DIRECTORIES` because they can change which objects
Git can read.

The check reads one UTF-8 message. A commit declaring another encoding
stops the check because Git can display different text from the stored
bytes. Review earlier commits separately before submitting a range.
Choosing `none` checks for directives in that message.
Linear can still link a PR by its branch name or title. A bare ID in
prose is allowed. Relation and suppression instructions such as
`Relates to ENG-123` and `Skip ENG-123` also cause a stop.

The checker treats an issue-like token after a linking word as a possible
directive. For example, `fix: utf-8 decoding` stops with `linear-line`.
Use a descriptive verb such as `fix: handle UTF-8 decoding`.

An `OK` result exits 0 for the snapshot checked. `STOP` exits 1 for a
mismatch or unreadable evidence. A local trunk that points through symbolic
refs to the approved branch also stops the check. A replacement ref for the approved
tip returns `STOP` with `replaced-tip` because the provider may see a different
message. Check the repository before proceeding.

Draft mode needs a redirected file or a pipe closed after the draft.
It returns `STOP` when Node detects a terminal on standard input.
An open pipe or a terminal presented as a pipe can wait indefinitely.
`ERROR` exits 2 for invalid arguments.
Keep the checkout stable through the next operation. This check neither
locks the branch nor establishes that every expected trailer was copied.
See the [message and Git checks](https://github.com/KingInYellows/yellow-plugins/blob/main/docs/solutions/logic-errors/submit-message-and-tip.md)
for exact limits.

## Prompt cache TTL

No yellow-core agent sets `experimental.cacheTtl`. `learnings-researcher` was
considered and left at the default. `/review:pr`, `/flow:plan`,
`/flow:brainstorm`, and `/docs:review` dispatch it once per invocation, so a
`1h` write (about 2x base input versus 1.25x for `5m`) would not pay back
on those paths. `/review:all` is different: Step 4 runs the full pipeline
per PR and dispatches `learnings-researcher` once per PR, which can pay
back when reviews are more than five minutes apart. The field still stays
off because the common path is a single `/review:pr`, and the 2x write tax
on that path is not worth the `/review:all` batch case. See yellow-review's
README for the personas that do carry the field.

## Hooks

Three hooks run automatically once the plugin is enabled:

- **SessionStart** — dispatches the background drain of the compound-staging
  queue, except while a yellow-review `/review:resolve` or sweep runs in the
  same checkout (the drain's files would trip its ignored-file stop). The drain runs on Haiku; set `COMPOUND_DRAIN_MODEL` to `sonnet`,
  `opus`, or a full `claude-<id>` to change it. Any other value is logged and
  ignored (the drain stays on Haiku). Each drain is capped at 3.00 USD of
  API-equivalent cost (`COMPOUND_DRAIN_MAX_BUDGET_USD` changes the cap). Each
  drain writes a log, with a `drain cost_usd=` line, to
  `~/.claude/projects/<slug>/compound-staging/drain-logs/`. A log line
  `WARNING drain left all <n> dispatched entries` means the drain never
  handed the queue to `staging-reviewer`. Those entries are retried but
  reaped after 7 days, so set `COMPOUND_DRAIN_MODEL=sonnet` if the warning
  repeats.
- **Stop** — captures the last user and assistant records of the session
  transcript into that queue, skipping a session with none. If a newer
  capture takes over a stale lock, the old capture can no longer replace
  the newer entry or release its lock. Keep `capture-marks/` and `pending/`
  on one filesystem. Stop uses Node.js to rename each file and skips the
  write if Node.js is unavailable or the rename would cross a mount. With
  `COMPOUND_JEV_PREFILTER=shadow` and `TYPESAFE_API_KEY` set, it also asks
  TypeSafe's Jev model whether the session looks worth keeping and logs the
  latest answer per session under `jev-shadow/` without changing what is queued. This sends
  redacted session text to TypeSafe, so it is off unless both are set.
- **PreCompact** — appends a compaction-preservation instruction to the
  **main-session** compaction prompt so summaries keep the active plan,
  modified files, and your decisions verbatim. Subagent compactons discard
  hook stdout (`agentContext` is set) and are not covered.

See `plugins/yellow-core/CLAUDE.md` for each hook's contract and time budget.

## MCP Servers

yellow-core does not bundle any MCP servers. Agents that benefit from
external library documentation (`best-practices-researcher`) detect
user-level Context7 (`mcp__context7__*`) at runtime via ToolSearch and fall
back to `WebSearch` when it is absent. Install Context7 at user level if
you want richer library docs:

```sh
# At user level (recommended) — single OAuth, no plugin-namespace conflict:
/plugin install context7@upstash
```

`best-practices-researcher` can also reuse yellow-research's Context7 cache.
Before reading or writing, it checks both the repository root and the session
directory when Claude identifies a nested project. Scoped entries apply only
to their own directory. An unknown Git root gives a cache miss. If either
query reports an install path, both must identify the same installation. A disable, unknown
scope, conflicting path or unavailable status gives a cache miss. This
includes a session-only install when the child CLI omits
`yellow-research@inline` or its matching install path. The usual documentation lookup can still make a
network request. Each status query has a 10-second limit; set
`RESEARCH_HELPER_LIST_TIMEOUT` to 1 to 9999 whole seconds to change that.
Without `perl`, only the CLI process itself is sure to be killed, so a child it
leaves running can hold the lookup open longer. Older
yellow-research versions that keep the cache helpers in `bin/` also work.

## Resuming a plan

If a task commit landed on the working branch before its plan checkbox was
ticked, `/flow:work` uses Git's `Flow-Work-Step: plans/example.md#1` trailer to
repair that box. For single-branch Graphite work it repeats the check before
`smart-submit` can replace the last commit message. A failed check or write
stops that submit unless you already chose to continue after the same error.

The reader checks original commits even when a local Git replacement ref
changes how the history looks. Only the stored `Flow-Work-Step` key counts.
For example, configuring `fws` as an alias cannot turn an `fws:` line into
evidence of a completed task. The reader preserves Git's comment marker and
configured trailer names. A retained comment or prose beside a recognized
`Refs:` trailer can still leave a valid step in the trailer block. The
reader leaves your Git settings unchanged.

The reader accepts the usual colon and configured Git trailer separators.
If a separator splits any capitalization of the key, the reader converts
legacy delimiters in memory and lets Git parse each matching message.
This includes attributions in the same block as the steps. A custom
separator used only in another checkout may still be unreadable here.

The reader tries main or master only when `origin/HEAD` is absent. If
`origin/HEAD` points to a deleted branch, verify the new default before
refreshing the pointer or passing a qualified `--base` for a manual check.
A fetched base can be ahead of the single local Graphite trunk if it
contains all that trunk's commits. Conflicting histories, multiple trunks
or unreadable metadata stop the check before it reports any steps.
Verify the intended trunk before continuing. To inspect the range manually,
use `committed-steps --plan plans/example.md --base refs/heads/develop`.
This read-only check leaves the plan unchanged.

For stack items the reader asks `gh` for the repository URL and uses its host
for the PR lookup. When the same repository name exists on two hosts, use
`stack-item --repo git.example.org/owner/repo` with the branch and base.
A bare `owner/repo` uses the CLI's default host. An incomplete list, a
different host, repository or branch, or a local tip change stops
reconciliation. For a deleted branch, supply `--trunk` to confirm that
its PR landed there. A merge into the planned parent alone cannot verify
that. The command leaves an unverified item's checkbox alone.

## Quote grounding

`lib/quote-ground.sh` grounds a single-line quote inside a cited window.
Run it with bash 4.4 or newer (`batch` also needs jq and iconv). Do not
source it, and it is not a dual-shell library. yellow-council's `/council`
calls `quote-ground.sh batch` for its Tier 1 evidence check and declares
yellow-core `>=2.8.0` as a dependency.

```bash
printf '%s' "$quote" | bash lib/quote-ground.sh check <file> <line> [radius]
bash lib/quote-ground.sh batch < findings.jsonl
```

- **Window.** A quote is grounded when, after per-line secret redaction,
  `[REDACTED:<type>]` canonicalization and whitespace normalization (tabs to
  spaces, CR dropped, spaces squeezed and trimmed), it is a substring of a
  normalized line in `[line - radius, line + radius]`. `check` defaults the
  radius to 3; `batch` always uses 3. Paths resolve against the repository
  root and go through `validate_file_path` before any read.
- **Too short.** A quote with fewer than 8 characters outside `[REDACTED]`
  placeholders is `too-short` and never grounds. A placeholder matches whatever
  secret the line held, so a quote can ground even when the text it hid differs
  from the source.
- **`check`.** The quote is stdin only. It prints the matched line number and
  exits 0, exits 1 for `ungrounded`, `too-short` or `unsafe-path`, and exits 2
  for usage, an invalid line or radius, a missing or unreadable target file, a
  redaction failure, or a missing helper library. It validates its arguments
  before it reads stdin.
- **`batch`.** Input is JSONL, one object per line with `id` (string or
  number), `file`, `line` (number or string) and `quote`. Output is one object
  per input row, in input order: `{"id", "result", "matched_line"}`. `result`
  is `grounded`, `ungrounded`, `too-short` or `unsafe-path`; `matched_line` is
  a number only for `grounded` and `null` otherwise. A numeric id stays a
  number. An integer id outside ±2^53 is not usable. A missing file is
  `ungrounded` and is never opened; an unsafe path is never read. A row with a
  usable id but a wrong-typed field is `ungrounded` and does not affect its
  siblings. `batch` exits 2 with no result rows when jq or iconv is missing, a
  line is not JSON, a row has no usable id (including an integer outside
  ±2^53), a cited file cannot be read, or redaction fails.
- **No temp files.** Unredacted source lines and quotes stay in process memory
  and pipes.

## Jev category eval (offline)

`lib/jev-category-eval.py` measures whether TypeSafe's Jev picks the same
`docs/solutions/` folder a doc already lives in, using the frozen criteria in
`lib/jev-category-criteria.json`. It is a manual tool (Python 3.9+, stdlib
only); nothing runs it automatically and it changes no staging behaviour.

```bash
python3 lib/jev-category-eval.py run --repo . --dry-run          # count, send nothing
TYPESAFE_API_KEY=... python3 lib/jev-category-eval.py run --repo . --out ~/jev-eval
python3 lib/jev-category-eval.py report ~/jev-eval/results-<utc>.jsonl
```

- **`run`** sends each tracked doc's frontmatter `title`, `problem` and
  `tags` (never the body) and writes one JSONL row per doc to
  `--out/results-<utc>.jsonl`, ending with a summary record (eligible and
  written counts, `--limit`, whether it stopped early, skip counts).
  `--out` must be outside the repository. Failed requests are rows too:
  `status` is `invalid` for a well-formed answer outside the six categories
  and `error:<class>` when there was no answer (timeout, HTTP error, a body
  that is not an answer). Splits: `holdout` is every doc dated after the
  criteria's `frozen_at`; the rest are `dev` or `test` by
  `sha256(path) mod 100` (below 30 is dev). Only holdout was never used for
  tuning.
- **`report`** is offline. It prints agreement per split with a Wilson
  interval, coverage and agreement at confidence >= the fixed 0.7 and 0.95
  thresholds, the most common folder-to-Jev confusions, and the
  pre-registered verdict. It refuses a results file that mixes criteria
  versions or models (requested or returned) or repeats a path (exit 2).
- **Judging.** `report` writes `disagreements.tsv` beside the results: every
  disagreement plus a fixed-seed 20% sample of agreements, with an empty
  `judgement` column. Fill it with `folder`, `jev`, `both` or `neither` and
  re-run `report`; judgements are kept across runs (or read from
  `--review FILE`). Each row carries `lesson_sha`, the sha256 of the
  frontmatter sent (from the git index; `git show :<path>` shows that
  version). A judgement is never dropped: one whose doc's folder,
  frontmatter or Jev answer has changed is kept as `kind=stale`, and one whose doc has no
  ok row as `kind=orphan`; neither counts. `report` refuses to overwrite an
  existing `disagreements.tsv` that is not a private regular file you own;
  pass it with `--review` instead. Unsampled agreements count as correct
  for both.
- **Verdict.** A paired non-inferiority test (Tango score interval, margin
  0.10, one-sided alpha 0.05) on the first 155 holdout docs by date, once
  every listed one is judged: `GO`, `NO-GO`, or `INSUFFICIENT-DATA`. There
  is no verdict for results made under another criteria file or for a
  partial run (no summary, stopped early, or `--limit`), or when `--seed`
  is not the pre-registered seed. An invalid answer
  counts as a Jev miss; a request error in that window blocks the verdict
  until a new full run answers it, since `report` reads one results file.
  Before that look the report is descriptive only, and no change ships
  without `GO`.
- **Exit codes.** 0 success; 1 no `run` request returned a usable answer,
  or `run` stopped after 5 consecutive failed requests (the results file is
  then partial); 2 usage error (missing key, no eligible docs, `--out`
  inside the repository or writable by others, a bad `--url`, a malformed
  criteria, results or review file, mixed or repeated results, an unsafe
  existing `disagreements.tsv`).
- **Changing the criteria.** Any edit to the criteria file, even a note,
  changes the sha every row records, and `report` gives no verdict across
  shas. Ship it as a new frozen version with a new `frozen_at`, which
  restarts the holdout.

## License

MIT

### Unattended review learnings

The compound-staging ledger also accepts outcome narratives from
`yellow-review` through `cs_stage_entry`. These entries share the Stop-hook
schema and the existing scoring, deduplication, and promotion flow. They
are stored under the main checkout's project slug so removing a review
worktree does not orphan its learnings. A later session in that checkout
can drain them once the count or age threshold is met; use
`/compound:review-staged` to request a manual drain.

## Codex compatibility expansion

The shared worktree-inventory skill provides a bounded read-only workflow. Installed
Codex acceptance and exact support are recorded in the canonical
[Codex distribution](../../docs/codex-distribution.md) table. Other commands,
agents and hooks retain their existing host contracts.
