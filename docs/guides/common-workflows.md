# Common Workflows

Workflow chains across the yellow-plugins ecosystem. Each chain lists the
commands in order, which plugins are required, and what to do when plugins are
missing.

## Prerequisites

### Minimum Viable Install

Only **yellow-core** is required. It provides the foundational workflow commands:
`/flow:brainstorm`, `/flow:plan`, `/flow:work`,
`/flow:review`, `/flow:compound`.

### Full Install

```text
/plugin marketplace add KingInYellows/yellow-plugins
```

Makes every marketplace plugin available to install; install the ones you
want with `/plugin install <name>@yellow-plugins`. Each plugin degrades
gracefully when dependencies are missing — commands report what's unavailable
rather than failing silently.

### Plugin Dependencies

| Plugin | Depends On | Without It |
|---|---|---|
| yellow-core | None | `/flow:*` commands unavailable; yellow-review cross-plugin agents don't load |
| yellow-review | yellow-core (cross-plugin agents) | Only yellow-review's own agents run |
| yellow-debt | yellow-linear (for `/debt:sync`) | Cannot push findings to Linear |
| yellow-ci | gh CLI | All commands fail with auth error |
| yellow-cursor | `CURSOR_API_KEY` or a stored `cursor auth login` | Cursor delegation commands fail (preferred `remote-agent` provider) |
| yellow-devin | `DEVIN_SERVICE_USER_TOKEN` + `DEVIN_ORG_ID` | Devin delegation commands fail (legacy `remote-agent` provider) |
| yellow-linear | Linear OAuth | Issue commands fail |
| gt-workflow | Graphite CLI | All commands fail |
| github-workflow | `gh` CLI with the `github/gh-stack` extension (checked by `/github-stack:setup`), and `/stack:status` `READY_GITHUB` | `/github-stack:*` commands are unavailable |
| yellow-ruvector | None | — |
| yellow-research | None | — |
| yellow-browser-test | None | — |

## New User Onboarding

First time setup:

1. Install the marketplace:

   ```bash
   /plugin marketplace add KingInYellows/yellow-plugins
   ```

2. Install the plugins the daily chain needs: yellow-core, exactly one
   stacked-PR provider, and yellow-ci if you want the hook check in step 3:

   ```bash
   /plugin install yellow-core@yellow-plugins
   /plugin install gt-workflow@yellow-plugins   # or github-workflow, not both
   /plugin install yellow-ci@yellow-plugins     # optional
   ```

   Then run `/stack:status`; continue only on `READY_GRAPHITE` or `READY_GITHUB`
   (`/stack:select` switches providers).
3. Verify hooks are firing: start a new Claude Code session and check for
   `[yellow-ci]` messages (if you installed yellow-ci and have GitHub Actions
   workflows)
4. Configure credentials for optional plugins:
   - Linear: OAuth on first use — no env var needed (MCP handles it)
   - Devin: `export DEVIN_SERVICE_USER_TOKEN=cog_...` and `export DEVIN_ORG_ID=...`
5. Try the daily development chain (below) on a small feature

---

## Daily Development

**Plugins required:** yellow-core, and exactly one stacked-PR provider
(`gt-workflow` or `github-workflow`)
**Optional:** yellow-review, yellow-linear

The most common workflow chain. Use for any feature implementation. Run
`/stack:status` before any branch or PR step. Only `READY_GRAPHITE` and
`READY_GITHUB` continue; every other state stops. Do not hardcode Graphite.

### Full Chain

| Step | `READY_GRAPHITE`   | `READY_GITHUB`           |
| ---- | ------------------ | ------------------------ |
| 1    | `/flow:brainstorm` | `/flow:brainstorm`       |
| 2    | `/flow:plan`       | `/flow:plan`             |
| 3    | `/gt-stack-plan`   | _(skip — see below)_     |
| 4    | `/flow:work`       | `/flow:work`             |
| 5    | `/smart-submit`\*  | `/github-stack:submit`\* |
| 6    | `/review:pr`       | `/review:pr`             |
| 7    | `/review:resolve`  | `/review:resolve`        |
| 8    | `/linear:sync`     | `/linear:sync`           |

