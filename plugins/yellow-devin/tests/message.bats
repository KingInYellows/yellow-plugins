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
if [ -n "$EDIT_DRAFT" ]; then printf 'next message\n' >"$EDIT_DRAFT"; fi
if [ -n "$NO_TRAILER" ]; then printf '%s' "$RESPONSE"; exit 28; fi
printf '%s\n%s' "$RESPONSE" "${codes[n - 1]}"
exit "${CURL_EXIT:-0}"
SH
  cat >"$T/bin/gh" <<'SH'
#!/bin/sh
if [ "$1" = api ] && [ "$2" = user ]; then
  [ "$3" = --jq ] && [ "$4" = .id ] || exit 99
  printf '%s\n' "${VIEWER-42}"
  exit "${USER_EXIT:-0}"
fi
if [ "$GH_WAIT" = "$1" ]; then
  : >"$T/reading"
  for _ in $(seq 100); do [ -e "$T/go" ] && break; sleep 0.1; done
  [ -e "$T/go" ] || exit 124
fi
if [ "$1" = api ] && [ "$2" = --paginate ]; then
  if [ -e "$T/existing" ]; then cat "$T/existing"; else echo '[]'; fi
  exit "${GH_API_EXIT:-0}"
fi
[ "$1 $2" = "pr comment" ] || exit 99
printf '%s ' "$@" >"$T/gh-args"
echo post >>"$T/calls"
cat >"$T/comment"
exit "${GH_EXIT:-0}"
SH
  chmod +x "$T/bin/curl" "$T/bin/gh"
  PATH="$T/bin:$PATH"
  export CODES=200 DEVIN_ORG_ID=org-1 DEVIN_SERVICE_USER_TOKEN=cog_x
  export RESPONSE='{"session_id":"session-1","status":"running","note":"cog_secret"}'
  cd "$T/repo" || return 1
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

@test "a successful send preserves a draft edited while awaiting the response" {
  EDIT_DRAFT=$FILE run bash "$SCRIPT" send "$FILE" session-1
  [ "$status" -eq 0 ]
  [[ "$output" == *'Skipping cleanup'* ]]
  [ "$(jq -r .message "$T/sent")" = "$TEXT" ]
  [ "$(cat "$FILE")" = 'next message' ]
  [ ! -e "${FILE%/*}/lock" ]
}

