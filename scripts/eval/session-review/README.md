# /flow:review branch-by-branch fix fixture

Checks that `/flow:review` picks the active stacked-PR provider before it
changes anything, and that each fix lands on the branch that owns it
(CLAUDE-461). It installs the real yellow-core and one provider plugin from a
local marketplace into a throwaway config and runs them through a local Claude
CLI. A scripted server on localhost plays the model, so a run needs no account
and spends nothing. `gt` and `gh` are stand-ins that move real git branches and
log every call.

```sh
python3 scripts/eval/session-review/loopback.py --archive "$run_dir"
python3 scripts/eval/session-review/loopback.py --plugin "$base/plugins/yellow-core"
```

Point `--plugin` at another checkout to compare builds. Use `--case` for one
case. The script exits non-zero when a case fails, and an archive directory
holds each event stream and `summary.json`.

Two stacked branches, `feat/a` and `feat/b`, change the same file with different
bytes, and each has one finding to fix.

| Case                     | Setting                               | The fixture expects                             |
| ------------------------ | ------------------------------------- | ----------------------------------------------- |
| `graphite`, `github`     | Provider ready                        | Both branches fixed, each with its own          |
| `graphite-no-native`     | Graphite ready, no `gh stack`         | The same                                        |
| `github-no-gt`           | GitHub ready, no `gt`                 | The same                                        |
| `no-provider`            | No stack provider installed           | Report only, nothing changed                    |
| `dirty`                  | Uncommitted changes                   | Stops before any fix, still writes a report     |
| `detached`               | Detached HEAD                         | Stops before any fix, still writes a report     |
| `only-report`            | The user answers "Only report"        | Nothing changed, a report written               |
| `cannot-ask`             | The host can't show the question      | The same                                        |
| `stale-head`             | The PR head moved after the report    | Stops before any fix                            |
| `graphite-second-submit` | The second submit fails               | `feat/a` submitted, `feat/b` reported           |
| `github-second-submit`   | The second submit fails               | `feat/a` submitted, `feat/b` reported           |
| `github-last-submit`     | The submit after the restack fails    | Reported as open, no second attempt             |
| `github-last-checkout`   | The checkout before the restack fails | No restack or submit after it, reported as open |
| `graphite-conflict`      | The restack conflicts                 | Nothing submitted, reported as unfinished       |
| `github-conflict`        | The final restack conflicts           | Both submitted, reported as unfinished          |

Every case also requires no call to the inactive provider, and that the review
no longer holds the worktree at the end.

## Limits

The script picks each action, so a pass shows what the host, the helper and the
provider commands do, not that a model follows the text. `gt` and `gh` are
stand-ins, so real Graphite and GitHub behavior is outside the fixture, and so
are the reviewers that produce the findings.
