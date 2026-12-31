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
  [ "$1" = silent ] || printf '%s\n' "$1"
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

seed_verified_site() {
  printf 'class Admin:\n    def run(self):\n        action()\naction()\n' > n.py
  head=$(commit_all nested)
  scoped=$(finding n.py 3 '{"scope":"Admin.run"}')
  observe "$head" "[$scoped]" | jq -e '.new == 1'
  id=$(ids)
  fold | jq -e '.findings[0].obs | .scope_status == "verified" and .scope == "Admin.run"'
}

@test "an unavailable Ctags probe preserves the same committed dismissal through recovery" {
  seed_verified_site
  transition "$id" dismissed --head "$head" --reason 'unchanged site' >/dev/null
  cp "$LEDGER_DIR/$LEDGER_PR.jsonl" "$BATS_TEST_TMPDIR/original"
  local mode
  for mode in stall fail invalid; do
    if [ "$mode" = stall ]; then
      CTAGS_FIELDS_MODE=stall RL_CTAGS_TIMEOUT=0.5 run -0 --separate-stderr observe "$head" "[$scoped]"
      [ "$(cat "$BATS_TEST_TMPDIR/stalled-probe")" = 'e end' ]
    else
      CTAGS_EXTRACT_MODE=$mode run -0 --separate-stderr observe "$head" "[$scoped]"
    fi
    jq -e --arg id "$id" '.new == 0 and .suppressed_dismissed == 1 and .pending == 0
      and .findings[0].finding_id == $id' <<< "$output"
    [[ "$stderr" == *"previously verified scope"* ]]
    cmp "$LEDGER_DIR/$LEDGER_PR.jsonl" "$BATS_TEST_TMPDIR/original"
  done
  observe "$head" "[$scoped]" | jq -e '.pending == 0 and .suppressed_dismissed == 1'
  [ "$(ids)" = "$id" ]
}

@test "verified outage replay leaves another open claim at the same line untouched" {
  seed_verified_site
  transition "$id" dismissed --head "$head" --reason 'verified site only' >/dev/null
  local other open
  other=$(finding n.py 3 '{"scope":"Admin","severity":"P1","reviewer":"other-reviewer"}')
  CTAGS_EXTRACT_MODE=fail run -0 --separate-stderr observe "$head" "[$other]"
  open=$(jq -er '.findings[0].finding_id' <<< "$output")
  [ "$open" != "$id" ]
  cp "$LEDGER_DIR/$LEDGER_PR.jsonl" "$BATS_TEST_TMPDIR/before"
  CTAGS_EXTRACT_MODE=fail run -0 --separate-stderr observe "$head" "[$scoped]"
  jq -e --arg id "$id" '.suppressed_dismissed == 1 and .pending == 1
    and .findings[0].finding_id == $id' <<< "$output"
  [[ "$stderr" == *"previously verified scope"* ]]
  cmp "$BATS_TEST_TMPDIR/before" "$LEDGER_DIR/$LEDGER_PR.jsonl"
  fold | jq -e --arg id "$id" --arg open "$open" '.merge_blocking == 1 and (.findings | length) == 2
    and any(.findings[]; .finding_id == $id and .state == "dismissed" and .obs.scope == "Admin.run")
    and any(.findings[]; .finding_id == $open and .state == "open" and .obs.severity == "P1"
      and .obs.scope_claimed == "Admin" and .obs.reviewers == ["other-reviewer"])'
  CTAGS_EXTRACT_MODE=fail observe "$head" "[$other]" |
    jq -e --arg open "$open" '.merged == 1 and .pending == 1 and .findings[0].finding_id == $open'
}