`/github-stack:plan` only reports the current stack. It does not decompose a
feature the way `/gt-stack-plan` does, and there is no GitHub equivalent of
`/smart-submit`.

\* `/flow:work`'s Phase 4 already delegates to this skill internally once its
work is done — see Step 5 below. Only invoke it again yourself if you make
further uncommitted changes after `/flow:work` finishes; both skills check for
uncommitted changes first and exit without submitting if there are none.

### Step by Step

1. **`/flow:brainstorm`** — Explore the problem space through dialogue.
   Answer in the command and check the path and draft before choosing Save.
   The command picks a free filename in this checkout's `docs/brainstorms/`.
   If someone else is writing there too, choose Cancel and rerun it from your
   own checkout or worktree, because a file that replaces the chosen path
   during Save can be overwritten or removed.
   Skip if requirements are already clear.

2. **`/flow:plan`** — Transform the brainstorm into an actionable plan at
   `plans/YYYY-MM-DD-<topic>-plan.md`. Creates task breakdown, identifies
   files to modify, and sets acceptance criteria.

3. **`/gt-stack-plan`** — Graphite only. Plan how to split the implementation
   into stacked PRs. Skip for single-PR features. On `READY_GITHUB`, skip this
   step; `/github-stack:plan` is a read-only stack view, not a decomposition.

4. **`/flow:work plans/YYYY-MM-DD-<topic>-plan.md`** — Execute the plan.
   **Important:** pass the plan file path explicitly. `/flow:work` uses
   whichever stacked-PR provider is ready (Graphite or GitHub), and its Phase 4
   already commits and submits the work as described in Step 5 below — you do
   not run a separate submit command unless you make further uncommitted changes
   afterward.

5. **Submit (already done by `/flow:work` Phase 4).** On `READY_GRAPHITE`,
   **`/smart-submit`** audits changes, commits, and pushes via
   `gt submit --no-interactive`, running parallel code quality agents before
   pushing. On `READY_GITHUB`, **`/github-stack:submit`** stages specific files,
   commits, and submits with `gh stack submit` (draft by default). It does not
   run those audit agents. Both skills check for uncommitted changes first and
   exit without submitting if there are none — running either one again right
   after `/flow:work` finishes is a no-op.

6. **`/review:pr`** — Multi-agent review of the submitted PR. Applies P1/P2
   fixes; confirms with user before pushing. Requires yellow-review.

7. **`/review:resolve`** — Address pending review comments in parallel. Run after
   receiving feedback from human reviewers.

8. **`/linear:sync`** — Link PR to Linear issue and update status. Requires
   yellow-linear.

### Minimum Viable Chain

| Step | `READY_GRAPHITE` (yellow-core + gt-workflow) | `READY_GITHUB` (yellow-core + github-workflow) |
| ---- | -------------------------------------------- | ---------------------------------------------- |
| 1    | `/flow:plan`                                 | `/flow:plan`                                   |
| 2    | `/flow:work <plan-path>`                     | `/flow:work <plan-path>`                       |
| 3    | `/smart-submit`\*                            | `/github-stack:submit`\*                       |

\* Same caveat as the Full Chain above: `/flow:work` already runs this step
internally in its Phase 4.

### Without Linear

Skip step 8. The rest of the chain works identically.

---

## CI Response

**Plugins required:** yellow-ci
**Optional:** yellow-linear (for `/ci:report-linear` and `/linear:delegate`);
the enabled `remote-agent` provider (yellow-cursor preferred, yellow-devin
legacy) for delegation

Triggered automatically when a session starts and CI failures are detected.

### Chain

```text
SessionStart auto-detect → /ci:diagnose → /ci:report-linear → /linear:delegate
```

1. **SessionStart hook** — Automatically checks for recent CI failures and shows
   a reminder: `[yellow-ci] CI: N recent failure(s)...`

2. **`/ci:diagnose`** — Fetch logs, identify failure pattern (F01-F12), suggest
   fix. Can accept a run ID or auto-detect from current branch.