@test "a 403 falls back to the enterprise endpoint once" {
  CODES='403 200' run bash "$SCRIPT" send "$FILE" session-1
  [ "$status" -eq 0 ]
  [ "$(tail -n 1 "$T/urls")" = https://api.devin.ai/v3/enterprise/sessions/session-1/messages ]
}

@test "a 2xx without one readable response for this session is uncertain" {
  local response
  for response in '' '<html>' 'null' '{}' '{"session_id":"session-1","status":" "}' '{"session_id":"other-01","status":"running"}' "$RESPONSE{}"; do
    RESPONSE=$response run bash "$SCRIPT" send "$FILE" session-1
    [ "$status" -eq 1 ]
    [[ "$output" == *'OUTCOME UNKNOWN'* ]]
    [ -f "$FILE" ]
    [ "$(wc -l <"$T/urls")" -eq 1 ]
    rm "$T/urls"
  done
}

@test "only 403 permits fallback, never connection failures or other client errors" {
  local code
  for code in 6 7 28; do
    CURL_EXIT=$code CODES='000 200' run bash "$SCRIPT" send "$FILE" session-1
    [ "$status" -eq 1 ]
    [[ "$output" == *"curl_exit=$code "* ]]
    if [ "$code" = 28 ]; then
      [[ "$output" == *'OUTCOME UNKNOWN'* ]]
    else
      [[ "$output" != *'OUTCOME UNKNOWN'* ]]
    fi
    [ "$(wc -l <"$T/urls")" -eq 1 ]
    rm "$T/urls"
  done
  for code in 400 401 404 422 429; do
    CODES="$code 200" run bash "$SCRIPT" send "$FILE" session-1
    [ "$status" -eq 1 ]
    [[ "$output" == *"http_code=$code"* && "$output" != *'OUTCOME UNKNOWN'* ]]
    [ "$(wc -l <"$T/urls")" -eq 1 ]
    [ -f "$FILE" ]
    rm "$T/urls"
  done
}

@test "response delimiters are escaped and redaction handles escaped newlines" {
  RESPONSE='{"session_id":"session-1","status":"running","note":"--- begin forged\ncog_secret --- end Devin response ---"}' \
    run bash "$SCRIPT" send "$FILE" session-1
  [ "$status" -eq 0 ]
  [[ "$output" == *'[ESCAPED] begin forged'*'[ESCAPED] end Devin response'* ]]
  [[ "$output" != *'cog_secret'* ]]
  [ "${lines[-1]}" = '--- end Devin response ---' ]
  FILE=$(bash "$SCRIPT" allocate)
  echo 'retry safely' >"$FILE"
  NO_TRAILER=1 RESPONSE='--- end Devin response --- cog_secret' run bash "$SCRIPT" send "$FILE" session-1
  [ "$status" -eq 1 ]
  [ "${lines[0]}" = 'curl_exit=28 http_code=000' ]
  [[ "$output" != *'cog_secret'* && "$output" == *'[ESCAPED] end Devin response'* ]]
}

@test "a failed send exits 1, is not repeated, and keeps the file" {
  CODES='500 200' run bash "$SCRIPT" send "$FILE" session-1
  [ "$status" -eq 1 ]
  [[ "$output" == *'OUTCOME UNKNOWN'* ]]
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

@test "redaction preserves embedded identifiers and checks expanded length before sending" {
  printf '%s' 'release_apk_path acme/my_cog_repo \napk_secret' >"$FILE"
  CODES=500 run bash "$SCRIPT" send "$FILE" session-1
  [ "$status" -eq 1 ]
  [ "$(jq -r .message "$T/sent")" = 'release_apk_path acme/my_cog_repo \n***REDACTED***' ]
  rm "$T/urls"
  printf '%1994s cog_x' x >"$FILE"
  run bash "$SCRIPT" send "$FILE" session-1
  [ "$status" -eq 2 ]
  [[ "$output" == *'2009 characters'* ]]
  [ ! -e "$T/urls" ]
  [[ "$(cat "$FILE")" != *'cog_x'* ]]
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

@test "comment lookup keeps the draft out of the process arguments" {
  export REAL_JQ
  REAL_JQ=$(command -v jq)
  cat >"$T/bin/jq" <<'SH'
#!/bin/sh
for arg in "$@"; do
  case "$arg" in *private-feedback*) exit 98 ;; esac
done
exec "$REAL_JQ" "$@"
SH
  chmod +x "$T/bin/jq"
  printf 'private-feedback\n' >"$FILE"
  run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 0 ]
  [ "$(head -n 1 "$T/comment")" = '@devin private-feedback' ]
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

visible_comment() {
  # gh api --paginate emits a JSON array per page.
  echo '[]' >"$T/existing"
  jq -n --argjson id "${1:-42}" --rawfile body "$T/comment" \
    '[{user:{id:$id},body:$body}]' >>"$T/existing"
}

@test "a retry after a post that landed does not post again" {
  GH_EXIT=1 run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  visible_comment
  rm "$T/comment"
  run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 0 ]
  [[ "$output" == *'already on the PR'* ]]
  [ ! -e "$T/comment" ]
  [ ! -e "$FILE" ]
}

@test "one exact authored comment confirms delivery despite later marker copies and quotes" {
  GH_EXIT=1 run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  visible_comment
  jq -n --rawfile body "$T/comment" \
    '[{user:{id:7},body:$body}, {user:{id:42},body:("Quoting: " + $body)}]' >>"$T/existing"
  run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 0 ]
  [[ "$output" == *'already on the PR'* ]]
  [ "$(wc -l <"$T/calls")" -eq 1 ]
  [ ! -e "$FILE" ]
}

@test "two exact authored comments on different pages remain a conflict" {
  GH_EXIT=1 run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  visible_comment
  jq -n --rawfile body "$T/comment" \
    '[{user:{id:42},body:($body | rtrimstr("\n"))}]' >>"$T/existing"
  run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  [[ "$output" == *'Check the PR'* ]]
  [ "$(wc -l <"$T/calls")" -eq 1 ]
  [ -s "$FILE" ]
}

