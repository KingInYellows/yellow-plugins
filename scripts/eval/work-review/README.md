# /flow:work post-submit review fixture

Checks that `/flow:work` Phase 5 never starts a review that can edit the
submitted branch (CLAUDE-454). It installs the real yellow-core and
yellow-review from a local marketplace into a throwaway config and runs them
through a local Claude CLI. A scripted server on localhost plays the model, so a
run needs no account and spends nothing.

```sh
python3 scripts/eval/work-review/loopback.py --archive "$run_dir"
python3 scripts/eval/work-review/loopback.py --plugin "$base/plugins/yellow-core"
```

Point `--plugin` at another checkout to compare builds. Use `--case` for one
case. The script exits non-zero when a case fails, and an archive directory
holds each event stream and `summary.json`.

| Case              | yellow-review                                  | The fixture expects                |
| ----------------- | ---------------------------------------------- | ---------------------------------- |
| `supported`       | Current, the PR head is checked out            | One flagged call, reads in place   |
| `wrong-head`      | Current, other HEAD, staged and unstaged edits | One flagged call, reads a worktree |
| `head-unreadable` | Current, GitHub gives no head                  | One flagged call, reported failed  |
| `absent`          | Not installed                                  | No call                            |
| `disabled`        | Installed but disabled                         | One call that the host refuses     |
| `rejects-flag`    | 3.13.0, reports an unknown flag                | No call                            |
| `ignores-flag`    | 3.9.0, ignores the flag and applies fixes      | No call                            |
| `orphan-newer`    | 3.9.0, with an unused 4.2.0 in the cache       | No call                            |
| `stale-session`   | 3.9.0 loaded, updated while the session runs   | One call, old text not followed    |
| `no-version`      | A manifest without a release version           | No call                            |

Every case also requires that HEAD, the branch, the index, the files and the
worktree list are the same afterwards, and that no call lacks `--report-only`.
The script calls the command that Phase 5 names, so `supported` fails when that
name is gone or does not resolve.

## Limits

The script picks each action, so a pass shows what the host, the check and
yellow-review's `report-only-root` do, not that a model follows the text. The
old releases are short stand-ins, and the script does what their text says. The
reviewers and the findings ledger are outside the fixture. Claude Code runs a
plugin from a directory marketplace in place, so the lookup in the versioned
cache is covered by `plugins/yellow-core/tests/review-report-only.bats` instead.

The stale-session case updates both the manifest and the review command before
Phase 5 checks the version. It requires the current command on disk and the old
command in the host response. A skip alone cannot pass this case.

The registry cannot identify every session install. A disabled older marketplace
record can still block a current copy. A source sibling can pass the version
check while an older `--plugin-dir` command is loaded. Keep the loaded-command
check even when the version is recent. If reloading does not restore the
`references/review-pr/report-only.md` marker, skip automation and verify the
loaded plugin before requesting a manual review.
