#!/usr/bin/env bats
# Tests for hooks/scripts/stop.sh — pure-shell Stop hook + disowned capture.

STOP_HOOK="$BATS_TEST_DIRNAME/../hooks/scripts/stop.sh"
CAPTURE_SCRIPT="$BATS_TEST_DIRNAME/../hooks/scripts/_stop-capture-subshell.sh"

bats_require_minimum_version 1.5.0

setup() {
  STAGING_TEST_HOME="$(mktemp -d)"
  export HOME="$STAGING_TEST_HOME"

  # Project dir + a fake transcript file.
  PROJECT_DIR=$(mktemp -d)
  TRANSCRIPT_FILE="$PROJECT_DIR/transcript.jsonl"
  SESSION_ID="bats-session-$$"
  : > "$TRANSCRIPT_FILE"
}

teardown() {
  if [ -n "${STAGING_TEST_HOME:-}" ] && [ -d "$STAGING_TEST_HOME" ]; then
    rm -rf "$STAGING_TEST_HOME"
  fi
  if [ -n "${PROJECT_DIR:-}" ] && [ -d "$PROJECT_DIR" ]; then
    rm -rf "$PROJECT_DIR"
  fi
}

# Derive the staging path the hook will write to.
_expected_staging_dir() {
  . "$BATS_TEST_DIRNAME/../lib/compound-staging.sh"
  local slug
  slug=$(cs_derive_project_slug "$PROJECT_DIR")
  cs_staging_dir_for_slug "$slug"
}

# Helper: build stdin JSON for the hook.
_hook_stdin() {
  jq -nc \
    --arg t "$TRANSCRIPT_FILE" \
    --arg s "$SESSION_ID" \
    --arg c "$PROJECT_DIR" \
    '{transcript_path: $t, session_id: $s, cwd: $c, stop_hook_active: false}'
}

# Helper: wait up to N seconds for a file to appear. `timeout` is in seconds.
# Polls every 100ms; converts seconds to deciseconds for the loop bound so
# the wait actually lasts the documented N seconds (the prior version
# counted iterations, waiting 10x less than intended).
_wait_for_file() {
  local path="$1" timeout="${2:-3}" elapsed=0
  local max_iters=$((timeout * 10))
  while [ ! -f "$path" ] && [ "$elapsed" -lt "$max_iters" ]; do
    sleep 0.1
    elapsed=$((elapsed + 1))
  done
  [ -f "$path" ]
}

# Helper: one user record per argument. Only dialogue records are staged.
_dialogue() {
  local text
  for text in "$@"; do
    jq -nc --arg t "$text" '{type: "user", message: {role: "user", content: $t}}'
  done
}

# --- Recursion guard ---

@test "stop hook exits silently when COMPOUND_DRAIN_IN_PROGRESS=1" {
  STAGING=$(_expected_staging_dir)
  run env COMPOUND_DRAIN_IN_PROGRESS=1 bash "$STOP_HOOK" <<< "$(_hook_stdin)"
  [ "$status" -eq 0 ]
  echo "$output" | grep -q '"continue": true'
  # No staging dir created.
  [ ! -d "$STAGING/pending" ]
}

# --- stop_hook_active guard ---

@test "stop hook reports a missing node instead of silently staging nothing" {
  shim=$(mktemp -d "$PROJECT_DIR/bin.XXXXXX")
  for tool in bash cat dirname jq; do ln -s "$(command -v "$tool")" "$shim/$tool"; done
  run --separate-stderr env PATH="$shim" bash "$STOP_HOOK" <<<"$(_hook_stdin)"
  [ "$status" -eq 0 ]
  [ "$output" = '{"continue": true}' ]
  [[ "$stderr" == *"node not installed"* ]]
}

