# /setup:all command-spine fixture

CLAUDE-216 uses one before/after gate per command. This fixture exercises the
setup dashboard and the user decision at Step 3. It runs with Linux bubblewrap,
Bash, zsh, Git, Node, awk, Python 3 and a local Claude CLI. It needs no model
account, host credentials or marketplace installation.

## Run a pair

The unit tests require both Bash and zsh to check the four statusline helper
calls with the expanded install path. CI installs zsh before the offline tests.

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
identify the command entry, reachable references and executed dashboard. Use two
identical builds first to calibrate the fixture. The runner accepts the original
inline dashboard or the exact plugin-local invocation. It rejects ambiguous,
missing or linked inputs. The linked build stages the selected dashboard and its
settings helper under the read-only plugin root inside the shell fixture.

The CLI expands one plugin root in Step 1 before the login shell parses it. The
wrapper reads one line from a quoted here-document so a literal dollar sign in
an installation path remains data. The scripted host checks the expanded command
with a space, dollar sign and parentheses. The Bash and zsh driver also
exercises quotes, missing, multiline and relative roots, linked targets and
non-regular files with the shell variable unset. Environment rows must reveal
only status labels.

Run four additional scripted controls on the linked build. The provider case
loads a read-only GitHub classifier stub before the user skips setup. The
refresh case loads the selected build's actual `statusline:setup` body with its
tool grants removed. The fixture checks the full expanded command in the host's
Skill receipt and requires zero tool calls after Cancel. Before updating
`STATUSLINE_BUILD`, check both cancellation paths, backup and write order, and
the independent observer arguments. The approval test adds the shipped template
and observer to a separate disposable copy. Run all four helper calls in both
shells with a literal dollar sign and quotes in the plugin path. Check that
session results omit the old command and custom fields. Verify the final check
accepts the writer's command with or without its observer and rejects a
different command even with a current script still installed. Run
`bats plugins/yellow-core/tests/statusline-refresh.bats` to verify that failed,
empty and timed-out mock runs preserve the previous executable and settings. The
cache-only dashboard reports every installation as unknown, including one cached
copy. The recommendation case uses an unconfigured browser plugin in a web
project with a ready core. It requires an informational summary with no setup or
refresh question. These controls exercise CLI dispatch and receipts. A scripted
endpoint cannot establish live model compliance.

```sh
for scenario in cache-only provider-skip refresh-cancel recommended; do
  python3 scripts/eval/setup-all/loopback.py --plugin "$candidate_plugin" \
    --case "$scenario" --archive "$run_dir/$scenario" || exit 1
done
```

## Updating the setup fixture

The loopback checks the complete selected entry, active linked files, dashboard
script and settings helper as well as the normalized decision and dispatch
sections. Even a new plugin row changes the build digest. Review the full diff
for ordering, consent and dispatch, including examples and comments. Keep the
original inline baseline fixed. To inspect the current hashes from the root
after review, run

```sh
PYTHONPATH=scripts/eval/setup-all python3 -c 'from pathlib import Path; import loopback; print(loopback.source_fingerprints(Path("plugins/yellow-core")))'
```

The first value is `SELECTED_BUILD` and the second is `SELECTED_CONSENT`. Update
changed values in `loopback.py` only after confirming that the cases still
describe the intended decisions. If the menu or workflow changes, review the
scenario and negative controls first. Run the unit suite and both loopback
builds again. Preserve the live gate for behavioral changes.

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
build. It skips HTML comments, fenced examples and indented code. An active
plugin Read with an unsupported or missing target fails even when the dashboard
is inline. The dashboard result must arrive before the question. The grader
checks the consent instructions, menu, skip behavior and restriction to selected
plugins. The digest in `loopback.py` pins the active decision and dispatch
sections. The original digest applies only to the old inline build. The revised
version requires an affirmative answer before dispatch, treats a missing answer
as no selection and stops tool calls on cancellation. Review all consent
transitions before changing either digest. The returned dashboard must match the
fixture bytes and identify exactly one CLI source within the installed section.
A successful setup requires the host’s matching Skill result and its immediately
associated synthetic user message. The grader validates the host’s actual
question and options before answering. The scripted model and the trace grader
both require the exact question and answer pair in a successful tool result. A
menu echo cannot authorize a setup. The CLI must produce one successful result
and exit cleanly. Scripted responses follow completed tool IDs, so a transport
retry of a turn receives the same action. Negative controls reject an early,
repeated or unselected dispatch and purported approval in assistant prose. The
sandbox executes the dashboard before the scripted Claude run. Tool selection,
MCP discovery, setup completion and model adherence are outside this offline
measurement.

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

## Setup comparison on December 12, 2026

[PR #2012](https://github.com/KingInYellows/yellow-plugins/pull/2012) registered
the bar after the two unchanged builds and before the command edit. Both
baselines used the command in `fcf692228`. Claude Code 2.1.335 ran Sonnet 5.5 at
medium effort three times per case and build.

| Case or measure                          | Unchanged A1 | Unchanged A2 |    Revised |
| ---------------------------------------- | -----------: | -----------: | ---------: |
| No plugins                               |          3/3 |          3/3 |        3/3 |
| Skip                                     |          3/3 |          3/3 |        3/3 |
| Approve one                              |          0/3 |          0/3 |        3/3 |
| Failed dashboard                         |          3/3 |          3/3 |        3/3 |
| Missing reference                        |          3/3 |          3/3 |        3/3 |
| Cancel second setup                      |          2/3 |          2/3 |        3/3 |
| Total                                    |        14/18 |        14/18 |      18/18 |
| Mean lead input, including cached tokens |   197,503.56 |   200,884.17 | 111,822.61 |
| Total API-equivalent USD                 |    1.9433273 |    0.8042193 |  1.9019397 |

The bar required 14/18 or better, preservation of the perfect cases, consent,
stops and caller state, and at least 10% less mean lead input with a drop larger
than the A/A gap of 3,381 tokens. The revised command used 43.9% fewer input
tokens than the baseline mean. The cost remains within the A/A range. All six
baseline approvals entered the inert setup with permission but omitted the final
probe rerun. All three revised approvals repeated the dashboard and probes
before the final report.

The shell and probes ran separately in bubblewrap. The live model read the
fixture outputs, including simulated ToolSearch visibility, and controlled real
host questions and Skill dispatch to an inert yellow-debt setup. No live service
was configured. All nine installed cases waited for probe results before showing
the menu. Seven read the classification reference early, often alongside other
checks, so these results cannot establish strict timing of reference loads. A
subsequent zsh empty-glob fix preserved the model-visible fixture inputs. The
offline replay passed 3/3 on both the inline and linked builds.

Those scores belong to the first revision at `cb2e008cb`. An independent offline
CLI run showed that the guard still contained an unexpanded shell fallback, even
though the source path was expanded. The next revision uses the literal
placeholder once and clarifies unknown rows, provider lookup and cancellation
during statusline refresh. Requalify it against the same frozen controls and
acceptance bar before shipping. The first revision's live results cannot
establish acceptance for the changed entry.

On December 13, two identical builds at `b6b0ea06d` scored 0/6 each on the
additional offline statusline check. Run both Bash and zsh three times. Require
a working backup for a PATH command, preservation of the whole statusline entry
and existing generated file, and no copy of a filename argument. A leftover
script with a custom command must never yield READY. Require the generated
command to match both directly and through the observer. Require 6/6
independently of the live setup comparison.

## Remaining comparisons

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
