#!/usr/bin/env bats
# Interrupt the real prune before and after its ledger unlink. The fixture
# uses two closures so that losing the boundary would change the archive.

bats_require_minimum_version 1.5.0
load helpers/ledger-repo

setup() {
  ledger_repo_init
  export TMPDIR="$BATS_TEST_TMPDIR"
  printf 'one\ntwo\nthree\n' >a.sh
  BASE=$(commit_all base)
  observe "$BASE" "[$(finding a.sh 1)]" >/dev/null
  MOCK_GH_PR_STATE=CLOSED "$RL" export-yield "$LEDGER_PR" >/dev/null
  observe "$BASE" "[$(finding a.sh 2)]" >/dev/null
  export MOCK_GH_CLOSED_AT=2026-11-01T00:01:02Z
  prefix="$LEDGER_DIR/$LEDGER_PR"
  archive="${LEDGER_DIR%/*}/findings-yield/$LEDGER_PR-20261101T000102Z.json"
  first="${LEDGER_DIR%/*}/findings-yield/$LEDGER_PR-20261020T193432Z.json"
  export REAL_RM
  REAL_RM=$(command -v rm)
  cat >"$BATS_TEST_TMPDIR/bin/rm" <<'MOCK'
#!/bin/bash
# Simulate one unlink failing while rm continues with the other operands.
[ -n "$BLOCK" ] && [ "$1" = -f ] || exec "$REAL_RM" "$@"
rc=0
for path in "$@"; do
  case "$path" in -f|--) continue ;; esac
  if [[ "$path" == "$BLOCK" ]]; then rc=1; else "$REAL_RM" -f -- "$path" || rc=1; fi
done
exit "$rc"
MOCK
  chmod +x "$BATS_TEST_TMPDIR/bin/rm"
}

@test "CLAUDE-423: failed ledger unlink leaves the window intact for prune retry" {
  cp "$prefix.jsonl" "$BATS_TEST_TMPDIR/before"
  BLOCK="$prefix.jsonl" MOCK_GH_PR_STATE=CLOSED run -1 "$RL" prune "$LEDGER_PR"
  [[ "$output" == *'tombstone'*'ledger remains'*'retry prune'* ]]
  cmp "$prefix.jsonl" "$BATS_TEST_TMPDIR/before"
  cp "$archive" "$BATS_TEST_TMPDIR/counts"
  jq -e '.finding_count == 1 and .v == 2' "$archive"
  MOCK_GH_PR_STATE=CLOSED run -0 "$RL" prune "$LEDGER_PR"
  cmp "$archive" "$BATS_TEST_TMPDIR/counts"
  [ ! -e "$prefix.jsonl" ]
}

@test "CLAUDE-423: prune retry after partial cleanup never refolds a deleted ledger" {
  BLOCK="$prefix.fresh" MOCK_GH_PR_STATE=CLOSED run -1 "$RL" prune "$LEDGER_PR"
  [[ "$output" == *'ledger removed'*'retry prune'* ]]
  [ ! -e "$prefix.jsonl" ]
  [ -e "$prefix.fresh" ]
  [ -e "$prefix.closed" ]
  cp "$archive" "$BATS_TEST_TMPDIR/counts"
  MOCK_GH_PR_STATE=CLOSED run -0 "$RL" export-yield "$LEDGER_PR"
  [ -e "$prefix.fresh" ]
  MOCK_GH_PR_STATE=CLOSED run -0 "$RL" prune "$LEDGER_PR"
  cmp "$archive" "$BATS_TEST_TMPDIR/counts"
  [ ! -e "$prefix.fresh" ]
}

@test "CLAUDE-423: only a live OPEN can retire leftover markers after explicit prune" {
  BLOCK="$prefix.fresh" MOCK_GH_PR_STATE=CLOSED run -1 "$RL" prune "$LEDGER_PR"
  cp "$archive" "$BATS_TEST_TMPDIR/counts"
  MOCK_GH_FAIL=1 run -5 observe "$BASE" '[]'
  BLOCK="$prefix.fresh" run -1 observe "$BASE" '[]'
  [ -e "$prefix.closed" ]
  [ -e "$prefix.fresh" ]
  observe "$BASE" "[$(finding a.sh 3)]" >/dev/null
  fold | jq -e '.pending == 1 and .findings[0].obs.line == 3'
  cmp "$archive" "$BATS_TEST_TMPDIR/counts"
  [ ! -e "$prefix.closed" ]
}