@test "stop hook exits when stop_hook_active is true" {
  STAGING=$(_expected_staging_dir)
  reentrant=$(jq -nc \
    --arg t "$TRANSCRIPT_FILE" --arg s "$SESSION_ID" --arg c "$PROJECT_DIR" \
    '{transcript_path: $t, session_id: $s, cwd: $c, stop_hook_active: true}')
  run bash "$STOP_HOOK" <<< "$reentrant"
  [ "$status" -eq 0 ]
  echo "$output" | grep -q '"continue": true'
  [ ! -f "$STAGING/pending/$SESSION_ID.jsonl" ]
}

# --- Capture happy path ---

@test "stop hook captures transcript tail to pending JSONL" {
  _dialogue 'line one' 'line two with normal text' > "$TRANSCRIPT_FILE"
  STAGING=$(_expected_staging_dir)
  run bash "$STOP_HOOK" <<< "$(_hook_stdin)"
  [ "$status" -eq 0 ]
  echo "$output" | grep -q '"continue": true'
  _wait_for_file "$STAGING/pending/$SESSION_ID.jsonl" 5
  # JSONL contains schema and session_id.
  jq -e '.schema == "1" and .session_id != ""' "$STAGING/pending/$SESSION_ID.jsonl"
}

@test "stop hook redacts secrets before writing JSONL" {
  _dialogue 'config:' 'password=hunter2longvalue' 'end' > "$TRANSCRIPT_FILE"
  STAGING=$(_expected_staging_dir)
  bash "$STOP_HOOK" <<< "$(_hook_stdin)" >/dev/null
  _wait_for_file "$STAGING/pending/$SESSION_ID.jsonl" 5
  tail=$(jq -r '.transcript_tail' "$STAGING/pending/$SESSION_ID.jsonl")
  echo "$tail" | grep -q 'password=\[REDACTED\]'
  ! echo "$tail" | grep -q 'hunter2longvalue'
}

@test "stop hook redacts Bearer tokens" {
  _dialogue 'header: Bearer abc123def456ghi789jkl0' > "$TRANSCRIPT_FILE"
  STAGING=$(_expected_staging_dir)
  bash "$STOP_HOOK" <<< "$(_hook_stdin)" >/dev/null
  _wait_for_file "$STAGING/pending/$SESSION_ID.jsonl" 5
  tail=$(jq -r '.transcript_tail' "$STAGING/pending/$SESSION_ID.jsonl")
  echo "$tail" | grep -q 'Bearer \[REDACTED\]'
}

@test "stop hook writes content_hash for dedup" {
  _dialogue 'consistent input' > "$TRANSCRIPT_FILE"
  STAGING=$(_expected_staging_dir)
  bash "$STOP_HOOK" <<< "$(_hook_stdin)" >/dev/null
  _wait_for_file "$STAGING/pending/$SESSION_ID.jsonl" 5
  hash=$(jq -r '.content_hash' "$STAGING/pending/$SESSION_ID.jsonl")
  # sha256 is 64 hex chars.
  [ "${#hash}" -eq 64 ]
}

# --- Performance ---

@test "stop hook returns within 500ms (parent only)" {
  STAGING=$(_expected_staging_dir)
  # date +%s%N is GNU-only; %N outputs a literal 'N' on BSD/macOS.
  # Use Python 3 for millisecond precision when available; fall back to whole
  # seconds with a coarser 5-second bound so the test stays meaningful on
  # both platforms.
  if command -v python3 >/dev/null 2>&1; then
    start=$(python3 -c 'import time; print(int(time.monotonic() * 1000))')
    bash "$STOP_HOOK" <<< "$(_hook_stdin)" >/dev/null
    end=$(python3 -c 'import time; print(int(time.monotonic() * 1000))')
    elapsed_ms=$(( end - start ))
    [ "$elapsed_ms" -lt 500 ]
  else
    start=$(date +%s)
    bash "$STOP_HOOK" <<< "$(_hook_stdin)" >/dev/null
    end=$(date +%s)
    elapsed_s=$(( end - start ))
    [ "$elapsed_s" -lt 5 ]
  fi
}

