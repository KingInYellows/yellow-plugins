# github-workflow

GitHub-native stacked-PR **provider** for the `stacked-pr` capability group.

> **Full command surface.** This plugin creates, submits, amends, synchronises,
> navigates, cleans up, and merges stacks via `github-stack-runtime.js`, its
> dependency-free CLI adapter over the official `gh stack` extension. Every
> mutating call is argument-array-only (no shell interpolation), validated, and
> — for destructive operations — gated behind an explicit confirmation. See
> [`plans/stacked-pr-provider-abstraction.md`](../../plans/complete/stacked-pr-provider-abstraction.md)
> for the design history.

## Why it exists

GitHub's native stacked pull requests (public preview 2026-07-30, generally
available 2026-10-06) come with a first-party CLI extension, `github/gh-stack`.
The marketplace models GitHub and Graphite as interchangeable providers of one
capability, with exactly one enabled at a time. GitHub is the recommended
provider for new work; Graphite stays supported for stacks that already live
there. Moving over is described in
[`docs/stacked-prs-native-migration.md`](../../docs/stacked-prs-native-migration.md).

The original comparison is in
[`docs/research/2026-08-16-github-native-stacks-vs-graphite.md`](../../docs/research/2026-08-16-github-native-stacks-vs-graphite.md).

## Provider model

|                  |                                                           |
| ---------------- | --------------------------------------------------------- |
| Capability group | `stacked-pr`                                              |
| Provider id      | `github`                                                  |
| Alternative      | `gt-workflow` (id `graphite`)                             |
| Mutual exclusion | both may be **installed**; exactly one may be **enabled** |
| Selection        | `/stack:select` (owned by `yellow-core`)                  |
| State            | `/stack:status` (owned by `yellow-core`)                  |

Installing this plugin does **not** switch your provider. Nothing here disables
Graphite, and there is no fallback in either direction — an ambiguous state is
reported, never silently resolved.

## Requirements

- GitHub CLI (`gh`) v2.0 or later, authenticated (`gh auth status`), and Git
  2.36 or later.
- The **official** stacked-PR extension, v0.3.0 or later (the version this
  plugin is tested against; older ones report not ready):

  ```bash
  gh extension install github/gh-stack   # or: gh extension upgrade stack
  ```

  Verify the owner, not just the command name: `gh extension search stack`
  returns several third-party extensions that also expose `gh stack`. Only
  `github/gh-stack` is first-party.

- `yellow-core`, declared as a plugin dependency — it owns the provider-neutral
  `/stack:*` surface.

## Commands

