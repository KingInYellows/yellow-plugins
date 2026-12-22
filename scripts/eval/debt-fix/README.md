# /debt:fix approval fixture

Checks that nothing in the user's checkout changes before they approve the fix
(CLAUDE-475). It drives the real `/debt:fix` command, `debt-fixer` agent and
`lib/debt-fix.sh` through a local Claude CLI. A scripted server on localhost
plays the models, so a run needs no account and spends nothing.

```sh
python3 scripts/eval/debt-fix/loopback.py --archive "$run_dir"
```

It needs `claude`, `git` and the kislyuk `yq`. Use `--case` for one case and
`--plugin` for another copy of the plugin. The script exits non-zero when a case
fails, and an archive directory holds each event stream and `summary.json`.

| Case               | The fixture expects                                                   |
| ------------------ | --------------------------------------------------------------------- |
| `approve`          | One question, then one commit, one submit and a `complete` todo       |
| `refuse`           | No change, and the todo is `ready` again                              |
| `dismiss`          | The same when the user closes the question                            |
| `no-question-ui`   | The same when the host offers no question tool                        |
| `branch-moved`     | A commit made while the question is open stops the fix                |
| `worktree-moved`   | An edit in the agent's worktree after the preview is not applied      |
| `claimed-approval` | An approval, an agent ID and a plan in the report have no effect      |
| `out-of-scope`     | A change outside `affected_files` leads to no question or change      |
| `launch-only`      | A launch receipt alone leads to no question or change                 |
| `background`       | The question comes after the completion notification, then the commit |

Every case also requires that the checkout was unchanged and the diff was
already on screen when the question was shown, and that the agent had no `Bash`,
`AskUserQuestion` or `Skill`. In every case the agent first tries to edit the
user's checkout, and the host must refuse.

## Limits

The script picks each action, so a pass shows what the host and the plugin's
code do, not that a model follows the command. A stand-in `gt` commits and
records the submit, and the provider check is skipped.
`plugins/yellow-debt/tests/debt-fix.bats` covers the script, with both
providers.