@test "a matching Ctags outage keeps the original scope and records new reviewer and blocker evidence" {
  seed_verified_site
  local repeat blocker
  repeat=$(jq -c '.reviewer = "new-reviewer"' <<< "$scoped")
  blocker=$(finding n.py 3 '{"scope":"Admin.run","severity":"P1","rule":"null-handling"}')
  CTAGS_EXTRACT_MODE=fail run -0 --separate-stderr observe "$head" "[$repeat,$blocker]"
  jq -e --arg id "$id" '.new == 1 and .merged == 1 and .pending == 2
    and .findings[0].finding_id == $id and .findings[1].finding_id != $id' <<< "$output"
  fold | jq -e --arg id "$id" '.merge_blocking == 2
    and any(.findings[]; .finding_id == $id and .obs.scope_status == "verified"
      and .obs.scope == "Admin.run" and .obs.reviewers == ["new-reviewer"])
    and any(.findings[]; .obs.severity == "P1" and .obs.scope_status == "unscoped")'
  jq -se 'all(.[]; all(keys[]; startswith("_") | not))' "$LEDGER_DIR/$LEDGER_PR.jsonl"
}

@test "a Ctags outage keeps an actionable P1 separate from a report-only advisory" {
  printf 'class Admin:\n    def run(self):\n        action()\n' > n.py
  local head advisory blocker first second
  head=$(commit_all nested)
  advisory=$(finding n.py 3 '{"scope":"Admin.run","owner":"human","severity":"P3"}')
  blocker=$(finding n.py 3 '{"scope":"Admin.run","severity":"P1"}')
  for first in "$advisory" "$blocker"; do
    LEDGER_PR=$((LEDGER_PR + 1))
    second=$advisory
    if [ "$first" = "$advisory" ]; then second=$blocker; fi
    observe "$head" "[$first]" | jq -e '.new == 1'
    CTAGS_EXTRACT_MODE=fail observe "$head" "[$first]" | jq -e '.merged == 1 and .new == 0'
    CTAGS_EXTRACT_MODE=fail observe "$head" "[$second]" | jq -e '.new == 1 and .pending == 1'
    fold | jq -e '.merge_blocking == 1 and .attention == 1
      and any(.findings[]; .state == "open" and .obs.severity == "P1")
      and any(.findings[]; .state == "report_only" and .obs.severity == "P3")
      and any(.findings[]; .obs.scope_status == "verified")'
    "$RL" summary "$LEDGER_PR" | jq -e --arg pr "$LEDGER_PR" '.[$pr].merge_blocking == 1'
  done
}

@test "a dismissed advisory cannot suppress an actionable P1 during a Ctags outage" {
  printf 'class Admin:\n    def run(self):\n        action()\n' > n.py
  local head advisory blocker id
  head=$(commit_all nested)
  # Explicit queues override the owner in both directions.
  advisory=$(finding n.py 3 '{"scope":"Admin.run","queue":"report_only","severity":"P3"}')
  blocker=$(finding n.py 3 '{"scope":"Admin.run","queue":"residual","owner":"human","severity":"P1"}')
  observe "$head" "[$advisory]" | jq -e '.new == 1 and .attention == 1'
  id=$(ids)
  transition "$id" dismissed --head "$head" --reason 'advisory only' >/dev/null
  CTAGS_EXTRACT_MODE=fail observe "$head" "[$advisory]" |
    jq -e '.suppressed_dismissed == 1 and .pending == 0'
  CTAGS_EXTRACT_MODE=fail observe "$head" "[$blocker]" |
    jq -e '.new == 1 and .pending == 1 and .suppressed_dismissed == 0'
  [ "$(state_of "$id")" = dismissed ]
  "$RL" summary "$LEDGER_PR" | jq -e --arg pr "$LEDGER_PR" '.[$pr].merge_blocking == 1'
}

