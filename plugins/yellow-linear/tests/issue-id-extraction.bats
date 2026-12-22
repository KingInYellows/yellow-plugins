#!/usr/bin/env bats
# Runs the issue-ID extraction lines as written in the shipped Markdown, so a
# team key of up to seven letters resolves whole and a longer one is not cut.

setup() {
  PLUGINS="$(cd "$BATS_TEST_DIRNAME/../.." && pwd)"
  DELEGATE_MD="$PLUGINS/yellow-linear/commands/linear/delegate.md"
  WORK_MD="$PLUGINS/yellow-core/commands/flow/work.md"
  SKILL_MD="$PLUGINS/yellow-linear/skills/linear-workflows/SKILL.md"
  # Stand in for `git branch --show-current`.
  git() { printf '%s\n' "$TEST_BRANCH"; }
  TEST_BRANCH=""
}

# The Step 1 block of /linear:delegate, run on a branch name. Prints its
# issue_id= and branch_candidate= lines.
delegate_block() {
  local block
  block=$(awk '/^BRANCH=/ { on = 1 } on && /^```/ { exit } on' "$DELEGATE_MD")
  [ -n "$block" ] || return 1
  TEST_BRANCH="${1:-}"
  eval "$block"
}
# Fail when the line is missing, so an empty value is never a broken block.
delegate_line() { delegate_block "${@:2}" | grep "^${1}=" | cut -d= -f2-; }
delegate_id() { delegate_line issue_id "$@"; }
delegate_candidate() { delegate_line branch_candidate "$@"; }

# The one extraction line of a file, run against a branch name.
branch_id() { # file, regex for the line, input variable, output variable, branch
  local line
  line=$(grep -E "$2" "$1" | sed 's/^[[:space:]]*//')
  [ "$(printf '%s\n' "$line" | grep -c .)" -eq 1 ] || return 1
  printf -v "$3" '%s' "$5"
  eval "$line"
  printf '%s' "${!4}"
}
work_id() { branch_id "$WORK_MD" '^ *ISSUE_ID=\$\(printf' BRANCH ISSUE_ID "$1"; }
work_candidate() { # the whole Phase 4 block, run on a branch name
  local block
  block=$(awk '/^ *BRANCH=/ { on = 1 } on && /^ *```/ { exit } on' "$WORK_MD")
  [ -n "$block" ] || return 1
  TEST_BRANCH="$1"
  eval "$block" | grep '^branch_candidate=' | cut -d= -f2-
}
skill_id() { branch_id "$SKILL_MD" '^issue_id="\$\(printf' branch_name issue_id "$1"; }

@test "/linear:delegate reads a whole ID from the branch" {
  [ "$(delegate_id 'feat/CLAUDE-216-thin-spines')" = "CLAUDE-216" ]
  [ "$(delegate_id 'feat/MS-54')" = "MS-54" ]
  [ "$(delegate_id 'ABCDEFG-123456')" = "ABCDEFG-123456" ]
  [ -z "$(delegate_id 'ABCDEFGH-12')" ]
  [ -z "$(delegate_id 'CLAUDE-1234567')" ]
}

@test "the /linear:delegate block reports both values" {
  [ "$(delegate_block 'main')" = $'issue_id=\nbranch_candidate=' ]
}

@test "/linear:delegate keeps its argument out of the shell" {
  # Claude Code pastes $ARGUMENTS into the text, so in a shell block an
  # argument could end a quote or a heredoc and run as code.
  ! awk '/^ *```/ { on = !on; next } on' "$DELEGATE_MD" | grep -F 'ARGUMENTS'
}

@test "/linear:delegate takes only one whole ID as its argument" {
  text=$(tr '\n' ' ' <"$DELEGATE_MD" | tr -s ' ')
  [[ "$text" == *'exactly one ID matching `^[A-Z]{2,7}-[0-9]{1,6}$`'* ]]
  [[ "$text" == *"Never cut it to a shorter ID or use the branch's issue instead"* ]]
}

@test "/linear:delegate offers a lowercase branch ID only as a candidate" {
  for branch in 'feature/claude-444-linear-issue-id' 'claude-444' 'kiy/feature/claude-444-x'; do
    [ -z "$(delegate_id "$branch")" ]
    [ "$(delegate_candidate "$branch")" = "CLAUDE-444" ]
  done
  [ "$(delegate_id 'feat/CLAUDE-216-x')" = "CLAUDE-216" ]
  [ -z "$(delegate_candidate 'feat/CLAUDE-216-x')" ]
}

@test "/linear:delegate finds no candidate elsewhere in a branch name" {
  for branch in 'main' 'fix/see-claude-444' 'claude-444/fix' 'fix/abcdefgh-12' \
    'fix/claude-1234567' 'fix/claude-444x' 'claude/project-thread-hw3cu4'; do
    [ -z "$(delegate_candidate "$branch")" ] || { echo "$branch"; false; }
  done
}

@test "/flow:work offers a lowercase branch ID only as a candidate" {
  for branch in 'feature/claude-444-linear-issue-id' 'claude-444' 'kiy/feature/claude-444-x'; do
    [ -z "$(work_id "$branch")" ]
    [ "$(work_candidate "$branch")" = "CLAUDE-444" ]
  done
  for branch in 'main' 'feat/CLAUDE-216-x' 'fix/see-claude-444' 'claude-444/fix' 'fix/abcdefgh-12' 'fix/claude-444x'; do
    [ -z "$(work_candidate "$branch")" ] || { echo "$branch"; false; }
  done
}

