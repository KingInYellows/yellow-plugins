#!/usr/bin/env bats
# Tests for scripts/devin-message.sh, with a fake curl and a fake gh.
#
# Run from the plugin directory: `bats tests/`

setup() {
  SCRIPT="$(cd "$BATS_TEST_DIRNAME/.." && pwd)/scripts/devin-message.sh"
  export T="$BATS_TEST_TMPDIR"
  mkdir -p "$T/bin" "$T/repo"
  # Prints the next code in $CODES per call; keeps each URL and the last payload.
  cat >"$T/bin/curl" <<'SH'
#!/usr/bin/env bash
for arg in "$@"; do
  case "$arg" in
    http*) echo "$arg" >>"$T/urls" ;;
    @-) cat >"$T/sent" ;;
  esac
done
read -ra codes <<<"$CODES"
n=$(wc -l <"$T/urls")
printf '{"note":"cog_secret"}\n%s' "${codes[n - 1]}"
exit "${CURL_EXIT:-0}"
SH
  cat >"$T/bin/gh" <<'SH'
#!/bin/sh
if [ "$1" = api ]; then
  if [ -n "$GH_WAIT" ]; then
    : >"$T/reading"
    for _ in $(seq 100); do [ -e "$T/go" ] && break; sleep 0.1; done
  fi
  cat "$T/existing" 2>/dev/null
  exit "${GH_API_EXIT:-0}"
fi
printf '%s ' "$@" >"$T/gh-args"
cat >"$T/comment"
exit "${GH_EXIT:-0}"
SH
  chmod +x "$T/bin/curl" "$T/bin/gh"
  PATH="$T/bin:$PATH"
  export CODES=200 DEVIN_ORG_ID=org-1 DEVIN_SERVICE_USER_TOKEN=cog_x
  cd "$T/repo"
  git init -q
  FILE=$(bash "$SCRIPT" allocate)
  TEXT=$'say $(touch pwned) `touch pwned` \'"\nEOF\nend'
  printf '%s\n' "$TEXT" >"$FILE"
}