@test "a lower residual report during a Ctags outage keeps the open blocker and both severity reports" {
  printf 'class Admin:\n    def run(self):\n        action()\n' > n.py
  local head blocker minor id
  head=$(commit_all nested)
  blocker=$(finding n.py 3 '{"scope":"Admin.run","queue":"residual","severity":"P1"}')
  minor=$(jq -c '.severity = "P3" | .reviewer = "later"' <<< "$blocker")
  observe "$head" "[$blocker]" | jq -e '.new == 1 and .pending == 1'
  id=$(ids)
  CTAGS_EXTRACT_MODE=fail run -0 --separate-stderr observe "$head" "[$minor]"
  jq -e --arg id "$id" '.merged == 1 and .pending == 1 and .findings[0].finding_id == $id' <<< "$output"
  fold | jq -e --arg id "$id" '.merge_blocking == 1 and (.findings | length) == 1
    and (.findings[0] | .finding_id == $id and .state == "open" and .obs.severity == "P1")'
  "$RL" summary "$LEDGER_PR" | jq -e --arg pr "$LEDGER_PR" '.[$pr].merge_blocking == 1'
  jq -se '[.[] | select(.type == "observation") | [(.reported_severity // .severity), .reviewers]]
    == [["P1",["correctness-reviewer"]],["P3",["later"]]]' "$LEDGER_DIR/$LEDGER_PR.jsonl"
  # Fresh verification can update the same ID normally.
  observe "$head" "[$minor]" | jq -e '.merged == 1'
  fold | jq -e --arg id "$id" '.merge_blocking == 0 and (.findings[0] |
    .finding_id == $id and .obs.severity == "P3" and .obs.reported_severity == null)'
}

@test "unscoped outage repeats keep the residual blocker separate from a verified advisory" {
  printf 'class Admin:\n    def run(self):\n        action()\n' > n.py
  local head advisory blocker minor other id rows
  head=$(commit_all nested)
  advisory=$(finding n.py 3 '{"scope":"Admin.run","queue":"report_only","severity":"P3"}')
  blocker=$(finding n.py 3 '{"scope":"Admin.run","queue":"residual","severity":"P1"}')
  minor=$(jq -c '.severity = "P3" | .reviewer = "later"' <<< "$blocker")
  other=$(jq -c '.scope = "Admin"' <<< "$minor")
  observe "$head" "[$advisory]" | jq -e '.attention == 1'
  CTAGS_EXTRACT_MODE=fail run -0 --separate-stderr observe "$head" "[$blocker]"
  id=$(jq -er 'select(.new == 1) | .findings[0].finding_id' <<< "$output")
  # Conflicting claims cannot replay a scope but still failed extraction.
  for rows in "[$minor]" "[$minor,$other]"; do
    CTAGS_EXTRACT_MODE=fail run -0 --separate-stderr observe "$head" "$rows"
    jq -e --arg id "$id" '.merged == 1 and all(.findings[]; .finding_id == $id)' <<< "$output"
    [[ "$stderr" != *"previously verified scope"* ]]
    fold | jq -e --arg id "$id" '.pending == 1 and .attention == 1 and .merge_blocking == 1
      and any(.findings[]; .finding_id == $id and .state == "open" and .obs.scope_status == "unscoped"
        and .obs.severity == "P1" and .obs.reported_severity == "P3" and .obs.reviewers == ["later"])
      and any(.findings[]; .state == "report_only" and .obs.scope == "Admin.run")'
  done
  # A successful empty lookup is distinct from failure.
  CTAGS_EXTRACT_MODE=empty observe "$head" "[$minor]" | jq -e '.merged == 1'
  fold | jq -e '.merge_blocking == 0'
}

