#!/usr/bin/env bats
# Tests for hooks/scripts/session-start.sh — drain dispatcher.

bats_require_minimum_version 1.5.0

SS_HOOK="$BATS_TEST_DIRNAME/../hooks/scripts/session-start.sh"

setup() {
  STAGING_TEST_HOME="$(mktemp -d)"
  export HOME="$STAGING_TEST_HOME"

  PROJECT_DIR=$(mktemp -d)

  # Stub for `claude -p`: a script that records its invocation to a marker file.
  STUB_DIR=$(mktemp -d)
  STUB_MARKER="$STUB_DIR/claude-invoked"
  STUB_BIN="$STUB_DIR/claude"
  cat > "$STUB_BIN" <<'STUB'
#!/usr/bin/env bash
# Record that we were invoked and exit fast.
printf 'invoked with args: %s\n' "$*" > "$STUB_MARKER_PATH"
printf '{"result": "stub", "is_error": false}\n'
exit 0
STUB
  sed -i "s|\$STUB_MARKER_PATH|$STUB_MARKER|g" "$STUB_BIN" 2>/dev/null \
    || sed -i.bak "s|\$STUB_MARKER_PATH|$STUB_MARKER|g" "$STUB_BIN"
  rm -f "$STUB_BIN.bak"
  chmod +x "$STUB_BIN"

  export COMPOUND_DRAIN_CMD="$STUB_BIN"

  # Stub staging-reviewer agent so the dispatch guard passes — the real
  # agent lands in stack item #2. The guard honors this override only
  # under bats (BATS_VERSION set).
  STAGING_REVIEWER_STUB="$STUB_DIR/staging-reviewer.md"
  printf '%s\n' '---' 'name: staging-reviewer' '---' 'stub' > "$STAGING_REVIEWER_STUB"
  export COMPOUND_STAGING_REVIEWER_AGENT="$STAGING_REVIEWER_STUB"

  # Resolve the staging dir the hook will use.
  . "$BATS_TEST_DIRNAME/../lib/compound-staging.sh"
  PROJECT_SLUG=$(cs_derive_project_slug "$PROJECT_DIR")
  STAGING="$(cs_staging_dir_for_slug "$PROJECT_SLUG")"
}

teardown() {
  for d in "$STAGING_TEST_HOME" "$PROJECT_DIR" "$STUB_DIR"; do
    if [ -n "${d:-}" ] && [ -d "$d" ]; then
      rm -rf "$d"
    fi
  done
  unset COMPOUND_DRAIN_CMD
  unset COMPOUND_STAGING_REVIEWER_AGENT
}

_stdin_json() {
  jq -nc --arg c "$PROJECT_DIR" '{cwd: $c}'
}

# Wait briefly for the drain subshell to start the stub. `timeout` is in
# seconds (matches _wait_for_file). Polls every 100ms; converts to
# deciseconds for the loop bound so the wait actually lasts N seconds.
_wait_for_stub() {
  local timeout="${1:-3}" elapsed=0
  local max_iters=$((timeout * 10))
  while [ ! -f "$STUB_MARKER" ] && [ "$elapsed" -lt "$max_iters" ]; do
    sleep 0.1
    elapsed=$((elapsed + 1))
  done
}

# Plant N pending entries with current mtime.
_plant_pending() {
  local n="$1"
  mkdir -p "$STAGING/pending"
  for i in $(seq 1 "$n"); do
    printf '{"schema":"1","session_id":"s%s","transcript_tail":"x"}\n' "$i" \
      > "$STAGING/pending/s$i.jsonl"
  done
}

# --- Recursion guard ---

@test "session-start exits silently when COMPOUND_DRAIN_IN_PROGRESS=1" {
  _plant_pending 10
  run env COMPOUND_DRAIN_IN_PROGRESS=1 bash "$SS_HOOK" <<< "$(_stdin_json)"
  [ "$status" -eq 0 ]
  echo "$output" | grep -q '"continue": true'
  sleep 0.5
  [ ! -f "$STUB_MARKER" ]
}

# --- First-run fast exit ---