# --- Capture subshell standalone ---

@test "capture subshell handles missing transcript gracefully" {
  STAGING=$(_expected_staging_dir)
  run bash "$CAPTURE_SCRIPT" "/nonexistent/transcript.jsonl" "$SESSION_ID" "$STAGING" "$PROJECT_DIR"
  [ "$status" -eq 0 ]
  # An empty tail is not staged.
  [ ! -e "$STAGING/pending/$SESSION_ID.jsonl" ]
}

@test "capture keeps user and assistant records and drops attachments" {
  STAGING=$(_expected_staging_dir)
  {
    printf '%s\n' '{"type":"attachment","attachment":{"type":"prompt_snapshot","systemPrompt":["SYSTEM_PROMPT_NOISE"],"tools":[{"name":"TOOL_SCHEMA_NOISE"}]}}'
    printf '%s\n' '{"type":"user","message":{"role":"user","content":"USER_DIALOGUE"}}'
    printf '%s\n' '{"type":"queue-operation","operation":"enqueue"}'
    printf '%s\n' '{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"ASSISTANT_DIALOGUE"}]}}'
    printf '%s\n' 'plain text line'
  } > "$TRANSCRIPT_FILE"
  bash "$CAPTURE_SCRIPT" "$TRANSCRIPT_FILE" "$SESSION_ID" "$STAGING" "$PROJECT_DIR"
  tail=$(jq -r '.transcript_tail' "$STAGING/pending/$SESSION_ID.jsonl")
  echo "$tail" | grep -q 'USER_DIALOGUE'
  echo "$tail" | grep -q 'ASSISTANT_DIALOGUE'
  run ! grep -q 'plain text line' <<< "$tail"
  run ! grep -q 'SYSTEM_PROMPT_NOISE' <<< "$tail"
  run ! grep -q 'TOOL_SCHEMA_NOISE' <<< "$tail"
  run ! grep -q 'queue-operation' <<< "$tail"
}

@test "capture keeps the last 100 dialogue records past interleaved attachments" {
  STAGING=$(_expected_staging_dir)
  for i in $(seq 1 150); do
    printf '{"type":"user","message":{"role":"user","content":"msg-%03d"}}\n' "$i"
    printf '%s\n' '{"type":"attachment","attachment":{"type":"prompt_snapshot","systemPrompt":["x"]}}'
  done > "$TRANSCRIPT_FILE"
  bash "$CAPTURE_SCRIPT" "$TRANSCRIPT_FILE" "$SESSION_ID" "$STAGING" "$PROJECT_DIR"
  tail=$(jq -r '.transcript_tail' "$STAGING/pending/$SESSION_ID.jsonl")
  [ "$(printf '%s\n' "$tail" | wc -l)" -eq 100 ]
  echo "$tail" | grep -q 'msg-150'
  echo "$tail" | grep -q 'msg-051'
  run ! grep -q 'msg-050' <<< "$tail"
  run ! grep -q 'prompt_snapshot' <<< "$tail"
}

@test "capture scans past 1000 lines when non-dialogue records bury the dialogue" {
  STAGING=$(_expected_staging_dir)
  {
    for i in $(seq 1 50); do
      printf '{"type":"user","message":{"role":"user","content":"msg-%03d"}}\n' "$i"
    done
    for _ in $(seq 1 3000); do
      printf '%s\n' '{"type":"progress","data":{"type":"hook_progress"}}'
    done
  } > "$TRANSCRIPT_FILE"
  bash "$CAPTURE_SCRIPT" "$TRANSCRIPT_FILE" "$SESSION_ID" "$STAGING" "$PROJECT_DIR"
  tail=$(jq -r '.transcript_tail' "$STAGING/pending/$SESSION_ID.jsonl")
  [ "$(printf '%s\n' "$tail" | wc -l)" -eq 50 ]
  grep -q 'msg-001' <<< "$tail"
  grep -q 'msg-050' <<< "$tail"
  run ! grep -q 'hook_progress' <<< "$tail"
}

