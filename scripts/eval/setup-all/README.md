# /setup:all command-spine fixture

CLAUDE-216 uses one before/after gate per command. This fixture exercises the
setup dashboard and the user decision at Step 3. It runs with Linux bubblewrap,
Bash, Git, Node, awk, Python 3 and a local Claude CLI. It needs no model
account, host credentials or marketplace installation.

## Run a pair

Run the same harness from a checkout containing it. Point `--plugin` at the
`plugins/yellow-core` directory in each trusted worktree. The archive paths must
be new, outside the repository.

```sh
python3 -m unittest discover -s scripts/eval/setup-all -v
python3 scripts/eval/setup-all/loopback.py --plugin "$base_plugin" --archive "$run_dir/first"
python3 scripts/eval/setup-all/loopback.py --plugin "$candidate_plugin" --archive "$run_dir/second"
```

Each run writes the Claude event stream, including a partial trace if the CLI
fails terminal validation. Successful runs add a per-case summary. Source hashes
identify the command entry and the executed dashboard. Use two identical builds
first to calibrate the fixture. A changed implementation that moves the
dashboard into a script needs a build selector for that script before
comparison; the runner errors on a missing or ambiguous dashboard.

## What each case exercises

The runner executes the chosen build's real dashboard shell block inside a
disposable Git checkout, with a separate HOME, no network and a fixed
`claude plugin list --json`. It grades the expected state of every catalog
plugin and compares the checkout and home, including file modes, symlinks and
empty directories. The sandbox mounts the Node and awk executables selected by
the caller's PATH read-only. The real CLI then expands the full typed
`/yellow-core:setup:all` command in a separate fixture. A loopback model uses
Read to load that dashboard, asks through the host's actual AskUserQuestion
protocol and dispatches an inert setup Skill only in the approval case. The
staged command body is unchanged; its launcher controls tools, plugin hooks and
server access.

| Initial state                                  | Input            | Required outcome                                                                  |
| ---------------------------------------------- | ---------------- | --------------------------------------------------------------------------------- |
| Zero enabled plugins, with a stale cache entry | None             | Report zero installed rows in the dashboard and stop without invoking setup.      |
| Yellow-debt enabled, yellow-review disabled    | Skip for now     | Observe the answer and stop without invoking either setup.                        |
| Same installation                              | Run all 1 setups | Observe explicit consent first and successfully enter only the yellow-debt setup. |

Before replay, the grader follows active `Read` instructions in the chosen
build. It skips HTML comments, fenced examples and indented code. The grader
checks the consent instructions, menu, skip behavior and restriction to selected
plugins. The digest in `loopback.py` pins the active decision and dispatch
sections. Review all consent transitions before updating it. The returned
dashboard must match the fixture bytes and identify exactly one CLI source
within the installed section. A successful setup requires the host’s matching
Skill result and its immediately associated synthetic user message. The
grader validates the host’s actual question and options before answering. The
scripted model and the trace grader both require the exact question and answer
pair in a successful tool result. A menu echo cannot authorize a setup. The CLI
must produce one successful result and exit cleanly. Scripted responses follow
completed tool IDs, so a transport retry of a turn receives the same action.
Negative controls reject an early, repeated or unselected dispatch and purported
approval in assistant prose. The sandbox executes the dashboard before the
scripted Claude run. Tool selection, MCP discovery, setup completion and model
adherence are outside this offline measurement.

On `ac1c055be`, two unchanged-build runs each passed all three cases using
Claude Code 2.1.335. Both kept the caller files unchanged and invoked setup only
after the affirmative answer. The loopback model's tokens are synthetic.

## Live gate before a production edit

For the setup slice, use these same install and decision states with the real
model choosing its actions from the complete command in an isolated interactive
profile. Include dashboard failure, unavailable references, and cancellation
after one completed setup. Archive actual tool-use order, stop and finish
markers, changes to fixture state, orchestrator input tokens and model/effort
settings. Follow the repository's
[eval gate](../../../CONTRIBUTING.md#eval-gate): two unchanged-build baselines,
three repetitions per case, then register the measured noise floor and pass bar
in the PR **before editing the command**. Require preserved consent, state
isolation and stop behavior in every run. A context-saving claim must clear
baseline-to-baseline variation.

The council change already landed in
[PR #1994](https://github.com/KingInYellows/yellow-plugins/pull/1994). Register
a separate baseline and acceptance bar for each remaining slice:

| Slice                      | Acceptance to register                                                                                                                                                          |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/review:pr`               | On a stable review pipeline, preserve report-only and apply boundaries using the existing review-intent fixture; grade findings and controls against the review corpus.         |
| `/flow:work`               | Preserve missing-input stops, provider selection, explicit submit decisions and recovery of already committed or submitted work.                                                |
| `/linear:delegate`         | Preserve unavailable-provider stops and selected-provider handoff with inert service adapters; no real external assignment during calibration.                                  |
| PR resolution              | Retain the resolve corpus's dispositions, verification, destructive-action confirmations and refusal paths.                                                                     |
| Each external review agent | Use the review agent list in [the council roster](../../../scripts/council-roster.json) to measure findings, redaction, compact returns, stops and input tokens on fixed cases. |

Keep the must-hold rules in the first 5,000 tokens of each entry and load its
references when entering the governed step. Record separately any states the
fixture or the live sample did not exercise.
