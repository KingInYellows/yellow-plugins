---
name: browser-test:report
description: "Generate a test report from the most recent results. Use when user says \"generate report\", \"show test results\", \"create test report\", or wants to view or share the results of a previous test run."
argument-hint: ''
allowed-tools:
  - Bash
  - Read
  - Write
  - AskUserQuestion
  - Agent
---

# Generate Test Report

Create a formatted markdown report from the most recent browser test results.

## Workflow

### Step 1: Find Results

Check for `test-reports/results.json`.

If not found: "No test results found. Run `/browser-test:test` or
`/browser-test:explore` first."

Then take the run lock, so that no test run replaces the results meanwhile:

```bash
bash "${CLAUDE_PLUGIN_ROOT}/lib/browser-test-run.sh" take
```

On `busy:`, ask with AskUserQuestion: "A browser test has been running here since
{since}. Is it still running?" [Yes, stop here] [No, it was left behind]. Only on the
second answer run `take '<busy id>'`. On anything else, stop.

### Step 2: Generate Report and Offer Issues

Read `${CLAUDE_PLUGIN_ROOT}/references/report-and-issues.md` and follow it, with
`${CLAUDE_PLUGIN_ROOT}` as `<plugin-root>`.

### Step 3: Display Summary

Whatever the outcome of Step 2, release the lock with the ID from `run:`:

```bash
bash "${CLAUDE_PLUGIN_ROOT}/lib/browser-test-run.sh" release '<id>'
```

Show the report file path, a brief summary of results and any issue links.

## Error Handling

| Error                     | Action                                                                       |
| ------------------------- | ---------------------------------------------------------------------------- |
| No results.json found     | "No test results. Run `/browser-test:test` or `/browser-test:explore` first" |
| results.json is malformed | "Results file is corrupted. Re-run tests with `/browser-test:test`"          |
| gh CLI not available      | "Drafts are in `test-reports/issues.md`. Install gh: https://cli.github.com/"  |