@test "capture widening scan stops at the last 100 dialogue records" {
  STAGING=$(_expected_staging_dir)
  {
    for i in $(seq 1 150); do
      printf '{"type":"assistant","message":{"role":"assistant","content":"msg-%03d"}}\n' "$i"
    done
    for _ in $(seq 1 2500); do
      printf '%s\n' '{"type":"attachment","attachment":{"type":"prompt_snapshot"}}'
    done
  } > "$TRANSCRIPT_FILE"
  bash "$CAPTURE_SCRIPT" "$TRANSCRIPT_FILE" "$SESSION_ID" "$STAGING" "$PROJECT_DIR"
  tail=$(jq -r '.transcript_tail' "$STAGING/pending/$SESSION_ID.jsonl")
  [ "$(printf '%s\n' "$tail" | wc -l)" -eq 100 ]
  grep -q 'msg-051' <<< "$tail"
  grep -q 'msg-150' <<< "$tail"
  run ! grep -q 'msg-050' <<< "$tail"
}

@test "buried dialogue from two sessions stages distinct content hashes" {
  STAGING=$(_expected_staging_dir)
  for sid in sess-a sess-b; do
    {
      printf '{"type":"user","message":{"role":"user","content":"only-%s"}}\n' "$sid"
      for _ in $(seq 1 1500); do
        printf '%s\n' '{"type":"queue-operation","operation":"enqueue"}'
      done
    } > "$TRANSCRIPT_FILE"
    bash "$CAPTURE_SCRIPT" "$TRANSCRIPT_FILE" "$sid" "$STAGING" "$PROJECT_DIR"
  done
  jq -r '.transcript_tail' "$STAGING/pending/sess-a.jsonl" | grep -q 'only-sess-a'
  jq -r '.transcript_tail' "$STAGING/pending/sess-b.jsonl" | grep -q 'only-sess-b'
  hash_a=$(jq -r '.content_hash' "$STAGING/pending/sess-a.jsonl")
  hash_b=$(jq -r '.content_hash' "$STAGING/pending/sess-b.jsonl")
  [ -n "$hash_a" ] && [ "$hash_a" != "$hash_b" ]
}

@test "capture writes an entry for a tail larger than one argv string" {
  STAGING=$(_expected_staging_dir)
  big=$(head -c 200000 /dev/zero | tr '\0' 'a')
  printf '{"type":"user","message":{"role":"user","content":"%s"}}\n' "$big" > "$TRANSCRIPT_FILE"
  bash "$CAPTURE_SCRIPT" "$TRANSCRIPT_FILE" "$SESSION_ID" "$STAGING" "$PROJECT_DIR"
  [ -f "$STAGING/pending/$SESSION_ID.jsonl" ]
  jq -e '(.transcript_tail | length) > 90000 and (.transcript_tail | length) <= 98304' \
    "$STAGING/pending/$SESSION_ID.jsonl"
}

@test "capture caps the tail by bytes and keeps the newest whole records" {
  STAGING=$(_expected_staging_dir)
  big=$(head -c 60000 /dev/zero | tr '\0' 'a')
  for i in 1 2 3; do
    printf '{"type":"user","message":{"role":"user","content":"rec-%d %s"}}\n' "$i" "$big"
  done > "$TRANSCRIPT_FILE"
  bash "$CAPTURE_SCRIPT" "$TRANSCRIPT_FILE" "$SESSION_ID" "$STAGING" "$PROJECT_DIR"
  tail=$(jq -r '.transcript_tail' "$STAGING/pending/$SESSION_ID.jsonl")
  [ "$(printf '%s\n' "$tail" | wc -l)" -eq 1 ]
  grep -q 'rec-3' <<< "$tail"
  run ! grep -q 'rec-2' <<< "$tail"
}