@test "CLAUDE-423: a failed marker clock prevents a partial observation" {
  export REAL_DATE
  REAL_DATE=$(command -v date)
  printf 'OPEN %s\n' "$(date -u +%s)" > "$prefix.state"
  cat >"$BATS_TEST_TMPDIR/bin/date" <<'MOCK'
#!/bin/bash
if [ "$*" = '-u +%s' ]; then
  # Let the writer gate see the cached OPEN status.
  [ ! -f "$BATS_TEST_TMPDIR/clock-read" ] || exit 1
  touch "$BATS_TEST_TMPDIR/clock-read"
fi
exec "$REAL_DATE" "$@"
MOCK
  chmod +x "$BATS_TEST_TMPDIR/bin/date"
  cp "$prefix.jsonl" "$BATS_TEST_TMPDIR/before"
  cp "$prefix.reviewed" "$BATS_TEST_TMPDIR/reviewed"
  cp "$prefix.pending" "$BATS_TEST_TMPDIR/cache"
  run -1 observe "$BASE" "[$(finding a.sh 3)]"
  cmp "$prefix.jsonl" "$BATS_TEST_TMPDIR/before"
  cmp "$prefix.reviewed" "$BATS_TEST_TMPDIR/reviewed"
  cmp "$prefix.pending" "$BATS_TEST_TMPDIR/cache"
  [[ "$output" == *'clock unavailable'* ]]
}

@test "CLAUDE-423: restore without the second receipt cannot count that window twice" {
  MOCK_GH_PR_STATE=CLOSED "$RL" export-yield "$LEDGER_PR"
  mv "$prefix.exported" "$BATS_TEST_TMPDIR/second"
  cp "$archive" "$BATS_TEST_TMPDIR/counts"
  cp "$prefix.jsonl" "$BATS_TEST_TMPDIR/before"
  run -1 observe "$BASE" "[$(finding a.sh 3)]"
  [[ "$output" == *'unmarked'*'restore'* ]]
  export MOCK_GH_CLOSED_AT=2026-11-02T00:01:02Z
  MOCK_GH_PR_STATE=CLOSED run -1 "$RL" export-yield "$LEDGER_PR"
  MOCK_GH_PR_STATE=CLOSED run -1 "$RL" prune "$LEDGER_PR" --discard-yield
  cmp "$prefix.jsonl" "$BATS_TEST_TMPDIR/before"
  mv "$BATS_TEST_TMPDIR/second" "$prefix.exported"
  observe "$BASE" "[$(finding a.sh 3)]" >/dev/null
  MOCK_GH_PR_STATE=CLOSED "$RL" export-yield "$LEDGER_PR"
  jq -e '.finding_count == 1' "${archive%/*}/$LEDGER_PR-20261102T000102Z.json"
  cmp "$archive" "$BATS_TEST_TMPDIR/counts"
}

@test "CLAUDE-423: a divergent later archive still requires its export receipt" {
  MOCK_GH_PR_STATE=CLOSED "$RL" export-yield "$LEDGER_PR"
  mv "$prefix.exported" "$BATS_TEST_TMPDIR/second"
  cp "$archive" "$BATS_TEST_TMPDIR/counts"
  jq -c '.reviewers[0].reviewer = "different"' "$BATS_TEST_TMPDIR/counts" >"$archive"
  cp "$archive" "$BATS_TEST_TMPDIR/conflict"
  cp "$prefix.jsonl" "$BATS_TEST_TMPDIR/before"
  run -1 observe "$BASE" "[$(finding a.sh 3)]"
  [[ "$output" == *'unmarked'*'restore'* ]]
  export MOCK_GH_CLOSED_AT=2026-11-02T00:01:02Z
  MOCK_GH_PR_STATE=CLOSED run -1 "$RL" prune "$LEDGER_PR" --discard-yield
  cmp "$prefix.jsonl" "$BATS_TEST_TMPDIR/before"
  cmp "$archive" "$BATS_TEST_TMPDIR/conflict"
  mv "$BATS_TEST_TMPDIR/counts" "$archive"
  mv "$BATS_TEST_TMPDIR/second" "$prefix.exported"
  observe "$BASE" "[$(finding a.sh 3)]" >/dev/null
  MOCK_GH_PR_STATE=CLOSED "$RL" export-yield "$LEDGER_PR"
  jq -e '.finding_count == 1' "${archive%/*}/$LEDGER_PR-20261102T000102Z.json"
}