@test "/flow:work ignores an uppercase ID outside the closing-line position" {
  [ -z "$(work_id 'team/CLAUDE-123/claude-444-title')" ]
  [ "$(work_candidate 'team/CLAUDE-123/claude-444-title')" = "CLAUDE-444" ]
  for branch in 'CLAUDE-123/fix' 'fix/see-CLAUDE-123' 'fix/CLAUDE-123x'; do
    [ -z "$(work_id "$branch")" ] || { echo "$branch"; false; }
  done
  text=$(tr '\n' ' ' <"$WORK_MD" | tr -s ' ')
  [[ "$text" == *"Sync only the issue that the closing line uses. In stack mode that is the stack item's \`Linear:\` field"* ]]
}

@test "/flow:work lets stack position pick the word and asks once" {
  text=$(tr '\n' ' ' <"$WORK_MD" | tr -s ' ')
  [[ "$text" == *'In stack mode the position below decides the word, so ask only whether the ID is right or the item gets no line.'* ]]
  [[ "$text" == *'Before the first item, settle the Linear line of every stack item'* ]]
  [[ "$text" == *'in stack mode the line settled for this item, otherwise the single-branch one'* ]]
  [[ "$text" == *'when `smart-submit` reaches the same question there, use the recorded answer instead of asking again'* ]]
}

@test "/flow:work checks out each stack item before it syncs the issue" {
  text=$(tr '\n' ' ' <"$WORK_MD" | tr -s ' ')
  [[ "$text" == *"check out the item's branch first with the provider's checkout"* ]]
  [[ "$text" == *'Sync only when `git branch --show-current` prints that branch; otherwise skip the item'* ]]
  [[ "$text" == *'If neither the `Linear:` field nor the branch gives an issue ID, skip this step'* ]]
}

@test "/flow:work syncs a lowercase candidate only after the user confirms it" {
  text=$(tr '\n' ' ' <"$WORK_MD" | tr -s ' ')
  [[ "$text" == *'Use it as the issue ID only if the user confirmed it for the closing line, or confirms it now through `AskUserQuestion`'* ]]
}

@test "each reader of a lowercase branch ID checks it with get_issue" {
  for f in skills/linear-workflows/SKILL.md commands/linear/delegate.md commands/linear/sync.md \
    agents/workflow/linear-issue-loader.md agents/workflow/linear-pr-linker.md; do
    text=$(tr '\n' ' ' <"$PLUGINS/yellow-linear/$f" | tr -s ' ')
    [[ "$text" == *'such as `fix-12`'*'get_issue'* || "$text" == *'(`fix-12`, `utf-8-bom`)'*'get_issue'* ]] || { echo "$f"; false; }
  done
}

@test "linear-pr-linker proposes a status change and cannot make one" {
  agent="$PLUGINS/yellow-linear/agents/workflow/linear-pr-linker.md"
  tools=$(awk '/^tools:/ { on = 1; next } /^---/ && on { exit } on' "$agent")
  [[ "$tools" == *save_comment* ]]
  [[ "$tools" != *save_issue* ]]
  [[ "$tools" != *AskUserQuestion* ]]
  grep -qF 'Proposed, not applied:' "$agent"
  text=$(tr '\n' ' ' <"$agent" | tr -s ' ')
  [[ "$text" == *"don't comment on an issue found this way. Report only its ID"* ]]
}

@test "/flow:plan keeps only whole issue IDs" {
  text=$(tr '\n' ' ' <"$PLUGINS/yellow-core/commands/flow/plan.md" | tr -s ' ')
  [[ "$text" == *'`[A-Z]{2,7}-[0-9]{1,6}` with no letter or digit directly before or after; drop an over-long one, never shorten it'* ]]
}

@test "the branch extraction in /flow:work and the skill keeps the whole key" {
  for fn in work_id skill_id; do
    [ "$($fn 'fix/MS-54-login')" = "MS-54" ]
    [ "$($fn 'fix/CLAUDE-216-thin-spines')" = "CLAUDE-216" ]
    [ "$($fn 'CLAUDE-216')" = "CLAUDE-216" ]
    [ "$($fn 'fix/ABCDEFG-9')" = "ABCDEFG-9" ]
  done
}

@test "the branch extraction never cuts an over-long key or number" {
  for fn in work_id skill_id; do
    [ -z "$($fn 'fix/ABCDEFGH-12-login')" ]
    [ -z "$($fn 'fix/CLAUDE-1234567-login')" ]
    [ -z "$($fn 'main')" ]
  done
}

@test "delegate.md's later format checks accept 7 letters and refuse 8" {
  mapfile -t patterns < <(grep -oE "grep -qE '\^\[A-Z\][^']*'" "$DELEGATE_MD" | sed "s/^grep -qE '//; s/'\$//")
  [ "${#patterns[@]}" -eq 3 ]
  for p in "${patterns[@]}"; do
    printf 'ABCDEFG-12' | grep -qE "$p"
    run grep -qE "$p" <<<'ABCDEFGH-12'
    [ "$status" -eq 1 ]
  done
}

@test "no shipped file keeps the five-letter limit" {
  run grep -rnF --include='*.md' --exclude='CHANGELOG.md' '[A-Z]{2,5}-[0-9]' "$PLUGINS"
  [ "$status" -eq 1 ]
}