@test "capture redacts before the byte cap so a cut cannot strip a secret label" {
  STAGING=$(_expected_staging_dir)
  pad=$(head -c 120000 /dev/zero | tr '\0' 'a')
  val=$(head -c 40 /dev/zero | tr '\0' 'S')
  # Built from parts so secret scanners do not flag the fixture.
  label="pass""word"
  # The label sits just before the 96 KiB cut; the value lands after it.
  printf '{"type":"user","message":{"role":"user","content":"%s %s=%s%s"}}\n' \
    "$pad" "$label" "$val" "$(head -c 98261 /dev/zero | tr '\0' 'b')" > "$TRANSCRIPT_FILE"
  bash "$CAPTURE_SCRIPT" "$TRANSCRIPT_FILE" "$SESSION_ID" "$STAGING" "$PROJECT_DIR"
  tail=$(jq -r '.transcript_tail' "$STAGING/pending/$SESSION_ID.jsonl")
  run ! grep -q 'SSSSSSSSSS' <<< "$tail"
}

@test "capture stages nothing when the jq dialogue filter fails" {
  STAGING=$(_expected_staging_dir)
  shim="$PROJECT_DIR/shim"
  mkdir -p "$shim"
  real_jq=$(command -v jq)
  printf '#!/usr/bin/env bash\ncase "$*" in *fromjson*) exit 1 ;; esac\nexec %s "$@"\n' "$real_jq" > "$shim/jq"
  chmod +x "$shim/jq"
  {
    printf '%s\n' '{"type":"attachment","attachment":{"type":"prompt_snapshot","systemPrompt":["SYSTEM_PROMPT_NOISE"]}}'
    printf '%s\n' '{"type":"user","message":{"role":"user","content":"USER_DIALOGUE"}}'
  } > "$TRANSCRIPT_FILE"
  run env PATH="$shim:$PATH" bash "$CAPTURE_SCRIPT" "$TRANSCRIPT_FILE" "$SESSION_ID" "$STAGING" "$PROJECT_DIR"
  [ "$status" -eq 0 ]
  [ ! -e "$STAGING/pending/$SESSION_ID.jsonl" ]
  [ ! -e "$STAGING/capture-marks/$SESSION_ID" ]
}

@test "capture does not let non-dialogue text lines take dialogue slots" {
  STAGING=$(_expected_staging_dir)
  for i in $(seq 1 150); do
    printf '{"type":"user","message":{"role":"user","content":"msg-%03d"}}\n' "$i"
    printf 'plain text line %03d\n' "$i"
    printf '%s\n' '"a JSON string"' '{"no_type":true}'
  done > "$TRANSCRIPT_FILE"
  bash "$CAPTURE_SCRIPT" "$TRANSCRIPT_FILE" "$SESSION_ID" "$STAGING" "$PROJECT_DIR"
  tail=$(jq -r '.transcript_tail' "$STAGING/pending/$SESSION_ID.jsonl")
  [ "$(printf '%s\n' "$tail" | wc -l)" -eq 100 ]
  grep -q 'msg-051' <<< "$tail"
  grep -q 'msg-150' <<< "$tail"
  run ! grep -q 'msg-050' <<< "$tail"
  run ! grep -q 'plain text line' <<< "$tail"
  run ! grep -q 'no_type' <<< "$tail"
}

@test "capture drops a half-written final line" {
  STAGING=$(_expected_staging_dir)
  {
    printf '%s\n' '{"type":"user","message":{"role":"user","content":"WHOLE_RECORD"}}'
    printf '%s' '{"type":"assistant","message":{"role":"assistant","content":"HALF_WRIT'
  } > "$TRANSCRIPT_FILE"
  bash "$CAPTURE_SCRIPT" "$TRANSCRIPT_FILE" "$SESSION_ID" "$STAGING" "$PROJECT_DIR"
  tail=$(jq -r '.transcript_tail' "$STAGING/pending/$SESSION_ID.jsonl")
  [ "$tail" = '{"type":"user","message":{"role":"user","content":"WHOLE_RECORD"}}' ]
}

