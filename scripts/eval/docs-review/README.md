# /docs:review wait gate fixture

Checks that `/docs:review` reports only after every reviewer has ended, and says
so when one failed or never returned (CLAUDE-460). It runs the real command and
reviewer agents through a local Claude CLI. A scripted server on localhost plays
the models, so a run needs no account and spends nothing.

Check the command and driver without launching Claude Code or a server.

```sh
python3 -B -m unittest discover -s scripts/eval/docs-review
```

The replay checks the declared tools and a digest from the reviewer timer
through the end of Step 5. If the command changes there, compare it with
`lead_step` and its cases before updating `WAIT_GATE` in `review_host.py`. The
host run below relies on the command's own tool permissions, including turns
resumed by notifications. Only the duplicate and late-notice fixtures grant an
extra tool, `SendMessage`. In a resumed turn the host asks for approval of a
Bash command it does not already treat as safe, so the failing timers there run
`sleep fail`. CLI diagnostics go to stderr.

```sh
python3 scripts/eval/docs-review/loopback.py --archive "$run_dir"
python3 scripts/eval/docs-review/loopback.py --plugin "$base/plugins/yellow-docs"
```

Point `--plugin` at another checkout to compare builds. Use `--case` for one
case. The twenty-two cases take about a minute. The script exits non-zero when a
case fails, and an archive directory holds each event stream and `summary.json`.

| Case             | The fixture expects                                                     |
| ---------------- | ----------------------------------------------------------------------- |
| `in-order`       | One report with all six findings                                        |
| `out-of-order`   | The same findings when the reviewers end in reverse                     |
| `delayed`        | No report until the slow reviewer ends                                  |
| `duplicate`      | A reviewer that notifies twice counts once                              |
| `late-notice`    | A notice that arrives after the report brings no second report          |
| `failed`         | An API error lists that reviewer as failed                              |
| `all-failed`     | Six failed reviewers, no findings and status `failed`                   |
| `malformed`      | Cut-off JSON lists that reviewer as failed                              |
| `wrong-shape`    | JSON whose `findings` is not a list is failed too                       |
| `mixed-entries`  | Unusable entries fail that reviewer, and its usable finding is kept     |
| `no-findings`    | An empty `findings` list is a complete review                           |
| `partial`        | A turn-limited reviewer is failed, and its complete findings are kept   |
| `supplied-path`  | A path inside a result is never opened                                  |
| `no-report-text` | One Read of the host's own output path, already removed, then failed    |
| `deadline`       | The timer ends first: the reviewer is stopped and listed as missing     |
| `timer-failed`   | A failed timer is no deadline: it restarts and the slow reviewer counts |
| `timer-late`     | A timer that fails late restarts with only the time that is left        |
| `deadline-batch` | Timer and late reviewer arrive together, timer first: it is missing     |
| `timer-dead`     | The timer fails twice: one foreground sleep is the deadline instead     |
| `timer-refused`  | That sleep is refused too: no reviewer is stopped, and all six count    |
| `timer-rejected` | The host refuses both timer calls: the foreground sleep takes over      |
| `launch-only`    | Launch receipts alone produce no report                                 |

Every case also requires one report at most and no new file in the project. A
missing reviewer that still ran must have a stop the host confirmed, and
`timer-late` must not end before its original deadline either. `in-order` must
stop its running timer, which shows that the command's own `TaskStop` permission
works on a turn resumed by a notification. A build that still declares and waits
on `TaskOutput` runs as the legacy flow and is expected to fail, because the
host has no such tool.

## Limits

The script picks each action. A pass covers the host events and scripted
classification only. Live prompt adherence, inline results without task IDs and
timer retries without a readable start time remain untested. The timer is
shortened to 4 seconds in the two `deadline` cases, 10 in `timer-late` and 30
elsewhere. Validation, the learnings pre-pass, the adversarial reviewer, the
confidence gate and the safe-auto question are outside the fixture.