3. **`/ci:report-linear`** — Create a Linear issue from the diagnosis. Requires
   yellow-linear.

4. **`/linear:delegate`** — Optionally hand the Linear issue from step 3 to the
   enabled `remote-agent` provider. yellow-cursor is preferred; yellow-devin is
   the legacy path and is used only when it is the provider that resolves.
   `--provider` breaks a tie only when both are enabled. Requires yellow-linear.
   The Devin path also needs `DEVIN_SERVICE_USER_TOKEN` and `DEVIN_ORG_ID`.

### Without Linear

Use `/ci:diagnose` alone — it produces the diagnosis and fix suggestion without
needing Linear.

---

## Code Review

**Plugins required:** yellow-review
**Optional:** yellow-core (cross-plugin agents)

### Single PR

```text
/review:pr [PR# | URL | branch] → /review:resolve
```

1. **`/review:pr`** — Adaptive multi-agent review. Selects agents based on PR
   size and content. Applies P1/P2 fixes; confirms with user before pushing.

2. **`/review:resolve`** — Resolve pending review comments from human reviewers.
   Spawns parallel agents for each comment thread.

### Full Stack

```text
/review:all stack
```

Reviews all PRs in your current stack in dependency order (base → tip).
Each PR goes through review, resolution and restacking. The command waits
until the end of the stack to offer knowledge capture.

### Batch Review

```text
/review:all all
```

Reviews all your open non-draft PRs.

---

## Knowledge Capture

**Plugins required:** yellow-core

### Manual Capture

```text
/flow:compound [brief context]
```

Run after solving a significant problem. The `knowledge-compounder` agent
uses six parallel analyses to draft a solution, a memory entry or both.
The command shows the proposed paths and contents and asks before saving.
Cancel or leave the question unanswered to keep the drafts unsaved.

### Capture during review

For P0, P1 or P2 findings, interactive `/review:pr` calls `/flow:compound`
for a preview and a decision. Report-only runs skip compounding entirely.

Non-interactive runs stage findings instead, and nobody is asked before those
are saved. Once enough are waiting, or the oldest is old enough, a background
run at session start can write eligible ones to solution docs and `MEMORY.md`.
Run `/compound:review-staged` to go through them yourself first.

After the last PR, `/review:all` offers one preview per eligible PR. Saved
files inside the repository stay uncommitted on the last PR's branch. Check and
commit them before the next review command. `MEMORY.md` is in Claude's local
project memory outside the checkout, so there is nothing to commit for it.

---

## Stack Maintenance

**Plugins required:** the stacked-PR provider `/stack:status` reports
(`gt-workflow` on `READY_GRAPHITE`, `github-workflow` on `READY_GITHUB`)

### Daily Sync

| Step     | `READY_GRAPHITE`               | `READY_GITHUB`        |
| -------- | ------------------------------ | --------------------- |
| Sync     | `/gt-sync`                     | `/github-stack:sync`  |
| Navigate | `/gt-nav`                      | `/github-stack:nav`   |
| Amend    | `/gt-amend` or `/smart-submit` | `/github-stack:amend` |

1. **Sync.** **`/gt-sync`** pulls latest from trunk, restacks branches, and
   cleans up merged PRs. **`/github-stack:sync`** pulls trunk, cascade-rebases
   the local stack onto it, and pushes every stack branch (`gh stack sync`
   pushes atomically with `--force-with-lease`) before syncing PR state — it
   updates remote branches, not just the local stack (pruning merged branches
   needs confirmation).

2. **Navigate.** **`/gt-nav`** visualizes the Graphite stack and moves between
   branches. **`/github-stack:nav`** checks out a stack number, PR, URL, or
   branch via `gh stack checkout`.

3. **Amend.** **`/gt-amend`** audits, amends, and re-submits the current
   Graphite branch. Use `/smart-submit` for larger Graphite changes.
   **`/github-stack:amend`** folds working-tree changes into the current commit
   and re-submits with `gh stack submit`. There is no GitHub `/smart-submit`.