@test "capture stages nothing when the tail holds no dialogue" {
  STAGING=$(_expected_staging_dir)
  for _ in $(seq 1 20); do
    printf '%s\n' '{"type":"attachment","attachment":{"type":"prompt_snapshot"}}'
  done > "$TRANSCRIPT_FILE"
  run bash "$CAPTURE_SCRIPT" "$TRANSCRIPT_FILE" "$SESSION_ID" "$STAGING" "$PROJECT_DIR"
  [ "$status" -eq 0 ]
  [ ! -e "$STAGING/pending/$SESSION_ID.jsonl" ]
}

@test "an older capture finishing last does not replace a newer pending entry" {
  STAGING=$(_expected_staging_dir)
  older="$PROJECT_DIR/older.jsonl"
  printf '%s\n' '{"type":"user","message":{"role":"user","content":"FIRST_TURN"}}' > "$older"
  {
    cat "$older"
    printf '%s\n' '{"type":"assistant","message":{"role":"assistant","content":"SECOND_TURN"}}'
  } > "$TRANSCRIPT_FILE"
  bash "$CAPTURE_SCRIPT" "$TRANSCRIPT_FILE" "$SESSION_ID" "$STAGING" "$PROJECT_DIR"
  # The older capture read the transcript when it held only the first turn.
  bash "$CAPTURE_SCRIPT" "$older" "$SESSION_ID" "$STAGING" "$PROJECT_DIR"
  jq -r '.transcript_tail' "$STAGING/pending/$SESSION_ID.jsonl" | grep -q 'SECOND_TURN'
  # Once the drain takes the newer entry, the older one is not re-staged.
  rm -f "$STAGING/pending/$SESSION_ID.jsonl"
  bash "$CAPTURE_SCRIPT" "$older" "$SESSION_ID" "$STAGING" "$PROJECT_DIR"
  [ ! -e "$STAGING/pending/$SESSION_ID.jsonl" ]
  [ ! -e "$STAGING/capture-marks/$SESSION_ID.lock" ]
}

@test "a newer capture replaces an older pending entry" {
  STAGING=$(_expected_staging_dir)
  printf '%s\n' '{"type":"user","message":{"role":"user","content":"FIRST_TURN"}}' > "$TRANSCRIPT_FILE"
  bash "$CAPTURE_SCRIPT" "$TRANSCRIPT_FILE" "$SESSION_ID" "$STAGING" "$PROJECT_DIR"
  printf '%s\n' '{"type":"assistant","message":{"role":"assistant","content":"SECOND_TURN"}}' >> "$TRANSCRIPT_FILE"
  bash "$CAPTURE_SCRIPT" "$TRANSCRIPT_FILE" "$SESSION_ID" "$STAGING" "$PROJECT_DIR"
  jq -r '.transcript_tail' "$STAGING/pending/$SESSION_ID.jsonl" | grep -q 'SECOND_TURN'
}

@test "capture clears a stale per-session lock left by a dead capture" {
  STAGING=$(_expected_staging_dir)
  mkdir -p "$STAGING/capture-marks/$SESSION_ID.lock"
  touch -t 202001010000 "$STAGING/capture-marks/$SESSION_ID.lock"
  printf '%s\n' '{"type":"user","message":{"role":"user","content":"AFTER_STALE_LOCK"}}' > "$TRANSCRIPT_FILE"
  bash "$CAPTURE_SCRIPT" "$TRANSCRIPT_FILE" "$SESSION_ID" "$STAGING" "$PROJECT_DIR"
  jq -r '.transcript_tail' "$STAGING/pending/$SESSION_ID.jsonl" | grep -q 'AFTER_STALE_LOCK'
  [ ! -e "$STAGING/capture-marks/$SESSION_ID.lock" ]
}