@test "CLAUDE-423: an empty review cannot erase evidence of a lost reopen boundary" {
  mv "$prefix.fresh" "$BATS_TEST_TMPDIR/boundary"
  cp "$prefix.reviewed" "$BATS_TEST_TMPDIR/reviewed"
  run -1 observe "$BASE" '[]'
  run -1 "$RL" summary "$LEDGER_PR"
  MOCK_GH_PR_STATE=CLOSED run -1 "$RL" export-yield "$LEDGER_PR"
  cmp "$prefix.reviewed" "$BATS_TEST_TMPDIR/reviewed"
  [ ! -e "$archive" ]
  mv "$BATS_TEST_TMPDIR/boundary" "$prefix.fresh"
  observe "$BASE" '[]' >/dev/null
  MOCK_GH_PR_STATE=CLOSED "$RL" export-yield "$LEDGER_PR"
  jq -e '.finding_count == 1 and .v == 2' "$archive"
}

@test "CLAUDE-423: a torn tail cannot hide an archive missing its second receipt" {
  MOCK_GH_PR_STATE=CLOSED "$RL" export-yield "$LEDGER_PR"
  mv "$prefix.exported" "$BATS_TEST_TMPDIR/second"
  printf '{"type":"observ' >>"$prefix.jsonl"
  cp "$prefix.jsonl" "$BATS_TEST_TMPDIR/before"
  export MOCK_GH_CLOSED_AT=2026-11-02T00:01:02Z
  MOCK_GH_PR_STATE=CLOSED run -1 "$RL" export-yield "$LEDGER_PR"
  [[ "$output" == *'unmarked'*'restore'* ]]
  MOCK_GH_PR_STATE=CLOSED run -1 "$RL" prune "$LEDGER_PR" --discard-yield
  run -1 observe "$BASE" "[$(finding a.sh 3)]"
  cmp "$prefix.jsonl" "$BATS_TEST_TMPDIR/before"
  [ ! -e "${archive%/*}/$LEDGER_PR-20261102T000102Z.json" ]
  mv "$BATS_TEST_TMPDIR/second" "$prefix.exported"
  observe "$BASE" "[$(finding a.sh 3)]" >/dev/null
  MOCK_GH_PR_STATE=CLOSED "$RL" export-yield "$LEDGER_PR"
  jq -e '.finding_count == 1' "${archive%/*}/$LEDGER_PR-20261102T000102Z.json"
}

@test "CLAUDE-423: restore with a conflicting later archive blocks discard of an unreadable row" {
  local later="${archive%/*}/$LEDGER_PR-20261102T000102Z.json"
  MOCK_GH_PR_STATE=CLOSED "$RL" export-yield "$LEDGER_PR"
  export MOCK_GH_CLOSED_AT=2026-11-02T00:01:02Z
  jq --arg at "$MOCK_GH_CLOSED_AT" '.closed_at = $at' "$archive" >"$later"
  printf 'unreadable\n' >>"$prefix.jsonl"
  cp "$prefix.jsonl" "$BATS_TEST_TMPDIR/before"
  cp "$later" "$BATS_TEST_TMPDIR/conflict"
  MOCK_GH_PR_STATE=CLOSED run -1 "$RL" prune "$LEDGER_PR" --discard-yield
  [[ "$output" == *'unexplained yield archive'* ]]
  cmp "$prefix.jsonl" "$BATS_TEST_TMPDIR/before"
  cmp "$later" "$BATS_TEST_TMPDIR/conflict"
  [ -s "$prefix.exported" ]
}

@test "CLAUDE-423: a missing earlier archive blocks both summary paths while fold stays readable" {
  local id
  for id in $(ids); do
    transition "$id" dismissed --reason 'reviewed' >/dev/null
  done
  grep -q '^0 ' "$prefix.pending"
  mv "$first" "$BATS_TEST_TMPDIR/counts"
  run -1 "$RL" summary "$LEDGER_PR"
  [[ "$output" == *'restore'*'12-20261020T193432Z.json'* ]]
  rm "$prefix.pending"
  run -1 "$RL" summary "$LEDGER_PR"
  "$RL" summary --all | jq -e 'has("12") and .["12"] == null'
  fold | jq -e '.findings | length == 2'
  mv "$BATS_TEST_TMPDIR/counts" "$first"
  "$RL" summary "$LEDGER_PR" | jq -e '.["12"].merge_blocking == 0'
}

