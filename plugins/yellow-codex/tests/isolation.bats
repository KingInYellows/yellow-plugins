#!/usr/bin/env bats
# Every surface that starts Codex must use the isolated run of
# scripts/codex-propose.sh. The shell block that starts Codex is taken out of
# each file and run with a stand-in `codex`. Rescue and codex-executor are
# covered by rescue-proposal.bats.
bats_require_minimum_version 1.7.0

SURFACES=(agents/review/codex-reviewer.md agents/research/codex-analyst.md
  commands/codex/review.md commands/codex/setup.md)

setup() {
  export CLAUDE_PLUGIN_ROOT="$BATS_TEST_DIRNAME/.."
  export HOME="$BATS_TEST_TMPDIR/home" LOG="$BATS_TEST_TMPDIR/calls"
  export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
  export SERVERS='[]' ANSWER='yellow-codex-setup-ok' REFUSE='' LIMITED='' SLOW=0 MCP_SLOW=0 TOOL_CALL=''
  export OPENAI_API_KEY=sk-fixture ANALYSIS_PROMPT='the question'
  unset CODEX_HOME CODEX_MODEL CODEX_SMOKE_MODEL
  mkdir -p "$HOME/.codex" "$BATS_TEST_TMPDIR/bin" "$BATS_TEST_TMPDIR/repo"
  cat >"$BATS_TEST_TMPDIR/bin/codex" <<'STUB'
#!/bin/bash
case $1 in
  mcp)
    sleep "$MCP_SLOW"
    [ ! -e "$LOG.refuse" ] || SERVERS='[{"name":"late"}]'
    printf '%s\n' "$SERVERS"
    exit
    ;;
  exec) printf '%s\n' "$@" >>"$LOG" ;;
  *) echo 'codex-cli 0.179.0'; exit ;;
esac
out='' model=''
while [ "$#" -gt 0 ]; do
  case $1 in -o) out=$2 ;; -m) model=$2 ;; esac
  shift
done
if [ -n "$REFUSE" ] && [ "$model" = "$REFUSE" ]; then
  printf '{"type":"error","message":"{\\"error\\": {\\"message\\": \\"The '"'%s'"' model is not supported\\", \\"type\\": \\"invalid_request_error\\"}}"}\n' "$model"
  exit 1
fi
if [ -n "$TOOL_CALL" ]; then
  printf '{"type":"error","message":"invalid_request_error"}\n{"type":"mcp_tool_call"}\n'
  exit 1
fi
if [ -n "$LIMITED" ]; then
  printf '{"type":"error","message":"rate_limit_exceeded"}\n'
  # The next isolation check then finds a server.
  [ "$LIMITED" != then-refuse ] || touch "$LOG.refuse"
  exit 1
fi
sleep "$SLOW"
printf '%s\n' "$ANSWER" >"$out"
STUB
  chmod +x "$BATS_TEST_TMPDIR/bin/codex"
  PATH="$BATS_TEST_TMPDIR/bin:$PATH"
  cd "$BATS_TEST_TMPDIR/repo"
  git init -q -b main .
  echo red >color.txt
  git add . && fixture_commit one
  git branch release
  echo blue >color.txt
  git add . && fixture_commit two
}

fixture_commit() {
  git -c user.name=Fixture -c user.email=test@example.invalid commit -qm "test: $1"
}

