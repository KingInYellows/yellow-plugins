# Local delegation worktrees

`lib/delegation-worktree.py` gives a host a detached Git worktree at the
caller's **local HEAD plus a selection**, and a patch measured against that
selection. It has no agent, account, grant, network, test or application step. A
worktree shares Git metadata and runs under the same OS user. Use a trusted
checkout and toolchain. The host must separately restrict execution and access
to the caller, credentials, private state and shared Git directory.

## Host interface

Keep the entry point and its sibling `lib/delegation/` package together. The
package handles Git plumbing, selection and worker inspection. Isolated Python
loads it from the plugin directory and ignores the caller's Python path.

Run `python3 -I /absolute/path/to/lib/delegation-worktree.py preview` from the
physical root of the caller checkout. For `capture`, `resume`, `collect` and
`cleanup`, append the host's private state directory as the next argument after
the action. Use a pre-existing, canonical absolute directory owned by the user
(mode `0700`) outside all checkouts and Git metadata. Keep it stable across
processes. Use Python 3.9+ on POSIX with `flock` and Git 2.33.0 or newer.
Preview uses `rev-parse --path-format=absolute`. Capture needs
`worktree add --lock --reason` to identify the owner before checkout. To verify
the minimum, put Git 2.33.0 first on `PATH`, check `git --version` and run
`bats plugins/yellow-core/tests/delegation-worktree.bats` from the marketplace
root. That suite also needs `jq` and the GNU versions of `find`, `sha256sum` and
`stat`. On macOS, put GNU findutils and coreutils first on `PATH`.

Supply one JSON object on stdin (up to 1 MiB) and parse one JSON object on
stdout. Exit 0 includes decisions to wait or cancel. Exit 1 returns
`{"status":"blocked","reason":"..."}`, with recovery paths when available. Never
execute a response or treat brief text, filenames or task IDs as paths, flags or
approval. Render preview text, diffs and worker data as fenced untrusted content
for the local operator. Keep them out of logs and provider inputs. The private
directory can contain unpublished source.

### 1. Preview and resolve scope

```json
{
  "taskId": "fixture/one:local",
  "files": [
    { "path": "code.txt", "source": "working" },
    { "path": "tests/new test.txt", "source": "new" }
  ]
}
```

The task ID is an opaque, nonblank string (up to 1024 characters). The host
supplies relevant repository-relative paths, at most 128 distinct files.
`files: []` requests just HEAD. `files: null` returns `cancelled` with no state.

- Each row describes `head`, `staged` and `working` by Git mode and SHA-256 of
  the exact bytes. Both fields are null for an absent file. The staged and
  working `hunks` each compare that version to HEAD. Each hunk has an `id`,
  zero-based half-open `start` and `end` line offsets, `removed` and `added`
  text. A mode change or empty file may have no text hunks.
- Leave `source` out for a clear tracked change. Choose `staged` or `working`
  when both have edits and differ. Working means the entire on-disk version.
  Choose `new` explicitly for an untracked file. Staged additions and selected
  deletions also work.
- `needs-selection` has no `inputId`. Ask the operator about competing versions
  or mixed edits. Multiple changes separated by unchanged lines require an
  explicit `hunks` array of IDs from the chosen version. Set `mixed: true` for
  ambiguity the helper cannot infer, even for one hunk. Choose all relevant
  hunks or omit the path and preview again. A contiguous edit is indivisible.
  Partial selection requires an existing regular file with unchanged mode. If
  the relevant lines cannot be separated, stop for a clearer selection.
- If the same file needs edits from both versions, use `"source": "hunks"` and
  an array of exact `hunks` IDs drawn from `staged` and `working`. The helper
  composes disjoint ranges against HEAD, in file order. Overlapping ranges or
  competing insertions return `overlapping-hunks`. Choose a single version for
  those lines and preview again.
- Show the `ready` selection and proceed when clear. The response includes each
  `selected` fingerprint, `base` (repository and worktree IDs, directory
  instance, exact `head` and full `branch` ref or null) and `inputId`. The
  digest binds the task, choices, version fingerprints and preview. A changed
  selection, index version, working copy, new file, branch, HEAD or caller
  identity requires a fresh preview.

A `ready` preview describes the named inputs. Capture also screens the entire
pinned tree before worktree registration. Even a committed example environment
file can block capture. Credential checks can also reject ordinary prose after a
Basic or Bearer label and code assigning token variables. Review the input
locally when blocked. Keep uncertain material out of delegation.

### 2. Capture and recover

Send the identical preview request plus the returned `inputId` to `capture`.
Keep the original request, `taskId` and `inputId` in the host's task record. For
every later operation send just `taskId` and `inputId`.

