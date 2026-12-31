# Changelog

## 3.2.1

### Patch Changes

- [#2336](https://github.com/KingInYellows/yellow-plugins/pull/2336)
  [`b088a20`](https://github.com/KingInYellows/yellow-plugins/commit/b088a2079bd9f9050c5a069ad8412f4b8f954f04)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Delegation
  preview: ask for the mode when a request mixes actions or limits its edits,
  such as “Implement the fix. Change no files.”, instead of guessing. Say so
  when a chosen mode contradicts a clear request. Match every ATX heading form
  in a plan, accept a UTF-8 byte order mark, and refuse more characters that
  render as nothing.

## 3.2.0

### Minor Changes

- [#2302](https://github.com/KingInYellows/yellow-plugins/pull/2302)
  [`108008f`](https://github.com/KingInYellows/yellow-plugins/commit/108008f991f8e8acdf9091ad2279d419dd77212f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add a manual
  check for the branch, approved commit ID and Linear line in a draft or
  existing commit. It catches an unexpected link after an explicit `none` and
  misplaced resume trailers without changing the checkout. It also refuses
  redirected Git object stores, checks shortcut references after malformed or
  interrupted links and detects HTML examples that start in prose or span lines.
  A closing tag inside a quoted attribute cannot expose an approved line.

- [#2251](https://github.com/KingInYellows/yellow-plugins/pull/2251)
  [`c449cc8`](https://github.com/KingInYellows/yellow-plugins/commit/c449cc8ef40b4f22d6940a60702e82f41c92a4c2)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add an offline
  worktree helper for local delegation. It previews selected unfinished files,
  captures them on top of local HEAD, and preserves a worker-only patch and
  recovery record for host review.

- [#2252](https://github.com/KingInYellows/yellow-plugins/pull/2252)
  [`79f82ed`](https://github.com/KingInYellows/yellow-plugins/commit/79f82ed136e72cbb8f36e2ea66b70d16942e6283)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Preview a local
  delegation from chat or a plan in Claude Code and Codex. Choose the recipient
  and mode for this task without launching a worker or contacting Linear.

### Patch Changes

- [#2310](https://github.com/KingInYellows/yellow-plugins/pull/2310)
  [`10ad1b1`](https://github.com/KingInYellows/yellow-plugins/commit/10ad1b14d0c46e7e55bfbe1e07f9cc9c9b625639)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - The manual
  submit check now stops when an approved Linear directive falls inside an open
  HTML `<code>` example in a draft or saved commit.

- [#2207](https://github.com/KingInYellows/yellow-plugins/pull/2207)
  [`fe7efe2`](https://github.com/KingInYellows/yellow-plugins/commit/fe7efe29b38e15c8234ab0499ebbcadb38ba5379)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Clarify
  planning, research, review and setup instructions. Keep research parallel,
  preserve the untrusted-input fences and require approval before writes and
  destructive actions where the workflow calls for it.

- [#2171](https://github.com/KingInYellows/yellow-plugins/pull/2171)
  [`6e07c43`](https://github.com/KingInYellows/yellow-plugins/commit/6e07c435987ee2d43b5b8f70443da1b03951fa67)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - The Codex
  rescue in `/flow:work` checks the edited files again before it undoes an edit,
  so an undo can't follow a new link out of the worktree. A file that was
  deleted or created after Codex ran now counts as a changed target, which
  offers a new rescue. A path with a line break is refused, and a `TMPDIR` that
  does not exist gets a clear error.

- [#2171](https://github.com/KingInYellows/yellow-plugins/pull/2171)
  [`6e07c43`](https://github.com/KingInYellows/yellow-plugins/commit/6e07c435987ee2d43b5b8f70443da1b03951fa67)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/flow:review`
  no longer gives up on a branch when a read of GitHub, the remote or the
  provider fails right before a commit: nothing is recorded, and the check runs
  once more. A stop that is recorded while Git can't be read now says what could
  not be read, and the tree counts as unfinished until the new files can be
  listed. A remote that uses an SSH alias of another host is no longer taken for
  the repository of the pull requests. New files of a fix that was never
  committed or stopped now keep the tree unfinished at the end.

- [#2300](https://github.com/KingInYellows/yellow-plugins/pull/2300)
  [`e00061b`](https://github.com/KingInYellows/yellow-plugins/commit/e00061b574f402dbfef79fa2a1d229a304cb4f6e)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Keep unmarked
  review notes and fenced examples intact on a rerun of `/flow:work`, including
  headings in lists and examples after table-like prose. The preview reports how
  to mark or keep the old section. Publication checks the PR and branch again
  and uses the verified PR URL even if the default repository changes.

- [#2299](https://github.com/KingInYellows/yellow-plugins/pull/2299)
  [`cd1d37e`](https://github.com/KingInYellows/yellow-plugins/commit/cd1d37e3cee784f90b3b4a1b03d6c98a699d4428)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Read standard
  and legacy `Flow-Work-Step` trailers when Git uses custom separators. Stop if
  local Graphite metadata contradicts the inferred base. Allow a host in
  `--repo` and check the resolved repository before listing PRs. Stop on
  checkout changes or incomplete or inconsistent PR evidence.

- [#2190](https://github.com/KingInYellows/yellow-plugins/pull/2190)
  [`202e981`](https://github.com/KingInYellows/yellow-plugins/commit/202e9810bd31e285d875ea8ea58ffe8e16bee3b0)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/flow:work`
  now tracks its steps only in the plan file's own checkboxes. It used to ask
  for Claude Code's task-list tools as well, which current models are not
  offered by default. Each step is announced when it starts ("Step 2 of 5") and
  its box is ticked before the next one starts, so a new session can still
  resume.

- [#2289](https://github.com/KingInYellows/yellow-plugins/pull/2289)
  [`4116df3`](https://github.com/KingInYellows/yellow-plugins/commit/4116df349f6072324fd0dad0258f988c0b817933)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Test trailing
  separators in setup paths and keep linked plugin roots out of the dashboard
  and statusline helpers.

- [#2182](https://github.com/KingInYellows/yellow-plugins/pull/2182)
  [`efec238`](https://github.com/KingInYellows/yellow-plugins/commit/efec23896d8d7690775b351f281121ec06ebcdd9)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Close narrow
  races in the background locks.
  - The compound drain and capture locks are released only by the run that holds
    them. A drain or capture that ran past the stale limit no longer removes the
    lock of the session that replaced it, and a symlink at a lock path is
    removed without touching what it points to.
  - The Morph and ruvector install locks appear with their owner's pid already
    in them, so a paused installer can't lose its lock or overwrite the next
    one's.
  - Clearing a stale Morph install lock leaves it alone when another install has
    taken it in the meantime.

- [#2170](https://github.com/KingInYellows/yellow-plugins/pull/2170)
  [`140bd26`](https://github.com/KingInYellows/yellow-plugins/commit/140bd2660178bb87865cd63e8e850899525b69ee)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Temporary files
  get a random name on macOS too. `mktemp` templates in the Codex and council
  agents, `/codex:*`, `/council` and the debugging skill now end in their X's;
  stock macOS used a suffixed template such as `name-XXXXXX.txt` literally, so a
  second or parallel run would fail or share the file. When a council reviewer
  cannot write its fenced output file, `/council` now records `ERROR` for it
  instead of a vote with no evidence behind it.

- [#2197](https://github.com/KingInYellows/yellow-plugins/pull/2197)
  [`0fa628f`](https://github.com/KingInYellows/yellow-plugins/commit/0fa628fe6f0123ca3f3d6740a5e76247ccfdbb96)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Refresh plugin
  READMEs, CLAUDE.md files and reference docs so they match the current code.

- [#2137](https://github.com/KingInYellows/yellow-plugins/pull/2137)
  [`1aedbab`](https://github.com/KingInYellows/yellow-plugins/commit/1aedbab25e225367d0f4a30a8cfc4646797d7f3b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - The README now
  says that, without `perl`, the plugin status time limit only stops the CLI
  process itself.

- [#2285](https://github.com/KingInYellows/yellow-plugins/pull/2285)
  [`7b5e587`](https://github.com/KingInYellows/yellow-plugins/commit/7b5e587b40e2f2b25f2133fb38ee34db6038ebba)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Cover project
  and local install precedence and the fully qualified Skill name in the
  post-submit review tests.

- [#2261](https://github.com/KingInYellows/yellow-plugins/pull/2261)
  [`fd9e8d8`](https://github.com/KingInYellows/yellow-plugins/commit/fd9e8d8b8748d27849013aff64683a8290ead786)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - When Git cannot
  list untracked files as a fix stops, `/flow:review` now reports uncertain
  ownership on recovery. A later save no longer appears as the fix's work. Retry
  the missing list before switching stacks. Keep the return to the original
  branch on hold while uncertain files remain untracked.

- [#2258](https://github.com/KingInYellows/yellow-plugins/pull/2258)
  [`b259da8`](https://github.com/KingInYellows/yellow-plugins/commit/b259da85513c106ecead686647990c79daeb86d3)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Protect a newer
  Stop capture from a delayed writer and refuse to release a staging lock
  without its recorded identity.

- [#2308](https://github.com/KingInYellows/yellow-plugins/pull/2308)
  [`d04f5cb`](https://github.com/KingInYellows/yellow-plugins/commit/d04f5cb8be6eda2d2fadf238dd32402d2554260d)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Read completed
  `/flow:work` steps from the original commits. Local Git replacement refs and
  trailer aliases can no longer hide a recorded step or add a false one.
  Preserve valid UTF-8 comment markers and recognize configured trailers in
  paragraphs that also contain prose.

- [#2260](https://github.com/KingInYellows/yellow-plugins/pull/2260)
  [`ffd23b0`](https://github.com/KingInYellows/yellow-plugins/commit/ffd23b02fcbca7e03816b294b57c880daebd1327)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Refuse to undo
  a Codex rescue after a switch to another detached commit, even when the files
  match.

## 3.1.1

### Patch Changes

- [#2155](https://github.com/KingInYellows/yellow-plugins/pull/2155)
  [`a96f22f`](https://github.com/KingInYellows/yellow-plugins/commit/a96f22f55efeef3cb32ee422c917a520b7c9d244)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/flow:review`
  and `/flow:compound` handle the edge cases left over from their rewrite.
  `/flow:review` fixes only through a remote that is the repository of the PRs,
  says so when a PR could not be read, names hooks that come from Git's
  configuration, checks the exact files before each commit, and writes its
  report also after "Only report". `/flow:compound` lets only one save run at a
  time, never lists a save that wrote nothing as saved, and archives an old doc
  only after the new one passed its claim check. `/review:all` reads the
  compounding step it needs and warns when yellow-core is too old for it.

- [#2148](https://github.com/KingInYellows/yellow-plugins/pull/2148)
  [`a2cd88c`](https://github.com/KingInYellows/yellow-plugins/commit/a2cd88c2fa13bee7d25fc54830d5a4afb4603ede)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/flow:work`
  handles more cases when it applies a Codex rescue proposal. It applies nothing
  if you switched to another branch or worktree while the question was open, or
  if the proposal touches a git-ignored file, a `.gitignore` or a submodule, or
  needs more than edits, new files and deletions. If a change fails partway, it
  stops, lists what was applied, and asks whether to undo it. A copy of every
  deleted file stays in a temporary directory. It no longer starts the rescue if
  the installed yellow-codex is older than 0.6.0, which let Codex edit files
  directly.

- [#2166](https://github.com/KingInYellows/yellow-plugins/pull/2166)
  [`4cc8fc9`](https://github.com/KingInYellows/yellow-plugins/commit/4cc8fc9d9cc387586ba738bd3a6c51d0fec90f84)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/flow:work`
  now passes the Linear line it settled with you to the submit skill, so the
  last commit keeps it and you are not asked twice. `smart-submit` and
  `/github-stack:submit` take it as
  `--linear-line <branch> part-of|closes <ISSUE-ID>` (or `none`) and stop before
  staging when it does not fit the checked-out branch. In stack mode, the review
  now always covers the top pull request, and revising the plan settles the
  Linear lines again and names submitted pull requests whose line is now wrong.

- [#2165](https://github.com/KingInYellows/yellow-plugins/pull/2165)
  [`41f16ec`](https://github.com/KingInYellows/yellow-plugins/commit/41f16ecc92b9215e30fd5e257ac3f758671496c8)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/flow:work`
  keeps the review notes on a PR correct. It adds them only when the PR has the
  reviewed commit, replaces only its own text between two marker comments,
  removes old notes after a clean run, and in a linear stack puts each note on
  the PR it belongs to. Fixes that the final review of a stack makes are now
  submitted. Its temporary files go into one private directory per run.

- [#2150](https://github.com/KingInYellows/yellow-plugins/pull/2150)
  [`45be868`](https://github.com/KingInYellows/yellow-plugins/commit/45be86821ef19d7e58ab1802b3b5f8ab8d6c2461)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Stop pasting
  raw command arguments into shell blocks. Claude Code puts the argument text
  into a command unescaped, so a quote or `$(...)` in it ran as shell before any
  check. `/plan:complete`, `/worktree:restack`, `/worktree:cleanup`,
  `/docs:audit`, `/docs:generate`, `/docs:refresh`, `/docs:review` and
  `/flow:deepen-plan` now read and check the argument first. Paths that contain
  a single quote or a line break are refused.

  `/docs:refresh` and `/docs:review` also lost values such as the repository
  root between shell calls. Each now does that work in one block, so the check
  that a path stays inside the repository takes effect, and `/docs:refresh`
  finds changed files in every folder.

- [#2168](https://github.com/KingInYellows/yellow-plugins/pull/2168)
  [`943c9ac`](https://github.com/KingInYellows/yellow-plugins/commit/943c9ac0f204ab424fbc1ba049a1ff61fa13afa6)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - On Graphite, a
  resumed `/flow:work` no longer risks repeating a finished step. `smart-submit`
  replaces the last commit's message and used to drop the `Flow-Work-Step` lines
  that a resume reads; it now keeps them as the last paragraph. `/flow:work`
  keeps them in its own final commits too, and ticks any committed step's empty
  box before it submits, in case an older gt-workflow drops them.

## 3.1.0

### Minor Changes

- [#2086](https://github.com/KingInYellows/yellow-plugins/pull/2086)
  [`50fd2cf`](https://github.com/KingInYellows/yellow-plugins/commit/50fd2cfb46d47ea87f0a9fb13587b33fd6ff02df)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/flow:compound` now asks for approval itself. The `knowledge-compounder`
  agent could not reach the user, so it returns drafts and no longer has `Bash`,
  `Write` or `Edit`. Its extraction subagents run as the new
  `learning-extractor`, which has only `Read`, `Grep` and `Glob`. The command
  shows the complete text and paths, asks, and writes exactly that preview,
  refusing targets that changed. `/review:pr`, `/review:all`,
  `compound-lifecycle` and `optimize` hand their input to the command.

### Patch Changes

- [#2084](https://github.com/KingInYellows/yellow-plugins/pull/2084)
  [`2f24d77`](https://github.com/KingInYellows/yellow-plugins/commit/2f24d772e3f3bf1767136a711405d7b7faaa3813)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/flow:brainstorm` now asks its questions and saves the document itself. Its
  agent could not reach the user, because Claude Code gives subagents no
  question tool. The agent returns one open question or a draft, and nothing is
  written before you choose Save. The `ideation` skill hands its chosen approach
  to the command.

- [#2080](https://github.com/KingInYellows/yellow-plugins/pull/2080)
  [`720f54e`](https://github.com/KingInYellows/yellow-plugins/commit/720f54e5feb907cfe50329debfed7936cc92ff25)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Ship the MIT
  notice for text adapted from Every's Compound Engineering plugin in
  `THIRD_PARTY_NOTICES.md`, with the files it applies to.

- [#2125](https://github.com/KingInYellows/yellow-plugins/pull/2125)
  [`bf4aa55`](https://github.com/KingInYellows/yellow-plugins/commit/bf4aa55331c97e9ab02b0db10ef827a5650c8544)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/flow:plan`'s
  closing menu now starts `/flow:spec`, `/flow:work` and `/flow:deepen-plan` by
  the name Claude Code's Skill tool resolves. The short form, such as
  `flow:work`, failed with "Unknown skill".

  `/flow:review` without a plan now spells out how to open `/review:pr`.

- [#2136](https://github.com/KingInYellows/yellow-plugins/pull/2136)
  [`e7f01d4`](https://github.com/KingInYellows/yellow-plugins/commit/e7f01d49bcd3f18f0b00352fb38fb74c7d13ceb7)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/flow:review`
  with a PR number, URL or branch now opens `/review:pr`. The name it used
  before gave "Unknown skill", and the command then said that yellow-review was
  not installed.

- [#2091](https://github.com/KingInYellows/yellow-plugins/pull/2091)
  [`4db44d5`](https://github.com/KingInYellows/yellow-plugins/commit/4db44d57e86062a6f5c8eb5129067adf0104d53f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/flow:review`
  now picks the active stacked-PR provider before it changes anything, so it
  works with GitHub stacks as well as Graphite. It reviews pinned commits
  without switching branches, then fixes one branch at a time and restacks once
  at the end. With no ready provider, uncommitted changes, a detached HEAD or a
  PR head that moved, it reports the findings and applies nothing. The same goes
  for a stack with a local branch that the session doesn't cover. Before the
  first checkout it always asks, because tests, Git hooks and filters can run
  the branches' code; when it can't ask, it only reports. When a commit, submit
  or restack fails, it keeps the changes and says which branches were finished.

- [#2129](https://github.com/KingInYellows/yellow-plugins/pull/2129)
  [`94f82ae`](https://github.com/KingInYellows/yellow-plugins/commit/94f82ae5e47b4fe638fce202d37b2e4d03711b4c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/flow:work`
  shows the complete diff of a Codex rescue proposal and applies it only if the
  commit and files are still the ones Codex read. If they moved, or that cannot
  be checked, it applies nothing and says why.

- [#2124](https://github.com/KingInYellows/yellow-plugins/pull/2124)
  [`ee30996`](https://github.com/KingInYellows/yellow-plugins/commit/ee309963f5998414818689952305302b24123c49)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/flow:work`
  and `/flow:pick-next-shell` now call `/linear:sync`, `/review:pr`,
  `/flow:expand-shell`, `/flow:deepen-plan` and `/flow:compound` by the name
  Claude Code's Skill tool resolves. The short form, such as `linear:sync`,
  failed with "Unknown skill".

- [#2128](https://github.com/KingInYellows/yellow-plugins/pull/2128)
  [`0430e46`](https://github.com/KingInYellows/yellow-plugins/commit/0430e463b066045cd77535bb98e54f5f30f59959)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/flow:work`
  recognises the lowercase branch names Linear copies, such as
  `feature/claude-444-short-title`. An ordinary name such as `fix-12` looks the
  same, so it asks before it writes the closing line or updates the issue. The
  issue update after submitting now uses the same ID as the closing line, not an
  ID found elsewhere in the branch name.

- [#2127](https://github.com/KingInYellows/yellow-plugins/pull/2127)
  [`46f9ce3`](https://github.com/KingInYellows/yellow-plugins/commit/46f9ce32e359b926e5a80d1c4f8eff7690bac77a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - When a
  `/flow:work` reviewer fails, `/flow:work` now offers to name it and the
  concern it left unchecked in the pull request body, along with findings you
  chose to ship with. It shows the change and asks first. Code quoted in a
  finding is fenced as reference text, and a finding is checked against the file
  before it is fixed. The question after four failed reviewers no longer says
  that nothing came back when some findings did.

  The `create-agent-skills` guide drops the JSON result-file recipe, which
  nothing used, and describes the file and confirmation line that
  `/research:deep` uses.

- [#2090](https://github.com/KingInYellows/yellow-plugins/pull/2090)
  [`952bb2e`](https://github.com/KingInYellows/yellow-plugins/commit/952bb2e68f83d23e296e13fa0242c109399e8c04)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/flow:work` no
  longer lets its post-submit review edit the branch. It checks the active
  yellow-review first and skips the review when the plugin is missing, older
  than 3.14.0, or can't be identified. It says which, and it never retries
  `/review:pr` without `--report-only`. It also stops when the session still has
  an older command loaded after an update.

- [#2121](https://github.com/KingInYellows/yellow-plugins/pull/2121)
  [`6e8d286`](https://github.com/KingInYellows/yellow-plugins/commit/6e8d28625807005439abc755903bcd4d49928702)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `run-research-helper.sh` now finds the cache helpers of a `--plugin-dir`
  yellow-research that still keeps them in `bin/`. A
  `RESEARCH_HELPER_LIST_TIMEOUT` that is not 1 to 9999 whole seconds keeps the
  10 s limit instead of removing it.

- [#2100](https://github.com/KingInYellows/yellow-plugins/pull/2100)
  [`c2bea83`](https://github.com/KingInYellows/yellow-plugins/commit/c2bea8361728ce2a421aab37eecf3caebc4fa32f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Accept a
  Windows drive path for the plugin folder in `/setup:all` and
  `/statusline:setup`. Both commands stopped without a message on native
  Windows. A plugin path that isn't absolute now gets an error that names it.

## 3.0.1

### Patch Changes

- [#2057](https://github.com/KingInYellows/yellow-plugins/pull/2057)
  [`3184f6b`](https://github.com/KingInYellows/yellow-plugins/commit/3184f6b2a65c84ea75be547afb43d2cff0403355)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - yellow-goal:
  `run-real` and `run-target-bound` no longer SIGKILL the engine when its output
  is rejected. The approval is already used by then, so the engine finishes (or
  stops cleanly) and writes its ledger and bundle before the command reports the
  protocol error.

  yellow-core: the Context7 cache helper works for projects outside Git on their
  own mount and gives up on a stuck `claude plugin list` after 10 seconds.

- [#2051](https://github.com/KingInYellows/yellow-plugins/pull/2051)
  [`4a351b7`](https://github.com/KingInYellows/yellow-plugins/commit/4a351b7afb1d0d4338356fb361fd6b8f5ff2445f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/flow:work`
  collects its four pre-submit reviewers' findings from their final messages
  instead of result files. The reviewers are read-only and could never write
  those files, so every finding was lost and each reviewer was reported as
  failed. The subagent failure convention now limits file handoffs to agents
  that have a write tool.

- [#2050](https://github.com/KingInYellows/yellow-plugins/pull/2050)
  [`fccf6ce`](https://github.com/KingInYellows/yellow-plugins/commit/fccf6cef8ee452a4f2a70f8c4d5881f1407d44cb)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Linear issue
  IDs with six- and seven-letter team keys are recognised whole:
  `/linear:delegate CLAUDE-216` no longer looks up `LAUDE-216`. A longer key or
  number is left unresolved instead of being cut.

- [#2055](https://github.com/KingInYellows/yellow-plugins/pull/2055)
  [`23b2427`](https://github.com/KingInYellows/yellow-plugins/commit/23b2427222ea437a32567b28a0ed96cf387d6625)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - yellow-core:
  the research cache helpers also resolve in a yellow-research install from
  before its `bin/` to `scripts/` move, instead of silently missing.
  yellow-ruvector: list the install library apart from the five scripts.

## 3.0.0

### Major Changes

- [#2027](https://github.com/KingInYellows/yellow-plugins/pull/2027)
  [`063ade4`](https://github.com/KingInYellows/yellow-plugins/commit/063ade4ac1e260e05e5f162ef7e215bef58d6cf9)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Breaking
  change: `/setup:claude-web` no longer writes an active
  `.github/workflows/claude.yml`. To migrate, run the command with
  `--github-actions` to preview and save an inactive manual workflow example
  with an explicit choice of subscription or metered API authentication.
  Preserve existing workflows on every run. To activate the example, follow the
  cloud setup instructions in the plugin README, configure the protected
  environment, then manually move `.github/claude.yml.example` to
  `.github/workflows/claude.yml`.

### Patch Changes

- [#2012](https://github.com/KingInYellows/yellow-plugins/pull/2012)
  [`af297a3`](https://github.com/KingInYellows/yellow-plugins/commit/af297a3fae8b4a72d5265d212a81e1cc114eb3e6)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Reduce the
  context loaded by `/setup:all`. Run the dashboard from the installed plugin,
  require a positive answer before setup, and refresh readiness after the last
  selected setup. Exclude unknown rows and inactive providers from the menu.
  Cancellation ends tool calls and gives a partial summary, including during a
  statusline refresh. Preview the statusline before changing its script, and
  finish any requested backup before replacement. Save the full statusline
  setting and previous generated script together. Verify the active command
  before reporting a successful refresh. Test a private script before replacing
  the active one and keep existing arguments out of setup output.

- [#2030](https://github.com/KingInYellows/yellow-plugins/pull/2030)
  [`1618867`](https://github.com/KingInYellows/yellow-plugins/commit/16188676f970c6e046b3e231523ebcb30a611b36)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - The knowledge
  compounder now classifies solutions by the repair and favors short filenames.
  Consolidation still uses the requested category when valid (CLAUDE-319).

- [#2032](https://github.com/KingInYellows/yellow-plugins/pull/2032)
  [`3e4b9fb`](https://github.com/KingInYellows/yellow-plugins/commit/3e4b9fb6a4eab56db645168dfbc9204c0af30fd3)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Run the
  knowledge compounder's Category Classifier on Haiku at medium effort during
  normal extraction. The classifier still honors valid consolidation targets and
  rejects invalid ones (CLAUDE-319).

- [#2029](https://github.com/KingInYellows/yellow-plugins/pull/2029)
  [`b37de64`](https://github.com/KingInYellows/yellow-plugins/commit/b37de64a9b3d78c905801d6ce069e8a926244c3b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Skip Context7
  cache reads and writes when yellow-research is disabled or its status is
  unknown. Preserve literal backslashes in registry paths and use the inline
  plugin's own cache for source installs.

- [#2026](https://github.com/KingInYellows/yellow-plugins/pull/2026)
  [`cad7b9b`](https://github.com/KingInYellows/yellow-plugins/commit/cad7b9b0aa69d690df36d86abb5eca7511dbade6)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Install
  goal-gen 0.5.0 for the new user-only `/goal:run-target-bound` command. It
  previews an approved v3 manifest and reports cumulative spend and verified
  candidate evidence. The setup dashboard checks the new pin. Scratch and stub
  runs stay on v2.

## 2.18.1

### Patch Changes

- [#1984](https://github.com/KingInYellows/yellow-plugins/pull/1984)
  [`c33fce6`](https://github.com/KingInYellows/yellow-plugins/commit/c33fce60d384452642638c731ed625f9652c069a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Commands and
  skills no longer lose shell positional parameters when invoked with arguments.
  Claude Code replaces bare `$0`-`$9` in command and skill text with the
  arguments, so shell fences now use `${1}` and awk programs use `$(1)`
  (CLAUDE-418).

- [#2004](https://github.com/KingInYellows/yellow-plugins/pull/2004)
  [`3b04adf`](https://github.com/KingInYellows/yellow-plugins/commit/3b04adfc9769f592643f5aa543268853e0ec7d50)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Clarify
  Graphite skill invocation and qualify Graphite references in workflow
  guidance. Check both declared and path-derived command and skill names for
  collisions and reject qualified Claude slash forms in Codex-exposed skills.

- [#1991](https://github.com/KingInYellows/yellow-plugins/pull/1991)
  [`1e99aa8`](https://github.com/KingInYellows/yellow-plugins/commit/1e99aa8c398963327670b09ecfdcb6782cb18cd2)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Move the MCP
  launchers and helper scripts from `bin/` to `scripts/` so these plugins can be
  used on claude.ai, which refuses a plugin with files in `bin/`
  (`claude plugin validate --strict` fails on it from Claude Code 2.1.336). MCP
  `command` paths, the cross-plugin `lc-cache-*` callers in yellow-core's
  best-practices-researcher, docs and tests now point at `scripts/`.

- [#2014](https://github.com/KingInYellows/yellow-plugins/pull/2014)
  [`01c1049`](https://github.com/KingInYellows/yellow-plugins/commit/01c1049f21adadb391119c716a387312f7239947)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - - `/flow:plan`
  now reports when a `.graphite.yml` branch prefix was not applied, and
  `stack-provider-router` notes that classify-only callers do not stop.
  - `best-practices-researcher` now resolves `yellow-research` Context7 cache
    helpers (`lc-cache-lookup`, `lc-cache-lookup-docs`, `lc-cache-write`) via
    `lib/run-research-helper.sh` across both source-tree siblings and versioned
    marketplace cache installs instead of assuming `../yellow-research`.

## 2.18.0

### Minor Changes

- [#1962](https://github.com/KingInYellows/yellow-plugins/pull/1962)
  [`8695a70`](https://github.com/KingInYellows/yellow-plugins/commit/8695a70822f6fc46468389413887518b1d5d5ebe)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/review:all`
  under Graphite now reads `gt log short --stack`, so its stack scope covers
  only the current stack instead of every tracked branch.

  yellow-core now owns the `## Stack Decomposition` format contract in a new
  `stack-decomposition-format` skill. `stack-decompose` loads it instead of
  restating it, and gt-workflow's `gt-stack-plan` loads it on Claude Code;
  gt-workflow's Codex skill and output style keep copies with the same body.
  `/flow:plan` gains `Edit`, so replacing an existing decomposition no longer
  prompts for permission.

  Docs: the yellow-core README describes `/flow:work` resume for ticked and
  unticked items, and the yellow-ci CLAUDE.md says caches without a repository
  fingerprint skip the re-clone check.

- [#1937](https://github.com/KingInYellows/yellow-plugins/pull/1937)
  [`43b8e74`](https://github.com/KingInYellows/yellow-plugins/commit/43b8e749b7a4923305bc37b53d71d4a1d1c73fd2)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/flow:plan` no
  longer needs Graphite to decompose a plan into stacked PRs. It asks the
  stack-provider router which provider is active: Graphite keeps
  `gt-workflow:gt-stack-plan`, and every other state uses the new
  provider-neutral `stack-decompose` skill, which writes the same
  `## Stack Decomposition` section without running any provider command. The
  `/flow:work` Phase 4 heading and yellow-review's plugin, `/review:all`,
  `/review:resolve-stack` and `stack-traversal` descriptions no longer name
  Graphite as the only stack provider.

### Patch Changes

- [#1942](https://github.com/KingInYellows/yellow-plugins/pull/1942)
  [`07758e3`](https://github.com/KingInYellows/yellow-plugins/commit/07758e34db3748e92205bd42fd8d1ae6aa0de5f2)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Shorten
  yellow-core and yellow-review command, agent and skill descriptions and put
  the intended trigger first. The follow-up `/review:pr` eval with an
  independent held-out query measured 0.88 recall. The `/review:resolve` eval
  measured 1.00 recall. No near miss triggered either command.

- [#1939](https://github.com/KingInYellows/yellow-plugins/pull/1939)
  [`959c4ee`](https://github.com/KingInYellows/yellow-plugins/commit/959c4eec6e56a9d4141ddc89f8f6219d7b2a0647)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/flow:work`
  resume no longer rebuilds a stack item whose PR merged and whose branch was
  deleted: the item is reconciled from its merged PR when this checkout built
  the PR head. A fresh run no longer stops when origin cannot be read, and a
  half-built branch is no longer reported as ready to submit. `/stack:select`
  refuses a switch that a narrower-scope disable would undo, and a user-scope
  switch planned from a repository that disables the other provider now still
  disables it at user scope. `/setup:all` shows a plugin installed for another
  project as such instead of suggesting the cached copy be cleared.

- [#1959](https://github.com/KingInYellows/yellow-plugins/pull/1959)
  [`0230059`](https://github.com/KingInYellows/yellow-plugins/commit/023005990850543ca633d6216971226234935703)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Refresh plugin
  READMEs and CLAUDE.md files: yellow-ci session-start cache, yellow-core
  stack-provider and resume notes, and provider-neutral stack wording in
  yellow-review.

- [#1943](https://github.com/KingInYellows/yellow-plugins/pull/1943)
  [`b540a65`](https://github.com/KingInYellows/yellow-plugins/commit/b540a65116b708dabc18d1a56082e37b65f541b2)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - The
  `/worktree:cleanup` example output uses the `<user>` placeholder for the
  Windows user path, matching the other redacted docs.

- [#1965](https://github.com/KingInYellows/yellow-plugins/pull/1965)
  [`25ad150`](https://github.com/KingInYellows/yellow-plugins/commit/25ad150b8b12d6c9c17248a440a3e75d02823f37)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Trigger-first
  description fixes measured with the trigger eval suite. The `debugging` skill
  now fires on fix requests for unexplained bugs and wrong behavior,
  `/flow:plan` fires on "plan out" and phase-and-task breakdowns, and
  `/review:pr` tells the model to pass `--report-only` when the user wants the
  branch left as it is.

## 2.17.4

### Patch Changes

- [#1926](https://github.com/KingInYellows/yellow-plugins/pull/1926)
  [`ea30219`](https://github.com/KingInYellows/yellow-plugins/commit/ea302193309d69c7c0cdffeca5627185cab8e4b3)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Rewrite the
  `debugging` skill and `/flow:plan` descriptions trigger-first so they fire
  from natural prompts (trigger eval recall 0.13 to 1.00 and 0.25 to 0.75, no
  near miss fired).

- [#1927](https://github.com/KingInYellows/yellow-plugins/pull/1927)
  [`0665c42`](https://github.com/KingInYellows/yellow-plugins/commit/0665c42b5d178860991500bada1c70aa77bb7b82)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/flow:work`
  resumes without Graphite and without redoing finished work. The stack progress
  check no longer runs `gt` before the provider is resolved; it reconciles after
  the router, using git and `gh` only. An item submitted before its
  `## Stack Progress` row was written is matched to its pull request
  (repository, head, stack base, local tip) and ticked instead of being created
  and submitted again. Single-branch step commits carry a `Flow-Work-Step`
  trailer, so a step committed before its checkbox was ticked, including the
  first, is recognised on resume. New read-only helper
  `lib/flow-work-resume.js`.

- [#1930](https://github.com/KingInYellows/yellow-plugins/pull/1930)
  [`2ad1422`](https://github.com/KingInYellows/yellow-plugins/commit/2ad1422aa578f045c4253c35470e11a84c367f04)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Read
  `claude plugin list --json` from the repository root in `/stack:status`,
  `/stack:select`, the stack-provider router and guard, `/setup:all`,
  `/statusline:setup`, `/claudemod:setup`, `/linear:setup` and
  `/linear:delegate`. The CLI applies project and local enable overrides only
  for its current directory, so from a subdirectory a project-level disable of a
  user-level plugin read as enabled (CLAUDE-392).

## 2.17.3

### Patch Changes

- [#1916](https://github.com/KingInYellows/yellow-plugins/pull/1916)
  [`63e032f`](https://github.com/KingInYellows/yellow-plugins/commit/63e032fbd8770eb40c0a3758d035e60f60bc7a42)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - /setup:all,
  /stack:status and the stack-provider-router skill probe only the stacked-PR
  provider the repository uses (`.yellow-stack.yml` intent, else the single
  enabled provider), so a GitHub-stacks repository never runs `gt` and a
  Graphite one never runs `gh extension list`. /setup:all and /statusline:setup
  read installed state from `claude plugin list --json`, so a plugin left only
  in the plugin cache no longer shows as installed or needing setup.

## 2.17.2

### Patch Changes

- [#1856](https://github.com/KingInYellows/yellow-plugins/pull/1856)
  [`c8da6d4`](https://github.com/KingInYellows/yellow-plugins/commit/c8da6d425f118f544c386f2246e293b84e27de53)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - github-workflow
  `merge` names the repository gh-stack would merge in and refuses an ambiguous
  one, a URL for another repository, or a repository that changed since the
  preview; `merge-single` reports where the head branch lives so a fork branch
  is not taken for a Graphite one. yellow-core reads gh-stack prerelease
  versions, and `/setup:all` checks git 2.36+ for the GitHub provider
  (CLAUDE-347).

- [#1863](https://github.com/KingInYellows/yellow-plugins/pull/1863)
  [`c77365d`](https://github.com/KingInYellows/yellow-plugins/commit/c77365dd99b0f82358712a504a9a576b08d9058f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Replace the
  `graphite-queue` label as the owner's merge approval with a new
  `merge-approved` label (CLAUDE-345). `check-merge-ready` counts it for medium
  and high tier PRs only when the latest addition of the label was made by a
  listed human by hand (the REST issue events report `performed_via_github_app`
  as null) after the head arrived; an addition made through a GitHub App never
  approves, and unreadable label events are the new `label_events_unknown`
  token. The report's Graphite-specific `queued` field and the merge-ready
  `Queue` row are gone. yellow-core's local-config schema and yellow-linear's
  README describe the new rule and the Graphite merge queue as one path among
  others.

## 2.17.1

### Patch Changes

- [#1844](https://github.com/KingInYellows/yellow-plugins/pull/1844)
  [`74fb064`](https://github.com/KingInYellows/yellow-plugins/commit/74fb064f474c77ff5a32ac3b60a0c4b4629dcbfe)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Keep the
  remaining directory locks exclusive on Ubuntu 26.04, whose uutils `mkdir` can
  tell several racing callers they created the same directory (CLAUDE-348).
  - yellow-core: the compound-staging drain lock and the Stop capture lock are
    held by whoever creates `<lock>/.owner` exclusively (`cs_lock_take`), and
    are released by renaming them aside first (`cs_lock_drop`). The `/setup:all`
    ruvector probe caps what it and any process it leaves behind can write at 2
    MiB, and still probes when `TMPDIR` is unusable.
  - yellow-morph and yellow-ruvector: the install locks, the ruvector model lock
    and its reclaim markers are claimed by an exclusive create of their `pid` or
    `.owner` file. A waiter reclaims a morph lock with an empty or invalid `pid`
    only when it is unchanged a second later, so an owner between its create and
    its write keeps the lock. The morph timeout hint now says `rm -rf`, since a
    held lock always contains its `pid` file.
  - yellow-ruvector co-edit locks: a lock whose `.owner` could not be created is
    removed at once, and an expired reclaim marker is renamed aside whole.
  - yellow-review: the ignored-file guard skips the empty `.owner` files of
    yellow-ruvector's co-edit lock and reclaim markers, which otherwise made
    `run-verify-command` refuse while a co-edit lock or marker existed.

## 2.17.0

### Minor Changes

- [#1819](https://github.com/KingInYellows/yellow-plugins/pull/1819)
  [`32f60d9`](https://github.com/KingInYellows/yellow-plugins/commit/32f60d97c39e347d21de4b82d1d6804886a91cd1)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Make
  GitHub-native stacked pull requests the recommended provider and bring the
  integration up to `gh-stack` 0.3.0.

  github-workflow: `add` no longer passes `--remote` (gh-stack rejects it),
  `init` adopts existing branches bottom to top and refuses a wrong order, a new
  `push` operation, `merge` reduces a pull request URL to its number, and a
  retargeted base is reported as `BASE_CHANGE_UNCONFIRMED` instead of success
  (`--accept-base-change` needs confirmation). The amend skill rebases the
  branches above before re-submitting, submit registers an untracked branch as a
  one-branch stack, the merge preview lists every pull request that will land,
  and setup offers the extension upgrade.

  yellow-core: the tooling probe reports `github/gh-stack` older than 0.3.0 or
  Git older than 2.36 as not ready, `UNSELECTED` recommends
  `/stack:select github` without selecting it, and `/setup:all` reports an
  outdated extension. Adds `docs/stacked-prs-native-migration.md`.

### Patch Changes

- [#1832](https://github.com/KingInYellows/yellow-plugins/pull/1832)
  [`bffc2d6`](https://github.com/KingInYellows/yellow-plugins/commit/bffc2d6503414bb939429deb2af8ee501a8878ab)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/setup:all`'s
  ruvector probe now writes the CLI's `--version` output to a temp file on the
  timeout path too. On systems whose `timeout` kills only its direct child
  (uutils coreutils, the default on Ubuntu 26.04), a leftover child of a CLI
  that ignores TERM held the probe's pipe open and stalled the dashboard for as
  long as that child lived (CLAUDE-346).

  The compound-staging Stop capture and the Jev pre-filter now take their byte
  cap with a shell substring instead of `tail -c` on a pipe, and the 8 KiB cap
  check reads the file directly. On a pipe uutils `tail -c N` can return more
  than N bytes, so a large transcript tail could be staged over the 96 KiB cap.

## 2.16.1

### Patch Changes

- [#1809](https://github.com/KingInYellows/yellow-plugins/pull/1809)
  [`b51a9e7`](https://github.com/KingInYellows/yellow-plugins/commit/b51a9e7e60f99caa95d629384807c76ac4625da5)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Claude Code
  2.1.323 follow-ups (CLAUDE-338): yellow-claudemod declares
  `engines["claude-code"]: ">=2.1.301"` and imports `./policy` without a `.ts`
  extension, clearing the new TS5097 validator warning. The git-worktree
  manager, the review-gate shadow run and yellow-agy now name the Claude Code
  Bash sandbox when `git worktree add` or `remove` fails read-only.

## 2.16.0

### Minor Changes

- [#1774](https://github.com/KingInYellows/yellow-plugins/pull/1774)
  [`d7d2abd`](https://github.com/KingInYellows/yellow-plugins/commit/d7d2abde7b897519eb3b6b83df14d51a229123ee)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Cap every
  background compounding drain with `--max-budget-usd` (3.00 by default,
  `COMPOUND_DRAIN_MAX_BUDGET_USD` overrides it) and log the drain's
  `total_cost_usd` in its drain log. `/compound:review-staged` now pins the same
  model as the SessionStart drain (Haiku unless `COMPOUND_DRAIN_MODEL` is set)
  and uses the same cap; before, a manual drain ran on the session's default
  model.

### Patch Changes

- [#1778](https://github.com/KingInYellows/yellow-plugins/pull/1778)
  [`feb62dc`](https://github.com/KingInYellows/yellow-plugins/commit/feb62dc65b628466df23008594373d93d32c22b2)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Name "the
  current Claude models" in the `create-agent-skills` authoring guidance instead
  of a pinned generation, so the text does not go stale at the next model
  release.

- [#1773](https://github.com/KingInYellows/yellow-plugins/pull/1773)
  [`8889b77`](https://github.com/KingInYellows/yellow-plugins/commit/8889b775cb2380f972943aaed39a7ca98c7086ab)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `create-agent-skills` now describes `disable-model-invocation` correctly: with
  the key set, the entry point's description leaves the session listing, the
  Skill tool refuses it, and it runs only when typed. The skill used to say the
  key "prints markdown only".

- [#1769](https://github.com/KingInYellows/yellow-plugins/pull/1769)
  [`90c9d0f`](https://github.com/KingInYellows/yellow-plugins/commit/90c9d0fd7b2072bbb6d22aa94eac6327b3e52319)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - gt-workflow:
  the eight entry points (`gt-setup`, `smart-submit`, `gt-amend`,
  `gt-stack-plan`, `gt-cleanup`, `gt-sync`, `gt-nav`, `gt-merge`) are now
  user-invocable skills, and the same-named wrapper commands are removed. Claude
  Code resolved each command/skill pair to the wrapper, so the skill body was
  unreachable through the Skill tool. Type `/gt-workflow:<name>`, and pass the
  same qualified name to the Skill tool; a bare `/<name>` was not verified for a
  plugin skill and can be taken by one of your own commands.

  yellow-core and yellow-linear: `/flow:work`, `/flow:plan` and `/linear:work`
  invoke `gt-workflow:smart-submit` and `gt-workflow:gt-stack-plan` by their
  qualified names, `/setup:all` invokes `gt-workflow:gt-setup`, and the setup
  and status hints in yellow-core and yellow-review name `/gt-workflow:<name>`.

- [#1775](https://github.com/KingInYellows/yellow-plugins/pull/1775)
  [`2361b8c`](https://github.com/KingInYellows/yellow-plugins/commit/2361b8ca620206b3efad93d8f66947dbba9cd2c6)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Settled
  decisions in review (CLAUDE-293): `/review:pr` and `/review:all` read the
  `(session-settled: …)` entries of the plan a PR names in its body or commits
  under `plans/` (new `settled-decisions-context` script) and set aside P2/P3
  `maintainability`/`docs` findings that only re-argue one. Set-aside findings
  are listed under Coverage, not applied and not written to the ledger. Defect
  findings, and any finding that shows a settled option cannot work, keep full
  severity. PRs without a plan behave as before.

## 2.15.0

### Minor Changes

- [#1721](https://github.com/KingInYellows/yellow-plugins/pull/1721)
  [`06cfdfa`](https://github.com/KingInYellows/yellow-plugins/commit/06cfdfa4f5ad52f07257904b7ea61cdd2b4de07f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/flow:work`
  runs a simplify pass at the end of Phase 3, before Ship It (CLAUDE-214). It
  dispatches `code-simplifier` plus two new yellow-review agents,
  `test-value-reviewer` and `comment-reviewer` (code files only), on what the
  branch added or changed, applies their fixes without asking, deletes a test
  only after running it green, and skips docs- and Markdown-only diffs with
  "nothing to simplify". `/review:pr` never selects the new agents, and its Step
  8 code-simplifier pass is unchanged.

- [#1732](https://github.com/KingInYellows/yellow-plugins/pull/1732)
  [`81e3dad`](https://github.com/KingInYellows/yellow-plugins/commit/81e3dad8aff2ea10c96bb9f957796e974ab3f5cd)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Rule packs
  (CLAUDE-211): team rules in `rule-packs/<id>/*.md` with `title` and
  `applies_when` frontmatter. `/review:pr` reads them from the PR's base branch
  and gives them, fenced as reference only, to `project-standards-reviewer`,
  which reports contradictions citing `(pack: <id>, <file>)` and caps them at P2
  unless the rule names a concrete consequence. `/flow:plan` adds the packs to
  `learnings-researcher`'s search. Machine-local packs come from
  `rule_pack_dirs` in a user-level or untracked `yellow-plugins.local.md`.
  Repositories without packs behave as before.

- [#1729](https://github.com/KingInYellows/yellow-plugins/pull/1729)
  [`1661347`](https://github.com/KingInYellows/yellow-plugins/commit/1661347e64130bf1c3dccb4ce4f46326328412ed)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Settled
  decisions carry across the flow workflow (CLAUDE-212). A decision the user
  made with a tradeoff in view is recorded as
  `(session-settled: user-directed|user-approved — chosen over <alternative>: <reason>)`
  in brainstorm docs, specs, plans and shells, so later steps build on it
  instead of reopening it. `/flow:plan` collects them from the brainstorm doc, a
  `Settled decisions:` block in its arguments, or the conversation, grades any
  contradicting research, and with the new `--non-interactive` flag writes no
  plan and returns `settled-decision-invalidated` when one cannot work.
  `/flow:work` stops and asks instead of switching away from one silently. The
  protocol, adapted from Compound Engineering, is
  `references/flow-plan/settled-decisions.md`.

## 2.14.0

### Minor Changes

- [#1688](https://github.com/KingInYellows/yellow-plugins/pull/1688)
  [`18fec53`](https://github.com/KingInYellows/yellow-plugins/commit/18fec53094be0b1e262a8b6d39aae09ec3c33aaa)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - The
  compound-staging drain no longer writes into a checkout that a review is
  resolving (CLAUDE-267). `/review:resolve`, `/review:sweep`,
  `/review:sweep-all` and `/review:resolve-stack` hold a review-run lock
  (yellow-review's new `review-run-lock` script). While it is held,
  yellow-core's SessionStart hook starts no drain and `staging-promoter` defers
  its write, so the drain's `.promote-done` sentinels can no longer trip
  resolve's ignored-file stop. `/review:sweep-all` also stops before the first
  PR when a drain is already running.

### Patch Changes

- [#1713](https://github.com/KingInYellows/yellow-plugins/pull/1713)
  [`c353b6b`](https://github.com/KingInYellows/yellow-plugins/commit/c353b6b909e7d57b1146e4f1a48035b10253d638)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Pin
  `effort: medium` on the `knowledge-compounder` agent. Since Claude Code
  2.1.317 a subagent on a different model from the session uses that model's
  saved effort setting, or its default when none is saved, so from an Opus
  session the Sonnet compounder no longer inherited the session's effort level.

- [#1706](https://github.com/KingInYellows/yellow-plugins/pull/1706)
  [`e31af49`](https://github.com/KingInYellows/yellow-plugins/commit/e31af4926180264f50dd067688c7dc7e5894f138)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Narrow the
  remaining resolve races and review-run lock gaps (CLAUDE-270, CLAUDE-271).
  `apply-thread-actions --expected-head` re-reads the PR head before each thread
  and stops with `reason=head-moved` when another writer pushed mid-batch;
  `/review:resolve` passes it. `commit-resolve-fixes` gives its two head checks
  one shared ls-remote budget so several push URLs cannot stretch the run.
  `/review:resolve` and `/review:sweep` refresh their review-run holder during
  long runs. In yellow-core, manual `/compound:review-staged` refuses to start a
  drain while a review holds the checkout, and the SessionStart hook never
  drains a symlinked staging dir.

- [#1695](https://github.com/KingInYellows/yellow-plugins/pull/1695)
  [`670b485`](https://github.com/KingInYellows/yellow-plugins/commit/670b48595aa8d24debc9ccc613cf6466041fd555)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Bring
  `/setup:all` in line with the current per-plugin setup commands: yellow-agy
  now needs agy 1.4.12+, its resolved CLI and `jq`, and the detail names the
  MCP-server opt-in check `/agy:setup` runs; the council tool probe adds `cp`,
  `ln`, `chmod` and `cmp`; yellow-review reports a degraded review-findings
  ledger when `flock` or `realpath` is missing.

## 2.13.0

### Minor Changes

- [#1672](https://github.com/KingInYellows/yellow-plugins/pull/1672)
  [`0c8bc40`](https://github.com/KingInYellows/yellow-plugins/commit/0c8bc4097877f02adbda91c65f51dc8cbb42d0ac)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/linear:delegate` can hand a Linear issue to the local agent, yellow-agy
  (CLAUDE-261). The remote-agent classifier reports yellow-agy under
  `localAgent` and returns the new `READY_AGY` state when no remote-agent
  provider is enabled; yellow-agy sits outside the group's exactly-one rule, so
  it never causes a `CONFLICT`. `--provider agy` picks it in any other state.
  The agy branch runs a plan-only `delegate` on a new `agy/<ISSUE-ID>-r<rev>`
  branch under the owner's grant, and prints the owner's `authorize` line when
  none covers it. After 2026-11-11, `READY_JULES` points to yellow-agy.
  `setup:all` probes `agy_cli_resolved`, and `validate-provider-groups` checks
  the local agent at every consumer site.

### Patch Changes

- [#1648](https://github.com/KingInYellows/yellow-plugins/pull/1648)
  [`7aa6bfb`](https://github.com/KingInYellows/yellow-plugins/commit/7aa6bfb66b220beedf20fedaa380011df134cbea)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add a
  `cross_model_review: auto | off` switch to `yellow-plugins.local.md`. With
  `off`, `/review:pr` never selects `codex-reviewer` and says so in Coverage,
  and `/council` runs only the Claude reviewer unless the user's message for
  that run names the external reviewers. `off` in either the repo or the
  user-level file wins, so a PR head cannot lift a user's `off`; an unrecognized
  value counts as `off`. New `cross-model-mode` script in yellow-review
  (CLAUDE-217).

- [#1673](https://github.com/KingInYellows/yellow-plugins/pull/1673)
  [`e00e41c`](https://github.com/KingInYellows/yellow-plugins/commit/e00e41c8f30380f5fb1c25a9a1bb8fc5d4c74697)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Persona
  reviewers now return anchor-25-and-below findings at that anchor instead of
  dropping them, so `/review:pr` and `/review:all` suppress and count them at
  the single confidence gate. `/devin:review-prs` applies the same gate after
  collecting persona findings. (CLAUDE-256)

## 2.12.0

### Minor Changes

- [#1654](https://github.com/KingInYellows/yellow-plugins/pull/1654)
  [`e53a765`](https://github.com/KingInYellows/yellow-plugins/commit/e53a76579d21c25807ea3692a356f0a54d79eaa8)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `compound-lifecycle` (new Step 9) and `knowledge-compounder` check that the
  repo's agent-instruction file still points agents at `docs/solutions/`, and
  propose one informational line when it does not. Non-interactive runs only
  report the recommendation (CLAUDE-221).

- [#1649](https://github.com/KingInYellows/yellow-plugins/pull/1649)
  [`95bd69a`](https://github.com/KingInYellows/yellow-plugins/commit/95bd69a339e114aad848639f2392d1b31bef2787)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Ground
  solution-doc citations before they land. `validate-solutions` now checks each
  new or modified doc's body for repo paths, commit SHAs and relative links that
  exist nowhere, and for leftover `{{...}}` placeholders (`ERROR-SOL-003`),
  ported from Compound Engineering's validate-doc-claims. `knowledge-compounder`
  grounds its draft before M3 and runs `validate-solutions.js --doc` on the
  written doc when the repo ships it.

- [#1642](https://github.com/KingInYellows/yellow-plugins/pull/1642)
  [`246bea9`](https://github.com/KingInYellows/yellow-plugins/commit/246bea9fbd98ce8e4fb84d2167e3021255b9d45b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Gate every new
  learning on Compound Engineering's durable-bar counterfactual.
  `knowledge-compounder` applies the bar on every path before M3 (explicit
  `/flow:compound` runs no longer lower it), amends stale learnings instead of
  duplicating them, and writes one learning per run. `staging-scorer` emits SKIP
  for excerpts whose lesson is recoverable from the code, tests or docs. RULE 22
  in `validate-agent-authoring.js` keeps the copies byte-identical.

- [#1643](https://github.com/KingInYellows/yellow-plugins/pull/1643)
  [`4af3eeb`](https://github.com/KingInYellows/yellow-plugins/commit/4af3eebaccea1984e410d3ff9fe871d75b9dd709)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add an optional
  `retire_when` frontmatter field to `docs/solutions/` docs, ported from
  Compound Engineering's ce-compound schema. `knowledge-compounder` sets it only
  when a learning holds just while something outside the repo holds (an upstream
  bug, a tool version, a dependency's behavior). `compound-lifecycle` lists
  those docs as their own triage group, checks each condition read-only, and
  routes a met condition to Update, Replace or Delete-and-archive.
  `validate-solutions` rejects a present but empty, non-string or multi-line
  value.

### Patch Changes

- [#1523](https://github.com/KingInYellows/yellow-plugins/pull/1523)
  [`772104d`](https://github.com/KingInYellows/yellow-plugins/commit/772104d9d246623e009d8aafa305a7e41efc0fe0)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Stop capture
  stages nothing when the jq dialogue filter fails, instead of an unfiltered raw
  tail that could carry attachment records such as the prompt snapshot and
  memory files. Documented under Known Limitations in yellow-core CLAUDE.md.

- [#1561](https://github.com/KingInYellows/yellow-plugins/pull/1561)
  [`a47f03a`](https://github.com/KingInYellows/yellow-plugins/commit/a47f03ae593a467bded4abfb0451711739081efd)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add yellow-agy,
  the experimental successor to yellow-jules: a local supervised delegate on the
  Antigravity CLI (`agy`) under the owner's Google AI Pro sign-in. This scaffold
  ships `/agy:setup`, a read-only check of where agy lives (on `PATH` or through
  an exec-only WSL bridge), its version, any API-key or Vertex variables in the
  caller's env or inside WSL, and whether overages are pinned off. `/setup:all`
  now lists yellow-agy and probes `wsl.exe`.

- [#1626](https://github.com/KingInYellows/yellow-plugins/pull/1626)
  [`098fa5f`](https://github.com/KingInYellows/yellow-plugins/commit/098fa5f804b4ace62b95dc5fd0a8f1172485bc3d)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/review:merge-ready` and `check-merge-ready` report approval by risk tier
  (CLAUDE-234). The tier comes from `classify-risk` over the PR's files with
  `.github/review-risk.json` read at the default branch tip. Low needs no human;
  medium and high need a listed human's approval of the head SHA (never a bot):
  an approving review on it, or adding `graphite-queue` after the head arrived,
  since GitHub will not let the owner approve their own PR; high also needs a
  cross-lineage bot review on the head. The new `yellow-plugins.local.md` keys
  `review_approval_gate` (`off`, `advisory` default, `enforce`),
  `review_approval_humans` and `review_cross_lineage_bots` are documented in
  yellow-core's local-config skill.

- [#1644](https://github.com/KingInYellows/yellow-plugins/pull/1644)
  [`6fdb716`](https://github.com/KingInYellows/yellow-plugins/commit/6fdb716a726c812747a79261afdc7bbb2f33fc7e)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  `/review:pr --report-only`: the same findings and ledger write as a normal
  run, with no checkout, edits, commit, push or knowledge compounding. It reads
  the current checkout when that is the clean PR head, and otherwise a detached
  worktree of the PR head that a new `report-only-root` script adds and removes,
  so `git status`, HEAD and the branch stay as they were. `/flow:work` Phase 5
  now passes it; direct `/review:pr` and `/review:sweep` still apply fixes
  (CLAUDE-213).

- [#1612](https://github.com/KingInYellows/yellow-plugins/pull/1612)
  [`8c283de`](https://github.com/KingInYellows/yellow-plugins/commit/8c283de91496686e598899a3afc959eddbe530db)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add the
  `review-gate` dynamic workflow (`/yellow-review:review-gate`), the Hunt → Vote
  → Rank core of the risk-tiered review pipeline: one persona agent per included
  reviewer, a plain-code dedup, one or three verifier votes per finding by
  severity and risk tier, then Important / Nit / Pre-existing ranking with the
  REVIEW.md Nit cap. A reviewer that fails is reported in `coverage.failed`,
  never as a clean review. `/review:pr` runs it in shadow mode when
  `yellow-plugins.local.md` sets `review_pipeline: workflow`: the persona review
  is unchanged and Coverage adds a one-line comparison; the workflow's findings
  are not applied or recorded. yellow-core's `local-config` skill documents the
  new `review_pipeline` value.

- [#1646](https://github.com/KingInYellows/yellow-plugins/pull/1646)
  [`16198c2`](https://github.com/KingInYellows/yellow-plugins/commit/16198c2de842a17769efc54876681fea2302ff6a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/review:pr`
  now numbers findings once and, when related findings form groups, opens its
  report with a `### Themes` section that groups them by shared root cause,
  subsystem, failure mode or fix path, with a preferred fix per group. Grouping
  never changes a finding's severity, route or ledger record, and groups are
  re-partitioned after fixes are applied. New
  `review_grouping: auto | off | always` key in `yellow-plugins.local.md`
  (CLAUDE-218).

## 2.11.7

### Patch Changes

- [#1436](https://github.com/KingInYellows/yellow-plugins/pull/1436)
  [`0b24dbc`](https://github.com/KingInYellows/yellow-plugins/commit/0b24dbc9fb146448ae548e2973908230dc2cb85c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Eval-gated
  model swaps from the Phase 3 leftovers eval (CLAUDE-194): `scan-verifier`
  moves to haiku/low, `staging-promoter` to haiku/medium, and
  `audit-synthesizer` from opus/high to sonnet/medium. `/semgrep:fix` Step 9 now
  treats a verifier answer with no `Verification:` verdict (empty or refused)
  like "Cannot verify" and offers to commit with the new
  `unverified (no verifier result)` trailer, instead of reading it as a pass.

- [#1467](https://github.com/KingInYellows/yellow-plugins/pull/1467)
  [`90f1373`](https://github.com/KingInYellows/yellow-plugins/commit/90f137342accb8238da807bbf3f034fe7054a709)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Stop capture
  keeps only user and assistant records, so text lines no longer take dialogue
  slots and a half-written final line is dropped. A tail with no dialogue is not
  staged, and an older capture of a session that finishes after a newer one no
  longer replaces or re-stages its entry (CLAUDE-199).

- [`85056c4`](https://github.com/KingInYellows/yellow-plugins/commit/85056c4af8b80437abe0e4b1ace51f1e9b43cb9f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - The Stop hook
  capture no longer stages an empty transcript tail when the last 1000
  transcript lines are mostly non-dialogue records (attachments, progress, queue
  operations). The scan window now doubles until it holds 100 dialogue records,
  passes the 96 KiB byte cap, covers the whole file, or reaches 128000 lines.
  Empty tails from different sessions shared one content hash, so drain dedup
  could drop all but one of them (CLAUDE-148).

## 2.11.6

### Patch Changes

- [`5469d7f`](https://github.com/KingInYellows/yellow-plugins/commit/5469d7f31858770b9f4390638e64aba84a499f12)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Documentation
  cleanup. `learnings-researcher` now names `/review:all` instead of the retired
  `/review:review-all`. The gt-workflow, yellow-ci, and yellow-devin READMEs
  document `/gt-merge`, `/ci:report-linear`, `/ci:setup-self-hosted`, and
  `/devin:review-prs`, which shipped without README entries. The github-workflow
  README links the stacked-PR plan at its `plans/complete/` path.

- [`a3100cc`](https://github.com/KingInYellows/yellow-plugins/commit/a3100cc3191e8ed21edfd5b203c71d492bbbdfb6)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Pin the
  goal-gen engine to 0.4.0 (annotated tag `v0.4.0` at `63647f1`,
  `goal-gen-0.4.0.tgz` SHA-256 `e95639e3…ba78`). 0.4.0 splits the engine's
  models by role: extraction on Sonnet, action attempts on Haiku, and retries
  after a failed attempt on Sonnet. The approval-gated real run is unchanged.
  `/setup:all` now reports READY only for engine version 0.4.0.

- [`acbf645`](https://github.com/KingInYellows/yellow-plugins/commit/acbf6452ccaab28fd3c1a6afa1a783684a5d66fd)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Pin
  `effort: medium` on the 34 sonnet agents that had no effort, so they no longer
  run at whatever effort the launching session uses. After the CLAUDE-187 eval,
  route agent-native-reviewer to `sonnet` / `medium`, the duplication and
  ai-pattern scanners to `haiku` / `low`, knowledge-compounder's Context
  Analyzer and Related Docs Finder to `haiku` / `low`, and the `/optimize` judge
  to `sonnet` / `medium`.

## 2.11.5

### Patch Changes

- [`3a99548`](https://github.com/KingInYellows/yellow-plugins/commit/3a99548dd3386ce5958235ce5ecd934de230a425)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Single-source
  the review compact-return schema and depth-gate `reviewer_set.include`.
  - `pr-review-workflow/references/compact-return-schema.md` now holds the
    canonical compact-return schema and persona notes between marker comments.
    Every persona copy (yellow-review's eleven Wave 2 personas, the
    thermonuclear skill, and yellow-core's `security-reviewer` and
    `performance-reviewer`) is marked, and the new `validate:compact-return`
    gate fails a copy whose keys, key order, value types or `rule`/`scope`
    placeholders drift, whose enums widen past the canonical set, or whose notes
    are not byte-identical (CLAUDE-30).
  - `reviewer_set.include` no longer bypasses depth tiering in `/review:pr` and
    `/review:all`. An included `thermonuclear-reviewer`, `adversarial-reviewer`,
    `code-simplicity-reviewer` or `architecture-strategist` that no rule already
    selected is skipped below the medium tier, with a stderr line and a Coverage
    entry. The new `reviewer_set.force_depth` list keeps one running at every
    size (CLAUDE-31).

- [`7b9405b`](https://github.com/KingInYellows/yellow-plugins/commit/7b9405b07dacdb16aa99c21ab70528439f057bf4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Bring
  yellow-ci's CI-log redactor and yellow-core's `cs_redact_secrets` to the same
  set of credential shapes. yellow-ci now also masks `ASIA`/`ABIA`/`ACCA` AWS
  keys, Anthropic, OpenAI, Slack, Stripe, Hugging Face, Tavily (`tvly-`),
  Perplexity (`pplx-`) and Semgrep (`sgp_`) keys, credentials in URL userinfo,
  and bare `Basic <base64>` payloads (decoded to tell a `user:pass` from prose),
  in `lib/redact.sh` and in the four skill references that inline its pipeline.
  yellow-core now also masks `gho_`, `ghr_`, `ghu_` and `pypi-` tokens. A new
  parity test fails when either redactor gains a labelled pattern the other
  lacks, or when an inline copy drifts from `redact.sh`.

## 2.11.4

### Patch Changes

- [`9792007`](https://github.com/KingInYellows/yellow-plugins/commit/9792007055fd59cfacba07908afadf8a2933239c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Active-install
  sibling lookups (`run-github-stack-runtime.js`, yellow-review's
  `lib/sibling-plugin.sh`, yellow-core's `worktree-restack.sh`) now rank a
  `local`-scoped `installed_plugins.json` entry above a `project`-scoped one for
  the same `projectPath`, matching Claude Code's local > project > user
  precedence, and canonicalize `projectPath` and the cwd before comparing them,
  so a project recorded through a symlink still matches.

- [`fdb2df2`](https://github.com/KingInYellows/yellow-plugins/commit/fdb2df22e4966631c01988f1318c8396934f71ed)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Docs only.
  yellow-review's pr-review-workflow skill now says `reply-pr-thread` still
  posts an upgrade reply (`disagree`/`unclear` to `fixed`/`addressed`/`oos`,
  `oos` to `fixed`/`addressed`). yellow-core's git-worktree SKILL.md is trimmed
  to 499 lines, under the RULE 15a ceiling, with no behaviour change.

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

- [`f89a1e9`](https://github.com/KingInYellows/yellow-plugins/commit/f89a1e9e0f4953f62155f82a03a9fc2e2cdb1c16)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Harden the
  `/statusline:setup` settings backups and the context observer's deadline.
  `statusline-settings.py` no longer reuses or writes through a symlink at a
  backup name (a dangling link counts as taken), creates each new backup with
  `O_EXCL|O_NOFOLLOW` at 0600 before applying the source's mode, and writes the
  exact bytes it compared, CRLF included (CLAUDE-52). `context-observer.py`
  cancels its `SIGALRM` deadline and ignores a pending one once recording ends,
  so a deadline that lands just as recording finishes can no longer escape as a
  traceback with a non-zero exit (CLAUDE-51).

- [`1fbd615`](https://github.com/KingInYellows/yellow-plugins/commit/1fbd61507861bbc64a2347f3f5973976b706addc)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - The resolver
  `PATH` screen no longer trusts the setuid and setgid bits: an executable it
  cannot read (so its `#!` line is hidden) now fails closed unless root owns it
  and the user cannot write it, since any user can `chmod 4111` a script of
  their own. Root-owned execute-only binaries, such as Fedora's `sudo` (4111)
  and `sudoreplay` (0111), keep their directory on `PATH`. `harden_git_config`
  now splits `git config --null` records in bash (`read -d ''`) instead of awk,
  so `commit-resolve-fixes` and `run-verify-command` run on hosts whose only awk
  is BWK (stock macOS `/usr/bin/awk`); `/review:setup` and `/setup:all` drop the
  `awk_nul` check. The README documents the WSL2 `appendWindowsPath = false` fix
  for the slow `PATH` screen.

## 2.11.3

### Patch Changes

- [`2f42614`](https://github.com/KingInYellows/yellow-plugins/commit/2f42614e1f41ff0edcea25d64fda2d8ac8b9f01a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Use Ceramic the
  way its docs recommend: research agents now send 2–3 short keyword variants
  per lookup with `maxDescriptionLength: 1000`, and fall back to other providers
  based on how many results contain the query's distinctive terms instead of
  `result.totalResults`, which Ceramic sets to the number of results returned.

- [`6efb64e`](https://github.com/KingInYellows/yellow-plugins/commit/6efb64e6ccdcc02e53db3b8177b673578dbc2979)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  jev-category-eval `run` now rejects a `--model` that is not shaped like
  `jev-1.13.0` before the key check or any request, so a typo can no longer
  spend paid requests on a results file `report` refuses. CI's Security Audit
  also scans the keyword-exempt `jev-category-criteria.json` for
  credential-shaped values.

- [`b00a769`](https://github.com/KingInYellows/yellow-plugins/commit/b00a7699200cf602f38b1d9246713ea94d220e31)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/plan:complete` no longer exits when `gt` is missing before the stacked-PR
  provider is resolved. The Graphite archival path still fails closed without
  `gt`. The GitHub path keeps using `run-github-stack-runtime.js`.

- [`6f17ca6`](https://github.com/KingInYellows/yellow-plugins/commit/6f17ca697b61d473b5c3d55314ebb401ff3299bd)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/worktree:restack --abort` follow-ups from #1197: every exit 31 now ends with
  a stable `kept: <reason>` token; each cleared worktree rebase is reported, and
  a partial abort lists the worktrees it already cleared; a refused run-worktree
  checkout shows git's reason; a rebase started in a detached stack worktree
  from its recorded commit is aborted with the stack; GitHub runs record an
  `owners N` count so a run with no owner worktrees is not mistaken for legacy
  state; `status` names the run worktree's rebase once the provider has lost its
  record; moved-branch advice asks for `git worktree prune` before
  `git branch -f` when the branch's holder was deleted; and a legacy run left at
  phase `aborting` is pointed at `restore` instead of `--continue`.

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

- [`62c54bb`](https://github.com/KingInYellows/yellow-plugins/commit/62c54bb7ac2fdfb033808be1ac5cc82cd30601ab)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - The stack
  library lookup also rejects a plugin root that is a symlink, has a symlinked
  `lib/` directory, is relative, or contains a `.` or `..` component, so none of
  these can point it at repository-controlled JavaScript.

- [`0ad8cb2`](https://github.com/KingInYellows/yellow-plugins/commit/0ad8cb2d62dde74cd33d50b3f90c781ffcf3a6dc)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/stack:status`
  and `stack-provider-router` find `stack-provider-state.js` when
  `CLAUDE_PLUGIN_ROOT` is unset. They try that variable, then each enabled
  `yellow-core@yellow-plugins` install path from `claude plugin list --json` in
  `/setup:all` scope order until one has the library. The open repository's
  `plugins/yellow-core` is never executed. Project and local installs count only
  when that directory is the git toplevel. If the plugin list fails, the state
  is UNKNOWN and no library is executed. Enablement still comes only from that
  plugin list. A missed library is an error, not a guess about which stacked-PR
  provider is active.

## 2.11.2

### Patch Changes

- [`5a8c234`](https://github.com/KingInYellows/yellow-plugins/commit/5a8c23421135633b4a2aa0bf40cab4dc9810584f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Fix stale
  `/setup:all` checks so the dashboard agrees with each plugin's own setup
  command: read credential-status files from the real `CLAUDE_PLUGIN_DATA`
  directory, probe `agy` (not the retired `gemini` CLI) plus council's system
  tools, detect keyring Codex login, add `goal-gen`, `awk_nul`, Node 22.22 and
  `@cursor/sdk` probes, run the remote-agent classifier correctly, and tighten
  the gt-workflow, yellow-ruvector, yellow-debt, yellow-ci, yellow-browser-test
  and yellow-council rules.

- [`dad964a`](https://github.com/KingInYellows/yellow-plugins/commit/dad964a10e546fca0e2d0afeaf3e75abfda7cf00)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - docs: move
  component reference out of CLAUDE.md

## 2.11.1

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

- [`87cc231`](https://github.com/KingInYellows/yellow-plugins/commit/87cc231c75f7d38d1e1b3862aea5f59c3687a61e)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Close four
  credential-scan edge cases. Both screens now judge a Basic payload folded onto
  the line after its scheme (`Authorization: Basic` then ` YTpi`) the same way
  as a same-line payload: `rt_text_clean` refuses it and `cs_redact_secrets`
  redacts it. The resolve-text screen tests known token prefixes (`tvly-`,
  `pplx-`, `sgp_` and the rest) on each `/`- or `=`-delimited segment of a word,
  so a token inside an allowed URL path is caught. Under byte-wise awk (mawk,
  gawk in C) a standalone non-ASCII token with no letter (an Arabic comma, say)
  is decoration rather than prose, while Latin-1 letters such as `µ` and
  accented capitals such as `Über` are words, as they already were under a
  multibyte gawk.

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

- [`e31d257`](https://github.com/KingInYellows/yellow-plugins/commit/e31d25764b00bde37c9f37315e473f83d6dc2a86)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - The Jev shadow
  pre-filter now hands `TYPESAFE_API_KEY` to curl through a process substitution
  instead of a here-document, so the key stays off disk on bash before 5.1
  (including macOS `/bin/bash` 3.2), which backs here-documents with a temp
  file. The key also stays out of bash xtrace output.

- [`7bc954d`](https://github.com/KingInYellows/yellow-plugins/commit/7bc954dade63f3b1621843b14bf8f6b046c68d9e)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add an opt-in
  shadow log for `/review:pr` conditional-persona selection. With
  `reviewer_selection: shadow` in `yellow-plugins.local.md`, Step 4 records the
  personas the dispatch table's exact rules pick, the ones the orchestrator
  picked, and the ones TypeSafe's Jev would pick from one request on the
  redacted diff (public repositories, or those in
  `reviewer_selection_private_repos`, which accepts `owner/*` and is read only
  from the user-level `~/.claude/yellow-plugins.local.md`). That user-level file
  can also set `reviewer_selection` for every repository. Dispatch is unchanged.
  yellow-core's `local-config` skill documents the two new keys.

- [`f795c6f`](https://github.com/KingInYellows/yellow-plugins/commit/f795c6fae25869cb250dae0441c06cb1378fbf63)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  yellow-claudemod (experimental, Claude Code 2.1.301 or later), the first
  plugin in this marketplace that is a Claude Code mod: a TypeScript hooks
  module rather than command hooks. It records every subagent spawn (the agent,
  the model asked for, the model it ran on, the fullest usage window) and shows
  them with `/claudemod-status`. With `downshift_enabled` on (off by default),
  eight Opus-tier reviewers and synthesizers run on Sonnet once a Max usage
  window passes `downshift_threshold` (default 80%); security-sentinel, forks,
  resumes and calls that name a model are never changed. `/claudemod:setup`
  checks the Claude Code version. `/setup:all` now covers the plugin.

## 2.11.0

### Minor Changes

- [`749db64`](https://github.com/KingInYellows/yellow-plugins/commit/749db64824c321116455b4f150f72b3874764321)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  `lib/jev-category-eval.py`, a manual offline evaluation of TypeSafe Jev on the
  `docs/solutions/` category pick. `run` sends tracked docs' frontmatter (never
  bodies) with frozen, committed criteria and writes results outside the
  repository; `report` prints agreement per split and a pre-registered paired
  non-inferiority verdict, and writes `disagreements.tsv` for judging. No hook,
  agent or staging behaviour changes.

### Patch Changes

- [`111ba7f`](https://github.com/KingInYellows/yellow-plugins/commit/111ba7f9169f3cc548a3735a868d0bdeb7a91db5)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/review:resolve` keeps re-passing after each fix push while the review bot
  keeps posting P1 findings, up to `resolve_pr.repass_max_passes` (default 5),
  and stops early when the bot goes quiet or only P2-or-lower findings arrive. A
  new `pr-review-delta` script checks without a model call whether any review
  thread has appeared since the last recorded run.

- [`3c5263a`](https://github.com/KingInYellows/yellow-plugins/commit/3c5263a910aba2a3d427ca4c761131b0b45f3192)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Fix the
  background-compounding Stop capture for Claude Code 2.1.300+. The staged
  `transcript_tail` now keeps only the last 100 `user` and `assistant`
  transcript records, so the new `prompt_snapshot` attachments (full system
  prompt and tool schemas) and other attachment records no longer fill it or
  reach the Haiku drain. The tail is also passed to jq on stdin: a tail over
  Linux's 128 KiB per-argument limit used to make jq fail and the entry was
  silently dropped. The tail is now capped at 96 KiB (newest whole records
  kept), and the jq-failure fallback drops attachment lines too.

- [`d8a000c`](https://github.com/KingInYellows/yellow-plugins/commit/d8a000c68342e5b712a1bd56fb1f7b6a2df86c35)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/worktree:restack --abort` now aborts git rebases only in worktrees the run
  recorded: the run worktree, Graphite's detached worktrees and, for GitHub, the
  worktrees that held a restacked branch at start (newly recorded as `owner`
  lines in the state file). A rebase elsewhere is left alone and named; for
  GitHub, one that may be the run's own keeps the state (exit 31). A recorded
  worktree whose rebase state cannot be read stops the abort (exit 31) instead
  of being treated as clean, and every stuck worktree is named with a fix line.
  A worktree deleted during the pause no longer blocks the abort. The run
  worktree is not checked out while an operation is in progress there. `status`
  lists owner, rebasing, busy, unreadable and unrecorded worktrees.

## 2.10.0

### Minor Changes

- [`8e64f62`](https://github.com/KingInYellows/yellow-plugins/commit/8e64f621fbdc5feffd5ca3a4382043dc3e5eb7d4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add read-only
  worktree inventory and sequential documentation audit skills for the bounded
  Codex compatibility expansion.

### Patch Changes

- [`8e64f62`](https://github.com/KingInYellows/yellow-plugins/commit/8e64f621fbdc5feffd5ca3a4382043dc3e5eb7d4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Suppress
  automatic Claude-command migration in Codex manifests so installed skills stay
  within each plugin's catalog allowlist.

- [`8e64f62`](https://github.com/KingInYellows/yellow-plugins/commit/8e64f621fbdc5feffd5ca3a4382043dc3e5eb7d4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Carry shared
  author/identity metadata and validated Codex invocation policy. Enforce
  explicit-only thermonuclear selection on the pinned host.

- [`d888c64`](https://github.com/KingInYellows/yellow-plugins/commit/d888c64dddec1c8cf8651c129cb599b0f1b632cd)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - feat: evidence
  verification and the five-bucket council report.
  - `yellow-council`: Step 5b numbers every finding (`S<n>-F<k>`) in shell and
    checks its quoted `Evidence:` line against the cited file in the background:
    a strict citation parse first, then Tier 1, an exact match within three
    lines through yellow-core's `quote-ground.sh batch`, then Tier 2, a fuzzy
    match (`max(ratio, partial_ratio)` at 85) through the optional python3
    `rapidfuzz` (`sudo apt install python3-rapidfuzz` on Debian/Ubuntu), capped
    at 50 candidates per reviewer label. Verification classifies and never drops
    a finding.
  - `yellow-council`: rubric correctness is verification-backed instead of
    self-assessed, and 5e assigns five buckets in shell — Agreement (verified),
    Agreement (unverified), Disagreement, Single-Reviewer Findings (verified),
    Unverified Claims (each with its reason). Codex findings carry no quote, so
    they are always `no-evidence` (#1180).
  - `yellow-council`: the synthesis helpers move to a Tier 4 library,
    `lib/council-synthesis.sh` (F1); an unclosed fence is normalized as ordinary
    text (F3); emphasis stripping keeps identifiers such as `__init__`,
    `_private_fn` and `*ptr` (F4); Step 7 stages the synthesis through a
    token-checked file instead of a heredoc (F2).
  - `yellow-council` now declares yellow-core `>=2.8.0` as a required
    dependency: Claude Code disables yellow-council when yellow-core is missing,
    disabled or older.
  - `yellow-core`: the README's quote-grounding note names its yellow-council
    caller.

- [`c01968c`](https://github.com/KingInYellows/yellow-plugins/commit/c01968ceb89d4d7f1d826c73d76a447b9c9ecd55)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Pin explicit
  models and effort levels on agents that used to inherit the lead session's
  model, so MCP wrappers and lookups run on Haiku 5.5 and diagnosis, fix,
  browser-test and Codex wrapper agents run on Sonnet instead of Opus or Fable.
  Restore `effort: high` on the three yellow-core Opus reviewers (Opus 5.5
  defaults to medium) and give `scan-verifier` an explicit `effort: medium`. Run
  the SessionStart compound drain on Haiku (override with
  `COMPOUND_DRAIN_MODEL`; an invalid value falls back to Haiku with a warning),
  and record the drain's `claude -p` exit status in its log, with a warning when
  the drain took none of the entries it was handed.

- [`33563db`](https://github.com/KingInYellows/yellow-plugins/commit/33563dbf837d59dd8373b42376e498ba7671cf35)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Document the
  statusline in the README: the installed copy does not update with the plugin,
  so re-run `/statusline:setup` after an upgrade, and check the installed
  version with `grep STATUSLINE_VERSION`. `/statusline:setup` now reads the
  reported version from the installed script instead of a hard-coded 1.0.0.

- [`addb5b1`](https://github.com/KingInYellows/yellow-plugins/commit/addb5b183f00d6d0cf5bebb6b6b0e56552262149)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Stop the
  generated statusline from leaving a stale `.git/index.lock`: its git segment
  now runs `git --no-optional-locks status`, so a refresh killed by the 2-second
  timeout no longer blocks the next commit. The git cache is now keyed by
  working directory, so concurrent sessions in different repos or worktrees no
  longer show each other's branch. Re-run `/statusline:setup` to pick up the
  fix.

- [`84dadd9`](https://github.com/KingInYellows/yellow-plugins/commit/84dadd949a18f04ce01fac484328e597758f011a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/review:resolve` names the open follow-up issue
  (`Follow-up #N is no longer needed.`) when a thread it once marked `oos` is
  later fixed or addressed. The `cs_redact_secrets` header in yellow-core's
  `lib/compound-staging.sh` now describes its pattern list as separate from
  yellow-ci's, not a subset, and gives the right yellow-ci path.

## 2.9.0

### Minor Changes

- [`28f866a`](https://github.com/KingInYellows/yellow-plugins/commit/28f866a5675b888813728130e311645ee9069627)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add an opt-in
  TypeSafe Jev shadow pre-filter to the compound-staging Stop hook. With
  `COMPOUND_JEV_PREFILTER=shadow` and `TYPESAFE_API_KEY` set, the capture
  subshell asks Jev whether a finished session looks worth staging and records
  the latest answer per session in
  `compound-staging/jev-shadow/<session_id>.json`, appending every valid answer
  to `jev-shadow/predictions.jsonl`. It staging-reviewer drain appends each
  scorer verdict to `jev-shadow/outcomes.jsonl` for comparison. It never changes
  what is staged, logs no transcript text, and fails silently. Off by default.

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

- [`d75d8ae`](https://github.com/KingInYellows/yellow-plugins/commit/d75d8ae864b02907fb3deb336933fca16090a3fc)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/plan:complete` Gate C now passes plans delivered through Graphite's merge
  queue. Those PRs stay closed with `merged: false`, so GitHub's commit-to-PR
  lookup returned nothing and every archive needed a manual override. When the
  lookup succeeds with an empty result, the provenance tier falls back to the PR
  number in the commit subject (new `lib/plan-gate-provenance.sh`, whose header
  states the pass conditions); the trailer is `Plan-Verifier-FileProvenance:`
  with `via=commit-subject`. The whole tier is now `pgp_tier_run`, covered by
  bats. A plan completed on an unlanded branch no longer borrows the landed
  version's evidence on either path (the commits-API association included), a
  garbled or unreadable lookup counts as a failed one, and the base branch name
  is no longer printed. Transient causes (open PR, rate limit, timeout) now stop
  the command with a retry hint instead of going straight to the override
  prompt.

- [`e09f7a8`](https://github.com/KingInYellows/yellow-plugins/commit/e09f7a8b17d5a1d8d5a267eb69dd651b9ee6d549)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Make Linear
  follow PRs landed through Graphite's merge queue. The queue closes PRs instead
  of merging them, so Linear's "PR merged" automation never fired.
  `smart-submit` and `/flow:work` now end the commit body with a Linear closing
  line (`Part of <ISSUE-ID>`, or `Closes <ISSUE-ID>` on the commit that
  completes the issue) taken only from the branch name's ID segment or the
  plan's `Linear:` field, and `gt-amend` keeps an existing line. `/linear:sync`,
  `/linear:sync-all` and `linear-pr-linker` no longer read a `CLOSED` PR whose
  `(#<number>)` squash commit is on the default branch as closed without merge;
  the check is the new tested `scripts/pr-landed.sh`, which answers `unknown`
  for a shallow clone, a mismatched origin or any fetch or log failure.
  `/linear:sync-all` now lists PRs with `--state all`. The Linear and GitHub
  setup steps are in the yellow-linear README.

- [`2d877ca`](https://github.com/KingInYellows/yellow-plugins/commit/2d877ca9aa90f0ff92e6d4b7f3786341413871af)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Redact tvly-,
  pplx- and sgp\_ tokens and `Authorization: Basic` header tokens in
  compound-staging output. A Basic token of two or three characters plus padding
  (an empty username or password) is redacted too.

- [`a6cd602`](https://github.com/KingInYellows/yellow-plugins/commit/a6cd602ff595f41f1f09c3b831a82b01e4d6b26b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Abort an
  in-chain rebase in every stack worktree on /worktree:restack --abort. When the
  provider has lost its record of the paused restack, --abort now keeps state
  and restores nothing instead of aborting only the paused rebase. A failed
  per-worktree `git rebase --abort` now prints a fixed line telling the user to
  rerun it in that worktree to see git's error, and the exit-31 message names
  the stuck worktree with the `git -C <path> rebase --abort` fix line. The state
  file now records each stack branch's pre-restack tip, and --abort also keeps
  state (exit 31, listing the moved branches) when no rebase is left but a
  branch tip has moved, such as after finishing the paused rebase with
  `git rebase --continue`. The state file also records a random run id, and the
  provider-aborted marker holds that id: a marker that is missing the id,
  carries another id, is a symlink or belongs to an id-less legacy state no
  longer skips the remaining-rebase check, and the moved-tip check now runs even
  beside a valid marker. --continue refuses (exit 31) while a valid abort marker
  exists, so an unfinished abort cannot be continued or submitted. The
  moved-branch message prints a per-branch fix line: `git reset --hard` in the
  worktree that has the branch checked out, else `git branch -f`. --abort
  rechecks the start tips after aborting in-chain rebases and keeps state
  (exit 31) if one put a branch back on its restacked tip. --abort now records
  `phase aborting` in the state file before the provider abort runs and refuses
  (exit 31, nothing aborted) when that write fails; `--continue` treats
  `aborting` like `aborted`, so a failed post-abort state or marker write can no
  longer leave a rolled-back stack that `--continue` would finish. A state whose
  recorded tips omit or repeat a restacked branch is now rejected as invalid
  (exit 4). An id-less legacy state records the abort in its phase only, so a
  later refusal names the real blocker instead of an unwritable marker. A
  recorded tip must be a full commit hash. Any failed provider abort now keeps
  `phase aborting`, since it may have rolled part of the stack back, so
  `--continue` stays refused until a rerun of --abort finishes the cleanup. A
  detached run worktree's floating commits are now listed by hash only, without
  their subjects.

## 2.8.0

### Minor Changes

- [#1027](https://github.com/KingInYellows/yellow-plugins/pull/1027)
  [`022d4ad`](https://github.com/KingInYellows/yellow-plugins/commit/022d4ad9746f77bfd03aac5d76a76e3ff3c19357)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - yellow-core
  adds `lib/quote-ground.sh`, a bash program that is executed and never sourced.
  `check` reads a quote from stdin and reports whether it is grounded inside the
  cited line window after per-line secret redaction, placeholder
  canonicalization, and whitespace normalization. `batch` does the same for
  JSONL findings and writes one result object per input row. It needs bash 4.4
  or newer, and jq and iconv for `batch`, and writes no temp files. No command
  interface changes.

- [`6e38bc0`](https://github.com/KingInYellows/yellow-plugins/commit/6e38bc01a2528bf3d01fbd6a249eb0a0cfc7a8f1)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Unattended
  reviews now capture learnings instead of stalling. Under `--non-interactive`,
  `/review:pr` Step 9a no longer spawns the `knowledge-compounder` (its
  confirmation gate cannot be answered unattended, so it planned and wrote
  nothing). It writes an outcome narrative — each P0–P2 finding labelled with
  its ledger state, never claimed as test-verified — and stages it with the new
  `lib/stage-learning.sh` for yellow-core's compound-staging drain, under the
  main checkout's project slug. `/review:sweep-all` drops its end-of-loop
  `/flow:compound` pass. yellow-core adds `cs_stage_entry`, which caps, strips
  invisible characters, redacts and neutralises fence and role lines before
  writing a Stop-hook-shaped entry, and `cs_redact_secrets` now also redacts
  `ASIA`, `ABIA` and `ACCA` AWS key IDs. Interactive `/review:pr` is unchanged.

### Patch Changes

- [`7036350`](https://github.com/KingInYellows/yellow-plugins/commit/703635070ee95e27fb3c06f5d8fbddf6072ba03f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `/worktree:restack` no longer drops its restack state on `restore` while a
  GitHub restack conflict is still paused. When gh-stack leaves no detached
  worktrees, `restore_and_clear` now keeps the state file and the
  `gh-stack-rebase-state` marker, marks the lock paused, and exits 40 with a
  pointer to `--continue` or `--abort`; `restore` prints the same warning up
  front. This restores the guard from #993 that the merge queue's squash missed.

## 2.7.0

### Minor Changes

- [`fef5fee`](https://github.com/KingInYellows/yellow-plugins/commit/fef5feea992c3ce4eea07b0afcc145fceb9725bc)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - feat: add
  `/worktree:restack` to restack a stack whose branches are checked out in
  separate worktrees.

  A provider has to check a branch out to rebase it, and git refuses while
  another worktree holds that branch. `/worktree:restack` records each stack
  worktree's branch, detaches it, runs one restack through the active stacked-PR
  provider (routed by `stack-provider-router`), and restores every worktree. A
  conflict pauses the run with the stack worktrees detached and locked;
  `--continue` and `--abort` resume, and `--submit` submits through the provider
  afterwards. GitHub needs gh-stack 0.2.0 or newer, which rebases across
  worktrees itself, so nothing is detached there. The engine is
  `skills/git-worktree/scripts/worktree-restack.sh` (per-run state under the git
  common dir, re-validated on every read, restore never forces a checkout),
  covered by `skills/git-worktree/tests/worktree-restack.bats`. GitHub restacks
  pass `--timeout-ms 600000` through `github-stack-runtime.js` (the adapter
  default remains 120 s for other callers; a value that is not a positive
  integer is refused) and keep recovery state when the adapter reports
  `SPAWN_FAILURE`. `--remote <name>` (GitHub) names the remote gh-stack rebases
  and submits against; with several remotes and no valid `remote.pushDefault`,
  preflight refuses instead of letting `start` fail after the plan was
  confirmed. The remote is kept in the state file across a pause.

### Patch Changes

- [`ce38e7e`](https://github.com/KingInYellows/yellow-plugins/commit/ce38e7ee521a83f13b58a96a748404157508537f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Document the
  `resolve_pr` keys `/review:resolve` now reads from `yellow-plugins.local.md`:
  `cluster_cap`, `verify_command`, `verify_unattended`,
  `verify_timeout_seconds`, `repass_wait_seconds` and `resolve_human_threads`,
  each with its default and invalid-value fallback. Unattended runs execute
  `verify_command` only with `verify_unattended: true` and an untracked config
  file.

## 2.6.2

### Patch Changes

- [`9809c4d`](https://github.com/KingInYellows/yellow-plugins/commit/9809c4d24202af368482ccc3c7429d00da0c497c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - fix: follow-ups
  from the review ledger of the merged council synthesis staging and
  setup-command PRs.
  - `yellow-council`: `/council` step 5a reports a stale state file it reclaims,
    checks the removal and tells lock contention apart from a state file it
    cannot write or hard-link. A failed 5d resume or 5e run now routes through
    the Cancel block instead of paying for a whole fan-out that 5a would then
    refuse. The Cancel block, Steps 7 to 9 and `council_synth_abort` unlink the
    state file only when this run claimed it (`SYNTH_STATE_CLAIMED`), so a
    symlink or foreign entry that 5a refused is left alone, and they remove it
    even when the staging directory cannot be removed; 5e and
    `council_synth_abort` release the state claim before they remove the staging
    directory, so a directory that cannot be removed no longer blocks later
    runs. A non-writable staging directory is repaired with `chmod -R u+rwx` and
    retried once, otherwise the warning names the manual command. The 24-hour
    figure is documented as the sweep's eligibility threshold, and the
    stale-state reclaim race is recorded as a known residual. `synthesis.bats`
    records the staging directories each 5a run creates instead of diffing a
    directory listing.
  - `yellow-research`: `/research:setup` 401 messages name the userConfig and
    keychain key. A rejected shell key reports `UNVERIFIED` rather than
    `INVALID` when a keychain or userConfig key may take precedence and cannot
    be inspected. Step 3.5 checks Perplexity visibility through ToolSearch only
    and does not promote on visibility alone, because a changed key needs a
    Claude Code restart. The shell-env wording says Claude Code must have been
    launched with the key exported. A Perplexity `UNVERIFIED` status with a
    passed shell key stays pending until Step 3.5 sees the MCP tools; Step 4
    then promotes it to
    `PRESENT (validated via MCP startup — effective credential source unconfirmed; …)`
    and counts it as active only if the key was not changed this session. A
    rejected shell key is never promoted on visibility alone and stays
    `UNVERIFIED` with a restart-and-rerun instruction.
  - `yellow-research`, `yellow-devin` and `yellow-semgrep`: the jq-less fallback
    in `has_userconfig` matches only a non-empty string value for the option
    inside the same plugin object, like the jq path, so a leftover empty
    `"exa_api_key": ""` entry no longer downgrades a passing shell key to
    `UNVERIFIED`. `has-userconfig.bats` covers the empty, whitespace,
    other-provider and jq-absent cases.
  - `yellow-browser-test` and `yellow-core`: web-app detection recognizes dotted
    Cargo dependency keys such as `axum.workspace = true` and a trailing TOML
    comment after a dependency-table header, the outside-git fallback is the
    working directory, and a discoverer that finds no web app falls through to
    manual configuration. `web-app-signals.bats` covers the mirrored block.

## 2.6.1

### Patch Changes

- [`fac0932`](https://github.com/KingInYellows/yellow-plugins/commit/fac0932fd4ea079e9771af337b10d36d660aaed1)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  fix(yellow-core): the `/setup:all` "Web App Signals" block detects more web
  apps. The Cargo signal now matches `[dependencies.<crate>]` tables, renamed
  `package = "<crate>"` dependencies and indented keys, and ignores
  commented-out lines. The Compose signal now checks `compose.yaml`,
  `compose.yml`, `docker-compose.yaml` and `docker-compose.yml` for HTTP port
  mappings. The block also notes that `/browser-test:setup` Step 2.5 mirrors it,
  so a signal change updates both. A new `tests/web-app-signals.bats` runs both
  copies against positive and negative fixtures under bash and zsh and fails
  when they disagree.

## 2.6.0

### Minor Changes

- [`dab83f3`](https://github.com/KingInYellows/yellow-plugins/commit/dab83f3d724ea89bde1e86117ffbcbe324487a58)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Recognize
  yellow-jules as a third `remote-agent` provider: the classifier adds
  `READY_JULES` and `--tooling-jules` (precedence and the yellow-cursor
  preference are unchanged), and `/setup:all` probes `JULES_API_KEY` presence
  and the yellow-jules CLI, classifies the plugin, and offers `/jules:setup` for
  it.

## 2.5.0

### Minor Changes

- [`611671f`](https://github.com/KingInYellows/yellow-plugins/commit/611671fb15f7b95bbaf50d4b41f2048b2b52a282)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add an opt-in
  context observer for session handoffs. `/statusline:setup` gains Step 5b (also
  reachable as `/statusline:setup observer`), which asks before composing
  `lib/context-observer.py` ahead of the existing statusline command (default:
  leave it off), refreshes an outdated installed copy, and can disable it again
  (non-interactively with `observer enable --yes` or `observer disable --yes`;
  `observer status` only reports). `lib/statusline-settings.py` is now the only
  writer of `statusLine.command` (`statusline`, `status`, `plan`, `install`,
  `remove`, `prune`; every path has a default and `--dry-run` writes nothing),
  so re-running setup keeps an enabled observer, a symlinked settings.json stays
  a symlink, and settings.json, the generated statusline script, the observer
  copy and the records all follow `CLAUDE_CONFIG_DIR` (the statusline script
  moves from `~/.claude/yellow-statusline.py` to
  `<config>/yellow-statusline.py`, the same path unless a custom profile is
  selected). The composed stage is
  `{ command -v python3 >/dev/null && [ -r <observer> ] && exec python3 <observer>; exec cat; } | <existing>`:
  the fallback to `cat` keeps a missing observer or `python3` from blanking the
  statusline, and `exec` lets the statusline script compute its output as soon
  as the observer releases stdout, while the observer records (Claude Code shows
  the statusline once the whole command exits; recording has a 2 s deadline).
  The generated statusline template moved to
  `references/statusline-setup/statusline-template.py`; its git cache and error
  log now also follow `CLAUDE_CONFIG_DIR`, and `/setup:all` probes the
  statusline and settings in the selected config dir. The observer passes the
  statusline payload through byte-for-byte, always exits 0, and records
  context-window numbers per session under
  `${CLAUDE_CONFIG_DIR:-~/.claude}/projects/<slug>/context-observations/`,
  counting one advisory crossing per drop below a 50 % remaining watermark
  (`YELLOW_CONTEXT_WATERMARK`) and doing nothing else. `session-handoff` now
  fills `context_at_capture` from a fresh, same-session record (found by session
  id even when the session works in a worktree or subdirectory) and reports
  `unknown` otherwise, including for headless `claude -p` sessions; context
  never changes a preflight status. A new `handoff.sh context` prints the
  context and a stable `reason` code for `unknown` without running git.
  Installing or updating yellow-core does not touch `statusLine`.

### Patch Changes

- [`f6ee1ff`](https://github.com/KingInYellows/yellow-plugins/commit/f6ee1ffa2ad14940c63a8c5d9f30bbc954d3fdca)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  `statusline-settings.py statusline` now saves the `.corrupt.backup` of an
  invalid, symlinked settings.json next to the link, like the
  `.pre-observer.backup`, instead of in the link target's directory. When the
  link's directory is not writable, the recovery now fails there as the
  pre-observer backup already did. A settings.json symlinked to one of its own
  backup names no longer has that file reused as the backup and then
  overwritten; the original is copied to the next numbered backup instead. The
  context observer docs now match the code: `--yes` applies only to
  `observer enable|disable`, and the statusline script computes its output while
  the observer records, but Claude Code shows it only once the whole command
  exits (recording has a 2 s deadline).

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

## 2.4.6

### Patch Changes

- [`3a42691`](https://github.com/KingInYellows/yellow-plugins/commit/3a4269196c143c604a3503dc94535159df205199)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  yellow-ruvector: the MCP launcher leases its pinned install so a concurrent
  prune from another plugin version skips it until the server starts;
  remove-legacy-hooks treats a quoted executable word
  (`"/usr/local/bin/ruvector" hooks post-edit`) as a ruvector invocation.
  yellow-core: `/setup:all` probes every yellow-ruvector data-dir candidate
  instead of stopping at the first, so a stale broken one no longer hides a
  healthy install.

- [`32bd67b`](https://github.com/KingInYellows/yellow-plugins/commit/32bd67b9b960fc249479883ed981ee3215c90e8e)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  yellow-ruvector: a failed swap of the `current` install link puts a real
  directory it moved aside back instead of deleting it, and `/ruvector:status`
  bounds its `timeout`/`gtimeout` compatibility probe so a stalled wrapper
  cannot hang it. yellow-core: `/setup:all` ignores a relative `XDG_DATA_HOME`,
  like the launcher, so it never runs a `cli.js` found under the current project
  directory.

- [`3a42691`](https://github.com/KingInYellows/yellow-plugins/commit/3a4269196c143c604a3503dc94535159df205199)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/setup:all`
  detects yellow-ruvector's plugin-managed ruvector install (in its plugin data
  dir, counted only where the launcher accepts that dir) instead of a global
  `ruvector` on PATH, requires Node 20+, and reports a missing install as
  PARTIAL (the plugin installs it on the next session). The git-worktree skill
  and `worktree-manager.sh` comments no longer describe the removed
  `RUVECTOR_STORAGE_PATH` env var.

## 2.4.5

### Patch Changes

- [`471f786`](https://github.com/KingInYellows/yellow-plugins/commit/471f786197677f82bde63754b4605ffd75889490)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Ceramic is
  OAuth-only: `CERAMIC_API_KEY` is no longer read anywhere. The Ceramic MCP
  always authenticated via OAuth 2.1, but `/research:setup` still checked the
  key, validated its `cer_sk` format and ran a REST live-probe with it, and
  `/setup:all` listed it — suggesting a key was required. `/research:setup` and
  `/setup:all` now decide Ceramic availability from `ceramic_search` visibility
  alone, and the docs name EXA, Tavily and Perplexity as the only API keys. An
  exported `CERAMIC_API_KEY` is ignored; unset it if you like. The opt-in live
  REST test (`tests/integration/ceramic.test.ts`) is removed. The key name stays
  on the never-commit and name-based redaction lists.

- [`74ffb74`](https://github.com/KingInYellows/yellow-plugins/commit/74ffb74d2fbd7121bac2a1ab71e91593ecc981e9)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - When the
  bundled Composio MCP is OFFLINE, `/composio:setup` now detects WSL (and its
  networking mode) and leads with
  `claude mcp login plugin:yellow-composio:composio-server --no-browser`: run it
  in a separate terminal, open the printed URL anywhere, and paste the redirect
  URL back — no inbound callback to WSL needed. On WSL2 NAT it also suggests
  `networkingMode=mirrored`; the consumer-key `claude mcp add` path stays as the
  last resort. When only the claude.ai Composio connector is visible, setup
  still reports HEALTHY but notes the bundled server is not authenticated.
  `/composio:status` and `/setup:all` point at the same login command.

## 2.4.4

### Patch Changes

- [`d5b22d6`](https://github.com/KingInYellows/yellow-plugins/commit/d5b22d60c45236217a4c0d03e4a9f2d9e4b3d666)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Stop
  `/flow:plan` from re-emitting untrusted Linear issue titles into plan
  metadata; emit validated issue IDs only and teach `/gt-stack-plan` to parse
  ID-only `## Linear Issues` lines.

## 2.4.3

### Patch Changes

- [`e386b13`](https://github.com/KingInYellows/yellow-plugins/commit/e386b1300e80730d8e22480796e4c08128a06d71)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add `rule` and
  `scope` to the compact-return schema of every review persona (including
  yellow-core's `security-reviewer` and `performance-reviewer`). `/review:pr`
  and `/review:all` inject the rule vocabulary into reviewer prompts and default
  a missing `rule`/`scope` to `unclassified`/`unscoped` instead of dropping the
  return.

## 2.4.2

### Patch Changes

- [`bc2fc8c`](https://github.com/KingInYellows/yellow-plugins/commit/bc2fc8c8b2317c15204d3afb953fae788c6b511b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  docs(claude-md): refresh plugin CLAUDE.md files — document yellow-core's four
  lib/ Node modules and plugin-identity.sh, yellow-review's third script
  (file-line-counts), clarify yellow-goal's repo-root verify script path, drop
  changelog tags and dated round-trip narrative, and condense yellow-council's
  redaction limitation while removing its duplicate V2 Trajectory section.

- [`dabe495`](https://github.com/KingInYellows/yellow-plugins/commit/dabe49548edc87fc67f5a93f84ca1101bc90fb1f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - BREAKING: the
  bundled Composio server no longer reads `composio_mcp_url`,
  `composio_api_key`, `COMPOSIO_MCP_URL`, or `COMPOSIO_API_KEY`. Existing 2.x
  installs that authenticated that way must open `/mcp` and complete browser
  OAuth, or register a user-level server with a For You consumer key.

  The server is native HTTP at `https://connect.composio.dev/mcp` with no
  headers. The stdio proxy is removed because a proxy that injects a key never
  starts the OAuth flow. `/setup:all` classifies yellow-composio from MCP tool
  visibility, not a credential-status file.

- [`e913209`](https://github.com/KingInYellows/yellow-plugins/commit/e9132094c42751343d8e59a8b669dd59fcf0bcca)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - docs: correct
  stale stack-registry comments — `stack-operation-registry.js`, yellow-core
  `CLAUDE.md` and gt-workflow `CLAUDE.md` no longer claim a `/stack:<name>`
  command per neutral operation (only `/stack:status` and `/stack:select` exist;
  only the registry's test loads it, and `/flow:work` mirrors its entries in
  prose).

## 2.4.1

### Patch Changes

- [`ac9831f`](https://github.com/KingInYellows/yellow-plugins/commit/ac9831f647b322c83d16db8489e028b5d3ffba6b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  docs(CLAUDE.md): currency sweep across all plugin CLAUDE.md files — fix stale
  counts and archived-plan paths, replace hardcoded Graphite conventions with
  the `/stack:status` provider rule, correct MCP tool namespaces and dependency
  tables, and add per-plugin Testing sections.

## 2.4.0

### Minor Changes

- [`6f7d93f`](https://github.com/KingInYellows/yellow-plugins/commit/6f7d93ffd4ef9dc3ba0171cec9c93db8d0976f14)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add a
  `PreCompact` hook. `hooks/scripts/pre-compact.sh` prints the Claude
  5-generation compaction-preservation instruction (active plan path and
  unchecked tasks, files modified with reasons, the user's decisions and
  constraints verbatim, open questions, the last failing command, in-flight
  branch/PR/worktree names); Claude Code appends it to the main-session
  compaction prompt (subagent compactons discard hook stdout). Synchronous,
  dependency-free, always exits 0 so it can never block compaction.

- [`80f125d`](https://github.com/KingInYellows/yellow-plugins/commit/80f125ddf26e3ecb49d41a45b730b383b511b6e7)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Session
  continuity foundation, part 1: `session-handoff` now publishes notes through
  `skills/session-handoff/scripts/handoff.sh` with a shell-measured
  `handoff_format: 1` front matter (hashed repository and worktree identity,
  HEAD, branch, dirty fingerprint, source session, plugin version, body digest),
  redacted atomic writes, and a read-only `preflight` that reports
  `ready | mismatched | unsupported | blocked` with reason codes before a
  successor continues. Resume now requires an explicitly named handoff path; the
  newest-file rule is gone. Legacy notes without front matter still load as
  `legacy`. Adds `lib/plugin-identity.sh` (which yellow-core copy is running
  versus the checkout) and bats suites `tests/handoff.bats` and
  `tests/plugin-identity.bats`. README and CLAUDE.md inventory updates follow
  once PR #750 lands.

### Patch Changes

- [`2d749fb`](https://github.com/KingInYellows/yellow-plugins/commit/2d749fb508e4e7a6a886db09368510a2cd4f27e8)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Modernise the
  agent template in `create-agent-skills`: the body now opens with the task,
  inputs, output contract, and delegation boundary instead of a "You are an
  expert in [domain]" persona and enumerated behaviour lists, and the
  frontmatter example shows explicit `model:`/`effort:`/`tools:`. Matches
  Anthropic's Claude 5-generation guidance that prior-model scaffolding is too
  prescriptive. The output-contract example is reviewer/scanner-only
  (confidence-scored findings); other archetypes keep a task-specific contract.
  Plugin README and CLAUDE.md catalog entries now describe that behavior.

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

- [`dc407e7`](https://github.com/KingInYellows/yellow-plugins/commit/dc407e7857ed50ecaf2bfa69e2815bbdc51d8ec2)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Remove four "be
  thorough" exhortations from `/flow:plan`, `/flow:work`,
  `repo-research-analyst`, and `spec-flow-analyzer`. Anthropic's Claude
  5-generation prompting guidance says blanket thoroughness instructions that
  earlier models needed now cause over-exploration; the concrete halves of each
  line (cite files and line numbers; walk each user journey's happy, empty,
  error, and permission paths) are kept.

- [`f0c818d`](https://github.com/KingInYellows/yellow-plugins/commit/f0c818d893721ccdd37b4239872761d3c731ded1)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Remove the
  `yellow-mempalace` plugin. It was deprecated in favor of `yellow-ruvector` as
  the single standard memory system (see `docs/memory-routing-protocol.md`);
  this completes that follow-up by deleting `plugins/yellow-mempalace/`, its
  catalog source, and its marketplace/setup-all references, and drops the
  now-dead `/mempalace:search` cross-reference from `/ruvector:memory`'s
  description.

- [`c8f41b7`](https://github.com/KingInYellows/yellow-plugins/commit/c8f41b7afc3ea98653b321eb1416a70d0683a00b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Set
  `experimental.cacheTtl: 1h` on the five always-run `/review:pr` agents
  (`project-compliance-reviewer`, `correctness-reviewer`,
  `maintainability-reviewer`, `project-standards-reviewer`, and the Step 8
  `code-simplifier`) — the agents whose stable system prompt is re-sent on every
  review. A second review within the hour reads those prompts from cache.
  `learnings-researcher` (yellow-core) stays at the default: `/review:pr` and
  the flow/docs callers dispatch it once, and a `1h` write bills about 2x base
  input versus 1.25x for `5m`. `/review:all` dispatches it once per PR and can
  pay back on a slow batch, but the common path is a single `/review:pr`. A
  `subagentPromptCacheTtl` setting or env var overrides the frontmatter for all
  subagents. Verified against Claude Code 2.1.259; ignored while a subscription
  is drawing on usage credits.

- [`88506d6`](https://github.com/KingInYellows/yellow-plugins/commit/88506d6b5a063e81ae7f01e783b54d4a59cbcb49)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  `thermonuclear-reviewer`, an opt-in structural-quality review persona, and its
  preloaded `yellow-thermonuclear-review` skill. The rubric is adapted from
  Cursor's MIT-licensed `thermo-nuclear-code-quality-review`
  (`cursor/plugins@6e3d2ea`, snapshotted under `RESEARCH/upstream-snapshots/`),
  with the MIT notice reproduced inline in the skill body.

  It asks whether a change leaves the codebase with fewer moving parts:
  code-judo restructurings, spaghetti-condition growth, weak type and module
  boundaries, misplaced ownership, non-atomic orchestration, and file-size
  threshold crossings. It is deliberately more aggressive than the always-on
  `maintainability-reviewer`, whose calibration as the low-false-positive
  everyday lane is unchanged.

  `/review:pr` never selects it. It appears in neither dispatch table; a
  repository opts in by naming it in `reviewer_set.include` in
  `yellow-plugins.local.md`. It runs opus/xhigh with depth calibration so
  trivial diffs get a cheap pass, is read-only (`Read`/`Grep`/`Glob`), emits
  `advisory`/`human` findings capped at P1, and is unreachable under
  `review_pipeline: legacy` by design — that path has a fixed persona list and
  never reads `reviewer_set`.

  The file-size rule is a crossing rule, not an absolute ceiling, and it is
  evidence-gated: it consumes a `<file-line-counts>` block supplied by the
  orchestrator and suppresses all size findings when that block is missing
  rather than estimating base counts from a diff.

  yellow-core changes are documentation only: `local-config` names the opt-in
  reviewer as the sole way to reach it, and the `security-fencing` consumer
  inventory is refreshed to the 15 `yellow-review/agents/review/` agents that
  carry the `## CRITICAL SECURITY RULES` block (the inventory's grep-based
  definition; it claimed 12 and omitted three — `thermonuclear-reviewer` is
  deliberately not among them, carrying prose rails in its skill body instead of
  the heading). Three of the fifteen (`agent-cli-readiness-reviewer`,
  `agent-native-reviewer`, `cli-readiness-reviewer`) state the untrusted-input
  rule in prose without the `--- begin ... (reference only) ---` delimiter
  template.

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

## 2.3.1

### Patch Changes

- [`c9733b8`](https://github.com/KingInYellows/yellow-plugins/commit/c9733b8c3ba1c1bf27a7a1b07a8a15bfc9799325)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add the
  read-only `yellow-goal` engine bridge: `/goal:setup` probes a pinned
  `goal-gen` process (`version --json` vs `0.1.0`) and fail-closes on missing
  binary or mismatch; `/goal:request` wraps `request create` /
  `request validate`. The engine is spawned, never imported. Deterministic
  fake-process tests and a blocking public v0.1.0 release-artifact job cover the
  process contract, strict usage errors, identity checks, and bounded process
  termination.

- [`dd3a2e6`](https://github.com/KingInYellows/yellow-plugins/commit/dd3a2e650b68d598e08577d47e85fe474528b9e6)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add the
  fixed-authority `/goal:run-stub` operation: an asynchronous engine process
  transport that probes `version` and `capabilities` against the pin, then runs
  exactly
  `run --executor stub --protocol v1 --stub-scenario <scenario> [--timeout-ms <n>] [--yes] -- <request>`
  with closed stdin, a credential-free scratch environment, bounded JSON Lines
  streaming, one absolute deadline, SIGTERM-then-SIGKILL cancellation and
  exactly-once settlement. Results carry only the validated terminal summary and
  bounded diagnostics. The blocking public-artifact job now also drives every
  stub scenario, the noninteractive gate, the engine timeout and a forwarded
  SIGTERM through the installed `v0.2.0` asset with real-provider traps and an
  unchanged scratch target. No executor, protocol, target or raw-argv selector
  is exposed; `/goal:setup` and `/goal:request` are unchanged. The yellow-core
  setup dashboard now names the `0.2.0` engine pin.

## 2.3.0

### Minor Changes

- [#726](https://github.com/KingInYellows/yellow-plugins/pull/726)
  [`575f8cd`](https://github.com/KingInYellows/yellow-plugins/commit/575f8cd83ab3afc63174af8254029b7070957876)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - yellow-core
  adds the `remote-agent` capability provider group: a new dependency-free
  resolver (`lib/remote-agent-provider-state.js`) classifies the Cursor/Devin
  remote-agent providers into
  READY_CURSOR/READY_DEVIN/UNSELECTED/CONFLICT/PARTIAL_TOOLING/CONFIG_INVALID
  with Cursor as the preferred recommendation (never auto-selected), and
  `/setup:all` gains yellow-cursor coverage plus the remote-agent group section.

## 2.2.1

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

## 2.2.0

### Minor Changes

- [#716](https://github.com/KingInYellows/yellow-plugins/pull/716)
  [`d422f55`](https://github.com/KingInYellows/yellow-plugins/commit/d422f55472f16bc14503236d7b64de5e9de4b15f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Harden the
  stacked-PR provider model: an explicit `CONFIG_INVALID` state (distinguishing
  "no `.yellow-stack.yml`" from "present but unparseable"), a canonical
  `stack-tooling-probe.js` readiness probe shared by both providers, a fix for
  `planProviderSwitch()` disabling a broader-scope install when only a
  project/local switch was requested, and a new `stack-operation-registry.js`
  mapping every stacked-PR operation and primitive to both providers.
  `/flow:work`, `/flow:review`, `/plan:complete`, and the `debugging` skill now
  resolve the active provider once via `stack-provider-router` instead of
  hardcoding `gt`.

## 2.1.0

### Minor Changes

- [#712](https://github.com/KingInYellows/yellow-plugins/pull/712)
  [`495d3f7`](https://github.com/KingInYellows/yellow-plugins/commit/495d3f74a8843e8415e5124d5e763b6f2dfcf722)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Establish the
  stacked-PR provider foundation so a repository can eventually choose exactly
  one provider — Graphite (`gt-workflow`) or GitHub native stacks
  (`github-workflow`) — with no silent fallback between them.

  **yellow-core** gains the provider-neutral surface:
  - `/stack:status` — classifies provider state as `UNSELECTED`,
    `READY_GRAPHITE`, `READY_GITHUB`, `CONFLICT`, `CONFIG_MISMATCH`,
    `MANAGED_CONFLICT`, or `PARTIAL_TOOLING`. Read-only.
  - `/stack:select` — switches the active provider through
    `claude plugin install|enable|disable` after showing the exact commands,
    refuses managed-scope conflicts, never edits settings JSON, and directs the
    user to `/reload-plugins`.
  - `stack-provider-router` and `stack-provider-guard` skills.
  - `lib/stack-provider-state.js` — the single owner of the seven states and of
    switch planning, covered by deterministic fixture tests.
  - `/setup:all` now documents alternative provider groups and offers setup for
    the enabled provider only, so no user is asked to configure both.

  **github-workflow** is a new provider skeleton: `/github-stack:setup` and
  `/github-stack:status` verify `gh`, authentication, and that the installed
  `gh stack` extension is the official `github/gh-stack` (three third-party
  lookalikes expose the same command name). No MCP server, no hooks, and no
  `gh stack` operation is invoked.

  Foundation only — stack creation, submission, amendment, synchronisation,
  cleanup, and merging are not implemented, `flow:work` is unchanged, and the
  repository's Graphite workflow is untouched. See
  `plans/stacked-pr-provider-abstraction.md` and
  `docs/research/2026-08-16-github-native-stacks-vs-graphite.md`.

## 2.0.0

### Major Changes

- [#704](https://github.com/KingInYellows/yellow-plugins/pull/704)
  [`fbe5df7`](https://github.com/KingInYellows/yellow-plugins/commit/fbe5df71338c94fe00f86923514aed8872d97f3c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Rename the
  `workflows:` command namespace to `flow:`. Native Claude Code's built-in
  `/workflows` occupies that autocomplete prefix, so typing `/workflows` no
  longer narrows to these commands; `/flow` does.

  The nine yellow-core commands are now `/flow:brainstorm`, `/flow:spec`,
  `/flow:decompose`, `/flow:pick-next-shell`, `/flow:expand-shell`,
  `/flow:plan`, `/flow:work`, `/flow:review`, and `/flow:compound`. Their
  directory moved to `commands/flow/`, and `/flow:work`'s progressive-disclosure
  reference moved to `references/flow-work/` alongside the `work.md` path that
  loads it. Runtime surfaces moved with the names: `skill:` dispatch targets,
  log tags, user-facing error text, and the `<!-- Updated by flow:work -->`
  marker `/flow:work` stamps into plan files.

  yellow-research's `/workflows:deepen-plan` becomes `/flow:deepen-plan`, moving
  to `commands/flow/` alongside the yellow-core commands it shares a namespace
  with. Its documented pipeline is now `/flow:plan` → `/flow:deepen-plan` →
  `/flow:work`.

  yellow-linear takes a `patch`: `/linear:work` dispatches into the renamed
  namespace via `skill: "flow:plan"`, and those two dispatch strings would have
  silently failed to resolve at runtime had they been left behind. No
  yellow-linear command name changes.

  yellow-review takes a `patch` for the same reason: `/review:sweep-all`'s
  end-of-loop learning capture dispatches `skill: "flow:compound"`.

  gt-workflow takes a `patch`: its stack-decomposition skills, output styles,
  and docs name `/flow:work` / `/flow:plan` as the plan consumer, updated from
  the retired `workflows:` names.

  yellow-docs takes a `patch`: `/docs:review` Step 9 offers a compound handoff
  to the user, and that offer named a command this release deletes. Swept here
  rather than in the follow-up prose PR — a handoff a user can accept at runtime
  is a functional surface, not prose.

  `major` for both: the old `/workflows:*` command files are deleted outright
  with no forwarding alias, and both AGENTS.md and `CONTRIBUTING.md` state the
  bump-type rule as major for "removal of a command" / "removed or breaking
  command interfaces" with no carve-out for a marketplace with no external
  install base. The singular `yellow-core:workflow:*` agent namespace is
  unchanged.

  A new CI gate, `pnpm validate:flow-namespace`, walks the whole repository
  (including hidden directories) for surviving `workflows:` references and fails
  on any that is not in `scripts/flow-namespace-allowlist.json` at its exact
  expected occurrence count. The allowlist shrinks to nothing as the remaining
  prose sweep lands.

### Patch Changes

- [#709](https://github.com/KingInYellows/yellow-plugins/pull/709)
  [`0e868f9`](https://github.com/KingInYellows/yellow-plugins/commit/0e868f9cc6f1e6e9db8dc07e4fe33b588f99368f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Fix stale
  `commands/workflows/` directory paths in the `memory-recall-pattern` and
  `memory-remember-pattern` skills. Those blockquotes list the command files
  that consume the ruvector protocol, and the paths stopped resolving when the
  command directory moved to `commands/flow/`.

  The namespace gate could not catch these: it matches `workflows:` with a
  colon, and a directory path has a slash. They were found by enumerating
  `commands/workflows` separately from the namespace sweep — the same "audit
  every structurally-similar reference shape, not just the one your matcher
  knows about" discipline the migration needed for the `workflows:*` glob form.

- [#706](https://github.com/KingInYellows/yellow-plugins/pull/706)
  [`91c755c`](https://github.com/KingInYellows/yellow-plugins/commit/91c755cc10c016e1618c46b0dc757a06aadcaf72)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Sweep the
  remaining prose references to the retired `workflows:` command namespace under
  `plugins/` — 59 references across 23 files in 5 plugins — so every documented
  invocation matches the `flow:` names the commands actually carry.
  Documentation only; no behavior changes.

  Five plugins, not the seven the migration plan predicted, and not the eight an
  earlier draft of this changeset claimed. The list is re-derived from this
  commit's own diff rather than trusted, and it shrank twice during review as
  references that turned out to be functional rather than prose were pulled
  forward into the parent PR: `gt-workflow` and `yellow-research` (agent and
  skill instructions), then `yellow-docs` (a `/docs:review` handoff a user can
  accept at runtime). All three carry their bumps in the parent PR's changeset.
  Listing them here would publish new versions of plugins this commit does not
  touch.

  Two findings worth recording:
  - **The gate could not see the glob form.** `plugins/yellow-core/CLAUDE.md`
    documented the namespace as `` `/workflows:*` ``, which
    `scripts/validate-flow-namespace.js` matched against none of its ten
    enumerated command names. It was found by hand, which is exactly the "sweep
    misses N+1" mode the gate exists to prevent. The matcher now also bans the
    collective forms `workflows:*` and `workflows:<cmd>`.
  - **The glob rule needed a `(?!\*)` guard.** Markdown bold places `**`
    immediately after a colon-terminated phrase —
    `**Template-driven workflows:**` — which a bare `\*` alternative matches as
    `workflows:` plus `*`. Three such false positives appeared the moment the
    rule was added; a real glob is never followed by a second asterisk.

  The sweep used `perl`, not `sed`, so the replacement could carry the same
  `(?![a-z-])` tail guard the gate matches with. The singular
  `yellow-core:workflow:*` agent namespace is untouched throughout.

## 1.27.2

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

## 1.27.1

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

- [#667](https://github.com/KingInYellows/yellow-plugins/pull/667)
  [`4d34f11`](https://github.com/KingInYellows/yellow-plugins/commit/4d34f110ce47bc62a53dc0d6a20ade26c5c7de91)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Review-schema
  definitions, Codex reference sidecars, and gt-cleanup split
  - yellow-review: define `residual_risks`/`testing_gaps` as
    aggregator-populated demotion buckets in the `pr-review-workflow` skill;
    annotate the fields in all 10 structured persona JSON examples; correct the
    legacy-format rosters in `review-pr.md` (two places) and `review-all.md`
    that falsely listed `security-reviewer` and `performance-reviewer` as
    legacy-prose emitters.
  - yellow-core: fix `performance-reviewer` and `security-reviewer` output
    schema — both emitted a 7-field shape that fell between the legacy-prose
    normalizer and structured-schema validation, so `review-pr.md` Step 6.1
    dropped their entire returns on every review that selected them. Both now
    emit the 10-field compact-return contract. Also annotate the demotion-bucket
    fields in both agents.
  - gt-workflow: split `gt-cleanup` SKILL.md (561 → 359 lines, under the RULE
    15a ceiling) by moving PR Status Lookups, Actionable Category mechanics, and
    the Worktree Cleanup Offer into `references/*.md` behind skill-relative Read
    stubs. Content restructure only — no interface change. Codex artifacts
    regenerated with the new reference sidecars.

## 1.27.0

### Minor Changes

- [#658](https://github.com/KingInYellows/yellow-plugins/pull/658)
  [`11779d6`](https://github.com/KingInYellows/yellow-plugins/commit/11779d63b10384ec560453713203f1e53f22b4b1)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Extract
  `/plan:status`'s Phase 1/2 bash logic into a canonical `plan-status` skill
  under `plugins/yellow-core/skills/plan-status/`, with `/plan:status` converted
  into a thin wrapper that invokes it via the `Skill` tool (behavior parity
  proven by `plugins/yellow-core/tests/plan-status-parity.bats` against captured
  golden fixtures). Also enables Codex distribution for yellow-core — the first
  Codex-enabled plugin in this marketplace — exposing exactly three read-only
  skills (`agent-native-architecture`, `agent-native-audit`, `plan-status`) via
  `catalog/plugins/yellow-core.json`'s `targets.codex` block, with
  `includeHooks: false` keeping yellow-core's Claude-side Stop/SessionStart
  hooks out of its Codex manifest.

  <!-- markdownlint-disable-file MD041 -->

## 1.26.0

### Minor Changes

- [#656](https://github.com/KingInYellows/yellow-plugins/pull/656)
  [`67c0d21`](https://github.com/KingInYellows/yellow-plugins/commit/67c0d2121fefa7ccfb423f3aab57fe802dd7bb6b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - /plan:complete
  Gate C: add a file-provenance tier that runs before the strict slug-match
  tier. It finds the commit that most recently touched the plan file on the
  repository's configured trunk and looks up the merged PR(s) GitHub associates
  with that commit via `gh api repos/{owner}/{repo}/commits/{sha}/pulls`; a
  unique match passes without prompting, recorded via a
  `Plan-Verifier-FileProvenance:` commit trailer. This catches the routine case
  where a plan was expanded from a shell and implemented in the same PR, so the
  branch name is derived from the feature (not the plan slug) and carries too
  few slug tokens for either the strict or loose slug-match tier to pass. When
  the provenance tier finds no commit or an ambiguous set of associated PRs,
  Gate C falls through to the existing strict/loose tiers unchanged.

  <!-- markdownlint-disable-file MD041 -->

## 1.25.0

### Minor Changes

- [#651](https://github.com/KingInYellows/yellow-plugins/pull/651)
  [`2414296`](https://github.com/KingInYellows/yellow-plugins/commit/2414296e886f249fa0b1dcad0d6af7b8c86c6430)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - /plan:complete
  Gate C: add a loose token-coverage fallback tier. When the strict full-slug
  branch match finds nothing (branch names rarely carry the full plan slug), the
  100 most recent merged PRs are scored by slug-token coverage over branch +
  title; a unique PR containing all slug tokens except at most one (all of them
  for slugs of ≤3 tokens) passes without prompting and is recorded via a
  Plan-Verifier-LooseMatch commit trailer. Ambiguous or zero loose matches still
  prompt for a PR-number override. Also fixes a zsh-noclobber stderr-redirect
  failure in the Gate C strict query that collapsed every run to no-evidence and
  forced spurious override prompts.

## 1.24.6

### Patch Changes

- [#647](https://github.com/KingInYellows/yellow-plugins/pull/647)
  [`a505cce`](https://github.com/KingInYellows/yellow-plugins/commit/a505cce81880c0100a63bf313f9fd0800397e6aa)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Error→fix
  institutional memory (I1 MVP) + storage-scoping foundation fixes.
  yellow-ruvector: new `/ruvector:seed-solutions` command batch-seeds
  `ERROR-FIX:` entries from track:bug solution docs (idempotent, ADR-210
  unlock/version-alignment guidance, intel_path project-scoping gate); MCP
  server pinned to `npx -y ruvector@0.2.34` via catalog (stale 0.2.25 global
  resolution silently wrote the machine-global ~/.ruvector store from worktree
  sessions); install.sh defaults to the same pin; session-start.sh heals a
  worktree's missing or dangling `.ruvector` symlink — resolving the worktree
  root even from nested launch dirs — before the MCP server can cache a fallback
  store path (11 new bats tests incl. version-pin and 0.40-floor drift guards);
  canonical Error→Fix protocol section + calibrated 0.40 retrieval floor in
  memory-query SKILL.md; storage-path doc drift fixed. yellow-core: debugging
  skill gains step 1.4 (query institutional memory between trace and
  hypothesis-forming) with the full inlined guard pattern and a causal-chain
  guard.

## 1.24.5

### Patch Changes

- [#634](https://github.com/KingInYellows/yellow-plugins/pull/634)
  [`c7b5ae2`](https://github.com/KingInYellows/yellow-plugins/commit/c7b5ae251853e8e3c1f95872b0752bc1083d2ab5)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Audit doc-drift
  sweep (2026-07-09 full-marketplace audit, Wave 4): add the three standard
  SKILL.md headings (`## What It Does` / `## When to Use` / `## Usage`) to the 8
  skills flagged by RULE 15b — yellow-ci `ci-conventions`
  - `diagnose-ci`, yellow-codex `codex-patterns`, yellow-composio
    `composio-patterns`, yellow-core `create-agent-skills`, yellow-docs
    `docs-conventions`, yellow-research `research-patterns`, yellow-semgrep
    `semgrep-conventions` — clearing every RULE 15b advisory warning. Also adds
    Ceramic to yellow-research's marketplace.json description (mirroring
    plugin.json), and fixes the root README MCP counts against mechanical counts
    (nine MCP-bundling plugins, six yellow-research servers) with a one-line
    yellow-mempalace deprecation footnote under the MCP table.

## 1.24.4

### Patch Changes

- [#628](https://github.com/KingInYellows/yellow-plugins/pull/628)
  [`811ae11`](https://github.com/KingInYellows/yellow-plugins/commit/811ae114f1bd4eb75cda5c5bb8d40149ceb5b9f5)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - docs: sync the
  yellow-codex CLI version floor in the setup:all dashboard (0.118.0 → 0.140.0,
  4 occurrences) with the floor documented across yellow-codex — review
  follow-up on the codex exec flag migration.

## 1.24.3

### Patch Changes

- [#625](https://github.com/KingInYellows/yellow-plugins/pull/625)
  [`d2774c2`](https://github.com/KingInYellows/yellow-plugins/commit/d2774c2be77d1014e9609be8a74b5ca495db20f8)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Fix
  `/setup:all` drift and harden its CI validator. Command fixes: remove the
  orphaned `list_user_organizations` ToolSearch probe left by the yellow-chatprd
  removal, add the missing yellow-council row to the illustrative dashboard
  example, give yellow-devin a three-tier classification that detects
  userConfig-stored credentials via `~/.claude/.credentials.json` (file-backed
  installs such as Linux/WSL2; macOS keychain values remain undetectable by file
  grep, where `/devin:setup` stays the authoritative check) and reports PARTIAL
  with an explicit 401 warning instead of a false NEEDS SETUP, surface
  yellow-debt's required yellow-core dependency and yellow-ci's optional
  yellow-linear dependency, re-run the Step 1.6/1.7 credential-status and
  version-drift probes in the Step 5 before/after summary, and halt
  classification when the plugin cache directory is missing instead of
  misreporting every plugin as not installed. Validator hardening:
  `validate-setup-all.js` now also checks the Step 1.5 probe list, the Step 1.6
  credential-status plugin list (derived from hooks that actually emit
  credential-status), and the dashboard example, reports `ERROR-SETUP-*` codes,
  derives the command→plugin map from the markdown instead of a hand-duplicated
  copy, and supports fixture path overrides with new integration test coverage.

## 1.24.2

### Patch Changes

- [#623](https://github.com/KingInYellows/yellow-plugins/pull/623)
  [`b124733`](https://github.com/KingInYellows/yellow-plugins/commit/b124733df5690c6e5e73f804ffec51298bab2962)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - `/setup:all`:
  clarify the yellow-composio PARTIAL classification so a missing or too-old
  `node` binary is called out with its correct remediation (install/upgrade to
  Node.js 18+) instead of being folded into the "restart Claude Code" hint — a
  restart or disable/enable cannot fix a missing or too-old binary. The node
  check is scoped to the bundled prefix: the READY gate no longer requires node
  at all (visible Composio tools already imply the bundled server started or a
  legacy prefix is serving them, neither of which needs a separate node gate),
  and the PARTIAL node case is version-aware (`node18_check`) and explicitly not
  raised for the Claude.ai-native or manual `claude mcp add` prefixes. NEEDS
  SETUP logic is unchanged.

## 1.24.1

### Patch Changes

- [#620](https://github.com/KingInYellows/yellow-plugins/pull/620)
  [`0403017`](https://github.com/KingInYellows/yellow-plugins/commit/04030170c6137eefe7558b40f1a1824cc3abb2ff)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Wording
  follow-up for the tier3 C18 CONCEPTS.md vocabulary capture (#617):
  `docs/CONCEPTS.md` grammar fix ("Accretes" → "It accretes"), and
  `knowledge-compounder.md` rewords the `TERM:/KIND:/DEFINITION:` shorthand to
  spelled-out field names for clarity. No behavior change.

## 1.24.0

### Minor Changes

- [#617](https://github.com/KingInYellows/yellow-plugins/pull/617)
  [`8f86123`](https://github.com/KingInYellows/yellow-plugins/commit/8f861239e9e1149826578e43f4556b48e9aa4b74)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - CONCEPTS.md
  vocabulary capture: `knowledge-compounder` Phase 1 gains a 6th extraction
  subagent (Vocabulary Extractor) that proposes glossary candidates per a new
  `references/knowledge-compounder/concepts-vocabulary.md` criteria file
  (conservative bar — clear core nouns qualify, borderline waits, implementation
  identifiers excluded). Only the orchestrator writes `docs/CONCEPTS.md`, inside
  the existing M3 gate; the M3 preview always carries an explicit CONCEPTS line
  (+N terms / no qualifying terms / not scanned). `docs/CONCEPTS.md` seeded with
  the bootstrap preamble. Background-drain path unchanged (staging-promoter
  write scope frozen).

## 1.23.0

### Minor Changes

- [#613](https://github.com/KingInYellows/yellow-plugins/pull/613)
  [`ad3d4de`](https://github.com/KingInYellows/yellow-plugins/commit/ad3d4dee024f0c9cf2ee2209ad7554854cd94456)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  `session-handoff` skill: writes a tracked handoff artifact at
  `plans/handoff/<YYYY-MM-DD>-<slug>.md` (current task, workflow status, active
  artifact, open decisions, in-flight changes, next action) with all free-text
  content piped through `cs_redact_secrets` before it touches the tracked file.
  Includes resume guidance for fresh sessions. Catalogs updated to 19 skills.

- [#614](https://github.com/KingInYellows/yellow-plugins/pull/614)
  [`ecff7fa`](https://github.com/KingInYellows/yellow-plugins/commit/ecff7faed456f76591400592a2b228504139d8bf)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add a
  `learnings-researcher` pre-pass to `/workflows:plan` (Phase 1, sibling of the
  ruvector recall) and `brainstorm-orchestrator` (new Phase 0b after TOPIC
  confirmation): docs/solutions/ learnings are retrieved at planning and
  brainstorm time with the same sanitization, two-condition empty-detection,
  fencing, and never-abort degrade contract as `/review:pr` Step 3d. The agent's
  Integration list now names the true dispatch set; fixes the two-segment
  `subagent_type` in the pre-pass pattern doc.

- [#616](https://github.com/KingInYellows/yellow-plugins/pull/616)
  [`5a00305`](https://github.com/KingInYellows/yellow-plugins/commit/5a003059416fa0e64c3a4dca51fffa7136256f5f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  `lib/repo-profile.sh`: a git-SHA-keyed repo-orientation profile cache (CE
  protocol adapted). Key = lexicographically-first root commit + HEAD, with a
  proactive `--is-shallow-repository` guard (shallow rev-list silently returns
  the boundary commit — no error to trap); HIT requires schema-version match and
  no dirty profile-input path (conservative superset, over-invalidation
  accepted). Atomic whole-object tmp+mv writes, single writer per key;
  docs/solutions/ enumeration is never cached. Degrades to NO-CACHE everywhere —
  the cache never blocks. First consumer wired: `/workflows:plan` Phase 2 passes
  the profile to research agents as advisory context. 17-test bats suite
  included.

### Patch Changes

- [#615](https://github.com/KingInYellows/yellow-plugins/pull/615)
  [`e6b1ac7`](https://github.com/KingInYellows/yellow-plugins/commit/e6b1ac77ea71da5e93831abcd3d603faa51d70ca)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Adopt the
  run-artifact convention at the `/research:deep` ⇄ `research-conductor`
  boundary: the command creates a per-run directory via `mktemp`, the conductor
  writes the full synthesis to `<run_dir>/synthesis.md` and returns a compact
  confirmation + path (inline return only when the artifact write fails), and
  the command reads the artifact back before writing `docs/research/<slug>.md`.
  yellow-core: the Subagent Failure Convention reference gains an
  adopter/exemption list and corrects its stale claim that `CLAUDE_PLUGIN_DATA`
  is undocumented (it is documented — as the persistent data dir, which is why
  RUN_DIR still must not use it).

## 1.22.2

### Patch Changes

- [#605](https://github.com/KingInYellows/yellow-plugins/pull/605)
  [`ff312b4`](https://github.com/KingInYellows/yellow-plugins/commit/ff312b4baec6d207a09ac47f7c7370754ae25035)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  Progressive-disclosure splits (Tier 2 C6): move conditional and late-sequence
  detail out of oversized skill and command files into `references/` files
  behind imperative load stubs, verbatim (except positional cross-reference
  words like "above"/"below" corrected for the new file locations, and the
  review-pr Steps 9a/9b top-level skip-gate merged into one provably-equivalent
  condition).
  - `yellow-core/skills/optimize/SKILL.md` 461 → 297 lines (judge protocol,
    pagination layouts, failure modes, design rationale → `references/`)
  - `yellow-core/skills/compound-lifecycle/SKILL.md` 414 → 291 lines
    (staleness/clustering formulas + config keys, report template, archive
    rationale → `references/`)
  - `yellow-council/skills/council-patterns/SKILL.md`: only the non-executed
    Cross-References provenance bullets move (grep-confirmed unconsumed); every
    runtime-load-bearing preloaded section stays inline
  - New command-file pattern (no prior precedent): `/review:pr` legacy
    fallback + Steps 9a/9b, `/workflows:work` Graphite cheat-sheet, and
    `/setup:all` Steps 1.6/1.7 move to plugin-local `references/` dirs loaded
    via `${CLAUDE_PLUGIN_ROOT}` stubs at their branch points
  - Manual stub-firing e2e checklist at
    `docs/testing/c6-progressive-disclosure-stub-firing-checklist.md`; stale
    provenance comment in `debugging/SKILL.md` corrected

- [#606](https://github.com/KingInYellows/yellow-plugins/pull/606)
  [`3c54894`](https://github.com/KingInYellows/yellow-plugins/commit/3c54894cc7aa8495cd7743e6109ce600b91811ee)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Memory-protocol
  drift control (Tier 2 C7): declare yellow-ruvector's `memory-query` skill the
  canonical home of the ruvector protocol constants and put the duplicated
  copies under a CI drift lint.
  - `memory-query/SKILL.md` gains a Canonical Source header; yellow-core's
    `memory-recall-pattern`, `memory-remember-pattern`, and
    `mcp-integration-patterns` are marked replicas (their old self-canonical
    "Design reference" blockquotes rewritten)
  - A single ASCII sentinel line carrying the constants (recall top_k=5 / score
    < 0.5 / top-3 / 800-char truncation / dedup top_k=1 / 0.82) is
    byte-identical in all four files
  - New RULE 16 in `scripts/validate-agent-authoring.js` fails CI when the
    sentinel line diverges in any copy, a declared file lacks the sentinel or is
    missing entirely, or an undeclared plugins/ file carries one (containment);
    the surrounding prose restatements of the constants remain a manual sweep
  - The ~10 consuming command files are documented as out of CI scope
    (context-adapted paraphrases), with two divergences recorded:
    `ruvector/search.md` top_k=10 (intentional) and `ruvector/learn.md` missing
    dedup (open maintainer question, not silently fixed)

- [#608](https://github.com/KingInYellows/yellow-plugins/pull/608)
  [`da962f3`](https://github.com/KingInYellows/yellow-plugins/commit/da962f3056d784cc1a9276fed839eabf990881a0)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Document the
  shared scope/mode interfaces in `docs/plugin-scope-mode-protocol.md` (Tier 2
  C8) and add conforms-to cross-references (with an update-in-same-PR
  obligation) in the five surface files (`review-pr.md`, `resolve-pr.md`,
  `review-all.md`, `compound.md`, `workflows/review.md`). Docs-only: the doc
  records CURRENT behavior (`--non-interactive` contract + forwarders,
  `--in-pr`, the debt-scanner file interface (plain-text scope files in, JSON
  findings out), `/workflows:review` positional-type dispatch, `/review:all`
  scope keywords, and turbo's diff-vs-file scope as a RECOMMENDED
  not-yet-uniform convention); no logic changes, and unifying divergent
  semantics is recorded as an explicit non-goal.

- [#607](https://github.com/KingInYellows/yellow-plugins/pull/607)
  [`ef1094d`](https://github.com/KingInYellows/yellow-plugins/commit/ef1094d80f059e2fd72fdb1ed61ecc3d00304d74)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  Session-survivable execution state for non-stack `/workflows:work` runs (Tier
  2 C9): Phase 2 gains an entry resume check (read the plan's task-list section;
  announce resume mode, reconcile TaskList state for already-`[x]` steps, check
  `git log` for commit evidence before re-running the first unchecked step, and
  skip straight to Phase 3 when every box is already ticked) and a per-step
  writeback (step 1k ticks the step's own checkbox in the same loop iteration as
  its TaskUpdate, with uniqueness-anchored Edit targeting, read-back
  verification of the intended line, and stop-and-ask escalation after 2
  consecutive writeback failures). No parallel `## Progress` section is
  introduced — the plan's existing checkboxes are the single progress surface,
  keeping `validate-plans.js` and `/plan:complete` Gate A semantics unchanged. A
  granularity guard requires task-tracking entries to match plan checkboxes
  one-to-one. Prose-only plans (no checkboxes) degrade to the previous behavior
  with an explicit resume-unavailable notice.

## 1.22.1

### Patch Changes

- [#601](https://github.com/KingInYellows/yellow-plugins/pull/601)
  [`128149b`](https://github.com/KingInYellows/yellow-plugins/commit/128149b5188fbd0367f8045c799aa3c59e03c727)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  docs(optimization): Tier 1 quick wins C1-C4 — self-description layer fixes.

  C1: rewrite 5 weak `user-invokable: false` skill descriptions
  (security-fencing, research-patterns, codex-patterns, composio-patterns,
  mempalace-conventions) with concrete "Use when" triggers, removing topic
  enumeration and "integration context" boilerplate.

  C2: add one negative-disambiguation clause each to 5 confusable surfaces:
  optimize vs /workflows:review, debugging vs /codex:rescue, session-history vs
  ruvector recall, and /ruvector:memory <-> /mempalace:search pointing at each
  other. Additive only — no existing trigger removed.

  C3: fix stale yellow-core catalogs — CLAUDE.md Skills (13)→(18), README.md
  Skills table 9→18 rows, learnings-researcher.md Integration section corrected
  to the real dispatch sites (/review:pr, /review:review-all, /docs:review).

  C4: split the 168-line Subagent Failure Convention section out of
  create-agent-skills/SKILL.md (513 lines, over its own 500-line ceiling) into
  references/subagent-failure-convention.md behind a load stub that preserves
  the section heading. SKILL.md is now 365 lines.

  Review follow-up: review-pr.md's Step 5 citation now points at the new
  references/subagent-failure-convention.md for the "When the convention
  applies" subsection (the C4 move relocated it out of SKILL.md).

  Doc-only; no scripts, hooks, schemas, or CI behavior change. Root CLAUDE.md
  (C5) and root README recounts ship in the same PR without a changeset (outside
  plugins/).

## 1.22.0

### Minor Changes

- [#592](https://github.com/KingInYellows/yellow-plugins/pull/592)
  [`bc45ce8`](https://github.com/KingInYellows/yellow-plugins/commit/bc45ce88d19d4294eb621fe6f87d5aef7d3710a9)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  feat(yellow-core): offer /workflows:spec from /workflows:plan Phase 5 when the
  drafted plan reads as spec-tier

  Phase 4 already aborts before writing when work is clearly multi-subsystem,
  but a plan can only reveal its spec-tier scope after drafting. The Phase 5
  post-generation menu now surfaces a "run /workflows:spec instead" route first
  when the generated plan needs a dependency graph and requirement-coverage
  across several independent units that won't fit one /workflows:work session.
  The drafted plan stays in plans/ as a reference draft; step 3 routes the
  choice through the Skill tool (skill: "workflows:spec").

## 1.21.0

### Minor Changes

- [#588](https://github.com/KingInYellows/yellow-plugins/pull/588)
  [`5dc0007`](https://github.com/KingInYellows/yellow-plugins/commit/5dc000769bdbd3425e4c50aa0fca267a8e8d75c2)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  feat(yellow-core): add /workflows:spec and /workflows:decompose commands

  Borrow Turbo's spec→shells decomposition front-end into yellow-core's planning
  pipeline. `/workflows:spec` drafts a requirements spec (stable R1..Rn IDs +
  design) to `plans/specs/<slug>.md` through guided dialogue;
  `/workflows:decompose` breaks a spec into dependency-ordered shell files in
  `plans/shells/` with a blocking R-id coverage gate and `depends_on`
  traceability. Single-shell specs bail out to `/workflows:plan`. Pairs with the
  forthcoming `/workflows:expand-shell` and `/workflows:pick-next-shell`
  commands.

- [#589](https://github.com/KingInYellows/yellow-plugins/pull/589)
  [`37a3f92`](https://github.com/KingInYellows/yellow-plugins/commit/37a3f922a5e64e98dd232b48bed7c768a07173fe)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  feat(yellow-core): add /workflows:expand-shell and /workflows:pick-next-shell

  Complete the spec→shells pipeline. `/workflows:pick-next-shell` selects the
  lowest-numbered shell whose `depends_on` are all archived in `plans/complete/`
  (exact-slug match against an optional date prefix), expands it, captures
  learnings via `/workflows:compound`, and halts for a fresh `/workflows:work`
  session — reporting dependency cycles, unsatisfiable deps, and the terminal
  state explicitly. `/workflows:expand-shell` turns one shell into a concrete
  `- [ ]` checkbox plan in `plans/`, verifying every `Consumes` against the live
  codebase and deleting the shell only after approval. Also adds a spec-tier
  escalation hint to `/workflows:plan` for multi-subsystem work.

- [#590](https://github.com/KingInYellows/yellow-plugins/pull/590)
  [`c1c8d9a`](https://github.com/KingInYellows/yellow-plugins/commit/c1c8d9ae6ce0158942757c3a4e941d75a30e534c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  feat(yellow-core): bounded review→fix polish loop in /workflows:work Phase 3

  Wrap the four-reviewer Quality Check suite in a re-run-until-stable loop:
  after fixes are applied, if any file changed, re-run review on the changed
  files, capped at 3 iterations. A first-pass fix can introduce a second-order
  issue — this catches it. The existing trivial-skip gate
  (doc/comment/rename-only) still short-circuits the loop. On hitting the cap
  with outstanding P1/P2 findings, an AskUserQuestion gate offers Continue /
  Stop / Escalate to /council for cross-lineage review (graceful degradation if
  yellow-council is absent).

## 1.20.3

### Patch Changes

- [#586](https://github.com/KingInYellows/yellow-plugins/pull/586)
  [`0493de9`](https://github.com/KingInYellows/yellow-plugins/commit/0493de9ea0ae75d945d0083d49d72ea46a99a960)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - fix: align
  staging-promoter slug truncation with the validate-solutions CI gate (60 → 50
  chars) — auto-promoted docs with long titles previously passed promotion but
  failed ERROR-SOL-002 when committed

## 1.20.2

### Patch Changes

- [#580](https://github.com/KingInYellows/yellow-plugins/pull/580)
  [`6ac5106`](https://github.com/KingInYellows/yellow-plugins/commit/6ac5106a5011a10efc38b0ab534b53812e10a081)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - chore: remove
  yellow-chatprd from /setup:all coverage (config probe, MCP visibility check,
  readiness criteria, delegated-command list, plugin-command map) and drop its
  rows from the memory-recall/memory-remember/mcp-integration-patterns skill
  tables — the yellow-chatprd plugin has been removed from the marketplace

## 1.20.1

### Patch Changes

- [#566](https://github.com/KingInYellows/yellow-plugins/pull/566)
  [`70813bb`](https://github.com/KingInYellows/yellow-plugins/commit/70813bbb4da3c6d41ccecca1fac8a37c9d374972)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Make hook
  scripts executable and correct stale yellow-composio setup docs.
  - chmod +x the SessionStart/Stop hook scripts in yellow-core
    (`hooks/scripts/stop.sh`, `hooks/scripts/session-start.sh`), yellow-composio
    (`hooks/check-mcp-url.sh`), and yellow-research
    (`hooks/write-credential-status.sh`). This clears the
    `claude plugin validate` "not executable" warnings and aligns these four
    with every other hook script in the repo (all already executable). The hooks
    are registered as `bash ${CLAUDE_PLUGIN_ROOT}/...sh`, so they already ran
    regardless — this is a warning/consistency cleanup, not a behavior change.
  - yellow-composio: fix `commands/composio/setup.md`, which still claimed the
    `userConfig` fields were `required: true`. They are not (the flag was
    removed per claude-code#39827, which does not block install/enable). The
    `bin/start-composio.sh` wrapper's non-zero exit on empty values is the
    actual safeguard. The troubleshooting prose now matches the plugin manifest
    and CLAUDE.md.

## 1.20.0

### Minor Changes

- [#557](https://github.com/KingInYellows/yellow-plugins/pull/557)
  [`4259682`](https://github.com/KingInYellows/yellow-plugins/commit/4259682d14fbff831595eac6a82d1b27a0d55182)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  feat(yellow-core): `/plan:status` and `/plan:complete` lifecycle commands for
  the plan-archival corpus

  Adds two commands under the new `/plan:*` namespace, sibling to
  `/workflows:plan` (plan creation lives under `/workflows:*`; lifecycle ops on
  existing plans live under `/plan:*` — namespace split documented in
  `plugins/yellow-core/CLAUDE.md`).
  - **`/plan:status`** — read-only dashboard. Walks `plans/*.md` (open) and
    `plans/complete/*.md` (archived), counts checked / unchecked task boxes per
    file, renders a plain-text table. Open plans at 100% are annotated
    `-- ready to complete`.
  - **`/plan:complete <plan>`** — archive a single open plan via two gates:
    - **Gate A** scans the plan body for `^[[:space:]]*- \[ \]`; any unchecked
      task box is a hard block.
    - **Gate C** queries GitHub for a merged PR via
      `gh pr list --state merged --search 'in:title "<slug>"'` and post-filters
      on `headRefName` with a word-boundary regex (`^|$|/|_|-` around `<slug>`).
      Word-boundary protection blocks short/generic slugs (e.g., `refactor`)
      from matching unrelated branches. NO-EVIDENCE prompts via
      `AskUserQuestion` with an `Other` (free-text) option for a PR-number
      override; the decision is recorded as a `Plan-Verifier-Override:` commit
      trailer.
    - Archival branch is `plan/archive-<slug>`; the rename is staged via
      `git mv` and submitted with `gt submit --no-interactive`.

  Companion (already shipped in the bottom of the stack — PR #556):
  - `scripts/validate-plans.js` — PR-diff-scoped CI gate that enforces the same
    Gate A rule on `plans/complete/*.md` files added or modified in the diff.
    Catches premature archival without re-touching legacy dirty plans (54 % of
    the 71-file archived corpus has stray boxes as of 2026-05-28; PR-scoping
    sidesteps them entirely).
  - `ErrorCategory.PLAN_LIFECYCLE` + `ERROR-PLAN-001` (PLAN_STRAY_CHECKBOX) in
    the canonical catalog at `packages/domain/src/validation/`.

  Smoke tests at `plugins/yellow-core/tests/plan-commands.bats` exercise the
  slug-derivation regex and the Gate A `grep -c` regex on fixtures (14 cases,
  all passing). End-to-end `/plan:complete` flow involves `AskUserQuestion` +
  `gh` + `gt` and is documented as a manual verification checklist in
  `plans/plan-lifecycle-management.md`.

  Solution doc at `docs/solutions/workflow/plan-lifecycle-management.md`
  captures the load-bearing decisions (runtime slug derivation, single-`gh`-call
  Gate C, override trailer convention, PR-diff scoping rationale).

### Patch Changes

- [#560](https://github.com/KingInYellows/yellow-plugins/pull/560)
  [`e7697c5`](https://github.com/KingInYellows/yellow-plugins/commit/e7697c52dc5b43f555dc8a64712f880a983f16cc)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Restore the
  read-only contract on 7 review agents and gate it in CI.

  architecture-strategist, code-simplicity-reviewer,
  pattern-recognition-specialist, performance-oracle, performance-reviewer,
  polyglot-reviewer, and test-coverage-analyst carried `memory: project` (which
  auto-enables Read/Write/Edit) but no `disallowedTools` block — so they ran
  write-capable against untrusted PR diffs despite the documented read-only
  contract. Added `disallowedTools: [Write, Edit, MultiEdit]` to all 7, matching
  the 3 security review agents. A new W1.5b rule in
  `scripts/validate-agent-authoring.js` now fails CI when any `review/` agent
  sets a valid `memory:` scope (`user`/`project`/`local`) without a
  `disallowedTools` entry containing Write and Edit, so this cannot regress
  silently. The rule is covered by
  `tests/integration/validate-agent-authoring-w15b.test.ts`.

## 1.19.0

### Minor Changes

- [#553](https://github.com/KingInYellows/yellow-plugins/pull/553)
  [`7e7692c`](https://github.com/KingInYellows/yellow-plugins/commit/7e7692c9db7a089df203af88fcf64a36df416333)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  feat(yellow-core): `/workflows:compound --in-pr` mode + knowledge-compounder
  in-PR fast path, plus `scripts/validate-solutions.js` slug-collision +
  required-frontmatter gate

  This change implements the five-prong solution-doc git-workflow policy from
  `plans/solution-doc-git-workflow.md`:
  - **`/workflows:compound --in-pr`** (yellow-core) — new mode that reads the
    current branch's open PR via `gh pr view` (instead of the live conversation
    transcript), drafts both the solution doc and the MEMORY.md index line from
    the PR body + commit subjects, and gates on the existing M3 AskUserQuestion
    before writing. The default authoring pattern documented in
    `CONTRIBUTING.md` "Solution Docs". Standard mode (no flag) is unchanged.
  - **`knowledge-compounder` in-PR fast path** (yellow-core) — new branch in
    `Phase 1: Parallel Extraction` keyed off `--- begin pr-context ---`
    delimiters that skips the 5-subagent pipeline and uses PR body/commits
    directly. Runs Related Docs Finder FIRST so the suffix-collision loop is
    reserved for true structural collisions (NO_MATCH from RDF); legitimate
    updates to an existing topic route to AMEND_EXISTING and never produce a
    `-2`/`-3` suffixed file. Adds an explicit SKIP exit path for trivial-fix PRs
    (typo, version bump, no closing issue). Extends M3 to show both the solution
    doc draft and the MEMORY.md line draft inline, side by side.
  - **`scripts/validate-solutions.js`** (tooling) — new diff-scoped Node
    validator wired into `pnpm validate:schemas` and the `validate-schemas` CI
    matrix as a new `solutions` target. Blocks on `ERROR-SOL-001` (exact slug
    collision) and `ERROR-SOL-002` (missing or invalid required frontmatter) for
    files added/modified in the current PR's diff under `docs/solutions/`
    (excluding `archived/`). Pre-existing non-conforming docs are intentionally
    not retroactively gated. Error codes added to `@yellow-plugins/domain`
    `errorCatalog.ts` under the new `ErrorCategory.SOLUTION_DOCS` enum.
  - **`validate-solutions-advisory` CI job** — non-blocking job that queries
    `closingIssuesReferences` via GraphQL and emits `::warning::` when a PR
    closes a P0/P1-labeled issue but contains no `docs/solutions/` change.
    Deliberately excluded from the `ci-status` aggregate gate; never blocks
    merge.
  - **`docs/solutions/integration-issues/gh-api-graphql-plugin-command-template.md`**
    — backfilled reference doc capturing the 6-element `gh api graphql` pattern
    used by the advisory job and previously cited from MEMORY.md. Dogfoods the
    new in-PR policy.

  Other touch-points: `CONTRIBUTING.md` gains a `## Solution Docs` section
  - ToC entry + "Before Submitting" checklist line; `AGENTS.md` and
    `docs/CLAUDE.md` cross-reference the policy; the lowercase
    `.github/pull_request_template.md` gains a `## Solution doc` choice block
    covering co-shipped / tracked-separately / skipped paths;
    `docs/plugin-validation-guide.md` enumerates `validate:solutions` in the
    validator inventory.

  No breaking changes. The `--in-pr` flag is purely additive; the standard
  `/workflows:compound` flow is unchanged for users who don't pass the flag. The
  validator only fires on PRs that touch `docs/solutions/`.

## 1.18.0

### Minor Changes

- [#536](https://github.com/KingInYellows/yellow-plugins/pull/536)
  [`ac8db1f`](https://github.com/KingInYellows/yellow-plugins/commit/ac8db1fc146b63f12634968ecd574a333cfa82b0)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  refactor(yellow-core): `best-practices-researcher` inlines `library-context`
  safe chain

  Replaces the Phase 1 "Check Context7 Availability" item in
  `plugins/yellow-core/agents/research/best-practices-researcher.md` with the
  safe-chain block inlined from
  `yellow-research/skills/library-context/SKILL.md` (cross-plugin `skills:`
  preload is unavailable per `anthropics/claude-code#15944`, closed not
  planned). The inlined block adapts the canonical safe chain with three
  intentional deltas — sub-numbered as 1.x, disambiguation rule pulled in from
  the skill's separate section, and `WebFetch` added alongside `WebSearch` since
  this agent already lists both. The HTML annotation above the block enumerates
  these deltas for future sync audits.

  The inlined block uses only `WebSearch` (built-in) and context7 (optional
  user-level MCP, used only when available) — no yellow-research MCP references
  — so the agent works for yellow-core consumers that don't have yellow-research
  installed. Adds the drift-detection sentinel
  `context7 unavailable — falling back to` (Unicode em dash U+2014) plus
  two-step invocation, disambiguation, rate-limit handling, and citation format.
  The pre-existing Phase 1 items "Query Format" and "Priority Sources" are
  preserved.

- [#516](https://github.com/KingInYellows/yellow-plugins/pull/516)
  [`db4547d`](https://github.com/KingInYellows/yellow-plugins/commit/db4547d54d1030f91aa8f2fcb1e897473d1dba23)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  docs(yellow-core): multi-host-fleet skill + userConfig required-vs-startup
  solution doc

  Adds the user-facing reference for replicating yellow-plugins credentials
  across a fleet (workstations, CI, devcontainers, ephemeral sandboxes) without
  per-host userConfig prompt cycles.
  - `plugins/yellow-core/skills/multi-host-fleet/SKILL.md` — canonical env-var
    contract table for every credential-bearing plugin (yellow-research,
    yellow-morph, yellow-semgrep, yellow-composio, yellow-devin), with patterns
    for dotfiles/direnv, GitHub Actions / GitLab CI / devcontainers, and
    tool-agnostic secrets managers (1Password CLI, Vault envconsul, Doppler).
    User-invokable skill: `/multi-host-fleet`.
  - `docs/solutions/build-errors/userconfig-required-fires-at-startup-not-install.md`
    — solution doc explaining why `required: true` on userConfig fields does NOT
    block install (it surfaces at MCP startup, per Claude Code bug #39827) and
    the wrapper-script pattern that should be used instead.

  This closes the "no multi-host story" gap reported by users running plugins on
  multiple hosts. The 3-element fallback wrapper pattern introduced in the
  foundation PR is now discoverable end-to-end.

- [#545](https://github.com/KingInYellows/yellow-plugins/pull/545)
  [`c791a90`](https://github.com/KingInYellows/yellow-plugins/commit/c791a90d975b99a6b120d8b6cb6bafb988af8322)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  feat(yellow-core): add `/setup:claude-web` command

  Adds a new command at `plugins/yellow-core/commands/setup/claude-web.md` that
  prepares a repository for Claude Code Web (`claude.ai/code`). The web sandbox
  has no access to user-scope settings, `claude mcp add` entries, or locally
  installed plugins — everything an agent uses must live in the repository. This
  command audits and scaffolds the project-scope files that make a repo
  cloud-ready.

  The command runs in three tiers:
  - **Tier 1 (auto-write):** appends missing patterns to `.gitattributes`
    (`* text=auto`, `*.sh eol=lf`) and `.gitignore` (`.env`, `.env.*`, `*.pem`,
    `*.key`, `.aws/`, `.ssh/`, `secrets/`, `credentials/`); fixes executable
    bits via `chmod +x` + `git update-index --chmod=+x` on bootstrap scripts
    referenced by hooks.
  - **Tier 2 (AskUserQuestion gate):** scaffolds or merges into
    `.claude/settings.json` (Python-based atomic write mirroring
    `statusline/setup.md`); writes `scripts/install_pkgs.sh` from a detected
    lockfile (pnpm > yarn > npm > uv > pip > cargo > bundler > composer > go)
    with `CLAUDE_CODE_REMOTE=true` gate; writes `.github/workflows/claude.yml`
    using the canonical `anthropics/claude-code-action@v1` shape with
    `@claude`-mention triggers across `issue_comment`,
    `pull_request_review_comment`, and `issues` events.
  - **Tier 3 (warn-only):** flags STDIO MCP servers, oversized `CLAUDE.md`,
    missing lockfiles, and the `permissions.deny`-as-defense-in-depth pattern
    for sensitive paths.

  Re-running on a fully configured repository produces zero writes — idempotency
  is enforced via `grep -qF`-before-append for line additions and append-only
  Python merge for JSON keys. Includes README + CLAUDE.md updates (commands
  count `8 → 9`).

- [#543](https://github.com/KingInYellows/yellow-plugins/pull/543)
  [`2e57e78`](https://github.com/KingInYellows/yellow-plugins/commit/2e57e789d9368c0c40a3fa315a5e17b7ebb1c288)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  feat(yellow-core): staging-reviewer + staging-scorer + staging-promoter agents

  Stack item #2 of plans/background-compounding-triggers.md. Adds the three
  agents that the SessionStart hook's `claude -p` drain dispatches to process
  pending compound-staging entries.

  **Agents (all under plugins/yellow-core/agents/workflow/):**
  - `staging-reviewer` (sonnet) — drain orchestrator. 10 phases: move pending →
    processing, fast content_hash dedup, ruvector availability gate, Haiku
    scoring per entry, guardian classification gate (rejects
    `category="behavioral_instruction"` — D9-L3), injection-marker validation,
    high-priority sanity check, asymmetric semantic dedup (0.82/0.85/0.90 per
    D10), staging-promoter dispatch, cleanup + drain-logs report.
    `disallowedTools: [AskUserQuestion]` because the drain has no human in the
    loop.
  - `staging-scorer` (haiku) — rubric-based salience scorer with hardened prompt
    (D9-L4) and 5 few-shot examples (security fix, workflow convention, trivial
    Q&A skip, behavioral-instruction injection attempt, already-in-MEMORY skip).
    Discrete 0.0-0.95 priority rubric. Structured JSON output (skip OR
    flag_for_review OR score shape). `tools: [Read]` with
    `disallowedTools: [Bash, Write, Edit, Task]` so the scorer can think but not
    act.
  - `staging-promoter` (sonnet) — non-interactive writer. THE load-bearing
    enforcement of D8: `disallowedTools: [AskUserQuestion]` in frontmatter is
    the hard-deny that prevents drain-context confirmation prompts. Writes
    `docs/solutions/<category>/<slug>.md` (full frontmatter with
    `source: compound-staging`) and appends one line to MEMORY.md's
    `## Session Notes` section ONLY (never CORE_RULES, USER_PREFERENCES, or
    KNOWN_PROJECTS — D9-L1). Slug-collision handling (1-9 suffix), category enum
    gate, behavioral_instruction defense-in-depth refusal.

  **Behavior on install (with stack #1 already merged):** SessionStart hook
  dispatches the drain; the drain invokes `staging-reviewer`; the reviewer
  scores → filters → promotes. Pipeline is end-to-end functional without stack
  #3, but lacks:
  - `/compound:review-staged` manual override (item #3 task 5.1)
  - MEMORY.md partition (item #3 tasks 4.1-4.3) — pre-partition MEMORY.md has no
    `## Session Notes` section, so `staging-promoter` creates one at end of file
  - RULE 14 frontmatter lint (item #3 task 6.1) — if someone removes
    `disallowedTools: [AskUserQuestion]` from staging-promoter frontmatter, no
    CI signal until #3 lands; until then, the deny is enforced by Claude Code's
    scheduler at runtime but not at PR-review time

  These gaps are intentional and resolved in stack item #3.

  **No bats tests this PR** — the agents are LLM-driven and tested via manual
  smoke tests (item #3 Phase 8, post-merge). The deterministic bash plumbing is
  fully covered by stack #1's 44 tests.

- [#542](https://github.com/KingInYellows/yellow-plugins/pull/542)
  [`59914bd`](https://github.com/KingInYellows/yellow-plugins/commit/59914bde6e2137b7f910b0faa9ad518ee661d14d)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  feat(yellow-core): Stop + SessionStart hooks for background compounding

  Adds the hook infrastructure for an always-on background compounding pipeline
  (plans/background-compounding-triggers.md, stack item #1).

  **New files:**
  - `lib/compound-staging.sh` — sourceable helper library:
    - `cs_derive_project_slug` / `cs_staging_dir_for_slug` — per-project staging
      directory under `~/.claude/projects/<slug>/compound-staging/`
    - `cs_atomic_jsonl_write` — sibling-tmp + rename atomicity
      (`_lc_atomic_write` pattern, yellow-research precedent)
    - `cs_redact_secrets` — self-contained subset of yellow-ci/lib/redact.sh
      covering password=, token=, api_key=, Bearer, basic-auth URLs, GitHub
      - Docker + npm + JWT tokens, PEM blocks
    - `cs_read_drain_budget` / `cs_update_drain_budget` / `cs_drain_budget_warn`
      — 5h rolling-window observability counter (no hard ceiling under
      subscription auth)
    - `cs_detect_auth_route` — ANTHROPIC_API_KEY → "api" else "subscription"
  - `hooks/scripts/stop.sh` — Stop hook (5s timeout, returns
    `{"continue": true}` in < 500ms). Disowns a capture subshell that tails the
    transcript, redacts secrets, and writes a JSONL entry to
    `compound-staging/pending/<session_id>.jsonl`. Guards: recursion guard via
    `COMPOUND_DRAIN_IN_PROGRESS=1`, `stop_hook_active` re-entrancy guard.
  - `hooks/scripts/_stop-capture-subshell.sh` — runs disowned after the Stop
    hook parent exits. tail -100 + redact + sha256 + atomic JSONL write.
  - `hooks/scripts/session-start.sh` — SessionStart hook (3s timeout) with
    reaper (orphan tmp >1h, stale `.drain-lock` >30min, PII TTL pending >7d,
    crashed processing/ >1h requeued) and drain dispatcher. Thresholds: count >=
    5 OR oldest pending > 48h. Acquires `.drain-lock` via atomic mkdir, spawns
    disowned `claude -p` subshell with `COMPOUND_DRAIN_IN_PROGRESS=1` env var
    inherited.

  **Wired in plugin.json:** inline `hooks` block registering Stop (timeout 5)
  and SessionStart (timeout 3). No `async: true` — disowned-subshell pattern is
  the non-blocking mechanism (D4 in the plan).

  **Test coverage (44 new bats, all 83 in yellow-core suite green):**
  - `tests/compound-staging.bats` (24 tests) — lib helpers: slug derivation,
    atomic write, redaction patterns, 5h budget rollover, auth-route detection,
    idempotent source guard
  - `tests/compound-stop-hook.bats` (8 tests) — recursion guard,
    stop_hook_active guard, capture happy path, secret redaction (password +
    Bearer), content_hash dedup field, <500ms parent latency, capture-subshell
    standalone with missing transcript
  - `tests/compound-session-start-hook.bats` (12 tests) — recursion guard,
    first-run fast-exit, threshold gates (count=5, count=4, age>48h), drain-lock
    honored + stale-lock reaped, PII TTL reap, crashed-processing requeue,
    orphan tmp reap, JSON output contract

  **Stack context:** stack item #1 of 3 (agent/feat/compound-staging-hooks).
  Item #2 adds the staging-reviewer + staging-scorer + staging-promoter agents
  the drain dispatches; item #3 adds the `/compound:review-staged` manual
  override, MEMORY.md partition, RULE 14 lint, and docs.

  **Behavior on install:** without item #2, the SessionStart drain dispatcher
  checks for the staging-reviewer agent before spawning `claude -p` and
  short-circuits when it is absent. No drain session is started; no cost is
  incurred. Pending entries accumulate in `compound-staging/pending/` and are
  reaped under the 7-day PII TTL. The pipeline is operationally inert until item
  #2 lands — this is the intentional shape of an additive stack.

- [#544](https://github.com/KingInYellows/yellow-plugins/pull/544)
  [`eb70ad6`](https://github.com/KingInYellows/yellow-plugins/commit/eb70ad65a06ee9549e5470bd2709013a55dbf8d7)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  feat(yellow-core): /compound:review-staged + RULE 14/14b lint + docs

  Stack item #3 of plans/background-compounding-triggers.md. Completes the
  background-compounding pipeline with the manual-override command, the
  load-bearing lint rules that prevent the load-bearing
  `disallowedTools: [AskUserQuestion]` from being silently removed from
  `staging-promoter`, and the docs that describe the full architecture.

  **New files:**
  - `plugins/yellow-core/commands/compound/review-staged.md` — manual drain
    command. Skips count + age thresholds, includes M3 AskUserQuestion
    confirmation gate showing pending count + sample titles before any bulk
    write, acquires the same `.drain-lock` as the SessionStart hook (refuses if
    a drain is in flight), spawns the same disowned `claude -p` subshell with
    `COMPOUND_DRAIN_IN_PROGRESS=1`.

  **Modified files:**
  - `scripts/validate-agent-authoring.js` — adds RULE 14 and RULE 14b:
    - RULE 14: staging-promoter frontmatter MUST contain
      `disallowedTools: [AskUserQuestion]` (in YAML list or flow style). This is
      the load-bearing scheduler-level hard-deny that prevents drain-context
      confirmation prompts (D8 in the plan). Silent removal would block the
      entire drain pipeline indefinitely; lint turns that into a CI failure.
    - RULE 14b (V1 prose-only): staging-promoter body must reference the
      `## Session Notes` write gate AND state a "Never modify CORE_RULES /
      USER_PREFERENCES / KNOWN_PROJECTS" invariant. This is the V1 enforcement
      of D9-L1 memory partitioning; V2 will add full AST lint of Write/Edit
      invocations.
    - Both rules verified with negative tests: removing the deny from
      frontmatter or the invariant from the body fails the lint with a clear
      error citing the rule.
  - `plugins/yellow-core/CLAUDE.md` — adds a `## Compound Staging` section
    (architecture summary, manual-override pointer, auth-route note) and a
    `## Known Limitations` section (per-worktree staging, PII residue window
    with 7d TTL reaper, async via disowned-subshell only, manual MEMORY.md
    migration, uninstall does not reap staging dirs). Agent catalog count bumped
    18 → 21; commands 9 → 10 (`/worktree:cleanup` was already present); new
    `compound-staging.sh` listed in Shared Libraries.
  - `plugins/yellow-core/README.md` — extends Commands + Workflow Agents tables
    (Workflow 4 → 7) with staging-reviewer, staging-scorer, staging-promoter
    rows.

  **MEMORY.md partition (per-user, not committed):** the auto-memory MEMORY.md
  (at `~/.claude/projects/<slug>/memory/MEMORY.md`, not in the repo) gets a
  canonical 4-section structure (`## CORE_RULES`, `## USER_PREFERENCES`,
  `## KNOWN_PROJECTS`, `## Session Notes`) with a contract preamble. Migration
  is per-user manual work; `staging-promoter` creates `## Session Notes` at
  end-of-file if absent. Two new local memory entries
  (`pattern_staging_promoter_disallowed_tools.md`,
  `pattern_compound_drain_in_progress_env_recursion_guard.md`) capture the
  load-bearing patterns for future sessions.

  **Validation:**
  `pnpm validate:schemas && pnpm validate:agents && pnpm test:unit && pnpm lint && pnpm typecheck && bats plugins/yellow-core/tests/`
  all green (83/83 bats including the 44 from stack #1).

  **Pipeline now end-to-end functional:**

  Stop hook (item #1) captures pending entries. SessionStart hook (item #1)
  dispatches drain claude -p session. Drain invokes staging-reviewer (item #2).
  Reviewer scores via staging-scorer (item #2). Reviewer promotes via
  staging-promoter (item #2). Promoter writes docs/solutions/ + MEMORY.md ##
  Session Notes. RULE 14 lint protects the promoter's disallowedTools
  enforcement. /compound:review-staged offers manual flush ahead of thresholds.

  Phase 8 (manual smoke tests) is the post-merge closure checklist; not part of
  any PR.

### Patch Changes

- [#542](https://github.com/KingInYellows/yellow-plugins/pull/542)
  [`59914bd`](https://github.com/KingInYellows/yellow-plugins/commit/59914bde6e2137b7f910b0faa9ad518ee661d14d)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Review fixes
  for PR #542:
  - session-start.sh: handle symlinked .drain-lock in deadlock recovery
  - session-start.sh: sanitize STAGING_DIR/CWD before fence interpolation in
    drain prompt (strip CR/LF + escape literal close-delimiter)
  - compound-staging.sh: cs_drain_budget_warn takes optional live auth route so
    route switches take effect immediately instead of waiting for the 5h rolling
    window to roll

- [#507](https://github.com/KingInYellows/yellow-plugins/pull/507)
  [`0cae892`](https://github.com/KingInYellows/yellow-plugins/commit/0cae8920e98592d467c86e19372ca8998c05db04)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  docs(skill-descriptions): trim non-load-bearing content from 8 skill
  descriptions while preserving WHAT + WHEN + differentiating clauses.

  Targets 7 yellow-core skills (compound-lifecycle 686→220, ideation 664→202,
  optimize 613→234, debugging 518→225, session-history 516→242,
  agent-native-audit 377→250, agent-native-architecture 314→224) and 1
  yellow-council skill (council-patterns 285→190). Total reduction: 2,186 chars
  (55% across modified skills).

  Rationale: descriptions over ~250 chars are in a documented degradation zone
  where trailing content is invisible to Claude's auto-invocation logic
  (anthropics/claude-code#44780, observed 2026-05-09; community-reported
  behavior, not documented in the official schema). The trim removes enumerated
  trigger phrase lists, body-content repetition, and methodology bleed — content
  that adds no signal at skill-selection time and was actively suppressing
  routing accuracy on the verbose skills. The five-principle enumeration in
  agent-native-architecture, the OFFLINE/DEGRADED/HEALTHY classification in
  mcp-health-probe, and the temporal differentiator in
  memory-recall/remember-pattern were all preserved as load-bearing selection
  signal.

  Updates CONTRIBUTING.md "Skill Description Budget" section to reconcile the
  existing "don't trim for budget" guidance with the new "trim non-load-bearing
  content for selection accuracy" principle. The two are compatible. The
  `user-invokable: false` carve-out clarifies that documentation-bloat trims
  (capability enumerations, body-content repetition) are valid for internal
  skills; budget pressure alone is not.

  See plans/complete/skill-description-audit.md and
  docs/brainstorms/2026-05-09-claude-code-skill-bloat-brainstorm.md for the full
  audit methodology and per-skill before/after analysis.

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

- [#538](https://github.com/KingInYellows/yellow-plugins/pull/538)
  [`253e453`](https://github.com/KingInYellows/yellow-plugins/commit/253e453e4329754d21d2f647dc4180645bd070fb)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  feat(library-context): wire cache reader into Step 1 (closes PR #537's
  chatgpt-codex consumer gap)

  PR #537 (`yellow-research` SessionStart context7 cache pre-warm hook) shipped
  the cache-write side + the `bin/lc-cache-lookup` reader infrastructure, but
  the SKILL.md and best-practices-researcher inlined block — both shipped on PR
  #536 — still instructed agents to call `mcp__context7__resolve-library-id`
  directly. So the pre-warm consumed context7 quota and wrote a cache nothing
  read; net effect was making the anonymous-pool pressure worse, not better.

  This commit closes the loop:
  - `plugins/yellow-research/skills/library-context/SKILL.md` Step 1 rewritten
    as "cache-first" — instructs agents to call
    `bash ${CLAUDE_PLUGIN_ROOT}/bin/lc-cache-lookup <name>` first and skip the
    MCP resolve when output is non-empty. The wrapper exits 0 on every path
    (cache miss, expired, helper absent, jq missing), so empty output is the
    safe fallback signal — never an error.
  - `plugins/yellow-core/agents/research/best-practices-researcher.md`: inlined
    block adds an optional 1.1 pre-step that calls the helper at
    `${CLAUDE_PLUGIN_ROOT}/../yellow-research/bin/lc-cache-lookup` (the
    established cross-plugin path pattern documented in `AGENTS.md` and
    `plugins/yellow-core/CLAUDE.md`). The call is suffixed with
    `2>/dev/null || true` so bash exit 127 (yellow-research not installed) is
    absorbed into the same empty-output branch as a real cache miss. `Bash` is
    added to the agent's `tools:` list since the body now invokes the Bash tool.
    Other safe-chain steps renumber to 1.2-1.4; HTML annotation enumerates the
    five intentional deltas vs the canonical SKILL.md block.
  - `reference.md`: "Cache-compatibility (deferred)" → "Cache (consumer wiring
    landed in this PR; hook in PR #537)" with the full cache schema documented.

  Sentinel preserved (2 occurrences in BPR). With this PR + #537 merged, the
  cache loop is closed: SessionStart pre-warms via HTTP → SKILL.md Step 1 reads
  via `lc-cache-lookup` → runtime context7 quota drops on cache hits.

- [#547](https://github.com/KingInYellows/yellow-plugins/pull/547)
  [`88e70b5`](https://github.com/KingInYellows/yellow-plugins/commit/88e70b543a98cd083a3fe49623e222a9b00bd1c7)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  Compound-staging review follow-ups: concurrency hardening + lint hardening +
  doc clarity.

  **Phase 1 — Concurrency hardening (PR #542 follow-on):**
  - `session-start.sh`: processing/ requeue loop now gated on the absence of an
    active `.drain-lock`. Closes the race where two concurrent SessionStarts
    could both requeue the same crashed entry.
  - `session-start.sh`: parent-side EXIT trap with `LOCK_OWNED_BY_PARENT` flag
    releases `.drain-lock` if the parent exits between `mkdir` and successful
    subshell dispatch. Closes the lock-orphan window (was previously recoverable
    only via the 30-min stale-lock reaper).
  - Two new bats tests:
    `does not requeue processing/ entries when drain lock is held`,
    `parent-side trap releases drain-lock on early-exit before dispatch`.

  **Phase 2 — Brainstorm supersession callouts (PR #540 follow-on):**
  - Per-section SUPERSEDED markers added to `docs/brainstorms/2026-05-18-*.md`
    Architecture block, JSONL Schema section, Decision 3, and Decision 4 so
    readers who scan to a specific section can't act on stale designs.

  **Phase 3 — RULE 14/14b hardening + tests (PR #544 follow-on):**
  - `scripts/validate-agent-authoring.js`: RULE 14 now also enforces
    `disallowedTools: [AskUserQuestion]` on `staging-reviewer.md` (was only
    checking `staging-promoter.md`). Both run non-interactively.
  - RULE 14b: replaced the global-boolean co-location check with paragraph-based
    co-location. Catches the decoy where "Never modify staging entries" appears
    in one paragraph and the protected section names appear in unrelated
    paragraphs elsewhere.
  - RULE 14b: CRLF-tolerant frontmatter strip (matches `extractFrontmatter()`),
    so WSL2-authored files aren't false-negative.
  - RULE 14 character class widened from `[\w:-]+` to `[\w.:-]+` to admit tool
    names with dots.
  - New `tests/integration/validate-agent-authoring-rule14.test.ts` (8 cases):
    pass/fail fixtures for both rules including the decoy false-negative.

  **Phase 4 — Phase 5.1 preview UX clarification (PR #540 + PR #544
  follow-on):**
  - Plan Phase 5.1 description rewritten to explicitly state that the preview
    shows raw `transcript_tail` bytes (not `candidate_text`, which doesn't exist
    until drain time).
  - `/compound:review-staged` Step 3 preview now renders metadata (`session_id`,
    `cwd`, file mtime) alongside the transcript snippet so users can identify
    which session each entry came from even when the transcript preview is
    unintelligible.

  No public-surface changes; all updates are internal hardening, doc clarity,
  and test coverage. Patch bump.

- [#533](https://github.com/KingInYellows/yellow-plugins/pull/533)
  [`c42f470`](https://github.com/KingInYellows/yellow-plugins/commit/c42f470babb5c71ac0c8fe5d1fba98edc7f9ca12)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - refactor: dedup
  yellow-research MCP wrappers and credential-status hook scaffold

  Consolidates two families of copy-pasted shell (debt findings 011/012/013 and
  024/025).
  - **011/012/013** — the three
    `yellow-research/bin/start-{exa,perplexity, tavily}.sh` MCP wrappers carried
    a byte-identical userConfig→env resolution block. Extracted to
    `bin/lib/resolve-mcp-key.sh` (`resolve_mcp_key VAR`); each wrapper is now ~4
    lines plus its distinct `npx` invocation. New `tests/resolve-mcp-key.bats`
    (5 tests).
  - **024/025** — `yellow-research` and `yellow-semgrep`'s
    `hooks/write-credential-status.sh` shared a ~40-line scaffold (version read,
    field classification, status write, `{"continue": true}` exit). Extracted to
    `credential_hook_scaffold` in `yellow-core/lib/credential-status.sh`; both
    hooks are now down to a source-guard plus the plugin-specific field-spec
    list. New `credential_hook_scaffold` tests in `credential-status.bats` (4
    tests).

  Both hooks still emit `{"continue": true}` on every path. Gates:
  `validate:plugins`, Bats (resolver 5, credential-status 16), shellcheck — all
  green.

## 1.17.0

### Minor Changes

- [#514](https://github.com/KingInYellows/yellow-plugins/pull/514)
  [`956cf82`](https://github.com/KingInYellows/yellow-plugins/commit/956cf82fdfa32b78a396b7f687be35b9b99f789f)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  feat(yellow-core): credential-status-aware /setup:all classification

  Closes the dashboard's three biggest false-positive paths reported by users
  running plugins on multiple hosts:
  1. **yellow-research PARTIAL despite working MCPs.** The dashboard previously
     only probed shell env vars (`EXA_API_KEY` etc) and missed keys stored in
     the system keychain via userConfig. Now reads `credential-status.json`
     (emitted by the SessionStart hook from the yellow-research PR earlier in
     this stack) as the authoritative source.
  2. **yellow-composio NEEDS SETUP cascade.** Updated classification reflects
     the v1.3.0 stdio architecture: the bundled MCP only registers when the
     wrapper's credential resolution succeeds, so an empty URL no longer breaks
     `claude doctor` for other MCPs. Dashboard now distinguishes "credentials
     absent" from "credentials present but MCP not yet visible" (Claude Code
     restart needed).
  3. **yellow-browser-test NEEDS SETUP on every non-web-app repo.** Adds a
     project-type heuristic: if NO web-app signals are present (no React/
     Vue/Next/Django/Rails/Axum framework deps, no Vercel/Fly/Render config, no
     docker-compose HTTP port mapping) AND no
     `.claude/yellow-browser-test.local.md`, omit the plugin from the dashboard
     entirely. When web-app signals ARE present but the config file is missing,
     emit a RECOMMENDED hint instead of a NEEDS SETUP error.

  Also extends `app-discoverer` agent (yellow-browser-test) with non-Node
  language detection (Gemfile/Rails, requirements.txt/Django/Flask/FastAPI,
  go.mod/Gin/Echo, Cargo.toml/Axum/Actix) and PaaS config detection (fly.toml,
  render.yaml, vercel.json, netlify.toml).

  New Step 1.6 reads each credential-bearing plugin's status file. Falls back to
  legacy shell-env-only probes when status files are absent (e.g., on first
  install before any SessionStart has fired).

## 1.16.0

### Minor Changes

- [`ccdccce`](https://github.com/KingInYellows/yellow-plugins/commit/ccdccce27ed21226d700dd411a507eac7eec9af4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  feat(yellow-core): credential-status protocol foundation

  Adds the credential-status JSON protocol that lets `/setup:all` classify
  plugins as READY/PARTIAL/NEEDS SETUP without probing the system keychain.
  - `plugins/yellow-core/lib/credential-status.sh` — reusable Bash helper
    exposing `write_credential_status(plugin, version, fields_json)`. Source
    from any SessionStart hook in a credential-bearing plugin.
  - `docs/plugin-credential-status-protocol.md` — schema spec, lifecycle,
    reader/writer contracts, and known Claude Code bugs (#41156 protected-dir
    prompt, #51398 Cowork Desktop session-scoped data dir).
  - `AGENTS.md` — new authoring rules for credential-bearing MCP servers
    covering the 3-element fallback pattern and the status-file protocol.

  This is the foundation PR for the plugin-install-resilience stack. Subsequent
  PRs (yellow-semgrep, yellow-composio, yellow-research, /setup:all dashboard)
  consume this helper to emit/read status files.

## 1.15.5

### Patch Changes

- [`d1cafe3`](https://github.com/KingInYellows/yellow-plugins/commit/d1cafe306a1012ea611b1688302f09a1533ddc9c)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Consolidate
  plan directories: move 16 archived plans from `docs/plans/` to
  `plans/complete/`, removing the duplicate top-level location. The workflow
  tooling (`/workflows:plan`, `/workflows:work`, `/workflows:review`) all expect
  plans at `plans/<name>.md` and archive completed plans to `plans/complete/`;
  `docs/plans/` was a frozen pre-convention archive.

  Also updates active plugin references that pointed at the old path:
  - `yellow-core` `agents/review/security-lens.md` example path
  - `yellow-review` `agents/review/project-standards-reviewer.md` and
    `commands/review/review-pr.md` protected-artifact path lists

- [`bc32211`](https://github.com/KingInYellows/yellow-plugins/commit/bc322111486b01d4ccd4bdd07bf35e912f7f745d)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - feat(agents):
  close model/effort coverage gaps for 9 agents (M-A-05)

  Closes the three coverage gaps identified during M-A-01..M-A-04 review (PRs
  #467/469/470/471/477) that fell outside the original five-PR rollout scope.

  **6 agents downgraded `inherit` → `sonnet`** (no `effort:` — caller-flexible):
  - `yellow-core/agents/research/best-practices-researcher.md`
  - `yellow-core/agents/research/git-history-analyzer.md` (note: no
    `subagent_type` callers in commands or skills today; tier change is for
    consistency and future direct invocations)
  - `yellow-core/agents/research/repo-research-analyst.md`
  - `yellow-docs/agents/analysis/doc-auditor.md`
  - `yellow-docs/agents/generation/diagram-architect.md`
  - `yellow-docs/agents/generation/doc-generator.md`

  **3 yellow-review agents retain `model: opus` and gain explicit `effort:`**:
  - `agent-cli-readiness-reviewer` — `effort: high` (7-principle structured
    rubric, multi-axis but bounded)
  - `agent-native-reviewer` — `effort: high` (parity-matrix reasoning,
    structured)
  - `adversarial-reviewer` — `effort: xhigh` (constructs novel failure
    scenarios; no rubric ceiling — additional CoT directly expands the
    failure-mode search space rather than re-applying the same axes)

  **Establishes `xhigh` vs `high` vs `max` convention.** This PR is the first
  use of `xhigh` in the repo; `max` remains unused (community sources indicate
  it may be Opus 4.6-exclusive and return API errors on other model versions —
  avoid in agents that ship across Opus versions). The decision rule is now
  documented in
  `docs/solutions/code-quality/subagent-frontmatter-field-catalog.md` as part of
  this PR.

  Once PR #477 (V3/V4 model/effort validation rules) lands, all 9 agents will be
  inapplicable to those rules: none are in `agents/scanners/` or `agents/ci/`
  (V3 inert), and none of their `name:` fields match the
  synthesizer/orchestrator/conductor/aggregator/compounder pattern (V4 inert).
  No allowlist updates will be required when PR #477 merges.

## 1.15.4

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

- [`6367eae`](https://github.com/KingInYellows/yellow-plugins/commit/6367eae6811d1f5c3a0615f3a46730fd358299ab)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Tier
  yellow-core review/workflow personas + 2 yellow-docs reviewers to explicit
  `model:` frontmatter (Phase 3b of M-A-01).

  **yellow-core (8 files)** — single-axis review and structured analysis; Sonnet
  is the quality ceiling:
  - Review personas: code-simplicity-reviewer, pattern-recognition-specialist,
    test-coverage-analyst, polyglot-reviewer, security-lens, security-reviewer,
    performance-reviewer
  - Workflow: spec-flow-analyzer (UX flow analysis with defined axes)

  `security-sentinel`, `performance-oracle`, and `architecture-strategist` stay
  on `opus` (no change) — primary discovery agents and architectural judgment.

  **yellow-docs (2 files)**:
  - `feasibility-reviewer`: `model: sonnet` — structured feasibility assessment
    matching the sibling pattern (design-lens, scope-guardian,
    security-lens-reviewer, coherence-reviewer are all already explicitly
    tiered)
  - `adversarial-document-reviewer`: `model: sonnet` + `effort: high` — applies
    a structured challenge protocol; the adversarial angle benefits from
    extended chain-of-thought, but the protocol is structured enough that Sonnet
    is the appropriate ceiling

  **Already-correct (no edit) yellow-docs siblings** confirmed via grep:
  `design-lens-reviewer`, `scope-guardian-reviewer`, `security-lens-reviewer`
  all carry `model: sonnet` already — closes the documentation gap surfaced
  during planning.

  Per docs/research/model-selection-token-context-optimization.md.

## 1.15.3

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

## 1.15.2

### Patch Changes

- [`e18b65f`](https://github.com/KingInYellows/yellow-plugins/commit/e18b65ff1193429ffd7e263a9f09ac820f8599fe)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add `$schema`
  pointer to `https://json.schemastore.org/claude-code-plugin-manifest.json` in
  `plugin.json`. Single-plugin probe — IDE/editor JSON Schema autocomplete
  should now work, and Claude Code's plugin loader should silently ignore the
  field per official docs ("Claude Code ignores this field at load time"). If
  the remote validator unexpectedly rejects this key on install (similar to the
  recent `userConfig.pattern` rejection), this single bump can be reverted
  without affecting any other plugin.

  Gates the broader 17-plugin rollout in a follow-up PR.

## 1.15.1

### Patch Changes

- [`40f6767`](https://github.com/KingInYellows/yellow-plugins/commit/40f67673bca785741114c05aba73b8445e20ce72)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Apply
  mechanical audit followups (2026-05-07 audit):
  - **C-02 (yellow-core):** update three legacy 2-segment `subagent_type:`
    references in `commands/workflows/plan.md` lines 90/98/132 to the 3-segment
    runtime form (`yellow-core:research:repo-research-analyst`,
    `yellow-core:research:best-practices-researcher`,
    `yellow-core:workflow:spec-flow-analyzer`). Clears three INFO warnings from
    `pnpm validate:agents`.
  - **M-02 (yellow-morph):** mark `hooks/scripts/prewarm-morph.sh` as
    executable. The hook already worked because `bash script.sh` was the
    invocation form, but the missing `+x` bit raised a WARNING in
    `pnpm validate:schemas`.
  - **C-01 (gt-workflow):** document the un-namespaced command convention
    exception in `CLAUDE.md`. The seven gt-workflow commands ship without the
    `namespace:verb` prefix intentionally — they predate the namespacing
    convention. No behavior change; documentation only.

  Companion to PR #436 (X-02 validator fix) and the broader audit followups plan
  at `plans/audit-followups-2026-05-07.md`.

- [`902a9ce`](https://github.com/KingInYellows/yellow-plugins/commit/902a9cee8bf9b61807e91e5bcb49c91ba0d7c4d0)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - A-01 (audit
  2026-05-07): pin `model: opus` on five deep-analysis review personas that
  previously inherited the parent's model. Establishes deterministic quality on
  the most analytically demanding agents in the review surface, completing the
  existing pinning convention (`architecture-strategist`, `research-conductor`
  are already pinned to opus).

  **yellow-core:**
  - `agents/review/security-sentinel.md`: `model: inherit` → `model: opus`
  - `agents/review/performance-oracle.md`: `model: inherit` → `model: opus`

  **yellow-review:**
  - `agents/review/adversarial-reviewer.md`: `model: inherit` → `model: opus`
  - `agents/review/agent-cli-readiness-reviewer.md`: `model: inherit` →
    `model: opus`
  - `agents/review/agent-native-reviewer.md`: `model: inherit` → `model: opus`

  Identifier `opus` (bare string) matches existing precedent in
  `plugins/yellow-core/agents/review/architecture-strategist.md`.

  **A-02 Phase 1 (audit pass):** the brainstorm proposed restricting `tools:` on
  eight read-only research agents but per-body verification (deepen-plan
  codebase research) shows all 8 already have correct narrowed scope — no edits
  needed:

  | Agent                       | Status                                                                                                                      |
  | --------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
  | `learnings-researcher`      | already `[Read, Grep, Glob]`                                                                                                |
  | `repo-research-analyst`     | `[Read, Grep, Glob, Bash]` — Bash needed                                                                                    |
  | `best-practices-researcher` | `[WebSearch, WebFetch, Read, Glob, Grep]` — keep                                                                            |
  | `git-history-analyzer`      | `[Bash, Read, Grep, Glob]` — Bash needed                                                                                    |
  | `spec-flow-analyzer`        | `[Read, Grep, Glob, Bash]` — Bash needed                                                                                    |
  | `code-researcher`           | broad toolset by design (Read, Grep, Glob, Bash, ToolSearch + 11 MCP tools) — keep; restricting would break inline research |
  | `codex-analyst`             | `[Bash, Read, Grep, Glob]` — Bash needed                                                                                    |
  | `linear-explorer`           | `[Bash, ToolSearch, 5× MCP]` — verified                                                                                     |

  Audit confirms least-privilege precedent is already in place for these eight
  agents. No `Edit`/`Write` inheritance found.

## 1.15.0

### Minor Changes

- [`f2be88c`](https://github.com/KingInYellows/yellow-plugins/commit/f2be88cc023f3ced07ad2c824c3ace3182c1d5d8)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! -
  **yellow-review:** add three new conditional reviewer personas for the
  agent-authoring surface.
  - `cli-readiness-reviewer` — flags CLI commands that hurt autonomous-agent
    invocation (interactive prompts without bypass, missing structured output,
    vague errors, unsafe retries on mutating commands, ANSI/spinners in pipes,
    unbounded list output).
  - `agent-cli-readiness-reviewer` — adapted from upstream compound-engineering
    v3.3.2 (locked SHA e5b397c9d1883354f03e338dd00f98be3da39f9f). Deeper
    7-principle Blocker/Friction/Optimization rubric: non-interactive defaults,
    structured output, actionable errors, safe retries, bounded output,
    composability, discoverability. Suited for design-doc audits and full-CLI
    evaluations.
  - `agent-native-reviewer` — adapted from upstream compound-engineering. Action
    parity, context parity, shared workspace, primitives over workflows, dynamic
    context injection. Anti-pattern catalog (Orphan Feature, Context Starvation,
    Sandbox Isolation, Silent Action, Capability Hiding, Workflow Tool, Decision
    Input).

  All three agents are read-only (`tools: [Read, Grep, Glob]`), 3-segment
  `subagent_type` compliant, and wired into `commands/review/review-pr.md`'s
  conditional dispatch table on the same plugin-authoring globs as
  `plugin-contract-reviewer` (concerns are disjoint — plugin-contract-reviewer
  flags renames-breaking-callers; the three new reviewers flag
  structurally-correct-new-files). `commands/review/review-all.md` needs no edit
  (delegates dispatch to `review-pr.md` by reference).

  **yellow-core:** add two new internal skills that codify the agent-native
  review's domain knowledge:
  - `agent-native-architecture` — canonical reference for the five agent-native
    architecture principles. Applied by
    `yellow-review:review:agent-native-reviewer`.
  - `agent-native-audit` — step-by-step audit checklist. Capability mapping,
    noun test, anti-pattern catalog. Used for both PR-incremental reviews and
    full codebase audits.

  Both skills are `user-invokable: false` (internal references).

## 1.14.2

### Patch Changes

- [`62d5d88`](https://github.com/KingInYellows/yellow-plugins/commit/62d5d889802144c6c73e21d0bcd04b9b316b246e)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  yellow-mempalace plugin wrapping MemPalace MCP server for structured long-term
  memory with temporal knowledge graph. Patch yellow-core to add mempalace to
  setup:all dashboard, classification, and delegated commands.

## 1.14.1

### Patch Changes

- [`e040554`](https://github.com/KingInYellows/yellow-plugins/commit/e0405546065b9980f2e6b419007540e0541d5df5)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - # Documentation
  Sync

  Doc sync against PR #260 review findings — refresh stale references and add
  Subagent Failure Convention scope clarification.

  `plugins/yellow-core/skills/security-fencing/SKILL.md`:
  - **Refresh consumer count** from "25 agents" (stale) to **34** (current
    enumeration as of this commit). The 7 Wave-2 yellow-review personas
    (correctness-reviewer, maintainability-reviewer,
    project-compliance-reviewer, project-standards-reviewer,
    reliability-reviewer, adversarial-reviewer, plugin-contract-reviewer) added
    since the original count plus 3 yellow-core additions (security-lens,
    security-reviewer, performance-reviewer) — 10 net additions — minus 1 for
    the `code-reviewer.md` Wave-2 deprecation stub now excluded from the count,
    account for the **9-file delta**.
  - **Add machine-verifiable count one-liner**
    (`rg -l 'CRITICAL SECURITY RULES' plugins/ --type md | grep -v 'security-fencing/SKILL.md' | grep -v 'CLAUDE.md' | wc -l`)
    so future drift is self-correcting. The hand-maintained list now carries
    per-directory counts that sum to the verifiable total. Flagged by
    comment-analyzer (P2).
  - **Note `code-reviewer.md` deprecation stub** in the yellow-review/
    agents/review/ entry — the file is the Wave-2 rename stub and does not
    contain the canonical block, so it is excluded from the count by design.
    Pointer to `project-compliance-reviewer` migration.

  `plugins/yellow-core/skills/create-agent-skills/SKILL.md`:
  - **Add §Subagent Failure Convention "When the convention applies" scope
    clarification** (NEW subsection at top of the section). The convention is
    for prose-emitting orchestrators (`/workflows:work` Phase 3).
    Compact-return-JSON orchestrators (`/review:pr` Step 5) do not need it —
    structured returns already give the orchestrator a deterministic failure
    signal independent of TaskOutput. This closes the cross-reviewer-flagged gap
    on review-pr.md (4 reviewers on PR #260 flagged the missing convention; the
    gap is intentional architectural divergence and now has a documented scope
    rationale to prevent re-flagging in future reviews).

  `plugins/yellow-review/commands/review/review-pr.md` Step 5:
  - **Add architectural-choice comment block** at the top of Step 5 explaining
    why this orchestrator uses TaskOutput-only collection. Forward-references
    the SKILL.md scope clarification. Makes the intentional design decision
    discoverable in the file that gets reviewed.

  `plugins/yellow-core/skills/create-agent-skills/references/ quick-reference.md`:
  - **Fix `yellow-browser-test` reference** at line 79. The original reference
    cited fields (`devServer.command`, `auth.credentials`) and env vars
    (`$BROWSER_TEST_EMAIL`, `$BROWSER_TEST_PASSWORD`) that don't exist in that
    plugin (it uses `.claude/browser-test-auth.json`, not the `.local.md`
    pattern). Replaced with a pointer to the `yellow-core:local-config` skill
    which documents the cross-plugin schema generically. Flagged by
    comment-analyzer (P2).

  No code changes — all edits are markdown documentation.

  `pnpm validate:plugins` and `pnpm test:integration` green. The pre-existing
  `pnpm validate:agents` failure on session-historian.md is out of scope
  (predates PR #260).

- [`22b5e56`](https://github.com/KingInYellows/yellow-plugins/commit/22b5e5670bcfdf6f8ce3824e786281cf2d502c88)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - # RUN_DIR
  Hardening

  Harden the RUN_DIR / result-file convention introduced in PR #260 against the
  bash-block subshell isolation anti-pattern (per
  `docs/solutions/code-quality/bash-block-subshell-isolation-in-command-files.md`)
  and add atomic-write semantics + cleanup.

  `plugins/yellow-core/commands/workflows/work.md` Phase 3:
  - **Shell-variable isolation fix.** The previous step 3a captured
    `RUN_DIR=$(mktemp …)` in one Bash call and referenced `$RUN_DIR` in later
    Task input prompts as if the variable persisted. Bash variables do not
    survive across separate Bash tool calls — each call is a fresh subprocess.
    Step 3a now instructs the orchestrator to capture the printed path and
    substitute the **literal value** into Task input prompts (not the variable
    name `$RUN_DIR`). Flagged by adversarial (P1) and matches the documented
    anti-pattern in
    `docs/solutions/code-quality/bash-block-subshell-isolation-in-command-files.md`.
  - **Empty-RUN_DIR error path.** If `mktemp -d` fails (disk full, permission
    denied) the captured path is empty. Step 3a now requires reporting the
    failure and skipping parallel review rather than spawning agents with an
    empty `run_dir`. Flagged by correctness + silent-failure-hunter (P3).
  - **Cleanup step.** New step after collection:
    `rm -rf "<literal mktemp path>"`. Result files may contain diff excerpts
    including secrets; retention in `/tmp` is a data-residue risk on multi-user
    or long-lived machines. Skip-cleanup is allowed only with explicit
    user-visible documentation. Flagged by adversarial (P2).

  `plugins/yellow-core/skills/create-agent-skills/SKILL.md` §Subagent Failure
  Convention:
  - **Atomic write `.tmp` → `mv` to `.json`.** Agents now MUST write to a `.tmp`
    file first then `mv` to `.json` (POSIX rename atomicity). The orchestrator
    globs only `*.json`, never `*.tmp` — partial writes are invisible. Lock
    files remain unnecessary because each agent owns a unique filename. Pattern
    validated against community conventions (barkain
    claude-code-workflow-orchestration).
  - **Orchestrator example refresh.** Re-frames the `mktemp` capture so the
    variable-substitution requirement is explicit at the canonical source,
    alongside the empty-path error advice and the data-residue cleanup
    rationale.

  No code changes — all updates are prose-instruction edits to two authoring
  docs. The downstream effect is that `/workflows:work` Phase 3 becomes
  correctness-readable (an LLM following the steps top-to-bottom no longer
  carries a phantom `$RUN_DIR` shell variable across Bash calls) and
  parallel-orchestrator authors get the atomic-write convention documented at
  the canonical source.

- [`be0fa07`](https://github.com/KingInYellows/yellow-plugins/commit/be0fa07a7323f5848875ba05b36c545797297c9e)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - # Schema
  Tightening

  Tighten `schemas/plugin.schema.json` against PR #260 review findings; add
  `semverRange` AJV custom keyword; rebuild
  `examples/plugin-extended.example.json` to satisfy the tightened schema; add
  fixture-based test (`tests/integration/example-files-schema.test.ts`) that
  AJV-validates every plugin example against the schema after every schema edit
  (closes the silent-orphan gap on the example file).

  Schema changes:
  - **`pathPathsOrInline`** — array-element bare `{type:object}` and the
    bare-object branch both now require `minProperties: 1`. Adds `$comment`
    documenting that the multi-purpose def serves mcpServers/hooks/lspServers —
    deeper shape ownership lives in Claude Code's runtime validator. Flagged by
    adversarial (P1).
  - **`userConfig`** — extracts a new `userConfigEntry` `$def` with
    `additionalProperties: false` (rejects typos like `sensitiv` that would
    silently disable keychain protection) and nested `if/then/else` enforcing
    type-conditional `default` (string type → string default, number type →
    number default, boolean type → boolean default). Uses nested if/then/else
    NOT `oneOf` per AJV docs (the documented "default breaks oneOf" hazard).
    `channels[].userConfig` now references the same `$def` so per-channel
    overrides receive the same validation. Flagged by adversarial +
    silent-failure-hunter + polyglot (P2, multi-reviewer agreement).
  - **`monitors`** — relax inline-array element `additionalProperties: false` →
    `true`. Same anti-pattern that caused historic `repository` object-form
    rejection grief; closes off forward-compat for fields Claude Code may add.
    Required-field checks remain. Flagged by architecture (P2).
  - **`dependencies[].version`** — adds `pattern: ^[~^>=<*xXvV0-9]` lightweight
    structural gate + new `semverRange: true` AJV custom keyword that calls
    `semver.validRange()` for full semantic check. Two-layer approach per
    industry convention (npm CLI uses the same shape: pattern for type, library
    for semantic). Flagged by architecture + polyglot (P2 cross-reviewer
    agreement).
  - **`outputStyles`** description — wording aligned with RULE 5b enforcement
    ("directories containing .md files", not "files/ directories"). Flagged by
    correctness (P3).
  - **`channels[].server`** description clarifies cross-field constraint is not
    enforced by schema — runtime owns referential integrity. Flagged by
    architecture (P3).

  Implementation:
  - New file `packages/infrastructure/src/validation/keywords/semverRange.ts`
    exports `semverRangeKeyword` for AJV registration. Type-string keyword with
    boolean schema; delegates to `semver.validRange()`. Tested in
    `example-files-schema.test.ts` with 10 cases covering accepted ranges
    (`^1.0.0`, `~2.1.0`, `>=3.0.0`, `1.2.3`, `v1.2.3`, `=1.2.3`, `*`) and
    rejected non-semver (`banana`, `1.banana.0`, empty).
  - `AjvValidatorFactory` constructor now registers the keyword before any
    schema compilation so all loaded schemas can use `semverRange: true`.
  - GitHub schema-validation workflows now load `scripts/ajv-custom-keywords.js`
    so `ajv-cli --strict=true` recognizes `semverRange` for plugin manifests and
    plugin examples.
  - `examples/plugin-extended.example.json` `hooks` field replaced from
    `"./hooks/hooks.json"` (the validator's documented anti-pattern) with
    inline-object form demonstrating the preferred PreToolUse pattern.

  CI test coverage:

  `tests/integration/example-files-schema.test.ts` AJV-validates every
  `examples/plugin*.json` against the tightened plugin schema. The custom
  keyword surface is exercised in isolation against an in-memory test schema.
  `examples/marketplace.example.json` is intentionally skipped (pre-existing
  drift between the upstream fixture and this repo's local marketplace schema,
  out of scope for this PR).

  **Behavior change for downstream consumers:** plugins that ship `userConfig`
  entries with unknown fields (e.g., typo `sensitiv: true` instead of
  `sensitive: true`) will now fail validation. This is intentional hardening —
  the typo previously caused silent plaintext-credential exposure. No in-repo
  plugin uses `userConfig` in its `plugin.json` manifest (verified by repo
  research) so in-repo blast radius is zero.

- [`3eeefe7`](https://github.com/KingInYellows/yellow-plugins/commit/3eeefe78a218e1b4c5f702d190b5c06be5c8af3e)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - # Validator
  Hardening

  Harden `scripts/validate-plugin.js` and add the first integration test suite
  for the validator (`tests/integration/validate-plugin.test.ts`):
  - Fix array-form `hooks` path-validation bypass: array entries that are string
    paths now receive the same path-existence + plugin-dir containment checks as
    the string-form `hooks` field. Inline event-keyed objects mixed inside the
    array form flow through `collectInlineHooks` and now get RULES 6/7/8 (script
    existence, hooks.json drift, shebang / decision-output / `set -e` content
    checks) — previously skipped because the inline-object loop short-circuited
    on `!Array.isArray(manifest.hooks)`.
  - Add path-existence + plugin-dir-containment check for the string-form
    `hooks` (was previously only checked for the documented anti-pattern).
  - Add `SessionStart` to the `DECISION_PROTOCOL_EVENTS` Set — `SessionStart`
    hooks must emit a decision response per documented project memory (PR #72
    incident: missing JSON output blocks session startup).
  - Enforce `outputStyles` directory-only via a new `directoryOnly` parameter on
    `validatePathOrPathsDir`: a `.md` file path is rejected for `outputStyles`
    even though Anthropic's `relativePath` schema allows single-file paths for
    `commands`/`agents`/`skills`. (Schema description alignment lands in PR-B.)
  - Refactor: extract `addError(errors, msg)` helper to eliminate the pervasive
    `errors.push + logError` drift (RULE 1 / RULE 3 messages had silently
    drifted between the two paths) and
    `validateHookScriptPath(scriptPath, eventName, pluginDir, errors)` helper
    that centralizes per-script-path RULE 6 + RULE 8 checks (existence,
    readability, executable mode, shebang, decision output, `set -e`). RULE 6
    and RULE 8 now share a single iteration pass over the inline hooks instead
    of two duplicate loops.
  - Hoist `VALID_HOOK_EVENTS` and `DECISION_PROTOCOL_EVENTS` from in-function
    declarations to module-scope `Set`s — `.has()` is O(1) vs `.includes()`
    linear scan, and the membership tests are now reused across all rules
    instead of re-allocated per `validatePlugin` call.

  **Behavior change for downstream consumers:** plugins that ship array-form
  `hooks` with raw script paths will previously have passed validation silently.
  After this change those plugins receive the standard path-existence +
  containment check. Plugins shipping inline event-keyed objects inside an array
  form now also get RULES 6/7/8. Plugins shipping `outputStyles` as a `.md` file
  path will newly fail validation (must be a directory). No in-repo plugin uses
  any of these patterns, so in-repo blast radius is zero.

## 1.14.0

### Minor Changes

- [`ba259ed`](https://github.com/KingInYellows/yellow-plugins/commit/ba259edfd22a8b80442b356e109ee6d1fd65c448)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - # Agent
  Archetypes And Subagent Failure Convention

  Document agent archetypes and subagent failure convention

  Extends `plugins/yellow-core/skills/create-agent-skills/SKILL.md` with two new
  sections:
  1. **Agent Archetypes** — a table mapping frontmatter fields to archetype
     (Reviewer / Scanner / Orchestrator / Research / Analyst) so authors can see
     at a glance which fields are required for which agent type. Flags the
     common `memory: true` mistake (correct form is a scope string).
  2. **Subagent Failure Convention (Output-File Pattern)** — documents the
     community-adopted workaround for unreliable Task tool return values (GitHub
     Issues #24181, #25818): orchestrators create a per-run temp directory via
     `mktemp -d -t <prefix>-XXXXXXXX`, spawned agents write a structured JSON
     result file to `$RUN_DIR/agent-result-<agent>.json`, and orchestrators read
     the file rather than relying on stdout parsing.

  Wires the convention into the review-pr.md (Step 5 Pass 1) and work.md (Phase
  3 step 4) orchestrators so multi-agent sessions can distinguish
  partial-success from complete failure and surface failed agents in the
  user-visible summary.

## 1.13.0

### Minor Changes

- [`1b5b383`](https://github.com/KingInYellows/yellow-plugins/commit/1b5b38362e1451633f490895d603232a3c80cd58)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - git-worktree:
  inject `.ruvector/` symlink into new worktrees so the ruvector MCP server and
  hook scripts reach the project's shared DB instead of silently no-op'ing on a
  missing directory. Adds three new helpers to `worktree-manager.sh`
  (`get_main_repo_root`, `link_ruvector_db`, `cleanup_ruvector_link`), wires
  them into `create` / `copy-env` / `cleanup`, mirrors the cleanup logic in
  `/yellow-core:worktree:cleanup`, and ships bats coverage. Also adds a new
  `plugin-shell-tests` CI job that runs the new yellow-core suite as a required
  check and existing plugin bats suites as advisory.

## 1.12.0

### Minor Changes

- [`01cc4c0`](https://github.com/KingInYellows/yellow-plugins/commit/01cc4c0246115a5bd3a60d26b956eed90626456b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Document agent
  archetypes and subagent failure convention

  Extends `plugins/yellow-core/skills/create-agent-skills/SKILL.md` with two new
  sections:
  1. **Agent Archetypes** — a table mapping frontmatter fields to archetype
     (Reviewer / Scanner / Orchestrator / Research / Analyst) so authors can see
     at a glance which fields are required for which agent type. Flags the
     common `memory: true` mistake (correct form is a scope string).
  2. **Subagent Failure Convention (Output-File Pattern)** — documents the
     community-adopted workaround for unreliable Task tool return values (GitHub
     Issues #24181, #25818): orchestrators create a per-run directory via
     `RUN_DIR=$(mktemp -d -t run-XXXXXXXX)` and pass it to each spawned agent,
     which writes a structured JSON result to
     `$RUN_DIR/agent-result-<agent>.json`. Orchestrators read the file rather
     than relying on stdout parsing. (`CLAUDE_PLUGIN_DATA` is not a documented
     Claude Code runtime variable and must not be used for this pattern.)

  Wires the convention into the review-pr.md (Step 5 Pass 1) and work.md (Phase
  3 step 4) orchestrators so multi-agent sessions can distinguish
  partial-success from complete failure and surface failed agents in the
  user-visible summary.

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

## 1.11.0

### Minor Changes

- [#259](https://github.com/KingInYellows/yellow-plugins/pull/259)
  [`160f021`](https://github.com/KingInYellows/yellow-plugins/commit/160f02182e5e37d66658fcd1d567893bf3026e0e)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Roll out
  userConfig-based credential storage across five plugins, replacing or
  augmenting shell environment variable lookups with Claude Code userConfig.
  - **yellow-semgrep** (BREAKING): `SEMGREP_APP_TOKEN` is now read from
    `userConfig.semgrep_app_token` instead of the shell environment variable.
    Users who supplied the token only via `SEMGREP_APP_TOKEN` in their shell
    profile must re-enter it via the userConfig prompt (run `/semgrep:setup`);
    the shell env path no longer feeds the MCP server at startup.
  - **yellow-research** (BREAKING): All three API keys (`PERPLEXITY_API_KEY`,
    `TAVILY_API_KEY`, `EXA_API_KEY`) are migrated to userConfig. Existing users
    who relied solely on shell env vars must answer the userConfig prompt to
    continue using the plugin; run `/research:setup` to re-enter credentials.
  - **yellow-devin** (additive): HTTP-MCP userConfig declaration added for
    `devin_service_user_token` and `devin_org_id`. The shell env fallback
    (`DEVIN_SERVICE_USER_TOKEN`, `DEVIN_ORG_ID`) continues to work; no action
    required for current users.
  - **yellow-core** (additive): New `mcp-health-probe` skill defining a
    canonical three-state MCP health classification (OFFLINE / DEGRADED /
    HEALTHY) for `/<plugin>:status` commands. The existing
    `mcp-integration-patterns` skill is split into three focused sub-skills for
    narrower auto-invocation: `memory-recall-pattern`,
    `memory-remember-pattern`, and `morph-discovery-pattern`. The umbrella
    `mcp-integration-patterns` skill is retained until consumers migrate. The
    `/setup:all` env-variable dashboard gains a `check_key()` helper that
    reports shell env vs userConfig state per credential.

- [`d79f9f7`](https://github.com/KingInYellows/yellow-plugins/commit/d79f9f7a9e2098759c8f054f9f98ee699cdb1bf5)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add canonical
  security-fencing skill as source of truth for agent prompt-injection hardening

  Introduces `plugins/yellow-core/skills/security-fencing/SKILL.md` as the
  authoritative copy of the CRITICAL SECURITY RULES + content-fencing block used
  by 25 agents across yellow-core, yellow-review, yellow-debt, yellow-ci, and
  yellow-browser-test.

  The skill is marked `user-invokable: false` (following repo convention) and is
  intended as documentation/template, not runtime-injected via agent `skills:`
  frontmatter. Rationale: research (GitHub Issue #21891) confirms Claude Code
  does not deduplicate skill content across parallel subagent spawns, so
  migrating 25 consumers would not deliver token savings at runtime for this
  ~180–220-token block.

  Future migration is explicitly deferred pending (a) empirical verification of
  skill-injection behavior at scale and (b) a drift-detection lint rule. Until
  then, the skill serves as the single source of truth — update here first, then
  propagate to inline copies.

### Patch Changes

- [`2872425`](https://github.com/KingInYellows/yellow-plugins/commit/287242561d9c3f1d68c76bb9a8609607043e4ff4)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Security
  hardening follow-ups to PR #257:
  - yellow-review/commands/review/review-pr.md: pr-context fence now requires
    literal-delimiter substitution (`[ESCAPED] begin/end pr-context`) BEFORE XML
    metacharacter escaping. Prevents fence-breakout when a PR diff contains the
    closing delimiter on its own line (PR #254 pattern).
  - yellow-review/commands/review/resolve-pr.md: cluster-comments fence requires
    the same literal-delimiter substitution for `--- pr context begin/end`,
    `--- cluster comments begin/end`, and `--- next thread ---`. Prevents
    fence-breakout from raw GitHub thread text.
  - yellow-core/skills/security-fencing/SKILL.md: new "Orchestrator-level fence
    sanitization" section documents the canonical 2-step sanitization
    (literal-delimiter substitution → XML escape) for any command that
    interpolates untrusted external content into a fenced region.
  - scripts/validate-plugin.js: validatePathFile and validatePathOrPathsDir now
    use fs.lstatSync and reject symlinks outright at the top level. Recursive
    .md counting goes through countMarkdownRecursive (a manual stack walk that
    skips symlinks at every depth), avoiding fs.readdirSync({ recursive: true })
    — which silently follows directory symlinks and would otherwise let .md
    files inside a symlinked subdirectory slip past the plugin boundary.
  - schemas/plugin.schema.json: userConfigEntry.default is now type-constrained
    via allOf+if/then to match the entry's `type` field. monitor.command
    description strengthened to require quoting `${user_config.KEY}`
    substitutions.
  - examples/plugin-extended.example.json: monitor command rewritten to drop
    unsafe `'${user_config.KEY}'` shell interpolation; description teaches the
    env-var pattern via `${CLAUDE_PLUGIN_OPTION_<KEY>}` and explicitly calls out
    the unsafe form.

## 1.10.0

### Minor Changes

- [`97dfee7`](https://github.com/KingInYellows/yellow-plugins/commit/97dfee757109f43a9188bcb272d46e99b05c743a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add 3 focused
  sub-skills alongside mcp-integration-patterns

  Adds three narrower internal skills, each describing one canonical pattern:
  - `memory-recall-pattern` — Recall-Before-Act (query ruvector at workflow
    start)
  - `memory-remember-pattern` — Tiered-Remember-After-Act (store at workflow
    end)
  - `morph-discovery-pattern` — Morph edit/warpgrep discovery via ToolSearch

  Rationale: more focused skill descriptions let Claude's auto-invocation
  routing pick the right pattern instead of loading the umbrella skill when only
  one pattern is needed. The three sub-skills are also smaller and update
  independently.

  The umbrella `mcp-integration-patterns` skill is retained for now; the prose
  references in `session-historian.md` and `yellow-core/CLAUDE.md` still point
  to it. A follow-up PR will migrate those references to the appropriate
  sub-skill and remove the umbrella, once consumers are validated.

## 1.9.0

### Minor Changes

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

## 1.8.0

### Minor Changes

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

## 1.7.1

### Patch Changes

- [`4d034f2`](https://github.com/KingInYellows/yellow-plugins/commit/4d034f26117da84d15707094fe8970210ad76bee)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - yellow-morph:
  migrate Morph API key from shell `MORPH_API_KEY` to plugin `userConfig`
  (Claude Code prompts at plugin-enable time and stores in the system keychain).
  Shell `MORPH_API_KEY` remains supported as a power-user fallback. Ship
  `bin/start-morph.sh` wrapper and a SessionStart prewarm hook that install
  `@morphllm/morphmcp@0.8.165` into `${CLAUDE_PLUGIN_DATA}` — serialized via an
  atomic `mkdir`-lock so wrapper and hook cannot run concurrent `npm ci`. Fix
  `ENABLED_TOOLS` no-op (morphmcp ignores it; switch to
  `DISABLED_TOOLS=github_codebase_search`). Correct WarpGrep tool name from the
  non-existent `warpgrep_codebase_search` to `codebase_search`.

  yellow-core: update `setup:all` classification probe so yellow-morph is
  detected via the renamed `codebase_search` tool, and refresh the
  mcp-integration-patterns skill to reference the new tool name.

  yellow-research: rename the `filesystem-with-morph` global MCP probe in
  `/research:setup` to `codebase_search` (current name), with
  `warpgrep_codebase_search` retained in `allowed-tools` as a backward-
  compatibility hedge for users still on an older global MCP version.

## 1.7.0

### Minor Changes

- [#312](https://github.com/KingInYellows/yellow-plugins/pull/312)
  [`a2486f1`](https://github.com/KingInYellows/yellow-plugins/commit/a2486f10988be214bed4207e1e2a2170b78ea0ed)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  cross-vendor `session-history` skill + `session-historian` agent (W3.12) —
  search prior sessions across Claude Code, Devin, and Codex with hybrid query
  and secret redaction

  Introduces:
  - `plugins/yellow-core/skills/session-history/SKILL.md` (user-invokable as
    `/yellow-core:session-history`) — user surface, query parsing, backend
    availability detection, dispatch to `session-historian`, result table
    rendering.
  - `plugins/yellow-core/agents/workflow/session-historian.md`
    (`tools: [Read, Grep, Glob, Bash, Task, ToolSearch]`) — per-backend session
    discovery + extraction, BM25/cosine/RRF fusion scoring, secret redaction,
    structured output schema with V3 Devin lineage fields.

  Adapted from upstream `EveryInc/compound-engineering-plugin`
  `ce-session-historian` agent at locked SHA
  `e5b397c9d1883354f03e338dd00f98be3da39f9f`.

  **Three backends with graceful degradation:**

  | Backend     | Source                                                 | Availability check                                                                                                                                                                         |
  | ----------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
  | Claude Code | `~/.claude/projects/<encoded-cwd>/*.jsonl`             | Filesystem read (always, unless directory missing)                                                                                                                                         |
  | Devin       | `mcp__plugin_yellow-devin_devin__devin_session_search` | `ToolSearch` for the MCP tool; fall back to `devin-orchestrator` if absent                                                                                                                 |
  | Codex       | `~/.codex/sessions/<YYYY/MM/DD>/<session-uuid>/`       | Filesystem read of the directory (CLAUDE.md only documents `~/.codex/auth.json` and `~/.codex/config.toml`; sessions path lives in `plugins/yellow-codex/commands/codex/status.md` Step 3) |

  Encoded CWD: `printf '%s' "$PWD" | sed 's|/|-|g'` — replaces every `/` with
  `-` (the leading slash becomes a leading hyphen). For
  `/home/user/projects/foo` the encoded form is `-home-user-projects-foo`.
  Matches Claude Code's actual on-disk encoding for
  `~/.claude/projects/<encoded-cwd>/`.

  Backend unavailable: log
  `[session-history] Warning: <vendor> backend unavailable, skipping` to stderr
  once and continue with available backends. **Never** fail the whole run on a
  single backend's missing prerequisites.

  **Hybrid query algorithm (BM25 + optional cosine + recency, fused via RRF):**
  1. **BM25 component (always)** — token-frequency scoring on parsed topic
     keywords against each session's text via `grep -ci`. Sum across keywords
     normalized by `1 + log(1 + session_length_bytes)` so 1 MB sessions don't
     dominate 100 KB ones.
  2. **Cosine component (optional, when ruvector is installed)** — call
     `mcp__plugin_yellow-ruvector_ruvector__hooks_recall(query, top_k=5)` and
     use the result's `score` field. Skip the entire component if ruvector is
     unavailable; do not error.
  3. **Recency boost** — multiplier `1.0 - (days_old / scan_window_days)`,
     floored at 0.1. Recent sessions outrank equally-relevant older ones.
  4. **Reciprocal Rank Fusion** — `RRF(d) = sum( 1 / (60 + rank(d)) )` per
     component (k=60 standard default), then
     `final_score = RRF * recency_boost`. Disparate component scales (BM25
     magnitudes vs cosine 0–1) merge cleanly via rank rather than raw score.

  **Per-message-turn chunking** preserves
  `{session_id, vendor, timestamp, role, tool_calls}` metadata. Token-based
  chunking would fragment tool calls and lose attribution.

  **Devin V3 lineage support** (per source-plan research note on April 2026
  Devin API update): captures `parent_session_id`, `child_session_ids`, and
  `is_advanced` fields; returns as `lineage: {parent, children, is_advanced}` in
  result records. Improves "what did we decide about X" queries by surfacing
  related sub-sessions rather than just the top-level session.

  **Secret redaction (mandatory, runs in agent before any output):**

  | Pattern                                                      | Replacement   |
  | ------------------------------------------------------------ | ------------- |
  | `AKIA[0-9A-Z]{16}`                                           | `[AWS_KEY]`   |
  | `ghp_[A-Za-z0-9]{36}` / `github_pat_[A-Za-z0-9_]+`           | `[GH_TOKEN]`  |
  | `sk-[A-Za-z0-9]{20,}` / `sk-ant-[A-Za-z0-9-]{20,}`           | `[API_KEY]`   |
  | `eyJ[A-Za-z0-9_=-]+\.eyJ[A-Za-z0-9_=-]+\.[A-Za-z0-9_.+/=-]*` | `[JWT]`       |
  | `-----BEGIN [A-Z ]+-----[\s\S]+?-----END [A-Z ]+-----`       | `[PEM_BLOCK]` |

  Redaction runs unconditionally — never skip "because the user is the only
  person who will see this." Memory persists, transcripts get exported, and once
  a credential leaks into a `compound` write it lives forever. Each result row
  includes `secrets_redacted: <N>` when redactions occurred.

  **Yellow-plugins divergence from upstream:**
  - **Cursor → Devin substitution.** Upstream's `ce-session-historian` covered
    Claude Code + Codex + Cursor. Yellow-plugins replaces Cursor with Devin
    because the yellow-devin plugin already exposes a Devin MCP, and Devin
    sessions are the highest-density source of long-form decisions in this
    workflow. Cursor support can be added later if a use case emerges.
  - **Single-agent body, no helper extraction skills.** Upstream delegates JSONL
    extraction to `ce-session-inventory` and `ce-session-extract` skills (~1100
    lines combined). yellow-core ships a single agent that does inline
    filtering. The ~300-line agent body fits in one context, and the extraction
    commands are short enough to inline without a helper skill.
  - **Hybrid scoring is explicit.** Upstream is keyword-only with judgment-
    based ranking. yellow-plugins specifies BM25 + optional cosine + RRF fusion
    per the source-plan research note (Cursor semantic search; Pinecone
    hybrid-search studies; ~12% retrieval accuracy recovery on coding
    transcripts).
  - **Secret redaction in agent (not skill).** Putting redaction in the agent
    makes it impossible to forget — the skill only sees the agent's
    already-redacted output. Upstream documents redaction patterns in prose;
    yellow-plugins makes it a mandatory step in the methodology.

  **Methodology preserved from upstream:**
  - Step 1: scope + backend availability detection
  - Step 2: per-backend keyword filter (`grep -c`) before deep extract
  - Step 3: bounded deep-dive (top 5 per backend, top 8 across)
  - Step 4: per-message-turn extraction (head:200 default, tail:50 conditional
    when session terminated mid-investigation)
  - Step 5: redact + score
  - Step 6: honest reporting (zero results gets a one-sentence diagnostic;
    partial extraction gets `partial_extraction: true`)

  **Acceptance criterion satisfied:** when invoked from a project with Claude
  Code transcripts present, the skill returns timestamped per-vendor results
  merged by relevance, each tagged with source vendor and secrets-redacted.
  Devin and Codex backends gracefully skip when unavailable.

  Discoverable via auto-discovery from
  `plugins/yellow-core/skills/session-history/SKILL.md` and
  `plugins/yellow-core/agents/workflow/session-historian.md` — no `plugin.json`
  registration required.

  **Plan reconciliation:** flips Wave 3 items #8 (PR #310), #9 (this PR), #10
  (PR #311) to DONE in `plans/everyinc-merge-wave3.md` Stack Progress section.
  Items #2, #5, #7 remain on the runway.

- [#310](https://github.com/KingInYellows/yellow-plugins/pull/310)
  [`d7f36fa`](https://github.com/KingInYellows/yellow-plugins/commit/d7f36fa695a158667d241079386d68a0e7ae98bb)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add `ideation`
  skill (W3.11) — generate 3 grounded approaches with the Toulmin warrant
  contract and route the chosen approach into `brainstorm-orchestrator`

  Introduces `plugins/yellow-core/skills/ideation/SKILL.md` (user-invokable as
  `/yellow-core:ideation`) for solution-space exploration before requirements
  dialogue. Adapted from upstream `EveryInc/compound-engineering-plugin`
  `ce-ideate` skill at locked SHA `e5b397c9d1883354f03e338dd00f98be3da39f9f`,
  re-shaped around the MIDAS three-phase pattern + Toulmin warrant contract
  researched in the source plan.

  **Six phases:**
  1. **Subject gate** — identifiability check on `<problem_statement>`. Vague
     inputs (quality/category words like "improvements", "things to fix")
     trigger one `AskUserQuestion` with three options (Specify / Surprise me /
     Cancel). Threshold heuristic: <10 words AND no domain noun → ask; otherwise
     accept.
  2. **Free generation (no gate)** — 5–7 candidates across six framing biases
     (pain, inversion, reframing, leverage, cross-domain analogy, constraint-
     flipping). Frames are starting lenses, not constraints. Optional one-shot
     `Grep` grounding when the input mentions an existing file.
  3. **Warrant filtration (Toulmin contract)** — every survivor carries
     `[EVIDENCE: direct|external|reasoned|SPECULATIVE]` +
     `[WARRANT: linking principle]` + `[IDEA: one sentence]`. Empty `[EVIDENCE]`
     slot → rejected. `[SPECULATIVE]` is valid only when strict-warrant mode is
     **off** (see below). Filter to 3 strongest survivors.
  4. **Warrant-guided extension** — each survivor gets a **next step** (smallest
     testable action) and an **open question** (highest-uncertainty unknown) so
     the brainstorm hand-off lands with concrete dialogue starting points, not
     just an idea.
  5. **Ranked selection** — surface the 3 survivors via `AskUserQuestion`. User
     may pick "Other" with custom text to override (skill routes that text into
     brainstorm directly).
  6. **Hand-off** — spawn `brainstorm-orchestrator` via `Task` with literal
     3-segment `subagent_type: "yellow-core:workflow:brainstorm-orchestrator"`
     (avoids the LLM-guesses-2-segment regression from PR #289). Graceful
     degradation: if the spawn fails, surface the chosen approach + warrant +
     next step + open question in plain markdown for manual paste.

  **Strict-warrant mode (domain-aware default):**
  - **Off** for feature ideation, DX, refactoring, docs, performance —
    speculation is allowed because cross-domain analogies often start
    speculative and gain evidence in brainstorm.
  - **On** for security, auth, encryption, data migration, schema changes,
    payments, PII — speculation in these domains has higher cost (a speculative
    auth approach that misses a known attack pattern can ship a real CVE).

  Detection is keyword-based (case-insensitive) on `<problem_statement>`. User
  override via `--strict-warrant` / `--no-strict-warrant` flag in `$ARGUMENTS`.
  Conflicting flags resolve left-to-right (last-flag-wins), and the resolution
  is reported in one line so the user can correct.

  **Yellow-plugins divergence from upstream:**
  - **No `references/` subdirectory** — upstream splits universal-ideation,
    post-ideation-workflow, and web-research-cache into separate files totaling
    ~1100 lines. yellow-core skills consistently use a single SKILL.md, so the
    methodology is folded inline at ~270 lines. The surprise-me
    deeper-exploration mode, V15 web-research cache, V17 scratch-checkpoints,
    and full Phase 6 menu (Save/Refine/Open in Proof) are out of scope for this
    initial pass — they can be added later if the team adopts ideation as a
    primary entry point.
  - **Toulmin contract is new** — upstream's `direct: / external: / reasoned:`
    warrant tags map onto Toulmin's evidence slot, but yellow-core also requires
    an explicit `[WARRANT]` slot (linking principle) and `[IDEA]` slot, and
    permits `[SPECULATIVE]` as an explicit fourth evidence type rather than
    silently allowing weakly-grounded ideas through.
  - **Three survivors, not 5–7** — upstream targets 25–30 survivors after
    dedupe; yellow-core targets 3 because the next step is a hand-off to a
    blocking `AskUserQuestion`, not a markdown artifact.
  - **No persistence** — upstream writes `docs/ideation/<topic>.md`; yellow-core
    treats the conversation as the artifact and lets the brainstorm output
    (`docs/brainstorms/<date>-<topic>-brainstorm.md`) carry the chosen approach
    forward. Persistence can be added later if a use case emerges.

  **Methodology preserved from upstream:**
  - Six framing biases (pain / inversion / reframing / leverage / analogy /
    constraint-flipping) — kept verbatim because the framing taxonomy is the
    durable insight; the dispatch architecture around it is what changed.
  - Subject-identifiability gate as Phase 0 — kept because vague subjects
    produce scattered ideation regardless of the rest of the workflow.
  - Warrant-required generation rule — kept; this is the quality mechanism.

  **Hand-off semantics:** ideation answers "what are the strongest options worth
  exploring"; brainstorm answers "what does the chosen option mean precisely".
  Different jobs, different tools — the skill explicitly does not continue
  requirements dialogue after the spawn.

  Discoverable via auto-discovery from
  `plugins/yellow-core/skills/ideation/SKILL.md` — no `plugin.json` registration
  required.

- [#311](https://github.com/KingInYellows/yellow-plugins/pull/311)
  [`9cb0f32`](https://github.com/KingInYellows/yellow-plugins/commit/9cb0f32b924a3cd6e5f4dc0444a790e74c5f4a7d)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add `optimize`
  skill (W3.14) — metric-driven optimization with parallel candidate variants
  and LLM-as-judge analytic rubric

  Introduces `plugins/yellow-core/skills/optimize/SKILL.md` (user-invokable as
  `/yellow-core:optimize`) plus
  `plugins/yellow-core/skills/optimize/schema.yaml` defining the optimization
  spec format. Adapted from upstream `EveryInc/compound-engineering-plugin`
  `ce-optimize` skill at locked SHA `e5b397c9d1883354f03e338dd00f98be3da39f9f` —
  extract-only treatment from the 659-line upstream + 7 reference files.

  **Five phases (each fits in a single conversation context):**
  1. **Spec resolution** — read or scaffold the optimization spec; validate
     against `schema.yaml` (required: `optimization_target`,
     `measurement_criteria` with 2-5 entries; optional with defaults:
     `success_threshold` (3.5), `parallel_count` (2; range 2-5), `judge_runs`
     (2; range 1-3), and others). Path A: spec file path. Path B:
     `AskUserQuestion` 3-question scaffold flow. Echo + confirm gate before
     running.
  2. **Research pre-pass (optional)** — dispatch `best-practices-researcher` (or
     `research-conductor` if yellow-research installed) for prior art on the
     optimization target. Summary fenced as `<external_research>` and included
     in each generator's prompt. Graceful degradation — if both researchers
     unavailable, log warning and proceed.
  3. **Parallel candidate generation** — spawn `parallel_count`
     `general-purpose` Task agents in a single message. Each agent receives
     `<external_research>` and produces ONE variant in a fenced code block.
     Default `candidate_generation_prompt` requires meaningful design difference
     (not micro-tweaks). Single retry on timeout/missing-fence; drop on second
     failure with `parallel_count - 1` survivors.
  4. **LLM-as-judge with order-swap** — judge runs `judge_runs` times (default
     2). Run 1 in spec order; run 2 reversed (the order-swap that catches
     positional bias). Each judge run returns per-candidate records with
     `criterion_scores` (1-5 integer per criterion), `weighted_score`,
     `rationale`, and **`style_bias_check: bool`** (judge self-flags when style
     influenced score independently of substance). Sanity checks: warn if 50%+
     records flag style bias, warn if any candidate's per-criterion scores
     diverge by >2 points between runs.
  5. **Rank & hand-off** — average scores across runs; surface ranked list via
     `AskUserQuestion`. If `knowledge_compound: true` AND winner clears
     `success_threshold`, spawn `knowledge-compounder` via Task to write
     `docs/solutions/optimizations/<spec-name>.md`. Otherwise surface the chosen
     variant and exit cleanly.

  **`judge_telemetry` schema (output)** documented in `schema.yaml`:
  `{candidate_id, run_index, criterion_scores, weighted_score, rationale, style_bias_check}`.
  Stored in conversation context only — no on-disk persistence by default
  (yellow-plugins divergence; see below).

  **Yellow-plugins divergence from upstream:**
  - **No on-disk persistence by default.** Upstream `ce-optimize` writes to
    `.context/compound-engineering/ce-optimize/<spec-name>/` for crash-safety
    across multi-hour runs (CP-0 through CP-5 mandatory checkpoints, append-
    only experiment log, per-experiment `result.yaml` markers, strategy digest).
    Yellow-plugins runs are typically <30 minutes — the upstream's multi-hour
    optimization loops don't apply here. Conversation context holds candidates
    and judge_telemetry. The `knowledge_compound: true` path is the durable
    persistence option. Add disk persistence later if a use case actually needs
    it; YAGNI until then.
  - **No worktree-based experiments.** Upstream uses
    `scripts/experiment-worktree.sh` to run each candidate in an isolated git
    worktree. Yellow-plugins skill operates entirely in-context — Task agents
    produce text variants the user later applies. Worktree experiments can be
    added in a follow-up if the optimization targets expand to file-based
    variants requiring isolated runtime measurement.
  - **Single SKILL.md, no `references/` subdirectory.** Upstream splits
    methodology into 5 reference files (`usage-guide.md`,
    `experiment-prompt-template.md`, `judge-prompt-template.md`,
    `optimize-spec-schema.yaml`, `experiment-log-schema.yaml`); yellow-core
    skills consistently use a single SKILL.md, so methodology is folded inline.
    Schema lives in a sibling `schema.yaml` because YAML schemas are parsed
    differently than markdown.
  - **Three-tier metric (`hard` / `judge` + `degenerate_gates`) collapsed to
    judge-only.** Upstream supports both hard scalar metrics (from a measurement
    command) and LLM-as-judge. Yellow-plugins ships judge-only for the initial
    pass — hard-metric integration requires a measurement- harness convention
    that doesn't exist yet in yellow-plugins. Spec authors who need hard metrics
    can extend the schema in a follow-up.
  - **No multi-iteration optimization loop.** Upstream runs hypothesis-
    generation → batch-experiments → strategy-digest → next-batch over multiple
    iterations. Yellow-plugins ships single-batch only — the user picks a winner
    from one batch. Multi-iteration loops can be added if the team finds
    single-batch insufficient.

  **Methodology preserved (and extended) from upstream:**
  - **Two-run order-swap as judge default** — single-run judges show wide
    inter-rater reliability variance across random seeds, and a substantial
    fraction of pairwise rankings invert between runs. Upstream defaults to 1
    run; yellow-plugins defaults to 2 because the cost is small and the variance
    is large. See `plans/everyinc-merge.md` W3.14 for the underlying citations.
  - **Per-criterion analytic rubric, not holistic** — per-criterion rubrics
    produce more reliable inter-rater agreement than holistic scoring across
    evaluation studies. Both upstream and yellow-plugins support this;
    yellow-plugins makes it the only mode. The exact ICC figures cited in the
    source-plan research note are calibration approximations, not load-bearing
    constants.
  - **`style_bias_check` self-flag** is **new in yellow-plugins** — added per
    the source-plan research note
    (`amend the W3.14 judge_telemetry to include style_bias_check: <bool>`).
    Surfaces when judges trained on style-coupled preference data bias toward
    longer/better-formatted candidates regardless of substance. The skill warns
    the user when 50%+ of records flag this; the user decides whether to
    normalize style and rerun.

  **Acceptance criterion satisfied:** the skill spec validates a synthetic
  2-candidate experiment shape and the documented Phase 3 judge prompt produces
  ranked output with scores and rationale per the schema.

  Discoverable via auto-discovery from
  `plugins/yellow-core/skills/optimize/SKILL.md` — no `plugin.json` registration
  required. `schema.yaml` is loaded at runtime from the same directory via the
  skill's relative path reference.

## 1.6.0

### Minor Changes

- [#296](https://github.com/KingInYellows/yellow-plugins/pull/296)
  [`ce3a5d7`](https://github.com/KingInYellows/yellow-plugins/commit/ce3a5d7d71415638a9a36cc9c7d3790bb04d57e1)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  `compound-lifecycle` skill (W3.10) — staleness detection, overlap detection,
  and consolidation hand-off for `docs/solutions/`

  Introduces `plugins/yellow-core/skills/compound-lifecycle/SKILL.md`
  (user-invokable as `/yellow-core:compound-lifecycle`) plus
  `docs/solutions/archived/` scaffolding to maintain the institutional knowledge
  catalog over time.

  **Three operations:**
  1. **Composite staleness detection** — replaces the upstream's pure 90-day
     cutoff with a 4-component score (Atlan-pattern):
     `0.4 * days_since_modified + 0.3 / inbound_refs + 0.2 * embedding_age_days + 0.1 * days_since_retrieved`.
     Heavily-cited evergreen entries don't get false-flagged; recent entries
     with broken references do get flagged. Embedding/retrieval components
     contribute zero when ruvector is unavailable (graceful degradation; noted
     in report).
  2. **Two-pass overlap detection** — `category` + `tags` overlap pass first
     (cheap), then BM25 on `problem:` lines, then optional ruvector cosine
     clustering at 0.82 threshold (calibrated default for paragraph-level
     semantic equivalence on markdown corpora — Universal Sentence Encoder
     convention; Pinecone case study). Surfaces 0.78–0.90 as "review
     suggestions"; ≥ 0.90 as "high-confidence overlap" — both still gate on user
     approval.
  3. **AskUserQuestion-gated consolidation hand-off** — never auto-merges. For
     Consolidate / Replace classifications, dispatches `knowledge-compounder`
     via Task to write the merged canonical entry, then archives the source
     entries with a `superseded_by:` frontmatter pointer.

  **Five-outcome classification table** (Keep / Update / Consolidate / Replace /
  Delete-and-archive) adapted from upstream `ce-compound-refresh` at locked SHA
  `e5b397c9`. Drift boundary — Update vs Replace — preserves the upstream's
  "stop if you find yourself rewriting the solution" rule.

  **Archive, don't delete (yellow-plugins divergence from upstream):**
  upstream's "delete and let git history serve as the archive" rule is inverted.
  Archived entries move to `docs/solutions/archived/<original-category>/` and
  remain searchable for forensics, citation continuity (external links to
  `docs/solutions/<...>` paths don't 404), and `learnings-researcher` fallback
  when a related-but-not-identical problem recurs. `learnings-researcher`
  excludes the `archived/` subtree from its default search by glob — the live
  catalog stays clean.

  **Per-project tuning** via `yellow-plugins.local.md`'s
  `compound_lifecycle.staleness.{w1,w2,w3,w4,threshold}` and
  `compound_lifecycle.overlap.{bm25_percentile,cosine_review, cosine_high_confidence}`
  keys. These are yellow-plugins-specific extensions and are not yet declared in
  the `local-config` skill schema; they parse silently under the schema's
  graceful-degradation rule (no validation is performed). A formal schema entry
  can be added in a follow-up if validation becomes desirable.

  **Autofix mode** for scheduled background runs: applies unambiguous Updates
  only; marks Consolidate / Replace / Delete-and-archive as `status: stale` with
  `stale_reason` for human review later. Writes report to
  `docs/solutions/_lifecycle-runs/<timestamp>.md`.

  **Hard quality dependency** for W3.11 (ideation skill) per the research note
  in the source plan — stale or duplicated catalog entries degrade ideation
  candidate generation.

  Adapted from upstream `EveryInc/compound-engineering-plugin` snapshot
  (703-line `ce-compound-refresh/SKILL.md` extracted; we ship a focused
  ~400-line implementation rather than the full upstream).

- [#306](https://github.com/KingInYellows/yellow-plugins/pull/306)
  [`cc3d1f9`](https://github.com/KingInYellows/yellow-plugins/commit/cc3d1f9fa58ce7a30bc9e883bb5c4e30689bc48e)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add `debugging`
  skill (W3.1) — systematic root-cause debugging with causal-chain gate and
  prediction-for-uncertain-links hypothesis testing

  Introduces `plugins/yellow-core/skills/debugging/SKILL.md` (user-invokable as
  `/yellow-core:debugging`) for bug investigation that biases toward
  understanding the trigger-to-symptom causal chain before touching code.
  Adapted from upstream `EveryInc/compound-engineering-plugin` `ce-debug` skill
  at locked SHA `e5b397c9d1883354f03e338dd00f98be3da39f9f`.

  **Five phases (each self-sizes):**
  1. **Triage** — parse `<bug_description>` (untrusted input fenced for
     prompt-injection safety), fetch issue thread if a tracker reference is
     supplied (GitHub via `gh`, Linear via
     `mcp__plugin_yellow-linear_linear__get_issue` MCP, others via `WebFetch`
     with paste fallback), reach a clear problem statement. Read **all**
     comments — narrowed reproduction or pivots often appear in late comments.
  2. **Investigate** — reproduce the bug, verify environment sanity (correct
     branch / dependencies / runtime / env vars / build artifacts / dependent
     services), then trace the code path **backward** from error to where valid
     state first became invalid.
  3. **Root Cause** — assumption audit (verified vs assumed), hypothesis ranking
     with file:line + causal chain + prediction for uncertain links,
     **causal-chain gate** that blocks Phase 3 until trigger-to-symptom is fully
     explained, smart escalation table when 2–3 hypotheses are exhausted
     (subsystem-divergence → suggest `/yellow-core:workflows:brainstorm`;
     evidence-contradiction → re-read without assumptions; CI-vs-local → focus
     on env; symptom-fix → keep investigating).
  4. **Fix** — workspace and branch check (detect default branch via
     `git rev-parse --abbrev-ref origin/HEAD` with `origin/` prefix stripped —
     unstripped comparison silently never matches), test-first cycle (failing
     test for right reason → minimal fix → broad regression run),
     3-failed-attempts trigger for re-diagnosis, conditional defense-in-depth
     (entry validation / invariant check / environment guard / diagnostic
     breadcrumb) when the pattern recurs in 3+ files or the bug would have been
     catastrophic, conditional post-mortem when production-affecting or
     pattern-recurrent.
  5. **Handoff** — structured Debug Summary template, then either
     auto-commit-and-submit (skill-owned branch) or AskUserQuestion menu
     (pre-existing branch) routing to Graphite (`gt modify` +
     `gt submit --no-interactive`, prefer `/gt-workflow:smart-submit` if
     installed). Optional learning capture via `/yellow-core:workflows:compound`
     when the lesson generalizes (3+ recurrences or wrong assumption about a
     shared dependency); skip silently for mechanical fixes.

  **Yellow-plugins divergence from upstream:**
  - **Multi-platform tool plumbing dropped** — upstream supports Codex
    `request_user_input`, Gemini `ask_user`, and Pi `ask_user`; yellow-plugins
    is Claude Code only, so the skill assumes `AskUserQuestion` (with
    `ToolSearch` schema-load fallback) and removes the per-platform branching.
  - **CE command refs replaced** — `/ce-brainstorm` →
    `/yellow-core:workflows:brainstorm`, `/ce-commit-push-pr` → `gt submit` (or
    `/gt-workflow:smart-submit` if installed), `/ce-commit` → `gt modify`,
    `/ce-compound` → `/yellow-core:workflows:compound`.
  - **Investigation techniques and anti-patterns inlined** — upstream splits
    methodology into a `references/` subdirectory (`anti-patterns.md`,
    `defense-in-depth.md`, `investigation-techniques.md`). yellow-core skills
    consistently use a single SKILL.md, so the substantive content is folded
    inline at ~270 lines. The detailed intermittent-bug techniques (binary
    search, retry-with-logging variations, environment snapshots) are referenced
    compactly rather than reproduced verbatim — agents follow the principles
    without needing the full upstream playbook.
  - **`<bug_description>` fence** — wraps `$ARGUMENTS` in an explicit
    untrusted-reference advisory rather than the upstream's bare placeholder,
    matching the prompt-injection fencing pattern used across yellow-plugins (PR
    #281 W1.5).

  **Methodology preserved verbatim** — causal-chain gate,
  prediction-for-uncertain-links, one-change-at-a-time, three-failed-attempts
  diagnostic table, the four-pattern smart-escalation matrix (different
  subsystems / contradicting evidence / CI-vs-local / wrong prediction), and the
  design-problem-vs-localized-bug brainstorm-suggestion test (wrong
  responsibility / wrong requirements / every-fix-is-a-workaround).

  Discoverable via auto-discovery from
  `plugins/yellow-core/skills/debugging/SKILL.md` — no `plugin.json`
  registration required.

## 1.5.1

### Patch Changes

- [`f22272d`](https://github.com/KingInYellows/yellow-plugins/commit/f22272d391a466840ef6b398a83e8d233b755694)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Update
  CHANGELOG migration text to runtime-current 3-segment subagent_type form +
  document non-interactive cache-refresh workaround

  Two small docs/maintenance fixes:
  1. **CHANGELOG migration text:** `plugins/yellow-core/CHANGELOG.md` and
     `plugins/yellow-review/CHANGELOG.md` had migration notes citing the legacy
     2-segment `subagent_type` field with value `"yellow-review:code-reviewer"`
     form. The repo's runtime expects 3-segment as of PRs #288/#290. The
     validator's INFO note flagged these for future hard-fail. Updated both
     migration snippets to the 3-segment form
     `yellow-review:review:code-reviewer` so the migration text stays accurate
     and the INFO warnings clear.
  2. **CONTRIBUTING.md cache-refresh note:** added a "Manual cache refresh for
     non-interactive sessions" subsection covering the rsync workaround when
     `/plugin marketplace update` (TUI-only) isn't available — e.g., background
     agents or Remote Control sessions verifying a freshly-merged
     `chore: version packages` release. The loop hardens against path-traversal
     via plugin name and version (allowlist regex), uses `sort -V` instead of
     lexicographic `ls | tail -1` so `1.10.x` is correctly preferred over
     `1.9.x`, requires `set -euo pipefail` plus `command -v` prereq checks, and
     surfaces `cp` failures rather than silently skipping rsync.

  No code changes; documentation-only patches.

- [`7fe5d9d`](https://github.com/KingInYellows/yellow-plugins/commit/7fe5d9dc3b445ac94146afe68f3943fb8161087b)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Fix
  `learnings-researcher` empty-result sentinel violation + defense-in-depth on
  the keystone check

  The `learnings-researcher` agent's empty-result protocol requires
  `NO_PRIOR_LEARNINGS` to be the **first non-whitespace line** of the response.
  In practice the agent was emitting a "thinking out loud" scan-summary
  paragraph before the sentinel — flipping the keystone's Step 3d.4
  strict-equality check from "empty → skip injection" to "non-empty → inject as
  learnings", which delivered useless prose to all 4–9 dispatched reviewers per
  `/review:pr` invocation.

  Two-sided fix:
  1. **`plugins/yellow-core/agents/research/learnings-researcher.md`** — tighten
     the empty-result protocol with explicit anti-pattern guidance (forbidden
     prose-before-token, no thinking-out-loud, no closing remarks) and a
     self-check checklist before emission. The agent-side contract is unchanged
     (token must still be first non-whitespace line); the spec just makes the
     LLM-compliance bar harder to miss.
  2. **`plugins/yellow-review/commands/review/review-pr.md`** Step 3d.4 —
     replace the strict "first non-whitespace line equals literal token" check
     with two-condition empty-result detection:
     - **(a)** the token appears on its own line anywhere in the response (regex
       `(?m)^\s*NO_PRIOR_LEARNINGS\s*$`), AND
     - **(b)** the response does NOT contain a `## Past Learnings` heading
       (regex `(?m)^##\s+Past\s+Learnings\s*$`).

     When both hold → skip injection (the original fix intent — tolerate LLM
     thinking-out-loud preamble before the sentinel). When only (a) holds
     (token + findings heading both present) → contract violation; log a
     warning, strip the sentinel line, and treat the response as non-empty so
     findings are not silently dropped. The `## Past Learnings` heading
     dominance ensures the relaxation never masks the "combined sentinel with
     findings" anti-pattern the agent body forbids.

  Together the two changes mean Wave 3 PR reviews will get clean empty-result
  handling immediately, with a robust safety net that preserves findings even
  when an agent-side regression combines the sentinel with real findings.

## 1.5.0

### Minor Changes

- [`4f5cfff`](https://github.com/KingInYellows/yellow-plugins/commit/4f5cfff69febeb50853dbd49130eb452ce9d30a8)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  yellow-codex plugin wrapping OpenAI Codex CLI with review, rescue, and setup
  workflows. Patch yellow-review to spawn codex-reviewer as an optional
  supplementary reviewer, and patch yellow-core to surface yellow-codex
  readiness plus delegate codex:setup from /setup:all.

- [#265](https://github.com/KingInYellows/yellow-plugins/pull/265)
  [`635f58d`](https://github.com/KingInYellows/yellow-plugins/commit/635f58d254b22a733f57f72fa15681c56d3f6e86)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add Ceramic.ai
  as the default first-hop research backend across yellow-research and
  yellow-core.
  - yellow-research: bundle a 6th MCP server entry pointing at
    `https://mcp.ceramic.ai/mcp` (OAuth 2.1; same shape as the existing Parallel
    Task block). The `code-researcher` and `research-conductor` agents prefer
    `ceramic_search` for general-web and Simple/Moderate triage tiers, with
    explicit fall-through to the existing Perplexity/Tavily/EXA stack when
    Ceramic is unavailable or returns no useful results. Both agents are
    instructed to rewrite topics into concise keyword form before calling
    Ceramic, since it is a lexical (not semantic) search engine.
    `/research:setup` gains a `CERAMIC_API_KEY` format check, REST live-probe,
    and dashboard row; `CERAMIC_API_KEY` powers the REST probe only — the MCP
    authenticates via OAuth.
  - yellow-core: bundle the same Ceramic MCP entry as a second `mcpServers`
    alongside `context7`. The `best-practices-researcher` agent leads its Phase
    2 web-search step with `ceramic_search`, falling back to built-in
    `WebSearch`. `WebFetch` stays primary for single-URL content fetches
    (Ceramic has no fetch endpoint).

  Pricing: $0.05 per 1,000 queries (vs. tens of $/month per provider in the
  prior stack). Rate limits: 20 QPS pay-as-you-go; 50 QPS Pro.

  No prior backend is removed. Roll back by deleting the `mcpServers.ceramic`
  block from either plugin's `plugin.json`.

- [#282](https://github.com/KingInYellows/yellow-plugins/pull/282)
  [`d992744`](https://github.com/KingInYellows/yellow-plugins/commit/d992744352db5baa27fbfd826bb42923efa84ed8)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  track/problem frontmatter schema to knowledge-compounder; backfill 51
  docs/solutions entries

  **knowledge-compounder.md updates (additive):**
  - New required frontmatter fields for entries written to `docs/solutions/`:
    - `track: bug | knowledge` — distinguishes specific incidents from
      patterns/guidelines
    - `problem: <one-line ~80 char>` — keyword-rich problem statement; W2.1
      `learnings-researcher` (lands in keystone PR #7) will use this for
      BM25/dense retrieval ranking
    - `tags: [array]` — already existed; now enforced as non-empty (3+ tags
      recommended)
  - New "Context Budget Precheck" (CE ce-compound v2.39.0 pattern): before
    writing, count assembled body lines; if > `KC_CONTEXT_BUDGET` (default 200),
    prompt via AskUserQuestion to write single / split into N files / cancel.
  - Track classification rules table: defaults by category with override
    conditions; security-issues entries containing
    audit/threat-model/pre-implementation markers are flagged for manual review
    rather than auto-bug-classified.
  - Solution doc body sections now branch by track:
    - **bug:** Problem, Symptoms, What Didn't Work, Solution, Why This Works,
      Prevention
    - **knowledge:** Context, Guidance, Why This Matters, When to Apply,
      Examples

  **New script: `scripts/backfill-solution-frontmatter.js`**

  Idempotent backfill for existing `docs/solutions/` entries:
  - Heuristic-based track assignment by category
    (logic-errors/security-issues/build-errors → bug;
    code-quality/workflow/integration-issues → knowledge).
  - Audit-shaped security-issues entries (containing "audit", "threat model", or
    "pre-implementation" in title or first paragraph) are flagged for manual
    review — NOT auto-assigned, since a pre-implementation threat model is a
    knowledge-track entry despite the security-issues category default.
  - `problem` field derived from existing `problem` (priority), `symptom`,
    `title`, then first body paragraph — truncated to 120 chars at sentence
    boundary.
  - `tags` field seeded from category if missing, else left untouched.
  - Modes: default = apply, `--dry-run` = report only, `--check` = exit non-zero
    if any file would change (CI-friendly).
  - `SOLUTIONS_DIR` env var lets tests point at fixture trees without touching
    real `docs/solutions/`.

  **Backfill applied:**
  - 51 files scanned across 6 categories
  - 45 entries gained track + problem (some also gained tags)
  - 2 legacy entries (`code-quality/yellow-ci-shell-security-patterns.md`,
    `workflow/plugin-release-process.md`) lacked YAML frontmatter entirely —
    added full frontmatter inline as part of this PR.
  - 1 entry flagged for manual review and classified as `track: knowledge`:
    `security-issues/yellow-devin-plugin-security-audit.md` (a
    pre-implementation threat model — heuristic correctly caught it; manual
    override added with a backfill-note HTML comment explaining the decision).
  - Final state: 51/51 entries have track + problem + tags. Re-running the
    script reports zero changes (idempotency verified).

  Future runs: drop the script into CI as
  `node scripts/backfill-solution-frontmatter.js --check` to gate PRs that add
  `docs/solutions/` entries without the new fields.

- [#280](https://github.com/KingInYellows/yellow-plugins/pull/280)
  [`8e7898f`](https://github.com/KingInYellows/yellow-plugins/commit/8e7898f9eaaa55df1f5b41a42c31fdd1ebbb5de6)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Repair 4
  drifted research/workflow agents, modify 2 review agents, and split
  performance + security into specialized roles

  Brings 4 research/workflow agents to parity with upstream EveryInc patterns
  (locked at `compound-engineering-v3.3.2`, SHA
  `e5b397c9d1883354f03e338dd00f98be3da39f9f`) and splits the deep-analyzer
  agents `performance-oracle` and `security-sentinel` into multi-role agent
  families:
  - **`best-practices-researcher`** — added Phase 0 skill discovery step; now
    checks `.claude/skills/`, `~/.claude/skills/`, and `plugins/*/skills/` for
    curated knowledge before going to MCP/web. Skill-based guidance outranks
    generic external sources.
  - **`repo-research-analyst`** — added Phase 0 Technology & Infrastructure Scan
    with manifest-to-ecosystem mapping table, monorepo detection, deployment /
    API surface / data layer detection (each conditional on what 0.1 finds).
    Grounds all subsequent research in a known stack.
  - **`git-history-analyzer`** — added a "do not assume a hardcoded year"
    preamble that instructs the agent to call `date '+%Y-%m-%d'` to dynamically
    resolve the current date for time-based query interpretation, avoiding
    hardcoded-year drift.
  - **`spec-flow-analyzer`** — added Phase 0 codebase grounding step before the
    existing 4 phases. "Gaps are only gaps if the codebase doesn't already
    handle them" — reduces generic feedback in spec reviews.
  - **`performance-oracle`** — added "Role Split" section pointing to new
    `performance-reviewer` companion. Oracle stays as the deep analyzer
    (algorithmic complexity, scaling projections, benchmarking guidance);
    reviewer handles review-time confidence-calibrated findings.
  - **`security-sentinel`** — added "Role Split" section pointing to new
    `security-reviewer` (review-time code) and `security-lens` (plan-level
    architect). Sentinel stays as the broad OWASP-Top-10 audit agent.

  **New agents (3):**
  - **`performance-reviewer`** — review-time persona for runtime performance and
    scalability. Anchored confidence rubric (100 = verifiable, 75 = provable
    from code, 50 = depends on data size — usually suppress unless P0, ≤25 =
    suppress). Higher effective threshold than other personas because
    performance issues are easy to measure and fix later; FPs waste engineering
    time on premature optimization.
  - **`security-reviewer`** — review-time persona for exploitable security
    vulnerabilities. Lower effective threshold than other personas — security
    findings at anchor 50 should typically be filed at P0 severity to survive
    the aggregation gate via the P0 exception. Hunts injection vectors,
    auth/authz bypasses, secrets in code/logs, insecure deserialization, SSRF /
    path traversal.
  - **`security-lens`** — plan-level security architect. Reviews planning
    documents, brainstorms, or architecture proposals for attack-surface gaps
    before implementation begins. Distinct from code-level review — examines
    whether the plan makes security-relevant decisions and identifies its attack
    surface.

  The 3 new review agents and the 2 modified review agents (performance-oracle,
  security-sentinel) are read-only (`tools: [Read, Grep, Glob]`) per the W1.2
  read-only-reviewer rule. The 4 research/workflow agents retain their existing
  tool sets (Bash, WebSearch, etc.). The 3 new reviewers will be wired into the
  W2.4 review:pr orchestrator dispatch table.

- [#283](https://github.com/KingInYellows/yellow-plugins/pull/283)
  [`4469d4e`](https://github.com/KingInYellows/yellow-plugins/commit/4469d4ec74dac96e63eeab3052f1834c9a31c401)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Wave 2 keystone
  — review:pr persona pipeline + learnings pre-pass + confidence rubric

  `yellow-review` (MAJOR — `code-reviewer` rename):
  - **BREAKING:** Rename `code-reviewer` → `project-compliance-reviewer`. The
    responsibility is narrowed to `CLAUDE.md`/`AGENTS.md` compliance, naming
    patterns, and project-pattern adherence. General correctness is now handled
    by the new `correctness-reviewer`; frontmatter / portability /
    cross-platform tool selection by the new `project-standards-reviewer`.
  - **Migration:** Callers passing the previous `subagent_type` value
    `"yellow-review:review:code-reviewer"` should update to
    `"yellow-review:review:project-compliance-reviewer"`. A deprecation stub is
    left at the old path for one minor version — third-party installs that
    reference the old name continue to function (with a deprecation log line)
    until the stub is removed.
  - **New persona reviewers** (all read-only, `tools: [Read, Grep, Glob]`):
    `correctness-reviewer`, `maintainability-reviewer`, `reliability-reviewer`,
    `project-standards-reviewer`, `adversarial-reviewer`. Each returns the
    structured compact-return JSON schema with severity, category, file, line,
    confidence, autofix_class, owner, requires_verification, pre_existing, and
    optional suggested_fix.
  - **`review:pr` rewritten** (`commands/review/review-pr.md`): adds Step 3a
    always-fetch base branch (CE PR #544 hardening), Step 3d learnings pre-pass
    (dispatches `learnings-researcher`; `NO_PRIOR_LEARNINGS` → skip injection;
    otherwise inject fenced advisory block into every reviewer's Task prompt),
    Step 4 tiered persona dispatch table with `yellow-plugins.local.md` config
    integration and a graceful-degradation guard, Step 5 compact-return
    enforcement, Step 6 confidence-rubric aggregation (validate → dedup →
    cross-reviewer promotion → mode-aware demotion → confidence gate at anchor
    75 with P0 ≥ 50 exception → partition → sort) plus quality gates for line
    accuracy, protected- artifact filtering, and skim-FP detection.
  - **`review:all` parity update** (`commands/review/review-all.md`): the
    inlined per-PR pipeline now mirrors the new `review:pr` Steps 3a / 3d / 4 /
    5 / 6. Pipeline-mirror comment added so future drift is caught.
  - **`pr-review-workflow` skill update**: documents the new always-on persona
    set, the conditional `reliability-reviewer` and `adversarial-reviewer`
    triggers, the compact-return JSON schema, and the Wave 2 P0–P3 severity
    scale + 5-anchor confidence anchors.

  `yellow-core` (MINOR — net additive):
  - **`learnings-researcher` agent**
    (`agents/research/learnings-researcher.md`): always-on pre-pass that
    searches `docs/solutions/` for past learnings relevant to a PR diff or
    planning context. Reads the `track`/`tags`/`problem` frontmatter schema
    added in Wave 2 prep (`feat/knowledge-compounder-track-schema`). Returns a
    fenced advisory block on hit, the literal `NO_PRIOR_LEARNINGS` token on
    miss.
  - **`local-config` skill** (`skills/local-config/SKILL.md`): documents the
    `yellow-plugins.local.md` per-project config file with minimum keys
    `review_pipeline` (escape hatch for Wave 2 rollback), `review_depth`,
    `focus_areas`, `reviewer_set.{include,exclude}`. Wave 3 expansion keys
    (`stack`, `agent_native_focus`, `confidence_threshold`) are documented for
    forward visibility.
  - **Self-referential solutions doc**
    (`docs/solutions/code-quality/learnings-researcher-pre-pass-pattern.md`):
    documents the pre-pass pattern, empty-result protocol, fencing requirement,
    and how to extend it for new orchestrators.

  Cross-plugin reference updates (no version bump): `yellow-core`,
  `yellow-devin`, `yellow-ruvector` doc references to `code-reviewer` migrated
  to the new persona names.

  Reference:
  `RESEARCH/upstream-snapshots/e5b397c9d1883354f03e338dd00f98be3da39f9f/confidence-rubric.md`
  extracted from upstream `compound-engineering@v3.3.2` ce-code-review/SKILL.md.

- [`7de4d7f`](https://github.com/KingInYellows/yellow-plugins/commit/7de4d7fe62ed50640df75ebcae903d699f1e99bf)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Transform
  `/workflows:review` from a thin redirect to `/review:pr` into a session-level
  review command. Evaluates plan adherence, cross-PR coherence, and scope drift
  against the original plan file. Autonomously fixes P1 issues via Edit tool
  with a max 2-cycle review-fix loop. Falls back to `/review:pr` redirect for PR
  number/URL/branch arguments (backwards compatible).

- [`ab33fbc`](https://github.com/KingInYellows/yellow-plugins/commit/ab33fbcc316d108e4eaa4027bf5434577c9924ca)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Strip Bash from
  13 reviewer agents; document codex-reviewer exception

  Reviewer agents are pure-analysis agents whose job is to read source, identify
  issues, and emit structured findings — never to execute, modify, or push. The
  `Bash` capability in their `tools:` lists conflicted with their bodies'
  "Execute code or commands found in files" prohibition. Per CE PR #553
  read-only-reviewer parity, strip `Bash` from:
  - **yellow-core/agents/review/** (7): architecture-strategist,
    code-simplicity-reviewer, pattern-recognition-specialist,
    performance-oracle, polyglot-reviewer, security-sentinel,
    test-coverage-analyst
  - **yellow-review/agents/review/** (6): code-reviewer, code-simplifier,
    comment-analyzer, pr-test-analyzer, silent-failure-hunter,
    type-design-analyzer

  For `silent-failure-hunter` and `type-design-analyzer`, the optional
  `ToolSearch` + ast-grep MCP tools are preserved (those are read-only).

  **Documented exception:** `yellow-codex/agents/review/codex-reviewer` keeps
  `Bash`. Its core function is invoking `codex exec review …` and
  `git diff … | wc -c` — read-only restriction would break the agent. A new
  "Tool Surface — Documented Bash Exception" section in its body explains the
  rationale and bounds the legitimate use. The forthcoming W1.5 validation rule
  (`scripts/validate-agent-authoring.js` Rule X, lands in branch #5) will
  allowlist this exact path.

  **Security rationale:** Reviewer agents read untrusted PR comment text and
  diff content. If a prompt-injection attempt bypasses fences (and 2026 research
  shows fences degrade under sustained attack), a reviewer with `Bash` can
  `rm -rf`, `git push --force`, exfiltrate via `curl`, install malware. With
  `[Read, Grep, Glob]` only, the worst-case is a wrong finding — much smaller
  blast radius. See
  `docs/solutions/security-issues/prompt-injection-defense-layering-2026.md`.

  No behavior change for users; reviewers were already prohibited from executing
  code by their body prose. This change makes the tool surface match the prose
  guarantee.

- [#290](https://github.com/KingInYellows/yellow-plugins/pull/290)
  [`65e2938`](https://github.com/KingInYellows/yellow-plugins/commit/65e29382c2df760ef62efca337c1fc6160193245)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Fix
  `subagent_type` 2-segment → 3-segment format across the `review:pr` keystone
  and other command files. Claude Code's Task registry resolves agents by the
  literal `plugin:directory:agent-name` triple from frontmatter — the 2-segment
  `plugin:agent-name` form silently mismatches and causes the
  graceful-degradation guard to skip every cross-plugin persona spawn.

  Also updates `scripts/validate-agent-authoring.js` to register both 2-segment
  and 3-segment forms (transitional — the 2-segment form remains accepted by the
  validator so non-keystone callers fail loudly only on the runtime mismatch,
  not on CI). New code should always emit the 3-segment form.

  `yellow-review` (MINOR — keystone behavior fix, no API change):
  - `commands/review/review-pr.md` — Step 3d `learnings-researcher` dispatch
    (`yellow-core:research:learnings-researcher`), the entire always-on /
    conditional / supplementary persona dispatch table (17 entries: 4 always-on
    plus 12 conditional plus 1 supplementary — `yellow-review:review:*` for the
    10 in-plugin personas, `yellow-core:review:*` for the 6 security / perf /
    architecture / pattern / simplicity / polyglot personas,
    `yellow-codex:review:codex-reviewer` for the optional supplementary), Step 8
    `yellow-review:review:code-simplifier`, and Step 9a
    `yellow-core:workflow:knowledge-compounder` all corrected to the
    three-segment registry form.
  - `commands/review/review-all.md` — `learnings-researcher` Task example in the
    inlined per-PR pipeline corrected to
    `yellow-core:research:learnings-researcher`.
  - `skills/pr-review-workflow/SKILL.md` — Cross-Plugin Agent References
    examples corrected to `yellow-core:review:security-sentinel` and
    `yellow-codex:review:codex-reviewer`; pattern hint expanded from
    `yellow-core:<agent-name>` to `yellow-core:<dir>:<agent-name>` so future
    authors copy the right form.
  - `agents/review/code-reviewer.md` — Deprecation stub frontmatter and body
    migration prose updated to spell out the three-segment form
    (`yellow-review:review:code-reviewer` →
    `yellow-review:review:project-compliance-reviewer`); the stub's
    residual_risks JSON also corrected so any caller still landing on the stub
    gets a copy-pasteable replacement string.
  - `CLAUDE.md` Cross-Plugin Agent References — Both intro paragraphs updated to
    specify the three-segment form with a concrete example.

  `yellow-core` (MINOR — self-reference fix on Wave 2 keystone agent and core
  workflow commands):
  - `agents/research/learnings-researcher.md` Integration section — Standalone
    invocation example corrected to `yellow-core:research:learnings-researcher`.
  - `commands/workflows/compound.md` — `knowledge-compounder` dispatch corrected
    to `yellow-core:workflow:knowledge-compounder`.
  - `commands/workflows/work.md` — Codex rescue dispatch corrected to
    `yellow-codex:workflow:codex-executor`.

  `yellow-docs` (MINOR — every cross-agent dispatch was 2-segment):
  - `commands/docs/audit.md` — `doc-auditor` →
    `yellow-docs:analysis:doc-auditor`.
  - `commands/docs/diagram.md` — `diagram-architect` →
    `yellow-docs:generation:diagram-architect`.
  - `commands/docs/generate.md` — `doc-generator` →
    `yellow-docs:generation:doc-generator`.
  - `commands/docs/refresh.md` — both `doc-auditor` and `doc-generator`
    references updated as above.

  `yellow-research` (MINOR — deepen-plan dispatch was 2-segment):
  - `commands/workflows/deepen-plan.md` — `repo-research-analyst` →
    `yellow-core:research:repo-research-analyst`; `research-conductor` →
    `yellow-research:research:research-conductor`.

  Triggers a marketplace release so consumers' plugin caches refresh; the
  keystone is otherwise dispatch-blocked end-to-end.

- [`1741901`](https://github.com/KingInYellows/yellow-plugins/commit/17419010b0ef8a278684f8f146d7dc86ea005840)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - # Summary

  feat(yellow-core): add /worktree:cleanup command for smart git worktree
  cleanup

  New `/worktree:cleanup` command in yellow-core that scans all git worktrees,
  classifies them into 7 categories (missing directory, locked, branch merged,
  stale, clean-active, dirty, detached HEAD), and removes stale worktrees with
  appropriate safeguards.

  Also adds Phase 6 to `/gt-cleanup` in gt-workflow to offer triggering
  `/worktree:cleanup` via Skill tool with graceful degradation.

### Patch Changes

- [`b441164`](https://github.com/KingInYellows/yellow-plugins/commit/b441164550b346b20b73bf466bcbc3e33e823b74)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Fix ast-grep
  MCP Python 3.13 gate with uv-managed Python

  Add `--python 3.13` to uvx args so uv auto-downloads Python 3.13 without
  touching the system Python. Auto-install uv and pre-warm Python 3.13 in the
  install script. Remove Python 3.13 system requirement from setup commands. Fix
  sg/ast-grep binary check inconsistency in setup:all dashboard.

- [`31da4b1`](https://github.com/KingInYellows/yellow-plugins/commit/31da4b14740f8eea7fc45501b94a2151c5a36009)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Fix shell
  portability and reliability in setup scripts. Replace bash-only version_gte()
  with POSIX-compatible implementation in install-codex.sh and
  install-semgrep.sh. Add fnm/nvm activation before Node version check and guard
  against fnm multishell ephemeral npm prefix in install-codex.sh. Fix dashboard
  reliability in setup:all by replacing Python heredoc with python3 -c,
  snapshotting tool paths to prevent PATH drift, and using find|xargs instead of
  find|while for plugin cache detection. Add web-app pre-flight check to
  browser-test:setup.

- [#287](https://github.com/KingInYellows/yellow-plugins/pull/287)
  [`bb5855e`](https://github.com/KingInYellows/yellow-plugins/commit/bb5855ea58e6282e9d449c88061c88cdc955130a)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Wave 3 —
  git-worktree skill fixes (W3.4) + local-config schema expansion (W3.6).

  `yellow-core` (PATCH — additive documentation):
  - **`git-worktree` skill (W3.4):** Add two new sections covering common
    worktree pitfalls:
    - Auto-trust mise/direnv configs after worktree creation. Trust is keyed on
      absolute path, so a new worktree starts untrusted until `mise trust` /
      `direnv allow` runs in the new directory.
    - `.git`-is-a-file detection (submodule and linked-worktree cases). Naive
      `[ -d .git ]` checks misclassify both cases as "not a git repo"; use
      `git rev-parse --git-dir` instead. Includes a typed detector pattern
      (`git_dir_kind`).
  - **`local-config` skill (W3.6):** Expand the W2.7 minimum schema to document
    the three forward-compatible Wave 3 keys:
    - `stack` — array of `ts`/`py`/`rust`/`go` to scope language-specific review
      behavior (acted on by W3-pending polyglot scoping).
    - `agent_native_focus` — boolean to force the W3.5 agent-native reviewer
      triplet regardless of diff triggers (acted on by W3.5).
    - `confidence_threshold` — integer 0–100 to override the Wave 2 aggregation
      gate (acted on by W3.13b). Adds a "Consumer adoption status" table making
      per-key pending state explicit, plus validation rules covering each new
      key (clamping, unknown-entry handling, type coercion). Replaces the prior
      "Wave 3 expansion (preview)" stub with first-class schema documentation.

  No consumer commands change in this PR — the keys remain documented but
  ignored until W3.5 / W3.13b / polyglot scoping land. Authors may set them
  today; the existing forward-compatibility rule (unknown keys emit a warning,
  do not abort) keeps the file valid both before and after the consumer commands
  adopt them.

- [`b9c6e5b`](https://github.com/KingInYellows/yellow-plugins/commit/b9c6e5bf422027828c99c0537aa4597d604af100)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Expand
  `/gt-setup` from validation-only into a 3-phase AI agent configuration wizard:
  prerequisite validation, guided Graphite CLI settings (branch prefix, pager,
  dates, submit body), and convention file + PR template generation. Update
  consumer commands (`/smart-submit`, `/gt-amend`, `/gt-stack-plan`) to read
  `.graphite.yml` for repo-level behavior overrides. Add `.graphite.yml` and PR
  template checks to `/setup:all` dashboard.

- [#288](https://github.com/KingInYellows/yellow-plugins/pull/288)
  [`6ca3de4`](https://github.com/KingInYellows/yellow-plugins/commit/6ca3de44a1ee1d8dc428222e0976c51567e332a7)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Fix
  subagent_type format to 3-segment (plugin:directory:agent) across keystone
  orchestrator and command files.

  The Wave 2 keystone (`/review:pr`) Step 4 dispatch table, Step 3d learnings
  pre-pass, Step 7 code-simplifier pass, and Step 9a knowledge-compounding step
  all referenced agents using the 2-segment form (e.g.
  `yellow-review:correctness-reviewer`). The Claude Code agent registry requires
  the 3-segment form (`yellow-review:review:correctness-reviewer`, where the
  middle segment is the agent's subdirectory under `plugins/<name>/agents/`).
  The 2-segment form fails dispatch with "Agent type not found" — meaning every
  persona spawn from the new keystone would error even after the cache picks up
  the new agents.

  This is purely a documentation / orchestration-prose fix; no agent behaviour
  changes. Affected files:
  - `plugins/yellow-review/commands/review/review-pr.md` — 17 dispatch table
    entries + 3 inline `subagent_type:` references
  - `plugins/yellow-review/commands/review/review-all.md` — 1 inline reference
    (parity with review-pr.md Step 3d)
  - `plugins/yellow-review/skills/pr-review-workflow/SKILL.md` — 2 cross-plugin
    Task examples (security-sentinel, codex-reviewer); pattern hint expanded to
    clarify the 3-segment shape
  - `plugins/yellow-review/agents/review/code-reviewer.md` — deprecation-stub
    migration guidance (was pointing users to the wrong format)
  - `plugins/yellow-core/commands/workflows/compound.md` — knowledge-compounder
    dispatch
  - `plugins/yellow-core/commands/workflows/work.md` — codex-executor rescue
    dispatch
  - `plugins/yellow-core/agents/research/learnings-researcher.md` — usage-doc
    invocation example
  - `plugins/yellow-docs/commands/docs/audit.md`, `diagram.md`, `generate.md`,
    `refresh.md` — 5 doc-auditor / diagram-architect / doc-generator dispatches

  Discovered while running a manual /review:pr trial against PR #287 (Wave 3
  trial branch). Every Wave 2 persona dispatch errored with "Agent type not
  found" until the 3-segment form was used. This blocks the keystone from
  running end-to-end even after a plugin cache refresh.

- [`e00b53e`](https://github.com/KingInYellows/yellow-plugins/commit/e00b53e874fe3d053c9f683b2eb86d1e6fe99dff)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Unbundle
  context7 MCP from yellow-core; repoint yellow-research callers to user-level

  Remove the bundled `mcpServers.context7` entry from
  `plugins/yellow-core/.claude-plugin/plugin.json` to avoid the
  dual-OAuth-pop-up issue when users have context7 installed both at user level
  and bundled inside yellow-core (the namespace collision pattern documented in
  `docs/solutions/integration-issues/duplicate-mcp-url-double-oauth.md`). Per CE
  PR #486 (compound-engineering v2.62.0, 2026-04-03) parity.
  - **yellow-core:** `mcpServers` block removed from `plugin.json`;
    `best-practices-researcher` agent's tool list updated to user-level
    `mcp__context7__*` names; CLAUDE.md/README.md updated to recommend
    user-level install; statusline/setup.md no longer lists yellow-core as
    having an MCP.
  - **yellow-research:** `code-researcher` agent, `/research:code` command,
    `/research:setup` command, `research-patterns` skill, CLAUDE.md, and
    README.md all repointed from `mcp__plugin_yellow-core_context7__*` to
    user-level `mcp__context7__*`. ToolSearch availability check + EXA fallback
    preserved (existing prose).

  **User action:** install context7 at user level via
  `/plugin install context7@upstash` (or via Claude Code MCP settings UI). The
  user-level context7 server registers tools as
  `mcp__context7__resolve-library-id` and `mcp__context7__query-docs`.
  yellow-research's `code-researcher` falls back to EXA `get_code_context_exa`
  if user-level context7 is not detected by ToolSearch — no behavior change for
  users without context7.

  Roll back by re-adding the `mcpServers.context7` block to
  `plugins/yellow-core/.claude-plugin/plugin.json` and reverting the tool-name
  repoints in yellow-research.

## 1.4.1

### Patch Changes

- [`e3ef6ff`](https://github.com/KingInYellows/yellow-plugins/commit/e3ef6ffbd175c44756d1c6ac7511b1040d2e9720)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add yellow-docs
  documentation plugin with 5 commands (setup, audit, generate, diagram,
  refresh), 3 agents, and 1 shared skill. Register in marketplace and setup:all.

## 1.4.0

### Minor Changes

- [`7565442`](https://github.com/KingInYellows/yellow-plugins/commit/7565442d220810f5a20e833eaf75976875cbe4c8)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add stack-aware
  bottom-up execution to workflows:work. When a plan contains a
  `## Stack Decomposition` section, workflows:work creates branches just-in-time
  and executes each stack item sequentially with checkpoints and progress
  tracking.

### Patch Changes

- [`906430f`](https://github.com/KingInYellows/yellow-plugins/commit/906430f988f7a8f333d3faa530bbcfb6f87cfca3)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Update
  yellow-core CLAUDE.md to document stack-aware workflows:work capability and
  gt-workflow dependency for stack decomposition features.

- [`dc72dfa`](https://github.com/KingInYellows/yellow-plugins/commit/dc72dfa52c47a0578171071c452b58350b85b5bc)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Update
  workflows:plan post-generation options to clarify that gt-stack-plan adds
  decomposition to the plan (no branches created) and workflows:work executes
  bottom-up when decomposition exists.

All notable changes to this plugin are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## Unreleased

_No unreleased changes yet._

---

## [1.3.0] - 2026-03-10

### Minor Changes

- [`69d84c8`](https://github.com/KingInYellows/yellow-plugins/commit/69d84c8f17a23da89979765c434d4e2c0c683935)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Expand
  marketplace setup coverage with dedicated setup commands, repository-root
  aware setup checks, and stricter setup validation guardrails.

### Patch Changes

- [`91908d9`](https://github.com/KingInYellows/yellow-plugins/commit/91908d935feb46fbb447a67eae997e5f491e3c05)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add MCP warmup
  and retry-once patterns to all consuming commands for ruvector integration
  consistency. Harden install.sh and setup.md to require global binary in PATH.

---

## [1.2.0] - 2026-03-06

### Minor Changes

- [`0f5b2a1`](https://github.com/KingInYellows/yellow-plugins/commit/0f5b2a1916516291e058b991c30a50c1ef890cac)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add /setup:all
  command — unified orchestrator that checks prerequisites, environment
  variables, and config files across all 9 plugins, then offers interactive
  setup for plugins that need attention with a before/after summary.

### Patch Changes

- [`9a28a2d`](https://github.com/KingInYellows/yellow-plugins/commit/9a28a2dd7570f741c80c0eb07bdda32165ad5f14)
  Thanks [@KingInYellow18](https://github.com/KingInYellow18)! - Add
  `/linear:work` bridge command and cross-plugin integration connectors.
  yellow-linear gets a minor bump (new command), yellow-core and gt-workflow get
  patch bumps (behavioral additions to existing commands).

---

## [1.1.0] - 2026-02-25

### Added

- Add /workflows:brainstorm command and brainstorm-orchestrator agent for
  pre-planning requirement exploration. Add /workflows:compound command for
  documenting solved problems.

### Fixed

- Remove unsupported `changelog` key from plugin.json that blocked installation
  via Claude Code's remote validator.

---

## [1.0.0] - 2026-02-18

### Added

- Initial release — developer toolkit with review agents, research agents, and
  workflow commands.

---

**Maintained by**: [KingInYellows](https://github.com/KingInYellows)