@test "without a ctags command, only a verified scope keeps the higher severity" {
  printf 'class Admin:\n    def run(self):\n        action()\n' > n.py
  local head verified unscoped
  head=$(commit_all nested)
  # Hide every ctags, also one that the host has installed.
  without_ctags() {
    (
      command() { case "$*" in '-v ctags') return 1 ;; *) builtin command "$@" ;; esac; }
      export -f command
      rm -f "$BATS_TEST_TMPDIR/bin/ctags"
      observe "$@"
    )
  }
  verified=$(finding n.py 3 '{"scope":"Admin.run","queue":"residual","severity":"P1"}')
  unscoped=$(finding n.py 1 '{"scope":"Admin.other","queue":"residual","severity":"P1","title":"another"}')
  observe "$head" "[$verified,$unscoped]" | jq -e '.new == 2'
  fold | jq -e '[.findings[].obs.scope_status] | sort == ["unscoped","verified"]'
  without_ctags "$head" "[$(jq -c '.severity = "P3"' <<< "$verified"),$(jq -c '.severity = "P3"' <<< "$unscoped")]" \
    | jq -e '.merged == 2'
  fold | jq -e '[.findings[].obs | [.scope_status, .severity]] | sort == [["unscoped","P3"],["verified","P1"]]'
}

@test "a ctags that is not Universal Ctags cannot hold up an unscoped severity" {
  printf 'class Admin:\n    def run(self):\n        action()\n' > n.py
  local head blocker minor mode
  head=$(commit_all nested)
  blocker=$(finding n.py 1 '{"scope":"Admin.other","queue":"residual","severity":"P1"}')
  minor=$(jq -c '.severity = "P3"' <<< "$blocker")
  # An outage keeps the blocker, whether or not the banner got out.
  for mode in fail stall; do
    observe "$head" "[$blocker]" >/dev/null
    CTAGS_VERSION_MODE=$mode RL_CTAGS_TIMEOUT=0.5 observe "$head" "[$minor]" | jq -e '.merged == 1'
    fold | jq -e '.merge_blocking == 1'
  done
  observe "$head" "[$blocker]" >/dev/null
  CTAGS_FIELD=none CTAGS_FIELDS_MODE=fail observe "$head" "[$minor]" | jq -e '.merged == 1'
  fold | jq -e '.merge_blocking == 1'
  CTAGS_BANNER=silent CTAGS_VERSION_MODE=fail observe "$head" "[$minor]" | jq -e '.merged == 1'
  fold | jq -e '.merge_blocking == 1'
  # Universal Ctags that rejects the field probe is still Universal Ctags.
  CTAGS_FIELD='usage: ctags [options]' CTAGS_FIELDS_MODE=fail observe "$head" "[$minor]" | jq -e '.merged == 1'
  fold | jq -e '.merge_blocking == 1'
  # The same banner proves nothing when the probe was stopped.
  CTAGS_BANNER='usage: ctags' CTAGS_VERSION_MODE=stall RL_CTAGS_TIMEOUT=0.5 observe "$head" "[$minor]" | jq -e '.merged == 1'
  fold | jq -e '.merge_blocking == 1'
  # Exuberant Ctags has another banner. BSD ctags exits with a usage error.
  for mode in 'Exuberant Ctags 5.8:ok' 'usage: ctags [-BFTaduwvx]:fail'; do
    observe "$head" "[$blocker]" >/dev/null
    fold | jq -e '.merge_blocking == 1'
    CTAGS_BANNER=${mode%:*} CTAGS_VERSION_MODE=${mode##*:} observe "$head" "[$minor]" | jq -e '.merged == 1'
    fold | jq -e '.merge_blocking == 0'
  done
  # Without timeout or gtimeout, no lookup can ever run.
  observe "$head" "[$blocker]" >/dev/null
  (
    command() { case "$*" in '-v timeout' | '-v gtimeout') return 1 ;; *) builtin command "$@" ;; esac; }
    export -f command
    observe "$head" "[$minor]" | jq -e '.merged == 1'
  )
  fold | jq -e '.merge_blocking == 0'
}

