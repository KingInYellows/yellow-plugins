#!/usr/bin/env bats
# memory-manager-flush.bats — pins hooks_pretrain persistence acknowledgement for
# agents/ruvector/memory-manager.md Queue Flush Mode step 6 (ruvector@0.3.3).

bats_require_minimum_version 1.5.0

MEMORY_MANAGER_MD="$BATS_TEST_DIRNAME/../agents/ruvector/memory-manager.md"

setup() {
  command -v jq >/dev/null || skip "jq not installed"
}

# Mirrors memory-manager.md step 6: success: true acknowledges; retain otherwise.
pretrain_acknowledged() {
  local result="$1"
  jq -e 'type == "object" and .success == true' <<< "$result" >/dev/null 2>&1
}

@test "memory-manager documents ruvector@0.3.3 pretrain success acknowledgement" {
  grep -q 'success: true' "$MEMORY_MANAGER_MD"
  grep -q 'new_stats' "$MEMORY_MANAGER_MD"
  grep -q 'no separate `persisted`' "$MEMORY_MANAGER_MD"
}

@test "hooks_pretrain success true with output and new_stats is acknowledged" {
  pretrain_acknowledged '{"success":true,"output":"Repository intelligence bootstrapped","new_stats":{"patterns":3}}'
}

@test "hooks_pretrain empty result is not acknowledged" {
  ! pretrain_acknowledged '' || false
}

@test "hooks_pretrain success false is not acknowledged" {
  ! pretrain_acknowledged '{"success":false,"error":"disk full"}' || false
}

@test "hooks_pretrain missing success field is not acknowledged" {
  ! pretrain_acknowledged '{"output":"indexed","new_stats":{}}' || false
}

@test "hooks_pretrain malformed JSON is not acknowledged" {
  ! pretrain_acknowledged 'not-json' || false
}

@test "flush asks through the calling session, not from the subagent" {
  ! grep -Eq '^ *- AskUserQuestion$' "$MEMORY_MANAGER_MD" || false
  grep -q 'FLUSH NEEDS APPROVAL: queue unchanged' "$MEMORY_MANAGER_MD"
  grep -q 'flush-approved: <sha256>' "$MEMORY_MANAGER_MD"
}

FLUSH="$BATS_TEST_DIRNAME/../scripts/queue-flush.sh"
QUEUE=.ruvector/pending-updates.jsonl
LOCK=.ruvector/pending-updates.lock

queue() { bash "$FLUSH" "$@"; }
value() { sed -n "s/^$1: //p" <<<"$output"; }

# A queue with two edits of a.ts, a failed command and three unusable lines.
filled() {
  cd "$BATS_TEST_TMPDIR"
  git init -q .
  mkdir -p .ruvector
  cat >| "$QUEUE" <<'Q'
{"type":"file_change","file_path":"a.ts","n":1}
{"type":"bash_result","exit_code":1,"command":"x"}
not json
{"type":"file_change","file_path":"../etc/passwd"}
{"type":"file_change"}
{"type":"file_change","file_path":"a.ts","n":2}
{"type":"file_change","file_path":"b.ts","flush_attempts":3}
Q
  DIGEST="$(queue check | sed -n 's/^digest: //p')"
}

started() {
  filled
  run queue start "$DIGEST"
  [ "$status" -eq 0 ]
}

@test "check counts and hashes the queue and changes nothing" {
  filled
  before="$(cat "$QUEUE")"
  run queue check
  [ "$status" -eq 0 ]
  [ "$(value digest)" = "$( (sha256sum < "$QUEUE" 2>/dev/null || shasum -a 256 < "$QUEUE") | cut -d' ' -f1)" ]
  [ "$(value entries)" = '4 valid (2 files), 1 skipped, 2 invalid' ]
  [ "$(cat "$QUEUE")" = "$before" ]
  [ "$(ls -A .ruvector)" = pending-updates.jsonl ]
}

