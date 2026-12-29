#!/usr/bin/env bats

bats_require_minimum_version 1.5.0
load helpers/ledger-repo

setup() {
  if ! TIMER=$(bash -c '. "$1" && rl_ctags_timer' _ "$RL"); then
    [ -z "${CI:-}" ] || { echo "timeout with -k is required in CI"; return 1; }
    skip "timeout or gtimeout with -k is required for the ctags probe"
  fi
  ledger_repo_init
  unset RL_CTAGS_STATE CTAGS_VERSION_MODE CTAGS_FIELDS_MODE CTAGS_BANNER CTAGS_FIELD CTAGS_EXTRACT_MODE
  cat >"$BATS_TEST_TMPDIR/bin/ctags" <<'STUB'
#!/bin/sh
probe() {
  printf '%s\n' "$1"
  case "$2" in
    ok) return 0 ;;
    fail)
      printf '%s\n' "$1" >"$BATS_TEST_TMPDIR/failed-probe"
      exit 7 ;;
    stall)
      # Keep stdout open after the match. The finite sleep also bounds
      # the test itself if the probe ever loses its timeout.
      trap '' TERM
      printf '%s\n' "$1" >"$BATS_TEST_TMPDIR/stalled-probe"
      exec sleep 3 ;;
    long)
      # An early grep exit breaks the producer's pipe after the match.
      exec awk 'BEGIN { for (i=0; i<32768; i++) print "another field description after the match" }' ;;
    *) exit 2 ;;
  esac
}

# Both capability calls must ignore local files just as extraction does.
[ "$1" = --options=NONE ] || exit 8
shift
case "$1" in
  --version) probe "${CTAGS_BANNER:-Universal Ctags}" "${CTAGS_VERSION_MODE:-ok}" ;;
  --list-fields) probe "${CTAGS_FIELD:-e end}" "${CTAGS_FIELDS_MODE:-ok}" ;;
  --fields=+neKZ)
    case "${CTAGS_EXTRACT_MODE:-}" in
      stall) probe extracting stall ;;
      fail) probe extracting fail ;;
      invalid) echo 'not json'; exit 0 ;;
      empty) exit 0 ;;
    esac
    echo '{"_type":"tag","name":"Admin","line":1,"end":3}'
    echo '{"_type":"tag","name":"run","scope":"Admin","line":2,"end":3}' ;;
  *) exit 1 ;;
esac
STUB
  chmod +x "$BATS_TEST_TMPDIR/bin/ctags"
  [ "$(command -v ctags)" = "$BATS_TEST_TMPDIR/bin/ctags" ]
}

@test "a long ctags banner or field list keeps separate findings at the same line" {
  printf 'class Admin:\n    def run(self):\n        action()\n' >n.py
  local head findings first
  head=$(commit_all nested)
  findings="[$(finding n.py 3 '{"scope":"Admin"}'), $(finding n.py 3 '{"scope":"Admin.run"}')]"
  CTAGS_FIELDS_MODE=long observe "$head" "$findings" | jq -e '.new == 2'
  first=$(ids)
  CTAGS_VERSION_MODE=long observe "$head" "$findings" | jq -e '.new == 0 and .merged == 2'
  [ "$(ids)" = "$first" ]
  fold | jq -e '[.findings[] | select(.obs.scope_status == "verified") | .obs.scope]
    | sort == ["Admin", "Admin.run"]'
}

assert_probe_rejected() {
  local option
  for option in +o -o; do
    rm -f "$BATS_TEST_TMPDIR/failed-probe"
    run -1 bash "$option" pipefail -c '. "$1" && rl_ctags_usable' _ "$RL"
    # A missing prerequisite can also return 1 before this producer runs.
    [ "$(cat "$BATS_TEST_TMPDIR/failed-probe")" = "$1" ]
    [[ "$output" == *"ctags probe exited 7"* ]]
  done
}

@test "a failed ctags producer cannot pass setup by printing an early match" {
  CTAGS_VERSION_MODE=fail assert_probe_rejected 'Universal Ctags'
  CTAGS_FIELDS_MODE=fail assert_probe_rejected 'e end'
}

assert_stalled_probe_rejected() {
  rm -f "$BATS_TEST_TMPDIR/stalled-probe"
  RL_CTAGS_TIMEOUT=0.5 run -0 bash +o pipefail -c '
    . "$1" || exit 2
    before=$SHELLOPTS
    if rl_ctags_usable; then exit 3; fi
    [ "$SHELLOPTS" = "$before" ] && [ "$RL_CTAGS_STATE" = no ] || exit 4
    unset CTAGS_VERSION_MODE CTAGS_FIELDS_MODE
    ! rl_ctags_usable
  ' _ "$RL"
  [ "$(cat "$BATS_TEST_TMPDIR/stalled-probe")" = "$1" ]
  [ "$output" = '[review-ledger] ctags probe timed out: scope unverified' ]
}

@test "a zero or invalid ctags timeout cannot disable the probe deadline" {
  local duration
  for duration in 0 0.00s 0e1 -1; do
    RL_CTAGS_TIMEOUT="$duration" run -1 bash -c '. "$1" && rl_ctags_usable' _ "$RL"
    [[ "$output" == *'invalid RL_CTAGS_TIMEOUT'* ]]
  done
}