`captured` returns `base`, `inputId`, `worktree`, `baselineTree`, `recovery` and
`caller`. The locked detached worktree uses the local commit, including
unpublished commits. Its index starts at that commit. Raw files include only the
selected overlay, so ordinary `git diff HEAD` also reflects the operator's work.
The baseline is a separate Git tree in a private object store backed by the
caller's committed objects. The helper creates no branch or synthetic commit and
never stashes, pushes or stages in the caller.

`resume` and an identical repeated `capture` return `resumed` for an existing
ready workspace, including partial worker edits. Reconcile the authoritative
supervisor and provider state before any further work. A workspace handle proves
neither launch authority nor completion. A different input for a used task, a
changed worker HEAD or lost ownership blocks reuse. Keep the original checkout
and state directory available. Coordinate one writer per task. The helper's
short exclusive lock on the state directory covers one operation only.

### 3. Collect after stopping writers

`collect` returns `collected` with the handle, sorted `changedPaths`,
`ignoredCount`, `candidateTree`, `candidateId`, `patch` (absolute path) and
`patchSha256`. It compares raw worker files to `baselineTree` including
additions, deletions, executable bits and edits to supplied files. Renames
appear as deletion plus addition. The worker should leave edits on disk. Busy
Git state, distinct index-only edits and worker commits require manual
reconciliation. Ignored outputs stay in place and cannot qualify as returned
changes. Generated policy files are tolerated only beneath directories already
excluded by baseline rules, or in an untracked `.mypy_cache`, `.pytest_cache` or
`.ruff_cache` whose own ignore file is just `*`. Any other new ignore file
cannot exclude its own changes. A reset to the pinned commit does not block
collection. Reflog entries that name another commit do.

If collection stops during patch publication, repeat `collect` after checking
that writers have stopped. For the same candidate the helper verifies the
published bytes and removes a matching temporary hard link left by that
publication. Unknown links and conflicting bytes block reuse.

The candidate ID is the SHA-256 of a compact JSON array containing `inputId`,
`baselineTree`, `candidateTree` and `patchSha256` in that order. Recollect to
bind tests and review to that exact identity. Prior patches survive. A changed
identity invalidates prior evidence. `caller` is a point-in-time diagnostic.
`changed-or-unreadable` signals base or selected-input drift. `collision`
signals overlapping caller work on a returned path, including a staged or
partial selection that differs from the disk version. `unchanged` authorizes
nothing. The host still owns scope, tests, review, freshness checks and any
future application. Never apply this patch automatically.

### 4. Retain or retire

Stop all writers before `cleanup`. It accepts only the original registration,
detached HEAD, unchanged Git state, current selected inputs and a pristine
baseline. Unrelated uncommitted caller edits are fine. A caller commit, branch
switch or change to selected inputs prevents automatic cleanup. Retire pristine
workspaces before such changes. Cleanup refuses unknown files, directories,
ignored output, staged changes and partial work. It quarantines the tree as
`retiring`, checks again, deregisters without force and removes only expected
paths. Repeated cleanup returns `cleaned`. The private record, objects and
patches remain for inspection. Use a fresh task ID for new work.

Recovery lives under the state directory in the SHA-256 of the UTF-8 task ID.
`recovery.json` records the snapshot (format version 1), input fingerprints,
ownership and phase. The private store keeps the overlay blobs and trees even if
a staged copy disappears from the caller. Unchanged objects still depend on the
pinned repository. A checksum detects accidental changes. A missing or damaged
record, a `preparing` or `retiring` phase, or a missing lock requires manual
inspection. A device number change after a remount can invalidate directory
identity. If Git cannot restore the lock during cleanup, `relock-failed`
includes the original `cause`. Treat the registration as potentially unlocked
and keep Git maintenance from pruning it. Preserve the directory and
registration. Compare `worktree` and `retiring` with
`git worktree list --porcelain` and the last host record. Verify any surviving
files, index and commits before deciding what to keep. Do not retry a launch,
prune, force removal or infer success from absent files.

## Boundaries

- Paths use a conservative allowlist. Absolute paths, traversal, option-like
  names, new or selected case aliases, nested repositories, linked inputs, hard
  links and changes to Git policy files are unsupported. Existing case pairs
  require a case-sensitive destination. Committed symlinks may point directly to
  a regular file inside the tree, with `..` only at the start. Gitlinks are
  unsupported.
- Selected versions and changed files must be UTF-8 text without NUL, up to 1
  MiB per file. The preview limits the product of old and new line counts to 25
  million per comparison. The baseline and the combined contents of changed
  worker files each have a 128 MiB limit. Bytes are literal. Checkout filters,
  smudging, text conversion and external diffs are disabled. Use a repository
  that can run from its committed bytes.
- The helper honors personal and project ignore rules, disables Git Trace2
  during its operations and checks sensitive names and credential patterns.
  Committed history must already be appropriate to share. Pattern checks can
  miss secrets or reject benign examples. Leave uncertain data out.
- This detached path needs no ticket. A provider requiring a particular branch
  or grant still needs separate authorization and qualification.