@test "session-start fast-exits when pending dir missing" {
  # No staging dir created yet.
  run bash "$SS_HOOK" <<< "$(_stdin_json)"
  [ "$status" -eq 0 ]
  echo "$output" | grep -q '"continue": true'
  sleep 0.3
  [ ! -f "$STUB_MARKER" ]
}

# --- Zero pending ---

@test "session-start does not dispatch when no pending entries" {
  mkdir -p "$STAGING/pending"
  run bash "$SS_HOOK" <<< "$(_stdin_json)"
  [ "$status" -eq 0 ]
  sleep 0.3
  [ ! -f "$STUB_MARKER" ]
}

# --- Threshold: count ---

@test "session-start dispatches when count >= 5" {
  _plant_pending 5
  run bash "$SS_HOOK" <<< "$(_stdin_json)"
  [ "$status" -eq 0 ]
  echo "$output" | grep -q '"continue": true'
  _wait_for_stub 3
  [ -f "$STUB_MARKER" ]
}

# --- Drain model pin ---

# Wait for the drain subshell to log the claude exit status and release
# .drain-lock, so the next run in the same test can dispatch again.
_wait_for_drain_done() {
  local i=0
  while [ "$i" -lt 30 ]; do
    if grep -qs 'drain claude exited' "$STAGING"/drain-logs/*.log \
      && [ ! -d "$STAGING/.drain-lock" ]; then
      return 0
    fi
    sleep 0.1
    i=$((i + 1))
  done
  return 1
}

@test "session-start defers dispatch while a review run holds the checkout" {
  _plant_pending 5
  mkdir -p "$STAGING/.review-run-lock"
  printf 'pid=1 start=1\n' > "$STAGING/.review-run-lock/run.abc123"
  run --separate-stderr bash "$SS_HOOK" <<< "$(_stdin_json)"
  [ "$status" -eq 0 ]
  echo "$output" | grep -q '"continue": true'
  [[ "$stderr" == *"review run in progress"* ]]
  sleep 0.3
  [ ! -f "$STUB_MARKER" ]
  # the drain lock was released, so the next session can dispatch
  [ ! -d "$STAGING/.drain-lock" ]
}

@test "session-start does not drain a symlinked staging dir (CLAUDE-271)" {
  _plant_pending 5
  real="$STAGING_TEST_HOME/real-staging"
  mv "$STAGING" "$real"
  ln -s "$real" "$STAGING"
  run --separate-stderr bash "$SS_HOOK" <<< "$(_stdin_json)"
  [ "$status" -eq 0 ]
  echo "$output" | grep -q '"continue": true'
  [[ "$stderr" == *"compound-staging dir is a symlink; not draining"* ]]
  sleep 0.3
  [ ! -f "$STUB_MARKER" ]
  [ ! -d "$real/.drain-lock" ]
}

@test "session-start ignores a review-run holder older than two hours" {
  _plant_pending 5
  mkdir -p "$STAGING/.review-run-lock"
  printf 'pid=1 start=1\n' > "$STAGING/.review-run-lock/run.stale1"
  touch -d '3 hours ago' "$STAGING/.review-run-lock/run.stale1" 2>/dev/null \
    || touch -t "$(date -v-3H +%Y%m%d%H%M)" "$STAGING/.review-run-lock/run.stale1"
  run bash "$SS_HOOK" <<< "$(_stdin_json)"
  [ "$status" -eq 0 ]
  _wait_for_stub 5
  [ -f "$STUB_MARKER" ]
}

@test "cs_review_lock_live ignores an empty or symlinked lock directory" {
  mkdir -p "$STAGING/.review-run-lock"
  run cs_review_lock_live "$STAGING"
  [ "$status" -eq 1 ]
  rmdir "$STAGING/.review-run-lock"
  other=$(mktemp -d)
  printf 'x\n' > "$other/run.abc"
  ln -s "$other" "$STAGING/.review-run-lock"
  run cs_review_lock_live "$STAGING"
  [ "$status" -eq 1 ]
  rm -rf "$other"
}

@test "session-start pins the drain to haiku by default and logs the exit status" {
  _plant_pending 5
  run env -u COMPOUND_DRAIN_MODEL bash "$SS_HOOK" <<< "$(_stdin_json)"
  [ "$status" -eq 0 ]
  _wait_for_drain_done
  grep -q -- '--model haiku ' "$STUB_MARKER"
  grep -q -- '--max-turns 50' "$STUB_MARKER"
  run grep -q -- '--bare' "$STUB_MARKER"
  [ "$status" -eq 1 ]
  grep -q 'drain claude exited 0' "$STAGING"/drain-logs/*.log
  run grep -q 'COMPOUND_DRAIN_MODEL rejected' "$STAGING"/drain-logs/*.log
  [ "$status" -eq 1 ]
}

@test "session-start warns when the drain exits 0 but leaves every entry in pending/" {
  # The default stub exits 0 without touching pending/ — the shape of a
  # lead that answers without dispatching staging-reviewer.
  _plant_pending 5
  run env -u COMPOUND_DRAIN_MODEL bash "$SS_HOOK" <<< "$(_stdin_json)"
  [ "$status" -eq 0 ]
  _wait_for_drain_done
  grep -q 'drain claude exited 0' "$STAGING"/drain-logs/*.log
  grep -q 'WARNING drain left all 5 dispatched entries in pending/' "$STAGING"/drain-logs/*.log
}

@test "session-start logs how many entries the drain took from pending/" {
  _plant_pending 5
  # A stub that does what staging-reviewer's Phase 1 does: move every
  # pending entry to processing/.
  cat > "$STUB_BIN" <<STUB
#!/usr/bin/env bash
printf 'invoked with args: %s\n' "\$*" > "$STUB_MARKER"
mkdir -p "$STAGING/processing"
mv -- "$STAGING"/pending/*.jsonl "$STAGING/processing/"
printf '{"result": "stub", "is_error": false}\n'
STUB
  run env -u COMPOUND_DRAIN_MODEL bash "$SS_HOOK" <<< "$(_stdin_json)"
  [ "$status" -eq 0 ]
  _wait_for_drain_done
  grep -q 'drain took 5 of 5 dispatched entries from pending/' "$STAGING"/drain-logs/*.log
  run grep -q 'WARNING drain left' "$STAGING"/drain-logs/*.log
  [ "$status" -eq 1 ]
}

@test "session-start honours COMPOUND_DRAIN_MODEL" {
  _plant_pending 5
  run env COMPOUND_DRAIN_MODEL=sonnet bash "$SS_HOOK" <<< "$(_stdin_json)"
  [ "$status" -eq 0 ]
  _wait_for_drain_done
  grep -q -- '--model sonnet ' "$STUB_MARKER"
  run grep -q 'COMPOUND_DRAIN_MODEL rejected' "$STAGING"/drain-logs/*.log
  [ "$status" -eq 1 ]
}

@test "session-start honours a full claude-* COMPOUND_DRAIN_MODEL" {
  _plant_pending 5
  run env COMPOUND_DRAIN_MODEL=claude-haiku-5-5 bash "$SS_HOOK" <<< "$(_stdin_json)"
  [ "$status" -eq 0 ]
  _wait_for_drain_done
  grep -q -- '--model claude-haiku-5-5 ' "$STUB_MARKER"
  run grep -q 'COMPOUND_DRAIN_MODEL rejected' "$STAGING"/drain-logs/*.log
  [ "$status" -eq 1 ]
}

@test "session-start rejects invalid COMPOUND_DRAIN_MODEL values, logs it and falls back to haiku" {
  _plant_pending 5
  local value
  for value in 'x; rm' 'claude-x; rm' '' 'claude-' 'claude-opus--5' \
    'claude-opus-5-' '--dangerously-skip-permissions' 'gpt-5' 'sonnett'; do
    rm -f "$STUB_MARKER" "$STAGING"/drain-logs/*.log
    run env COMPOUND_DRAIN_MODEL="$value" bash "$SS_HOOK" <<< "$(_stdin_json)"
    [ "$status" -eq 0 ]
    _wait_for_drain_done
    grep -q -- '--model haiku ' "$STUB_MARKER"
    grep -q 'COMPOUND_DRAIN_MODEL rejected' "$STAGING"/drain-logs/*.log
    # The untrusted value never reaches argv or the log.
    run grep -q -e 'dangerously' -e 'x; rm' -e 'gpt' "$STUB_MARKER"
    [ "$status" -eq 1 ]
    run grep -q -e 'dangerously' -e 'x; rm' -e 'gpt' "$STAGING"/drain-logs/*.log
    [ "$status" -eq 1 ]
  done
}

@test "both drain claude -p branches pass --model \"\$DRAIN_MODEL\"" {
  # The suite only exercises the host's branch (timeout present), so pin
  # the no-timeout branch statically: every `-p "$DRAIN_PROMPT"` line must
  # be followed directly by the --model line.
  run grep -c -- '-p "$DRAIN_PROMPT"' "$SS_HOOK"
  [ "$output" -eq 2 ]
  run awk 'prev ~ /-p "\$DRAIN_PROMPT"/ && /--model "\$DRAIN_MODEL"/ { n++ }
    { prev = $0 } END { print n + 0 }' "$SS_HOOK"
  [ "$output" -eq 2 ]
}

@test "session-start caps the drain with --max-budget-usd and logs its cost" {
  _plant_pending 5
  cat > "$STUB_BIN" <<STUB
#!/usr/bin/env bash
printf 'invoked with args: %s\n' "\$*" > "$STUB_MARKER"
printf '{"result": "stub", "is_error": false, "subtype": "success", "num_turns": 7, "total_cost_usd": 0.0421}\n'
STUB
  run env -u COMPOUND_DRAIN_MAX_BUDGET_USD bash "$SS_HOOK" <<< "$(_stdin_json)"
  [ "$status" -eq 0 ]
  _wait_for_drain_done
  grep -q -- '--max-budget-usd 3.00 ' "$STUB_MARKER"
  grep -q 'max_budget_usd=3.00)' "$STAGING"/drain-logs/*.log
  grep -q 'drain cost_usd=0.0421 turns=7 subtype=success' "$STAGING"/drain-logs/*.log
  run grep -q 'COMPOUND_DRAIN_MAX_BUDGET_USD rejected' "$STAGING"/drain-logs/*.log
  [ "$status" -eq 1 ]
}

@test "session-start logs no cost line when the drain prints no result" {
  _plant_pending 5
  cat > "$STUB_BIN" <<STUB
#!/usr/bin/env bash
printf 'invoked\n' > "$STUB_MARKER"
printf 'not json\n'
STUB
  run bash "$SS_HOOK" <<< "$(_stdin_json)"
  [ "$status" -eq 0 ]
  _wait_for_drain_done
  grep -q 'drain claude exited 0' "$STAGING"/drain-logs/*.log
  run grep -q 'cost_usd=' "$STAGING"/drain-logs/*.log
  [ "$status" -eq 1 ]
}

@test "session-start honours COMPOUND_DRAIN_MAX_BUDGET_USD and rejects invalid values" {
  _plant_pending 5
  run env COMPOUND_DRAIN_MAX_BUDGET_USD=0.50 bash "$SS_HOOK" <<< "$(_stdin_json)"
  [ "$status" -eq 0 ]
  _wait_for_drain_done
  grep -q -- '--max-budget-usd 0.50 ' "$STUB_MARKER"
  local value
  for value in '' '0' '0.00' '-1' '1e3' '.5' '5.' '1.2.3' '5; rm' '--bare'; do
    rm -f "$STUB_MARKER" "$STAGING"/drain-logs/*.log
    run env COMPOUND_DRAIN_MAX_BUDGET_USD="$value" bash "$SS_HOOK" <<< "$(_stdin_json)"
    [ "$status" -eq 0 ]
    _wait_for_drain_done
    grep -q -- '--max-budget-usd 3.00 ' "$STUB_MARKER"
    grep -q 'COMPOUND_DRAIN_MAX_BUDGET_USD rejected' "$STAGING"/drain-logs/*.log
    run grep -q -e '5; rm' -e '--bare' -e '1e3' "$STUB_MARKER"
    [ "$status" -eq 1 ]
  done
}

@test "the manual drain in review-staged.md carries the same model pin and budget cap" {
  local cmd="$BATS_TEST_DIRNAME/../commands/compound/review-staged.md"
  run grep -c -- '-p "$DRAIN_PROMPT"' "$cmd"
  [ "$output" -eq 2 ]
  run grep -c -- '--model "$DRAIN_MODEL"' "$cmd"
  [ "$output" -eq 2 ]
  run grep -c -- '--max-budget-usd "$DRAIN_BUDGET_USD"' "$cmd"
  [ "$output" -eq 2 ]
  run grep -c -- '--max-budget-usd "$DRAIN_BUDGET_USD"' "$SS_HOOK"
  [ "$output" -eq 2 ]
}

@test "session-start does NOT dispatch at count=4" {
  _plant_pending 4
  run bash "$SS_HOOK" <<< "$(_stdin_json)"
  [ "$status" -eq 0 ]
  sleep 0.5
  # No dispatch because count<5 and entries are fresh (mtime ~now).
  [ ! -f "$STUB_MARKER" ]
}

# --- P1 guard: staging-reviewer agent absent ---

@test "session-start defers drain when staging-reviewer agent is absent" {
  _plant_pending 5
  export COMPOUND_STAGING_REVIEWER_AGENT="$STUB_DIR/no-such-agent.md"
  run bash "$SS_HOOK" <<< "$(_stdin_json)"
  [ "$status" -eq 0 ]
  echo "$output" | grep -q '"continue": true'
  sleep 0.5
  # Guard short-circuits before dispatch; the stub claude is never invoked.
  [ ! -f "$STUB_MARKER" ]
  # Entries remain in pending/ for a future drain once the agent ships.
  [ -f "$STAGING/pending/s1.jsonl" ]
}

# --- Threshold: age ---

@test "session-start dispatches when single entry > 48h old" {
  _plant_pending 1
  # Backdate by 49 hours.
  touch -t "$(date -d '49 hours ago' +%Y%m%d%H%M 2>/dev/null \
    || date -v-49H +%Y%m%d%H%M)" "$STAGING/pending/s1.jsonl"
  run bash "$SS_HOOK" <<< "$(_stdin_json)"
  [ "$status" -eq 0 ]
  _wait_for_stub 3
  [ -f "$STUB_MARKER" ]
}

# --- Drain lock ---

@test "session-start respects existing .drain-lock" {
  _plant_pending 5
  mkdir -p "$STAGING/.drain-lock"
  run bash "$SS_HOOK" <<< "$(_stdin_json)"
  [ "$status" -eq 0 ]
  sleep 0.5
  [ ! -f "$STUB_MARKER" ]
  # Lock untouched.
  [ -d "$STAGING/.drain-lock" ]
}

@test "session-start reaps a stale .drain-lock (>30min) and dispatches" {
  _plant_pending 5
  mkdir -p "$STAGING/.drain-lock"
  # Backdate lock by 35 minutes.
  touch -t "$(date -d '35 minutes ago' +%Y%m%d%H%M 2>/dev/null \
    || date -v-35M +%Y%m%d%H%M)" "$STAGING/.drain-lock"
  run bash "$SS_HOOK" <<< "$(_stdin_json)"
  [ "$status" -eq 0 ]
  _wait_for_stub 3
  [ -f "$STUB_MARKER" ]
}

@test "session-start reaps a stale .drain-lock that holds its .owner file (CLAUDE-348)" {
  _plant_pending 5
  mkdir -p "$STAGING/.drain-lock"
  : > "$STAGING/.drain-lock/.owner"
  touch -t "$(date -d '35 minutes ago' +%Y%m%d%H%M 2>/dev/null \
    || date -v-35M +%Y%m%d%H%M)" "$STAGING/.drain-lock"
  run bash "$SS_HOOK" <<< "$(_stdin_json)"
  [ "$status" -eq 0 ]
  _wait_for_stub 3
  [ -f "$STUB_MARKER" ]
}

@test "session-start holds the drain lock with an .owner file and leaves no lock behind (CLAUDE-348)" {
  _plant_pending 5
  run bash "$SS_HOOK" <<< "$(_stdin_json)"
  [ "$status" -eq 0 ]
  _wait_for_stub 3
  for _ in $(seq 1 50); do
    [ -z "$(find "$STAGING" -maxdepth 1 -name '.drain-lock*' -print)" ] && break
    sleep 0.1
  done
  [ ! -e "$STAGING/.drain-lock" ]
  [ -z "$(find "$STAGING" -maxdepth 1 -name '.drain-lock*' -print)" ]
}

# Replace the claude stub with one that waits for $STUB_DIR/release, so a test
# can look at the staging dir while a drain runs.
_blocking_stub() {
  cat > "$STUB_BIN" <<STUB
#!/usr/bin/env bash
printf 'run\n' >> "$STUB_MARKER"
for _ in \$(seq 1 100); do [ -e "$STUB_DIR/release" ] && break; sleep 0.1; done
printf '{"result": "stub", "is_error": false}\n'
STUB
}

@test "session-start holds .owner while a drain runs, and a second session cannot start one (CLAUDE-352)" {
  _plant_pending 5
  _blocking_stub
  bash "$SS_HOOK" <<< "$(_stdin_json)" >/dev/null
  _wait_for_stub 3
  [ -f "$STUB_MARKER" ]
  [ -f "$STAGING/.drain-lock/.owner" ]
  run bash "$SS_HOOK" <<< "$(_stdin_json)"
  [ "$status" -eq 0 ]
  sleep 0.5
  [ "$(grep -c run "$STUB_MARKER")" -eq 1 ]
  [ -f "$STAGING/.drain-lock/.owner" ]
  : > "$STUB_DIR/release"
  _wait_for_drain_done
}

@test "a drain that lost its lock does not release the next holder's (CLAUDE-352)" {
  _plant_pending 5
  _blocking_stub
  bash "$SS_HOOK" <<< "$(_stdin_json)" >/dev/null
  _wait_for_stub 3
  [ -f "$STAGING/.drain-lock/.owner" ]
  # The lock was reaped as stale and another session took it.
  rm -rf "$STAGING/.drain-lock"
  cs_lock_take "$STAGING/.drain-lock"
  touch -t 203001010000 "$STAGING/.drain-lock"
  : > "$STUB_DIR/release"
  # The budget is written last, just before the drain's release.
  for _ in $(seq 1 50); do [ -s "$STAGING/drain-budget.json" ] && break; sleep 0.1; done
  [ -s "$STAGING/drain-budget.json" ]
  sleep 0.5
  [ -f "$STAGING/.drain-lock/.owner" ]
}

# --- PII TTL reaper ---

@test "session-start reaps pending entries older than 7 days" {
  _plant_pending 1
  touch -t "$(date -d '10 days ago' +%Y%m%d%H%M 2>/dev/null \
    || date -v-10d +%Y%m%d%H%M)" "$STAGING/pending/s1.jsonl"
  run bash "$SS_HOOK" <<< "$(_stdin_json)"
  [ "$status" -eq 0 ]
  # The TTL reaper deleted s1.jsonl; with 0 pending afterwards, no dispatch.
  [ ! -f "$STAGING/pending/s1.jsonl" ]
}

# --- Crashed processing/ retry ---

@test "session-start requeues crashed processing entries > 1h old" {
  mkdir -p "$STAGING/pending" "$STAGING/processing"
  printf '{"schema":"1","session_id":"crashed","transcript_tail":"x"}\n' \
    > "$STAGING/processing/crashed.jsonl"
  touch -t "$(date -d '2 hours ago' +%Y%m%d%H%M 2>/dev/null \
    || date -v-2H +%Y%m%d%H%M)" "$STAGING/processing/crashed.jsonl"
  run bash "$SS_HOOK" <<< "$(_stdin_json)"
  [ "$status" -eq 0 ]
  # File moved from processing/ to pending/.
  [ -f "$STAGING/pending/crashed.jsonl" ]
  [ ! -f "$STAGING/processing/crashed.jsonl" ]
}

# --- Orphan tmp reaper ---

@test "session-start reaps orphan tmp files > 60min old" {
  # cs_atomic_jsonl_write creates sibling .tmp.PID files in the destination
  # directory (pending/, processing/, or STAGING root for drain-budget.json).
  # The reaper scans those locations, NOT a separate tmp/ subdir.
  mkdir -p "$STAGING/pending" "$STAGING/processing"
  scratch="$STAGING/capture-marks/old.lock/.publish.123"
  mkdir -p "$scratch"
  touch -t 202001010000 "$scratch/entry.tmp"
  touch "$STAGING/pending/orphan.jsonl.tmp.123"
  touch "$STAGING/processing/orphan.jsonl.tmp.456"
  touch "$STAGING/drain-budget.json.tmp.789"
  for f in \
    "$STAGING/pending/orphan.jsonl.tmp.123" \
    "$STAGING/processing/orphan.jsonl.tmp.456" \
    "$STAGING/drain-budget.json.tmp.789"; do
    touch -t "$(date -d '90 minutes ago' +%Y%m%d%H%M 2>/dev/null \
      || date -v-90M +%Y%m%d%H%M)" "$f"
  done
  bash "$SS_HOOK" <<< "$(_stdin_json)" >/dev/null
  [ ! -f "$scratch/entry.tmp" ]
  [ ! -f "$STAGING/pending/orphan.jsonl.tmp.123" ]
  [ ! -f "$STAGING/processing/orphan.jsonl.tmp.456" ]
  [ ! -f "$STAGING/drain-budget.json.tmp.789" ]
}

# --- Output contract ---

@test "session-start always outputs {continue: true} JSON" {
  run bash "$SS_HOOK" <<< "$(_stdin_json)"
  echo "$output" | jq -e '.continue == true' >/dev/null
}

# --- Concurrency safety ---

@test "session-start does not requeue processing/ entries when drain lock is held" {
  # Simulates a concurrent SessionStart firing while another drain holds the
  # lock: the requeue loop must be skipped (otherwise it could race the
  # active drain's mv operations and produce duplicate pending entries).
  mkdir -p "$STAGING/pending" "$STAGING/processing"
  touch "$STAGING/processing/crashed.jsonl"
  touch -t "$(date -d '90 minutes ago' +%Y%m%d%H%M 2>/dev/null \
    || date -v-90M +%Y%m%d%H%M)" "$STAGING/processing/crashed.jsonl"
  # Lock held by a "concurrent drain" (fresh mtime so it's NOT reaped as
  # stale by the >30min reaper, and is treated as active).
  mkdir "$STAGING/.drain-lock"

  bash "$SS_HOOK" <<< "$(_stdin_json)" >/dev/null

  # Lock survives (only the concurrent owner should release it).
  [ -d "$STAGING/.drain-lock" ]
  # Crashed entry stays in processing/ — was NOT requeued.
  [ -f "$STAGING/processing/crashed.jsonl" ]
  [ ! -f "$STAGING/pending/crashed.jsonl" ]
}

@test "session-start parent-side trap releases drain-lock on early-exit before dispatch" {
  # If the parent exits between acquiring the lock and handing it to the
  # subshell (e.g., staging-reviewer agent missing), the parent's EXIT
  # trap must release the lock so the next SessionStart isn't blocked for
  # 30 minutes by the stale-lock reaper.
  mkdir -p "$STAGING/pending"
  for i in 1 2 3 4 5; do
    touch "$STAGING/pending/entry-$i.jsonl"
  done
  # Point at a non-existent staging-reviewer agent file so the parent
  # exits via the "agent not yet deployed" path AFTER acquiring the lock.
  COMPOUND_STAGING_REVIEWER_AGENT="/nonexistent/staging-reviewer.md" \
    bash "$SS_HOOK" <<< "$(_stdin_json)" >/dev/null

  # Lock should have been released by the parent's EXIT trap, not orphaned.
  [ ! -d "$STAGING/.drain-lock" ]
}
