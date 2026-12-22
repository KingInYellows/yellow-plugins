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

check() { # check <expected prefix> [token]
  run node "$CORE/lib/codex-target-state.js" "${2-$TOKEN}"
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
  mv .git "$TMP/gone"
  check 'target unreadable: [yellow-codex] The state of the files could not be read'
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
  [[ "$text" == *'last line is `Target state: <token>`'*'complete diff'*"Apply Codex's fixes?"*'lib/codex-target-state.js" '*'`target unchanged`: before the first edit, read every file'*'redacted credential'*'apply nothing'*'apply exactly'*'`target changed`: apply nothing'*'Anything else'*'apply nothing'* ]]
  # codex-executor must keep ending its report with the line /flow:work reads.
  grep -A1 -F -- '--- end codex-output ---' "$PLUGIN_DIR/../yellow-codex/agents/workflow/codex-executor.md" | grep -q '^Target state: '
}
