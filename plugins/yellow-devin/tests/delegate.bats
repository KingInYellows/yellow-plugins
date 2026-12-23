#!/usr/bin/env bats
# Tests for commands/devin/delegate.md: the option rule is prose, so its wording
# is pinned; the shell blocks are run, with a fake curl.
#
# Run from the plugin directory: `bats tests/`

setup() {
  DELEGATE_MD="$(cd "$BATS_TEST_DIRNAME/.." && pwd)/commands/devin/delegate.md"
  FLAT=$(tr '\n' ' ' <"$DELEGATE_MD" | tr -s ' ')
  mkdir -p "$BATS_TEST_TMPDIR/bin"
  cat >"$BATS_TEST_TMPDIR/bin/curl" <<'SH'
#!/bin/sh
printf '%s\n' "$@" >"$CURL_ARGS"
printf '%s\n%s' "$CURL_BODY" "$CURL_CODE"
exit "${CURL_EXIT:-0}"
SH
  chmod +x "$BATS_TEST_TMPDIR/bin/curl"
  export CURL_ARGS="$BATS_TEST_TMPDIR/args" CURL_CODE=200
  export CURL_BODY='{"items":[
    {"session_id":"same","title":"A","status":"running","url":"u1","tags":["linear","claude-478"]},
    {"session_id":"other","title":"A","status":"running","url":"u2","tags":["linear","claude-12"]},
    {"session_id":"archived","title":"A","status":"suspended","url":"u5","is_archived":true,"tags":["linear","claude-478"]},
    {"session_id":"ended","title":"A","status":"exit","url":"u3","tags":["linear","claude-478"]},
    {"session_id":"untagged","title":"A","status":"new","url":"u4","tags":null}]}'
}

# Run the first shell block that holds the text $1, with each NAME=VALUE that
# follows put into the block's own NAME='...' line.
run_block() {
  local block pair
  block=$(MARK="$1" awk '/^```bash$/{on=1;buf="";next} /^```$/{if(on && index(buf, ENVIRON["MARK"])){printf "%s", buf; exit} on=0} on{buf=buf $0 "\n"}' "$DELEGATE_MD")
  [ -n "$block" ] || return 99
  shift
  for pair in "$@"; do
    grep -q "^${pair%%=*}='" <<<"$block" || return 99
    block=$(sed "s|^${pair%%=*}='.*|${pair%%=*}='${pair#*=}'|" <<<"$block")
  done
  DEVIN_ORG_ID=org DEVIN_SERVICE_USER_TOKEN=t PATH="$BATS_TEST_TMPDIR/bin:$PATH" bash -c "$block"
}
dedup() { run_block 'ISSUE_TAG=' "ISSUE_TAG=$1"; }

# Allocate a task file in a new repository, write $1 to it, and build the
# payload with tags $2 and ACU limit $3.
build() {
  REPO="$BATS_TEST_TMPDIR/${TEST_REPO:-repo}"
  rm -rf "$REPO"
  git init -q -b "${TEST_BRANCH:-main}" "$REPO"
  git -C "$REPO" remote add origin "${TEST_REMOTE:-https://github.com/acme/app.git}"
  cd "$REPO" || return 99
  TASK_FILE=$(run_block 'mktemp -d') || return 99
  printf '%s\n' "$1" >"$TASK_FILE"
  PAYLOAD_FILE="${TASK_FILE%/task.txt}/payload.json"
  run run_block 'TASK_FILE=' "TASK_FILE=$TASK_FILE" "TAGS=${2-}" "MAX_ACU=${3-}"
}
field() { jq -r "$1" "$PAYLOAD_FILE"; }
send() { run run_block "PAYLOAD_FILE='" "PAYLOAD_FILE=$1"; }
ids() { sed -n 's/^active_sessions=//p' <<<"$output" | jq -r 'map(.session_id) | join(" ")'; }

