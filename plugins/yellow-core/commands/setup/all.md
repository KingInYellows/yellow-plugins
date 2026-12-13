---
name: setup:all
# prettier-ignore
description: "Use after installing marketplace plugins or when one reports missing setup. Checks prerequisites, MCP visibility, env vars and plugin status, then offers setup for each plugin that needs it."
argument-hint: ''
allowed-tools:
  - Bash
  - Read
  - Skill
  - AskUserQuestion
  - ToolSearch
---

# Set Up Marketplace Plugins

Check installed marketplace plugins and offer only the setups the user selects.
Do not install plugins or switch providers. Keep each setup inside this workflow.
A setup's reply returns control here. After the last one, refresh the dashboard
in Step 5 before reporting results. Never expose credential values.

Read each required reference yourself when entering its step. An earlier
read or one by another agent does not count. On failure, stop before the
action and report the exact path. Never reconstruct missing instructions.

## Workflow

### Step 1: Dashboard Check

Run this block in one Bash call from the current directory. If it fails, stop
and report "Dashboard check failed. Verify shell environment." Include the path
if the script is unavailable. Do not reconstruct or read the script as a prompt.

```bash
case "${CLAUDE_PLUGIN_ROOT:-}" in
  /*) ( . "${CLAUDE_PLUGIN_ROOT}/lib/setup-all-dashboard.sh" ) ;;
  *) printf '%s\n' 'Missing absolute yellow-core plugin root' >&2 && false ;;
esac
```

### Step 1.5: Session MCP Visibility (ToolSearch probes)

<!-- setup-all-toolsearch-probes:start -->

Run four ToolSearch probes to capture current-session MCP visibility:

- `list_teams`
- `parallel__createDeepResearch`
- `ceramic_search`
- `COMPOSIO_SEARCH_TOOLS`

Record whether these exact tools are present in the results:

- `mcp__plugin_yellow-linear_linear__list_teams`
- `mcp__plugin_yellow-research_parallel__createDeepResearch`
- `mcp__plugin_yellow-research_ceramic__ceramic_search`
- `mcp__plugin_yellow-composio_composio-server__COMPOSIO_SEARCH_TOOLS`
<!-- setup-all-toolsearch-probes:end -->

ToolSearch reflects current-session visibility only. If a plugin was installed
after the session started, the tool may remain invisible until Claude Code is
restarted.

### Steps 1.6 + 1.7: Credential Status Files and Plugin Version Drift

Read
`${CLAUDE_PLUGIN_ROOT}/references/setup-all/credential-status-and-version-drift.md`
and run both probes as written. A credential status file, when present, takes
precedence over shell evidence. The version check uses a 24-hour cache.
Do not infer readiness from missing evidence.

### Step 2: Classify Plugin Status

Classify each installed plugin as **READY**, **PARTIAL**, or **NEEDS SETUP**.

If Step 1 printed `plugin_cache: NOT FOUND` OR
`plugin_cache_warning: unable to inspect plugin cache` (both only appear when
`claude plugin list --json` could not be read either), STOP before classifying:
in both branches no installed-status lines were emitted, so installed state is
unknown for every plugin — do NOT read the absence of a plugin's line as
`NOT INSTALLED`. Report the matching cause — "Plugin cache directory not found
at ~/.claude/plugins/cache — cannot determine installed plugins. Fix the cache
path (or reinstall plugins) and re-run /setup:all." or "Plugin cache exists but
cannot be inspected (need python3 or jq) — install one and re-run /setup:all." —
and stop.

If a plugin shows `NOT INSTALLED` in the Installed Plugins section, classify it
as **NOT INSTALLED** and skip all other checks for that plugin. A `NOT INSTALLED
(stale copy in plugin cache only)` row is the same: the plugin is not in
`claude plugin list`, so never classify it, never offer its setup, and at most
mention that `/plugin` can clear the leftover copy. `NOT INSTALLED
(installed for another project)` is also not installed here, but the cached
copy belongs to a project- or local-scope install in another repository:
never suggest clearing it, which would break that repository. If a plugin shows `NOT
ENABLED`, classify it as **DISABLED**, skip all other checks, and never offer
its setup; wherever a rule below requires another plugin to be "installed",
`NOT ENABLED` counts as not installed. If `plugin_source` names the plugin
cache, say in the summary that installed state may include stale copies
because `claude plugin list --json` could not be read.

`stack_probe_target` says which stacked-PR provider's CLI Step 1 probed
(`/stack:status` uses the same rule). When it is `github`, the `gt`,
`gt_mcp_check` and `gt_trunk` rows read `SKIPPED (stack provider is github)`;
when it is `graphite`, the `gh_stack_ext` and `gh_stack_git` rows read
`SKIPPED (stack provider is graphite)`. A skipped row is not a failure: never
report the other provider as needing setup because of it, and never run `gt`
or `gh stack` yourself to fill the gap.

