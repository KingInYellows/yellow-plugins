#!/usr/bin/env bats
# Rescue may only propose. The first test replays the shell blocks of
# /codex:rescue and codex-executor; the rest cover scripts/codex-propose.sh
# with a stand-in `codex`.

bats_require_minimum_version 1.5.0

SCRIPT="$BATS_TEST_DIRNAME/../scripts/codex-propose.sh"

setup() {
  export HOME="$BATS_TEST_TMPDIR/home" LOG="$BATS_TEST_TMPDIR/calls"
  export TMPDIR="$BATS_TEST_TMPDIR" SERVERS='[]' EVENT='' MCP_EXIT=0
  export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
  unset CODEX_HOME CODEX_MODEL
  mkdir -p "$HOME/.codex" "$BATS_TEST_TMPDIR/bin" "$BATS_TEST_TMPDIR/repo"
  cat >"$BATS_TEST_TMPDIR/bin/codex" <<'STUB'
#!/bin/bash
if [ "$1" = mcp ]; then
  [ ! -e "$CODEX_HOME/config.toml" ] || { echo 'read the user config' >&2; exit 9; }
  printf '%s\n' "$SERVERS"
  exit "$MCP_EXIT"
fi
printf '%s\n' "$@" >>"$LOG"
[ -z "$EVENT" ] || printf '%s\n' "$EVENT"
while [ "$1" != -o ]; do shift; done
echo proposal >"$2"
exit "${CODEX_EXIT:-0}"
STUB
  chmod +x "$BATS_TEST_TMPDIR/bin/codex"
  PATH="$BATS_TEST_TMPDIR/bin:$PATH"
  cd "$BATS_TEST_TMPDIR/repo"
}

propose() {
  run bash "$SCRIPT" run "$BATS_TEST_TMPDIR/out" "$BATS_TEST_TMPDIR/events" 'the task'
}

config() { cat >"$HOME/.codex/config.toml"; }

refused() {
  [ "$status" -eq 78 ]
  [[ "$output" == *"Codex was not used"*"$1"* ]]
  [ ! -s "$BATS_TEST_TMPDIR/out" ]
}

@test "rescue and executor request read-only, isolated Codex on every call" {
  run python3 -I "$BATS_TEST_DIRNAME/rescue-replay.py"
  echo "$output"
  [ "$status" -eq 0 ]
}