@test "CLAUDE-423: an open PR with a stranded stage needs a manual recovery path" {
  MOCK_GH_PR_STATE=CLOSED "$RL" export-yield "$LEDGER_PR"
  mv "$archive" "$archive.pending"
  rm "$prefix.exported"
  cp "$archive.pending" "$BATS_TEST_TMPDIR/staged"
  run -1 observe "$BASE" '[]'
  [[ "$output" == *'reopened'*'pending'*'aside'* ]]
  cmp "$archive.pending" "$BATS_TEST_TMPDIR/staged"
  [ ! -e "$prefix.exported" ]
  mv "$archive.pending" "$BATS_TEST_TMPDIR/saved"
  run -0 observe "$BASE" '[]'
  fold | jq -e '.pending == 2'
}

@test "CLAUDE-423: a failed or blank clock keeps earlier review evidence and blocks pruning" {
  export REAL_DATE
  REAL_DATE=$(command -v date)
  cat >"$BATS_TEST_TMPDIR/bin/date" <<'MOCK'
#!/bin/bash
case "$CLOCK $*" in
  'fail -u +%s') exit 1 ;;
  'blank -u +%s') exit 0 ;;
esac
exec "$REAL_DATE" "$@"
MOCK
  chmod +x "$BATS_TEST_TMPDIR/bin/date"
  cp "$prefix.reviewed" "$BATS_TEST_TMPDIR/reviewed"
  cp "$prefix.jsonl" "$BATS_TEST_TMPDIR/before"
  CLOCK=fail run -1 observe "$BASE" '[]'
  cmp "$prefix.reviewed" "$BATS_TEST_TMPDIR/reviewed"
  CLOCK=blank MOCK_GH_PR_STATE=CLOSED run -1 "$RL" prune "$LEDGER_PR"
  [[ "$output" == *'clock'*'retry prune'* ]]
  [ ! -e "$prefix.closed" ]
  cmp "$prefix.jsonl" "$BATS_TEST_TMPDIR/before"
  MOCK_GH_PR_STATE=CLOSED run -0 "$RL" prune "$LEDGER_PR"
  jq -e '.v == 2 and .finding_count == 1' "$archive"
}

@test "CLAUDE-423: a failed tombstone write reports an intact ledger and permits retry" {
  cp "$prefix.jsonl" "$BATS_TEST_TMPDIR/before"
  export REAL_MV
  REAL_MV=$(command -v mv)
  cat >"$BATS_TEST_TMPDIR/bin/mv" <<'MOCK'
#!/bin/bash
[[ "${!#}" != *.closed ]] || exit 1
exec "$REAL_MV" "$@"
MOCK
  chmod +x "$BATS_TEST_TMPDIR/bin/mv"
  MOCK_GH_PR_STATE=CLOSED run -1 "$RL" prune "$LEDGER_PR"
  [[ "$output" == *'tombstone'*'retry prune'* ]]
  cmp "$prefix.jsonl" "$BATS_TEST_TMPDIR/before"
  [ ! -e "$prefix.closed" ]
  cp "$archive" "$BATS_TEST_TMPDIR/counts"
  rm "$BATS_TEST_TMPDIR/bin/mv"
  MOCK_GH_PR_STATE=CLOSED run -0 "$RL" prune "$LEDGER_PR"
  cmp "$archive" "$BATS_TEST_TMPDIR/counts"
}

@test "CLAUDE-423: restoring a missing retained log preserves the original window and IDs" {
  local before
  before=$(ids)
  cp "$prefix.fresh" "$BATS_TEST_TMPDIR/boundary"
  mv "$prefix.jsonl" "$BATS_TEST_TMPDIR/backup"
  run -1 fold
  [[ "$output" == *'restore'*'12.jsonl'* ]]
  run -1 "$RL" summary "$LEDGER_PR"
  run -1 observe "$BASE" '[]'
  [[ "$output" == *'restore'*'12.jsonl'* ]]
  MOCK_GH_PR_STATE=CLOSED run -1 "$RL" prune "$LEDGER_PR" --discard-yield
  [[ "$output" == *'restore'*'12.jsonl'* ]]
  [ ! -e "$prefix.jsonl" ]
  [ ! -e "$archive" ]
  cmp "$prefix.fresh" "$BATS_TEST_TMPDIR/boundary"
  mv "$BATS_TEST_TMPDIR/backup" "$prefix.jsonl"
  [ "$(ids)" = "$before" ]
  MOCK_GH_PR_STATE=CLOSED run -0 "$RL" export-yield "$LEDGER_PR"
  jq -e '.finding_count == 1' "$archive"
}