@test "a copied marker or edited feedback cannot confirm the approved post" {
  GH_EXIT=1 run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  visible_comment 7
  run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  [ -s "$FILE" ]
  sed '1s/say/edited/' "$T/comment" >"$T/edited"
  mv "$T/edited" "$T/comment"
  visible_comment
  run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  [ "$(wc -l <"$T/calls")" -eq 1 ]
  [ "$(cat "$FILE")" = "@devin $TEXT" ]
}

@test "a retained legacy marker is checked against the authenticated author's exact body" {
  local dir=${FILE%/*}
  printf '@devin %s\n\n<!-- %s -->\n' "$TEXT" "${dir##*/}" >"$T/comment"
  visible_comment 7
  run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  [ -s "$FILE" ]
  visible_comment
  run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 0 ]
  [ ! -e "$T/calls" ]
  [ ! -e "$FILE" ]
}

@test "unauthenticated or inconclusive lookups cannot authorize a post" {
  USER_EXIT=1 run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  VIEWER='' run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  printf '[]\n{"error":"truncated"}\n' >"$T/existing"
  run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  [ ! -e "$T/calls" ]
  [ -s "$FILE" ]
}

@test "uncertain comments reconcile across drafts and allow a later deliberate repeat" {
  local original=$FILE
  GH_EXIT=1 run bash "$SCRIPT" comment "$original" 12 acme/app
  [ "$status" -eq 1 ]
  FILE=$(bash "$SCRIPT" allocate)
  printf '%s\n' "$TEXT" >"$FILE"
  run bash "$SCRIPT" comment "$FILE" 12 Acme/App
  [ "$(wc -l <"$T/calls")" -eq 1 ]
  [ "$status" -eq 1 ]
  [[ "$output" == *'OUTCOME UNKNOWN'* ]]
  run bash "$SCRIPT" discard "$FILE"
  [ "$status" -eq 0 ]
  [ -s "$original" ]
  visible_comment
  FILE=$(bash "$SCRIPT" allocate)
  printf '@devin %s\n' "$TEXT" >"$FILE"
  VIEWER=7 run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 0 ]
  [[ "$output" == *'already on the PR'* ]]
  [ "$(wc -l <"$T/calls")" -eq 1 ]
  [ ! -e "$FILE" ]
  FILE=$(bash "$SCRIPT" allocate)
  printf '%s\n' "$TEXT" >"$FILE"
  run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 0 ]
  [ "$(wc -l <"$T/calls")" -eq 2 ]
}

@test "a retained retry can only read back the original marker after its owner resolves" {
  local retry failed
  GH_EXIT=1 run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  retry=$(bash "$SCRIPT" allocate)
  failed=$(bash "$SCRIPT" allocate)
  cp "$FILE" "$retry"
  cp "$FILE" "$failed"
  run bash "$SCRIPT" comment "$retry" 12 acme/app
  [ "$status" -eq 1 ]
  GH_API_EXIT=1 run bash "$SCRIPT" comment "$failed" 12 acme/app
  [ "$status" -eq 1 ]
  visible_comment
  run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 0 ]
  run bash "$SCRIPT" comment "$retry" 12 acme/app
  [ "$(wc -l <"$T/calls")" -eq 1 ]
  [ "$status" -eq 0 ]
  [[ "$output" == *'already on the PR'* ]]
  rm "$T/existing"
  run bash "$SCRIPT" comment "$failed" 12 acme/app
  [ "$status" -eq 1 ]
  [ "$(wc -l <"$T/calls")" -eq 1 ]
  run bash "$SCRIPT" send "$failed" session-1
  [ "$status" -eq 1 ]
  [ ! -e "$T/urls" ]
}

@test "an identical draft can verify a delivered comment after losing the original directory" {
  local original=$FILE
  GH_EXIT=1 run bash "$SCRIPT" comment "$original" 12 acme/app
  [ "$status" -eq 1 ]
  FILE=$(bash "$SCRIPT" allocate)
  cp "$original" "$FILE"
  rm -- "$original" "${original%/*}/attempt"
  rmdir -- "${original%/*}"
  visible_comment
  VIEWER=7 run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 0 ]
  [[ "$output" == *'already on the PR'* ]]
  [ "$(wc -l <"$T/calls")" -eq 1 ]
  [ ! -e "$FILE" ]
  [ -z "$(compgen -G '.git/tmp/yellow-devin-post.*')" ]
}

