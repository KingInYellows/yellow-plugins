#!/usr/bin/env bats
# Tests for commands/devin/delegate.md: the option rule is prose, so its wording
# is pinned; the duplicate check is a shell block, so it is run with a fake curl.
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

# The duplicate-check block with the given issue tag.
dedup() {
  local block
  block=$(awk '/^```bash$/{on=1;buf="";next} /^```$/{if(on && buf ~ /ISSUE_TAG=/){printf "%s", buf; exit} on=0} on{buf=buf $0 "\n"}' "$DELEGATE_MD" \
    | sed "s|^ISSUE_TAG=.*|ISSUE_TAG='$1'|")
  [ -n "$block" ] || return 1
  DEVIN_ORG_ID=org DEVIN_SERVICE_USER_TOKEN=t PATH="$BATS_TEST_TMPDIR/bin:$PATH" bash -c "$block"
}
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