@test "CLAUDE-423: summary --all reports unknown when a retained boundary outlives the log and cache" {
  mv "$prefix.jsonl" "$BATS_TEST_TMPDIR/log"
  mv "$prefix.pending" "$BATS_TEST_TMPDIR/cache"
  run --separate-stderr -0 "$RL" summary --all
  jq -e '. == {"12": null}' <<<"$output"
  mv "$BATS_TEST_TMPDIR/log" "$prefix.jsonl"
  mv "$BATS_TEST_TMPDIR/cache" "$prefix.pending"
  MOCK_GH_PR_STATE=CLOSED run -0 "$RL" export-yield "$LEDGER_PR"
  rm "$prefix.jsonl" "$prefix.pending" "$prefix.fresh"
  [ -f "$prefix.exported" ]
  run --separate-stderr -0 "$RL" summary --all
  jq -e '. == {"12": null}' <<<"$output"
}

@test "CLAUDE-423: an unmarked stage must match the entire fresh fold before retry" {
  MOCK_GH_PR_STATE=CLOSED "$RL" export-yield "$LEDGER_PR"
  mv "$archive" "$BATS_TEST_TMPDIR/counts"
  rm "$prefix.exported"
  jq -c '.reviewers[0].reviewer = "unrelated"' "$BATS_TEST_TMPDIR/counts" > "$archive.pending"
  cp "$archive.pending" "$BATS_TEST_TMPDIR/bad"
  MOCK_GH_PR_STATE=CLOSED run -1 "$RL" export-yield "$LEDGER_PR"
  cmp "$archive.pending" "$BATS_TEST_TMPDIR/bad"
  [ ! -e "$prefix.exported" ]
  [ ! -e "$archive" ]
  cp "$BATS_TEST_TMPDIR/counts" "$archive.pending"
  MOCK_GH_PR_STATE=CLOSED run -0 "$RL" export-yield "$LEDGER_PR"
  cmp "$archive" "$BATS_TEST_TMPDIR/counts"
  [ ! -e "$archive.pending" ]
}

@test "CLAUDE-423: a committed stage cannot change reviewers or state under the same closure" {
  MOCK_GH_PR_STATE=CLOSED "$RL" export-yield "$LEDGER_PR"
  mv "$archive" "$BATS_TEST_TMPDIR/counts"
  cp "$prefix.exported" "$BATS_TEST_TMPDIR/marker"
  cp "$prefix.jsonl" "$BATS_TEST_TMPDIR/before"
  local mutation
  for mutation in '.reviewers[0].reviewer = "unrelated"' '.state = "MERGED"' '.reviewers[0] |= (.kept = 1 | .unresolved = 0)'; do
    jq -c "$mutation" "$BATS_TEST_TMPDIR/counts" >"$archive.pending"
    cp "$archive.pending" "$BATS_TEST_TMPDIR/other"
    MOCK_GH_PR_STATE=CLOSED run -1 "$RL" export-yield "$LEDGER_PR"
    MOCK_GH_PR_STATE=CLOSED run -1 "$RL" prune "$LEDGER_PR" --discard-yield
    run -1 observe "$BASE" "[$(finding a.sh 3)]"
    cmp "$archive.pending" "$BATS_TEST_TMPDIR/other"
    cmp "$prefix.exported" "$BATS_TEST_TMPDIR/marker"
    cmp "$prefix.jsonl" "$BATS_TEST_TMPDIR/before"
    [ ! -e "$archive" ]
  done
  cp "$BATS_TEST_TMPDIR/other" "$archive"
  rm "$archive.pending"
  MOCK_GH_PR_STATE=CLOSED run -1 "$RL" prune "$LEDGER_PR"
  cmp "$archive" "$BATS_TEST_TMPDIR/other"
  rm "$archive"
  cp "$BATS_TEST_TMPDIR/counts" "$archive.pending"
  MOCK_GH_PR_STATE=CLOSED run -0 "$RL" export-yield "$LEDGER_PR"
  cmp "$archive" "$BATS_TEST_TMPDIR/counts"
}