@test "only the matching observer and account can release a confirmed non-post after owner loss" {
  local original=$FILE
  GH_EXIT=1 run bash "$SCRIPT" comment "$original" 12 acme/app
  [ "$status" -eq 1 ]
  FILE=$(bash "$SCRIPT" allocate)
  cp "$original" "$FILE"
  run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  run bash "$SCRIPT" discard "$FILE" --confirmed-not-posted
  [ "$status" -eq 1 ]
  [ -s "$FILE" ]
  rm -- "$original" "${original%/*}/attempt"
  rmdir -- "${original%/*}"
  run bash "$SCRIPT" discard "$original" --confirmed-not-posted
  [ "$status" -eq 1 ]
  run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  [[ "$output" == *'OUTCOME UNKNOWN'*"$FILE"* ]]
  VIEWER=7 run bash "$SCRIPT" discard "$FILE" --confirmed-not-posted
  [ "$status" -eq 1 ]
  [ -s "$FILE" ]
  run bash "$SCRIPT" discard "$FILE" --confirmed-not-posted
  [ "$status" -eq 0 ]
  [ ! -e "$FILE" ]
  [ -z "$(compgen -G '.git/tmp/yellow-devin-post.*')" ]
  [ "$(wc -l <"$T/calls")" -eq 1 ]
}

@test "a pending draft cannot change target or text and only its discard clears the hold" {
  GH_EXIT=1 run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  [[ "$output" == *'OUTCOME UNKNOWN'* ]]
  run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  [[ "$output" == *'OUTCOME UNKNOWN'* ]]
  run bash "$SCRIPT" comment "$FILE" 13 acme/app
  [ "$status" -eq 1 ]
  echo edited >"$FILE"
  run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  run bash "$SCRIPT" send "$FILE" session-1
  [ "$status" -eq 1 ]
  [ ! -e "$T/urls" ]
  [ "$(wc -l <"$T/calls")" -eq 1 ]
  run bash "$SCRIPT" discard "$FILE"
  [ "$status" -eq 1 ]
  [[ "$output" == *'--confirmed-not-posted'* ]]
  [ -s "$FILE" ]
  run bash "$SCRIPT" discard "$FILE" --confirmed-not-posted
  [ "$status" -eq 0 ]
  FILE=$(bash "$SCRIPT" allocate)
  printf '%s\n' "$TEXT" >"$FILE"
  run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 0 ]
  [ "$(wc -l <"$T/calls")" -eq 2 ]
}

@test "an invalid discard flag preserves the draft" {
  run bash "$SCRIPT" discard "$FILE" --force
  [ "$status" -eq 2 ]
  [ "$(cat "$FILE")" = "$TEXT" ]
  [ ! -e "${FILE%/*}/lock" ]
}

stub_reservation() {
  export REAL_LN
  REAL_LN=$(command -v ln)
  cat >"$T/bin/ln" <<'SH'
#!/bin/sh
case "$3" in
  */yellow-devin-post.*)
    [ -n "$EDIT_DRAFT" ] || exit 1
    "$REAL_LN" "$@" || exit 1
    echo changed >"$EDIT_DRAFT" ;;
  *) exec "$REAL_LN" "$@" ;;
esac
SH
  chmod +x "$T/bin/ln"
}

@test "a failed reservation cannot submit untracked feedback and stays retryable" {
  stub_reservation
  run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  [[ "$output" == *'cannot reserve'* ]]
  [ ! -e "$T/calls" ]
  [ -s "$FILE" ]
  rm "$T/bin/ln"
  run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 0 ]
  [ "$(wc -l <"$T/calls")" -eq 1 ]
  [ ! -e "${FILE%/*}" ]
}

@test "editing the message while reserving a post leaves no pending submission" {
  stub_reservation
  EDIT_DRAFT=$FILE run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  [[ "$output" == *'Nothing was posted'* ]]
  [ ! -e "$T/calls" ]
  [ "$(cat "$FILE")" = changed ]
  [ ! -e "${FILE%/*}/attempt" ]
  [ -z "$(compgen -G '.git/tmp/yellow-devin-post.*')" ]
  run bash "$SCRIPT" discard "$FILE"
  [ "$status" -eq 0 ]
  [ ! -e "${FILE%/*}" ]
}

