#!/usr/bin/env bats
# /flow:work may apply a Codex proposal only to the files Codex read.
# lib/codex-target-state.js runs yellow-codex's real codex-propose.sh.

setup() {
  PLUGIN_DIR="$(cd "$(dirname "$BATS_TEST_FILENAME")/.." && pwd -P)"
  PROPOSE="$PLUGIN_DIR/../yellow-codex/scripts/codex-propose.sh"
  TMP="$(cd -P -- "$(mktemp -d)" && pwd -P)"
  export CLAUDE_CONFIG_DIR="$TMP/config" GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
  MARKET="$CLAUDE_CONFIG_DIR/plugins/cache/market"
  CORE="$MARKET/yellow-core/3.0.0"
  mkdir -p "$CORE/lib" "$TMP/repo"
  cp "$PLUGIN_DIR/lib/codex-target-state.js" "$PLUGIN_DIR/lib/run-github-stack-runtime.js" "$CORE/lib/"
  cd "$TMP/repo"
  git init -q
  echo red >color.txt
  git add color.txt
  git -c user.name=Fixture -c user.email=test@example.invalid commit -qm 'test: target'
  TOKEN="$(bash "$PROPOSE" state)"
  codex 1.0.0
  active 1.0.0
  PLACE="$(node "$CORE/lib/codex-target-state.js" place | head -1)"
  rm -r "$MARKET/yellow-codex" "$CLAUDE_CONFIG_DIR/plugins/installed_plugins.json"
  operations 'edit color.txt'
}

teardown() {
  cd /
  rm -rf "$TMP"
}

codex() { # codex <version> [script]: cache an install, with the real script by default
  mkdir -p "$MARKET/yellow-codex/$1/scripts"
  cp "${2:-$PROPOSE}" "$MARKET/yellow-codex/$1/scripts/codex-propose.sh"
}

active() {
  printf '{"version":2,"plugins":{"yellow-codex@market":[{"scope":"user","installPath":"%s"}]}}' \
    "$MARKET/yellow-codex/$1" >"$CLAUDE_CONFIG_DIR/plugins/installed_plugins.json"
}

operations() { # operations <line>...: what the proposal does
  printf '%s\n' "$@" >"$TMP/operations"
}

check() { # check <expected prefix> [token] [place]
  run node "$CORE/lib/codex-target-state.js" check "${2-$TOKEN}" "${3-$PLACE}" "$TMP/operations"
  echo "$output"
  [ "$status" -eq 0 ]
  [[ "$output" == "$1"* ]]
}

@test "same files are unchanged; an edit, a new file or a commit is a change" {
  codex 2.0.0
  active 2.0.0
  check 'target unchanged'
  echo blue >color.txt
  check 'target changed'
  echo red >color.txt
  check 'target unchanged'
  echo new >other.txt
  check 'target changed'
  rm other.txt
  git -c user.name=Fixture -c user.email=test@example.invalid commit -q --allow-empty -m 'test: move'
  check 'target changed'
}

@test "a missing or malformed token is unreadable and is never run" {
  codex 2.0.0
  active 2.0.0
  for bad in '' unborn 'target-state' "$TOKEN;touch $TMP/ran" "$TOKEN $TOKEN"; do
    check 'target unreadable: the report has no valid target state' "$bad"
  done
  [ ! -e "$TMP/ran" ]
}

@test "without an active install that has the script nothing is unchanged" {
  check 'target unreadable: no active yellow-codex'
  # An orphan cache directory does not count, nor does an older version.
  codex 2.0.0
  check 'target unreadable: no active yellow-codex'
  # Neither does a list of installs that does not name yellow-codex.
  echo '{"version":2,"plugins":{}}' >"$CLAUDE_CONFIG_DIR/plugins/installed_plugins.json"
  check 'target unreadable: no active yellow-codex'
  mkdir -p "$MARKET/yellow-codex/1.0.0"
  active 1.0.0
  check 'target unreadable: no active yellow-codex'
}

@test "the active version decides, not the newest directory" {
  printf 'echo wrong; exit 0\n' >"$TMP/fake"
  codex 2.0.0
  codex 9.0.0 "$TMP/fake"
  active 2.0.0
  check 'target unchanged'
  active 9.0.0
  check 'target unreadable: codex-propose.sh state failed'
}

@test "a repository without a commit has a state too" {
  codex 2.0.0
  active 2.0.0
  rm -rf .git
  git init -q
  TOKEN="$(bash "$PROPOSE" state)"
  [[ "$TOKEN" == unborn:* ]]
  PLACE="$(node "$CORE/lib/codex-target-state.js" place | head -1)"
  check 'target unchanged'
}

@test "a failed check is unreadable even when it prints the same token" {
  printf 'echo %s; exit 1\n' "$TOKEN" >"$TMP/fake"
  codex 2.0.0 "$TMP/fake"
  active 2.0.0
  check 'target unreadable'
}