@test "start gives the latest entry of each file and refuses a changed queue" {
  started
  [ "$(value to-process)" = 3 ]
  [ "$(value file)" -ef "$LOCK/entries.jsonl" ]
  [ "$(jq -r '.n // .command // .file_path' "$LOCK/entries.jsonl")" = $'x\n2\nb.ts' ]
  run queue cancel "$DIGEST"
  [ "$status" -eq 0 ]
  printf '{"type":"file_change","file_path":"c.ts"}\n' >> "$QUEUE"
  run queue start "$DIGEST"
  [ "$status" -eq 3 ]
  [ ! -e "$LOCK" ]
}

@test "only one flush runs at a time, and only its digest ends it" {
  started
  run queue start "$DIGEST"
  [ "$status" -eq 4 ]
  [ -f "$LOCK/entries.jsonl" ]
  for step in finish cancel; do
    run queue "$step" "$(printf '0%.0s' {1..64})"
    [ "$status" -eq 1 ]
  done
  [ -f "$LOCK/entries.jsonl" ]
}

@test "cancel after an interruption preserves every byte, retry count and append" {
  started
  printf '{"type":"file_change","file_path":"c.ts"}\n' >> "$QUEUE"
  cp "$QUEUE" before.jsonl
  run queue cancel "$DIGEST"
  [ "$status" -eq 0 ]
  cmp before.jsonl "$QUEUE"
  [ ! -e "$LOCK" ]
  run queue start "$DIGEST"
  [ "$status" -eq 3 ]
  [ ! -e "$LOCK" ]
  run queue check
  [ "$status" -eq 0 ]
  run queue start "$(value digest)"
  [ "$status" -eq 0 ]
  [ "$(value to-process)" = 4 ]
}

@test "finish clears the queue when every entry was processed" {
  started
  run queue finish "$DIGEST"
  [ "$status" -eq 0 ]
  [ "$(value flushed)" = 3 ]
  [ "$(value dropped)" = none ]
  [ -f "$QUEUE" ] && [ ! -s "$QUEUE" ]
  [ ! -e "$LOCK" ]
}

@test "finish keeps failed entries, drops a fourth failure and keeps added ones" {
  started
  printf '{"type":"file_change","file_path":"c.ts"}\n' >> "$QUEUE"
  run queue finish "$DIGEST" 4
  [ "$status" -eq 1 ]
  run queue finish "$DIGEST" 2 3 2
  [ "$status" -eq 0 ]
  [ "$(value retained)" = 1 ]
  [ "$(value dropped)" = 'lines 3' ]
  [ "$(value added-meanwhile)" = 1 ]
  [ "$(value flushed)" = 1 ]
  [ "$(jq -c '[.file_path, .flush_attempts]' "$QUEUE")" = $'["a.ts",1]\n["c.ts",null]' ]
}

@test "finish --done keeps the entries that were never tried, without a failed attempt" {
  started
  printf '{"type":"file_change","file_path":"c.ts"}\n' >> "$QUEUE"
  run queue finish "$DIGEST" --done 1 2
  [ "$status" -eq 0 ]
  [ "$(value flushed)" = 1 ]
  [ "$(value retained)" = 1 ]
  [ "$(value untried)" = 1 ]
  [ "$(value dropped)" = none ]
  [ "$(value added-meanwhile)" = 1 ]
  [ "$(jq -c '[.file_path, .flush_attempts]' "$QUEUE")" = $'["a.ts",1]\n["b.ts",3]\n["c.ts",null]' ]
  [ ! -e "$LOCK" ]
}

@test "finish --done takes ranges, lists and none" {
  started
  run queue finish "$DIGEST" --done none
  [ "$status" -eq 0 ]
  [ "$(value flushed)" = 0 ]
  [ "$(value untried)" = 3 ]
  [ "$(jq -r '.n // .command // .file_path' "$QUEUE")" = $'x\n2\nb.ts' ]
  DIGEST="$(queue check | sed -n 's/^digest: //p')"
  queue start "$DIGEST"
  run queue finish "$DIGEST" --done 1,3
  [ "$status" -eq 0 ]
  [ "$(jq -r .file_path "$QUEUE")" = a.ts ]
  printf '{"type":"file_change","file_path":"%s.ts"}\n' b c d >> "$QUEUE"
  DIGEST="$(queue check | sed -n 's/^digest: //p')"
  queue start "$DIGEST"
  run queue finish "$DIGEST" --done 1-2,4 3
  [ "$status" -eq 0 ]
  [ "$(value flushed)" = 3 ]
  [ "$(value untried)" = 0 ]
  [ "$(jq -r .file_path "$QUEUE")" = c.ts ]
}

