#!/usr/bin/env bats
# The Linear closing-line ID rule is written out in each place that cannot call
# Linear (gt-workflow cannot depend on yellow-linear at runtime), so this test
# pins every copy to the one wording in the linear-workflows skill.

PLUGINS="$(cd "$BATS_TEST_DIRNAME/../.." && pwd)"

flat() { tr '\n' ' ' <"$1" | tr -s ' '; }

RULE='Take the Linear ID only from the last path segment of the branch name, which must start with `[A-Z]{2,7}-[0-9]{1,6}` followed by `-` or the end of the name, or from the stack item'"'"'s `Linear:` field; ignore IDs mentioned anywhere else.'

LOWERCASE_RULE='In that same position a lowercase ID, as in the branch names Linear copies (`claude-444-short-title`), counts only after the user confirms it: uppercase it and ask through `AskUserQuestion` whether the commit is `Part of` it, `Closes` it or gets no line, and write no line without that answer.'

@test "the skill, smart-submit and /flow:work carry the same lowercase-ID rule" {
  for f in \
    "$PLUGINS/yellow-linear/skills/linear-workflows/SKILL.md" \
    "$PLUGINS/gt-workflow/skills/smart-submit/SKILL.md" \
    "$PLUGINS/gt-workflow/codex/skills/smart-submit/SKILL.md" \
    "$PLUGINS/yellow-core/commands/flow/work.md"; do
    [[ "$(flat "$f")" == *"$RULE $LOWERCASE_RULE"* ]] || { echo "rule missing or reworded in $f"; false; }
  done
}

@test "the skill, smart-submit and /flow:work carry the same ID-sourcing rule" {
  for f in \
    "$PLUGINS/yellow-linear/skills/linear-workflows/SKILL.md" \
    "$PLUGINS/gt-workflow/skills/smart-submit/SKILL.md" \
    "$PLUGINS/yellow-core/commands/flow/work.md"; do
    [[ "$(flat "$f")" == *"$RULE"* ]] || { echo "rule missing or reworded in $f"; false; }
  done
}

@test "the generated Codex copy of smart-submit carries the same rule" {
  [[ "$(flat "$PLUGINS/gt-workflow/codex/skills/smart-submit/SKILL.md")" == *"$RULE"* ]]
}

@test "no writer still takes the ID from the user's request or writes Closes by default" {
  for f in "$PLUGINS/gt-workflow/skills/smart-submit/SKILL.md" "$PLUGINS/yellow-core/commands/flow/work.md"; do
    t=$(flat "$f")
    [[ $t != *"or the user's request carries a Linear issue ID"* ]]
    [[ $t != *"end the body with \`Closes <ISSUE-ID>\`, using"* ]]
  done
}

@test "gt-amend reads the current message and only keeps an existing line" {
  t=$(flat "$PLUGINS/gt-workflow/skills/gt-amend/SKILL.md")
  [[ $t == *'read the current one with `git log -1 --format=%B`'* ]]
  [[ $t == *"never adds one"* ]]
}

@test "smart-submit asks its Linear questions as a numbered list on Codex" {
  for f in "$PLUGINS"/gt-workflow/{,codex/}skills/smart-submit/SKILL.md; do
    t=$(flat "$f")
    [[ $t == *'Both questions here use `AskUserQuestion`. On Codex, which lacks that tool, present the same options as a numbered list'* ]]
    [[ $t == *"On \`known_key=no\`, don't ask: add no line"*'On `yes` or `unknown`, ask.'* ]]
  done
}

# The known-key block of smart-submit, run for a key in the current repository.
known_key() {
  local block
  block=$(awk '/^```bash$/{on=1;buf="";next} /^```$/{if(on && buf ~ /known_key=/){printf "%s", buf; exit} on=0} on{buf=buf $0 "\n"}' \
    "$PLUGINS/gt-workflow/skills/smart-submit/SKILL.md" | sed "s|^key=.*|key='$1'|")
  [ -n "$block" ] || return 1
  PATH="$BATS_TEST_TMPDIR/bin:$PATH" bash -c "$block"
}

@test "smart-submit knows a team key only from issue lines on trunk" {
  mkdir -p "$BATS_TEST_TMPDIR/bin" "$BATS_TEST_TMPDIR/repo"
  printf '#!/bin/sh\necho main\n' >"$BATS_TEST_TMPDIR/bin/gt"
  chmod +x "$BATS_TEST_TMPDIR/bin/gt"
  cd "$BATS_TEST_TMPDIR/repo"
  git init -q -b main
  commit() { git -c user.name=t -c user.email=t@t commit -q --allow-empty -m "$1"; }
  [ "$(known_key NODE)" = 'known_key=unknown' ]
  commit 'chore: move to NODE-20'
  [ "$(known_key NODE)" = 'known_key=unknown' ]
  commit $'fix: x\n\nCloses CLAUDE-444'
  [ "$(known_key NODE)" = 'known_key=no' ]
  [ "$(known_key CLAUDE)" = 'known_key=yes' ]
  [ "$(known_key CLAUD)" = 'known_key=no' ]
}