@test "the message is sent word for word, never run, and its file deleted" {
  run bash "$SCRIPT" send "$FILE" session-1
  [ "$status" -eq 0 ]
  [ ! -e pwned ]
  [ "$(jq -r .message "$T/sent")" = "$TEXT" ]
  [ "$(jq -r 'keys | join(",")' "$T/sent")" = message ]
  [ "$(cat "$T/urls")" = https://api.devin.ai/v3/organizations/org-1/sessions/session-1/messages ]
  [[ "$output" == *'curl_exit=0 http_code=200'* ]]
  [[ "$output" != *cog_secret* ]]
  [ ! -e "${FILE%/message.txt}" ]
}

@test "a 403 falls back to the enterprise endpoint once" {
  CODES='403 200' run bash "$SCRIPT" send "$FILE" session-1
  [ "$status" -eq 0 ]
  [ "$(tail -n 1 "$T/urls")" = https://api.devin.ai/v3/enterprise/sessions/session-1/messages ]
}

@test "a failed send exits 1, is not repeated, and keeps the file" {
  CODES='500 200' run bash "$SCRIPT" send "$FILE" session-1
  [ "$status" -eq 1 ]
  [ "$(wc -l <"$T/urls")" -eq 1 ]
  [ -f "$FILE" ]
  # A retry sends the same text, trailing line breaks included.
  printf 'hi\n\n' >"$FILE"
  for _ in 1 2; do
    CODES='500 500 500' run bash "$SCRIPT" send "$FILE" session-1
    [ "$(jq .message "$T/sent")" = '"hi\n\n"' ]
  done
  rm "$T/urls"
  CODES='000 000 000' CURL_EXIT=28 run bash "$SCRIPT" send "$FILE" session-1
  [ "$status" -eq 1 ]
  [[ "$output" == *'curl_exit=28'* ]]
  [ -f "$FILE" ]
}

@test "a token is neither sent nor left in the kept file" {
  printf 'use cog_abc123 and apk_def\n' >"$FILE"
  CODES=500 run bash "$SCRIPT" send "$FILE" session-1
  [ "$status" -eq 1 ]
  [ "$(jq -r .message "$T/sent")" = 'use ***REDACTED*** and ***REDACTED***' ]
  [ "$(cat "$FILE")" = 'use ***REDACTED*** and ***REDACTED***' ]
}

@test "2000 characters pass and 2001 are refused, not truncated" {
  printf 'é%.0s' $(seq 2001) >"$FILE"
  run bash "$SCRIPT" send "$FILE" session-1
  [ "$status" -eq 2 ]
  [ ! -e "$T/urls" ]
  printf 'é%.0s' $(seq 2000) >"$FILE"
  run bash "$SCRIPT" send "$FILE" session-1
  [ "$status" -eq 0 ]
}

@test "bad IDs, files and placeholders are refused before any request" {
  run bash "$SCRIPT" send "$FILE" '../x/../../y'
  [ "$status" -eq 2 ]
  run bash "$SCRIPT" send "$FILE" short
  [ "$status" -eq 2 ]
  DEVIN_ORG_ID='a/b' run bash "$SCRIPT" send "$FILE" session-1
  [ "$status" -eq 2 ]
  DEVIN_SERVICE_USER_TOKEN='' run bash "$SCRIPT" send "$FILE" session-1
  [ "$status" -eq 2 ]
  run bash "$SCRIPT" send YELLOW_TODO_MESSAGE_FILE session-1
  [ "$status" -eq 2 ]
  printf 'x\n' >mine.txt
  run bash "$SCRIPT" send "$PWD/mine.txt" session-1
  [ "$status" -eq 2 ]
  run bash "$SCRIPT" discard "$PWD/mine.txt"
  [ "$status" -eq 2 ]
  [ -f mine.txt ]
  # A relative path of the right shape.
  mkdir abcdef
  printf 'x\n' >abcdef/message.txt
  run bash "$SCRIPT" discard abcdef/message.txt
  [ "$status" -eq 2 ]
  [ -f abcdef/message.txt ]
  # A path of the right shape outside this checkout, and a symlinked directory.
  mkdir -p "$T/yellow-devin.abcdef"
  printf 'x\n' >"$T/yellow-devin.abcdef/message.txt"
  run bash "$SCRIPT" discard "$T/yellow-devin.abcdef/message.txt"
  [ "$status" -eq 2 ]
  ln -s "$T/yellow-devin.abcdef" .git/tmp/yellow-devin.zzzzzz
  run bash "$SCRIPT" discard "$PWD/.git/tmp/yellow-devin.zzzzzz/message.txt"
  [ "$status" -eq 2 ]
  [ -f "$T/yellow-devin.abcdef/message.txt" ]
  run bash "$SCRIPT" comment "$FILE" 'YELLOW_TODO_PR_NUMBER' a/b
  [ "$status" -eq 2 ]
  [ ! -e "$T/urls" ]
  [ ! -e "$T/gh-args" ]
}

@test "a comment starts with one @devin, has no tokens, and is never run" {
  printf 'found cog_abc and apk_def $(touch pwned)\n' >"$FILE"
  run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 0 ]
  [ ! -e pwned ]
  [ "$(cat "$T/gh-args")" = 'pr comment 12 --repo acme/app --body-file - ' ]
  [ "$(head -n 1 "$T/comment")" = '@devin found ***REDACTED*** and ***REDACTED*** $(touch pwned)' ]
  [ ! -e "$FILE" ]

  FILE=$(bash "$SCRIPT" allocate)
  printf '@devin fix cog_abc\n' >"$FILE"
  GH_EXIT=1 run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  [ "$(head -n 1 "$T/comment")" = '@devin fix ***REDACTED***' ]
  [ "$(cat "$FILE")" = '@devin fix ***REDACTED***' ]
}

@test "a failed send and then a failed comment leave no token on disk" {
  printf 'found cog_abc\n' >"$FILE"
  CODES='403 403' run bash "$SCRIPT" send "$FILE" session-1
  [ "$status" -eq 1 ]
  GH_EXIT=1 run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  run grep -r cog_abc .git/tmp
  [ "$status" -eq 1 ]
}

@test "a retry after a post that landed does not post again" {
  GH_EXIT=1 run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  mv "$T/comment" "$T/existing"
  run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 0 ]
  [[ "$output" == *'already on the PR'* ]]
  [ ! -e "$T/comment" ]
  [ ! -e "$FILE" ]
}

@test "two comment calls at once post one comment" {
  GH_WAIT=1 bash "$SCRIPT" comment "$FILE" 12 acme/app >/dev/null 2>&1 3>&- &
  local first=$!
  for _ in $(seq 100); do [ -e "$T/reading" ] && break; sleep 0.1; done
  run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  [[ "$output" == *'another call is posting'* ]]
  [ ! -e "$T/comment" ]
  : >"$T/go"
  wait "$first"
  [ -s "$T/comment" ]
  [ ! -e "${FILE%/message.txt}" ]
}

@test "a failed comment releases its lock, and discard clears a left one" {
  GH_EXIT=1 run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ ! -e "${FILE%/message.txt}/lock" ]
  mkdir "${FILE%/message.txt}/lock"
  run bash "$SCRIPT" discard "$FILE"
  [ ! -e "${FILE%/message.txt}" ]
}

@test "nothing is posted when the PR comments cannot be read" {
  GH_API_EXIT=1 run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  [ ! -e "$T/comment" ]
  [ -f "$FILE" ]
}
