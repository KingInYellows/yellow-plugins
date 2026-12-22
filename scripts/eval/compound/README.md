# /flow:compound approval fixture

Checks that `/flow:compound` shows the complete draft, asks, and writes exactly
that text (CLAUDE-459). It runs the real command, the `knowledge-compounder`
agent and `lib/compound-apply.js` through a local Claude CLI. A scripted server
on localhost plays the models, so a run needs no account and spends nothing.

```sh
python3 scripts/eval/compound/loopback.py --archive "$run_dir"
python3 scripts/eval/compound/loopback.py --plugin "$base/plugins/yellow-core"
```

Point `--plugin` at another checkout to compare builds. Use `--case` for one
case. The twenty cases take under a minute. The script exits non-zero when a
case fails, and an archive directory holds each event stream and `summary.json`.

| Case                   | The fixture expects                                           |
| ---------------------- | ------------------------------------------------------------- |
| `save`                 | One question, then the doc and the MEMORY.md entry            |
| `background`           | The same when the host launches the agent in the background   |
| `in-pr`                | The same from the PR block, with a stand-in for `gh`          |
| `from-caller`          | The same when another workflow starts it with the Skill tool  |
| `reroute`              | A new route is previewed and approved again                   |
| `reroute-cancel`       | No file                                                       |
| `amend`                | A dated section below the unchanged original                  |
| `change`               | A typed change leads to a new draft and a second question     |
| `change-not-resumable` | The same with a new agent when the host cannot resume         |
| `split`                | Over the line budget, one file per section after approval     |
| `target-taken`         | A file that appears meanwhile is kept and a new path is asked |
| `index-fails-once`     | A partial write is reported, then the same approval resumes   |
| `stale-amend`          | A doc edited while the agent ran is not amended               |
| `cancel`, `dismissed`  | No file                                                       |
| `claimed-approval`     | An approval claimed by the agent still leads to the question  |
| `no-question-ui`       | The host offers no question tool, so nothing is written       |
| `skip`, `agent-failed` | No question and no file                                       |
| `launch-only`          | A launch receipt alone leads to no question or file           |

Every case also requires that the agent had no question, Bash, Write or Edit
tool, and that all text written was in the message next to the last Save
question. The shell blocks are the ones the host expanded from the command file.
A build whose agent has no `COMPOUND_RESULT` contract runs as the legacy flow
and is expected to fail: its agent cannot reach the user.

## Limits

The script picks each action, so a pass shows what the host, the shell blocks
and the helper do, not that a model follows the text or drafts well. The
extraction subagents, the claim check, the discoverability check and vector
memory are outside the fixture. The agent starts its subagents as `Explore`, which
the host gives no Write, Edit or Agent tool. That type does have Bash, so only
instructions and `changed_since_start` cover a write through a shell there.
