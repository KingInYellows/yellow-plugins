# Changelog

## 1.9.11

### Patch Changes

- [#2331](https://github.com/KingInYellows/yellow-plugins/pull/2331)
  [`ffbb2b4`](https://github.com/KingInYellows/yellow-plugins/commit/ffbb2b4610f97b3f3a063fa14e17c345391688f8)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `debt_backfill_todos` no longer gives a todo the wrong priority or damages a
  neighbouring key: it reads a present severity in any letter case, refuses to
  derive a priority from an unknown one, and checks that every other key is
  unchanged. The README now says a blank `status` is filled from the file name.

## 1.9.10

### Patch Changes

- [#2209](https://github.com/KingInYellows/yellow-plugins/pull/2209)
  [`36767a9`](https://github.com/KingInYellows/yellow-plugins/commit/36767a9f139b3ca4b78849c27957705b5ba5ea59)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Clarify debt
  scanner evidence and synthesis rules. Keep credential values out of evidence.
  Validate todo names and use only findings that passed both filters.

- [#2265](https://github.com/KingInYellows/yellow-plugins/pull/2265)
  [`c89a3c2`](https://github.com/KingInYellows/yellow-plugins/commit/c89a3c2840b4e757969ee377d69b6e38788ad126)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Exercise the
  audit synthesizer's delete block when a pending todo cannot be restored and
  verify that the recovery path survives.

- [#2174](https://github.com/KingInYellows/yellow-plugins/pull/2174)
  [`d11da9c`](https://github.com/KingInYellows/yellow-plugins/commit/d11da9c5d1f304bd5ff70d0dcc58be374671636a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Stop losing
  findings, drafts and queued updates when something goes wrong.
  - `/debt:audit` checks every finding in a scanner's result. A malformed
    finding counts as a failed scan, so the pending todos of that category are
    kept. When a deleted todo can't be put back, the audit stops and names the
    folder that still holds it.
  - `/semgrep:fix` shows, applies and commits the same frozen copy of the fix,
    and the commit holds only the fixed file. With Graphite it now also submits,
    and it stops when other files are staged.
  - `/browser-test:test`, `/browser-test:explore` and `/browser-test:report` run
    one at a time in a checkout. A draft issue stays marked as unconfirmed
    unless GitHub clearly created nothing, and a lock left by a stopped run is
    taken over.
  - The ruvector memory manager flushes its queue through a script. The counts,
    the digest and the entries come from one copy, only one flush can run, and
    entries added during a flush are kept.

- [#2225](https://github.com/KingInYellows/yellow-plugins/pull/2225)
  [`9780796`](https://github.com/KingInYellows/yellow-plugins/commit/9780796fea59bdf7556807cb9d33acdea4c081ba)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Shorten
  yellow-debt descriptions and lead with the task that selects each entry.
  Distinguish a new debt audit from reviewing, exporting or fixing existing
  findings.

## 1.9.9

### Patch Changes

- [#2153](https://github.com/KingInYellows/yellow-plugins/pull/2153)
  [`719b220`](https://github.com/KingInYellows/yellow-plugins/commit/719b220328814e362b7426233f845033ab3f8271)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Approvals now
  cover exactly what was shown.
  - `/debt:audit` replaces the pending todos only of categories whose scanner
    finished with a valid v2.0 result. The findings of a failed or partial
    scanner are kept, a todo edited during the delete is put back, and a second
    question shows the new list.
  - `/debt:fix` names the receiving branch, lists files that changed while the
    fixer ran, says when the todo is closed, and cleans up when the todo was
    closed meanwhile.
  - `/semgrep:fix` makes every fix on a private copy and writes only the change
    you approved. It stops when the file, branch or commit changed since the
    proposal.
  - `/browser-test:test` and `/browser-test:explore` no longer offer issues from
    an earlier run's results. Drafts are filed in batches of 50, under a lock,
    and a draft that was sent without an answer from GitHub is not sent again.
  - `/semgrep:fix`, `/semgrep:fix-batch`, `/browser-test:test` and
    `/browser-test:explore` no longer paste their argument into a shell command.

## 1.9.8

### Patch Changes

- [#2105](https://github.com/KingInYellows/yellow-plugins/pull/2105)
  [`3a92871`](https://github.com/KingInYellows/yellow-plugins/commit/3a9287154bc82cde1f3c6944b9f3936eaa57ff6f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Ask for
  approval where the user can see it. These agents held a confirmation question
  that Claude Code never shows from a subagent. `/debt:fix`, `/debt:audit`,
  `/semgrep:fix` and the browser-test commands now ask themselves, and apply
  only what was shown. `devin-orchestrator` creates no session without a
  spending cap from you, and `ruvector-memory-manager` leaves its queue alone
  until you approve the flush. `/debt:audit` waits for its scanners through host
  notifications instead of the removed TaskOutput tool, and works when
  `CLAUDE_PLUGIN_ROOT` is not exported.

## 1.9.7

### Patch Changes

- [#1984](https://github.com/KingInYellows/yellow-plugins/pull/1984)
  [`c33fce6`](https://github.com/KingInYellows/yellow-plugins/commit/c33fce60d384452642638c731ed625f9652c069a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Commands and
  skills no longer lose shell positional parameters when invoked with arguments.
  Claude Code replaces bare `$0`-`$9` in command and skill text with the
  arguments, so shell fences now use `${1}` and awk programs use `$(1)`
  (CLAUDE-418).

## 1.9.6

### Patch Changes

- [`e0f0af6`](https://github.com/KingInYellows/yellow-plugins/commit/e0f0af615bf392dfed5db8bec92e97b4ff104740)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  `debt_backfill_todos` to `lib/validate.sh`: it fills a missing `id`, `status`,
  `severity` or `priority` in older todos from the file name, never changes a
  present value, and reports todos missing `category` or `affected_files` for a
  hand edit (CLAUDE-4).

- [#1436](https://github.com/KingInYellows/yellow-plugins/pull/1436)
  [`0b24dbc`](https://github.com/KingInYellows/yellow-plugins/commit/0b24dbc9fb146448ae548e2973908230dc2cb85c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Eval-gated
  model swaps from the Phase 3 leftovers eval (CLAUDE-194): `scan-verifier`
  moves to haiku/low, `staging-promoter` to haiku/medium, and
  `audit-synthesizer` from opus/high to sonnet/medium. `/semgrep:fix` Step 9 now
  treats a verifier answer with no `Verification:` verdict (empty or refused)
  like "Cannot verify" and offers to commit with the new
  `unverified (no verifier result)` trailer, instead of reading it as a pass.

## 1.9.5

### Patch Changes

- [`acbf645`](https://github.com/KingInYellows/yellow-plugins/commit/acbf6452ccaab28fd3c1a6afa1a783684a5d66fd)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Pin
  `effort: medium` on the 34 sonnet agents that had no effort, so they no longer
  run at whatever effort the launching session uses. After the CLAUDE-187 eval,
  route agent-native-reviewer to `sonnet` / `medium`, the duplication and
  ai-pattern scanners to `haiku` / `low`, knowledge-compounder's Context
  Analyzer and Related Docs Finder to `haiku` / `low`, and the `/optimize` judge
  to `sonnet` / `medium`.

## 1.9.4

### Patch Changes

- [`247f773`](https://github.com/KingInYellows/yellow-plugins/commit/247f773eafb3fadcbbd5f9ad7bb9404d5fdcb574)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Replace the
  global ast-grep recipe lock with a per-search token handoff, so the complexity
  and duplication scanners in a parallel `/debt:audit` (and `code-researcher`)
  no longer collide or fall back to Grep (CLAUDE-91). Document the scanners'
  ast-grep value files in the yellow-debt README (CLAUDE-96).

- [`bd272e0`](https://github.com/KingInYellows/yellow-plugins/commit/bd272e0645788f5d35c58a1fec7f8a30b05b109c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Route
  comment-analyzer and project-standards-reviewer to `haiku` / `medium` and
  complexity-scanner to `haiku` / `low`, after the CLAUDE-163 replay eval showed
  equal or better recall. Fix three doc errors the eval found.

## 1.9.3

### Patch Changes

- [`9792007`](https://github.com/KingInYellows/yellow-plugins/commit/9792007055fd59cfacba07908afadf8a2933239c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Active-install
  sibling lookups (`run-github-stack-runtime.js`, yellow-review's
  `lib/sibling-plugin.sh`, yellow-core's `worktree-restack.sh`) now rank a
  `local`-scoped `installed_plugins.json` entry above a `project`-scoped one for
  the same `projectPath`, matching Claude Code's local > project > user
  precedence, and canonicalize `projectPath` and the cwd before comparing them,
  so a project recorded through a symlink still matches.

- [`3c0cd62`](https://github.com/KingInYellows/yellow-plugins/commit/3c0cd62cc7d832bae13605098f2731becdfc86a6)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/setup:all` no
  longer requires `gt` for yellow-review or yellow-debt, since both now submit
  through the enabled stacked-PR provider; `/review:setup` and `/debt:setup`
  report `gt` as needed only with gt-workflow (CLAUDE-160).

  The dashboard adds a `gt_mcp_check` row, and the gt-workflow Detail column
  flags gt below 1.6.7, where the bundled Graphite MCP server is unavailable. A
  third-party `stack`-named gh extension is reported as
  `gh_stack_ext: WRONG_OWNER` instead of `MISSING`, matching
  `lib/stack-tooling-probe.js`, with removal and reinstall steps.

  `/review:pr` now resolves the stacked-PR provider before checkout: Graphite
  uses `gt checkout`, GitHub stacks use `gh pr checkout` and never run `gt`, and
  any unresolved provider state stops before touching the worktree. Step 9 still
  re-resolves the provider before pushing.

## 1.9.2

### Patch Changes

- [`85766df`](https://github.com/KingInYellows/yellow-plugins/commit/85766df25bfc66b93bb3b1423e6309b82de43197)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Guard shell
  blocks that parse `ls`, `ps`, `df` or `top` output against user aliases
  (`ls=eza`, `ps=procs`). Plan listings in `/flow:work`, `/flow:review` and
  `/flow:decompose` now go through `command find -H … -exec ls -t {} +`, so an
  aliased `ls` no longer makes them report "no plans" and zsh's `nomatch` error
  no longer leaks on an empty `plans/`. `/plan:status` and
  `/flow:pick-next-shell` get the same `find` existence check, and the
  archived-plan count in `/plan:status` uses it too, so symlinked plans are
  counted and dotfiles are skipped. The codex status listing, the browser-test
  process check, the yellow-debt scanner and yellow-research code-researcher
  cache-directory permission checks, the yellow-ci remote probes, and the
  ruvector and worktree `.ruvector/` checks use `command`.

## 1.9.1

### Patch Changes

- [`b0787eb`](https://github.com/KingInYellows/yellow-plugins/commit/b0787eb94203744b9ce216600668d247a7fb272b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Sibling-plugin
  lookups in the installed cache now prefer the active install recorded in
  `installed_plugins.json` over the highest numeric version directory, so a
  rolled-back plugin no longer runs an orphaned newer cache copy. This covers
  `lib/run-github-stack-runtime.js`, yellow-review's `lib/sibling-plugin.sh` and
  the git-worktree restack adapter lookup. A project-scoped install applies
  inside its project; the highest version stays the fallback when the file or
  entry is missing or unusable.

- [`9b000b5`](https://github.com/KingInYellows/yellow-plugins/commit/9b000b552796820fb8169e41e3db34bfe715ded0)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Fix
  `READY_GITHUB` stack operations in the installed plugin cache. Commands,
  skills and agents called
  `${CLAUDE_PLUGIN_ROOT}/../github-workflow/lib/github-stack-runtime.js`, which
  exists only in the source tree; the cache is
  `<marketplace>/<plugin>/<version>/`. They now call
  `lib/run-github-stack-runtime.js`, which finds the runtime in either layout
  (highest numeric cached version) and reports `RUNTIME_NOT_FOUND` with a
  recovery action when github-workflow is absent.

## 1.9.0

### Minor Changes

- [`8e64f62`](https://github.com/KingInYellows/yellow-plugins/commit/8e64f621fbdc5feffd5ca3a4382043dc3e5eb7d4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add bounded
  shared read-only skills for local complexity scans and public repository
  DeepWiki research, with inline outputs and safe unavailable-tool and
  authentication boundaries.

### Patch Changes

- [`8e64f62`](https://github.com/KingInYellows/yellow-plugins/commit/8e64f621fbdc5feffd5ca3a4382043dc3e5eb7d4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Quarantine
  recognized credential keys in bracketed dictionary and environment assignments
  before returning bounded complexity source snapshots.

- [`8e64f62`](https://github.com/KingInYellows/yellow-plugins/commit/8e64f621fbdc5feffd5ca3a4382043dc3e5eb7d4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Quarantine
  credential-array declarations before emitting bounded complexity snapshots,
  including sized, unsized and multiline C/C++ arrays.

- [`8e64f62`](https://github.com/KingInYellows/yellow-plugins/commit/8e64f621fbdc5feffd5ca3a4382043dc3e5eb7d4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Fail closed
  after credential markers in bounded complexity snapshots, preventing chained
  fallback values from reaching the model. Report reduced context as partial.

- [`8e64f62`](https://github.com/KingInYellows/yellow-plugins/commit/8e64f621fbdc5feffd5ca3a4382043dc3e5eb7d4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Quarantine
  token-only and empty-username URL userinfo in bounded complexity snapshots
  before returning source to the model.

## 1.8.1

### Patch Changes

- [`e4b7b84`](https://github.com/KingInYellows/yellow-plugins/commit/e4b7b84aeeb6b0a2f6ec5303096b9f350b4280c1)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Remove the
  bundled ast-grep MCP server and use the `ast-grep` CLI directly. The MCP
  server needed `uvx`, git, Python 3.13 and the binary on the PATH Claude Code
  launched with, and `/research:setup` could never confirm it: its probe called
  `find_code` without the required `project_folder`, uv was only installed when
  ast-grep was missing, and an install mid-session could not start a server that
  had already failed. The four `mcp__plugin_yellow-research_ast-grep__*` tools
  are gone.

  `code-researcher` and yellow-debt's duplication and complexity scanners now
  run `ast-grep run` / `ast-grep scan --inline-rules` through Bash when
  `ast-grep` is on PATH and fall back to Grep otherwise. `research-conductor`
  and yellow-review's `silent-failure-hunter` and `type-design-analyzer` have no
  Bash and use their existing search tools. `install-ast-grep.sh` no longer
  installs uv or pre-warms Python, `/research:setup` reports the CLI as a local
  tool (MCP sources now count out of six), and `/setup:all` no longer probes the
  removed tool or checks `uv` (yellow-research bundled sources now count out of
  five).

- [`2562c61`](https://github.com/KingInYellows/yellow-plugins/commit/2562c61c6be8216c60730724336db6c2f9bcb5a0)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Pass ast-grep
  values to the CLI through files instead of heredocs, and never paste any value
  or path into shell source. `code-researcher` and yellow-debt's duplication and
  complexity scanners run two fixed blocks unchanged. The first takes a per-user
  lock in a private 0700 state directory (`$XDG_RUNTIME_DIR/yellow-ast-grep`,
  else `~/.cache/yellow-ast-grep`), creates a values directory with `mktemp -d`
  and records it in a pointer file. The agent writes the pattern, language, path
  or relational rule into that directory with the Write tool, and the second
  block reads the pointer and each value with `$(cat -- file)`. No value is ever
  shell text, so neither a pattern nor a directory name can break out of
  quoting. A concurrent search gets "busy", and a lock older than 15 minutes is
  treated as stale and released without deleting anything. The recipe refuses
  missing, empty or unsafe values and keeps the language and path allow-lists
  and the output caps. It only accepts a directory directly under the resolved
  TMPDIR that holds the first step's marker, and leaves any other directory
  untouched. It creates its trusted `-c` config with `mktemp`, so a planted file
  or symlink is never written through. When it finishes it deletes only its own
  files and then the empty directory, never `rm -rf`, and releases the lock.
  `code-researcher` gains the Write tool for these value files only.

  Document the new `Write` permission and temp-file workflow in the
  yellow-research README and CLAUDE.md, yellow-debt's CLAUDE.md and
  `docs/security.md`.

## 1.8.0

### Minor Changes

- [`864e622`](https://github.com/KingInYellows/yellow-plugins/commit/864e622dbd94117a8a518719260c2db1f32c0dc0)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add a
  first-class `wont-fix` status for findings that are valid but deliberately not
  fixed. `transition_todo_state` accepts `pending`, `ready`, `in-progress` and
  `deferred` → `wont-fix` and `wont-fix` → `pending`, stores an optional
  `wont_fix_reason` (200 characters, counted in codepoints), and repairs the
  hand-written `wont_fix` spelling. `/debt:triage` offers "Defer or won't fix",
  and `/debt:status` counts the new status and prints a repair recipe for legacy
  files.

  A re-audit no longer recreates a closed finding: `audit-synthesizer` skips a
  new finding that matches a kept todo by a code-anchored `fingerprint` (a
  `deferred` finding still comes back), numbers new todos above the highest
  existing id, and no longer deletes a `ready` todo whose slug contains
  `-pending-` or a closed legacy todo whose file name still says `-pending-`.
  Rejecting a finding (`deleted`) now also suppresses it on re-audit while its
  code is unchanged, and `/debt:triage` option 3 is relabelled "Defer or won't
  fix", which adds one prompt before the reason. The fingerprint library now
  finds `yellow-core` in the versioned plugin cache; before,
  `validate_file_path` was undefined in an installed plugin. A finding that
  comes back after being deferred is marked `resurfaced_from` the deferred todo,
  when its fingerprint matches. Closing is idempotent (repeating it says
  "already"), every transition prints a receipt, a rejected one lists the
  allowed targets, and `/debt:status --json` lists the files needing repair in
  `needs_repair`. A reason that starts with a dash is no longer read as a `yq`
  option. A new `status-parity.bats` test fails when a status is missing from
  `status.md`, the `debt-conventions` skill, the README state machine or
  `validate_transition`, or a status other than `pending` is missing from the
  synthesizer's preserve list.

## 1.7.4

### Patch Changes

- [`9ad2fd2`](https://github.com/KingInYellows/yellow-plugins/commit/9ad2fd241602bc0307f56c7bb1e2b178a7273d52)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Harden todo and
  `.debt/` handling against hostile repository content:
  - Never write through a symlink a cloned repository ships. `/debt:audit`,
    `/debt:sync` and every todo transition refuse a symlinked `.debt/`,
    `todos/`, `todos/debt/` or todo file, and write through a `mktemp` file in
    the same directory that is then renamed into place. The transition lock is
    now a `mkdir` lock, so a planted `*.lock` or `*.tmp` symlink is never
    written through and `flock` is no longer required.
  - Take a numeric todo id, never a pasted path. `/debt:triage`, `/debt:sync`
    and the `debt-fixer` agent pass only the id to their bash blocks, which
    resolve the file themselves; a filename containing `$(…)` or backticks can
    no longer run. `/debt:fix` accepts an id (`/debt:fix 042`) or the todo path.
    Todo names outside `{id}-{status}-{severity}-{slug}.md` are skipped by
    triage discovery, sync and the SessionStart counter.
  - Fix `/debt:sync` step 8a, which called `extract_frontmatter` without
    sourcing `lib/validate.sh`; it now runs in the bash wrapper and prints the
    fields as JSON.
  - `debt-fixer`: the scope check and the rejected-fix revert skip everything
    under `todos/`. `/debt:fix` renames the todo to in-progress without
    committing, so the scope check used to count the old name (or an untracked
    `todos/`) as an out-of-scope edit and abort every fix, and the revert
    restored the old name and then failed to reset the todo to ready.

- [`2ed5522`](https://github.com/KingInYellows/yellow-plugins/commit/2ed5522de351370bc8f77bbabc0edd695f5b97b3)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Make shell
  blocks work when Claude Code's Bash tool runs them under zsh:
  - yellow-debt: every command and agent block that sources `lib/validate.sh`
    now runs it in a bash child (`bash /dev/fd/3 3<<'TAG'`). Under zsh the
    library's state-transition lock ran a command named `200` and its RETURN
    trap was undefined, so `/debt:triage`, `/debt:fix` and the remediation agent
    left todos untransitioned with a stale `.lock`.
  - yellow-core: `lib/compound-staging.sh` no longer declares `local path` (tied
    to `$PATH` in zsh) and is now tested under both shells; `/setup:all` no
    longer loops over `path`; `/worktree:cleanup` parses `--dry-run` correctly
    under zsh (its 0-based index loop missed it); `/flow:review` and the
    staging-reviewer dedup pass no longer rely on bash-only array key expansion;
    overwriting redirects use `>|` where zsh's `noclobber` would refuse them.

- [`86b8e23`](https://github.com/KingInYellows/yellow-plugins/commit/86b8e23ea411f89c3f935ef1fc1fbdf0998c177d)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Document the
  bash/zsh contract for sourced shell libraries in each plugin's CLAUDE.md:
  which libraries are bash-only and must be sourced in a
  `bash /dev/fd/3 3<<'TAG'` child, and which are dual-shell.

- [`86b8e23`](https://github.com/KingInYellows/yellow-plugins/commit/86b8e23ea411f89c3f935ef1fc1fbdf0998c177d)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Document each
  plugin's shell tier under a consistent `**Shell libraries and zsh:**` note in
  its CLAUDE.md: which libraries are dual-shell or bash-only, and how blocks
  stay runnable under zsh.

- [`86b8e23`](https://github.com/KingInYellows/yellow-plugins/commit/86b8e23ea411f89c3f935ef1fc1fbdf0998c177d)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Follow-up zsh
  fixes from review:
  - Bash-only blocks now run as `bash /dev/fd/3 3<<'TAG'`, which the stacked-PR
    providers' git-push hook can inspect (the earlier
    `bash -c "$(cat <<'TAG' …)"` form was refused as unverifiable) and which
    keeps the caller's stdin.
  - gt-workflow: `gt-setup`'s version check split the version into a 0-based
    array and passed every version under zsh; it now compares with awk.
  - yellow-core: `/flow:compound --in-pr` no longer loses `gh pr view` to zsh's
    `noclobber` (`2>|` onto its mktemp file).
  - yellow-composio: the usage counter writes through a fresh `mktemp` name
    rather than a fixed `.tmp` a repo could ship as a symlink.
  - yellow-ci: validation one-liners single-quote the value.

## 1.7.3

### Patch Changes

- [`ac9831f`](https://github.com/KingInYellows/yellow-plugins/commit/ac9831f647b322c83d16db8489e028b5d3ffba6b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  docs(CLAUDE.md): currency sweep across all plugin CLAUDE.md files — fix stale
  counts and archived-plan paths, replace hardcoded Graphite conventions with
  the `/stack:status` provider rule, correct MCP tool namespaces and dependency
  tables, and add per-plugin Testing sections.

## 1.7.2

### Patch Changes

- [`14a8b21`](https://github.com/KingInYellows/yellow-plugins/commit/14a8b2149167b83ed02725555fba29d8120e5f61)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Quote
  `${CLAUDE_PLUGIN_ROOT}` in every hook command. Claude Code runs shell-form
  hook commands through `sh -c`, so an unquoted placeholder word-splits when the
  plugin cache lives under a path with a space and the hook fails open — a
  PreToolUse guard silently never runs. All commands now use
  `bash "${CLAUDE_PLUGIN_ROOT}/…"` / `node "${CLAUDE_PLUGIN_ROOT}/…"`, as the
  hooks reference recommends. `pnpm validate:plugins` (RULE 6) now errors on an
  unquoted or single-quoted placeholder, tokenises the script argument as one
  shell word (so `"${CLAUDE_PLUGIN_ROOT}"/x.sh` and interpreter flags parse),
  and applies its existence and containment checks to `node` entrypoints as well
  as `bash` scripts.

- [`3812fc6`](https://github.com/KingInYellows/yellow-plugins/commit/3812fc66ed19497a3d3d2fe9c24eefa496fca192)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Remove the
  `hooks/hooks.json` reference mirrors. Claude Code auto-discovers that file and
  also loads the inline `hooks` block in `plugin.json`, so every hook in these
  plugins was registered twice and startup printed
  `hooks.json: unknown key "_comment" ignored`. The inline `plugin.json` block
  (generated from `catalog/`) is now the only Claude-side hook source;
  `hooks/codex-hooks.json` is unchanged. `pnpm validate:plugins` (RULE 7) now
  errors on any `hooks/hooks.json`, with or without inline hooks.

- [`e239b34`](https://github.com/KingInYellows/yellow-plugins/commit/e239b3462d7c65e866d87dc27197b0167dc0e0d7)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Rename the
  skill frontmatter key `user-invokable` to `user-invocable` in every SKILL.md.
  Claude Code (verified against 2.1.259) parses only `user-invocable`; the `k`
  spelling this repo standardised on was silently ignored, so every internal
  skill declared `user-invokable: false` still appeared in the `/` menu. The
  validator gains RULE 20 (error tier) rejecting the old key so it cannot creep
  back through stale templates.

- [`2f39283`](https://github.com/KingInYellows/yellow-plugins/commit/2f39283d69689e9d03c00db8094c058765df1621)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Modernise the
  authoring surface for current Claude Code and the Claude 5 generation. The
  agent-authoring validator now accepts the `fable` model alias and full
  `claude-*` model IDs (V2), understands the post-2.1.63 `Agent` tool name in
  `Agent(bareword):` shorthand checks, and adds RULE 21 — a warning-tier line
  ceiling for commands (500) and agents (300) so the next progressive-disclosure
  pass has a scoreboard. The `tools:` / `allowed-tools:` lists, the `Task(` call
  sites and the tool name in prose are renamed from the legacy `Task` to `Agent`
  (the alias still works), and the pseudo-YAML `Task:` dispatch labels are swept
  as well. The `debt-conventions` scanner template now matches the shipped
  scanners (`model: sonnet`, `effort: low`).

## 1.7.1

### Patch Changes

- [#723](https://github.com/KingInYellows/yellow-plugins/pull/723)
  [`26ddc35`](https://github.com/KingInYellows/yellow-plugins/commit/26ddc355aa98b90e7de88ede7d599fa8a2b83f56)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Resolve the PR
  #716 review findings that survived onto main: route READY_GITHUB through the
  github-stack command surface in the provider router; fix flow:work's GitHub
  linear continuation to stage before `add`; add missing Skill tool grants (plus
  validator RULE 19 enforcing them); close the check-git-push space-separated
  `--git-dir`/`--work-tree`/`--namespace` bypass; harden skill shell transport
  (validated targets, NUL-delimited staging arrays, file-based commit messages,
  pre-staged credential review, untrusted-content fencing); resolve the
  stacked-PR provider before enumeration/adoption in stack-traversal,
  resolve-stack, and review-all; gate debt-fixer todo completion on commit AND
  submit success in both provider branches with affected-file path validation;
  and gate devin review-prs' `gt track` on READY_GRAPHITE.

## 1.7.0

### Minor Changes

- [#716](https://github.com/KingInYellows/yellow-plugins/pull/716)
  [`d422f55`](https://github.com/KingInYellows/yellow-plugins/commit/d422f55472f16bc14503236d7b64de5e9de4b15f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - The
  `debt-fixer` agent and `debt:fix` command now resolve the active stacked-PR
  provider once via `stack-provider-router` before committing, instead of
  hardcoding Graphite. The Graphite path is unchanged.

## 1.6.10

### Patch Changes

- [#671](https://github.com/KingInYellows/yellow-plugins/pull/671)
  [`4b35a76`](https://github.com/KingInYellows/yellow-plugins/commit/4b35a760a354e06ab3b845a19ce0e2ba878e3b20)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Correctness,
  contract-wording, and sweep-completeness follow-ups deferred from the PR
  #666/#667 review loops
  - yellow-ruvector: memory-manager queue rewrite retains entries whose
    processing failed (failed `file_change` re-index included), not only failed
    `hooks_remember` stores.
  - yellow-semgrep: `/semgrep:fix` verify-outcome language aligned with
    scan-verifier's findings-at-modified-lines WARNING contract.
  - yellow-ci: runner-diagnostics SSH rule now covers its own Step 3
    connectivity check ("Steps 3 and 4").
  - yellow-mempalace: `/mempalace:kg` closet definition moved out of the render
    placeholder into prose.
  - yellow-devin: devin-orchestrator documents the non-interactive default for
    the `max_acu_limit` question; devin-workflows tier table points at the
    in-file M3 definition.
  - yellow-debt / yellow-linear: bare "(M3)" jargon rewritten to
    confirmation-gate plain language (same class as the PR #666 sweep).
  - yellow-core: `/plan:complete` states rules inline instead of citing the
    maintainer-local MEMORY.md; the AskUserQuestion `Other`-label rule is
    standardized to one canonical phrasing across `decompose`, `expand-shell`,
    `spec`, and `work`, with expand-shell's `Other` option moved last to match
    its siblings.

## 1.6.9

### Patch Changes

- [#666](https://github.com/KingInYellows/yellow-plugins/pull/666)
  [`5a0b9c5`](https://github.com/KingInYellows/yellow-plugins/commit/5a0b9c5190885e45927aa9afd63a779e69bacd67)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Prompt-quality
  correctness pass across instructional markdown, driven by the updated
  prompting-guidance research (docs/research/best-practices/
  gpt-claude-latest-model-prompting-guidance.md and its 2026-07-27 addendum).

  Fixes fall into four classes: (1) dangling or stale references — archived plan
  paths, a nonexistent MCP tool name, "MEMORY.md" citations that do not resolve
  for installed users, undefined jargon like "(M3)" and "the keystone"; (2)
  contradictions between paired files — dedup-threshold drift (0.85 vs the
  canonical 0.82), revert/retry option mismatches, doc claims the referenced
  code disproves; (3) ambiguous or unactionable instructions — AskUserQuestion
  free-text options not labeled `Other`, undefined shell variables in
  illustrative bash, branches with no specified check; (4) Codex-exposed
  gt-workflow skills assuming Claude-only primitives (AskUserQuestion, the Skill
  tool) with no host branch — each now carries an "On Codex" fallback, with
  generated codex/ artifacts regenerated. No command interfaces changed.

## 1.6.8

### Patch Changes

- [#571](https://github.com/KingInYellows/yellow-plugins/pull/571)
  [`85dab41`](https://github.com/KingInYellows/yellow-plugins/commit/85dab411886e2d9c4731775c78ef4ef7140654a7)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - fix: replace
  stale Linear MCP tool name in /debt:sync (`create_issue` → `save_issue` with
  `team`/`project`/`labels` params); restore the missing file-scope-validation
  bash block in debt-fixer Step 3 (was a dangling "see original agent" stub);
  use canonical 3-segment `yellow-debt:remediation:debt-fixer` subagent
  reference in /debt:fix

## 1.6.7

### Patch Changes

- [#529](https://github.com/KingInYellows/yellow-plugins/pull/529)
  [`8a004b7`](https://github.com/KingInYellows/yellow-plugins/commit/8a004b7f30dcd0b9858f027b7cb5f57d120d398c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - refactor:
  extract validate_file_path to shared yellow-core/lib/validate-fs.sh

  `validate_file_path()` (and `canonicalize_project_dir()`) were copy-pasted
  across `yellow-ci`, `yellow-ruvector`, and `yellow-debt` with divergent
  implementations — a security fix to one copy was easily missed in the others
  (debt audit findings 002/003/004).
  - `plugins/yellow-core/lib/validate-fs.sh` — new canonical home for both
    functions, sourced via `${CLAUDE_PLUGIN_ROOT}/../yellow-core/lib/` per the
    `credential-status.sh` precedent. Canonical impl = yellow-ruvector's
    (separate `canonicalize_project_dir`, `tr -d` newline detection, explicit
    symlink-escape block) plus two deliberate enhancements: optional `$2`
    project root with git-toplevel fallback (yellow-debt callers rely on it),
    and internal root canonicalization for reliable containment checks.
  - The three plugins' local `lib/validate.sh` files now source the shared
    helper with a `[ -f ]` guard and keep only their plugin-specific validators.
  - `plugins/yellow-core/tests/validate-fs.bats` — canonical test suite; each
    plugin's `validate.bats` sources the shared lib directly.

  Review pass follow-ups in this PR:
  - Idempotency guard (`_VALIDATE_FS_LOADED`) added to validate-fs.sh so
    double-sourcing (test setup + runtime hook chain) is safe.
  - yellow-debt declares yellow-core as a required `dependencies` entry; the
    consuming `lib/validate.sh` now warns to stderr when the helper is absent
    rather than letting callers fail silently at exit 127.
  - AGENTS.md and `plugins/yellow-{core,debt,ruvector}` docs updated to point to
    the new shared lib (parallel to the credential-status.sh precedent).
  - `ruvector-conventions` SKILL.md updated to describe the actual `cd+pwd -P` /
    `realpath` validation (no longer `realpath -m`).

## 1.6.6

### Patch Changes

- [`5547dbf`](https://github.com/KingInYellows/yellow-plugins/commit/5547dbf602946a8d8d29dc8f22bbef6abe5ca24c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Tier
  yellow-debt scanners and yellow-core workflow agents to explicit sonnet/effort
  frontmatter (Phase 2 of M-A-01).

  **yellow-debt scanners + remediation** — taxonomy-driven single-pass analysis;
  Sonnet is the quality ceiling. `effort: low` for the parallel scanner tier.
  - `ai-pattern-scanner`, `complexity-scanner`, `duplication-scanner`,
    `architecture-scanner`, `security-debt-scanner`: `model: sonnet` +
    `effort: low`
  - `debt-fixer`: `model: sonnet` (no `effort:` change). Spot-check passed —
    `isolation: worktree` is model-agnostic and tools list contains no
    Opus-tier-only entries.

  **yellow-core workflow** — sophisticated retrieval/orchestration without
  Opus-level synthesis (sub-agents handle the actual writing):
  - `knowledge-compounder`: `model: sonnet` — orchestrates dispatch and novelty
    detection; sub-agents do the synthesis.
  - `session-historian`: `model: sonnet` — BM25 + cosine + RRF retrieval with
    secret redaction. Ranking-and-returning is a Sonnet-ceiling task.

  Distinguished from `security-sentinel` (Opus, active vulnerability audit)
  which stays unchanged.

## 1.6.5

### Patch Changes

- [`b52d058`](https://github.com/KingInYellows/yellow-plugins/commit/b52d0583f1afd9cc11259b8e4eac62a124596623)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add explicit
  `model:` and `effort:` frontmatter to 8 phase-1 agents to escape the
  inheritance trap on narrow-role agents and add chain-of-thought depth to
  synthesizers/orchestrators.
  - `product-lens-reviewer` (yellow-docs): `model: sonnet` (matches sibling
    reviewers' explicit tiering)
  - `gemini-reviewer`, `opencode-reviewer` (yellow-council): `model: haiku` +
    `effort: low` — CLI relay agents that do no reasoning
  - `learnings-researcher` (yellow-core): `model: haiku` + `effort: low` — BM25
    retrieval, no synthesis; called on every `/review:pr` and `/workflows:plan`
  - `runner-assignment` (yellow-ci): `model: haiku` + `effort: low` —
    deterministic label-matching against fixed runner taxonomy
  - `audit-synthesizer` (yellow-debt): `effort: high` (model already `opus`) —
    cross-scanner deduplication and confidence gating benefit from extended CoT
  - `research-conductor` (yellow-research): `effort: high` (model already
    `opus`) — multi-source fan-out routing involves ambiguous decomposition
  - `brainstorm-orchestrator` (yellow-core): `model: sonnet` + `effort: high` —
    iterative dialogue with research integration; Sonnet is the structured-
    orchestration ceiling

## 1.6.4

### Patch Changes

- [`c3cdfdb`](https://github.com/KingInYellows/yellow-plugins/commit/c3cdfdb5a2c0d260e32096a524c4712fe277d019)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add `$schema`
  pointer to all remaining plugin manifests:
  `https://json.schemastore.org/claude-code-plugin-manifest.json`

  Per https://code.claude.com/docs/en/plugins-reference, Claude Code's plugin
  loader ignores this field at load time, but editors and IDEs use it for
  autocomplete and inline validation against the official remote validator
  schema. yellow-core received the pointer earlier in the stack as a
  single-plugin probe; this PR extends it to the other 17.

  Also documents local vs remote validator divergence in CONTRIBUTING.md with a
  recipe for empirical install testing (`claude plugin validate`,
  `claude --plugin-url`, fresh-install probe). The `claude plugin validate` CI
  integration is deferred to a follow-up PR pending CI runtime evaluation.

## 1.6.3

### Patch Changes

- [`13bc50d`](https://github.com/KingInYellows/yellow-plugins/commit/13bc50dda24a384aae78d7340baa8e866cb2791c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - X-01 (audit
  2026-05-07): declare cross-plugin MCP dependencies in three consumer manifests
  that silently require yellow-linear's MCP at runtime. Surfaces install-time
  coupling that previously failed opaquely as "MCP tool not found".

  **yellow-debt:** `/debt:sync` uses
  `mcp__plugin_yellow-linear_linear__create_issue` to push debt findings to
  Linear as issues.

  **yellow-ci:** `/ci:report-linear` uses the same Linear MCP tool to create
  issues from CI failure diagnoses.

  **yellow-chatprd:** `/chatprd:link-linear` uses it to bridge ChatPRD documents
  to Linear issues.

  All three deps are declared `optional: true` (matches npm
  `peerDependenciesMeta` semantics: declared as soft deps for
  audit/documentation purposes; consumers degrade gracefully when yellow-linear
  is absent — the Linear-specific commands surface "plugin not installed" rather
  than crashing).

  The schema extension (`schemas/plugin.schema.json`) and validator addition
  (RULE 11 in `scripts/validate-plugin.js`) ship in the same PR but do not
  require a changeset (root-level files, no plugin touches).

  ⚠️ External smoke gate: do NOT tag a release until a fresh
  `claude plugin install` smoke test confirms Claude Code's remote validator
  accepts the new `optional` and `reason` fields. Local CI passing does NOT
  guarantee remote validator acceptance — see
  `docs/solutions/build-errors/userconfig-type-title-remote-validator-drift.md`
  for the precedent on local-vs-remote validator drift.

## 1.6.2

### Patch Changes

- [`2d71b33`](https://github.com/KingInYellows/yellow-plugins/commit/2d71b33916041afb1bf3a7b240a463de803c33e9)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Remove the v1.0
  → v2.0 dual-read migration path from the audit-synthesizer. The synthesizer
  now warns and skips any artifact with `schema_version` other than `"2.0"`. The
  `_migrated_from` stamp, `stats.migrated_from_v1` counter, and the SKILL.md
  "Schema Migration" section are removed; the `+0.05` confidence-gate bump on
  `failure_scenario == null` (the permanent v2.0 calibration arm) is preserved.

  `.debt/scanner-output/` is gitignored and typically overwritten by audit runs,
  so no version-controlled artifact is broken. Re-run all scanners after
  upgrading to regenerate v2.0 outputs; a full `/debt:audit` overwrites each
  scanner's output before synthesis. If you previously ran a partial audit
  (e.g., `--category`) or a scanner failed, delete stale
  `.debt/scanner-output/*.json` files before re-running so the synthesizer does
  not skip them.

  Background:
  `docs/brainstorms/2026-05-07-yellow-debt-dual-read-removal-brainstorm.md`.

## 1.6.1

### Patch Changes

- [`26026ce`](https://github.com/KingInYellows/yellow-plugins/commit/26026ce6b0bf38307aca7621a57e3560a551bba3)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Audit-only
  confirmation that all 5 scanner agents (ai-pattern, architecture, complexity,
  duplication, security-debt) emit the canonical v2.0 schema per the
  `debt-conventions` skill. The full v2.0 finding schema includes `finding`,
  `file`, `failure_scenario`, `confidence`, `category`, `severity`, `effort`,
  and `fix` (see `plugins/yellow-debt/skills/debt-conventions/SKILL.md` for the
  authoritative field list); each scanner's "Output Requirements" section
  delegates to that skill rather than enumerating the fields inline. Closes Wave
  3 #7 from the EveryInc merge plan.

  Verified by line-grep against each scanner's "## Output Requirements" section
  (referencing section heading rather than line number so this audit record does
  not go stale on subsequent edits):
  - `ai-pattern-scanner.md` "## Output Requirements" → cites `debt-conventions`
    v2.0 ✓
  - `architecture-scanner.md` "## Output Requirements" → cites v2.0 ✓
  - `complexity-scanner.md` "## Output Requirements" → cites v2.0 ✓
  - `duplication-scanner.md` "## Output Requirements" → cites v2.0 ✓
  - `security-debt-scanner.md` "## Output Requirements" → cites v2.0 ✓

  The dual-read logic in `audit-synthesizer.md` ("### 1. Read Scanner Outputs"
  section) handles v1.0 → v2.0 migration via explicit `schema_version` field
  check, so existing `.debt/scanner-output/*.json` files do not break on
  re-encounter. No code changes required in this PR.

  No body changes to scanner agents; this PR exists to record the audit
  completion in the changelog and bump the patch version so downstream catalog
  version sync reflects the verified state.

## 1.6.0

### Minor Changes

- [`01cc4c0`](https://github.com/KingInYellows/yellow-plugins/commit/01cc4c0246115a5bd3a60d26b956eed90626456b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  prompt-injection hardening to debt scanners and CI agents

  Adds the CRITICAL SECURITY RULES + content-fencing block (already present in
  yellow-core and yellow-review review agents) to 5 yellow-debt scanners
  (ai-pattern, architecture, complexity, duplication, security-debt) and 4
  yellow-ci agents (failure-analyst, workflow-optimizer, runner-assignment,
  runner-diagnostics). These agents read untrusted content (source code, CI
  logs, workflow files) and benefit from the same injection-defense posture as
  the review agents.
  - yellow-debt scanners use the canonical pattern from yellow-core review
    agents (`--- code begin ---` fence, "code comments" wording) which matches
    the `debt-conventions` skill.
  - yellow-ci agents use artifact-typed delimiters (`--- begin ci-log ---`,
    `--- begin workflow-file: <name> ---`, `--- begin runner-output: ... ---`)
    defined in the `ci-conventions` skill, since CI agents process logs and
    workflow files rather than source code.

### Patch Changes

- [`01cc4c0`](https://github.com/KingInYellows/yellow-plugins/commit/01cc4c0246115a5bd3a60d26b956eed90626456b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add deliberate
  model routing and per-repo plugin lint script

  **Model routing** — set explicit models on 5 agents/commands where the default
  `inherit` is wasteful or insufficient:
  - `model: haiku` on pure display/status commands (`debt:status`,
    `semgrep:status`) — matches precedent in `ci:status`. Low reasoning needs
    don't require Sonnet-level inference.
  - `model: opus` on heavy-reasoning agents: `architecture-strategist` (SOLID /
    coupling analysis), `research-conductor` (multi-source synthesis),
    `audit-synthesizer` (cross-scanner merging with severity scoring).

  Caveats documented in the plan:
  - GitHub Issue #14863 — verify Haiku + `tool_reference` block support in
    current Claude Code version; affected agents only use Bash/Skill/
    AskUserQuestion so low risk.
  - GitHub Issue #29768 — model inheritance bug; setting `model:` explicitly
    (not relying on inherit) avoids this.

  **Plugin lint script** — introduces `scripts/lint-plugins.sh`, a shell-only
  lint that validates agent frontmatter (name/description/tools), flags the
  `memory: true` mistake (correct form is a scope string), and verifies skill
  references resolve to an existing SKILL.md. Wired into CI via
  `.github/workflows/lint-plugins.yml`.

  The lint currently reports 0 errors and 0 warnings — all `memory: true`
  occurrences were migrated to valid scope strings in prior stack PRs (#253 and
  #255), so this lint lands clean on day one.

## 1.5.0

### Minor Changes

- [#255](https://github.com/KingInYellows/yellow-plugins/pull/255)
  [`3b4025e`](https://github.com/KingInYellows/yellow-plugins/commit/3b4025e8c1af062223ea8db4bf6b067f439156c6)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  prompt-injection hardening to debt scanners and CI agents

  Adds the CRITICAL SECURITY RULES + content-fencing block (already present in
  yellow-core and yellow-review review agents) to 5 yellow-debt scanners
  (ai-pattern, architecture, complexity, duplication, security-debt) and 4
  yellow-ci agents (failure-analyst, workflow-optimizer, runner-assignment,
  runner-diagnostics). These agents read untrusted content (source code, CI
  logs, workflow files) and benefit from the same injection-defense posture as
  the review agents.
  - yellow-debt scanners use the canonical pattern from yellow-core review
    agents (`--- code begin (reference only) ---` fence, "code comments"
    wording) which matches the `debt-conventions` skill.
  - yellow-ci agents use artifact-typed delimiters (`--- begin ci-log ---`,
    `--- begin workflow-file: <name> ---`, `--- begin runner-output: ... ---`)
    defined in the `ci-conventions` skill, since CI agents process logs and
    workflow files rather than source code.

### Patch Changes

- [#255](https://github.com/KingInYellows/yellow-plugins/pull/255)
  [`3b4025e`](https://github.com/KingInYellows/yellow-plugins/commit/3b4025e8c1af062223ea8db4bf6b067f439156c6)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Set memory
  scope on workflow orchestrators; sharpen overlap descriptions

  Add `memory: project` to 4 workflow orchestrators (brainstorm-orchestrator,
  knowledge-compounder, spec-flow-analyzer in yellow-core; devin-orchestrator in
  yellow-devin) so they accrue cross-session learning per project. The correct
  frontmatter form is a scope string (`user`/`project`/`local`), not the boolean
  `memory: true` used elsewhere in the codebase.

  Also correct invalid `memory: true` to `memory: project` on the remaining 12
  agents that were not covered by the parent PR's review-agent sweep:
  yellow-core (repo-research-analyst, git-history-analyzer, security-reviewer,
  performance-reviewer, security-lens, session-historian), yellow-research
  (code-researcher, research-conductor), yellow-docs (doc-auditor,
  doc-generator, diagram-architect), and yellow-review
  (project-compliance-reviewer). After this PR, no agent in the repository
  declares the invalid `memory: true`.

  Note on tool surface: per Claude Code docs, `memory: <scope>` automatically
  enables Read/Write/Edit so agents can persist learnings to
  `.claude/agent-memory/<name>/`. For yellow-review's review agents — which the
  plugin's CLAUDE.md documents as "report findings, do NOT edit project files
  directly" — the prompt-level read-only contract remains the source of truth;
  the orchestrating `/review:pr` command applies all fixes. The implicit
  Write/Edit grant is required for memory persistence and does not reflect a
  change in agent responsibility.

  Sharpen the `description:` trigger clauses for two overlap pairs:
  - security-sentinel (active vulnerabilities) vs security-debt-scanner (debt
    patterns that could become vulnerabilities)

  The code-simplicity-reviewer vs code-simplifier pair already had clear
  pre-fix/post-fix trigger clauses — no change needed there.

- [#255](https://github.com/KingInYellows/yellow-plugins/pull/255)
  [`3b4025e`](https://github.com/KingInYellows/yellow-plugins/commit/3b4025e8c1af062223ea8db4bf6b067f439156c6)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Enable true
  parallel execution for multi-agent review sessions

  Add `background: true` to 13 review agents (7 in yellow-core/agents/review, 6
  in yellow-review/agents/review) plus `best-practices-researcher` and update
  orchestrator commands (review-pr.md, resolve-pr.md, work.md, audit.md) to
  explicitly require `run_in_background: true` on each Task invocation.
  Frontmatter flag alone is insufficient — the spawning call must also run in
  the background for agents to run concurrently rather than serially. Also
  correct invalid `memory: true` to `memory: project` (the field requires a
  scope string: `user` / `project` / `local`).

## 1.4.1

### Patch Changes

- [`ab3f2d3`](https://github.com/KingInYellows/yellow-plugins/commit/ab3f2d365c911d8f5bdeff9f9cf0f141f254fb03)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Enable true
  parallel execution for multi-agent review sessions

  Add `background: true` to 15 agents (7 in yellow-core/agents/review, 6 in
  yellow-review/agents/review, plus
  `yellow-core/agents/research/best-practices-researcher` and
  `yellow-review/agents/workflow/pr-comment-resolver`) and update four
  orchestrator commands (`review-pr.md`, `resolve-pr.md`, `work.md`, `audit.md`)
  to explicitly require `run_in_background: true` on each Task invocation, with
  explicit wait gates (TaskOutput / TaskList polling) before any step that
  consumes agent output. Frontmatter flag alone is insufficient — the spawning
  call must also run in the background for agents to run concurrently rather
  than serially.

  Memory field changes: drop the prior `memory: true` from review and research
  agents (it was a no-op and re-adding a scope value would silently activate
  per-spawn MEMORY.md injection of up to ~25 KB across 13+ parallel agents). Set
  `memory: project` only on the three workflow orchestrators
  (`brainstorm-orchestrator`, `knowledge-compounder`, `spec-flow-analyzer`),
  where MEMORY.md context is intentional and the spawn fan-out is small.
  Auditing the broader `memory:` activation across review agents remains a Phase
  1.5 follow-up (plan open question 8).

## 1.4.0

### Minor Changes

- [#316](https://github.com/KingInYellows/yellow-plugins/pull/316)
  [`bc6aa3f`](https://github.com/KingInYellows/yellow-plugins/commit/bc6aa3f7d6a7269d141939615816e9217225a1b1)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - # Scanner
  output schema v2.0 — failure_scenario field, audit-synthesizer

  confidence-rubric gate, dual-read v1.0/v2.0 transition window (W3.13b)

  Bumps `debt-conventions/SKILL.md` from `schema_version: "1.0"` to `"2.0"` and
  restructures the scanner output shape:
  - `affected_files[]` (array) → `file` (single object); multi-file findings
    emit one finding per file instead of packing them into one entry
  - `title` + `description` → flat `finding` string
  - `suggested_remediation` → `fix`
  - new required `failure_scenario` field (string or `null`) —
    one-to-two-sentence concrete production failure: trigger → execution path →
    user-visible or operational outcome. Borrowed from upstream
    `EveryInc/compound-engineering-plugin` `ce-adversarial-reviewer.agent.md` at
    locked SHA `e5b397c9d1883354f03e338dd00f98be3da39f9f`.

  `audit-synthesizer` gains a category-specific confidence-rubric gate (Step 4):
  security-debt/architecture ≥0.80, complexity/duplication ≥0.70, ai-pattern
  ≥0.60. Critical findings survive at ≥0.50 (mirrors the Wave 2 P0-at-anchor-50
  exception). Migrated v1.0 inputs receive a +0.05 threshold bump to compensate
  for the missing `failure_scenario` signal.

  The synthesizer dual-reads `schema_version: "1.0"` and `"2.0"` artifacts
  during the transition window, normalizing v1.0 inputs to the v2.0 in-memory
  shape so existing `.debt/scanner-output/*.json` files do not break re-runs.
  Suppressed findings are preserved in a `suppressed[]` array on the audit
  report (with the gate that suppressed them) rather than silently dropped.

  All 5 scanner agents (`ai-pattern`, `architecture`, `complexity`,
  `duplication`, `security-debt`) updated with category-specific
  `failure_scenario` framing guidance in their Output Requirements sections. The
  yellow-debt README todo template gains a `## Failure Scenario` section so
  triage reviewers see the production-impact framing alongside the debt
  description.

  Schema evolution: scanner output is renamed v1.0 → v2.0 with field renames and
  a new required failure_scenario field. The audit-synthesizer's dual-read
  transition window normalizes v1.0 inputs in-memory, so existing scanner
  outputs continue to work without modification during the transition window.

## 1.3.0

### Minor Changes

- [`dfebc48`](https://github.com/KingInYellows/yellow-plugins/commit/dfebc48f74c6b88cf6c5ccff73e3ad604dca714c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add ast-grep
  MCP tools to 4 high-value review and debt agents

  Add ast-grep structural code search (find_code, find_code_by_rule) with
  ToolSearch-based graceful degradation to silent-failure-hunter,
  type-design-analyzer, duplication-scanner, and complexity-scanner. Each agent
  includes tailored AST vs Grep routing guidance and falls back to Grep when
  yellow-research is not installed.

All notable changes to this plugin are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## Unreleased

_No unreleased changes yet._

---

## [1.2.0] - 2026-03-10

### Minor Changes

- [`69d84c8`](https://github.com/KingInYellows/yellow-plugins/commit/69d84c8f17a23da89979765c434d4e2c0c683935)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Expand
  marketplace setup coverage with dedicated setup commands, repository-root
  aware setup checks, and stricter setup validation guardrails.

---

## [1.1.0] - 2026-02-25

### Fixed

- Remove unsupported `changelog` key from plugin.json that blocked installation
  via Claude Code's remote validator.

---

## [1.0.0] - 2026-02-18

### Added

- Initial release — technical debt audit and remediation with parallel scanner
  agents for AI-generated code patterns.

---

**Maintained by**: [KingInYellows](https://github.com/KingInYellows)