If all rows are NOT INSTALLED, go directly to the no-plugins branch of Step 3.
Otherwise use the following rules before displaying or offering anything.

Read `${CLAUDE_PLUGIN_ROOT}/references/setup-all/classification.md` and apply its
rules and dashboard order. Include DISABLED and NOT USED in the display only.
Apply Step 2.5 before counting or offering any setup.

### Step 2.5: Alternative Provider Groups

Some marketplace plugins are **alternative providers** of the same capability:
interchangeable implementations, of which exactly one may be enabled at a time.
Several may be installed — that is normal and supported — but enabling more than
one is a conflict, not a redundancy.

<!-- setup-all-provider-groups:start -->

- `stacked-pr` (mutually exclusive: exactly one enabled)
  - `gt-workflow` → `graphite`
  - `github-workflow` → `github`
- `remote-agent` (mutually exclusive: exactly one enabled)
  - `yellow-cursor` → `cursor`
  - `yellow-devin` → `devin`
  - `yellow-jules` → `jules`
  <!-- setup-all-provider-groups:end -->

`scripts/validate-provider-groups.js` gates this list against the
`capabilityProvider` declarations in `catalog/plugins/*.json`, so it cannot
drift from the marketplace silently.

**Never ask the user to configure more than one member of a group.** Every
member appears in the dashboard, because all can be installed and their
readiness is worth reporting. Only the **enabled** one is offered for setup:

1. Determine the group's enabled member. For `stacked-pr`, use `/stack:status`
   (or the `stack-provider-router` skill). For `remote-agent`, read Step 1's
   `remote_agent_state` row: the dashboard already ran
   `lib/remote-agent-provider-state.js classify` (the classifier
   `/linear:delegate` uses) with the cursor, devin, jules and agy tooling
   probes, so `PARTIAL_TOOLING` is reachable; its `detail` is on the
   `remote_agent_detail` row. `UNKNOWN` means the classifier could not run;
   treat it like a missing yellow-core (item 5). Do not infer either group's
   active member from which CLI happens to be on PATH.
2. Offer setup for that member only. Show every other member's row with its
   status and the annotation `(alternative provider — not enabled)`.
   <!-- setup-all-remote-agent-states:start -->
