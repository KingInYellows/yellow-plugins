# CLAUDE-325 · RTK shell-output pilot

## Decision under test

Measure whether the marketplace should offer RTK for Claude Code. The candidate
is RTK OSS 1.3.0 with its native `rtk hook claude` handler and telemetry
disabled. Machine-readable output, actionable test failures and the existing
stack and co-edit hooks must survive. Use the
[workflow cost baseline](../docs/research/workflow-cost-baseline.md) for
historical context. Estimate the narrower profile's effect only from concurrent
control and treatment workflows.

**The unrestricted 1.3.0 hook fails the parser gate.** It removes the final
newline from `git status --porcelain` output. A line-oriented shell consumer
misses the final file. The local pilot therefore enables only five standalone
human-readable commands. This evaluates a narrower candidate.

## Preflight on December 6, 2026

The release archive was checked against GitHub's published SHA-256 digest for
the Linux x86-64 musl OSS build
(`e24a74d05cc66fe7e4eaa31421198314bbb68ad434570141808c58ee2bf4035a`). These
results use Claude Code 2.1.335 and yellow-plugins at `ac1c055be`.
[RTK release](https://github.com/rtk-ai/rtk/releases/tag/v1.3.0)

| Check                 | Observation                                                                                                                                                                                                                                                                                                                      |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Git porcelain         | In a repository with one modified and one untracked filename containing spaces, direct output was 37 bytes and RTK returned 36. A shell `while IFS= read -r line` loop read two rows directly and one through RTK.                                                                                                               |
| Other machine formats | `git status --porcelain=v1 -z` and `git diff --name-status` were byte-identical on that fixture. The native hook left `bats --tap sample.bats` and `gh pr list --json number` alone. TAP parsed and the JSON result contained numeric PR identifiers.                                                                            |
| Test failure          | A failing Vitest assertion returned exit 1 on both paths. RTK retained the test name and expected and received values. The source filename, line and column were recoverable from the reported `rtk recall` record.                                                                                                              |
| Hook composition      | Two isolated Claude CLI runs used a loopback model fixture, one stack provider per run. Each dispatched the native RTK Bash hook and the provider guard on the same request. Both guards denied the fixture force push before the stub Git executable saw it. On Edit, yellow-ruvector returned the arranged co-edit suggestion. |

To reproduce the porcelain result, run the following in a disposable checkout
with the pinned binary on the path. The last two commands print 2 and 1.

```bash
git init -q
git config --local status.showUntrackedFiles all
printf 'before\n' > 'spaced file'
git add -- 'spaced file'
git -c user.name=Fixture -c user.email=fixture@example.invalid commit -qm fixture
printf 'after\n' > 'spaced file'
printf 'new\n' > 'untracked file'
git status --porcelain | wc -l
RTK_TELEMETRY_DISABLED=1 rtk git status --porcelain | wc -l
```

## Seven-day observation

The initial preflight began December 6 at 15:21:26. The matched seven-day
observation runs December 6 at 16:08:46 through December 13 at 16:08:46, 2026,
America/Chicago, in the operator's primary yellow-plugins checkout. A
project-local Bash hook matches only exact `git status`, `git diff --stat`,
`git log --oneline -5`, `git log --oneline -10` and `ls` calls at the checkout
root. It invokes RTK's native hook, preserves the original Bash inputs and
routes accepted rewrites through the pinned binary with
`RTK_TELEMETRY_DISABLED=1`. Other commands, pipelines and directories pass
through intact.

RTK status reported that consent had never been requested and telemetry was
disabled on this host. The initial hook set an unrecognized override. The
corrected hook, execution wrapper and collector set the pinned release's
explicit opt-out. The binary reports the override as blocked.
[RTK 1.3.0 telemetry](https://github.com/rtk-ai/rtk/blob/v1.3.0/docs/TELEMETRY.md)

The pilot started with an absent history database at
`~/.local/state/yellow-plugins/claude-325/run/history.sqlite3`. Only the five
eligible normal-use rewrites write to this database. Fixtures use a fresh
temporary database on each run. The frozen pre-pilot reference covered the
previous seven days and found zero matching completed workflows.

The enrolled profile assigns eligible sessions to ordinary output or RTK by the
low bit of a SHA-256 hash of the session ID. An independent local event table
contains that hash, timestamp and arm. Requests without a session ID stay on
ordinary output. Control enrollment began December 6 at 16:08:46 CST, when the
intervention database was still absent. The readback only matches workflows
starting after control enrollment with an eligible event during the workflow.
Compare arms within the same workflow, nested scope, client version and model
roster. Report unmatched strata as unmeasured. Differences in workload can
remain within a matched stratum. Confirm any proposed savings with paired replay
on the same task before distribution.

`scripts/eval/rtk/workflows.js` uses exact checkout and transcript-directory
matches and the epoch-millisecond interval for the stated Chicago window. It
admits runs whose start is at or after the lower bound, before the upper bound
and whose recorded end, including attributable child usage, is inside the
window. Open-ended transcripts are omitted. Local exports contain aggregate
usage only. Compare overlapping historical R0.1 cells separately by workflow and
standalone/nested status. RTK's command-output token estimates are a separate
measurement.

The filter checks its own expiry on each request. A persistent user timer,
`yellow-plugins-rtk-325.timer`, fires December 13 at 16:11 CST. It retires the
exact project-local entry before exporting analytics, retries retirement when
the service stops, and retains per-capture failures. Local results are under
`~/.local/state/yellow-plugins/claude-325/evidence/`. To stop early, remove the
pilot entry from the checkout's `.claude/settings.local.json`. The timer can
still collect the partial observation.

## Shipping gate

Within each matched stratum, sum uncached input, cache reads and writes, and
output per workflow. Take the median total per session so a busy session does
not supply repeated independent samples. Require five distinct eligible sessions
in each arm. With fewer, report `insufficient-sample`. The control spread is its
nearest-rank p90 minus p10 across session medians. Advance to a same-task
confirmation only when the control median exceeds the RTK median by more than
that spread. Historical R0.1 rows have no vote in this gate.

At readback, record the observed command count, comparable workflow count,
measured savings and all compatibility findings. Close the plugin proposal if
there is no measured benefit or a compatibility gate fails. If the narrower
profile shows repeatable savings against a matched contemporary baseline, run
the five-command behavior gate before proposing distribution:

```sh
python3 scripts/eval/rtk/test_profile.py --rtk /absolute/path/to/rtk
```

The gate requires the pinned 1.3.0 binary and runs both arms on the same fixture
checkout. It checks status, diff statistics, both log limits and file listing,
then checks that machine-readable and out-of-scope commands bypass the filter.
The gate passed on December 6. Forced collector failure still retired the exact
hook entry and persisted the failed capture. The unrestricted integration needs
a version that passes the porcelain fixture.

A passing candidate uses a plugin-local hook wrapper and
`catalog/plugins/yellow-rtk.json`. Generate manifests with
`pnpm generate:manifests`, wire setup coverage through the existing dashboard,
and cover absence of the binary and uninstallation on a clean install. Keep
telemetry disabled and make the hook's lifetime follow plugin enablement.
