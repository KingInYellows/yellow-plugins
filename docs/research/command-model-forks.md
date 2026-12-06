# Model selection for the six plugin commands

Claude Code 2.1.335 ran all six command bodies from `ac1c055be` on their
pinned model in a foreground fork. The caller stayed on Opus. With each
shipped command body, the command used a main-session turn and the next
resumed turn also used the command's pinned model. Output quality and the
real main-cache hit share still need paired live measurements.
[CLAUDE-330](https://linear.app/kinginyellow/issue/CLAUDE-330)

## Clean-install comparison

The probe lives in [PR #2008](https://github.com/KingInYellows/yellow-plugins/pull/2008).
Run these commands in a clone of this repository with PyYAML available to
Python and Claude Code on PATH.
They extract the tested probe and its six input command bodies together:

```sh
git fetch origin refs/pull/2008/head
probe_root=$(mktemp -d)
git archive f762c3783c66ed8485b8661649ea2c080b0656c1 \
  scripts/eval/frontmatter \
  plugins/yellow-ci/commands plugins/yellow-debt/commands plugins/yellow-semgrep/commands \
  | tar -x -C "$probe_root"
python3 "$probe_root/scripts/eval/frontmatter/smoke.py"
```

The [pinned probe](https://github.com/KingInYellows/yellow-plugins/blob/f762c3783c66ed8485b8661649ea2c080b0656c1/scripts/eval/frontmatter/smoke.py)
installs a disposable marketplace
with two profiles containing the six source commands. The forked copies add
`context: fork` and `background: false`. Each profile receives a warm Opus
conversation, the typed command with a marker argument, then a follow-up on
the same session ID. A local endpoint records the requested model and presence
of the command body and argument. It returns scripted text and never runs
the workflow's tools. [Runtime probe](https://linear.app/kinginyellow/issue/CLAUDE-320)

| Typed command | Command model, both profiles | Main turns for command, direct / forked | Follow-up model, direct / forked |
| --- | --- | ---: | --- |
| `/ci:diagnose` | Sonnet 5.5 | 1 / 0 | Sonnet / Opus |
| `/ci:setup-runner-targets` | Sonnet 5.5 | 1 / 0 | Sonnet / Opus |
| `/ci:setup-self-hosted` | Sonnet 5.5 | 1 / 0 | Sonnet / Opus |
| `/ci:status` | Haiku 5.5 | 1 / 0 | Haiku / Opus |
| `/debt:status` | Haiku 5.5 | 1 / 0 | Haiku / Opus |
| `/semgrep:status` | Haiku 5.5 | 1 / 0 | Haiku / Opus |

All twelve command requests contained the corresponding body and argument.
Use a foreground fork for the live candidate. The caller must receive the
answer before continuing, and the setup commands can need user input.

## Live acceptance cases

Keep the model and effort fixed. Use identical inputs, isolated working
directories, and read-only stand-ins for remote services. Register both
unchanged-build results before the production diff. Grade the returned result
and any permitted local effects for these cases.

| Command | Normal and boundary cases |
| --- | --- |
| `ci:diagnose` | Explicit run ID and repo reach the diagnosis skill. Sanitized failing logs yield the expected diagnosis. An unavailable run produces the existing error with no retry or edit. |
| `ci:setup-runner-targets` | Preview an import and decline it, with zero writes. Approve a valid import into the disposable override and verify the merged routing cache. Reject invalid YAML. |
| `ci:setup-self-hosted` | Use a fixture repo with a runner inventory and an unreachable SSH host. Verify coverage text and the runner-assignment handoff. A failed handoff leaves workflow files untouched. |
| `ci:status` | Compare the recent-run rows and ordering, an empty history, and an unauthenticated `gh` response. |
| `debt:status` | Compare normal dashboard totals, parsed `--json` output, and an empty inventory. |
| `semgrep:status` | Compare `--severity` and `--repo` routing, triage counts, missing credentials, and rejection of an invalid override. |

Also exercise typed and plain-language routing and a setup confirmation in a
real interactive Claude session. Capture the dated **Prompt cache (main)** hit
share from `/usage` on the same machine under comparable normal work before
and after. The shared scorecard has no measured weekly usage yet. The project
archive inspected for this run contains no local `/usage` output establishing
this comparison. A synthetic API counter cannot supply it.
[Repository eval gate](../../CONTRIBUTING.md#eval-gate) ·
[Usage snapshot](https://linear.app/kinginyellow/issue/CLAUDE-303)

## Distribution check

The Claude command frontmatter is outside the emitted Codex and Cursor skill
bodies. Codex exposes the CI diagnose, runner-targets setup, and status skills.
The self-hosted setup command, debt status, and Semgrep status have no Codex
counterpart in the current catalog. None of the three plugins targets Cursor.

At this revision, `pnpm validate:generated`, `pnpm validate:codex`, and
`pnpm validate:cursor` passed. The repository's clean-install smoke passed
for yellow-ci and yellow-debt with the pinned Codex CLI 0.157.0, including
local install and app-server discovery. Repeat on the production candidate.