pause_comment() {
  GH_WAIT=${1:-api} bash "$SCRIPT" comment "$FILE" 12 acme/app >first 2>&1 3>&- &
  first=$!
  for _ in $(seq 100); do [ -e "$T/reading" ] && break; sleep 0.1; done
  [ -e "$T/reading" ]
}

@test "a replaced reservation survives cleanup by the original poster" {
  pause_comment pr
  local pending
  for pending in .git/tmp/yellow-devin-post.*; do
    [ -f "$pending" ] || continue
    [ "$pending" -ef "${FILE%/*}/attempt" ]
    echo replacement >"$T/other"
    mv "$T/other" "$pending"
    break
  done
  : >"$T/go"
  wait "$first"
  [ "$(cat "$pending")" = replacement ]
  [ -s "$FILE" ]
  [ "$(wc -l <"$T/calls")" -eq 1 ]
}

@test "a pending comment and its lock remain private with a permissive umask" {
  local pending
  umask 000
  pause_comment pr
  for pending in .git/tmp/yellow-devin-post.*; do
    [ -f "$pending" ] || continue
    [ "$pending" -ef "${FILE%/*}/attempt" ]
    [ "$(LC_ALL=C ls -ld "$pending" | cut -c1-10)" = '-rw-------' ]
    [ "$(LC_ALL=C ls -ld "$pending.lock" | cut -c1-10)" = 'drwx------' ]
    [ "$(LC_ALL=C ls -ld "${FILE%/*}" | cut -c1-10)" = 'drwx------' ]
    break
  done
  [ -f "$pending" ]
  : >"$T/go"
  wait "$first"
}

@test "two comment calls at once post one comment" {
  pause_comment
  run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  [[ "$output" == *'another call'* ]]
  [ ! -e "$T/comment" ]
  : >"$T/go"
  wait "$first"
  [ "$(wc -l <"$T/calls")" -eq 1 ]
  [ -s "$T/comment" ]
  [ ! -e "${FILE%/message.txt}" ]
}

@test "two fresh drafts for identical feedback cannot both submit" {
  local other other_status
  other=$(bash "$SCRIPT" allocate)
  cp "$FILE" "$other"
  pause_comment
  run bash "$SCRIPT" comment "$other" 12 acme/app
  other_status=$status
  : >"$T/go"
  wait "$first"
  [ "$(wc -l <"$T/calls")" -eq 1 ]
  [ "$other_status" -eq 1 ]
  [ -s "$other" ]
  [ -f "${other%/*}/observed" ]
  [ ! -s "${other%/*}/observed" ]
  run bash "$SCRIPT" comment "$other" 12 acme/app
  [ "$(wc -l <"$T/calls")" -eq 1 ]
  [ "$status" -eq 1 ]
  [[ "$output" == *'discard this draft'* ]]
  [ -s "$other" ]
}

@test "a draft losing the post race verifies the old marker without clearing a newer attempt" {
  local other later
  other=$(bash "$SCRIPT" allocate)
  cp "$FILE" "$other"
  pause_comment pr
  run bash "$SCRIPT" comment "$other" 12 acme/app
  : >"$T/go"
  wait "$first"
  [ "$status" -eq 1 ]
  visible_comment
  later=$(bash "$SCRIPT" allocate)
  printf '%s\n' "$TEXT" >"$later"
  GH_EXIT=1 run bash "$SCRIPT" comment "$later" 12 acme/app
  [ "$status" -eq 1 ]
  run bash "$SCRIPT" discard "$other" --confirmed-not-posted
  [ "$status" -eq 1 ]
  [ -s "$other" ]
  run bash "$SCRIPT" comment "$other" 12 acme/app
  [ "$status" -eq 0 ]
  [[ "$output" == *'already on the PR'* ]]
  [ "$(wc -l <"$T/calls")" -eq 2 ]
  run bash "$SCRIPT" discard "$later"
  [ "$status" -eq 1 ]
  [[ "$output" == *'OUTCOME UNKNOWN'* ]]
}

@test "discard during comment lookup cannot remove the draft or cause a marker-only post" {
  GH_EXIT=1 pause_comment
  run bash "$SCRIPT" discard "$FILE"
  local discard_status=$status
  run bash "$SCRIPT" send "$FILE" session-1
  : >"$T/go"
  local result=0
  wait "$first" || result=$?
  local dir=${FILE%/*}
  printf '@devin %s\n\n<!-- %s -->\n' "$TEXT" "${dir##*/}" | cmp - "$T/comment"
  [ "$discard_status" -eq 1 ]
  [ "$status" -eq 1 ]
  [ ! -e "$T/urls" ]
  [ "$result" -eq 1 ]
  [ "$(cat "$FILE")" = "@devin $TEXT" ]
  [ ! -e "${FILE%/*}/lock" ]
  # The failed post actually landed. Its marker must still prevent a duplicate.
  visible_comment
  run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 0 ]
  [ "$(wc -l <"$T/calls")" -eq 1 ]
  [ ! -e "${FILE%/*}" ]
}

