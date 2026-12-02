# Feature: Haiku 5.5 model-routing policy — Phase 1

> **Status (2026-11-11, reconciled with `main` at `8d9762e`):** Implemented
> and released: #1171 (`c01968c`) and #1176 (`35d1367`). 30 of 31 tasks are
> done. 1.5.2 is the one open task: the `linear-pr-linker` write path has not
> been smoke-tested interactively against a scratch issue (CLAUDE-312). The
> plan stays in `plans/` until that run is recorded; then archive it with
> `/plan:complete`. Source:
> `docs/brainstorms/2026-10-07-haiku-5-5-model-routing-policy-brainstorm.md`.
>
> Phase 2, listed under "Follow-ups", has shipped outside this plan: the
> replay eval and its swaps (CLAUDE-163), effort on the remaining agents
> (CLAUDE-187), the leftover swaps (CLAUDE-194, #1436) and the council CLI
> wrappers, which went to Sonnet (CLAUDE-200, #1469). The verdicts are in
> `docs/research/model-routing-policy.md`. Swap candidates not yet evaluated
> are tracked in CLAUDE-319. Phase 3 has not shipped: `/review:pr` still uses
> the broad plugin-markdown reviewer triggers, and tightening them is
> CLAUDE-328 (Backlog).

## Delivery (decided 2026-10-14)

PR #1171 (`claude/project-thread-lmopn5`) was opened from a cloud session
before this plan was reconciled with it. It diverged in four places, each
resolved below with the user:

| #1171 change | Decision | Evidence |
|---|---|---|
| Drain defaults to `haiku`, silent fallback, no exit-status log | Keep `haiku`; add the rejection warning, the exit-status line and a hand-off check that warns when no dispatched entry leaves `pending/` (1.3.1), and pass one real drain (1.3.3) before merge | The drain lead makes one Task dispatch; staging-reviewer pins `sonnet` itself. The CLI sets no `--effort`, so the lead runs at Haiku 5.5's `medium` default, not `low`. Anthropic's Haiku 5.5 guide: low→medium "roughly halved early stopping" |
| `scan-verifier` sonnet → haiku/low | Revert to `sonnet`/`medium` (1.1.20) | `/semgrep:fix` Step 9 has no branch for a refused or empty verifier answer and writes `Verified: pass` into the commit. Haiku 5.5 `cyber` refusals can hit benign security work, have no server-side fallback, and usually repeat on retry |
| `test-runner` kept `inherit` (allowlisted) | Pin `sonnet`/`medium` as planned (1.1.10); drop the allowlist entry | Inherit runs up to 10 min of browsing on an Opus/Fable lead. Haiku stays a Phase 2 candidate (OSWorld 2.1: Haiku 72.4%, Sonnet 83.9%) |
| Codex agents haiku/medium without the 1.5.1 gate | `sonnet`/`medium` now; the haiku move goes to Phase 2 | `codex-reviewer` is 1,051 lines with a strict 6-key contract; the guide maps long agent prompts and strict instruction following to higher effort or Sonnet |

Split:

- **PR #1171 (corrective, before merge):** 1.1.10, 1.1.16-17, 1.1.20, 1.2.3,
  the test-runner allowlist test in 1.2.4, 1.3.1-1.3.3, 1.3.6, the AGENTS.md
  effort wording from 1.4.4, 1.4.7, 1.6.2, and this plan update.
- **Follow-up PR, stacked on #1171 via the enabled provider:** 1.0.1-1.0.3,
  1.1.18, 1.1.19, 1.2.2, the rest of 1.2.4, 1.2.5, 1.4.1-1.4.6 (except the
  AGENTS.md wording), 1.5.2, 1.5.3, and its own 1.6 pass (changesets for
  yellow-council and yellow-devin).
- **Still open:** two tasks.
  - 1.0.3, the CI run-log check. It can run only after #1171 merges, because
    claude-code-action skips runs on a PR that changes its own workflow.
  - 1.5.2, the `linear-pr-linker` write path. Rerun it interactively against
    a scratch issue and check that `save_issue` follows an accepted
    confirmation (see the note under 1.5.3).
- **Also in #1176:** the bot-review follow-ups tracked as CLAUDE-131 (GitHub
  #1172).
  - Item 1 (strict drain-model validation) landed in #1171.
  - Item 2: V3 now also warns when `model:` is omitted. No agent omits it
    today, so the count stays 0.
  - Item 3: the catalog's effort guidance, covered by 1.4.3 and 1.4.4.

## Overview

Every `model: inherit` agent runs on the lead session's model, which for this
user is Opus. 61 of 78 agents set no `effort:`. A subagent without `effort:`
inherits the session's effort, and an Opus 5.5 session defaults to `medium`,
so the three Opus reviewers the repo treats as high-effort run at medium
unless the user has raised the session level. Phase 1 fixes what is silently wrong today with changes that
need no replay eval. It pins model and effort per the four-tier policy, moves
15 of 18 `inherit` agents, pins the compound-drain and CI models, adds two
validator advisories, and corrects stale "Haiku 4.5 ignores effort" docs.

## Problem Statement

### Current Pain Points

- 18 agents use `model: inherit`. On an Opus lead, single-MCP-call wrappers
  such as `linear-issue-loader` run on Opus.
- `security-sentinel`, `performance-oracle` and `architecture-strategist` are
  `opus` with no `effort:`, so they inherit the session's effort, and an Opus
  5.5 session defaults to `medium` (code.claude.com/docs/en/sub-agents,
  /model-config).
- The SessionStart compound drain (`session-start.sh:361-371`) passes no
  `--model`, so it runs on the user's default model.
- `claude.yml` and `claude-code-review.yml` pass no model.
- Four docs say Haiku ignores effort. Haiku 5.5 supports `low`..`max`.
- Validator rule V3 covers only `scanners/` and `ci/`, and both `ci/` inherit
  agents are allowlisted, so it fires on nothing.
  `maintenance/runner-diagnostics.md` escapes it entirely.

### User Impact

The user is on Max with OAuth, first-party only. Savings show up as
usage-limit headroom, not dollars. The quality-relevant fix is explicit
`effort: high` on the Opus reviewers.

## Proposed Solution

### Key Design Decisions (user-confirmed 2026-10-07)

1. **Tiers:**
   - T1: `haiku`/`low`
   - T2: `haiku`/`medium`
   - T3: `sonnet`/`medium`–`high`
   - T4: `opus`/`high`–`xhigh`

   Every pinned `model:` gets an explicit `effort:`. Fable never appears in
   frontmatter. Haiku stays out of security review, code-writing fixers and
   synthesizers.
2. **Old clients:** document the version floor and accept degraded mode. The
   `haiku` alias resolves to Haiku 5.5 from Claude Code v2.1.293, `sonnet` from
   v2.1.284 and `opus` from v2.1.280. Older clients get Haiku 4.5, which runs
   the agent but ignores `effort:`. All hosts are the user's own; check
   `claude --version` on each.
3. **Validator:** do both now.
   - Generalize V3 to every agent subdirectory.
   - Add a new `[V5 advisory]` for a pinned `model:` without `effort:`.

   Both are warnings only, so they never change the exit code.
4. **Drain:** `--model haiku` by default (changed from `sonnet` on
   2026-10-14; see "Delivery"), overridable with `COMPOUND_DRAIN_MODEL` so a
   rollback needs no release. Validate the value against an allowlist
   pattern, and fall back to `haiku` on a bad value with a warning in
   `DRAIN_LOG`. Log every `claude -p` exit status, and log how many of the
   dispatched entries left `pending/`. A lead that answers without
   dispatching still exits 0, so only the second line shows that failure.
5. **CI:** add `claude_args: --model sonnet` to both workflows. The action's
   `model:` input is deprecated.
6. **Inherit verdicts:**
   - 15 move.
   - 3 stay `inherit` with a recorded reason: `codex-executor`,
     `claude-reviewer` and `devin-orchestrator`.

<!-- deepen-plan: external -->
> **Research:** The sub-agents frontmatter table says `effort`: "Overrides
> the session effort level. Default: inherits from session." Pinned agents
> without `effort:` therefore run at the lead's effort, not at the pinned
> model's `medium` default. The Overview's claim that the "Opus reviewers run
> at medium" holds only when the lead is at its default. If the user has
> raised Opus to `high`/`xhigh`, they already inherit that. Either way an
> explicit `effort:` makes the level deterministic. Two gotchas: a top-level
> `effortLevel` setting "doesn't count for Opus 5.5" (use
> `modelSettings.claude-opus-5-5.effortLevel`), and `maxEffortLevel` caps
> frontmatter effort. The `CLAUDE_CODE_EFFORT_LEVEL` environment variable
> also takes precedence over frontmatter `effort:`, so a user who exports it
> gets that effort on every pinned agent. Sources: https://code.claude.com/docs/en/sub-agents and
> https://code.claude.com/docs/en/model-config
<!-- /deepen-plan -->

### Trade-offs Considered

- **Long wrappers on sonnet instead of haiku:** rejected. Old clients are the
  user's own machines, so the floor is documentable.
- **Full model IDs (`claude-haiku-5-5`):** rejected. Aliases follow future
  upgrades, and an unknown full ID errors on older clients.
- **Drain on sonnet:** rejected on 2026-10-14, reversing the original
  choice. That choice assumed the lead would run at `low` effort. It runs at
  Haiku 5.5's `medium` default, and its only job is one Task dispatch to the
  sonnet-pinned staging-reviewer. A skipped dispatch is recoverable: the
  entries stay staged and the next SessionStart retries them. It is not
  free, because the 7-day reaper deletes entries that are never taken. The
  exit status can't show a skip (the lead still exits 0), so the hook
  counts the dispatched entries still in `pending/` and logs a warning when
  none were taken (1.3.1). Watch for that warning, and roll back with
  `COMPOUND_DRAIN_MODEL=sonnet`.
- **Codex agents on haiku in Phase 1:** rejected on 2026-10-14. The 1.5.1
  gate was not run, and `codex-reviewer`'s 1,051-line prompt and strict
  contract are the case Anthropic's Haiku 5.5 guide maps to higher effort or
  Sonnet. Both are Phase 2 candidates.

## Implementation Plan

### Phase 1.0: Verification tooling (do first; gates the doc wording)

- [x] 1.0.1: Write a transcript check that prints, for each subagent in a
      session, the `message.model` and effort actually used. Run the `jq`
      one-liner from the research note below over the per-agent transcripts
      at `~/.claude/projects/<slug>/<session-id>/subagents/agent-*.jsonl`,
      not the session JSONL. `/tasks` shows effort only when the definition
      sets `effort:`, so it cannot confirm inherited effort. Put the command
      in the new policy doc's "Verify" section.
- [x] 1.0.2: Run the check once on a current client (≥ v2.1.293). Spawn one
      agent per tier (T1 `linear-issue-loader`, T2 `coherence-reviewer`, T3
      `failure-analyst`, T4 `security-sentinel`) after their edits land.
      Confirm the documented behavior (brainstorm Open Question 1, answered
      by the sub-agents docs): an agent with a pinned `model:` and no
      `effort:` inherits the session's effort. Also confirm that each pinned
      `effort:` overrides it. The four tier agents all get an explicit
      `effort:` in 1.1, so they prove only the override. For the inherit
      case, also run a scratch project agent (`.claude/agents/`, not shipped,
      deleted afterwards) with `model: haiku` and no `effort:`, under two
      different session efforts. Run every case with
      `CLAUDE_CODE_EFFORT_LEVEL` unset (`env -u CLAUDE_CODE_EFFORT_LEVEL
      claude ...`), then repeat one pinned case with it exported to confirm
      it overrides frontmatter. If the transcript contradicts the docs,
      record that and word 1.4.4 to match what was observed.

      Done 2026-10-14 on Claude Code v2.1.300. Four scratch `claude -p` runs
      with project agents, `CLAUDE_CODE_EFFORT_LEVEL` unset except in run D:

      | Run | Session | Agent | Ran at |
      |---|---|---|---|
      | A | `--effort low` | haiku, no effort | low |
      | B | `--effort high` | haiku, no effort | high |
      | C | `--effort low` | sonnet, no effort | low |
      | D | `CLAUDE_CODE_EFFORT_LEVEL=medium` | haiku, `effort: low` | medium |

      - **Inheritance:** A and B confirm that a pinned agent without
        `effort:` inherits the session's effort.
      - **#91415:** in C, `modelSettings.claude-sonnet-5-5.effortLevel: high`
        did not beat the explicit session effort, which answers #91415 for
        that case.
      - **Env override:** D confirms the env var beats frontmatter.
      - **Override from past runs:** 33 earlier runs of pinned haiku/low
        agents ran at `low` under `high` sessions, which confirms the
        override.

      The four named tier agents still carry their pre-#1171 frontmatter in
      the installed plugins, so running them is 1.5.3, after release. The
      results and the Verify command are in
      `docs/research/model-routing-policy.md`.
- [x] 1.0.3: (done 2026-10-15: Claude Code Review run 38775342148 on PR
      #1197 installed Claude Code v2.1.300, and `--model sonnet` initialized
      as `claude-sonnet-5-5`.) Confirm the action's bundled CLI is
      ≥ v2.1.284, so that `sonnet` resolves to 5.5. Read the run log of the
      first CI run after 1.3.

<!-- deepen-plan: external -->
> **Research:**
> - **1.0.1:** subagent transcripts live at
>   `~/.claude/projects/<slug>/<session-id>/subagents/agent-<id>.jsonl` and
>   are marked `isSidechain: true`. The model is in `message.model` on
>   `type=="assistant"` records. A top-level `effort` field is
>   community-reported (anthropics/claude-code#81677) but undocumented. Check
>   it exists first with `jq -c 'select(.type=="assistant")|keys' <file> | head -1`.
>   One-liner:
>   `jq -r 'select(.type=="assistant") | [input_filename, .message.model, (.effort // "-")] | @tsv' ~/.claude/projects/"$SLUG"/"$SESSION"/subagents/agent-*.jsonl | sort -u`.
>   `/tasks` (v2.1.242+) shows the model on each subagent row, and effort only
>   when the definition sets `effort:`.
> - **1.0.2:** Open Question 1 is answered by the docs: effort inherits from
>   the session (see the Proposed Solution note). Reduce 1.0.2 to confirming
>   it on one agent. The unresolved part is whether a pinned model's own
>   `modelSettings` entry beats the inherited level (#91415).
> - **1.0.3:** claude-code-action's `base-action/action.yml` on main hardcodes
>   `CLAUDE_CODE_VERSION="2.1.293"`, which meets every alias floor. Because
>   `@v1` floats, pin a release tag or SHA (e.g. `@v1.0.237`) to freeze it.
>   Source: https://raw.githubusercontent.com/anthropics/claude-code-action/main/base-action/action.yml
<!-- /deepen-plan -->

### Phase 1.1: Agent frontmatter (one commit per plugin, revertable alone)

The Opus reviewers and existing haiku agents get explicit effort:

- [x] 1.1.1: `yellow-core`:
  - `agents/review/security-sentinel.md` → `effort: high`
  - `agents/review/performance-oracle.md` → `effort: high`
  - `agents/review/architecture-strategist.md` → `effort: high`
  - `agents/workflow/staging-scorer.md` → `effort: low`
- [x] 1.1.2: `yellow-docs`: `agents/review/coherence-reviewer.md` →
      `effort: medium`.

Inherit moves (all currently `model: inherit` on line 4, with no effort):

| # | File (`plugins/…`) | New | Notes |
|---|---|---|---|
| 1.1.3 | `yellow-linear/agents/workflow/linear-issue-loader.md` | haiku/low | ToolSearch then MCP read; smoke test (1.5.2) |
| 1.1.4 | `yellow-linear/agents/workflow/linear-pr-linker.md` | haiku/low | Only T1 write path; smoke test must show the AskUserQuestion confirm fires first. If it doesn't, use haiku/medium |
| 1.1.5 | `yellow-linear/agents/research/linear-explorer.md` | haiku/medium | |
| 1.1.6 | `yellow-ruvector/agents/ruvector/memory-manager.md` | haiku/low | |
| 1.1.7 | `yellow-ruvector/agents/ruvector/semantic-search.md` | haiku/low | |
| 1.1.8 | `yellow-browser-test/agents/testing/app-discoverer.md` | haiku/medium | |
| 1.1.9 | `yellow-browser-test/agents/testing/test-reporter.md` | haiku/low | |
| 1.1.10 | `yellow-browser-test/agents/testing/test-runner.md` | sonnet/medium | haiku is a Phase 2 candidate. #1171 left it `inherit`; fix in #1171 |
| 1.1.11 | `yellow-ci/agents/ci/failure-analyst.md` | sonnet/medium | Spawns runner-diagnostics |
| 1.1.12 | `yellow-ci/agents/ci/workflow-optimizer.md` | sonnet/medium | Edits workflow YAML |
| 1.1.13 | `yellow-ci/agents/maintenance/runner-diagnostics.md` | sonnet/medium | Was outside V3's scope |
| 1.1.14 | `yellow-research/agents/research/code-researcher.md` | sonnet/medium | |
| 1.1.15 | `yellow-semgrep/agents/semgrep/finding-fixer.md` | sonnet/medium | Never haiku |
| 1.1.16 | `yellow-codex/agents/review/codex-reviewer.md` | sonnet/medium | Changed from haiku/medium on 2026-10-14; haiku is a Phase 2 candidate. #1171 set haiku; fix in #1171 |
| 1.1.17 | `yellow-codex/agents/research/codex-analyst.md` | sonnet/medium | Same as 1.1.16 |

Kept `inherit`, with the reason recorded:

- [x] 1.1.18: Add a one-line body note under the frontmatter, in the form
      "Model: `inherit` by design — <reason>". Use a body note rather than a
      YAML comment, because the parser treatment of comments is unverified.
      As shipped (#1176), the note sits below each file's opening heading (or
      after devin-orchestrator's `<examples>` block), not directly under the
      frontmatter, so markdownlint MD041 passes.
  - `yellow-codex/agents/workflow/codex-executor.md`: workspace-write rescue
    that makes decisions for the lead.
  - `yellow-council/agents/review/claude-reviewer.md`: stands for the lead's
    model lineage in the council.
  - `yellow-devin/agents/workflow/devin-orchestrator.md`: plan, implement and
    review loop that acts for the lead.
<!-- deepen-plan: codebase -->
> **Codebase:** All three files close their frontmatter with `---`, and no
> validator rule rejects a one-line body note, so the body-note choice is
> safe. `claude-reviewer.md` is already 407 lines, over the 300-line RULE 21
> agent ceiling (`scripts/validate-agent-authoring.js:262,1602`). That warning
> already exists, so one more line is harmless. `codex-executor.md` (251) and
> `devin-orchestrator.md` (247) stay under the ceiling. The frontmatter counts
> are confirmed: 78 agents, 61 without `effort:`, 18 `inherit` (all on line
> 4). The 1.1.1/1.1.2 preconditions hold, and `learnings-researcher` is
> already `haiku`/`low` (`learnings-researcher.md:4-5`).
<!-- /deepen-plan -->

- [x] 1.1.19: Leave `learnings-researcher` at haiku/low and record why in the
      policy doc: it is a recall wrapper with a strict output contract. This
      resolves Open Question 5. Revisit it in Phase 2 if the yield rollup shows
      missed learnings.
- [x] 1.1.20: `yellow-semgrep/agents/semgrep/scan-verifier.md` → restore
      `model: sonnet` and add `effort: medium`. #1171 moved it to haiku/low,
      outside this plan; see "Delivery". It stays a Phase 2 candidate, and
      handling a refused or empty verifier answer in `/semgrep:fix` Step 9 is
      a prerequisite for that swap.

### Phase 1.2: Validator (`scripts/validate-agent-authoring.js`)

- [x] 1.2.1: Generalize V3 (lines 538-552). Drop the
      `subdir === 'scanners' || subdir === 'ci'` clause, and reword the
      message so it no longer interpolates `subdir`: "model: inherit — make an
      explicit model choice, or add the file to MODEL_RULE_ALLOWLIST with a
      reason." Update the rule comment block at lines 112-117.
- [x] 1.2.2: Add V5 after V4. When `modelVal`, `modelVal !== 'inherit'` and
      `effortVal === null` all hold and the file is not allowlisted, push
      `[V5 advisory] <path>: model: <m> pinned without effort: — it inherits
      the session's effort; set it explicitly`. It is a warning only. V5
      honors `MODEL_RULE_ALLOWLIST` like V3 and V4, because the shared
      `allowlisted` flag exempts a file from every advisory. That keeps
      `knowledge-compounder` (sonnet, no effort, allowlisted for V4) out of V5.
      Say so in the rule comment.
<!-- deepen-plan: codebase -->
> **Codebase + Research:** Fix the V5 message wording. The subagent default
> is documented ("inherits from session"), so it isn't "undocumented".
> Suggested wording: `pinned without effort: — it inherits the session's
> effort; set it explicitly`. Decide whether V5 honors `MODEL_RULE_ALLOWLIST`.
> The only live case is `knowledge-compounder` (sonnet, no effort,
> allowlisted for V4). Whether it shows up in V5 depends on that choice, so
> document the decision in the rule comment.
<!-- /deepen-plan -->

- [x] 1.2.3: Edit `MODEL_RULE_ALLOWLIST` (lines 139-157):
  - Remove `failure-analyst` and `workflow-optimizer`. They are no longer
    `inherit`, and neither name matches V4's pattern.
  - Keep `devin-orchestrator` and `knowledge-compounder`; V4 needs them.
  - Add `codex-executor` and `claude-reviewer`, each with a reason comment.
  - #1171 also added `test-runner`. Remove it once 1.1.10 lands.
- [x] 1.2.4: Update `tests/integration/validate-agent-authoring-model-effort-rules.test.ts`:
  - Header comment (lines 1-14).
  - Invert the line-295 test, "does NOT warn on agents/workflow/", so it now
    warns.
  - Add a `maintenance/` V3 case.
  - Rework the failure-analyst and workflow-optimizer allowlist tests (lines
    306, 317) to use an entry that is still allowlisted. #1171 did this, but
    one of them now uses `test-runner`. Switch it to `claude-reviewer` when
    1.2.3 drops the test-runner entry.
  - Add V5 tests: warns when a pinned model has no effort; silent when effort
    is set; silent on `inherit`; silent when allowlisted. Use
    `agentBody`/`writeAgent`/`runValidator`.
- [x] 1.2.5: The baseline is 43 agents that pin a model without `effort:`
      today (V5 doesn't exist yet, so the tool can't report it). After 1.1,
      18 inherit agents drop to 3, all allowlisted, so V3 must report 0. Check
      with `pnpm validate:agents 2>&1 | grep -c 'V3 advisory'`. V5 must report
      36: the remaining sonnet agents without effort, minus the allowlisted
      `knowledge-compounder`. The count was 37 until 1.1.20 gave
      `scan-verifier` an explicit effort; on 2026-10-14 the #1171 branch had
      37 sonnet agents without effort, including `knowledge-compounder`. Those belong to a Phase 2 sweep; list them in the
      PR body and don't fix them here.

<!-- deepen-plan: codebase -->
> **Codebase:**
> - **1.2.3:** `codex-executor` and `claude-reviewer` need allowlist entries
>   only for the generalized V3. Their names don't match V4's pattern.
>   Confirm with `git grep -n MODEL_RULE_ALLOWLIST` that only the validator
>   and its test reference the Set.
> - **1.2.5:** Today 43 agents pin a model without `effort:`: 38 sonnet,
>   3 opus and 2 haiku. The plan fixes the 5 opus/haiku ones, so V5 will
>   report 38. If V5 honors the allowlist, `knowledge-compounder` drops out
>   and it reports 37, not "roughly 40". The "before" baseline is 0 because
>   V5 doesn't exist yet. Use the 43 count as the baseline in the PR body.
>   No CI step or test asserts on warning output: `lint-plugins.sh` checks
>   only `description`/`tools:`.
> - **1.2.4:** The line numbers are accurate (header 1-14, V3 `workflow/`
>   test ~295, allowlist tests ~306/~317). The `agentBody`/`writeAgent`/
>   `runValidator` helpers are used at lines 285-330.
<!-- /deepen-plan -->

### Phase 1.3: Drain and CI pins

- [x] 1.3.1: In `plugins/yellow-core/hooks/scripts/session-start.sh`, near
      line 341 next to `DRAIN_TIMEOUT_S`, add:

      ```sh
      DRAIN_MODEL="${COMPOUND_DRAIN_MODEL-haiku}"
      case "$DRAIN_MODEL" in
        ''|*[!a-z0-9-]*) DRAIN_MODEL_REJECTED=1 ;;
        claude-|*--*|*-) DRAIN_MODEL_REJECTED=1 ;;
        haiku|sonnet|opus|claude-*) DRAIN_MODEL_REJECTED=0 ;;
        *) DRAIN_MODEL_REJECTED=1 ;;
      esac
      ```

      #1171 shipped a simpler block (`${COMPOUND_DRAIN_MODEL:-haiku}`, with
      one arm that silently resets to haiku). Replace it with this one, and
      keep the `model=%s` field #1171 added to the dispatch log line.

      The default uses `-` (no colon). Unset silently defaults to haiku with
      no warning; set-but-empty (`COMPOUND_DRAIN_MODEL=`) reaches the `''` arm
      and is rejected and logged. The second arm mirrors the full-ID shape
      of `MODEL_VALUE_PATTERN` in `scripts/validate-agent-authoring.js`
      (non-empty segments joined by single hyphens), so `claude-`,
      `claude-opus--5` and `claude-opus-5-` are rejected rather than reaching
      `claude -p`.

      Put the block after `DRAIN_LOG` is created (`:314-316`). When
      `DRAIN_MODEL_REJECTED=1`, append a warning to `DRAIN_LOG` before
      resetting: `[yellow-core] compound-staging: COMPOUND_DRAIN_MODEL rejected (only
      haiku|sonnet|opus|claude-<id> allowed); using haiku`. Then set
      `DRAIN_MODEL=haiku`. Don't echo the raw value, which is untrusted. A
      mistyped rollback then shows up in the log instead of failing silently.
      The negated class rejects IDs with a `[1m]` suffix. That's acceptable,
      because the drain doesn't need 1M context.

      Add `--model "$DRAIN_MODEL" \` to both branches, the `timeout` one and
      the plain one. Do not add `--bare`, because it drops plugin discovery and
      the drain calls `staging-reviewer` (see
      `docs/solutions/code-quality/claude-code-bare-flag-and-hook-recursion-guard.md`).
      After each `claude -p` call, append the exit status to `DRAIN_LOG`
      (`[yellow-core] compound-staging: drain claude exited <rc>`). Today a non-zero exit, such as
      a model the client rejects, leaves only the CLI's stderr behind, and the
      1.3.3 pass criterion and the rollback watch both depend on seeing it.
      Both log lines use the script's existing `[yellow-core]
      compound-staging:` prefix rather than a new `[compound-drain]` one.

      The exit status can't show a lead that answers without dispatching
      staging-reviewer, because that run still exits 0. Snapshot the
      `pending/*.jsonl` set before the call. Afterwards, log `drain took <k>
      of <n> dispatched entries from pending/`, or `WARNING drain left all
      <n> dispatched entries in pending/` when none moved. staging-reviewer's
      Phase 1 moves every pending entry to `processing/`, so a skipped
      hand-off leaves all of them. Added 2026-10-14 after review: untaken
      entries are reaped after 7 days.
<!-- deepen-plan: codebase -->
> **Codebase:** An earlier draft matched `claude-[a-z0-9-]*` with no
> negated-class arm in front, so `claude-x; rm` passed. The block above now
> follows the negated-class precedent at `session-start.sh:323-325`
> (`''|*[!0-9]*|0)`): the `*[!a-z0-9-]*` arm rejects that value before the
> `claude-*` arm, and every rejection sets `DRAIN_MODEL_REJECTED=1` so the
> warning is logged. Keep the `claude-x; rm` test case as a regression. Don't gate `COMPOUND_DRAIN_MODEL` on
> `BATS_VERSION` the way `COMPOUND_DRAIN_CMD` (`:254`) and
> `COMPOUND_STAGING_REVIEWER_AGENT` (`:273`) are gated. It's a user-facing
> rollback knob, not a binary-hijack vector. Insertion points are confirmed:
> `DRAIN_TIMEOUT_BIN`/`DRAIN_TIMEOUT_S` at `:340-341`, branches at `:360-371`.
<!-- /deepen-plan -->

- [x] 1.3.2: In `plugins/yellow-core/tests/compound-session-start-hook.bats`,
      add tests that grep the stub's recorded argv:
  - `--model haiku` by default (unset, no rejection warning).
  - `COMPOUND_DRAIN_MODEL=sonnet` gives `--model sonnet`.
  - An invalid value (`'x; rm'`, `claude-x; rm`, set-but-empty
    `COMPOUND_DRAIN_MODEL=`, the malformed IDs `claude-`,
    `claude-opus--5`, `claude-opus-5-`, and #1171's
    `--dangerously-skip-permissions` case) falls back to
    `--model haiku`, and the rejection warning is in `DRAIN_LOG`.
  - The `drain claude exited <rc>` line is in `DRAIN_LOG`.

  #1171 already covers the default, the override and the
  `--dangerously-skip-permissions` fallback. Extend those tests rather than
  duplicating them.
  - `--bare` is absent and `--max-turns 50` is still present.

  The suite runs only the branch the host takes, which in practice is the
  `timeout` one. Don't build a restricted `PATH`. Add a static test that
  greps `session-start.sh` and asserts both `claude -p` invocations carry
  `--model "$DRAIN_MODEL"`, so the two branches can't drift apart.
<!-- deepen-plan: codebase -->
> **Codebase:** The stub (`compound-session-start-hook.bats:14-27`) writes
> `"$*"` to `$STUB_MARKER` once, so read it after `_wait_for_stub`.
> `DRAIN_TIMEOUT_BIN` comes from `command -v timeout`
> (`session-start.sh:340`), and the suite never changes `PATH`, so today only
> the host's branch runs. Covering the no-timeout branch needs a restricted
> `PATH`: a symlink dir with bash, jq, date and the hook's other tools but
> no `timeout`. Budget for that, or drop the both-branches requirement and
> rely on the two branches being textually identical.
<!-- /deepen-plan -->

- [x] 1.3.3: Run one real drain against a non-empty staging dir. Pass means
      items are processed (the `drain took <n> of <n>` line, with no
      `WARNING drain left` line), the exit code is 0, the JSON result line in
      `DRAIN_LOG` parses (`grep -m1 '^{' "$DRAIN_LOG" | jq -e .`;
      `--output-format json` emits one line), the `drain claude
      exited 0` line is present, and there is no rejection warning. Record the result in the PR.

      Passed 2026-10-14 (Claude Code on subscription auth, unset
      `COMPOUND_DRAIN_MODEL`). The run used a throwaway git project in the
      scratchpad with 5 entries staged through `cs_stage_entry`, so nothing
      was written to this repo.
      - Log: `model=haiku` on the dispatch line, `drain claude exited 0`, and
        no rejection warning.
      - JSON result: `is_error: false`. `modelUsage` lists
        `claude-haiku-5-5` (the lead) and `claude-sonnet-5-5`
        (staging-reviewer).
      - Queue: all 5 entries left `pending/`. 2 were scored trivial and
        skipped, which was correct.
      - Not promoted: the other 3 stayed in `processing/` because the scratch
        project had no `docs/solutions/`, and the promoter declined to create
        it. Promotion itself was therefore not exercised. staging-promoter is
        unchanged by this plan.
      - The run predates the hand-off line in 1.3.1, so the hand-off was
        confirmed by inspecting `pending/` directly.
- [x] 1.3.4: In `.github/workflows/claude-code-review.yml` (`with:` near line
      40), add
      `claude_args: --model sonnet  # model pin: docs/<policy doc>`.
- [x] 1.3.5: In `.github/workflows/claude.yml` (`with:` near line 35), replace
      the commented `claude_args` example at lines 46-49 with a live
      `claude_args: --model sonnet`. Keep a comment showing where
      `--allowed-tools` would be appended.
- [x] 1.3.6: Run `actionlint` on both files if it is available. After merge,
      confirm in the run logs that the model is Sonnet 5.5 (this is 1.0.3).
      Done 2026-10-14: actionlint 1.7.12 is clean on both files. The
      `claude-review` run on #1171 passed `--model sonnet` but skipped the
      action, which declines to run while a PR changes its own workflow, so
      the run-log check stays with 1.0.3 after merge.

<!-- deepen-plan: codebase -->
> **Codebase:** `actionlint` isn't installed here (`which actionlint` is
> empty), so 1.3.6's "if available" path is live. Use `pnpm dlx` or skip and
> rely on the first CI run. Line numbers are confirmed: `claude-code-review.yml`
> has no `claude_args` (its `with:` block ends ~line 50), and `claude.yml`'s
> commented example is at 46-49.
<!-- /deepen-plan -->

<!-- deepen-plan: external -->
> **Research:** The action docs mark the `model:` input "DEPRECATED: Use
> `claude_args` with `--model` instead". `claude_args` goes straight to the
> CLI, and nothing ties model choice to the auth type. Community issues
> (claude-code-action#1462, #957) show OAuth/Max runs on non-default models.
> No official example pairs `claude_code_oauth_token` with an alias, so that
> combination is inferred. A multi-line form also works:
> `claude_args: |` followed by `--model sonnet`. Source:
> https://github.com/anthropics/claude-code-action/blob/main/docs/usage.md
<!-- /deepen-plan -->

### Phase 1.4: Docs (root, `docs/` and the touched plugins)

- [x] 1.4.1: Write the policy doc at `docs/research/model-routing-policy.md`.
      It covers:
  - The tier table, the rules and the per-agent verdicts with reasons.
  - Requirements: the client floor, and a one-line Bedrock/Vertex/Foundry note
    that `haiku` is still 4.5 there.
  - A "Verify" section with the 1.0.1 command.
  - Rollback steps.
  - Phase 2 and 3 entry gates.
- [x] 1.4.2: Supersede `docs/research/model-selection-token-context-optimization.md`
      without deleting it, because CHANGELOGs, `plans/complete/` and the
      2026-05-08 brainstorm link to it. Add a top banner: "Superseded
      2026-10-07 by model-routing-policy.md; kept for history."
- [x] 1.4.3: Fix the stale Haiku statements:
  - `AGENTS.md:313`
  - `docs/plugin-template.md:450-451`
  - `docs/solutions/code-quality/subagent-frontmatter-field-catalog.md:77`
  - `docs/research/all-possible-subagent-frontmatter-config.md:134`. Also fix
    "haiku = claude-haiku-4-5" here.

  The new wording: Haiku 5.5 supports `low`..`max`, and only Haiku 4.5 (on
  clients older than v2.1.293, or on Bedrock/Vertex/Foundry) ignores effort.
  Separately,
  `docs/research/best-practices/background-compounding-triggers-best-practices.md:19`
  cites Haiku 4.5 *pricing*, not effort. Refresh its version reference, or
  mark it dated, rather than applying the effort wording.
- [x] 1.4.4: Resolve the default-effort statements:
  - Catalog lines 53 and 82, and the effort tier rule at 65-67.
  - Research doc: the default column near 304-308, line 309 and line 694.

  The wording: "A subagent without `effort:` inherits the session's effort.
  The session default is the model's (`medium` on the 5.5 models). Set
  `effort:` explicitly on every pinned agent. An exported
  `CLAUDE_CODE_EFFORT_LEVEL` overrides both." Adjust it only if 1.0.2
  observes otherwise. Bump the catalog's "last verified" note (line 28).

  #1171 rewrote `AGENTS.md:313-316` to say Haiku 5.5 and Opus 5.5 "default to
  `medium`". That is the model's own default, not a subagent's: a subagent
  without `effort:` takes the session's effort. Fix that sentence in #1171
  with this wording, along with the same claim in `docs/plugin-template.md`
  (done 2026-10-14); the catalog and research-doc edits go in the follow-up.
- [x] 1.4.5: Add the v2.1.293 floor note to `AGENTS.md`'s model/effort
      section, linking to the policy doc.
- [x] 1.4.6: Run `rg -n "Haiku 4\.5|ignores .?effort" AGENTS.md docs/ --glob '!docs/brainstorms/**' --glob '!docs/research/model-selection-token-context-optimization.md'`.
      Only qualified mentions may remain. The superseded doc is excluded
      because its banner covers it.
- [x] 1.4.7: In every plugin that 1.1 edits, update `README.md` and `CLAUDE.md`
      wherever they state an agent's model, effort or cost tier, so they
      match the new frontmatter. Run
      `rg -n -i "haiku|sonnet|opus|inherit|effort" plugins/<name>/README.md plugins/<name>/CLAUDE.md`
      per plugin to find them. The 1.6.1 changesets cover these edits.

<!-- deepen-plan: codebase -->
> **Codebase:**
> - **1.4.3 line corrections:**
>   - In `docs/plugin-template.md` the claim spans lines 450-451 ("Haiku" ends
>     450, "4.5 ignores it." is 451).
>   - `background-compounding-triggers-best-practices.md:19` cites Haiku 4.5
>     *pricing*, not effort, so it needs a version or pricing refresh rather
>     than the effort wording.
>   - The other lines are confirmed.
> - **1.4.4 line corrections:**
>   - Catalog line 66 is blank. The effort tier heading is at 65 and its table
>     follows 67.
>   - Research-doc line 304 is a table separator. The targets are the default
>     column near 304-308, plus 309 and 694.
>   - The catalog's "last verified" note is at line 28.
>   - Given the external finding, the wording can now be definite: subagent
>     effort inherits from the session, and the session default is the
>     model's (`medium` on 5.5).
> - **1.4.6:** The `rg` currently hits 5 lines in 5 files. One is
>   `model-selection-token-context-optimization.md:20`, which is being
>   superseded and keeps its text by design. Exclude it, or accept it as
>   covered by the banner.
> - **1.4.1/1.4.2:** `docs/research/` has no README or index, so nothing has
>   to list the new doc. The repo has no markdown link checker, only
>   `markdownlint-cli` (`package.json:70`), so "no dangling links" is enforced
>   only by not deleting the old file.
<!-- /deepen-plan -->

### Phase 1.5: Behavioral gates (manual; results go in the PR body)

- 1.5.1 (moved to Phase 2 on 2026-10-14; the codex agents ship as
      sonnet/medium, so this gate no longer applies to Phase 1. Kept as the
      entry gate for their haiku move): Codex contract check. Run
      `codex-reviewer` 5 times on haiku against the same fixed diff. No automated parser exists, so check each
      output by hand against the contract in `codex-reviewer.md:144,199`. It
      needs verdict, confidence, summary and fenced_output_path, plus a
      well-formed findings block (5/5 required). Also run
      `pnpm vitest run tests/integration/codex-reviewer-step6-extraction.test.ts`
      as a regression check on the Step 6 pipeline. Run `codex-analyst` 5 times on a fixed question; each
      answer must be non-empty and cite files. On any failure, keep both
      agents on sonnet/medium and note it.
- [ ] 1.5.2: Run one smoke per haiku MCP agent: `linear-issue-loader`,
      `linear-pr-linker` (against a scratch issue), `linear-explorer`, and
      both ruvector agents. Pass means ToolSearch, then a real MCP call, then
      output in the documented format. For the linker, the confirmation must
      come before `save_issue`.
- [x] 1.5.3: Run the transcript check from 1.0.2 across the tiers.

  1.5.2 and 1.5.3 need the new frontmatter in the plugins Claude Code
  actually loads, so run them once #1171 is released and installed (or with
  `--plugin-dir` pointing at this branch). Use the "Verify" command in
  `docs/research/model-routing-policy.md`. The `linear-pr-linker` smoke
  writes to Linear, so it needs a scratch issue chosen by the user.

  Done 2026-10-14 (Claude Code v2.1.300):
  - **1.5.3:** the four tier agents were copied from this branch as project
    agents and dispatched from a `sonnet` / `xhigh` lead, a level no tier
    uses. They ran at:
    - T1 linear-issue-loader: haiku/low
    - T2 coherence-reviewer: haiku/medium
    - T3 failure-analyst: sonnet/medium
    - T4 security-sentinel: opus/high
  - **1.5.2, ruvector agents:** run headless with `--plugin-dir` under a
    `sonnet` / `high` lead, both ran as haiku/low. Each did ToolSearch, then
    a real `hooks_recall`, then output in its documented format.
    semantic-search's top hit was weak (`knowledge-compounder.md`, not the
    drain code); memory-manager correctly reported no hit above the 0.5
    floor.
  - **1.5.2, Linear agents:** headless `claude -p` does not load the
    plugin's Linear MCP server (only the claude.ai connector), so these ran
    from an interactive session with a per-call `haiku` model, at that
    session's effort rather than the pinned one. All three made real MCP
    calls and returned their documented format:
    - linear-explorer: `list_teams`, then `list_issues` ×4.
    - linear-issue-loader: `list_teams`, `get_issue`, `list_comments` on
      CLAUDE-131.
    - linear-pr-linker: read CLAUDE-131 and PR #1176, then stopped for
      approval before any write. As a background agent it had no
      `AskUserQuestion`, so it asked in text and treated no reply as no.
      Nothing was written.
  - **1.5.2 stays open for the linker's write path.** That run used
    CLAUDE-131, not a scratch issue chosen by the user, and it never reached
    `save_issue`. Rerun `linear-pr-linker` interactively against a scratch
    issue, accept the confirmation, and check that `save_issue` follows it.
    Then tick 1.5.2.

<!-- deepen-plan: codebase -->
> **Codebase:** No parser runs `codex-reviewer` output through a model.
> `tests/integration/codex-reviewer-step6-extraction.test.ts` tests only the
> Step 6 shell pipeline against fixture JSON, so it's a regression check and
> not the gate. The consumers are prose (`council.md:512`,
> `review-pr.md:781-804`). `plugins/yellow-council/tests/extract.bats` is the
> nearest reusable parser, but its input format is unverified. Define 1.5.1
> as a manual checklist instead: each run must emit all 6 keys (verdict,
> confidence, summary, fenced_output_path, and the findings block per
> `codex-reviewer.md:144,199`). Also run the step6 vitest as a regression
> check.
<!-- /deepen-plan -->

### Phase 1.6: Release hygiene

- [x] 1.6.1: Add a `patch` changeset for each plugin with edited files:
  - yellow-core
  - yellow-docs
  - yellow-linear
  - yellow-ruvector
  - yellow-browser-test
  - yellow-ci
  - yellow-research
  - yellow-semgrep
  - yellow-codex
  - yellow-council
  - yellow-devin

  These are model and effort changes with no new capability.
- [x] 1.6.2: Run the gates:
  - `pnpm validate:agents`
  - `pnpm lint:plugins`
  - `pnpm validate:schemas`
  - `pnpm validate:generated`
  - `pnpm test:integration`
  - `pnpm release:check`
  - `bats tests/` in `plugins/yellow-core`. This is the gate for the
    session-start edit; `pnpm validate:shell-compat` doesn't cover
    `session-start.sh`.

  Run `pnpm install` first, because the worktree has no `node_modules`.

  Done for #1171 on 2026-10-14:
  - Everything listed passes except `test:integration`. Also passing:
    `typecheck`, `lint`, `validate:shell-compat`, and the yellow-core bats
    suite (475 tests).
  - In the full parallel run, `test:integration` failed 4 tests in
    `check-upstream-pins`, `install-ruvector` and
    `smoke-codex-plugin-install`, and `test:unit` failed 1 in yellow-cursor
    `state-store`. Run alone, all five pass on #1171 and on `main`, so they
    are load-dependent flakes, not regressions.
  - The follow-up PR runs its own pass.
- [x] 1.6.3: Run `/stack:status`, then submit through the enabled provider.
      Never use raw `git push` or `gh pr create`. The stack is #1171 plus one
      follow-up PR on top of it (see "Delivery"); this replaces the original
      five-PR split. #1171's branch came from a cloud session without `gt`,
      so on the Graphite provider run `gt track` on it before stacking the
      follow-up.
      Done 2026-10-14: `/stack:status` reported READY_GRAPHITE. #1171 was
      tracked with `gt track`, and #1176 was submitted with `gt submit` on
      top of it.

<!-- deepen-plan: codebase -->
> **Codebase:**
> - **1.6.1:** All 11 plugins do get file edits, including council and devin
>   (one body note each). CI blocks plugin-file PRs without a changeset, so
>   those two need one too. Confirm `changeset-check` keys on
>   `plugins/<name>/` paths. A single `.changeset/*.md` can list several
>   plugins (format: `.changeset/ruvector-install-wait-default.md`).
> - **1.6.2:** `pnpm validate:shell-compat` doesn't cover
>   `session-start.sh`. It lints fenced blocks plus the libraries listed in
>   `scripts/shell-compat-config.json`, so for this edit the bats suite is the
>   real gate. The worktree has no `node_modules`; run `pnpm install` first.
<!-- /deepen-plan -->

## Acceptance Criteria

1. `grep -l '^model: inherit' plugins/*/agents/**/*.md` returns exactly
   codex-executor, claude-reviewer and devin-orchestrator, each with a body
   note.
2. All 21 agents edited in 1.1 (including `scan-verifier`, 1.1.20) have both
   `model:` and `effort:` set, matching the table. Verify by grepping
   frontmatter.
3. `pnpm validate:agents` emits no V3 advisories. V5 lists exactly 36 agents,
   all outside this plan's scope, and that list is recorded in the PR.
4. The validator tests pass, including an inverted `workflow/` V3 case and the
   new `maintenance/` and V5 cases.
5. The bats tests cover the default model, the override, rejection of an
   invalid value (with its log warning), and the absence of `--bare` on the
   host's drain branch. A static test proves both `claude -p` invocations
   carry `--model "$DRAIN_MODEL"`. Tests also cover the hand-off warning
   (exit 0 with every entry left in `pending/`) and the `took <n> of <n>`
   line. One real drain succeeds, and `DRAIN_LOG` records its exit status
   and that it took every dispatched entry.
6. Both workflows carry `claude_args: --model sonnet`, and a run log shows
   Sonnet 5.5.
7. The 1.4.6 `rg` check returns only qualified mentions. The policy doc exists,
   and the old research doc carries a supersede banner with no dangling links.
8. The 1.5.2 and 1.5.3 gates are recorded in the follow-up PR body. 1.5.1
   is a Phase 2 gate.
9. Every touched plugin has a changeset, and `pnpm release:check` passes.

## Edge Cases & Error Handling

- **Client < v2.1.293:** haiku agents run on 4.5 and ignore effort. This is
  accepted and documented. A full model ID would error instead, which is
  another reason to use aliases.
- **Bedrock/Vertex/Foundry users:** `haiku` resolves to 4.5. This gets one
  line in the docs only, because it is out of scope.
- **Subagent spawns subagent:** `failure-analyst` spawns `runner-diagnostics`
  without a model parameter. The child's frontmatter wins, per the documented
  order: per-invocation, then frontmatter, then `CLAUDE_CODE_SUBAGENT_MODEL`,
  then the parent. Confirm this in 1.5.3.
- **`CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1` set by a user:** it overrides every
  frontmatter pin. Note this in the policy doc as the global escape hatch.
- **Invalid `COMPOUND_DRAIN_MODEL`:** the `case` falls back to `haiku` and
  writes a warning to `DRAIN_LOG`, without echoing the raw value. No value
  from the environment is interpolated unquoted.
- **A model the client rejects:** for example a valid-looking `claude-<id>`
  that an older CLI doesn't know. `claude -p` exits non-zero, and its stderr
  plus the exit status recorded in 1.3.1 land in `DRAIN_LOG`. There is no
  automatic retry on another model. The next SessionStart drains again, and
  the user fixes or unsets the override.
- **Drain recursion:** unchanged. The `COMPOUND_DRAIN_IN_PROGRESS` sentinel
  stays the guard.

<!-- deepen-plan: external -->
> **Research:** Reported paths where frontmatter `effort` is ignored:
> agent-team teammates (anthropics/claude-code#80569), the `--agent` session
> persona (#81677), and skills invoked mid-turn (#65531, #69267). Recent
> releases also add an `effort` parameter to the Agent tool, and its
> precedence over frontmatter is undocumented. None of the 20 edited agents
> runs as a teammate or `--agent` persona today, but the policy doc should
> note these limits. Earlier builds (#87605, 2.1.233) mislabeled `/tasks`
> rows with the parent's model, so on old clients trust the transcript over
> `/tasks`.
<!-- /deepen-plan -->

## Security Considerations

- `finding-fixer`, `security-sentinel` and `scan-verifier` stay off haiku.
  Anthropic's Haiku 5.5 guide allows finding vulnerabilities in source code,
  but benign security work can still draw a `cyber` refusal with no fallback.
  `/semgrep:fix` does not handle a refused verifier yet (1.1.20).
- `COMPOUND_DRAIN_MODEL` is rejected first if it holds any character outside
  `a-z0-9-`. Only then is it matched against `haiku|sonnet|opus|claude-*`.
  It is always quoted in the argv.
- `linear-pr-linker` is the only haiku agent that writes to an external
  service. The smoke test in 1.5.2 must show the confirm gate holds.

## Migration & Rollback

- One commit per plugin, and the codex moves in their own commit, so any
  single move can be reverted alone.
- To roll back one agent, restore `model: inherit`, drop its `effort:`, and
  re-add an allowlist entry with a reason.
- The drain rolls back without a release by exporting `COMPOUND_DRAIN_MODEL`,
  e.g. `opus`. Before this change the drain passed no `--model` and ran on the
  user's default model. Exporting the alias of that default model reproduces
  it. Restoring "no flag" exactly needs a code revert.
- CI rolls back by deleting one line per workflow.
- Watch for 2 weeks after release:
  - Codex contract parse failures in `/council` and `/review:pr`.
  - Drain log errors.
  - Linear or ruvector agents answering in prose without calling a tool.

## Follow-ups (not in this plan)

> 2026-11-11: Phase 2 below has shipped and Phase 3 has not (CLAUDE-328); see
> the status note at the top. The lists are kept as the record of what was
> planned.

> CLAUDE-314 resolved Open Question 6. The yellow-review ledger owns the
> closed-PR export and the maintainer refreshes the
> [quality scorecard](../docs/research/quality-scorecard.md).

- **Phase 2, replay-gated:** first build the per-reviewer yield rollup from the
  review ledger's `reviewers` array. The ledger is per clone and pruned when a
  PR closes, so it needs an export or retention step; the owner is TBD (Open
  Question 6). Then replay these swaps, grading deterministically against
  golden findings:
  - gemini-reviewer and opencode-reviewer effort to medium.
  - Sonnet→Haiku for scan-verifier (first make `/semgrep:fix` Step 9
    handle a refused or empty verifier answer), comment-analyzer,
    project-standards-reviewer, git-history-analyzer, the
    complexity/duplication/ai-pattern scanners, and staging-promoter.
  - test-runner to haiku.
  - codex-reviewer and codex-analyst to haiku/medium, gated on the 1.5.1
    checklist.
  - The compounder extractors.
  - Opus→Sonnet for agent-cli-readiness-reviewer, agent-native-reviewer,
    audit-synthesizer and research-conductor.
  - The optimize judge.
  - Conditional Opus reviewers in `/flow:work`.
  - The V5 effort sweep.

  The drain moved to haiku in Phase 1 (see "Delivery"), so it is no longer
  a Phase 2 item.
- **Phase 3:** tighten the plugin-markdown reviewer triggers in `/review:pr`.
  The router stays deferred; if revisited, use an add-only Haiku pass on top of
  a static floor.
- **Open questions carried over:** 2 (Max weighting of Haiku) and 4 (whether
  OAuth counts as the API alias row; inferred yes). Open Question 3 (cyber
  refusals) is answered by Anthropic's Haiku 5.5 prompting guide: finding
  vulnerabilities in source code is allowed, but benign security work can
  still trigger a `cyber` refusal, and there is no server-side fallback.

## References

- Brainstorm: `docs/brainstorms/2026-10-07-haiku-5-5-model-routing-policy-brainstorm.md`
- Validator: `scripts/validate-agent-authoring.js` (allowlist 139-157, V3
  538-552, V4 554-571). Tests:
  `tests/integration/validate-agent-authoring-model-effort-rules.test.ts`
- Drain: `plugins/yellow-core/hooks/scripts/session-start.sh:341-371`;
  `plugins/yellow-core/tests/compound-session-start-hook.bats`
- Learnings:
  - `docs/solutions/code-quality/subagent-frontmatter-field-catalog.md`
  - `docs/solutions/code-quality/claude-code-bare-flag-and-hook-recursion-guard.md`
- External:
  - https://code.claude.com/docs/en/model-config (alias version history,
    effort defaults)
  - https://code.claude.com/docs/en/sub-agents (model resolution order)
  - https://code.claude.com/docs/en/cli-reference (`--model`, `--effort`)
  - https://github.com/anthropics/claude-code-action/blob/main/docs/usage.md
    (`claude_args`)
  - https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-haiku-5-5
    (effort levels, early stopping, `cyber` refusals; basis for the
    2026-10-14 decisions)
  - https://www.anthropic.com/claude-haiku-5-5 (launch post: OSWorld 2.1 and
    Terminal-Bench 4.0 against Sonnet 5.5, cyber safeguard scope)

<!-- deepen-plan: external -->
> **Research:**
> - Haiku 5.5 on OAuth logins: the v2.1.293 release adds
>   `claude-haiku-5-5` as "the default Haiku model on the Anthropic API". The
>   alias table is split by provider, not by auth type, and the docs treat
>   claude.ai logins as the Anthropic API provider. So OAuth/Max resolves
>   `haiku` to 5.5. This is inferred, not stated verbatim.
>   `ANTHROPIC_DEFAULT_HAIKU_MODEL` overrides it. To confirm on a host, run
>   `claude -p --model haiku --output-format json "hi"` and read
>   `modelUsage`.
> - Further references:
>   - https://github.com/anthropics/claude-code/releases/tag/v2.1.293
>   - https://code.claude.com/docs/en/changelog
>   - https://raw.githubusercontent.com/anthropics/claude-code-action/main/docs/configuration.md
>     (`path_to_claude_code_executable` to pin a CLI)
>   - https://github.com/anthropics/claude-code/issues/81677
>   - https://github.com/anthropics/claude-code/issues/91415
>   - https://github.com/anthropics/claude-code-action/issues/1462
<!-- /deepen-plan -->