@test "files that cannot be read are reported with the script's reason" {
  codex 2.0.0
  active 2.0.0
  git init -q inner # Git cannot add a repository without a commit.
  check 'target unreadable: [yellow-codex] The state of the files could not be read'
  mv .git "$TMP/gone"
  check 'target unreadable: this is not a Git working tree'
}

@test "a token needs two or three lowercase hashes of 40 to 64 characters" {
  codex 2.0.0
  active 2.0.0
  hex() { printf "%0$1d" 0; }
  for good in "$(hex 40):$(hex 40)" "$(hex 64):$(hex 64)" "unborn:$(hex 40):$(hex 40)"; do
    check 'target changed' "$good"
  done
  for bad in "$(hex 39):$(hex 40)" "$(hex 40):$(hex 65)" "$(hex 40)" \
    "$(hex 40):$(hex 40):$(hex 40):$(hex 40)" "$(hex 39)A:$(hex 40)" "UNBORN:$(hex 40)"; do
    check 'target unreadable: the report has no valid target state' "$bad"
  done
}

@test "another branch or worktree is a change, even with the same commit and files" {
  codex 2.0.0
  active 2.0.0
  start="$(git symbolic-ref --short HEAD)"
  git checkout -q -b other
  check 'target changed'
  git checkout -q --detach
  check 'target changed'
  git checkout -q "$start"
  check 'target unchanged'
  git worktree add -q -f "$TMP/second" "$start"
  cd "$TMP/second"
  check 'target changed'
  cd "$TMP/repo"
  mkdir sub
  cd sub
  check 'target unchanged'
  for bad in '' "${PLACE%?}" "$PLACE;x"; do
    check 'target unreadable: the branch was not recorded' "$TOKEN" "$bad"
  done
}

@test "place fails outside a repository" {
  cd "$TMP"
  run node "$CORE/lib/codex-target-state.js" place
  [ "$status" -eq 1 ]
}

@test "place fails when yellow-codex cannot report the state" {
  run node "$CORE/lib/codex-target-state.js" place
  [ "$status" -eq 1 ]
  [[ "$output" == *'no active yellow-codex install has codex-propose.sh'* ]]
  printf '#!/bin/sh\necho old\n' >"$TMP/old.sh"
  codex 0.5.0 "$TMP/old.sh"
  active 0.5.0
  run node "$CORE/lib/codex-target-state.js" place
  [ "$status" -eq 1 ]
}

@test "place refuses a TMPDIR inside the worktree unless Git ignores it" {
  codex 2.0.0
  active 2.0.0
  mkdir scratch
  TMPDIR=scratch run node "$CORE/lib/codex-target-state.js" place
  [ "$status" -eq 1 ]
  [[ "$output" == *'TMPDIR is not an absolute path'* ]]
  TMPDIR="$TMP/none" run node "$CORE/lib/codex-target-state.js" place
  [ "$status" -eq 1 ]
  [[ "$output" == *'TMPDIR does not exist'* ]]
  mkdir "$TMP/it's"
  TMPDIR="$TMP/it's" run node "$CORE/lib/codex-target-state.js" place
  [ "$status" -eq 1 ]
  [[ "$output" == *'has an apostrophe'* ]]
  TMPDIR="$TMP/repo/scratch" run node "$CORE/lib/codex-target-state.js" place
  [ "$status" -eq 1 ]
  [[ "$output" == *'TMPDIR is inside the working tree'* ]]
  printf 'x\ncodex-propose-*/\n' >.gitignore
  TMPDIR="$TMP/repo/scratch" run node "$CORE/lib/codex-target-state.js" place
  [ "$status" -eq 1 ]
  echo 'scratch/' >.gitignore
  TMPDIR="$TMP/repo/scratch" run node "$CORE/lib/codex-target-state.js" place
  [ "$output" = "$PLACE"$'\n'"$TMP/repo" ]
  TMPDIR="$TMP" run node "$CORE/lib/codex-target-state.js" place
  [ "$output" = "$PLACE"$'\n'"$TMP/repo" ]
}

