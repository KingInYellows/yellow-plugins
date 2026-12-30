# gt-workflow

Graphite-native workflow skills for Claude Code. Manages stacked PRs, smart
commits with code auditing, repo sync, and stack navigation — all through the
`gt` CLI.

The plugin ships skills only: eight user-invocable ones, listed under
"Skills" below, and three internal
ones. Type `/gt-workflow:<name>` if a bare name such as `/smart-submit` is
also used by one of your own commands.

Codex exposes the eleven catalog-selected skills. Its generated manifest sets
`commands: []`.
See [Codex distribution](../../docs/codex-distribution.md).

On Codex 0.157.0, trusted installed hooks block the fixture's push stub and warn
after its modify stub. Untrusted hooks stay idle. The actual Graphite MCP server
starts in a disconnected disposable profile. Separate native account and
repository-access probes pass. Installed model tasks verify gt-setup
prerequisite reporting, missing-tool behavior and unrelated nonactivation;
settings changes and remote stack operations were not executed.

## Skills

### `/gt-setup`

Validate Graphite CLI, configure AI agent settings, and generate a
`.graphite.yml` convention file.

- **Phase 1:** Validates `gt` CLI, `jq`, auth, and repo initialization
- **Phase 2:** Guided wizard configures `gt user` settings for AI agents (branch
  prefix, branch dates, restack date, submit body, pager)
- **Phase 3:** Generates `.graphite.yml` (repo-level convention file read by
  other gt-workflow skills) and `.github/pull_request_template.md`

```
/gt-setup
```

### `/smart-submit`

Stage, audit, and submit changes via Graphite in one flow.

- Runs 1-3 parallel code review agents (configurable via `audit.agents` in
  `.graphite.yml`, default 3)
- Stages specific files (never `git add .`)
- Auto-generates conventional commit messages from diff analysis
- Detects trunk vs feature branch for correct `gt` command
- Supports `--amend`, `--dry-run`, `--no-verify`, and `--publish` (leave out the
  `--draft` flag that `submit.draft: true` in `.graphite.yml` would add)

```
/smart-submit
/smart-submit --amend
/smart-submit --dry-run
/smart-submit --linear-line feat/ENG-123-login part-of ENG-123
/smart-submit --linear-line feat/ENG-123-login closes ENG-123
/smart-submit --linear-line feat/ENG-123-login none
```

Since gt-workflow 2.3.0, `--linear-line` supplies a settled choice.
`part-of` writes `Part of ENG-123`, `closes` writes `Closes ENG-123`, and
`none` takes no ID and suppresses the branch-derived line. Older versions
can still infer a line despite `none`. The skill checks the exact current
feature branch and an ID matching `^[A-Z]{2,7}-[0-9]{1,6}$` before audit.
Keep the checkout and tip stable and verify the line or omission afterwards.

On a feature branch, `smart-submit` copies the tip's `Flow-Work-Step`
trailers into the final trailer block, creating a new paragraph after any
Linear line if needed. Earlier commits retain their own trailers. An empty child can share its parent's tip, so
check which branch owns those steps before rewriting. A custom Git trailer
separator can also make the result unreadable in a default checkout.

#### When all changes are already committed

`/smart-submit` exits on a clean checkout. To submit an existing Graphite stack,
run `/stack:status` first. Continue only on `READY_GRAPHITE`. Confirm the
repository, stack membership, branch, tip, intended PRs and Linear line or
omission. The CLI does not read `.graphite.yml`. Check its `submit` settings
directly. The skill's `yq` expression can turn an explicit
`restack_before: false` into an empty value.

- **Identify both scopes before rewriting.** Inspect `gt log short --stack`
  and `git worktree list`. List every branch that may move locally and every
  branch you intend to submit. Save each full local tip before any restack.
  If `restack_before` is false, skip the separate restack. Otherwise (the
  default), confirm approval for every local rewrite.
