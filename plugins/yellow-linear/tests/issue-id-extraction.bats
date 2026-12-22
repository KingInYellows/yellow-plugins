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

# The Step 1 block of /linear:delegate, from the extraction to its format check.
delegate_id() {
  local block
  block=$(awk '/^ISSUE_ID=\$\(printf .*ARGUMENTS/ { on = 1 } on && /^```/ { exit } on' "$DELEGATE_MD")
  [ -n "$block" ] || return 1
  ARGUMENTS="$1"
  TEST_BRANCH="${2:-}"
  eval "$block"
  printf '%s' "$ISSUE_ID"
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
skill_id() { branch_id "$SKILL_MD" '^issue_id="\$\(printf' branch_name issue_id "$1"; }

@test "/linear:delegate CLAUDE-216 resolves CLAUDE-216" {
  [ "$(delegate_id 'CLAUDE-216')" = "CLAUDE-216" ]
  [ "$(delegate_id '--provider agy CLAUDE-216')" = "CLAUDE-216" ]
}

@test "/linear:delegate accepts 2 to 7 letter keys and falls back to the branch" {
  [ "$(delegate_id 'MS-54')" = "MS-54" ]
  [ "$(delegate_id 'ABCDEFG-123456')" = "ABCDEFG-123456" ]
  [ "$(delegate_id '' 'feat/CLAUDE-216-thin-spines')" = "CLAUDE-216" ]
}

@test "/linear:delegate leaves an over-long key or number unresolved" {
  [ -z "$(delegate_id 'ABCDEFGH-12')" ]
  [ -z "$(delegate_id 'CLAUDE-1234567')" ]
}

@test "/linear:delegate never swaps a malformed ID for the branch's issue" {
  [ -z "$(delegate_id 'CLAUDE-1234567' 'feat/ENG-42-fix')" ]
  [ -z "$(delegate_id 'ABCDEFGH-12 --provider agy' 'feat/ENG-42-fix')" ]
  [ "$(delegate_id '--provider agy' 'feat/ENG-42-fix')" = "ENG-42" ]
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
  [ "${#patterns[@]}" -eq 4 ]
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