@test "one operation that does not fit refuses the whole proposal" {
  codex 2.0.0
  active 2.0.0
  mkdir dir
  echo x >'dir/a (b).txt'
  ln -s color.txt link
  ln -s "$TMP" out
  printf '*.log\nbuild/\n' >.gitignore
  echo x >debug.log
  echo x >kept.log
  echo x >color-2.txt
  git add -f kept.log
  TOKEN="$(bash "$PROPOSE" state)"

  operations 'edit color.txt' 'create new/deep/file.txt' 'edit dir/a (b).txt' 'edit kept.log' 'delete color-2.txt' 'create app/(shop)/[id]/$item-é.tsx'
  check 'target unchanged'
  while IFS='|' read -r line reason; do
    operations 'edit color.txt' "$line"
    check "target unsupported: "
    [[ "$output" == *"$reason." ]]
  done <<'CASES'
other color.md|is not an edit, create or delete
rename a b|is not an edit, create or delete
edit debug.log|is ignored by Git
edit .gitignore|changes what Git ignores
create dir/.GitIgnore|changes what Git ignores
create build/out.js|is ignored by Git
create dir/a (b).txt|already exists
edit missing.txt|does not exist
delete missing.txt|does not exist
delete dir/a (b).txt|has characters that a deletion does not support
delete -rf|has characters that are not supported
create -notes.txt|has characters that are not supported
create ~/notes.txt|has characters that are not supported
edit GITIGN~1|has characters that are not supported
edit dir/ENV~1.LOC|has characters that are not supported
create notes.|has a name that ends in a dot or a space
create new /a.txt|has a name that ends in a dot or a space
create a;b.txt|has characters that are not supported
create a`b`.txt|has characters that are not supported
edit it's.txt|has characters that are not supported
edit dir|is not a regular file
edit link|is not a regular file
create out/file.txt|is not below a regular directory
create ../file.txt|is not a plain path inside the worktree
create /tmp/file.txt|is not a plain path inside the worktree
edit .git/config|is not a plain path inside the worktree
create dir/.GIT/hooks/x|is not a plain path inside the worktree
create .git./hooks/x|is not a plain path inside the worktree
create .git /hooks/x|is not a plain path inside the worktree
create GIT~1/hooks/x|is not a plain path inside the worktree
create .g‌it/hooks/x|is not a plain path inside the worktree
create dir\..\.git\hooks\x|has a backslash or a colon
create .git::$INDEX_ALLOCATION/hooks/x|has a backslash or a colon
create C:/file.txt|has a backslash or a colon
delete color.txt|is listed twice
CASES
  operations ''
  check 'target unsupported: the list of operations is empty'
  rm "$TMP/operations"
  check 'target unreadable'
}

@test "a file that changed after Codex ran is a changed target, not an unsupported one" {
  codex 2.0.0
  active 2.0.0
  mv color.txt "$TMP/color.txt"
  check 'target changed'
  mv "$TMP/color.txt" color.txt
  operations 'create new.txt'
  echo mine >new.txt
  check 'target changed'
  rm new.txt
  check 'target unchanged'
}

undo() { # undo <expected output>
  run node "$CORE/lib/codex-target-state.js" undo "$PLACE" "$TMP/operations"
  echo "$output"
  [ "$status" -eq 0 ]
  [ "$output" = "$1" ]
}

@test "undo stays with the original detached commit even if both trees are identical" {
  codex 2.0.0
  active 2.0.0
  git -c user.name=Fixture -c user.email=test@example.invalid commit -q --allow-empty -m 'test: same tree'
  git checkout -q --detach
  PLACE="$(node "$CORE/lib/codex-target-state.js" place | head -1)"
  echo blue >color.txt
  undo 'undo allowed'
  git checkout -q --detach HEAD^
  undo 'undo refused: the worktree, branch or detached commit changed.'
  [ "$(cat color.txt)" = blue ]
}

@test "undo refuses a detached commit that Git cannot resolve" {
  git checkout -q --detach
  # Point this disposable repository at a missing object of the right ID length.
  git rev-parse HEAD | tr '0-9a-f' 1 >.git/HEAD.tmp
  mv .git/HEAD.tmp .git/HEAD
  undo 'undo refused: the detached commit could not be read.'
}

@test "undo refuses an edited file replaced by a link or directory" {
  mv color.txt "$TMP/saved"
  ln -s "$TMP/saved" color.txt
  undo 'undo refused: "color.txt" is not a regular file.'
  rm color.txt
  mkdir color.txt
  undo 'undo refused: "color.txt" is not a regular file.'
}

@test "undo is refused when an edited file moved behind a link or the branch changed" {
  mkdir dir
  echo x >dir/a.txt
  operations 'edit dir/a.txt' 'create new.txt' 'delete color.txt'
  # A new file that exists and a deleted one that is gone are the applied state.
  echo x >new.txt
  rm color.txt
  undo 'undo allowed'
  # An edit that failed because its file is gone doesn't hold back the others.
  mv dir "$TMP/elsewhere"
  undo 'undo allowed'
  ln -s "$TMP/elsewhere" dir
  undo 'undo refused: "dir/a.txt" is not below a regular directory.'
  rm dir
  mv "$TMP/elsewhere" dir
  git checkout -q -b other
  undo 'undo refused: the worktree, branch or detached commit changed.'
  git checkout -q -
  run node "$CORE/lib/codex-target-state.js" undo "$PLACE" "$TMP/none"
  [[ "$output" == 'undo refused: '* ]]
}

