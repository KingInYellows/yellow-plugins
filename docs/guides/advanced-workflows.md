# Advanced Workflows

Complex multi-plugin chains, credential requirements, and customization
patterns. Read [Common Workflows](./common-workflows.md) first.

---

## Product to Code Pipeline

Use yellow-linear with Linear OAuth and one of these providers.

| Provider | Setup |
| --- | --- |
| yellow-cursor (preferred remote) | Use a stored Cursor login or `CURSOR_API_KEY`. Run `/cursor:setup` to check credentials and the SDK. |
| yellow-devin (legacy remote) | Set `DEVIN_SERVICE_USER_TOKEN` and `DEVIN_ORG_ID`. |
| yellow-agy (local) | Sign in to the Antigravity CLI with Google AI Pro, run `/agy:setup` and supply an owner-written grant covering the issue. |

### Chain

```text
/linear:create → /linear:delegate → /cursor:status, /devin:status or /agy:approve
```

### Step by Step

1. **`/linear:create`** — Capture the spec or feature request as a Linear
   issue (write the PRD in your product tool of choice first; paste the
   relevant requirements into the issue description).

2. **`/linear:delegate`** — The command selects the enabled remote provider
   or uses yellow-agy if no remote provider is enabled and the local agent is
   ready. Use `--provider agy` to select the local agent explicitly.

3. For remote work, use the returned ID with `/cursor:status --agent-id <agentId>`
   or `/devin:status [session-id]`. For a local task in `PLAN_PENDING`, review
   the plan and run `/agy:approve --task <localId>` only if you approve the edits.

### Graceful Degradation

| Missing Credential | Effect | Alternative |
|---|---|---|
| Linear OAuth | `/linear:create` fails | Create issues manually |
| Provider credential | `/linear:delegate` fails | Implement manually via `/flow:work` |

### Without Linear

Skip steps 2-3. Use `/flow:plan` to break the spec into implementation
tasks, then `/flow:work` to implement.

---

## Technical Debt Lifecycle

**Plugins required:** yellow-debt
**Optional:** yellow-linear (for `/debt:sync`), a `remote-agent` provider (for delegation)

### Chain

```
/debt:audit → /debt:triage → /debt:fix → /debt:sync → /linear:delegate
```

### Step by Step

1. **`/debt:audit`** — Run 5 parallel scanner agents (AI patterns, complexity,
   duplication, architecture, security debt). Produces findings in
   `todos/debt/`. Takes 1-3 minutes for medium codebases.

2. **`/debt:triage`** — Interactively review each finding. Presented in severity
   order (critical first). Accept, reject, or defer with reason. Decisions are
   atomic and persist if interrupted.

3. **`/debt:fix`** — Agent-driven remediation of a specific accepted finding.
   The debt-fixer agent works in its own worktree. The command shows the diff
   and asks before it applies and commits the fix. **One finding at a time** — for batch processing, triage first to
   mark multiple findings as "ready", then run fix on each sequentially.

4. **`/debt:sync`** — Push accepted (ready) findings to Linear as issues.
   Requires yellow-linear.

5. **`/linear:delegate`** — Optionally delegate specific debt issues to a remote agent.

### Monitoring

The yellow-debt SessionStart hook automatically reminds you about high/critical
findings at the start of each session:
`[yellow-debt] N high/critical debt finding(s) pending triage. Run /debt:status for details.`

Use `/debt:status` at any time for a dashboard of current debt levels.

---

## Research to Implementation

**Plugins required (chain):** yellow-research + yellow-core
**Standalone:** yellow-research alone (for research without plan/work) or yellow-core alone (for plan/work without deep research)

### Deep Research Chain

```
/research:deep → /flow:brainstorm → /flow:plan → /flow:work <plan-path>
```

1. **`/research:deep`** — Multi-source deep research saved to
   `docs/research/<slug>.md`. Use for comprehensive reports, competitive
   analysis, or technology evaluation.

2. **`/flow:brainstorm`** — Reference the research output file when
   starting the brainstorm. The brainstorm command auto-detects brainstorm docs
   but does not auto-detect research files — mention the path explicitly.

3. **`/flow:plan`** — Transform brainstorm into actionable plan. The plan
   command auto-detects the most recent brainstorm doc.

4. **`/flow:work plans/YYYY-MM-DD-<topic>-plan.md`** — Execute the
   plan. Pass the file path explicitly.

### Quick Research (No Files)

```
/research:code <query>
```

Returns an inline answer with code examples. No files created. Use for quick
lookups during active development.

---

## Cross-Plugin Orchestration

### Combining 3+ Plugins

Example: Feature with research, implementation, review, and tracking.

```
/research:deep "state management patterns"
/flow:brainstorm
/flow:plan
/gt-stack-plan
/flow:work plans/...
/smart-submit
/review:pr
/review:resolve
/linear:sync
```

### Plugin Load Order

Plugins load independently. Hooks run in parallel at SessionStart. Commands from
any plugin can be used at any time. Cross-plugin agent references (e.g.,
yellow-review using yellow-core's security-sentinel) degrade gracefully — the
spawning command logs a warning if the target agent's plugin is not installed.

---

## Hook Customization

### Available Hook Events

| Event | When | Plugins Using It |
|---|---|---|
| SessionStart | Session begins | yellow-ci, yellow-core, yellow-debt, yellow-morph, yellow-research, yellow-review, yellow-ruvector, yellow-semgrep |
| UserPromptSubmit | Before each user prompt | (none in this marketplace) |
| PreToolUse | Before tool executes | gt-workflow and github-workflow (stacked-PR command guards), yellow-ruvector |
| PostToolUse | After tool executes | gt-workflow, github-workflow, yellow-ruvector |
| PreCompact | Before context compaction | yellow-core |
| Stop | A response ends | yellow-core |

Each plugin's `README.md` describes what its hooks do.

### Hook Patterns

**Blocking hook** (PreToolUse): Exit code 2 blocks the tool call. Use for
hard rules like "never use `git push`".

**Warn-only hook** (PostToolUse): Output a `systemMessage` but always
`"continue": true`. Use for soft suggestions like "consider conventional
commits".

**Reminder hook** (SessionStart): Check for pending state and output context.
Budget: 2-3 seconds. Always exit with `{"continue": true}`.

### Adding Project-Specific Hooks

Add hooks to your project's `.claude/settings.json` under the `"hooks"` key:

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          {
            "type": "command",
            "command": "bash .claude/hooks/my-hook.sh",
            "timeout": 10
          }
        ]
      }
    ]
  }
}
```

Hooks must output valid JSON: `{"continue": true}` or
`{"continue": true, "systemMessage": "..."}`.

---

## Devin Delegation Patterns

**Plugins required:** yellow-devin
**Optional:** yellow-linear (for enriched delegation)

### Two Delegation Paths

**`/linear:delegate`** (enriched):
- Starts from a Linear issue with full context
- Devin receives issue title, description, acceptance criteria, and related
  issues
- Use when the task is already tracked in Linear

**`/devin:delegate`** (freeform):
- Starts from a text prompt
- You provide all context directly
- Use for ad-hoc tasks not tracked in Linear

### Session Management

After delegation:
- **`/devin:status`** — Check progress
- **`/devin:message`** — Send follow-up context
- **`/devin:cancel`** — Stop a running session
- **`/devin:archive`** — Clean up completed sessions

### Best Practices

- Provide clear acceptance criteria in the delegation prompt
- Include file paths and relevant context
- Check status periodically rather than waiting for completion
- Use `/devin:message` to course-correct if Devin goes off track
