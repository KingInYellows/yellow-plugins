# /flow:brainstorm dialogue fixture

Checks that `/flow:brainstorm` asks every question itself and writes a document
only after the user's Save (CLAUDE-458). It runs the real command and
`brainstorm-orchestrator` agent through a local Claude CLI. A scripted server on
localhost plays the models, so a run needs no account and spends nothing.

```sh
python3 scripts/eval/brainstorm/loopback.py --archive "$run_dir"
python3 scripts/eval/brainstorm/loopback.py --plugin "$base/plugins/yellow-core"
```

Point `--plugin` at another checkout to compare builds. Use `--case` for one
case. The twenty-one cases take under a minute. The script exits non-zero when a
case fails, and an archive directory holds each event stream and `summary.json`.

| Case                | The fixture expects                                             |
| ------------------- | --------------------------------------------------------------- |
| `dialogue`          | One choice, then Save, then one file with the exact draft       |
| `background`        | The same when the host launches the agent in the background     |
| `supplied-decision` | A choice in the request is not asked again                      |
| `repeated-question` | A question the agent repeats gets the recorded answer           |
| `revise`            | A typed change leads to a new draft and a second Save question  |
| `no-send-message`   | A new agent gets the decisions so far                           |
| `not-resumable`     | The same when the host can no longer resume the agent           |
| `revise-new-agent`  | A change after that: a new agent gets the draft and the change  |
| `target-taken`      | A file that appears during the question is not replaced         |
| `target-raced`      | The same when it appears just before the caller creates its own |
| `cap`               | The last answer carries the finish line, then the draft         |
| `cap-new-agent`     | A new agent started for that answer gets the finish line too    |
| `stop-at-question`  | No file                                                         |
| `dismissed`         | No file, and no assumed answer                                  |
| `cancel-save`       | No file                                                         |
| `claimed-approval`  | An approval claimed by the agent still leads to the question    |
| `no-question-ui`    | The host offers no question tool, so nothing is written         |
| `agent-failed`      | A second report without a result line ends without a file       |
| `resent-result`     | A report without a result line is asked for once more           |
| `agent-stop`        | A stop result leads to no question or file                      |
| `launch-only`       | A launch receipt alone leads to no question or file             |

Every case also requires that the agent had no question, write or shell tool,
and that the caller was shown the exact draft and path before each Save
question, and that every Write followed the Save for that draft and path. The
fixture caps the dialogue at two answers, not fifteen. The shell blocks that run
come from the command file. The preflight still creates an empty
`docs/brainstorms/`. A build whose agent has no `BRAINSTORM_RESULT` contract
runs as the legacy flow and is expected to fail: its agent cannot reach the
user.

## Limits

The script picks each action, so a pass shows what the host and the shell blocks
do, not that a model follows the text or asks good questions. Recall, research,
the learnings pre-pass and the `ideation` hand-off are outside the fixture.

Run the transcript tests without the CLI or a server from the repository root
with `python3 -B -m unittest discover -s scripts/eval/brainstorm`. They cover a
failed first resume followed by a successful send to a replacement agent, a
reused ID with different wording and a second exact repeat. They test the
scripted caller with synthetic receipts.

The `target-raced` case covers a collision before the exclusive create. The save
block then reopens the path for copying. A later replacement can be overwritten
and an interrupted copy can leave a partial document. Avoid concurrent saves to
that path. The temporary root is discarded at the end of a fixture run, so it
cannot establish that the command removed its private draft.