@test "CLAUDE-423: a failed checksum cannot commit or retire a yield marker" {
  cp "$prefix.jsonl" "$BATS_TEST_TMPDIR/history"
  cat >"$BATS_TEST_TMPDIR/bin/sha256sum" <<'MOCK'
#!/bin/bash
cat >/dev/null
printf '%064d  -\n' 0
exit 1
MOCK
  chmod +x "$BATS_TEST_TMPDIR/bin/sha256sum"
  MOCK_GH_PR_STATE=CLOSED run -1 "$RL" export-yield "$LEDGER_PR"
  [ ! -e "$prefix.exported" ]
  [ ! -e "$archive" ]
  rm "$BATS_TEST_TMPDIR/bin/sha256sum"
  MOCK_GH_PR_STATE=CLOSED run -0 "$RL" export-yield "$LEDGER_PR"
  cp "$prefix.exported" "$BATS_TEST_TMPDIR/marker"
  local bad digest
  digest=$(cut -d ' ' -f2 "$BATS_TEST_TMPDIR/marker")
  for bad in short 'extra fields' '' "$digest -1" "$digest 00" "$digest 1 trailing" "$digest 9999999999999999999"; do
    printf '%s %s\n' "$MOCK_GH_CLOSED_AT" "$bad" >"$prefix.exported"
    MOCK_GH_PR_STATE=CLOSED run -1 "$RL" prune "$LEDGER_PR" --discard-yield
    cmp "$prefix.jsonl" "$BATS_TEST_TMPDIR/history"
  done
  cp "$BATS_TEST_TMPDIR/marker" "$prefix.exported"
  MOCK_GH_PR_STATE=CLOSED run -0 "$RL" prune "$LEDGER_PR"
}

@test "CLAUDE-423: a reopened ledger still verifies the last exported bytes" {
  cp "$first" "$BATS_TEST_TMPDIR/receipt"
  # A different set of counts can still satisfy the schema for this closure.
  jq -c '.finding_count = 0 | .reviewers = [] | .rework = false' \
    "$BATS_TEST_TMPDIR/receipt" >"$first"
  run -1 "$RL" summary "$LEDGER_PR"
  [[ "$output" == *'does not match'* ]]
  run -1 observe "$BASE" '[]'
  MOCK_GH_PR_STATE=CLOSED run -1 "$RL" export-yield "$LEDGER_PR"
  MOCK_GH_PR_STATE=CLOSED run -1 "$RL" prune "$LEDGER_PR" --discard-yield
  [ -s "$prefix.jsonl" ]
  [ ! -e "$archive" ]
  [ ! -e "$prefix.exported" ]
  cp "$BATS_TEST_TMPDIR/receipt" "$first"
  run -0 "$RL" summary "$LEDGER_PR"
  jq -e '.["12"].pending == 2' <<<"$output"
}

# A pre-window ledger can have a v1 snapshot from an earlier closure.
# Make it eligible for recovery so export must first repair a private copy.
legacy_torn_tail() {
  rm "$prefix.fresh" "$prefix.reviewed"
  cp "$prefix.jsonl" "$BATS_TEST_TMPDIR/history"
  printf '{"type":' >"$BATS_TEST_TMPDIR/fragment"
  cat "$BATS_TEST_TMPDIR/fragment" >>"$prefix.jsonl"
  cp "$prefix.jsonl" "$BATS_TEST_TMPDIR/torn"
  jq -c '.v = 1' "$first" >"$BATS_TEST_TMPDIR/legacy"
  cp "$BATS_TEST_TMPDIR/legacy" "$first"
  cat >"$BATS_TEST_TMPDIR/fail-rename" <<'MOCK'
mv() {
  if [ "${!#}" = "$FAIL_DEST" ]; then touch "$BATS_TEST_TMPDIR/failed"; return 1; fi
  command mv "$@"
}
MOCK
  export MOCK_GH_PR_STATE=CLOSED
}