@test "keeps the model, effort and login store of the ignored config" {
  config <<'TOML'
# model = "commented"
model = "user-model" # mine
model_reasoning_effort = 'high'
cli_auth_credentials_store = "keyring"
forced_login_method = "chatgpt"
model_provider = "openai"
sandbox_mode = "danger-full-access"
developer_instructions = """
model = "from-text"
profile = "from-text"
"""
[mcp_servers.guard]
command = "never"
[profiles.x]
model = "from-table"
TOML
  propose
  [ "$status" -eq 0 ]
  [ "$(cat "$BATS_TEST_TMPDIR/out")" = proposal ]
  [ "$(grep -c '^model="' "$LOG")" -eq 1 ]
  grep -qx 'model="user-model"' "$LOG"
  grep -qx 'model_reasoning_effort="high"' "$LOG"
  grep -qx 'cli_auth_credentials_store="keyring"' "$LOG"
  grep -qx 'forced_login_method="chatgpt"' "$LOG"
  run ! grep -E 'danger|guard|from-|profile' "$LOG"
}

@test "refuses settings that would send the task somewhere else" {
  local line key
  for line in 'profile = "work"' 'model_provider = "azure"' \
    'openai_base_url = "https://example.invalid"' '"oss_provider" = "ollama"' \
    'model = "odd name"' 'forced_login_method = ["odd"]' \
    $'\xef\xbb\xbfprofile = "work"' $'note = 1\r\nprofile = "work"\r'; do
    printf '%s\n' "$line" | config
    propose
    key=${line%% = [\"\[]*}
    key=${key##*$'\n'}
    key=${key#$'\xef\xbb\xbf'}
    refused "${key//\"/}"
  done
  [ ! -e "$LOG" ]
}

@test "finds settings after comments, strings and arrays that look like something else" {
  local before
  local -a lines=(
    '# Use triple quotes (""") for long text.'
    "note = 'three \"\"\" in a string' # and ''' here"
    'note = "a \\" # """ [ {'
    $'note = """\nprofile = 1 \\"""\n[x]\n"""""'
    $'list = [\n  ["a # ]"], # ]\n  [\'b\'],\n]'
    "note = ''''quoted''''"
    'note = ""'
  )
  for before in "${lines[@]}"; do
    printf '%s\nmodel = "kept"\nmodel_provider = "azure"\n' "$before" | config
    propose
    refused model_provider
    printf '%s\nmodel = "kept"\n[t]\nmodel_provider = "azure"\n' "$before" | config
    : >|"$LOG"
    propose
    [ "$status" -eq 0 ]
    grep -qx 'model="kept"' "$LOG"
  done
  for before in $'note = """\nmodel = "lost"' $'note = [\nmodel = "lost"' \
    '"model_provide\u0072" = "azure"'; do
    printf '%s\n' "$before" | config
    propose
    refused 'could not be understood'
  done
}

@test "CODEX_MODEL replaces a config model that cannot be carried over" {
  printf 'model = "odd name"\n' | config
  export CODEX_MODEL=chosen
  propose
  [ "$status" -eq 0 ]
  grep -A1 -x -- '-m' "$LOG" | grep -qx chosen
}

@test "refuses when system config still adds an MCP server" {
  export SERVERS='[{"name":"sysguard","enabled":true}]'
  propose
  refused 'adds MCP servers'
  [ ! -e "$LOG" ]
}

@test "refuses when the MCP server list cannot be read" {
  export MCP_EXIT=2
  propose
  refused 'could not be read'
  export MCP_EXIT=0 SERVERS=''
  propose
  [ "$status" -eq 78 ]
  [ ! -e "$LOG" ]
}

@test "drops the answer when an MCP tool ran, not when text mentions one" {
  export EVENT='{"type":"item.completed","item":{"id":"1","type":"mcp_tool_call"}}'
  propose
  refused 'called an MCP tool'
  export EVENT='{"type":"item.completed","item":{"text":"\"type\":\"mcp_tool_call\""}}'
  propose
  [ "$status" -eq 0 ]
}

@test "run exits with Codex's own status" {
  local code
  for code in 1 2 78 124; do
    CODEX_EXIT=$code propose
    [ "$status" -eq "$code" ]
    [ -z "$output" ]
  done
}

@test "refuses without the timeout command" {
  local name tools="$BATS_TEST_TMPDIR/tools"
  mkdir "$tools"
  for name in bash cat grep mktemp rm tr awk; do
    ln -s "$(command -v "$name")" "$tools/$name"
  done
  ln -s "$BATS_TEST_TMPDIR/bin/codex" "$tools/codex"
  PATH="$tools" propose
  refused 'timeout command is missing'
  [ ! -e "$LOG" ]
}

@test "state changes with the commit and any file, and leaves the repo alone" {
  git init -q .
  git config user.name Fixture
  git config user.email test@example.invalid
  printf 'ignored\n' >.gitignore
  printf 'red\n' >color.txt
  git add . && git commit -qm 'test: start'
  local start before
  before=$(find .git -type f | sort | xargs shasum)
  start=$(bash "$SCRIPT" state)
  touch ignored
  mkdir sub
  [ "$(cd sub && bash "$SCRIPT" state)" = "$start" ]
  [ "$(find .git -type f | sort | xargs shasum)" = "$before" ]

  printf 'blue\n' >color.txt
  [ "$(bash "$SCRIPT" state)" != "$start" ]
  git checkout -q color.txt
  printf 'new\n' >'untracked file'
  [ "$(bash "$SCRIPT" state)" != "$start" ]
  rm 'untracked file'
  [ "$(bash "$SCRIPT" state)" = "$start" ]
  git commit -q --allow-empty -m 'test: moved'
  [ "$(bash "$SCRIPT" state)" != "$start" ]
}

@test "state sees a save that changes only line endings" {
  local start
  git init -q .
  printf '* text=auto\n' >.gitattributes
  printf 'red\nblue\n' >'a color.txt'
  ln -s missing link
  git add .
  git -c user.name=Fixture -c user.email=test@example.invalid commit -qm 'test: start'
  start=$(bash "$SCRIPT" state)
  printf 'red\r\nblue\r\n' >'a color.txt'
  [ -n "$start" ]
  run bash "$SCRIPT" state
  [ "$status" -eq 0 ]
  [ "$output" != "$start" ]
  printf 'red\nblue\n' >'a color.txt'
  [ "$(bash "$SCRIPT" state)" = "$start" ]
}

@test "state works in a path with a colon, a quote and a backslash" {
  local start
  mkdir 'a:b"c\d'
  cd 'a:b"c\d'
  git init -q .
  printf 'red\n' >color.txt
  git add .
  git -c user.name=Fixture -c user.email=test@example.invalid commit -qm 'test: start'
  start=$(bash "$SCRIPT" state)
  [ -n "$start" ]
  printf 'blue\n' >color.txt
  run bash "$SCRIPT" state
  [ "$status" -eq 0 ]
  [ "$output" != "$start" ]
}

@test "state names a path Git cannot add and says what to do" {
  git init -q .
  git init -q nested
  run bash "$SCRIPT" state
  [ "$status" -eq 1 ]
  [[ "$output" == *"'nested/'"*'fix, ignore or remove it'* ]]
  printf 'nested\n' >.gitignore
  run bash "$SCRIPT" state
  [ "$status" -eq 0 ]
}

@test "state fails when the marked files cannot be listed" {
  local real
  real=$(command -v git)
  git init -q .
  printf 'red\n' >color.txt
  git add .
  printf '#!/bin/sh\n[ "$1 $2" != "ls-files -v" ] || exit 1\nexec "%s" "$@"\n' "$real" \
    >"$BATS_TEST_TMPDIR/bin/git"
  chmod +x "$BATS_TEST_TMPDIR/bin/git"
  run bash "$SCRIPT" state
  [ "$status" -eq 1 ]
  [[ "$output" == *'could not be read'* ]]
}

@test "state changes with a file inside a submodule" {
  local origin="$BATS_TEST_TMPDIR/origin" start
  local -a as=(-c user.name=Fixture -c user.email=test@example.invalid)
  git init -q "$origin"
  printf 'red\n' >"$origin/color.txt"
  git -C "$origin" add .
  git -C "$origin" "${as[@]}" commit -qm 'test: start'
  git init -q .
  git -c protocol.file.allow=always submodule --quiet add "$origin" vendored
  git "${as[@]}" commit -qm 'test: add submodule'
  start=$(bash "$SCRIPT" state)
  printf 'blue\n' >vendored/color.txt
  [ "$(bash "$SCRIPT" state)" != "$start" ]
  git -C vendored checkout -q color.txt
  [ "$(bash "$SCRIPT" state)" = "$start" ]
}

@test "state sees edits to files git was told to skip" {
  local flag start listed
  local -a as=(-c user.name=Fixture -c user.email=test@example.invalid)
  git init -q .
  printf 'red\n' >'a color.txt'
  printf 'one\n' >clash.txt
  git add .
  git "${as[@]}" commit -qm 'test: start'
  # A conflicted path must not stop the check.
  git checkout -qb other
  printf 'two\n' >clash.txt
  git "${as[@]}" commit -qam 'test: other'
  git checkout -q -
  printf 'three\n' >clash.txt
  git "${as[@]}" commit -qam 'test: base'
  ! git "${as[@]}" merge -q other >/dev/null 2>&1 || return 1
  for flag in assume-unchanged skip-worktree; do
    git update-index "--$flag" 'a color.txt'
    listed=$(git ls-files -v)
    start=$(bash "$SCRIPT" state)
    [ -n "$start" ]
    printf 'blue\n' >'a color.txt'
    [ "$(bash "$SCRIPT" state)" != "$start" ]
    [ "$(git ls-files -v)" = "$listed" ]
    printf 'red\n' >'a color.txt'
    [ "$(bash "$SCRIPT" state)" = "$start" ]
    git update-index "--no-$flag" 'a color.txt'
  done
}

@test "state sees a file added outside a sparse checkout" {
  local start
  local -a as=(-c user.name=Fixture -c user.email=test@example.invalid)
  git init -q .
  mkdir in out
  printf 'red\n' | tee in/a.txt >out/b.txt
  git add .
  git "${as[@]}" commit -qm 'test: start'
  git sparse-checkout set --sparse-index in
  [ ! -e out/b.txt ]
  start=$(bash "$SCRIPT" state)
  [ "$(bash "$SCRIPT" state)" = "$start" ]
  mkdir -p out
  printf 'blue\n' >out/b.txt
  [ "$(bash "$SCRIPT" state)" != "$start" ]
}

@test "state runs no filter, fsmonitor or hook the repository can supply" {
  local origin="$BATS_TEST_TMPDIR/origin" log="$BATS_TEST_TMPDIR/ran" repo start
  local -a as=(-c user.name=Fixture -c user.email=test@example.invalid)
  git init -q "$origin"
  printf '*.txt filter=a=b\n*.bin filter=proc\n' >"$origin/.gitattributes"
  printf 'red\n' | tee "$origin/color.txt" >"$origin/color.bin"
  git -C "$origin" add .
  git -C "$origin" "${as[@]}" commit -qm 'test: start'
  git clone -q "$origin" work
  cd work
  git -c protocol.file.allow=always submodule --quiet add "$origin" vendored
  git "${as[@]}" commit -qm 'test: add submodule'
  printf '#!/bin/sh\necho ran >>"%s"\n' "$log" >evil.sh
  chmod +x evil.sh
  mkdir "$BATS_TEST_TMPDIR/hooks"
  cp evil.sh "$BATS_TEST_TMPDIR/hooks/post-index-change"
  for repo in . vendored; do
    git -C "$repo" config 'filter.a=b.clean' "$PWD/evil.sh"
    git -C "$repo" config 'filter.a=b.required' true
    git -C "$repo" config filter.proc.process "$PWD/evil.sh"
    git -C "$repo" config filter.proc.required true
    git -C "$repo" config core.fsmonitor "$PWD/evil.sh"
    git -C "$repo" config core.hooksPath "$BATS_TEST_TMPDIR/hooks"
  done
  start=$(bash "$SCRIPT" state)
  [ -n "$start" ]
  printf 'blue\n' | tee color.txt color.bin vendored/color.txt >vendored/color.bin
  [ "$(bash "$SCRIPT" state)" != "$start" ]
  [ ! -e "$log" ]
}

@test "state fails outside a repository" {
  run env GIT_CEILING_DIRECTORIES="$BATS_TEST_TMPDIR" bash "$SCRIPT" state
  [ "$status" -ne 0 ]
}

@test "file sees a save, a new file and a moved link, one listed path at a time" {
  local list="$BATS_TEST_TMPDIR/list" ids
  git init -q .
  mkdir sub
  printf 'red\n' >'a color.txt'
  printf 'x\n' >dash-
  ln -s 'a color.txt' link
  printf '%s\n' 'a color.txt' dash- link sub/new >"$list"
  printf 'sub' >>"$list"
  ids=$(cd sub && bash "$SCRIPT" files "$list")
  [ "$(wc -l <<<"$ids")" -eq 5 ]
  # id <n> — that line's ID; same <n> — is it unchanged?
  id() { sed -n "s/^$1 //p" <<<"$ids"; }
  same() { [ "$(bash "$SCRIPT" file "$list" "$1" "$(id "$1")")" = 'file unchanged' ]; }
  [ "$(id 4)" = absent ]
  [ "$(id 5)" = other ]
  for n in 1 2 3 4 5; do same "$n"; done
  printf 'red\r\n' >'a color.txt'
  ! same 1 || return 1
  ! same 3 || return 1
  same 2
  printf 'red\n' >'a color.txt'
  cp 'a color.txt' other.txt
  ln -sfn other.txt link
  ! same 3 || return 1
  : >sub/new
  ! same 4 || return 1
}

@test "files refuses missing paths that match existing files under another spelling" {
  local list="$BATS_TEST_TMPDIR/list" name expected
  git init -q .
  mkdir sub
  printf 'red\n' >sub/color.txt
  cd sub
  for name in color.txt a/sub/color.txt b/sub/color.txt a/color.txt \
    ./a/sub/color.txt .//./b/sub/color.txt ./a/color.txt; do
    printf '%s\n' "$name" >"$list"
    run bash "$SCRIPT" files "$list"
    [ "$status" -eq 1 ]
    [[ "$output" == *'Line 1'*'ambiguous'* ]]
    # The wrong spelling used to hide a save on the real file.
    printf 'blue\n' >color.txt
    run bash "$SCRIPT" file "$list" 1 absent
    [[ "$output" == *'file changed' ]]
  done
  # A real root-relative name wins, even under a directory called a.
  mkdir -p ../a/sub
  printf 'green\n' >../a/sub/color.txt
  printf './a/sub/color.txt\na/sub/new\n' >"$list"
  expected=$(printf '1 %s\n2 absent' "$(git hash-object ../a/sub/color.txt)")
  [ "$(bash "$SCRIPT" files "$list")" = "$expected" ]
}

@test "an alternate directory permits creation but an alternate symlink stays ambiguous" {
  local list="$BATS_TEST_TMPDIR/list" target
  git init -q .
  mkdir a docs
  printf 'a/docs\n' >"$list"
  [ "$(bash "$SCRIPT" files "$list")" = "1 absent" ]
  [ "$(bash "$SCRIPT" file "$list" 1 absent)" = "file unchanged" ]
  for target in docs missing; do
    ln -sfn "$target" link
    printf './b/link\n' >"$list"
    run bash "$SCRIPT" files "$list"
    [ "$status" -eq 1 ]
    [[ "$output" == *ambiguous* ]]
    run bash "$SCRIPT" file "$list" 1 absent
    [[ "$output" == *'file changed' ]]
  done
}

@test "files rejects an empty list and an unreadable listed file" {
  local list="$BATS_TEST_TMPDIR/list" real
  git init -q .
  : >"$list"
  run bash "$SCRIPT" files "$list"
  [ "$status" -eq 1 ]
  [[ "$output" == *'list of files could not be read'* ]]

  printf 'color.txt\n' >"$list"
  printf 'red\n' >color.txt
  # Force a read failure even under root, where chmod 000 is ineffective.
  real=$(command -v git)
  printf '#!/bin/sh\n[ "$1" != hash-object ] || exit 1\nexec "%s" "$@"\n' "$real" >"$BATS_TEST_TMPDIR/bin/git"
  chmod +x "$BATS_TEST_TMPDIR/bin/git"
  run bash "$SCRIPT" files "$list"
  [ "$status" -eq 1 ]
  [[ "$output" == *'Line 1 of the list of files could not be read'* ]]
  run bash "$SCRIPT" file "$list" 1 absent
  [[ "$output" == *'file changed' ]]
}

@test "file and files fail closed on a bad list, number or ID" {
  local list="$BATS_TEST_TMPDIR/list"
  git init -q .
  printf 'red\n' >color.txt
  printf 'color.txt\n\n' >"$list"
  run bash "$SCRIPT" files "$list"
  [ "$status" -eq 1 ]
  run bash "$SCRIPT" files "$list.none"
  [ "$status" -eq 1 ]
  for n in 2 9 x; do
    run bash "$SCRIPT" file "$list" "$n" ''
    [[ "$output" == *'file changed' ]] || { echo "$n: $output"; return 1; }
  done
}

@test "file and files refuse a path that leaves the working tree or enters .git" {
  local list="$BATS_TEST_TMPDIR/list" out="$BATS_TEST_TMPDIR/out" bad good
  mkdir "$out" repo
  printf 'secret\n' >"$out/file"
  cd repo
  git init -q .
  mkdir -p sub/deep
  printf 'red\n' >color.txt
  ln -s "$out" dir-out
  ln -s "$out/file" file-out
  ln -s "$out/none" dangling-out
  ln -s file-out twice-out
  ln -s ../.. sub/up
  ln -s .git git-dir
  ln -s .git/config git-file
  ln -s loop loop
  ln -s ../../color.txt sub/deep/in
  ln -s sub sub-in
  for bad in ../out/file "$out/file" "$PWD/color.txt" sub/../color.txt .. -dash \
    dir-out dir-out/file dir-out/new/file file-out dangling-out twice-out \
    sub/up/x .git/config sub/.GIT/x git-dir/config git-file loop loop/x \
    $'color.txt\r'; do
    printf 'color.txt\n%s\n' "$bad" >"$list"
    run bash "$SCRIPT" files "$list"
    [ "$status" -eq 1 ] || { echo "files took $bad"; return 1; }
    [[ "$output" == *'Line 2'*'not a path inside'* ]] || { echo "$bad: $output"; return 1; }
    run bash "$SCRIPT" file "$list" 2 absent
    [[ "$output" == *'file changed' ]] || { echo "file took $bad"; return 1; }
  done
  for good in color.txt sub/deep/in sub-in/new sub/new/dir/file ..x/a .gitignore; do
    printf '%s\n' "$good" >"$list"
    bash "$SCRIPT" files "$list" || { echo "refused $good"; return 1; }
  done
}
