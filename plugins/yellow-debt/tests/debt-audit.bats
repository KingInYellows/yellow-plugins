#!/usr/bin/env bats
# lib/debt-audit.sh: an audit replaces only the pending todos the user was asked
# about, and only in categories whose scanner finished (CLAUDE-481).

bats_require_minimum_version 1.5.0

PLUGIN_ROOT="$BATS_TEST_DIRNAME/.."
OUT=.debt/scanner-output

setup() {
  if ! { command -v yq && yq --help 2>&1 | grep -qi 'jq wrapper\|kislyuk'; } >/dev/null; then
    [ -z "${CI:-}" ] || { echo "kislyuk yq is required in CI"; return 1; }
    skip "kislyuk yq not installed"
  fi
  mkdir -p "$BATS_TEST_TMPDIR/repo"
  cd "$BATS_TEST_TMPDIR/repo"
  git init -q -b main .
  mkdir -p todos/debt "$OUT"
  todo 001 complexity
  todo 002 duplication
  todo 003 architecture
  printf 'complexity\nduplication\n' > .debt/scanners-to-run.txt
}

audit() { bash "$PLUGIN_ROOT/lib/debt-audit.sh" "$@"; }

# Usage: lib FUNCTION ARGS...
lib() { CLAUDE_PLUGIN_ROOT="$PLUGIN_ROOT" bash -c '. "$1" && shift && "$@"' _ "$PLUGIN_ROOT/lib/validate.sh" "$@"; }

todo() {
  printf -- '---\nid: "%s"\nstatus: pending\ncategory: %s\nseverity: high\ntitle: T\n---\nBody.\n' "$1" "$2" \
    > "todos/debt/$1-pending-high-$2.md"
}

# Usage: scan NAME STATUS
scan() {
  printf '{"schema_version":"2.0","scanner":"%s-scanner","status":"%s","findings":[{"category":"%s","severity":"high","effort":"small","finding":"f","file":{"path":"a.ts","lines":"1"},"fix":"x","failure_scenario":null,"confidence":0.8}]}' \
    "$1" "$2" "$1" > "$OUT/$1-scanner.json"
}

value() { sed -n "s/^$1: //p" <<<"$output"; }

approve() { APPROVED="$(audit pending complexity duplication | sed -n 's/^pending: //p')"; }

@test "pending prints the digest, count and names of the named categories only" {
  run --separate-stderr audit pending complexity duplication
  [ "$status" -eq 0 ]
  [[ "$(value pending)" =~ ^[0-9a-f]{16}$ ]]
  [ "$(value count)" = 2 ]
  [[ "$output" == *001-*002-* && "$output" != *003-* ]]
  run --separate-stderr audit pending security-debt
  [ "$output" = 'pending: none' ]
  run audit pending '../x'
  [ "$status" -eq 1 ]
  run audit pending
  [ "$status" -eq 1 ]
}

@test "finish passes the whole approval on when every scanner has results" {
  approve
  scan complexity success
  scan duplication success
  run --separate-stderr audit finish "$APPROVED" complexity duplication
  [ "$status" -eq 0 ]
  [ "$(value result)" = complete ]
  [ "$(value replace-categories)" = 'complexity duplication' ]
  [ "$(value approved-pending)" = "$APPROVED" ]
  [ "$(value success)" = "$OUT/complexity-scanner.json"$'\n'"$OUT/duplication-scanner.json" ]
}

@test "a failed scanner keeps its pending todos through the delete" {
  approve
  scan complexity success
  run --separate-stderr audit finish "$APPROVED" complexity
  [ "$status" -eq 0 ]
  [ "$(value result)" = partial ]
  [ "$(value failed)" = 'duplication (it did not complete)' ]
  [ "$(value replace-categories)" = complexity ]
  narrowed="$(value approved-pending)"
  [ "$narrowed" != "$APPROVED" ]
  # The approval for one category does not cover the other.
  run lib debt_delete_pending "$narrowed" complexity duplication
  [ "$status" -eq 3 ]
  run lib debt_delete_pending "$narrowed" complexity
  [ "$status" -eq 0 ]
  [ ! -e todos/debt/001-pending-high-complexity.md ]
  [ -f todos/debt/002-pending-high-duplication.md ]
  [ -f todos/debt/003-pending-high-architecture.md ]
}

@test "a partial scan is used, but its category is not replaced" {
  approve
  scan complexity success
  scan duplication partial
  run --separate-stderr audit finish "$APPROVED" complexity duplication
  [ "$(value result)" = partial ]
  [ "$(value partial)" = "$OUT/duplication-scanner.json" ]
  [ "$(value replace-categories)" = complexity ]
  scan complexity partial
  run --separate-stderr audit finish "$APPROVED" complexity duplication
  [ "$(value replace-categories)" = none ]
  [ "$(value approved-pending)" = none ]
}