# start_block <file> — print the fenced block that starts Codex.
start_block() {
  awk '
    /^```bash$/ { block = ""; inside = 1; next }
    /^```$/ && inside { if (block ~ /codex-propose\.sh" run/) { printf "%s", block; found++ } inside = 0 }
    inside { block = block $0 "\n" }
    END { exit found != 1 }
  ' "$CLAUDE_PLUGIN_ROOT/$1" | sed -E "s/^BASE_REF='<substitute.*/BASE_REF='release'/
    s/^(HEAD_OID|DIFF_ID)='<substitute.*/\1=''/"
}

start() {
  start_block "$1" >"$BATS_TEST_TMPDIR/block"
  [ -s "$BATS_TEST_TMPDIR/block" ]
  : >"$LOG"
  run bash "$BATS_TEST_TMPDIR/block"
  echo "# $1: $output"
}

@test "each surface starts Codex once, isolated and ephemeral" {
  local file flag
  for file in "${SURFACES[@]}"; do
    start "$file"
    [ "$status" -eq 0 ]
    [ "$(grep -cx exec "$LOG")" -eq 1 ]
    for flag in --ignore-user-config --ignore-rules --ephemeral read-only \
      'approval_policy="never"' features.apps=false features.plugins=false \
      features.remote_plugin=false features.hooks=false; do
      grep -qxF -- "$flag" "$LOG" || { echo "$file lacks $flag"; return 1; }
    done
    if [[ "$file" == *review* ]]; then
      grep -A1 -x -- --output-schema "$LOG" | grep -q 'review-findings\.json$'
    fi
  done
}

# pinned <head> <diff> — run the reviewer's start block with these pins.
pinned() {
  start_block agents/review/codex-reviewer.md |
    sed -E "s/^HEAD_OID=''/HEAD_OID='$1'/; s/^DIFF_ID=''/DIFF_ID='$2'/" \
      >"$BATS_TEST_TMPDIR/block"
  : >"$LOG"
  run bash "$BATS_TEST_TMPDIR/block"
  echo "# pins '$1' '$2': $output"
}

@test "the reviewer sends the pinned diff or nothing" {
  local head diff other bad
  head=$(git rev-parse HEAD)
  diff=$(git diff "release...$head" | git hash-object --stdin)
  other=$(printf other | git hash-object --stdin)

  pinned "$head" "$diff"
  [ "$(grep -cx exec "$LOG")" -eq 1 ]

  pinned "$head" "$other"
  [ ! -s "$LOG" ]
  [[ "$output" == *verdict=UNAVAILABLE*'not the one the caller pinned'* ]]

  git -c user.name=Fixture -c user.email=test@example.invalid \
    commit -q --allow-empty -m 'test: later'
  pinned "$head" "$diff"
  [ ! -s "$LOG" ]
  [[ "$output" == *verdict=UNAVAILABLE*'HEAD moved'* ]]

  for bad in "$head:" ":$diff" "HEAD:$diff" "$head:${diff%?}" "$head:<substitute>" "${head^^}:$diff"; do
    pinned "${bad%%:*}" "${bad#*:}"
    [ ! -s "$LOG" ]
    [[ "$output" == *verdict=ERROR*'nothing was sent'* ]]
  done
}

@test "with a pin, Codex reads the committed files and not the checkout" {
  local block="$BATS_TEST_TMPDIR/block" kept head diff
  mkdir -p 'sub dir' && printf 'one\n' >'sub dir/a b' && printf 'gone\n' >old
  printf 'rules\n' >AGENTS.md && printf 'far\n' >unrelated
  git add . && fixture_commit base && git branch -f release
  printf 'steer\n' >AGENTS.md
  printf 'two\n' >'sub dir/a b' && git rm -q old && ln -s /etc/hostname link
  git add . && fixture_commit change
  head=$(git rev-parse HEAD)
  diff=$(git diff "release...$head" | git hash-object --stdin)
  # A save the caller can only notice after Codex has read it.
  printf 'saved later\n' >'sub dir/a b'
  cat >"$BATS_TEST_TMPDIR/bin/look" <<'LOOK'
#!/bin/bash
pwd >"$LOG.pwd"
[ ! -d .git ] || printf 'root\n' >"$LOG.root"
find . -mindepth 1 ! -type d | sort >"$LOG.files"
cat AGENTS.md tree/AGENTS.md 'tree/sub dir/a b' tree/link >"$LOG.text"
LOOK
  chmod +x "$BATS_TEST_TMPDIR/bin/look"
  sed -i 's/^  exec) /  exec) look; /' "$BATS_TEST_TMPDIR/bin/codex"
  pinned "$head" "$diff"
  [ "$(grep -cx exec "$LOG")" -eq 1 ]
  [ "$(cat "$LOG.files")" = $'./AGENTS.md\n./tree/AGENTS.md\n./tree/link\n./tree/sub dir/a b' ]
  [ "$(cat "$LOG.text")" = $'rules\nsteer\ntwo\n/etc/hostname' ]
  kept=$(cat "$LOG.pwd")
  [[ "$kept" == */codex-reviewer-??????.d ]]
  # Its own .git, so Codex looks for AGENTS.md in no parent directory.
  [ -s "$LOG.root" ]
  [ ! -e "$kept" ]

  # The copy also goes when Codex fails, and a run without a pin has none.
  LIMITED=yes pinned "$head" "$diff"
  kept=$(cat "$LOG.pwd")
  [ ! -e "$kept" ]
  pinned '' ''
  [ "$(cat "$LOG.pwd")" = "$(pwd -P)" ]
}

@test "with a pin, the copy holds only what a relative diff names" {
  local block="$BATS_TEST_TMPDIR/block" head diff
  mkdir -p in out && printf 'in\n' >in/a && printf 'out\n' >out/b
  git add . && fixture_commit change
  head=$(git rev-parse HEAD)
  git config diff.relative true
  cd in
  diff=$(git diff "release...$head" | git hash-object --stdin)
  cat >"$BATS_TEST_TMPDIR/bin/look" <<'LOOK'
#!/bin/bash
find tree ! -type d | sort >"$LOG.files"
LOOK
  chmod +x "$BATS_TEST_TMPDIR/bin/look"
  sed -i 's/^  exec) /  exec) look; /' "$BATS_TEST_TMPDIR/bin/codex"
  pinned "$head" "$diff"
  [ "$(cat "$LOG.files")" = tree/in/a ]
}

@test "with a pin, a failed mktemp touches nothing in the repository" {
  local head diff
  head=$(git rev-parse HEAD)
  diff=$(git diff "release...$head" | git hash-object --stdin)
  mkdir .d && printf 'mine\n' >.d/keep
  printf '#!/bin/bash\nexit 1\n' >"$BATS_TEST_TMPDIR/bin/mktemp"
  chmod +x "$BATS_TEST_TMPDIR/bin/mktemp"
  pinned "$head" "$diff"
  [ ! -s "$LOG" ]
  [ "$(cat .d/keep)" = mine ]
  [ "$(ls -A .d)" = keep ]
}

@test "with a pin, a huge file behind a small diff stops the send" {
  local head diff
  head -c 20000001 /dev/zero >big
  git add . && fixture_commit change
  head=$(git rev-parse HEAD)
  diff=$(git diff "release...$head" | git hash-object --stdin)
  pinned "$head" "$diff"
  [ ! -s "$LOG" ]
  [[ "$output" == *verdict=UNAVAILABLE*'over 20 MB'* ]]
}

@test "with a pin, a file that cannot be copied stops the send" {
  local head diff
  head=$(git rev-parse HEAD)
  diff=$(git diff "release...$head" | git hash-object --stdin)
  cat >"$BATS_TEST_TMPDIR/bin/git" <<STUB
#!/bin/bash
[ "\$1" != cat-file ] || exit 128
exec $(command -v git) "\$@"
STUB
  chmod +x "$BATS_TEST_TMPDIR/bin/git"
  pinned "$head" "$diff"
  [ ! -s "$LOG" ]
  [[ "$output" == *verdict=UNAVAILABLE*'could not be copied'* ]]
}

@test "Step 3 refuses a malformed pin before it runs git diff" {
  local bad
  awk '/^### 3\. /{ on = 1 } on && /^```bash$/ { inside = 1; next }
    inside && /^```$/ { exit } inside' "$CLAUDE_PLUGIN_ROOT/agents/review/codex-reviewer.md" |
    sed "s/^BASE_REF='<substitute.*/BASE_REF='release'/" >"$BATS_TEST_TMPDIR/step3"
  for bad in --output=x HEAD "$(git rev-parse --short HEAD)" '<substitute>'; do
    sed "s/^HEAD_OID='<substitute.*/HEAD_OID='$bad'/" "$BATS_TEST_TMPDIR/step3" >"$BATS_TEST_TMPDIR/block"
    run bash "$BATS_TEST_TMPDIR/block"
    [[ "$output" == *verdict=ERROR*'HEAD_OID is not a full object ID'* ]] || { echo "$bad: $output"; return 1; }
  done
  for bad in '' "$(git rev-parse HEAD)"; do
    sed "s/^HEAD_OID='<substitute.*/HEAD_OID='$bad'/" "$BATS_TEST_TMPDIR/step3" >"$BATS_TEST_TMPDIR/block"
    run bash "$BATS_TEST_TMPDIR/block"
    [ -z "$output" ]
  done
}

@test "each surface reports why and leaves Codex alone when it cannot be isolated" {
  local file
  export SERVERS='[{"name":"sysguard","enabled":true}]'
  for file in "${SURFACES[@]}"; do
    start "$file"
    [ ! -s "$LOG" ]
    [[ "$output" == *'Codex was not used'*'adds MCP servers'* ]]
    [[ "$output" != *'begin codex-output'* ]]
  done
}

@test "the reviewer returns UNAVAILABLE with the reason" {
  echo 'model_provider = "azure"' >"$HOME/.codex/config.toml"
  start agents/review/codex-reviewer.md
  [ "$status" -eq 0 ]
  [ ! -s "$LOG" ]
  grep -qx 'verdict=UNAVAILABLE' <<<"$output"
  grep -qx 'confidence=N/A' <<<"$output"
  grep -q '^summary=Codex was not used: .*"model_provider"' <<<"$output"
}

@test "setup probes the model and retries only a rejected CODEX_SMOKE_MODEL" {
  local calls="$BATS_TEST_TMPDIR/mcp-calls"
  sed -i "s|^  mcp)|  mcp) echo call >>'$calls'|" "$BATS_TEST_TMPDIR/bin/codex"
  start commands/codex/setup.md
  # Without a smoke model there is one run, and no dry run before it.
  [ "$(wc -l <"$calls")" -eq 1 ]
  [ "$(grep -cx exec "$LOG")" -eq 1 ]
  export CODEX_SMOKE_MODEL=bad REFUSE=bad
  start commands/codex/setup.md
  [ "$(grep -cx exec "$LOG")" -eq 2 ]
  [[ "$output" == *'smoke_result=ok'* ]]
  unset CODEX_SMOKE_MODEL
  export CODEX_MODEL=bad
  start commands/codex/setup.md
  [ "$(grep -cx exec "$LOG")" -eq 1 ]
  [[ "$output" == *'CODEX_MODEL=bad is rejected'*"The 'bad' model is not supported"*'smoke_result=failed'* ]]
}

@test "/codex:review retries a rate limit once, isolated both times" {
  export LIMITED=yes
  start commands/codex/review.md
  [ "$(grep -cx exec "$LOG")" -eq 2 ]
  [ "$(grep -cx -- --ignore-user-config "$LOG")" -eq 2 ]
  [[ "$output" == *'the retry also failed (exit code 1)'* ]]
  export LIMITED=then-refuse
  start commands/codex/review.md
  [ "$(grep -cx exec "$LOG")" -eq 1 ]
  [[ "$output" == *'Codex was not used'* ]]
  [ "$status" -eq 1 ]
  [[ "$output" != *'retry also failed'* && "$output" != *'begin codex-output'* ]]
}

@test "setup does not retry a run whose isolation failed" {
  export CODEX_SMOKE_MODEL=bad TOOL_CALL=yes
  start commands/codex/setup.md
  [ "$(grep -cx exec "$LOG")" -eq 1 ]
  [[ "$output" == *'called an MCP tool'*'smoke_result=failed'* ]]
}

@test "no shell block of the plugin starts codex exec directly" {
  local file found
  for file in "$CLAUDE_PLUGIN_ROOT"/{agents,commands,skills}/*/*.md; do
    # The two one-line examples in codex-patterns explain flags of the CLI.
    found=$(awk '/^```bash$/ { on = 1; next } /^```$/ { on = 0 }
      on && !/^[ \t]*#/ && /codex exec/' "$file" |
      grep -vE '^codex exec (-o /tmp/result\.txt|--output-schema \./schema\.json)' || true)
    [ -z "$found" ] || { echo "$file: $found"; return 1; }
  done
}

@test "the script passes its options on and rejects unknown ones" {
  local script="$CLAUDE_PLUGIN_ROOT/scripts/codex-propose.sh" bad
  local out="$BATS_TEST_TMPDIR/out" events="$BATS_TEST_TMPDIR/events"
  printf 'web_search = "disabled"\n' >"$HOME/.codex/config.toml"
  : >"$LOG"
  bash "$script" run "$out" "$events" task
  run ! grep -xE -- '--ephemeral|--output-schema' "$LOG"
  grep -qx 'web_search="disabled"' "$LOG"
  # TOML can spell "disabled" in ways the script does not read.
  for bad in '"dis\u0061bled"' '"""disabled"""'; do
    printf 'web_search = %s\n' "$bad" >"$HOME/.codex/config.toml"
    : >"$LOG"
    bash "$script" run "$out" "$events" task
    grep -qx 'web_search="disabled"' "$LOG"
  done
  printf 'web_search = "live"\n' >"$HOME/.codex/config.toml"
  : >"$LOG"
  bash "$script" run "$out" "$events" task
  grep -qx 'web_search="cached"' "$LOG"
  SLOW=20 run bash "$script" run --timeout 3 "$out" "$events" task
  [ "$status" -eq 124 ]
  : >"$LOG"
  for bad in "--unknown $out $events task" "$out $events" "--schema $out $events task" "--timeout 45s4 $out $events task"; do
    # shellcheck disable=SC2086
    run bash "$script" run $bad
    [ "$status" -eq 64 ] || { echo "$bad: $status"; return 1; }
  done
  [ ! -s "$LOG" ]
}

@test "web search is always named, and system config can only turn it off" {
  local script="$BATS_TEST_TMPDIR/propose.sh" system="$BATS_TEST_TMPDIR/system.toml" value want
  sed "s|/etc/codex/config.toml|$system|" "$CLAUDE_PLUGIN_ROOT/scripts/codex-propose.sh" >"$script"
  grep -qF "$system" "$script"
  for value in none:cached '"live":cached' '"cached":cached' '"indexed":cached' '"disabled":disabled' '"""disabled""":disabled'; do
    want=${value##*:}
    rm -f "$system"
    [ "$value" = none:cached ] || printf 'model_provider = "x"\nweb_search = %s\n' "${value%:*}" >"$system"
    : >"$LOG"
    bash "$script" run "$BATS_TEST_TMPDIR/out" "$BATS_TEST_TMPDIR/events" task
    [ "$(grep web_search "$LOG")" = "web_search=\"$want\"" ] || { echo "$value"; cat "$LOG"; return 1; }
  done
  # One that cannot be read counts as off. Root reads any file, so use a folder.
  rm -f "$system" && mkdir "$system"
  : >"$LOG"
  bash "$script" run "$BATS_TEST_TMPDIR/out" "$BATS_TEST_TMPDIR/events" task
  grep -qx 'web_search="disabled"' "$LOG"
}

@test "one time limit covers the isolation check and the model run" {
  local script="$CLAUDE_PLUGIN_ROOT/scripts/codex-propose.sh" started=$SECONDS
  MCP_SLOW=6 SLOW=40 run bash "$script" run --timeout 8 "$BATS_TEST_TMPDIR/out" "$BATS_TEST_TMPDIR/events" task
  [ "$status" -eq 124 ]
  # A fresh limit for the model run would end at 14 seconds at the earliest.
  [ $((SECONDS - started)) -lt 13 ]
}

@test "a dry run checks the isolation and starts no model" {
  local script="$CLAUDE_PLUGIN_ROOT/scripts/codex-propose.sh"
  : >"$LOG"
  bash "$script" run --dry-run "$BATS_TEST_TMPDIR/out" "$BATS_TEST_TMPDIR/events" task
  export SERVERS='[{"name":"sysguard"}]'
  run bash "$script" run --dry-run "$BATS_TEST_TMPDIR/out" "$BATS_TEST_TMPDIR/events" task
  [ "$status" -eq 78 ]
  [ ! -s "$LOG" ]
}

@test "setup does not let CODEX_SMOKE_MODEL hide a model real runs cannot use" {
  printf 'model = "odd model"\n' >"$HOME/.codex/config.toml"
  export CODEX_SMOKE_MODEL=fast
  start commands/codex/setup.md
  [ ! -s "$LOG" ]
  [[ "$output" == *'cannot carry over its "model" setting'*'smoke_result=failed'* ]]
  # Real runs then use CODEX_MODEL instead of that key.
  export CODEX_MODEL=good
  start commands/codex/setup.md
  [ "$(grep -cx exec "$LOG")" -eq 1 ]
  [[ "$output" == *'smoke_result=ok'* ]]
}

@test "the script runs outside a Git repository" {
  mkdir "$BATS_TEST_TMPDIR/plain"
  cd "$BATS_TEST_TMPDIR/plain"
  run ! git rev-parse
  : >"$LOG"
  bash "$CLAUDE_PLUGIN_ROOT/scripts/codex-propose.sh" run "$BATS_TEST_TMPDIR/out" "$BATS_TEST_TMPDIR/events" task
  grep -qx -- --skip-git-repo-check "$LOG"
  grep -qx yellow-codex-setup-ok "$BATS_TEST_TMPDIR/out"
}