@test "place fails when git is missing or cannot read the branch" {
  codex 2.0.0
  active 2.0.0
  mkdir "$TMP/bin"
  node="$(command -v node)"
  PATH="$TMP/bin" run "$node" "$CORE/lib/codex-target-state.js" place
  [ "$status" -eq 1 ]
  [[ "$output" == *'git is not on PATH'* ]]
  printf '#!/bin/sh\ncase " $* " in *" symbolic-ref "*) exit 128 ;; esac\nexec "%s" "$@"\n' "$(command -v git)" >"$TMP/bin/git"
  chmod +x "$TMP/bin/git"
  PATH="$TMP/bin:$PATH" run node "$CORE/lib/codex-target-state.js" place
  [ "$status" -eq 1 ]
  [[ "$output" == *'the current branch could not be read'* ]]
}

@test "a file and a directory cannot take the same name" {
  codex 2.0.0
  active 2.0.0
  operations 'create notes' 'edit color.txt' 'create notes/index.md'
  check 'target unsupported: "notes/index.md" and another path'
  operations 'create notes/index.md' 'create notes'
  check 'target unsupported: "notes" and another path'
  operations 'create Notes' 'create notes/index.md'
  check 'target unsupported: "notes/index.md" and another path'
  operations 'create Notes' 'create notes'
  check 'target unsupported: "notes" is listed twice'
  operations 'create notes/index.md' 'create notes-2'
  check 'target unchanged'
}

@test "a file in a submodule or another nested repository is refused" {
  codex 2.0.0
  active 2.0.0
  commit() { git -C "$1" add -A && git -C "$1" -c user.name=Fixture -c user.email=test@example.invalid commit -qm 'test: files'; }
  git init -q "$TMP/module"
  echo red >"$TMP/module/file.txt"
  commit "$TMP/module"
  git -c protocol.file.allow=always submodule --quiet add "$TMP/module" libs/module
  git init -q nested
  echo red >nested/file.txt
  commit nested
  TOKEN="$(bash "$PROPOSE" state)"
  check 'target unchanged'
  for line in 'edit libs/module/file.txt' 'create libs/module/new/a.txt' 'edit nested/file.txt'; do
    operations 'edit color.txt' "$line"
    check "target unsupported: \"${line#* }\" is in a submodule or another repository"
  done
}

@test "a program from the repository is never started" {
  codex 2.0.0
  active 2.0.0
  for name in bash git cp; do
    printf '#!/bin/sh\ntouch "%s/ran"\n' "$TMP" >"$name"
    chmod +x "$name"
  done
  TOKEN="$(bash "$PROPOSE" state)"
  PATH=".::$PATH" check 'target unchanged'
  [ ! -e "$TMP/ran" ]
}

@test "a source checkout uses the plugin beside it" {
  mkdir -p "$TMP/plugins/yellow-core" "$TMP/plugins/yellow-codex/scripts"
  cp -R "$CORE/lib" "$TMP/plugins/yellow-core/"
  cp "$PROPOSE" "$TMP/plugins/yellow-codex/scripts/"
  CORE="$TMP/plugins/yellow-core"
  check 'target unchanged'
}

@test "/flow:work shows the diff, asks, checks and only then edits" {
  text="$(awk '/Optional Codex rescue/ {p=1} /Graceful degradation/ {p=0} p' "$PLUGIN_DIR/commands/flow/work.md" | tr -s ' \n' ' ')"
  [[ "$text" == *'lib/codex-target-state.js" place'*'codex-executor'*'last line is `Target state: <token>`'*'yellow-codex before 0.6.0'*'git status --short'*'complete diff'*'a path holds a line break, apply nothing'*"Apply Codex's fixes?"*'<scratch>/operations'*'lib/codex-target-state.js" check '*'`target unchanged`: use the absolute path `<root>/<path>`'*'Before the first change, read every file'*'redacted credential'*'apply nothing'*'apply exactly'*'Edit tool'*'Write tool'*'deletions'*"mv -- '<root>/<path>' '<scratch>/deleted-<n>'"*'If one fails, stop'*'Undo the applied'*'lib/codex-target-state.js" undo '*'Unless it prints `undo allowed`, undo nothing'*'if the new lines are no longer there'*'Leave new and deleted files to the user'*'tests pass'*'`target changed`: apply nothing'*'`target unsupported`: apply nothing'*'Anything else'*'apply nothing'*'Keep the scratch directory'* ]]
  # codex-executor must keep ending its report with the line /flow:work reads.
  grep -A1 -F -- '--- end codex-output ---' "$PLUGIN_DIR/../yellow-codex/agents/workflow/codex-executor.md" | grep -q '^Target state: '
}