@test "a completed scanner without a usable output counts as failed" {
  local bad
  approve
  scan complexity success
  for bad in '' '{}' '[]' 'not json' '{"schema_version":"1.0","status":"success","findings":[]}' \
    '{"schema_version":"2.0","status":"error","findings":[]}' \
    '{"schema_version":"2.0","status":"success"}' \
    '{"schema_version":"2.0","status":"success","findings":[{"category":"duplication"}]}' \
    '{"schema_version":"2.0","status":"success","findings":[]}{}'; do
    printf '%s' "$bad" > "$OUT/duplication-scanner.json"
    run --separate-stderr audit finish "$APPROVED" complexity duplication
    [ "$status" -eq 0 ]
    [[ "$(value failed)" == 'duplication ('* ]] || { echo "accepted: $bad"; return 1; }
    [ "$(value replace-categories)" = complexity ]
  done
  # No findings at all is a result.
  printf '{"schema_version":"2.0","status":"success","findings":[]}' > "$OUT/duplication-scanner.json"
  run --separate-stderr audit finish "$APPROVED" complexity duplication
  [ "$(value result)" = complete ]
}

@test "a finding with a missing or invalid field fails its scanner, so its todos are kept" {
  local edit field
  approve
  scan complexity success
  while IFS='|' read -r field edit; do
    scan duplication success
    # A valid finding comes first, so every finding has to be checked.
    jq -c ".findings += [.findings[0] | $edit]" "$OUT/duplication-scanner.json" > bad.json
    cp bad.json "$OUT/duplication-scanner.json"
    run --separate-stderr audit finish "$APPROVED" complexity duplication
    [ "$status" -eq 0 ]
    [ "$(value failed)" = "duplication (a finding does not fit the v2.0 schema: $field)" ] || { echo "$edit: $output"; return 1; }
    [ "$(value replace-categories)" = complexity ]
  done <<'EDITS'
confidence|del(.confidence)
confidence|.confidence = null
confidence|.confidence = "0.8"
confidence|.confidence = 2.5
confidence|.confidence = -0.5
file.lines|del(.file.lines)
file.lines|.file.lines = 45
file.lines|.file.lines = "0"
file.lines|.file.lines = "9-2"
file.lines|.file.lines = "all"
file.path|.file = "a.ts"
severity|.severity = "urgent"
effort|del(.effort)
fix|.fix = ""
failure_scenario|.failure_scenario = 1
category|.category = null
EDITS
  # The synthesizer lowercases severity, so its case does not matter here.
  scan duplication success
  jq -c '.findings[0] |= (.severity = "High" | .file.lines = "9-12" | del(.failure_scenario))' "$OUT/duplication-scanner.json" > good.json
  cp good.json "$OUT/duplication-scanner.json"
  run --separate-stderr audit finish "$APPROVED" complexity duplication
  [ "$(value result)" = complete ] || { echo "$output"; return 1; }
}

@test "finish aborts when more than half of the scanners failed" {
  approve
  run --separate-stderr audit finish "$APPROVED"
  [ "$status" -eq 0 ]
  [ "$(value result)" = abort ]
  [ -z "$(value approved-pending)" ]
  [ "$(ls todos/debt | wc -l)" -eq 3 ]
}

@test "finish drops the approval when the pending todos changed since the question" {
  approve
  scan complexity success
  scan duplication success
  todo 004 complexity
  run --separate-stderr audit finish "$APPROVED" complexity duplication
  [ "$(value approval)" = changed ]
  [ -z "$(value approved-pending)" ]
  # A todo outside this run does not matter.
  rm todos/debt/004-*
  todo 005 architecture
  run --separate-stderr audit finish "$APPROVED" complexity duplication
  [ "$(value approved-pending)" = "$APPROVED" ]
}

@test "finish refuses a bad digest, a foreign scanner and a symlinked output" {
  approve
  run audit finish "$APPROVED" architecture
  [ "$status" -eq 1 ]
  run audit finish 'x' complexity
  [ "$status" -eq 1 ]
  scan complexity success
  scan duplication success
  mv "$OUT/duplication-scanner.json" elsewhere.json
  ln -s "$PWD/elsewhere.json" "$OUT/duplication-scanner.json"
  run --separate-stderr audit finish "$APPROVED" complexity duplication
  [ "$(value failed)" = 'duplication (no output file)' ]
  rm .debt/scanners-to-run.txt
  run audit finish "$APPROVED" complexity
  [ "$status" -eq 1 ]
}