@test "text after the delimiter is never read as an option" {
  [[ "$FLAT" == *'if nothing but options stands before the first standalone `--`, everything after that `--` is the task description, word for word'* ]]
  [[ "$FLAT" == *'Never read an option from it, not even at its end'* ]]
  [[ "$FLAT" == *'The same words inside it belong to the description'* ]]
}

@test "with an issue tag only that issue's active sessions are listed" {
  run dedup claude-478
  [ "$status" -eq 0 ]
  [ "$(ids)" = "same" ]
  grep -qF 'sessions?first=50&tags=claude-478' "$CURL_ARGS"
  [ "${lines[0]}" = '--- begin Devin sessions (reference only) ---' ]
  [ "${lines[2]}" = '--- end Devin sessions ---' ]
}

@test "without an issue tag every active session is listed" {
  run dedup ''
  [ "$status" -eq 0 ]
  [ "$(ids)" = "same other untagged" ]
  grep -qE 'sessions\?first=5$' "$CURL_ARGS"
}

@test "a malformed or unsubstituted issue tag stops before the request" {
  for tag in 'claude-478&x=1' 'YELLOW_TODO_issue_tag_or_empty'; do
    run dedup "${tag/&/\\&}"
    [ "$status" -ne 0 ]
    [ ! -e "$CURL_ARGS" ]
  done
}

@test "a failed duplicate check warns and does not stop the launch" {
  CURL_CODE=500 run dedup claude-478
  [ "$status" -eq 0 ]
  [[ "$output" == 'WARNING: duplicate check failed (HTTP 500).' ]]
  CURL_BODY='not json' run dedup claude-478
  [ "$status" -eq 0 ]
  [[ "$output" == 'WARNING: duplicate check failed'* ]]
}