@test "a residual P3 dismissal cannot hide a residual P1 during a Ctags outage" {
  printf 'class Admin:\n    def run(self):\n        action()\n' > n.py
  local head minor blocker id
  head=$(commit_all nested)
  minor=$(finding n.py 3 '{"scope":"Admin.run","queue":"residual","severity":"P3"}')
  blocker=$(jq -c '.severity = "P1"' <<< "$minor")
  observe "$head" "[$minor]" | jq -e '.new == 1 and .pending == 1'
  id=$(ids)
  transition "$id" dismissed --head "$head" --reason 'minor only' >/dev/null
  CTAGS_EXTRACT_MODE=fail run -0 --separate-stderr observe "$head" "[$blocker]"
  jq -e --arg id "$id" '.new == 1 and .pending == 1 and .suppressed_dismissed == 0
    and .findings[0].status == "new" and .findings[0].finding_id != $id' <<< "$output"
  [[ "$stderr" != *"previously verified scope"* ]]
  [ "$(state_of "$id")" = dismissed ]
  "$RL" summary "$LEDGER_PR" | jq -e --arg pr "$LEDGER_PR" '.[$pr].merge_blocking == 1'
}

@test "equal and lower severity repeats can still replay the same dismissal" {
  seed_verified_site
  transition "$id" dismissed --head "$head" --reason 'verified P2' >/dev/null
  cp "$LEDGER_DIR/$LEDGER_PR.jsonl" "$BATS_TEST_TMPDIR/before"
  local repeat
  for repeat in "$scoped" "$(jq -c '.severity = "P3"' <<< "$scoped")"; do
    CTAGS_EXTRACT_MODE=fail observe "$head" "[$repeat]" |
      jq -e --arg id "$id" '.suppressed_dismissed == 1 and .pending == 0 and .findings[0].finding_id == $id'
  done
  cmp "$BATS_TEST_TMPDIR/before" "$LEDGER_DIR/$LEDGER_PR.jsonl"
}

@test "successful empty tags and uncertain Ctags identities cannot suppress a new finding" {
  seed_verified_site
  transition "$id" dismissed --head "$head" --reason 'prior site' >/dev/null
  echo other > unrelated
  local newer original kind input target mode
  newer=$(commit_all unrelated)
  original="$LEDGER_DIR/$LEDGER_PR.jsonl"
  local -a options
  for kind in empty head worktree line missing shortened repeated redacted other mixed noqueue nohash wronghash; do
    LEDGER_PR=$((LEDGER_PR + 1))
    # Each case starts from its own copy of the prior dismissal.
    jq -c --argjson pr "$LEDGER_PR" --arg kind "$kind" '
      if .type == "observation" then .pr = $pr
        | if $kind == "shortened" then .scope = "Admin"
          elif $kind == "repeated" then .occ = "1/2"
          elif $kind == "noqueue" then del(.report_only)
          elif $kind == "nohash" then del(.scope_content_sha256)
          elif $kind == "wronghash" then .scope_content_sha256 = ("0" * 64) else . end
      else . end' "$original" > "$LEDGER_DIR/$LEDGER_PR.jsonl"
    input="[$scoped]" target=$head mode=fail options=()
    case "$kind" in
      empty) mode=empty ;;
      head) target=$newer ;;
      worktree) git checkout -q --detach "$head"; options=(--step 8 --anchor-source worktree) ;;
      line) input="[$(finding n.py 4 '{"scope":"Admin.run"}')]" ;;
      missing) input="[$(finding n.py 3)]" ;;
      redacted) export RL_CORE_LIB="$BATS_TEST_TMPDIR/missing" ;;
      other) input="[$(finding n.py 3 '{"scope":"Admin"}')]" ;;
      mixed) input="[$scoped,$(finding n.py 3 '{"scope":"Admin","severity":"P1"}')]" ;;
    esac
    CTAGS_EXTRACT_MODE=$mode run -0 --separate-stderr observe "$target" "$input" "${options[@]}"
    unset RL_CORE_LIB
    jq -e '.new == 1 and .pending == 1 and .suppressed_dismissed == 0' <<< "$output"
    [[ "$stderr" != *"previously verified scope"* ]]
    [ "$(state_of "$id")" = dismissed ]
  done
}

