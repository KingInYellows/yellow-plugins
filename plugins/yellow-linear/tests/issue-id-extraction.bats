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
delegate_line() {
  local out
  out=$(delegate_block "${@:2}" | grep "^${1}=") || return 1
  printf '%s' "${out#*=}"
}
delegate_id() { delegate_line issue_id "$@"; }
delegate_candidate() { delegate_line branch_candidate "$@"; }
# `[ -z "$(...)" ]` hides a failed helper, so negative checks go through this.
delegate_empty() { # id|candidate, branch
  local got
  got=$("delegate_$1" "$2") && [ -z "$got" ] || { echo "$2: ${got-}"; return 1; }
}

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
# The one block of /flow:work that sets BRANCH_CANDIDATE, run on a branch name.
# Fails when there is no such block, more than one, or no candidate line.
work_candidate() {
  local block out
  block=$(awk '/^ *```/ { if (on && buf ~ /BRANCH_CANDIDATE=/) { n++; hit = buf } on = !on; buf = ""; next }
    on { buf = buf $0 "\n" } END { if (n != 1) exit 1; printf "%s", hit }' "$WORK_MD") || return 1
  TEST_BRANCH="$1"
  out=$(eval "$block" | grep '^branch_candidate=') || return 1
  printf '%s' "${out#*=}"
}
# Its candidate must be the given value; a missing line is never "no candidate".
is_candidate() { # expected value, branch
  local got
  got=$(work_candidate "$2") && [ "$got" = "$1" ] || { echo "$2: ${got-}"; return 1; }
}
skill_id() { branch_id "$SKILL_MD" '^issue_id="\$\(printf' branch_name issue_id "$1"; }

@test "/linear:delegate reads a whole ID from the branch" {
  [ "$(delegate_id 'feat/CLAUDE-216-thin-spines')" = "CLAUDE-216" ]
  [ "$(delegate_id 'feat/MS-54')" = "MS-54" ]
  [ "$(delegate_id 'ABCDEFG-123456')" = "ABCDEFG-123456" ]
  delegate_empty id 'ABCDEFGH-12'
  delegate_empty id 'CLAUDE-1234567'
}

@test "the /linear:delegate block reports both values" {
  [ "$(delegate_block 'main')" = $'issue_id=\nbranch_candidate=' ]
}

@test "the /linear:delegate helpers fail on a missing block or line" {
  DELEGATE_MD="$BATS_TEST_TMPDIR/broken.md"
  printf 'no block here\n' >"$DELEGATE_MD"
  run delegate_empty id main
  [ "$status" -ne 0 ]
  printf 'BRANCH=x\n```\n' >"$DELEGATE_MD"
  run delegate_empty candidate main
  [ "$status" -ne 0 ]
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
    delegate_empty id "$branch"
    [ "$(delegate_candidate "$branch")" = "CLAUDE-444" ]
  done
  [ "$(delegate_id 'feat/CLAUDE-216-x')" = "CLAUDE-216" ]
  delegate_empty candidate 'feat/CLAUDE-216-x'
}

@test "/linear:delegate finds no candidate elsewhere in a branch name" {
  for branch in 'main' 'fix/see-claude-444' 'claude-444/fix' 'fix/abcdefgh-12' \
    'fix/claude-1234567' 'fix/claude-444x' 'claude/project-thread-hw3cu4'; do
    delegate_empty candidate "$branch"
  done
}

@test "/flow:work offers a lowercase branch ID only as a candidate" {
  for branch in 'feature/claude-444-linear-issue-id' 'claude-444' 'kiy/feature/claude-444-x'; do
    [ -z "$(work_id "$branch")" ]
    is_candidate CLAUDE-444 "$branch"
  done
  for branch in 'main' 'feat/CLAUDE-216-x' 'fix/see-claude-444' 'claude-444/fix' 'fix/abcdefgh-12' 'fix/claude-444x'; do
    is_candidate '' "$branch"
  done
}

@test "/flow:work ignores an uppercase ID outside the closing-line position" {
  [ -z "$(work_id 'team/CLAUDE-123/claude-444-title')" ]
  is_candidate CLAUDE-444 'team/CLAUDE-123/claude-444-title'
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

@test "/flow:work asks its Closes question once, and only for a single branch" {
  text=$(tr '\n' ' ' <"$WORK_MD" | tr -s ' ')
  [[ "$text" == *'In single-branch mode there is no stack to place the line by'*'ask once with `AskUserQuestion` whether this branch completes the issue'* ]]
  [ "$(grep -o 'whether this branch completes the issue' <<<"$text" | wc -l)" -eq 1 ]
  [[ "$text" == *'Ask once per branch and keep the answer for the whole run'* ]]
}

@test "/flow:work passes the settled line to either submit skill" {
  text=$(tr '\n' ' ' <"$WORK_MD" | tr -s ' ')
  for form in 'part-of <ISSUE-ID>' 'closes <ISSUE-ID>' 'none'; do
    [[ "$text" == *"\`--linear-line <branch> $form\`"* ]] || { echo "$form"; false; }
  done
  [[ "$text" == *'`skill: "gt-workflow:smart-submit"` and those `args`'* ]]
  [[ "$text" == *'`skill: "github-stack-submit"` (`github-workflow` plugin) and those `args`'* ]]
  # A refusal is final: neither the checkout nor the fallback may replace it.
  [[ "$text" == *'`<branch>` is the branch that the line was settled for'*'do not put the line on that branch'* ]]
  [[ "$text" == *'If the skill ran and then stopped or failed, do not submit another way'* ]]
  [ "$(grep -o 'Only if the skill cannot be loaded' <<<"$text" | wc -l)" -eq 2 ]
  [[ "$text" == *'when the settled line is not there, tell the user which line is missing'* ]]
}

@test "both submit skills take the settled line and refuse one that does not fit" {
  for f in gt-workflow/skills/smart-submit gt-workflow/codex/skills/smart-submit \
    github-workflow/skills/github-stack-submit; do
    text=$(tr '\n' ' ' <"$PLUGINS/$f/SKILL.md" | tr -s ' ')
    [[ "$text" == *'`--linear-line <branch> part-of|closes <ISSUE-ID>` or `--linear-line <branch> none`'* ]] || { echo "$f"; false; }
    # The check stands before the first command that stages a file.
    before=${text%%'git add -- "'*}
    [[ "$before" == *'With `--linear-line`, check it now'*'git branch --show-current'*'`<branch>` is the trunk'*'the ID after `part-of` or `closes` does not match `^[A-Z]{2,7}-[0-9]{1,6}$`, stop, commit nothing'*'`none` takes no ID'* ]] || { echo "$f: check"; false; }
    [[ "$text" == *'`Part of <ISSUE-ID>`'*'`Closes <ISSUE-ID>`'* ]] || { echo "$f: lines"; false; }
  done
}

@test "/flow:work reviews the top PR by number and settles a revised stack again" {
  text=$(tr '\n' ' ' <"$WORK_MD" | tr -s ' ')
  [[ "$text" == *'with the number of the top PR, not the PR of the branch that is checked out'* ]]
  [[ "$text" == *"In stack mode use the top PR's number from Phase 4 instead and skip this call"* ]]
  [[ "$text" == *"Keep an earlier answer only when both the item's branch and its ID are unchanged"* ]]
  [[ "$text" == *'When a submitted PR now has the wrong line'* ]]
}

@test "every copy of the lowercase-ID pattern is the same" {
  # yellow-core cannot load a file from yellow-linear, so the copies are pinned.
  line() { grep -E '^ *BRANCH_CANDIDATE=\$\(' "$1" | sed 's/^ *//'; }
  [ "$(line "$WORK_MD" | grep -c .)" -eq 1 ]
  [ "$(line "$WORK_MD")" = "$(line "$DELEGATE_MD")" ]
  pattern='[A-Za-z]{2,7}-[0-9]{1,6}'
  [[ "$(line "$WORK_MD")" == *"'^$pattern(-|\$)'"* ]]
  grep -qF "\`$pattern\` followed by" "$SKILL_MD"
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
  [[ "$text" == *"don't comment on an issue found this way."* ]]
  # A lowercase match needs the user's word on both the issue and the PR.
  [[ "$text" == *'Use it only if the request also says that the user confirmed it and names the PR number'* ]]
  [[ "$text" == *'If the request names a PR number and `number` is a different one'*'stop without commenting'* ]]
  [[ "$text" == *'only if the issue is still in the current status and that id is still <new status>'* ]]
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