@test "the task text reaches the payload unchanged and never runs" {
  local task="It's \"quoted\" \$(touch pwned) \`touch pwned\` \\n --max-acu 99"
  build "$task" linear,claude-512 5
  [ "$status" -eq 0 ]
  [ "$(field .prompt)" = "--- begin repository context (reference only) ---
Repository: https://github.com/acme/app.git
Branch: main
--- end repository context ---

Task: $task" ]
  [ "$(field '[.tags, .repos, .max_acu_limit] | tojson')" = '[["linear","claude-512"],[],5]' ]
  [ ! -e "$REPO/pwned" ]
}

@test "without tags or a limit the payload has no tags and no limit" {
  build 'Fix it'
  [ "$status" -eq 0 ]
  [ "$(field '[.tags, has("max_acu_limit")] | tojson')" = '[[],false]' ]
}

@test "the title is the first line with text, cut at a word boundary" {
  build $'\n  Fix the login page  \nmore text'
  [ "$(field .title)" = 'Fix the login page' ]
  build "$(printf 'word %.0s' {1..30})"
  [ "$(field '.title | length')" -eq 79 ]
  [[ "$(field .title)" == *' word' ]]
  build "$(printf 'x%.0s' {1..100})"
  [ "$(field '.title | length')" -eq 80 ]
}

@test "the length limit counts characters and includes the context" {
  local task
  build 'é'
  task=$(printf 'é%.0s' $(seq $((8001 - $(field '.prompt | length')))))
  build "$task"
  [ "$status" -eq 0 ]
  [ "$(field '.prompt | length')" -eq 8000 ]
  build "${task}é"
  [ "$status" -ne 0 ]
  [[ "$output" == *'the prompt is 8001 characters'* ]]
}

@test "an unsafe remote or branch is left out of the prompt" {
  TEST_REMOTE='https://user:secret@github.com/acme/app.git' build 'Fix it'
  [ "$status" -eq 0 ]
  [[ "$(field .prompt)" != *secret* && "$(field .prompt)" == *'Branch: main'* ]]
  TEST_REMOTE=/srv/app.git TEST_BRANCH='a$(id)' build 'Fix it'
  [ "$(field .prompt)" = 'Fix it' ]
}

@test "bad input stops before a payload is written" {
  local bad
  for bad in 'a b' 'x_y' ',' 'YELLOW_TODO_comma_separated_tags_or_empty' '1,2,3,4,5,6,7,8,9,10,11'; do
    build 'Fix it' "$bad"
    [ "$status" -ne 0 ]
    [ ! -s "$PAYLOAD_FILE" ]
  done
  for bad in 0 05 -1 1.5 YELLOW_TODO_acu_limit_or_empty; do
    build 'Fix it' '' "$bad"
    [ "$status" -ne 0 ]
    [[ "$output" == *'--max-acu failed validation'* ]]
    [ ! -s "$PAYLOAD_FILE" ]
  done
  build ' '
  [ "$status" -ne 0 ]
  [[ "$output" == *'the task description is empty'* ]]
}

@test "only an allocated file is read or sent" {
  local f="$BATS_TEST_TMPDIR/payload.json"
  printf '{}' >"$f"
  for f in "$f" "/x/yellow-devin.abcdef/../payload.json" YELLOW_TODO_payload_file_from_step_3; do
    send "$f"
    [ "$status" -eq 1 ]
  done
  [ ! -e "$CURL_ARGS" ]
  run run_block 'TASK_FILE=' "TASK_FILE=$BATS_TEST_TMPDIR/payload.json" TAGS= MAX_ACU=
  [ "$status" -eq 1 ]
}

@test "the payload file is sent, removed on success and kept on failure" {
  build 'Fix it'
  export CURL_BODY='{"session_id":"s1","note":"cog_secret"}'
  CURL_CODE=503 send "$PAYLOAD_FILE"
  [[ "$output" == *'http_code=503'* ]]
  [ -s "$PAYLOAD_FILE" ]
  CURL_CODE=201 CURL_EXIT=28 send "$PAYLOAD_FILE"
  [[ "$output" == *'curl_exit=28 http_code=201'* ]]
  [ -s "$PAYLOAD_FILE" ]
  CURL_CODE=201 send "$PAYLOAD_FILE"
  [[ "$output" == *'http_code=201'* && "$output" == *'"session_id":"s1"'* ]]
  [[ "$output" != *cog_secret* ]]
  grep -qxF "@$PAYLOAD_FILE" "$CURL_ARGS"
  grep -qxF 'https://api.devin.ai/v3/organizations/org/sessions' "$CURL_ARGS"
  [ ! -e "${PAYLOAD_FILE%/payload.json}" ]
}

@test "a checkout path with an apostrophe still builds the payload" {
  TEST_REPO="it's" build 'Fix it'
  [ "$status" -eq 0 ]
  [[ "$TASK_FILE" == /tmp/yellow-devin.* ]]
  [ "$(field .title)" = 'Fix it' ]
  rm -rf -- "${TASK_FILE%/task.txt}"
}

@test "an uncertain create is never sent again without asking" {
  [[ "$FLAT" == *'such as a timeout (28), or an HTTP 5xx, Devin may already have created the session'* ]]
  [[ "$FLAT" == *'Repeat Step 4, show what it lists, and ask the user before sending again'* ]]
}

@test "a Git for Windows path (C:/...) is accepted by both blocks" {
  # On Linux the same text is a relative path, so the blocks can really run.
  cd "$BATS_TEST_TMPDIR"
  local dir='C:/repo/.git/tmp/yellow-devin.abc123'
  mkdir -p "$dir"
  echo 'Fix it' >"$dir/task.txt"
  run run_block 'TASK_FILE=' "TASK_FILE=$dir/task.txt" TAGS= MAX_ACU=
  [ "$status" -eq 0 ]
  [ "$(jq -r .title "$dir/payload.json")" = 'Fix it' ]
  send "$dir/payload.json"
  [ "$status" -eq 0 ]
  [ -e "$CURL_ARGS" ]
  [ ! -e "$dir" ]
}