@test "capture clears a stale per-session lock that holds its .owner file (CLAUDE-352)" {
  STAGING=$(_expected_staging_dir)
  mkdir -p "$STAGING/capture-marks/$SESSION_ID.lock"
  : > "$STAGING/capture-marks/$SESSION_ID.lock/.owner"
  touch -t 202001010000 "$STAGING/capture-marks/$SESSION_ID.lock"
  printf '%s\n' '{"type":"user","message":{"role":"user","content":"AFTER_OWNED_LOCK"}}' > "$TRANSCRIPT_FILE"
  bash "$CAPTURE_SCRIPT" "$TRANSCRIPT_FILE" "$SESSION_ID" "$STAGING" "$PROJECT_DIR"
  jq -r '.transcript_tail' "$STAGING/pending/$SESSION_ID.jsonl" | grep -q 'AFTER_OWNED_LOCK'
  [ -z "$(find "$STAGING/capture-marks" -name "$SESSION_ID.lock*" -print)" ]
}

@test "a Stop capture past the stale limit leaves its successor's lock, entry and mark alone" {
  export LIB="$BATS_TEST_DIRNAME/../lib/compound-staging.sh"
  export REAL_MV REAL_NODE
  REAL_NODE="$(command -v node)"
  REAL_MV="$(command -v mv)"
  # Interrupt each final rename in turn, after any ownership check.
  mkdir "$PROJECT_DIR/bin"
  cat > "$PROJECT_DIR/bin/node" <<'SH'
#!/usr/bin/env bash
set -eu
if [ "${!#}" = "$DEST" ]; then
  . "$LIB"
  test -f "$LOCK/.owner"
  touch -t 202001010000 "$LOCK"
  "$REAL_MV" "$LOCK" "$LOCK.expired"
  cs_lock_take "$LOCK" capture
  printf '%s' "$CS_LOCK_ID" > "$LOCK.expected"
  printf '9999' > "$MARK"
  printf 'NEW' > "$PENDING"
fi
exec "$REAL_NODE" "$@"
SH
  chmod +x "$PROJECT_DIR/bin/node"
  printf '%s\n' '{"type":"user","message":{"role":"user","content":"OLD"}}' > "$TRANSCRIPT_FILE"
  . "$LIB"
  for phase in pending mark; do
    STAGING="$PROJECT_DIR/$phase"
    export MARK="$STAGING/capture-marks/$SESSION_ID" PENDING="$STAGING/pending/$SESSION_ID.jsonl"
    export LOCK="$MARK.lock" DEST="$PENDING"
    [ "$phase" = pending ] || DEST="$MARK"
    PATH="$PROJECT_DIR/bin:$PATH" bash "$CAPTURE_SCRIPT" "$TRANSCRIPT_FILE" "$SESSION_ID" "$STAGING" "$PROJECT_DIR"
    [ -s "$LOCK.expected" ]
    [ -f "$LOCK/.owner" ]
    [ "$(cs_lock_id "$LOCK")" = "$(cat "$LOCK.expected")" ]
    [ "$(cat "$MARK")" = 9999 ]
    [ "$(cat "$PENDING")" = NEW ]
  done
}

@test "capture releases its lock when the staging path holds shell quotes" {
  STAGING="$PROJECT_DIR/it's \$(touch INJECTED)"
  printf '%s\n' '{"type":"user","message":{"role":"user","content":"QUOTED_PATH"}}' > "$TRANSCRIPT_FILE"
  (cd "$PROJECT_DIR" && bash "$CAPTURE_SCRIPT" "$TRANSCRIPT_FILE" "$SESSION_ID" "$STAGING" "$PROJECT_DIR")
  jq -r '.transcript_tail' "$STAGING/pending/$SESSION_ID.jsonl" | grep -q 'QUOTED_PATH'
  [ ! -e "$STAGING/capture-marks/$SESSION_ID.lock" ]
  [ ! -e "$PROJECT_DIR/INJECTED" ]
}