@test "a competing verified scope at the same site rules out fallback" {
  seed_verified_site
  observe "$head" "[$(finding n.py 3 '{"scope":"Admin"}')]" | jq -e '.new == 1'
  local existing
  for existing in $(ids); do
    transition "$existing" dismissed --head "$head" --reason 'known site' >/dev/null
  done
  CTAGS_EXTRACT_MODE=fail observe "$head" "[$scoped]" |
    jq -e '.new == 1 and .pending == 1 and .suppressed_dismissed == 0'
}

@test "a replacement commit invalidates the same-head Ctags fallback" {
  seed_verified_site
  transition "$id" dismissed --head "$head" --reason 'prior site' >/dev/null
  printf 'class Other:\n    def run(self):\n        action()\n' > n.py
  git replace "$head" "$(commit_all other)"
  CTAGS_EXTRACT_MODE=fail observe "$head" "[$scoped]" |
    jq -e '.new == 1 and .pending == 1 and .suppressed_dismissed == 0'
}

@test "a removed Git replacement cannot carry a dismissal to different bytes during a Ctags outage" {
  local head replaced original scoped id kind
  printf 'class Other:\n    def run(self):\n        action()\n' > n.py
  head=$(commit_all original)
  printf 'class Admin:\n    def run(self):\n        action()\n' > n.py
  replaced=$(commit_all replacement)
  scoped=$(finding n.py 3 '{"scope":"Admin.run","severity":"P1"}')
  for kind in commit blob; do
    LEDGER_PR=$((LEDGER_PR + 1))
    original=$head
    if [ "$kind" = blob ]; then
      original=$(git rev-parse "$head:n.py")
      replaced=$(git rev-parse "$replaced:n.py")
    fi
    git replace "$original" "$replaced"
    observe "$head" "[$scoped]" | jq -e '.new == 1'
    fold | jq -e '.findings[0].obs | .scope_status == "verified" and .scope_content_sha256 == null'
    id=$(ids)
    transition "$id" dismissed --head "$head" --reason 'Admin only' >/dev/null
    git replace -d "$original"
    CTAGS_EXTRACT_MODE=fail observe "$head" "[$scoped]" |
      jq -e '.new == 1 and .pending == 1 and .suppressed_dismissed == 0'
    [ "$(state_of "$id")" = dismissed ]
    fold | jq -e '.merge_blocking == 1'
  done
}

@test "grouping and fresh scope checks retain the verified bytes and effective queue" {
  printf 'class Admin:\n    def run(self):\n        action()\n' > n.py
  local head advisory blocker scoped id digest
  head=$(commit_all nested)
  advisory=$(finding n.py 3 '{"queue":"report_only","severity":"P3"}')
  blocker=$(finding n.py 3 '{"severity":"P1"}')
  scoped=$(jq -c '.scope = "Admin.run"' <<< "$blocker")
  observe "$head" "[$advisory,$scoped]" | jq -e '.new == 1 and .pending == 1'
  id=$(ids)
  digest=$(bash -c '. "$1" && rl_sha256 < n.py' _ "$RL")
  fold | jq -e --arg digest "$digest" '.findings[0].obs | .report_only == false and .scope_content_sha256 == $digest'
  printf '# changed bytes\n' >> n.py
  head=$(commit_all changed)
  observe "$head" "[$blocker]" | jq -e '.merged == 1'
  CTAGS_EXTRACT_MODE=fail observe "$head" "[$scoped]" | jq -e '.merged == 1 and .new == 0'
  transition "$id" dismissed --head "$head" --reason 'checked again' >/dev/null
  CTAGS_EXTRACT_MODE=fail observe "$head" "[$scoped]" | jq -e '.suppressed_dismissed == 1 and .pending == 0'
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
