---
name: linear:sync
# prettier-ignore
description: "Sync the current branch with its Linear issue, link its PR or update issue status."
argument-hint: '[issue-id]'
allowed-tools:
  - Bash
  - Read
  - AskUserQuestion
  - ToolSearch
  - Skill
  - mcp__plugin_yellow-linear_linear__get_issue
  - mcp__plugin_yellow-linear_linear__save_issue
  - mcp__plugin_yellow-linear_linear__list_issue_statuses
  - mcp__plugin_yellow-linear_linear__save_comment
  - mcp__plugin_yellow-linear_linear__list_comments
---

# Sync Branch with Linear Issue

Load issue context, link PRs, and update status for the current branch's Linear
issue.

Prefer native Linear GitHub automation for the default branch/PR linking and
status flow. Use this command when you need richer issue context, a manual
repair path, or a fallback because native automation is unavailable.

## Workflow

### Step 1: Resolve Issue ID

Determine the issue ID to sync:

1. **If `$ARGUMENTS` provided:** Extract the issue ID by matching
   `[A-Z]{2,7}-[0-9]{1,6}` within `$ARGUMENTS` (first match with no
   letter or digit directly before or after it). Also check if
   `$ARGUMENTS` contains `--after-submit` and note the flag for Step 5. If no
   issue ID can be extracted, report format error and stop.
2. **Otherwise:** Extract from current branch name:
   ```bash
   git branch --show-current
   ```
   Match pattern `[A-Z]{2,7}-[0-9]{1,6}` (case-sensitive) anywhere in the branch
   name. Use the first match with no letter or digit directly before or after it.

   With no match, try the last path segment for a lowercase ID, as in the
   branch names Linear copies: `[A-Za-z]{2,7}-[0-9]{1,6}` at its start, followed
   by `-` or the end of the name, uppercased. It may be an ordinary name such as
   `fix-12`, so it counts only if `get_issue` returns an issue with exactly that
   identifier. If there is no such issue, treat the branch as having no ID; if
   the call fails for another reason, report the failure and stop. The match may
   still be an unrelated issue, so confirm it with the user via AskUserQuestion
   before Step 4.

If no issue ID found, ask user via AskUserQuestion.

### Step 2: Validate Issue Exists

**Security requirement (C1):** Before any operations, call
`mcp__plugin_yellow-linear_linear__get_issue` with the extracted ID to verify:

- The issue exists
- It belongs to the user's workspace

If validation fails, report the error and stop before writing anything to
the unverified issue.

### Step 3: Display Issue Summary

Present the issue context:

- **Identifier** (e.g., ENG-123)
- **Title**
- **Status** (current workflow state)
- **Priority**
- **Assignee**
- **Description** (full text for coding reference)

Fetch recent comments (up to 5) via `mcp__plugin_yellow-linear_linear__list_comments`
and display them for context.

### Step 4: Check for PR

Check if a pull request exists for the current branch:

```bash
gh pr view --json url,title,state,mergedAt,number 2>/dev/null
```

Note: This works for Graphite-created PRs since they are GitHub PRs underneath.
Graphite's merge queue closes PRs that landed, so a `CLOSED` PR with `mergedAt`
null may be merged. Before calling it closed, load the `linear-workflows` skill
with the Skill tool and apply its "Merged-PR detection": run
`"${CLAUDE_PLUGIN_ROOT}/scripts/pr-landed.sh"` with the repository
(`gh repo view --json nameWithOwner --jq .nameWithOwner`) and the `number` from
the output above, both written as literals in the call, and bind `landed` from
the `landed=` line it prints.

- **If PR exists:** Check the comments fetched in Step 3 for an existing PR link
  comment matching this PR URL. If already linked, no comment is needed.
  Otherwise prepare this comment, but write nothing yet. Step 5 decides:
  ```
  PR linked: [PR Title](PR URL) — State: open/merged/closed
  ```
  (a `CLOSED` PR with `landed=yes` is shown as merged)
- **If no PR:** Note that no PR exists yet. Suggest creating one via the
  active stacked-PR provider (see `/stack:status`).

### Step 5: Link the PR and Update Issue Status

Query valid workflow statuses via
`mcp__plugin_yellow-linear_linear__list_issue_statuses` for the issue's team.

Determine the appropriate status transition:

- If PR exists and is **open** → suggest "In Review" status
- If PR exists and is **merged** (including a `CLOSED` PR with `landed=yes`) →
  suggest "Done" status
- If PR exists and is **closed** with `landed=no` or `landed=unknown` → say so
  ("closed without merge" or "closed, landing unverified" with the script's
  reason); suggest no transition
- If no PR and status is early (Backlog/Triage) → suggest "In Progress" status

**Two-tier safety model** (see `linear-workflows` skill):

- **Tier 1 transitions** (`→ In Progress`, `→ In Review`, `In Review → In
  Progress`): If `--after-submit` flag is set (from Step 1) AND a PR exists for
  the current branch (verified in Step 4), auto-apply the transition and report:
  "Updated <ISSUE-ID> to <status>." No confirmation needed. If `--after-submit`
  is set but no PR exists, fall back to `AskUserQuestion` (treat as manual
  invocation). If invoked manually (no `--after-submit`), present the suggestion
  via `AskUserQuestion`.
- **Tier 2 transitions** (`→ Done`, `→ Cancelled`, `→ Backlog`): Always present
  via `AskUserQuestion` and require explicit confirmation, regardless of
  invocation context.

If the issue is already in the suggested target status (e.g., already "In
Review" when suggesting "In Review"), skip the transition silently.

**One question covers every write.** When a transition needs `AskUserQuestion`
and Step 4 prepared a comment, name both in the question and offer
[Link PR and move to <status>], [Link PR only], [Move to <status> only] and
[Cancel]. On Cancel, a dismissed question or an unclear answer, write nothing:
no comment and no status. When no question is needed, because the transition is
auto-applied or there is none to make, add the comment without asking.

Then write what was settled, in this order:

1. The comment, via `mcp__plugin_yellow-linear_linear__save_comment`, with the
   issue `id` as `issueId` and the prepared text as `body`.
2. The status, via `save_issue`, with the issue `id` and the new status `id` as
   `state`.

**Note:** When invoked programmatically from `/flow:work` after PR
submission (via Skill tool), the caller passes `--after-submit` to enable Tier 1
auto-apply. This preserves existing manual behavior while enabling automation.

### Step 6: Summary

Display sync summary:

- Issue ID + title
- Status change (if any)
- PR link added (if any)
- Recent comments loaded for context

## Error Handling

- **No branch detected:** Must be in a git repository on a named branch

See `linear-workflows` skill for common error handling patterns (authentication,
rate limiting, issue resolution).