@test "finish refuses an unusable --done and changes nothing" {
  started
  cp "$QUEUE" before.jsonl
  for args in '--done' '--done 0' '--done 4' '--done 2-1' '--done 1-4' '--done 1,' '--done all' '--done 1-2 2' '--done none 4'; do
    # shellcheck disable=SC2086
    run queue finish "$DIGEST" $args
    [ "$status" -eq 1 ]
    [[ "$output" == *'Nothing was changed. Run finish again.'* ]]
    cmp before.jsonl "$QUEUE"
    [ -f "$LOCK/entries.jsonl" ]
  done
  run queue finish "$DIGEST" --done ''
  [ "$status" -eq 1 ]
}

@test "finish leaves a rewritten queue alone" {
  started
  printf '{"type":"file_change","file_path":"z.ts"}\n' >| "$QUEUE"
  run queue finish "$DIGEST"
  [ "$status" -eq 3 ]
  [ "$(jq -r .file_path "$QUEUE")" = z.ts ]
  [ ! -e "$LOCK" ]
}

@test "no step replaces or deletes the queue that a stopped finish saved" {
  started
  mv "$QUEUE" "$LOCK/moved.jsonl"
  printf '{"type":"file_change","file_path":"c.ts"}\n' > "$QUEUE"
  for step in "finish $DIGEST" "cancel $DIGEST" "start $DIGEST" check; do
    # shellcheck disable=SC2086
    run queue $step
    [ "$status" -eq 1 ]
    [[ "$output" == *"$LOCK/moved.jsonl"* ]]
  done
  [ "$(grep -c . "$LOCK/moved.jsonl")" = 7 ]
  [ "$(jq -r .file_path "$QUEUE")" = c.ts ]
  rm "$QUEUE"
  run queue check
  [ "$status" -eq 1 ]
}

@test "an empty or missing queue and a symlink are not flushed" {
  filled
  : >| "$QUEUE"
  run queue check
  [ "$output" = 'queue: empty' ]
  run queue start "$DIGEST"
  [ "$output" = 'queue: empty' ]
  [ ! -e "$LOCK" ]
  rm "$QUEUE"
  printf '{}\n' > elsewhere.jsonl
  ln -s ../elsewhere.jsonl "$QUEUE"
  run queue check
  [ "$status" -eq 1 ]
  [[ "$output" == *'symbolic link'* ]]
}

@test "a linked worktree flushes the shared queue, and no other link is followed" {
  mkdir "$BATS_TEST_TMPDIR/main"
  BATS_TEST_TMPDIR="$BATS_TEST_TMPDIR/main" filled
  main="$BATS_TEST_TMPDIR/main"
  cd "$main"
  echo x > tracked
  git add tracked
  git -c user.email=t@t -c user.name=t commit -qm init
  git worktree add -q "$BATS_TEST_TMPDIR/wt" -b wt
  cd "$BATS_TEST_TMPDIR/wt"
  ln -s "$main/.ruvector" .ruvector
  run queue start "$DIGEST"
  [ "$status" -eq 0 ]
  [ "$(value file)" -ef "$main/$LOCK/entries.jsonl" ]
  cd "$main"
  run queue start "$DIGEST"
  [ "$status" -eq 4 ]
  cd "$BATS_TEST_TMPDIR/wt"
  run queue finish "$DIGEST"
  [ "$status" -eq 0 ]
  [ ! -s "$main/$QUEUE" ] && [ ! -e "$main/$LOCK" ]
  mkdir "$BATS_TEST_TMPDIR/elsewhere"
  ln -sfn "$BATS_TEST_TMPDIR/elsewhere" .ruvector
  run queue check
  [ "$status" -eq 1 ]
  [[ "$output" == *'symbolic link'* ]]
}

@test "the agent leaves the queue file to the script" {
  for step in check start finish; do
    grep -q "queue-flush.sh\" $step" "$MEMORY_MANAGER_MD"
  done
  ! grep -Eq '^ *- Write$' "$MEMORY_MANAGER_MD" || false
}