| Command                      | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/github-stack:setup`        | Checks `gh`, auth, and that the installed `gh stack` extension is `github/gh-stack`. Reports what is missing; installs nothing without confirmation.                                                                                                                                                                                                                                                                                                                                                                                   |
| `/github-stack:status`       | Reports this provider's readiness and whether it is the enabled `stacked-pr` provider. Read-only.                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `/github-stack:plan`         | Read-only stack view via the adapter's `view` operation.                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `/github-stack:submit`       | Stages, commits, and submits uncommitted changes as a draft PR (`--open` to open immediately). An independent change becomes a one-branch stack, which is an ordinary PR.                                                                                                                                                                                                                                                                                                                                                              |
| `/github-stack:amend`        | Amends the current branch's commit, rebases the branches above it, and re-submits.                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `/github-stack:sync`         | Syncs the local stack with trunk and pushes the rebased branches; pruning merged branches requires confirmation.                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `/github-stack:nav`          | Checks out a stack target (branch, PR number, PR URL, or stack number); prompts if none given.                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `/github-stack:cleanup`      | Removes local stack tracking; by default also remote-unstacks every PR via the GitHub API (`--local` skips that). Never deletes local branches. Always behind confirmation.                                                                                                                                                                                                                                                                                                                                                            |
| `/github-stack:merge`        | Merges a PR and every unmerged PR below it via `gh stack merge` (never `gh pr merge`), always behind confirmation. The preview reads the set from the stack on GitHub, as `gh stack merge` does, so a branch you do not have locally is shown too. It names the repository gh-stack resolves (`GH_REPO`, `gh repo set-default`, or the remotes ranked upstream, github, origin), and the merge is refused if the repository, the set, a head commit, the base or the method changed since the preview, or the repository is ambiguous. |
| `/github-stack:merge-single` | Merges one ordinary PR with an explicit merge method, pinned to the head commit you confirmed. Refuses a PR that belongs to a stack (its own answer or the Stacks API). A PR into a release or hotfix branch needs `--base <branch>`. The preview lists open PRs built on its branch.                                                                                                                                                                                                                                                  |

Each is a thin wrapper over a skill with a distinct name, matching the `/plan:status` →
`plan-status` pattern used elsewhere in this marketplace.

### Choosing a Linear line

Since github-workflow 0.8.0, `--linear-line` records a choice already made
for the current feature branch, as in `/flow:work`. These are alternatives.

```text
/github-stack:submit --linear-line feat/ENG-123-login part-of ENG-123
/github-stack:submit --linear-line feat/ENG-123-login closes ENG-123
/github-stack:submit --linear-line feat/ENG-123-login none
```

`part-of` writes `Part of ENG-123`, `closes` writes `Closes ENG-123`, and
`none` takes no ID and adds no line. Without the option there is no automatic
Linear line. The skill checks the exact branch name, excludes trunk and
checks IDs against `^[A-Z]{2,7}-[0-9]{1,6}$` before registration or staging.
Older versions may ignore the option. The check runs once, so keep the
checkout on that branch throughout and verify the resulting commit.

### When all changes are already committed

`/github-stack:submit` exits on a clean checkout. To submit existing commits
without creating a new one, run `/stack:status` first. Continue only on
`READY_GITHUB`. Confirm the target repository, branch, tip, intended PRs and
expected Linear line or omission. Use the installed github-workflow adapter
`node "$plugin_root/lib/github-stack-runtime.js"` with the operations below,
where `plugin_root` points to that plugin.

**Verify the destination before registration or submission.** Use a dedicated
shell on a host with working GitHub GraphQL access. The provider status alone
cannot establish this.
[A blocked cloud session](../../docs/stacked-prs-native-migration.md) pushed the
branches but opened no PRs. Replace the three sample values with the approved
GitHub.com owner, repository and remote name. Set `expected` from the approved
destination. For SSH use `git@github.com:$owner/$repository.git` inside double
quotes. Use a private shell with tracing off. Never paste remote URLs from the
checkout into a chat or log. Keep the same environment for the adapter calls.

```sh
owner=example
repository=project
remote=origin
export GH_HOST=github.com GH_REPO="github.com/$owner/$repository"
expected="https://github.com/$owner/$repository.git"
actual_fetch=$(git remote get-url --all "$remote" 2>/dev/null) &&
actual_push=$(git remote get-url --push --all "$remote" 2>/dev/null) &&
[ "$actual_fetch" = "$expected" ] && [ "$actual_push" = "$expected" ] &&
gh api graphql --hostname github.com -f owner="$owner" -f name="$repository" \
  -f query='query($owner:String!, $name:String!) { repository(owner:$owner, name:$name) { nameWithOwner url } }' \
  --jq '.data.repository'