@test "capture reads only the transcript bytes its ordering mark records" {
  STAGING=$(_expected_staging_dir)
  shim="$PROJECT_DIR/shim"
  mkdir -p "$shim"
  real_tail=$(command -v tail)
  # The first tail call appends a turn, as Claude Code would mid-read.
  cat > "$shim/tail" <<EOF
#!/usr/bin/env bash
if [ ! -e "$PROJECT_DIR/appended" ]; then
  : > "$PROJECT_DIR/appended"
  printf '%s\\n' '{"type":"assistant","message":{"role":"assistant","content":"SECOND_TURN"}}' >> "$TRANSCRIPT_FILE"
fi
exec $real_tail "\$@"
EOF
  chmod +x "$shim/tail"
  printf '%s\n' '{"type":"user","message":{"role":"user","content":"FIRST_TURN"}}' > "$TRANSCRIPT_FILE"
  PATH="$shim:$PATH" bash "$CAPTURE_SCRIPT" "$TRANSCRIPT_FILE" "$SESSION_ID" "$STAGING" "$PROJECT_DIR"
  tail=$(jq -r '.transcript_tail' "$STAGING/pending/$SESSION_ID.jsonl")
  grep -q 'FIRST_TURN' <<< "$tail"
  run ! grep -q 'SECOND_TURN' <<< "$tail"
  # The next capture sees the grown transcript and replaces the entry.
  bash "$CAPTURE_SCRIPT" "$TRANSCRIPT_FILE" "$SESSION_ID" "$STAGING" "$PROJECT_DIR"
  jq -r '.transcript_tail' "$STAGING/pending/$SESSION_ID.jsonl" | grep -q 'SECOND_TURN'
}

@test "capture does not publish while another capture holds a fresh lock" {
  STAGING=$(_expected_staging_dir)
  mkdir -p "$STAGING/capture-marks/$SESSION_ID.lock"
  printf '%s\n' '{"type":"user","message":{"role":"user","content":"LOCKED_OUT"}}' > "$TRANSCRIPT_FILE"
  run bash "$CAPTURE_SCRIPT" "$TRANSCRIPT_FILE" "$SESSION_ID" "$STAGING" "$PROJECT_DIR"
  [ "$status" -eq 0 ]
  [ ! -e "$STAGING/pending/$SESSION_ID.jsonl" ]
  # The holder's lock is left alone.
  [ -d "$STAGING/capture-marks/$SESSION_ID.lock" ]
}

@test "capture releases its lock before the Jev shadow request" {
  STAGING=$(_expected_staging_dir)
  shim="$PROJECT_DIR/shim"
  mkdir -p "$shim"
  # The fake curl records whether the capture lock exists during the request.
  cat > "$shim/curl" <<EOF
#!/usr/bin/env bash
cat > /dev/null
if [ -e "$STAGING/capture-marks/$SESSION_ID.lock" ]; then
  echo held > "$PROJECT_DIR/lock-state"
else
  echo free > "$PROJECT_DIR/lock-state"
fi
exit 1
EOF
  chmod +x "$shim/curl"
  printf '%s\n' '{"type":"user","message":{"role":"user","content":"SHADOW_TURN"}}' > "$TRANSCRIPT_FILE"
  PATH="$shim:$PATH" COMPOUND_JEV_PREFILTER=shadow TYPESAFE_API_KEY=test-key \
    bash "$CAPTURE_SCRIPT" "$TRANSCRIPT_FILE" "$SESSION_ID" "$STAGING" "$PROJECT_DIR"
  jq -r '.transcript_tail' "$STAGING/pending/$SESSION_ID.jsonl" | grep -q 'SHADOW_TURN'
  [ "$(cat "$PROJECT_DIR/lock-state")" = free ]
}