@test "CLAUDE-423: a new legacy export commits the repaired length before dropping a torn tail" {
  legacy_torn_tail
  FAIL_DEST="$prefix.exported" BASH_ENV="$BATS_TEST_TMPDIR/fail-rename" run -1 "$RL" export-yield "$LEDGER_PR"
  [ -f "$BATS_TEST_TMPDIR/failed" ]
  [ ! -e "$prefix.exported" ]
  cmp "$prefix.jsonl" "$BATS_TEST_TMPDIR/torn"
  run -0 "$RL" export-yield "$LEDGER_PR"
  [ "$(cut -d ' ' -f3 "$prefix.exported")" -eq "$(wc -c <"$BATS_TEST_TMPDIR/history")" ]
  cmp "$prefix.jsonl" "$BATS_TEST_TMPDIR/history"
  cmp "$prefix.jsonl".corrupt-* "$BATS_TEST_TMPDIR/fragment"
  jq -e '.v == 1 and .finding_count == 2' "$archive"
  cp "$archive" "$BATS_TEST_TMPDIR/counts"
  run -0 "$RL" export-yield "$LEDGER_PR"
  MOCK_GH_PR_STATE=OPEN observe "$BASE" "[$(finding a.sh 3)]" | jq -e '.pending == 3'
  cmp "$first" "$BATS_TEST_TMPDIR/legacy"
  cmp "$archive" "$BATS_TEST_TMPDIR/counts"
}

@test "CLAUDE-423: interrupted repair of a new legacy export retries from the retained length" {
  legacy_torn_tail
  FAIL_DEST="$prefix.jsonl" BASH_ENV="$BATS_TEST_TMPDIR/fail-rename" run -1 "$RL" export-yield "$LEDGER_PR"
  [ -f "$BATS_TEST_TMPDIR/failed" ]
  cp "$prefix.exported" "$BATS_TEST_TMPDIR/receipt"
  cmp "$prefix.jsonl" "$BATS_TEST_TMPDIR/torn"
  run -0 "$RL" export-yield "$LEDGER_PR"
  cmp "$prefix.jsonl" "$BATS_TEST_TMPDIR/history"
  cmp "$prefix.exported" "$BATS_TEST_TMPDIR/receipt"
  cmp "$first" "$BATS_TEST_TMPDIR/legacy"
  jq -e '.v == 1 and .finding_count == 2' "$archive"
}

@test "CLAUDE-423: a legacy reopen boundary works but a damaged digest stops recovery" {
  cut -d ' ' -f1-3 "$prefix.fresh" >"$BATS_TEST_TMPDIR/legacy"
  printf '%s broken\n' "$(cat "$BATS_TEST_TMPDIR/legacy")" >"$prefix.fresh"
  run -1 "$RL" summary "$LEDGER_PR"
  cp "$BATS_TEST_TMPDIR/legacy" "$prefix.fresh"
  run -0 "$RL" summary "$LEDGER_PR"
  jq -e '.["12"].pending == 2' <<<"$output"
  MOCK_GH_PR_STATE=CLOSED run -0 "$RL" export-yield "$LEDGER_PR"
  jq -e '.finding_count == 1' "$archive"
}

@test "CLAUDE-423: an older digest-only marker still verifies its archive" {
  MOCK_GH_PR_STATE=CLOSED "$RL" export-yield "$LEDGER_PR"
  cut -d ' ' -f1,2 "$prefix.exported" >"$BATS_TEST_TMPDIR/legacy"
  mv "$BATS_TEST_TMPDIR/legacy" "$prefix.exported"
  cp "$archive" "$BATS_TEST_TMPDIR/counts"
  printf '\n' >>"$archive"
  run -1 observe "$BASE" '[]'
  [[ "$output" == *'does not match'* ]]
  cp "$BATS_TEST_TMPDIR/counts" "$archive"
  run -0 observe "$BASE" '[]'
  fold | jq -e '.pending == 2'
}

@test "CLAUDE-423: legacy timestamp markers require a published archive" {
  MOCK_GH_PR_STATE=CLOSED "$RL" export-yield "$LEDGER_PR"
  printf '%s\n' "$MOCK_GH_CLOSED_AT" >"$prefix.exported"
  mv "$archive" "$archive.pending"
  run -1 observe "$BASE" '[]'
  [ ! -e "$archive" ]
  mv "$archive.pending" "$archive"
  observe "$BASE" "[$(finding a.sh 3)]" | jq -e '.pending == 3'
  [ ! -e "$prefix.exported" ]
}