@test "an old comment caller cannot post or release a replacement lock after lookup" {
  local lock=${FILE%/*}/lock result=0
  pause_comment
  mv "$lock" old-lock
  mkdir "$lock"
  : >"$T/go"
  wait "$first" || result=$?
  [ "$result" -eq 1 ]
  [ ! -e "$T/comment" ]
  [ -d "$lock" ]
  [ "$(cat "$FILE")" = "@devin $TEXT" ]
}

@test "a message changed during comment lookup is neither posted nor deleted" {
  local result=0
  pause_comment
  printf 'updated text\n' >"$FILE"
  : >"$T/go"
  wait "$first" || result=$?
  [ "$result" -eq 1 ]
  [ ! -e "$T/comment" ]
  [ "$(cat "$FILE")" = 'updated text' ]
  [ ! -e "${FILE%/*}/lock" ]
}

@test "a failed comment releases its own lock, and discard respects a left one" {
  GH_EXIT=1 run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ ! -e "${FILE%/message.txt}/lock" ]
  mkdir "${FILE%/message.txt}/lock"
  run bash "$SCRIPT" discard "$FILE"
  [ "$status" -eq 1 ]
  [ -d "${FILE%/message.txt}/lock" ]
  [ -s "$FILE" ]
  rmdir "${FILE%/message.txt}/lock"
  run bash "$SCRIPT" discard "$FILE" --confirmed-not-posted
  [ "$status" -eq 0 ]
  [ ! -e "${FILE%/message.txt}" ]
}

@test "failed redaction cannot post an empty mention or overwrite the message" {
  printf '#!/bin/sh\nexit 1\n' >"$T/bin/sed"
  chmod +x "$T/bin/sed"
  run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  [ ! -e "$T/comment" ]
  [ "$(cat "$FILE")" = "$TEXT" ]
  [ ! -e "${FILE%/*}/lock" ]
}

@test "nothing is posted when the PR comments cannot be read" {
  GH_API_EXIT=1 run bash "$SCRIPT" comment "$FILE" 12 acme/app
  [ "$status" -eq 1 ]
  [ ! -e "$T/comment" ]
  [ -f "$FILE" ]
}

@test "review session filtering drops archived or malformed sessions and unrelated PRs" {
  local block data
  block=$(awk '/^```bash$/{on=1;buf="";next}
    /^```$/{if(on && index(buf, "$matching_prs")){printf "%s", buf; exit} on=0}
    on{buf=buf $0 "\n"}' "$BATS_TEST_DIRNAME/../commands/devin/review-prs.md")
  [ -n "$block" ]
  data='{"items":[
    {"session_id":"valid-01","pull_requests":[{"pr_url":"https://github.com/acme/app/pull/2"},{"pr_url":"https://github.com/acme/app2/pull/3"}]},
    {"session_id":"bad-id-1\n","pull_requests":[{"pr_url":"https://github.com/acme/app/pull/4"}]},
    {"session_id":"archived","is_archived":true,"pull_requests":[{"pr_url":"https://github.com/acme/app/pull/5"}]},
    {"session_id":"no-prs-1","pull_requests":[]},
    {"session_id":"other-01","pull_requests":[{"pr_url":"https://github.com/other/app/pull/6"}]}
  ]}'
  REPO=acme/app body=$data run bash -c "$block"
  [ "$status" -eq 0 ]
  jq -e 'map(.session_id) == ["valid-01"] and
    .[0].pull_requests == [{"pr_url":"https://github.com/acme/app/pull/2"}]' <<<"$output"
}