@test "ctags accepts positive decimal deadlines and unit suffixes" {
  local duration
  for duration in .5 0.5s 2s 1m 1h 1d; do
    RL_CTAGS_TIMEOUT="$duration" run -0 bash -c '. "$1" && rl_ctags_usable' _ "$RL"
  done
}

@test "ctags uses gtimeout if timeout lacks kill-after and stops when neither supports it" {
  local bin="$BATS_TEST_TMPDIR/bin"
  # A multicall binary can dispatch on its name. Preserve the actual
  # timer's name when testing the gtimeout fallback.
  export CTAGS_TEST_TIMER
  CTAGS_TEST_TIMER=$(type -P "$TIMER")
  cat >"$bin/gtimeout" <<'STUB'
#!/bin/sh
exec "$CTAGS_TEST_TIMER" "$@"
STUB
  chmod +x "$bin/gtimeout"
  printf '#!/bin/sh\nexit 2\n' >"$bin/timeout"
  chmod +x "$bin/timeout"
  run -0 bash -c '. "$1" && rl_ctags_usable && [ "$RL_CTAGS_TIMER" = gtimeout ]' _ "$RL"
  rm "$bin/gtimeout"
  cp "$bin/timeout" "$bin/gtimeout"
  run -1 bash -c '. "$1" && rl_ctags_usable' _ "$RL"
  [[ "$output" == *"timeout or gtimeout with -k"* ]]
}

@test "ctags extraction has the same deadline for a producer ignoring TERM" {
  printf 'def run(): pass\n' >a.py
  CTAGS_EXTRACT_MODE=stall RL_CTAGS_TIMEOUT=0.5 run -2 bash -c '
    . "$1" && rl_ctags_scope "$PWD/a.py" a.py 1 run
  ' _ "$RL"
  [ "$(cat "$BATS_TEST_TMPDIR/stalled-probe")" = extracting ]
  [[ "$output" == *'ctags timed out'* ]]
  [ ! -s a.py.ctags/a.py/tags.json ]
}

@test "ctags extraction failure leaves a verified anchor unverifiable, unlike a missing scope" {
  printf 'class Admin:\n    def run(self):\n        action()\n' >n.py
  local head id mode
  head=$(commit_all nested)
  observe "$head" "[$(finding n.py 3 '{"scope":"Admin.run"}')]" --step 8 --anchor-source worktree >/dev/null
  id=$(ids)
  fold | jq -e '.findings[0].obs.scope_status == "verified"'
  [ "$("$RL" reverify "$LEDGER_PR" "$id" --head "$head")" = reproduced ]
  for mode in stall fail invalid; do
    CTAGS_EXTRACT_MODE=$mode RL_CTAGS_TIMEOUT=0.5 run -6 --separate-stderr "$RL" reverify "$LEDGER_PR" "$id" --head "$head"
    [ "$output" = unverifiable ]
  done
  [ "$(cat "$BATS_TEST_TMPDIR/stalled-probe")" = extracting ]
  [ "$(CTAGS_EXTRACT_MODE=empty "$RL" reverify "$LEDGER_PR" "$id" --head "$head")" = not_reproduced ]
}

@test "ctags remembers failed extraction separately from an empty tag list" {
  printf 'def run(): pass\n' >a.py
  source "$RL"
  local result expected
  for result in fail empty; do
    cp a.py "$result.py"
    CTAGS_EXTRACT_MODE=$result run rl_ctags_scope "$PWD/$result.py" a.py 1 run
    expected=1
    [ "$result" != fail ] || expected=2
    [ "$status" -eq "$expected" ]
    run rl_ctags_scope "$PWD/$result.py" a.py 1 run
    [ "$status" -eq "$expected" ]
  done
}

@test "a stalled ctags version probe is bounded and cached as unavailable" {
  CTAGS_VERSION_MODE=stall assert_stalled_probe_rejected 'Universal Ctags'
}

@test "a stalled ctags field probe is bounded and cached as unavailable" {
  CTAGS_FIELDS_MODE=stall assert_stalled_probe_rejected 'e end'
}

@test "successful ctags probes preserve the caller's pipefail setting" {
  local option
  for option in +o -o; do
    run -0 bash "$option" pipefail -c '
      . "$1" || exit 1
      before=$SHELLOPTS
      rl_ctags_usable && [ "$SHELLOPTS" = "$before" ] && [ "$RL_CTAGS_STATE" = yes ] || exit 2
      export CTAGS_VERSION_MODE=fail
      rl_ctags_usable
    ' _ "$RL"
  done
}

@test "a working ctags must be Universal and report the exact end field" {
  CTAGS_BANNER='Exuberant Ctags' run -1 bash -c '. "$1" && rl_ctags_usable' _ "$RL"
  CTAGS_FIELD='n name' run -1 bash -c '. "$1" && rl_ctags_usable' _ "$RL"
  CTAGS_FIELD='e endless' run -1 bash -c '. "$1" && rl_ctags_usable' _ "$RL"
  CTAGS_FIELD='e  end  no  NONE' run -0 bash -c '. "$1" && rl_ctags_usable' _ "$RL"
}