@test "CLAUDE-423: missing previous archive blocks deletion until its exact backup is restored" {
  cp "$prefix.jsonl" "$BATS_TEST_TMPDIR/before"
  mv "$first" "$BATS_TEST_TMPDIR/counts"
  MOCK_GH_PR_STATE=CLOSED run -1 "$RL" prune "$LEDGER_PR" --discard-yield
  [[ "$output" == *'restore'*'12-20261020T193432Z.json'* ]]
  [ ! -e "$prefix.closed" ]
  [ ! -e "$archive" ]
  cmp "$prefix.jsonl" "$BATS_TEST_TMPDIR/before"
  mv "$BATS_TEST_TMPDIR/counts" "$first"
  MOCK_GH_PR_STATE=CLOSED run -0 "$RL" prune "$LEDGER_PR"
  jq -e '.finding_count == 1' "$archive"
}

@test "CLAUDE-423: missing committed counts cannot be silently restaged, skipped or discarded" {
  MOCK_GH_PR_STATE=CLOSED "$RL" export-yield "$LEDGER_PR"
  mv "$archive" "$BATS_TEST_TMPDIR/counts"
  cp "$prefix.jsonl" "$BATS_TEST_TMPDIR/before"
  cp "$prefix.exported" "$BATS_TEST_TMPDIR/gate"
  MOCK_GH_PR_STATE=CLOSED run -1 "$RL" export-yield "$LEDGER_PR"
  [[ "$output" == *'restore'*'12-20261101T000102Z.json'* ]]
  run -1 observe "$BASE" "[$(finding a.sh 3)]"
  [[ "$output" == *'restore'*'12-20261101T000102Z.json'* ]]
  MOCK_GH_PR_STATE=CLOSED run -1 "$RL" prune "$LEDGER_PR" --discard-yield
  [ ! -e "$prefix.closed" ]
  [ ! -e "$archive" ]
  cmp "$prefix.jsonl" "$BATS_TEST_TMPDIR/before"
  cmp "$prefix.exported" "$BATS_TEST_TMPDIR/gate"
  cp "$BATS_TEST_TMPDIR/counts" "$archive"
  observe "$BASE" "[$(finding a.sh 3)]" | jq -e '.pending == 3'
  cmp "$archive" "$BATS_TEST_TMPDIR/counts"
}

@test "CLAUDE-423: unverified pending counts survive without being published or discarded" {
  MOCK_GH_PR_STATE=CLOSED "$RL" export-yield "$LEDGER_PR"
  mv "$archive" "$BATS_TEST_TMPDIR/counts"
  cp "$prefix.jsonl" "$BATS_TEST_TMPDIR/before"
  for bad in "$first" "$prefix.jsonl"; do
    cp "$bad" "$archive.pending"
    MOCK_GH_PR_STATE=CLOSED run -1 "$RL" prune "$LEDGER_PR" --discard-yield
    [ ! -e "$archive" ]
    cmp "$archive.pending" "$bad"
    cmp "$prefix.jsonl" "$BATS_TEST_TMPDIR/before"
    run -1 observe "$BASE" '[]'
    [ ! -e "$archive" ]
  done
  cp "$BATS_TEST_TMPDIR/counts" "$archive.pending"
  MOCK_GH_PR_STATE=CLOSED run -0 "$RL" export-yield "$LEDGER_PR"
  cmp "$archive" "$BATS_TEST_TMPDIR/counts"
  [ ! -e "$archive.pending" ]
}

@test "CLAUDE-423: partial prune retains its archive receipt until cleanup succeeds" {
  BLOCK="$prefix.fresh" MOCK_GH_PR_STATE=CLOSED run -1 "$RL" prune "$LEDGER_PR"
  [ ! -e "$prefix.jsonl" ]
  [ -e "$prefix.exported" ]
  mv "$archive" "$BATS_TEST_TMPDIR/counts"
  MOCK_GH_PR_STATE=CLOSED run -1 "$RL" prune "$LEDGER_PR" --discard-yield
  [[ "$output" == *'restore'*'12-20261101T000102Z.json'* ]]
  run -1 observe "$BASE" '[]'
  [ -e "$prefix.exported" ]
  [ -e "$prefix.closed" ]
  mv "$BATS_TEST_TMPDIR/counts" "$archive"
  MOCK_GH_PR_STATE=CLOSED run -0 "$RL" prune "$LEDGER_PR"
  [ ! -e "$prefix.exported" ]
  [ ! -e "$prefix.fresh" ]
}