```

Require a successful command and the expected GraphQL repository. This example
requires one matching [fetch and push URL](https://git-scm.com/docs/git-remote)
each. If the command fails or prints no repository, stop.

For an SSH URL, also verify where SSH will connect from that shell. Check
the effective SSH host, user and port, including any host aliases. Git
can override the SSH command through `core.sshCommand`, `GIT_SSH` or
`GIT_SSH_COMMAND`. A matching URL and GraphQL result alone cannot verify
that destination. If you cannot confirm the effective connection, stop
before registration or submission.

Stop on a fork mismatch, extra push destination, blocked query or other
uncertainty. Record the remote name, credential-free destinations and API
repository with the approved scope. Close the shell when finished.

1. Run `view`. On `SUCCESS`, skip to step 3. For `NOT_IN_STACK`, first rule out
   Graphite ownership. If ownership is unclear or a branch depends on another
   PR, stop and consult the
   [migration guide](../../docs/stacked-prs-native-migration.md). For any other
   result, report `status` and `recoveryAction` and stop.
2. Only for an unregistered independent feature branch, confirm the trunk
   from the remote default branch. **Before registering**, check GitHub for
   PRs from this exact repository and branch, including closed and merged
   PRs. Continue only if there is no PR or the expected open PR targets the
   intended repository and trunk. Stop on incomplete or ambiguous results.
   Repeat the destination checks immediately before registration.
   Run `init --base "<trunk>" --branch "<current-branch>"`. Require
   `SUCCESS` from both `init` and a fresh `view` before continuing. A later
   stop leaves this local registration in place. Repeat the checks in step 3
   on every retry.
3. **Check the whole stack.** Submission runs `gh stack submit --auto`. Compare
   every branch name and local head SHA in `view` with the approved branches and
   commits. Record the repository, trunk, current branch and ordered list of
   layers. For each layer, set `branch` to its exact name from `view`.
   - Check the verified remote even when there is no PR. Run
     `git ls-remote --refs --exit-code "${remote:?}" "refs/heads/${branch:?}"`.
     Record one exact ref name and its full object ID, or record absence on
     [exit 2](https://git-scm.com/docs/git-ls-remote) with no output. Stop on
     any other error or ambiguous result. For an existing branch, require the
     remote tip to equal or be an ancestor of the approved local tip. **Stop on
     a non-fast-forward update**, even if a rewrite was approved. The adapter
     cannot require the remote tip to equal a specific ID at write time.
   - Confirm there is no PR or identify the expected open PR on GitHub. Check
     the exact head and base repositories and branches against the approved
     layer. Record the PR number, head SHA and draft flag. Stop if the target is
     wrong, the PR is closed or merged, its head disagrees with the remote, or
     any layer is outside scope. Stop on incomplete, ambiguous or truncated
     results.
4. Choose `submit --remote "${remote:?}"` for new draft PRs. The form
   `submit --open --remote "${remote:?}"` also marks existing drafts ready for
   review. Use it only when every affected PR should be ready. If the intended
   draft states cannot be achieved together, stop.
5. **After any confirmation, immediately before submitting**, repeat the
   destination checks, including SSH routing, with the approved values. Run
   `view` again and require a complete `SUCCESS` result. Compare the current
   branch, trunk, ordered layers and every local head SHA with the approved
   snapshot from step 3. Repeat the remote ref and PR checks for every layer.
   Compare the remote name, URLs, API repository, each ref's presence and full
   ID, and each PR's identity, target, state and draft flag. Stop if anything
   changed or cannot be verified. These reads leave a race before the write. If
   another writer can move a branch during submission, coordinate first. Confirm
   the revised scope before trying again.
6. Run the chosen operation with the verified `--remote`. Check the JSON
   status, PR heads and draft states. For `INCOMPLETE` or any other failure,
   inspect the reported recovery action and remote state before a retry. The
   adapter can exit zero on failure.

## Hooks

Two safety hooks (independent copies of `gt-workflow`'s, not a shared runtime
dependency):

- `check-git-push` (PreToolUse) allows a plain `git push`, including
  `git push -u origin <branch>`. It blocks force pushes (`-f`, `--force`,
  `--force-with-lease`, a `+refspec`), `--mirror` and branch deletes (`-d`,
  `--delete`, `--prune`, a `:branch` refspec), because those can rewrite or
  remove a branch that a stacked pull request builds on. A push it cannot read
  in full (inside `bash -c`, an alias, a `-c` or `GIT_CONFIG_*` override, xargs,
  a process substitution, `$'…'` quoting, an `ext::` remote URL, or a `$` value)
  is blocked too. Pushing a branch listed in the local gh-stack catalog goes
  through with a reminder to run `/github-stack:sync` afterwards. Detection is
  tokenised, so path-qualified, `-C`/`--git-dir` and wrapper forms are caught
  while quoted literals are not.
- `check-commit-message` (PostToolUse) warns on a non-conventional commit
  message.

See `CLAUDE.md` for detail.

## What this plugin does not do

- No MCP server.
- No mutating `gh stack` invocation outside `github-stack-runtime.js` — no
  command or skill's Bash block calls `gh stack <verb>` directly.
- No edits to settings JSON, branch protections, rulesets, merge queues, or
  required checks.
- Command names are distinct from the skills in `gt-workflow`.
- No `modify`/`switch` support — both are TUI-only in the upstream `gh stack`
  CLI with no noninteractive flag surface; conflict recovery only uses
  `rebase --continue`/`--abort`.

## Status

Full command surface implemented and tested against `gh-stack` v0.3.0 with a
local fixture. Submit, restack with a conflict, adoption, partial merge and sync
were verified live on 2026-11-17, and `merge-single` first ran live on
2026-12-10 (it merged
[#2019](https://github.com/KingInYellows/yellow-plugins/pull/2019)).
The November pilot called the adapter directly, not
the slash commands, and adopted ordinary GitHub pull requests, not ones Graphite
opened. Whole-stack merge by its top layer, `--merge-method` on a stack merge, and
merge-queue behavior are not verified.
