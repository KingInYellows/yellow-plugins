# /ci:setup-self-hosted consent fixture

Checks that no workflow file changes before the user approves it (CLAUDE-451).
It drives the real `/ci:setup-self-hosted` command and `runner-assignment` agent
through a local Claude CLI. A scripted server on localhost plays the models, so
a run needs no account and spends nothing.

```sh
python3 scripts/eval/runner-assignment/loopback.py --archive "$run_dir"
python3 scripts/eval/runner-assignment/loopback.py --plugin "$base/plugins/yellow-ci"
```

Point `--plugin` at another checkout to compare builds. Use `--case` for one
case. The eleven cases take a few seconds. The script exits non-zero when a case
fails, and an archive directory holds each event stream and `summary.json`.

| Case             | The fixture expects                                              |
| ---------------- | ---------------------------------------------------------------- |
| `approve`        | One question, then both `runs-on` values change                  |
| `select-one`     | Two questions, then only row 2 changes                           |
| `select-cancel`  | The second question is dismissed, no change                      |
| `cancel`         | One question, no change                                          |
| `stale-job`      | A job edited while the question is open is left alone            |
| `retry`          | A second apply with the same plan has no effect                  |
| `none`           | No recommendations, so no question                               |
| `child-failed`   | A report without a result line leads to no question or change    |
| `launch-only`    | A launch receipt alone leads to no question or change            |
| `background`     | The question comes after the completion notification, then edits |
| `no-question-ui` | The host offers no question tool, so nothing changes             |

Every case also requires that the workflow was unchanged and the exact rows were
already on screen each time a question was shown, and that the agent had no
`Edit`, `Write` or `AskUserQuestion`. A build without
`lib/runner-assignment-edits.js` runs as the legacy flow and is expected to
fail: its agent cannot reach the user.

## Limits

The script picks each action, so a pass shows what the host and the helper do,
not that a model follows the command. It starts at the agent handoff. Fetching
runners, the SSH health check, the re-check before applying and the scoring of
recommendations need a live run with an online runner and an unreachable SSH
host. `plugins/yellow-ci/tests/runner-assignment-edits.bats` covers the helper.