- Choose the
  [submission scope](https://graphite.com/docs/command-reference#gt-submit)
  separately. Use `gt submit --no-interactive --no-stack` for the current branch
  and its ancestors. Use `--stack` instead of `--no-stack` only if the requested
  PRs include all descendants too.
- For `draft: true`, include `--draft` for new PRs unless publishing was
  requested. The flag does not convert an existing ready PR to a draft. Check
  the draft state of every existing PR first. If any state conflicts with the
  requested outcome, stop and agree on that transition separately. Include
  `--merge-when-ready` only when `merge_when_ready: true` and merging is
  authorized for every submitted PR. Both settings default to false.
- Verify which Git remote Graphite will push to. Check its fetch and push URLs
  privately, including SSH routing. Require a single approved repository for
  both. Stop if the destination is uncertain. Set `remote` to that remote name
  and `branch` to each layer in either scope, even if it has no PR. Run
  `git ls-remote --refs --exit-code "${remote:?}" "refs/heads/${branch:?}"`.
  Record one exact ref and its full ID, or absence on
  [exit 2](https://git-scm.com/docs/git-ls-remote) with no output. Stop on
  an ambiguous match or any other error.
- **Check remote work before restacking.** For each existing remote branch,
  set `remote_tip` to the observed full ID and `saved_tip` to the full local
  ID saved for that branch. Require exit 0 from
  `git --no-replace-objects merge-base --is-ancestor "${remote_tip:?}" "${saved_tip:?}"`.
  If either commit is unavailable or the check fails, stop and reconcile the
  branch with its owner. Two later reads can agree even when the original
  local branch was missing a teammate's commit.
- Even if restacking is off, confirm PR absence or the expected open PR for each
  layer. Verify the exact head repository and branch and the base repository and
  branch against the approved stack. Require the PR head SHA to match the remote
  branch. Record the PR number and draft flag. Stop on a mismatch, closed or
  merged PR, ambiguous match or incomplete result.
- If enabled, choose a
  [restack scope](https://graphite.com/docs/command-reference#gt-restack)
  supported by `gt restack --help`. Use `gt restack --downstack` for the current
  branch and its ancestors, or `gt restack --only` for just this branch. Plain
  `gt restack` can also rewrite descendants. Run it only if the entire stack is
  approved for local rewrites. If no supported scope fits the approval, stop.
  After a restack, check the new tips and any branches skipped in other
  worktrees. Stop on conflicts or unexpected changes. Identify open PRs above a
  rewritten parent. They can still show the old parent commits until their
  owners restack and submit them. Confirm that impact before updating the
  parent.
- After any restack, repeat the remote checks. Stop if a ref appeared,
  disappeared or changed. Compare each remote tip with the proposed local
  tip using the same ancestry check. A non-fast-forward update needs
  separate approval and a procedure that enforces the approved old remote
  ID at the time of the write. Stop here for that layer and any submission
  that includes it. Never add `--force` to bypass a conflict.
- Preview the chosen flags with `--dry-run` and confirm the proposed PRs and
  local tips. Immediately before submitting, recheck the destination, stack,
  local tips, remote refs and PRs. Repeat the identity and target checks above.
  Compare the ordered layers and local tips, each ref's presence and full ID,
  and each PR's number, state and draft flag with the approved values.
  Stop on any change or missing evidence. Check `gt log short` and the
  resulting PRs before retrying a partial run.

### `/gt-amend`

The fastest solo-dev path: audit your current fix and fold it into the current
branch commit.

- Runs 1-3 parallel code review agents (configurable via `audit.agents`,
  default 3)
- Stages specific files (never `git add .`)
- Amends the existing branch commit via `gt commit amend --no-edit`.
  Keep this default for the code change. The optional replacement prompt
  uses `gt commit amend -m`. Do not put arbitrary text into that shell
  command. By default, the skill submits the stack after the amend.
  Use `/gt-amend --no-submit` to skip publication and keep the original
  message when prompted.
- For a separately approved message edit, check that the worktree and index are
  clean, confirm the branch and tip again and check which branches may restack.
  Stop if a rewrite would go beyond the approved scope. Run `gt modify --edit`
  in a terminal and choose **Just edit the commit message** if prompted. Enter
  the replacement in the editor. Keep the Linear line and all `Flow-Work-Step`
  trailers. Omitting them can make a resumed plan repeat completed work.
  [Git cleanup](https://git-scm.com/docs/git-commit) can strip lines that start
  with the comment character, including `##` headings. Compare the full saved
  message in `git log -1 --format=%B` with the intended text. Stop on a
  mismatch. Check the saved changes and stack tips before following the
  existing-commit procedure above.
- Supports `--no-verify`, `--no-submit`, and `--publish` (leave out the
  `--draft` flag that `submit.draft: true` in `.graphite.yml` would add)

```
/gt-amend
/gt-amend --no-verify
/gt-amend --no-submit
```

### `/gt-stack-plan`

Decompose a feature into stacked PRs, ordered by dependency (plan-only).

- Explores codebase to understand scope
- Proposes ordered stack with branch names, commit types, and sizes
- Writes a structured `## Stack Decomposition` section to the plan file
- Does **not** create branches — use `/flow:work` to execute bottom-up

```
/gt-stack-plan add user authentication with OAuth
/gt-stack-plan plans/my-feature.md
```

### `/gt-cleanup`

Scan all local branches for staleness and divergence, then clean up or
reconcile. Complements `/gt-sync` (which handles merged branches) by covering
orphaned, closed-PR, stale, and diverged branches.

- Classifies branches into 6 categories: orphaned, closed PR, stale, diverged,
  behind remote, ahead of remote
- Category-based confirmation: batch delete, review individually, or skip
- Uses `gt delete` for deletions (preserves Graphite metadata)
- Uses `gt get` for behind-remote sync (respects stack structure)
- Warn-only for ahead-of-remote and diverged branches (use `/smart-submit` to
  push)
- Auto-excludes trunk and current branch

```
/gt-cleanup
/gt-cleanup --dry-run
/gt-cleanup --stale-days 60
```

### `/gt-sync`

One-command repo sync, restack, and cleanup.

- Syncs trunk via `gt sync`
- Restacks branches if needed
- Reports conflicts clearly with resolution instructions
- Cleans up merged branches
- Supports `--no-delete`, and `--force` to restack even if the stack appears
  clean

```
/gt-sync
/gt-sync --no-delete
```

### `/gt-nav`

Visualize your stack and navigate between branches.

- Shows full stack visualization with PR status
- Interactive navigation: up, down, top, bottom, or specific branch
- Quick jump with `--top` or `--bottom`

```
/gt-nav
/gt-nav --top
/gt-nav --pr
```

### `/gt-merge`

Merge the pull requests from trunk up to the current branch via `gt merge`. Use
it when the stack is fully reviewed and ready to land.

```text
/gt-merge
```

## Hooks

The plugin installs a **PreToolUse** hook that tokenises each Bash call and
blocks any simple command that runs `git push` — including `/usr/bin/git push`,
`git -C dir push`, `bash -c "git push"` and `sudo`/`env`/`timeout` wrappers —
redirecting Claude to use `gt submit --no-interactive` instead. Quoted literals
such as `echo "git push"` are not blocked. Unreadable or out-of-scope forms
(documented in the solution writeup) fail closed; the hook is a backstop behind
`gt submit`, not a complete shell sandbox.

## Installation

```
/plugin marketplace add KingInYellows/yellow-plugins
/plugin install gt-workflow@yellow-plugins
```

## Convention File: `.graphite.yml`

A repo-level convention file generated by `/gt-setup` and read by
`/smart-submit`, `/gt-stack-plan`, and `/gt-amend`. **This is NOT a Graphite CLI
feature** — it is a gt-workflow plugin convention.

Controls: draft mode, merge-when-ready, restack before submit, audit agent count
(1-3), skip audit on draft, branch prefix, and PR template creation. See
CLAUDE.md for the full schema reference.

Requires [`yq`](https://kislyuk.github.io/yq/) (kislyuk variant) for parsing.
When `yq` is absent, skills fall back to defaults.

## Requirements

- Claude Code 2.1.63 or later — skills list the `Agent` tool; on older
  versions the same tool was named `Task`.
- [Graphite CLI](https://graphite.dev/docs/graphite-cli) (`gt`) v1.6.7+
  installed and authenticated
- Git repository initialized with Graphite (`gt init`)
- [`jq`](https://jqlang.github.io/jq/) installed (used by `/gt-cleanup` to parse
  PR-status JSON)
- [`gh`](https://cli.github.com/) (GitHub CLI) installed and authenticated (used
  by `/gt-cleanup` for PR status lookups)
- [`yq`](https://kislyuk.github.io/yq/) (optional) — needed to read
  `.graphite.yml` convention file. Install: `pip install yq`

Run `/gt-setup` after first install, after Graphite auth changes, or when `gt`
commands stop working in a repo that should already be initialized.

## License

MIT

## Setup Skill References

gt-setup loads three flat, skill-local references by phase: prerequisites,
agent-settings, and convention-files. A prerequisite-only request stops before
settings and file generation. The prompts and overwrite/skip decisions remain in
their phase references. Resolve them relative to the active SKILL.md, including
inside an installed plugin; do not preload all phases.

The pilot progressive-disclosure integration suite runs the prerequisite block
with fake local tools under bash and zsh and verifies that it performs no
settings, auth, or repository-initialization mutation.