3. If the group's state is not one of its READY states or `PARTIAL_TOOLING` —
   `stacked-pr`: not `READY_GRAPHITE`, `READY_GITHUB`, or `PARTIAL_TOOLING` (no
   provider enabled, both enabled, an intent mismatch, an unparseable
   `.yellow-stack.yml` i.e. `CONFIG_INVALID`, or a managed-scope conflict);
   `remote-agent`: not `READY_CURSOR`, `READY_DEVIN`, `READY_JULES`, `READY_AGY`
   (no remote-agent provider is enabled, but the local agent yellow-agy is; it
   sits outside the group's exactly-one rule), or `PARTIAL_TOOLING`
   (`UNSELECTED`, `CONFLICT`, or `CONFIG_INVALID`) — do **not** pick one. For
   `stacked-pr` `UNSELECTED`, say that `/stack:select github` is recommended for
   new work; that is still the user's choice. Report
   the state and its `detail` (fenced as untrusted, same as `/stack:status` and
   `/linear:delegate` do), and point at `/stack:select` for `stacked-pr` (or,
   for `CONFIG_INVALID`, at fixing/removing `.yellow-stack.yml` by hand first) —
   `remote-agent` has no switch command in v1, so for that group just report
   which provider(s) need to be enabled/disabled by hand. There is no fallback
   between providers in either group.
   <!-- setup-all-remote-agent-states:end -->
4. If the state is `PARTIAL_TOOLING`, the enabled provider is not ambiguous —
   only its tooling is missing. Offer that provider's own setup command rather
   than a provider-switch command (which only changes plugin enablement and
   cannot install missing tooling): `/gt-workflow:gt-setup` for `gt-workflow`,
   `/github-stack:setup` for `github-workflow`, `/cursor:setup` for
   `yellow-cursor`, `/devin:setup` for `yellow-devin`, `/jules:setup` for
   `yellow-jules`, `/agy:setup` for `yellow-agy`.
5. If `yellow-core` is not installed, neither group's status can be determined
   (both classifiers live in `plugins/yellow-core/lib/`): report every member's
   readiness, annotate that the active provider could not be determined for
   either group, and offer neither.

### Step 3: Decision — Interactive Setup

Wait for a positive AskUserQuestion answer before any Skill call. A missing,
ambiguous or cancelled answer selects nothing. Stop and show the dashboard.
Never treat the initial request to check readiness as consent.

**If 0 marketplace plugins are installed (all are NOT INSTALLED):**

Display: "No marketplace plugins are installed. Install plugins first, then run
`/setup:all` again." Stop.

**If all installed plugins are READY** (ignoring DISABLED and NOT USED rows,
which never need setup):

Display: "All installed plugins are configured." If any plugins are NOT
INSTALLED, also display: "X plugin(s) not installed: [list]." If any are
DISABLED or NOT USED, list them too, with their detail.

If `yellow-core` is installed, use AskUserQuestion with options:

- "Run statusline refresh"
- "Done"

If the user chooses "Run statusline refresh", invoke `Skill` with
`skill: "statusline:setup"` and continue to Step 5. For "Done", stop.

If `yellow-core` is not installed, stop after the summary.

**If 1+ installed plugins are NEEDS SETUP or PARTIAL:**

Count only installed plugins that are not READY. Exclude NOT INSTALLED,
DISABLED and NOT USED plugins from the count and from selection lists. Also exclude the non-enabled member of
any alternative provider group (Step 2.5) — it is reported, never offered, and
must not inflate the "N plugins need attention" count. Use AskUserQuestion:

"N plugins need attention. How would you like to proceed?"

- "Run all N setups"
- "Pick which to run"
- "Skip for now"

If the user picks **"Pick which to run"**, ask a second question with
AskUserQuestion. Offer only the eligible plugins counted above. Wait for the
explicit subset before calling Skill. Label each option with the plugin name plus its
detail.

If the user picks **"Skip for now"**, display the dashboard summary and stop.

### Step 4: Sequential Interactive Setups

For each selected plugin, invoke the corresponding setup command via the Skill
tool in this fixed order:

<!-- setup-all-delegated-commands:start -->

1. `gt-workflow:gt-setup`
2. `github-stack:setup`
3. `ruvector:setup`
4. `morph:setup`
5. `cursor:setup`
6. `devin:setup`
7. `jules:setup`
8. `agy:setup`
9. `semgrep:setup`
10. `research:setup`
11. `linear:setup`
12. `debt:setup`
13. `ci:setup`
14. `review:setup`
15. `browser-test:setup`
16. `docs:setup`
17. `composio:setup`
18. `codex:setup`
19. `council:setup`
20. `goal:setup`
21. `claudemod:setup`
22. `statusline:setup`
<!-- setup-all-delegated-commands:end -->

Only invoke setups for plugins the user selected. Use the exact command
names below, including the plugin prefix if the session lists it (for
example, `yellow-debt:debt:setup`). Never invoke both members of a provider group
in one run (Step 2.5).

<!-- setup-all-plugin-command-map:start -->

- `gt-workflow` → `gt-workflow:gt-setup`
- `github-workflow` → `github-stack:setup`
- `yellow-ruvector` → `ruvector:setup`
- `yellow-morph` → `morph:setup`
- `yellow-cursor` → `cursor:setup`
- `yellow-devin` → `devin:setup`
- `yellow-jules` → `jules:setup`
- `yellow-agy` → `agy:setup`
- `yellow-semgrep` → `semgrep:setup`
- `yellow-research` → `research:setup`
- `yellow-linear` → `linear:setup`
- `yellow-debt` → `debt:setup`
- `yellow-ci` → `ci:setup`
- `yellow-review` → `review:setup`
- `yellow-browser-test` → `browser-test:setup`
- `yellow-docs` → `docs:setup`
- `yellow-composio` → `composio:setup`
- `yellow-codex` → `codex:setup`
- `yellow-council` → `council:setup`
- `yellow-goal` → `goal:setup`
- `yellow-claudemod` → `claudemod:setup`
- `yellow-core` → `statusline:setup`
<!-- setup-all-plugin-command-map:end -->

Before each setup, display:

```text
--- Setup N of M: <plugin-name> ---
```

Wait for each Skill to finish. Return here even if it asks for a final response.
On cancellation stop all tool calls, including Step 5. Give a partial summary
from the original dashboard and completed replies. Include the result of
each completed setup and mark unverified changes unknown. Record any other
failure and continue with the next selection.

```text
<plugin-name> setup: FAILED (<error reason>)
```

### Step 5: Final Summary

After the final Skill returns, repeat Steps 1 through 2.5 once. Run a fresh
dashboard, repeat all four ToolSearch probes, read the credential and drift
reference again and rerun both probes. Read the classification rules again
for installed plugins. Apply the same failure stops. A setup acknowledgement
alone cannot establish readiness. If a refresh fails, report what ran and mark
the resulting status unknown. Never retry a setup automatically.

Show only status changes, counts and remaining issues.

```text
Setup Complete — Before/After
=============================

  Plugin               Before          After
  -------------------  -----------     -----------
  gt-workflow          NEEDS SETUP     READY
  yellow-research      NEEDS SETUP     PARTIAL
  yellow-linear        NEEDS SETUP     READY
  yellow-core          PARTIAL         READY

  Overall: X ready, Y partial, Z need setup
```

If any plugins still need attention, list them with their final detail:

```text
Still need attention:
  yellow-morph — PARTIAL (Morph API key not configured)
  yellow-review — PARTIAL (yellow-core not installed)
```

If all installed plugins are READY, display:

```text
All installed marketplace plugins are fully configured.
```
