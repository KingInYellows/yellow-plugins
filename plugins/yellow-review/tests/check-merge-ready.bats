#!/usr/bin/env bats
# Tests for check-merge-ready (read-only merge-readiness gate)

bats_require_minimum_version 1.5.0

PLUGIN_DIR="$(cd "$(dirname "${BATS_TEST_DIRNAME}")" && pwd)"
SRC="${PLUGIN_DIR}/skills/pr-review-workflow/scripts/check-merge-ready"

# Each test runs a copy of the script beside stub siblings, so the thread,
# review and ledger results are driven by MR_* variables while the state
# query goes through the gh mock.
setup() {
  export PATH="${BATS_TEST_DIRNAME}/mocks:${PATH}"
  unset MOCK_GH_MR_BODY MOCK_GH_MR_FAIL MOCK_GH_MRA_BODY MOCK_GH_MRA_FAIL \
    MOCK_GH_MR_POLICY MOCK_GH_MR_POLICY_FAIL MOCK_GH_MR_FILES MOCK_GH_MR_EVENTS_FAIL \
    MOCK_GH_MR_ACTIVITY MOCK_GH_MR_ACTIVITY_FAIL MOCK_GH_MR_END_ACTIVITY
  ROOT="${BATS_TEST_TMPDIR}/plugin"
  mkdir -p "$ROOT/skills/pr-review-workflow/scripts" "$ROOT/lib"
  cp "$SRC" "$ROOT/skills/pr-review-workflow/scripts/check-merge-ready"
  cp "${PLUGIN_DIR}/lib/resolve-gh.sh" "$ROOT/lib/resolve-gh.sh"
  cp "${PLUGIN_DIR}/skills/pr-review-workflow/scripts/classify-risk" "$ROOT/skills/pr-review-workflow/scripts/classify-risk"
  SCRIPT="$ROOT/skills/pr-review-workflow/scripts/check-merge-ready"
  cat >"$ROOT/skills/pr-review-workflow/scripts/get-pr-comments" <<'STUB'
#!/bin/sh
printf '%s\n' "$*" >"${BATS_TEST_TMPDIR}/comments_args"
printf '%s\n' "${MR_THREADS:-[]}"
exit "${MR_THREADS_RC:-0}"
STUB
  cat >"$ROOT/skills/pr-review-workflow/scripts/get-pr-blockers" <<'STUB'
#!/bin/sh
_d='{"changesRequested":[],"reviewDecision":"APPROVED","conversationResolution":"enforced","resolutionLookupReason":null,"lookupFailed":false,"lookupReason":null}'
printf '%s\n' "${MR_BLOCKERS:-$_d}"
STUB
  cat >"$ROOT/lib/review-ledger.sh" <<'STUB'
#!/bin/sh
[ "${MR_LEDGER_FAIL:-0}" = 1 ] && { printf 'not a git repo\n' >&2; exit 1; }
: >"${BATS_TEST_TMPDIR}/ledger_called"
printf '%s\n' "${MR_LEDGER:-{\}}"
STUB
  chmod +x "$ROOT"/skills/pr-review-workflow/scripts/* "$ROOT/lib/review-ledger.sh"
  unset MR_THREADS MR_THREADS_RC MR_BLOCKERS MR_LEDGER MR_LEDGER_FAIL
  export MOCK_GH_MR_BODY MOCK_GH_MRA_BODY MOCK_GH_MR_FILES MOCK_GH_MR_POLICY MOCK_GH_MR_DEFAULT_OID MOCK_GH_MR_EVENTS MOCK_GH_MR_ACTIVITY
  MOCK_GH_MR_BODY=$(state_body)
  # Approval evidence: a docs-only PR (low) with no reviews, and the risk
  # policy served only for the default branch's tip.
  MOCK_GH_MR_DEFAULT_OID=$DEFAULT_OID
  MOCK_GH_MR_POLICY=$TEST_POLICY
  with_files docs/a.md
  # A checkout of test/repo, so the ledger is read for it.
  CHECKOUT="${BATS_TEST_TMPDIR}/checkout"
  git init -q "$CHECKOUT"
  git -C "$CHECKOUT" remote add origin git@github.com:Test/repo.git
  LEDGER_DIR="$CHECKOUT/.git/yellow-review/findings"
  cd "$CHECKOUT"
}

HEAD_SHA=1111111111111111111111111111111111111111
OLD_SHA=2222222222222222222222222222222222222222
DEFAULT_OID=3333333333333333333333333333333333333333
TEST_POLICY='{"version":1,"default_tier":"medium","rules":[{"tier":"high","why":"hooks","paths":["plugins/*/hooks/*"]},{"tier":"low","why":"docs","paths":["docs/*"]}]}'

# rv <state> <login> <User|Bot> <commit>: one review node.
rv() {
  jq -nc --arg s "$1" --arg l "$2" --arg t "$3" --arg c "$4" \
    '{state:$s, author:{__typename:$t, login:$l}, commit:{oid:$c}}'
}

# with_files <path>...: the PR's file list (ADDED lines each, default 1), and an approval response whose
# changedFiles matches it (reviews from REVIEWS, default none). LABELS holds
# the REST label events, and the head was pushed at PUSH_AT.
with_files() {
  MOCK_GH_MR_FILES=$(printf '%s\n' "$@" | jq -R . \
    | jq -sc --argjson a "${ADDED:-1}" 'map({filename: ., additions: $a, deletions: 0})')
  MOCK_GH_MR_EVENTS=${LABELS:-[]}
  MOCK_GH_MR_ACTIVITY="[$(act "${PUSH_AT:-2026-11-02T10:01:00Z}" "$HEAD_SHA")]"
  MOCK_GH_MRA_BODY=$(approval_body "${REVIEWS:-[]}" "$#")
}

# act <timestamp> <after> [type]: one branch activity entry.
act() {
  jq -nc --arg t "$1" --arg a "$2" --arg k "${3:-push}" \
    '{id:10, timestamp:$t, after:$a, activity_type:$k, ref:"refs/heads/feature"}'
}

# approval_body <reviews-json> <changedFiles> [head]
approval_body() {
  jq -nc --arg h "${3:-$HEAD_SHA}" --arg d "$DEFAULT_OID" --argjson r "$1" --argjson n "$2" \
    '{data:{repository:{defaultBranchRef:{target:{oid:$d}},
      pullRequest:{headRefOid:$h, changedFiles:$n, reviews:{pageInfo:{hasPreviousPage:false}, nodes:$r},
        headRefName:"feature", headRepository:{nameWithOwner:"test/repo"},
        labels:{nodes:[{name:"merge-approved"}]}}}}}'
}

# lb <login> <User|Bot> <createdAt> [label] [app-slug]: one REST labeled
# event; an app slug sets performed_via_github_app.
lb() {
  jq -nc --arg l "$1" --arg t "$2" --arg c "$3" --arg n "${4:-merge-approved}" --arg app "${5:-}" \
    '{event:"labeled", created_at:$c, label:{name:$n}, actor:{type:$t, login:$l},
      performed_via_github_app:(if $app == "" then null else {slug:$app} end)}'
}

# config <frontmatter lines>: an untracked yellow-plugins.local.md.
config() {
  { printf -- '---\n'; printf '%s\n' "$@"; printf -- '---\n'; } >"$CHECKOUT/yellow-plugins.local.md"
}

# with_ledger_files: give PR 7 a ledger record so the summary is consulted.
with_ledger_files() {
  mkdir -p "$LEDGER_DIR"
  : >"$LEDGER_DIR/7.jsonl"
}

# state_body [key=json ...]: a green, open, mergeable PR with overrides
# applied to its pullRequest object (rollup=<json> replaces the rollup).
state_body() {
  _pr='{"state":"OPEN","isDraft":false,"mergeable":"MERGEABLE","mergeStateStatus":"CLEAN","headRefOid":"1111111111111111111111111111111111111111","labels":{"nodes":[]}}'
  _roll='{"state":"SUCCESS","contexts":{"pageInfo":{"hasNextPage":false},"nodes":[{"__typename":"CheckRun","name":"lint","status":"COMPLETED","conclusion":"SUCCESS"},{"__typename":"CheckRun","name":"claude","status":"COMPLETED","conclusion":"SKIPPED"}]}}'
  for _kv in "$@"; do
    _k=${_kv%%=*}; _v=${_kv#*=}
    if [ "$_k" = rollup ]; then _roll=$_v; else _pr=$(printf '%s' "$_pr" | jq -c --arg k "$_k" --argjson v "$_v" '.[$k] = $v'); fi
  done
  jq -nc --argjson p "$_pr" --argjson r "$_roll" '{data:{repository:{pullRequest:($p + {commits:{nodes:[{commit:{oid:"1111111111111111111111111111111111111111",statusCheckRollup:$r}}]}})}}}'
}

@test "rejects bad arguments with exit 2" {
  run "$SCRIPT"
  [ "$status" -eq 2 ]
  for bad in noslash a/b/c /repo owner/ 'own er/repo'; do
    run "$SCRIPT" "$bad" 7
    [ "$status" -eq 2 ]
  done
  for bad in abc 07 0 ''; do
    run "$SCRIPT" test/repo "$bad"
    [ "$status" -eq 2 ]
  done
}

@test "a green, resolved, approved PR is ready with exit 0" {
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 0 ]
  [ "$(jq -r .verdict <<<"$output")" = ready ]
  [ "$(jq -c .blockers <<<"$output")" = '[]' ]
  [ "$(jq -r .head <<<"$output")" = "$HEAD_SHA" ]
  [ "$(jq -r .ci.state <<<"$output")" = SUCCESS ]
  [ "$(jq -c .threads <<<"$output")" = '{"unresolved":0,"outdated":0}' ]
}

@test "threads are fetched with outdated ones included" {
  run --separate-stderr "$SCRIPT" test/repo 7
  grep -q -- '--include-outdated test/repo 7' "${BATS_TEST_TMPDIR}/comments_args"
}

@test "an unresolved outdated thread blocks with exit 1" {
  export MR_THREADS='[{"threadId":"T1","isOutdated":true},{"threadId":"T2","isOutdated":false}]'
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -c .threads <<<"$output")" = '{"unresolved":2,"outdated":1}' ]
  [ "$(jq -c .blockers <<<"$output")" = '["unresolved_threads"]' ]
}

@test "unresolved threads block even when resolution is not enforced" {
  export MR_THREADS='[{"threadId":"T1","isOutdated":true}]'
  export MR_BLOCKERS='{"changesRequested":[],"reviewDecision":null,"conversationResolution":"not_enforced","lookupFailed":false}'
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -r .conversationResolution <<<"$output")" = not_enforced ]
}

@test "a truncated thread list is unknown, not ready" {
  export MR_THREADS='[]' MR_THREADS_RC=3
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  [ "$(jq -r .verdict <<<"$output")" = unknown ]
  [ "$(jq -c .unknowns <<<"$output")" = '["threads"]' ]
  [ "$(jq -r .threads <<<"$output")" = null ]
}

@test "CHANGES_REQUESTED reviewers block" {
  export MR_BLOCKERS='{"changesRequested":[{"login":"alice","reviewId":"R1"}],"reviewDecision":"CHANGES_REQUESTED","conversationResolution":"enforced","lookupFailed":false}'
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -c .changesRequested <<<"$output")" = '["alice"]' ]
  [ "$(jq -c .blockers <<<"$output")" = '["changes_requested"]' ]
}

@test "a required review that is missing blocks" {
  export MR_BLOCKERS='{"changesRequested":[],"reviewDecision":"REVIEW_REQUIRED","conversationResolution":"enforced","lookupFailed":false}'
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -c .blockers <<<"$output")" = '["review_required"]' ]
}

@test "a failed review lookup is unknown, never no blockers" {
  export MR_BLOCKERS='{"changesRequested":null,"reviewDecision":null,"conversationResolution":"unknown","lookupFailed":true,"lookupReason":"rate_limited"}'
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  [ "$(jq -c .unknowns <<<"$output")" = '["reviews"]' ]
  [ "$(jq -r .changesRequested <<<"$output")" = null ]
  [[ "$stderr" == *"rate_limited"* ]]
}

@test "failing CI blocks and names the failing checks" {
  MOCK_GH_MR_BODY=$(state_body 'rollup={"state":"FAILURE","contexts":{"pageInfo":{"hasNextPage":false},"nodes":[{"__typename":"CheckRun","name":"Unit Tests","status":"COMPLETED","conclusion":"FAILURE"},{"__typename":"StatusContext","context":"ci/legacy","state":"ERROR"},{"__typename":"CheckRun","name":"lint","status":"COMPLETED","conclusion":"SUCCESS"}]}}')
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -c .ci.failing <<<"$output")" = '["Unit Tests","ci/legacy"]' ]
  [ "$(jq -c .blockers <<<"$output")" = '["ci_failing"]' ]
}

@test "running CI blocks as pending" {
  MOCK_GH_MR_BODY=$(state_body 'rollup={"state":"PENDING","contexts":{"pageInfo":{"hasNextPage":true},"nodes":[{"__typename":"CheckRun","name":"Shell Tests","status":"IN_PROGRESS","conclusion":null}]}}')
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -c .ci.pending <<<"$output")" = '["Shell Tests"]' ]
  [ "$(jq -r .ci.truncated <<<"$output")" = true ]
  [ "$(jq -c .blockers <<<"$output")" = '["ci_pending"]' ]
}

@test "a head with no checks reads NONE and does not block" {
  MOCK_GH_MR_BODY=$(state_body 'rollup=null')
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 0 ]
  [ "$(jq -r .ci.state <<<"$output")" = NONE ]
}

@test "draft, conflicting and closed PRs block" {
  MOCK_GH_MR_BODY=$(state_body 'isDraft=true' 'mergeable="CONFLICTING"' 'state="CLOSED"')
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -c .blockers <<<"$output")" = '["not_open","draft","conflicts"]' ]
}

@test "mergeability still being computed is unknown" {
  MOCK_GH_MR_BODY=$(state_body 'mergeable="UNKNOWN"')
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  [ "$(jq -c .unknowns <<<"$output")" = '["mergeable"]' ]
}

@test "a BLOCKED merge state with no visible cause is unknown, not ready" {
  # A required check that never reported leaves the rollup null or SUCCESS
  # while GitHub still blocks the merge.
  MOCK_GH_MR_BODY=$(state_body 'mergeStateStatus="BLOCKED"' 'rollup=null')
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  [ "$(jq -c .unknowns <<<"$output")" = '["merge_state"]' ]
}

@test "a branch that must be updated first (BEHIND) is unknown, not ready" {
  MOCK_GH_MR_BODY=$(state_body 'mergeStateStatus="BEHIND"')
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  [ "$(jq -c .unknowns <<<"$output")" = '["merge_state"]' ]
}

@test "CLAUDE-345: the report no longer carries a graphite-queue field" {
  MOCK_GH_MR_BODY=$(state_body 'labels={"nodes":[{"name":"bug"},{"name":"graphite-queue"}]}')
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 0 ]
  [ "$(jq -r 'has("queued")' <<<"$output")" = false ]
}

@test "a failed state lookup leaves PR state and CI unknown" {
  export MOCK_GH_MR_FAIL=1
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  [ "$(jq -c .unknowns <<<"$output")" = '["pr_state","ci"]' ]
  [[ "$stderr" == *"state lookup failed"* ]]
}

@test "a null pullRequest is a failed state lookup" {
  MOCK_GH_MR_BODY='{"data":{"repository":{"pullRequest":null}}}'
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  [ "$(jq -r .state <<<"$output")" = null ]
}

@test "a blocker wins over unknowns" {
  export MOCK_GH_MR_FAIL=1 MR_THREADS='[{"threadId":"T1","isOutdated":false}]'
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -r .verdict <<<"$output")" = blocked ]
}

@test "pending P0-P2 ledger findings block" {
  with_ledger_files
  export MR_LEDGER='{"7":{"pending":3,"attention":0,"merge_blocking":2}}'
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -c .ledger <<<"$output")" = '{"status":"read","mergeBlocking":2,"skipped":0}' ]
  [ "$(jq -c .blockers <<<"$output")" = '["ledger_findings"]' ]
}

@test "CLAUDE-190: a ledger with skipped records is partial and unknown, not ready" {
  with_ledger_files
  export MR_LEDGER='{"7":{"pending":0,"attention":0,"merge_blocking":0,"skipped":1}}'
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  [ "$(jq -c .ledger <<<"$output")" = '{"status":"partial","mergeBlocking":0,"skipped":1}' ]
  [ "$(jq -c .unknowns <<<"$output")" = '["ledger"]' ]
  [ "$(jq -r .verdict <<<"$output")" = unknown ]
  [[ "$stderr" == *"1 unreadable records"* ]]
}

@test "CLAUDE-190: skipped records do not hide the read findings' blocker" {
  with_ledger_files
  export MR_LEDGER='{"7":{"pending":2,"attention":0,"merge_blocking":1,"skipped":2}}'
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -c .blockers <<<"$output")" = '["ledger_findings"]' ]
  [ "$(jq -c .unknowns <<<"$output")" = '["ledger"]' ]
}

@test "a PR with no ledger files is none, and the library is not called" {
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 0 ]
  [ "$(jq -r .ledger.status <<<"$output")" = none ]
  [ ! -e "${BATS_TEST_TMPDIR}/ledger_called" ]
  [ ! -d "$LEDGER_DIR" ]
}

@test "CLAUDE-423: a retained boundary still requires evidence after losing log and cache" {
  # Exercise summary itself, including its distinction between a creation
  # timestamp and retained history.
  cp "$PLUGIN_DIR"/lib/{review-ledger.sh,sibling-plugin.sh,review-ledger-vocab.json} "$ROOT/lib/"
  mkdir -p "$LEDGER_DIR"
  printf 'after 2026-06-01T00:00:00Z 3\n' >"$LEDGER_DIR/7.fresh"
  run --separate-stderr -3 "$SCRIPT" test/repo 7
  jq -e '.verdict == "unknown" and .ledger.status == "unavailable" and .unknowns == ["ledger"]' <<<"$output"
  [[ "$stderr" == *'retained history missing'* ]]

  local marker
  for marker in '' 'aft' 'after' '1710000000\nextra' '1710000000'; do
    printf '%b' "$marker" >"$LEDGER_DIR/7.fresh"
    run --separate-stderr -3 "$SCRIPT" test/repo 7
    jq -e '.verdict == "unknown" and .ledger.status == "unavailable" and .unknowns == ["ledger"]' <<<"$output"
  done

  printf '1710000000\n' >"$LEDGER_DIR/7.fresh"
  run --separate-stderr -0 "$SCRIPT" test/repo 7
  jq -e '.verdict == "ready" and .ledger.status == "none"' <<<"$output"
}

@test "CLAUDE-423: restore of a review marker needs a clean cache for readiness without a log" {
  cp "$PLUGIN_DIR"/lib/{review-ledger.sh,sibling-plugin.sh,review-ledger-vocab.json} "$ROOT/lib/"
  mkdir -p "$LEDGER_DIR"
  printf '%040d 1710000000\n' 1 >"$LEDGER_DIR/7.reviewed"
  run --separate-stderr -3 "$SCRIPT" test/repo 7
  jq -e '.verdict == "unknown" and .ledger.status == "unavailable"' <<<"$output"
  printf '1710000000\n' >"$LEDGER_DIR/7.fresh"
  run --separate-stderr -3 "$SCRIPT" test/repo 7
  jq -e '.verdict == "unknown" and .ledger.status == "unavailable"' <<<"$output"
  printf '0 0 0\n' >"$LEDGER_DIR/7.pending"
  run --separate-stderr -0 "$SCRIPT" test/repo 7
  jq -e '.verdict == "ready" and .ledger.status == "read"' <<<"$output"
}

@test "CLAUDE-423: a clean cache cannot certify a malformed review marker" {
  cp "$PLUGIN_DIR"/lib/{review-ledger.sh,sibling-plugin.sh,review-ledger-vocab.json} "$ROOT/lib/"
  mkdir -p "$LEDGER_DIR"
  printf '0 0 0\n' >"$LEDGER_DIR/7.pending"
  local head marker
  head=$(printf '%040d' 1)
  for marker in "$head 1710000000" "broken 1710000000\n" "$head damaged\n" \
    "$head 1710000000 2026-10-20T19:34:32Z\n"; do
    printf '%b' "$marker" >"$LEDGER_DIR/7.reviewed"
    run --separate-stderr -3 "$SCRIPT" test/repo 7
    jq -e '.verdict == "unknown" and .ledger.status == "unavailable"' <<<"$output"
  done
}

@test "CLAUDE-423: an isolated receipt guard prevents a ready verdict for its PR" {
  cp "$PLUGIN_DIR"/lib/{review-ledger.sh,sibling-plugin.sh,review-ledger-vocab.json} "$ROOT/lib/"
  mkdir -p "$LEDGER_DIR"
  : >"$LEDGER_DIR/7.blocked"
  run --separate-stderr -3 "$SCRIPT" test/repo 7
  jq -e '.verdict == "unknown" and .ledger.status == "unavailable" and .unknowns == ["ledger"]' <<<"$output"
  mv "$LEDGER_DIR/7.blocked" "$LEDGER_DIR/77.blocked"
  run --separate-stderr -0 "$SCRIPT" test/repo 7
  jq -e '.verdict == "ready" and .ledger.status == "none"' <<<"$output"
}

@test "CLAUDE-423: an uncommitted stage alone prevents a ready verdict" {
  cp "$PLUGIN_DIR"/lib/{review-ledger.sh,sibling-plugin.sh,review-ledger-vocab.json} "$ROOT/lib/"
  local archive="${LEDGER_DIR%/*}/findings-yield"
  mkdir -p "$LEDGER_DIR" "$archive"
  printf '1710000000\n' >"$LEDGER_DIR/7.fresh"
  printf '{}\n' >"$archive/7-20261020T193432Z.json.pending"
  run --separate-stderr -3 "$SCRIPT" test/repo 7
  jq -e '.verdict == "unknown" and .ledger.status == "unavailable"' <<<"$output"
  rm "$LEDGER_DIR/7.fresh"
  run --separate-stderr -3 "$SCRIPT" test/repo 7
  jq -e '.verdict == "unknown" and .ledger.status == "unavailable"' <<<"$output"
  mv "$archive/7-20261020T193432Z.json.pending" "$archive/77-20261020T193432Z.json.pending"
  run --separate-stderr -0 "$SCRIPT" test/repo 7
  jq -e '.verdict == "ready" and .ledger.status == "none"' <<<"$output"
}

@test "CLAUDE-423: a directory or dangling link cannot masquerade as an absent ledger" {
  cp "$PLUGIN_DIR"/lib/{review-ledger.sh,sibling-plugin.sh,review-ledger-vocab.json} "$ROOT/lib/"
  mkdir -p "$LEDGER_DIR"
  local path
  for path in "$LEDGER_DIR/7".{fresh,exported,jsonl,pending,reviewed}; do
    mkdir "$path"
    run --separate-stderr -3 "$SCRIPT" test/repo 7
    jq -e '.verdict == "unknown" and .ledger.status == "unavailable" and .unknowns == ["ledger"]' <<<"$output"
    run --separate-stderr -0 "$ROOT/lib/review-ledger.sh" summary --all
    jq -e '. == {"7": null}' <<<"$output"
    rmdir "$path"
    ln -s missing "$path"
    run --separate-stderr -3 "$SCRIPT" test/repo 7
    jq -e '.verdict == "unknown" and .ledger.status == "unavailable" and .unknowns == ["ledger"]' <<<"$output"
    run --separate-stderr -0 "$ROOT/lib/review-ledger.sh" summary --all
    jq -e '. == {"7": null}' <<<"$output"
    [ -L "$path" ]
    rm "$path"
  done
}

@test "CLAUDE-423: an export receipt with no log or cache cannot grant readiness" {
  cp "$PLUGIN_DIR"/lib/{review-ledger.sh,sibling-plugin.sh,review-ledger-vocab.json} "$ROOT/lib/"
  mkdir -p "$LEDGER_DIR"
  printf '2026-06-01T00:00:00Z\n' >"$LEDGER_DIR/7.exported"
  run --separate-stderr -3 "$SCRIPT" test/repo 7
  jq -e '.verdict == "unknown" and .ledger.status == "unavailable" and .unknowns == ["ledger"]' <<<"$output"

  # A partial restore can leave a file without a complete prune record.
  local bad state
  for bad in '' '1710000000' 'CLOSED' 'OPEN 1710000000' 'MERGED bad' 'CLOSED 1 extra' $'CLOSED 1\nextra'; do
    printf '%s\n' "$bad" >"$LEDGER_DIR/7.closed"
    run --separate-stderr -3 "$SCRIPT" test/repo 7
    jq -e '.verdict == "unknown" and .ledger.status == "unavailable"' <<<"$output"
  done
  printf 'CLOSED 1710000000' >"$LEDGER_DIR/7.closed"
  run --separate-stderr -3 "$SCRIPT" test/repo 7

  # Only a complete record from prune retires the boundary.
  for state in CLOSED MERGED; do
    printf '%s 1710000000\n' "$state" >"$LEDGER_DIR/7.closed"
    run --separate-stderr -0 "$SCRIPT" test/repo 7
    jq -e '.verdict == "ready" and .ledger.status == "none"' <<<"$output"
  done
}

@test "an unreadable ledger is unknown, not ready" {
  with_ledger_files
  export MR_LEDGER_FAIL=1
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  [ "$(jq -r .ledger.status <<<"$output")" = unavailable ]
  [ "$(jq -c .unknowns <<<"$output")" = '["ledger"]' ]
}

@test "a checkout of another repository does not read its ledger" {
  with_ledger_files
  export MR_LEDGER='{"7":{"pending":3,"attention":0,"merge_blocking":2}}'
  run --separate-stderr "$SCRIPT" other/repo 7
  [ "$status" -eq 0 ]
  [ "$(jq -r .ledger.status <<<"$output")" = other_repo ]
  [ ! -e "${BATS_TEST_TMPDIR}/ledger_called" ]
}

@test "outside a git checkout the ledger is none" {
  mkdir -p "${BATS_TEST_TMPDIR}/plain"
  cd "${BATS_TEST_TMPDIR}/plain"
  GIT_CEILING_DIRECTORIES="${BATS_TEST_TMPDIR}" run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 0 ]
  [ "$(jq -r .ledger.status <<<"$output")" = none ]
}

@test "a missing temp directory still prints the full report shape" {
  TMPDIR="${BATS_TEST_TMPDIR}/nonexistent" run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  [ "$(jq -r .verdict <<<"$output")" = unknown ]
  [ "$(jq -r 'has("ci") and has("ledger") and has("mergeable")' <<<"$output")" = true ]
}

@test "makes no write calls to GitHub" {
  run --separate-stderr "$SCRIPT" test/repo 7
  ! grep -qiE 'mutation|-X (POST|PATCH|PUT|DELETE)|--method' "${BATS_TEST_TMPDIR}/mock_gh_any_call"
}

# --- CLAUDE-234: approval by risk ---

@test "CLAUDE-234: a low-tier PR needs no human and stays ready under enforce" {
  config 'review_approval_gate: enforce'
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 0 ]
  [ "$(jq -c '.approval | {mode, tier, policy, required, missing}' <<<"$output")" = '{"mode":"enforce","tier":"low","policy":"default_branch","required":0,"missing":[]}' ]
  [ "$(jq -c .approval.extras <<<"$output")" = '{"crossLineage":null,"freshReview":null}' ]
}

@test "CLAUDE-234: advisory lists a missing approval without changing the verdict" {
  with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 0 ]
  [ "$(jq -r .verdict <<<"$output")" = ready ]
  [ "$(jq -c '.approval | {mode, tier, required, missing}' <<<"$output")" = '{"mode":"advisory","tier":"medium","required":1,"missing":["approval_required"]}' ]
  [ "$(jq -r .approval.humanApproval <<<"$output")" = null ]
}

@test "CLAUDE-234: enforce blocks a medium PR with no human approval" {
  config 'review_approval_gate: enforce'
  with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -c .blockers <<<"$output")" = '["approval_required"]' ]
}

@test "CLAUDE-234: a listed human's approval on the head SHA readies a medium PR" {
  config 'review_approval_gate: enforce'
  REVIEWS="[$(rv APPROVED Test User "$HEAD_SHA")]" with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 0 ]
  [ "$(jq -c .approval.humanApproval <<<"$output")" = "{\"login\":\"Test\",\"commit\":\"$HEAD_SHA\",\"via\":\"review\"}" ]
  [ "$(jq -c .approval.missing <<<"$output")" = '[]' ]
}

@test "CLAUDE-234: a later request for changes withdraws an approver's approval" {
  config 'review_approval_gate: enforce' 'review_approval_humans: [alice]'
  REVIEWS="[$(rv APPROVED alice User "$HEAD_SHA"),$(rv CHANGES_REQUESTED alice User "$HEAD_SHA")]" with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -r .approval.humanApproval <<<"$output")" = null ]
  REVIEWS="[$(rv APPROVED alice User "$HEAD_SHA"),$(rv DISMISSED alice User "$HEAD_SHA")]" with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -r .approval.humanApproval <<<"$output")" = null ]
  REVIEWS="[$(rv CHANGES_REQUESTED alice User "$HEAD_SHA"),$(rv COMMENTED alice User "$HEAD_SHA"),$(rv APPROVED alice User "$HEAD_SHA")]" with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 0 ]
  [ "$(jq -r .approval.humanApproval.login <<<"$output")" = alice ]
}

@test "CLAUDE-345: the owner adding merge-approved by hand after the head arrived approves" {
  config 'review_approval_gate: enforce'
  LABELS="[$(lb Test User 2026-11-02T10:05:00Z)]" with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 0 ]
  [ "$(jq -c .approval.humanApproval <<<"$output")" = "{\"login\":\"Test\",\"commit\":\"$HEAD_SHA\",\"via\":\"label\",\"at\":\"2026-11-02T10:05:00Z\"}" ]
  [ "$(jq -c .approval.missing <<<"$output")" = '[]' ]
}

@test "CLAUDE-234: a push time with a timezone offset is compared in UTC" {
  config 'review_approval_gate: enforce'
  # 19:00+09:00 is 10:00Z, before the 10:05Z label.
  PUSH_AT=2026-11-02T19:00:00+09:00 LABELS="[$(lb Test User 2026-11-02T10:05:00Z)]" with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 0 ]
  [ "$(jq -r .approval.humanApproval.via <<<"$output")" = label ]
  # 03:10-08:00 is 11:10Z, after the label.
  PUSH_AT=2026-11-02T03:10:00-08:00 \
    LABELS="[$(lb Test User 2026-11-02T10:05:00Z)]" with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -c .blockers <<<"$output")" = '["approval_stale"]' ]
}

@test "CLAUDE-363: a label in the push's second is stale whatever the fractions" {
  config 'review_approval_gate: enforce'
  for at in 2026-11-02T10:05:00.200Z 2026-11-02T10:05:00.900Z; do
    PUSH_AT=2026-11-02T10:05:00.700Z \
      LABELS="[$(lb Test User "$at")]" with_files src/a.js
    run --separate-stderr "$SCRIPT" test/repo 7
    [ "$status" -eq 1 ]
    [ "$(jq -c .blockers <<<"$output")" = '["approval_stale"]' ]
  done
}

@test "CLAUDE-234: a label added before the head's push is stale" {
  config 'review_approval_gate: enforce'
  PUSH_AT=2026-11-02T11:00:00Z \
    LABELS="[$(lb Test User 2026-11-02T10:05:00Z)]" with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -c .blockers <<<"$output")" = '["approval_stale"]' ]
  [ "$(jq -r .approval.humanApproval <<<"$output")" = null ]
}

@test "CLAUDE-234: other labels, bots and unlisted accounts never approve by label" {
  config 'review_approval_gate: enforce'
  LABELS="[$(lb Test User 2026-11-02T10:05:00Z other),$(lb Test User 2026-11-02T10:05:00Z graphite-queue),$(lb Test Bot 2026-11-02T10:05:00Z),$(lb 'test[bot]' User 2026-11-02T10:05:00Z),$(lb mallory User 2026-11-02T10:05:00Z)]" with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -c .blockers <<<"$output")" = '["approval_required"]' ]
}

@test "CLAUDE-363: a label with no push of the head on record is unknown, not approval" {
  config 'review_approval_gate: enforce'
  LABELS="[$(lb Test User 2026-11-02T10:05:00Z)]" with_files src/a.js
  # Nothing recorded, no time, an impossible time, not a list.
  for activity in '[]' "[{\"after\":\"$HEAD_SHA\"}]" "[$(act 2026-99-02T10:01:00Z "$HEAD_SHA")]" '{}'; do
    MOCK_GH_MR_ACTIVITY=$activity
    run --separate-stderr "$SCRIPT" test/repo 7
    [ "$status" -eq 3 ]
    [ "$(jq -c .approval.missing <<<"$output")" = '["head_time_unknown"]' ]
    [ "$(jq -c .unknowns <<<"$output")" = '["approval"]' ]
    [ "$(jq -r .approval.humanApproval <<<"$output")" = null ]
  done
  MOCK_GH_MR_ACTIVITY_FAIL=1 run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  [ "$(jq -c .approval.missing <<<"$output")" = '["head_time_unknown"]' ]
  [[ "$stderr" == *"branch activity lookup failed"*"HTTP 404"* ]]
}

@test "CLAUDE-234: the files API line counts reach the size rule, so a large low-path change is medium" {
  config 'review_approval_gate: enforce'
  ADDED=1000 with_files docs/a.md
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -r .approval.tier <<<"$output")" = medium ]
  [ "$(jq -c .blockers <<<"$output")" = '["approval_required"]' ]
}

@test "CLAUDE-234: a file without line counts makes a low-path change medium" {
  config 'review_approval_gate: enforce'
  with_files docs/a.md
  MOCK_GH_MR_FILES='[{"filename":"docs/a.md"}]'
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$(jq -r .approval.tier <<<"$output")" = medium ]
}

@test "CLAUDE-363: the activity is read from the PR's head repository and encoded branch" {
  config 'review_approval_gate: enforce'
  LABELS="[$(lb Test User 2026-11-02T10:05:00Z)]" with_files src/a.js
  body=$MOCK_GH_MRA_BODY
  MOCK_GH_MRA_BODY=$(jq -c '.data.repository.pullRequest |= (.headRepository.nameWithOwner = "forker/re.po" | .headRefName = "fix/a&b#1")' <<<"$body")
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  [ "$(jq -c .approval.missing <<<"$output")" = '["head_time_unknown"]' ]
  MOCK_GH_MR_ACTIVITY=$(jq -c '.[0].ref = "refs/heads/fix/a&b#1"' <<<"$MOCK_GH_MR_ACTIVITY")
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 0 ]
  [[ "$(cat "$BATS_TEST_TMPDIR/mock_gh_activity_args")" == *'repos/forker/re.po/activity?per_page=1&ref=refs%2Fheads%2Ffix%2Fa%26b%231'* ]]
  # A deleted fork, and a name that is not owner/repo.
  for edit in '.headRepository = null' '.headRepository.nameWithOwner = "a/b/../c"' '.headRefName = null'; do
    MOCK_GH_MRA_BODY=$(jq -c ".data.repository.pullRequest |= ($edit)" <<<"$body")
    run --separate-stderr "$SCRIPT" test/repo 7
    [ "$status" -eq 3 ]
    [ "$(jq -c .approval.missing <<<"$output")" = '["head_time_unknown"]' ]
  done
}

@test "CLAUDE-234: removing the label revokes its approval" {
  config 'review_approval_gate: enforce'
  LABELS="[$(lb Test User 2026-11-02T10:05:00Z)]" with_files src/a.js
  MOCK_GH_MRA_BODY=$(jq -c '.data.repository.pullRequest.labels.nodes = []' <<<"$MOCK_GH_MRA_BODY")
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -c .blockers <<<"$output")" = '["approval_required"]' ]
}

@test "CLAUDE-234: an unlisted account re-adding the label after the owner does not approve" {
  config 'review_approval_gate: enforce'
  LABELS="[$(lb Test User 2026-11-02T10:05:00Z),$(lb mallory User 2026-11-02T10:20:00Z)]" with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -r .verdict <<<"$output")" = blocked ]
  [ "$(jq -r .approval.humanApproval <<<"$output")" = null ]
}

@test "CLAUDE-234: more than 100 reviews with no on-head approval read is unknown, not missing" {
  config 'review_approval_gate: enforce'
  with_files src/a.js
  MOCK_GH_MRA_BODY=$(jq -c '.data.repository.pullRequest.reviews.pageInfo.hasPreviousPage = true' <<<"$MOCK_GH_MRA_BODY")
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  [ "$(jq -c .approval.missing <<<"$output")" = '["reviews_unknown"]' ]
}

@test "CLAUDE-234: an on-head approval within the last 100 reviews still counts when older ones exist" {
  config 'review_approval_gate: enforce'
  REVIEWS="[$(rv APPROVED Test User "$HEAD_SHA")]" with_files src/a.js
  MOCK_GH_MRA_BODY=$(jq -c '.data.repository.pullRequest.reviews.pageInfo.hasPreviousPage = true' <<<"$MOCK_GH_MRA_BODY")
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 0 ]
  [ "$(jq -c .approval.missing <<<"$output")" = '[]' ]
}

@test "CLAUDE-234: a head that moves before the check ends leaves the approval unknown" {
  config 'review_approval_gate: enforce'
  LABELS="[$(lb Test User 2026-11-02T10:05:00Z)]" with_files src/a.js
  MOCK_GH_MRH_OID=$OLD_SHA run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  [ "$(jq -r .approval.tier <<<"$output")" = unknown ]
  [ "$(jq -r .approval.humanApproval <<<"$output")" = null ]
}

@test "CLAUDE-234: a User account named like the cross-lineage bot does not count" {
  config 'review_approval_gate: enforce'
  REVIEWS="[$(rv APPROVED Test User "$HEAD_SHA"),$(rv COMMENTED chatgpt-codex-connector User "$HEAD_SHA")]" with_files plugins/x/hooks/h.sh
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$(jq -r .approval.tier <<<"$output")" = high ]
  [ "$(jq -r .approval.extras.crossLineage <<<"$output")" = false ]
}

@test "CLAUDE-234: an approval on an older commit is stale" {
  config 'review_approval_gate: enforce'
  REVIEWS="[$(rv APPROVED test User "$OLD_SHA"),$(rv COMMENTED test User "$HEAD_SHA")]" with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -c .blockers <<<"$output")" = '["approval_stale"]' ]
  [ "$(jq -r .approval.humanApproval <<<"$output")" = null ]
}

@test "CLAUDE-234: a bot's or an unlisted account's approval never counts" {
  config 'review_approval_gate: enforce'
  REVIEWS="[$(rv APPROVED test Bot "$HEAD_SHA"),$(rv APPROVED 'test[bot]' User "$HEAD_SHA"),$(rv APPROVED mallory User "$HEAD_SHA")]" with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -c .blockers <<<"$output")" = '["approval_required"]' ]
}

@test "CLAUDE-234: review_approval_humans replaces the owner default" {
  config 'review_approval_gate: enforce' 'review_approval_humans: [alice, "bob"]'
  REVIEWS="[$(rv APPROVED bob User "$HEAD_SHA")]" with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 0 ]
  [ "$(jq -r .approval.humanApproval.login <<<"$output")" = bob ]
  REVIEWS="[$(rv APPROVED test User "$HEAD_SHA")]" with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
}

@test "CLAUDE-234: an unindented block list with blank and comment lines keeps every approver" {
  config 'review_approval_gate: enforce' 'review_approval_humans:' '- alice' '' '# second approver' '  - bob' 'review_cross_lineage_bots: [x]'
  for who in alice bob; do
    REVIEWS="[$(rv APPROVED "$who" User "$HEAD_SHA")]" with_files src/a.js
    run --separate-stderr "$SCRIPT" test/repo 7
    [ "$status" -eq 0 ]
    [ "$(jq -r .approval.humanApproval.login <<<"$output")" = "$who" ]
  done
  REVIEWS="[$(rv APPROVED test User "$HEAD_SHA")]" with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
}

@test "CLAUDE-234: high with approval and a cross-lineage review on head: fresh review is unknown" {
  REVIEWS="[$(rv APPROVED test User "$HEAD_SHA"),$(rv COMMENTED chatgpt-codex-connector Bot "$HEAD_SHA")]" with_files plugins/x/hooks/a.sh docs/a.md
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 0 ]
  [ "$(jq -c '.approval | {tier, required, extras, missing}' <<<"$output")" = '{"tier":"high","required":1,"extras":{"crossLineage":true,"freshReview":null},"missing":["fresh_review_unknown"]}' ]
  config 'review_approval_gate: enforce'
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  [ "$(jq -c .unknowns <<<"$output")" = '["approval"]' ]
  [ "$(jq -c .blockers <<<"$output")" = '[]' ]
}

@test "CLAUDE-234: high without a cross-lineage review on head blocks under enforce" {
  config 'review_approval_gate: enforce'
  REVIEWS="[$(rv APPROVED test User "$HEAD_SHA"),$(rv COMMENTED chatgpt-codex-connector Bot "$OLD_SHA")]" with_files plugins/x/hooks/a.sh
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -c .blockers <<<"$output")" = '["cross_lineage_missing"]' ]
  [ "$(jq -r .approval.extras.crossLineage <<<"$output")" = false ]
}

@test "CLAUDE-234: high with neither approval nor extras lists every token" {
  config 'review_approval_gate: enforce' 'review_cross_lineage_bots:' '  - "other-reviewer[bot]"'
  REVIEWS="[$(rv COMMENTED chatgpt-codex-connector Bot "$HEAD_SHA")]" with_files plugins/x/hooks/a.sh
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -c .approval.missing <<<"$output")" = '["approval_required","cross_lineage_missing","fresh_review_unknown"]' ]
  [ "$(jq -c .blockers <<<"$output")" = '["approval_required","cross_lineage_missing"]' ]
  [ "$(jq -c .unknowns <<<"$output")" = '["approval"]' ]
}

@test "CLAUDE-234: off makes no approval calls" {
  config 'review_approval_gate: off'
  with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 0 ]
  [ "$(jq -c .approval <<<"$output")" = '{"mode":"off","tier":null,"policy":null,"required":null,"humanApproval":null,"extras":{"crossLineage":null,"freshReview":null},"missing":[]}' ]
  [ ! -e "${BATS_TEST_TMPDIR}/mock_gh_approval_called" ]
  ! grep -q -- '/files\|/contents/' "${BATS_TEST_TMPDIR}/mock_gh_any_call"
}

@test "CLAUDE-234: the policy is read at the default branch tip, never the PR head or base" {
  with_files plugins/x/hooks/a.sh
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$(jq -r .approval.tier <<<"$output")" = high ]
  grep -q -- "contents/.github/review-risk.json?ref=$DEFAULT_OID" "${BATS_TEST_TMPDIR}/mock_gh_contents_args"
  ! grep -q -- "ref=$HEAD_SHA" "${BATS_TEST_TMPDIR}/mock_gh_contents_args"
}

@test "CLAUDE-234: no policy on the default branch is default medium" {
  export MOCK_GH_MR_POLICY_FAIL=404
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$(jq -c '.approval | {tier, policy}' <<<"$output")" = '{"tier":"medium","policy":"none"}' ]
}

@test "CLAUDE-234: an invalid policy fails closed to high" {
  MOCK_GH_MR_POLICY='{"version":2}'
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$(jq -c '.approval | {tier, policy}' <<<"$output")" = '{"tier":"high","policy":"invalid"}' ]
}

@test "CLAUDE-234: an unreadable policy leaves the tier unknown" {
  export MOCK_GH_MR_POLICY_FAIL=1
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 0 ]
  [ "$(jq -c '.approval | {tier, required, missing}' <<<"$output")" = '{"tier":"unknown","required":null,"missing":["tier_unknown"]}' ]
  config 'review_approval_gate: enforce'
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  [ "$(jq -c .unknowns <<<"$output")" = '["approval"]' ]
}

@test "CLAUDE-234: a failed approval lookup is unknown under enforce" {
  config 'review_approval_gate: enforce'
  export MOCK_GH_MRA_FAIL=1
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  [ "$(jq -c .approval.missing <<<"$output")" = '["tier_unknown"]' ]
  [[ "$stderr" == *"approval lookup failed"* ]]
}

@test "CLAUDE-234: a head that moved during the check leaves the tier unknown" {
  MOCK_GH_MRA_BODY=$(approval_body '[]' 1 "$OLD_SHA")
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  jq -e '.verdict == "unknown" and .unknowns == ["head"] and .approval.tier == "unknown"' <<<"$output"
  [[ "$stderr" == *"head moved"* ]]
}

@test "CLAUDE-234: a file list shorter than changedFiles leaves the tier unknown" {
  MOCK_GH_MRA_BODY=$(approval_body '[]' 5)
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$(jq -r .approval.tier <<<"$output")" = unknown ]
}

@test "CLAUDE-234: a renamed file's old path and an unsafe name count toward the tier" {
  MOCK_GH_MR_FILES='[{"filename":"docs/a.md","previous_filename":"plugins/x/hooks/a.sh"}]'
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$(jq -r .approval.tier <<<"$output")" = high ]
  MOCK_GH_MR_FILES='[{"filename":"docs/a\nb.md"}]'
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$(jq -r .approval.tier <<<"$output")" = high ]
}

@test "CLAUDE-234: a tracked config file is ignored" {
  config 'review_approval_gate: enforce'
  git -C "$CHECKOUT" add yellow-plugins.local.md
  with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 0 ]
  [ "$(jq -r .approval.mode <<<"$output")" = advisory ]
  [[ "$stderr" == *"tracked"* ]]
}

@test "CLAUDE-234: a checkout of another repository does not supply the config" {
  config 'review_approval_gate: enforce'
  with_files src/a.js
  run --separate-stderr "$SCRIPT" other/repo 7
  [ "$status" -eq 0 ]
  [ "$(jq -r .approval.mode <<<"$output")" = advisory ]
}

@test "CLAUDE-234: invalid config values warn and use the defaults" {
  config 'review_approval_gate: strict' 'review_approval_humans: [bad login]'
  with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$(jq -r .approval.mode <<<"$output")" = advisory ]
  [[ "$stderr" == *"review_approval_gate is invalid"* ]]
  [[ "$stderr" == *"review_approval_humans has an invalid login"* ]]
}

@test "CLAUDE-345: a merge-approved label added through a GitHub App never approves" {
  config 'review_approval_gate: enforce'
  LABELS="[$(lb Test User 2026-11-02T10:05:00Z merge-approved claude)]" with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -c .blockers <<<"$output")" = '["approval_required"]' ]
  [ "$(jq -r .approval.humanApproval <<<"$output")" = null ]
}

@test "CLAUDE-345: an app re-adding the label after the owner's hand-added one revokes it" {
  config 'review_approval_gate: enforce'
  LABELS="[$(lb Test User 2026-11-02T10:05:00Z),$(lb Test User 2026-11-02T10:20:00Z merge-approved claude)]" with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -r .approval.humanApproval <<<"$output")" = null ]
}

@test "CLAUDE-345: label events spread over several pages are all read" {
  config 'review_approval_gate: enforce'
  LABELS="[$(lb Test User 2026-11-02T10:05:00Z)]" with_files src/a.js
  MOCK_GH_MR_EVENTS="[{\"event\":\"subscribed\",\"created_at\":\"2026-11-02T09:00:00Z\"}]
$MOCK_GH_MR_EVENTS"
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 0 ]
  [ "$(jq -r .approval.humanApproval.via <<<"$output")" = label ]
}

@test "CLAUDE-345: unreadable label events are unknown, not a missing approval" {
  config 'review_approval_gate: enforce'
  LABELS="[$(lb Test User 2026-11-02T10:05:00Z)]" with_files src/a.js
  MOCK_GH_MR_EVENTS_FAIL=1 run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  [ "$(jq -c .approval.missing <<<"$output")" = '["label_events_unknown"]' ]
  [ "$(jq -c .unknowns <<<"$output")" = '["approval"]' ]
  MOCK_GH_MR_EVENTS='{"message":"oops"}' run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  [ "$(jq -c .approval.missing <<<"$output")" = '["label_events_unknown"]' ]
}

@test "CLAUDE-345: a review approval on the head needs no label events" {
  config 'review_approval_gate: enforce'
  REVIEWS="[$(rv APPROVED Test User "$HEAD_SHA")]" with_files src/a.js
  MOCK_GH_MR_EVENTS_FAIL=1 run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 0 ]
  [ "$(jq -r .approval.humanApproval.via <<<"$output")" = review ]
}

@test "CLAUDE-345: a labeled event without a readable time leaves the label events unknown" {
  config 'review_approval_gate: enforce'
  LABELS="[$(lb Test User 2026-11-02T10:05:00Z)]" with_files src/a.js
  MOCK_GH_MR_EVENTS=$(jq -c 'map(del(.created_at))' <<<"$MOCK_GH_MR_EVENTS")
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  [ "$(jq -c .approval.missing <<<"$output")" = '["label_events_unknown"]' ]
}

@test "CLAUDE-345: a removal after the owner's addition revokes it even while the label still reads present" {
  config 'review_approval_gate: enforce'
  LABELS="[$(lb Test User 2026-11-02T10:05:00Z),$(lb Test User 2026-11-02T10:20:00Z | jq -c '.event = "unlabeled"')]" with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -r .approval.humanApproval <<<"$output")" = null ]
  LABELS="[$(lb Test User 2026-11-02T10:05:00Z),$(lb Test User 2026-11-02T10:20:00Z | jq -c '.event = "unlabeled"'),$(lb Test User 2026-11-02T10:30:00Z)]" with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 0 ]
  [ "$(jq -r .approval.humanApproval.at <<<"$output")" = 2026-11-02T10:30:00Z ]
}

@test "CLAUDE-360: a removal with an unparseable time leaves the label events unknown, not approved" {
  config 'review_approval_gate: enforce'
  LABELS="[$(lb Test User 2026-11-02T10:05:00Z),$(lb Test User 'not a time' | jq -c '.event = "unlabeled"')]" with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  [ "$(jq -r .approval.humanApproval <<<"$output")" = null ]
  [ "$(jq -c .approval.missing <<<"$output")" = '["label_events_unknown"]' ]
  [[ "$stderr" == *"a label event time could not be read"* ]]
}

@test "CLAUDE-360: unreadable label events with the label off the PR are a definite approval_required" {
  config 'review_approval_gate: enforce'
  with_files src/a.js
  MOCK_GH_MRA_BODY=$(jq -c '.data.repository.pullRequest.labels.nodes = []' <<<"$MOCK_GH_MRA_BODY")
  MOCK_GH_MR_EVENTS_FAIL=1 run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -c .blockers <<<"$output")" = '["approval_required"]' ]
  [ "$(jq -c .approval.missing <<<"$output")" = '["approval_required"]' ]
}

@test "CLAUDE-360: a labeled and unlabeled pair in the same second keeps the API's order" {
  config 'review_approval_gate: enforce'
  LABELS="[$(lb Test User 2026-11-02T10:05:00Z),$(lb Test User 2026-11-02T10:05:00Z | jq -c '.event = "unlabeled"')]" with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -r .approval.humanApproval <<<"$output")" = null ]
  LABELS="[$(lb Test User 2026-11-02T10:05:00Z | jq -c '.event = "unlabeled"'),$(lb Test User 2026-11-02T10:05:00Z)]" with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 0 ]
  [ "$(jq -r .approval.humanApproval.via <<<"$output")" = label ]
}

@test "CLAUDE-363: a label added in the same second the head arrived is stale, one second later approves" {
  config 'review_approval_gate: enforce'
  # A fraction on the label alone does not order it: the head time is cut to
  # the whole second.
  for at in 2026-11-02T10:05:00Z 2026-11-02T10:05:00.900Z 2026-11-02T10:05:00.999999999Z; do
    PUSH_AT=2026-11-02T10:05:00Z \
      LABELS="[$(lb Test User "$at")]" with_files src/a.js
    run --separate-stderr "$SCRIPT" test/repo 7
    [ "$status" -eq 1 ]
    [ "$(jq -c .blockers <<<"$output")" = '["approval_stale"]' ]
    [ "$(jq -r .approval.humanApproval <<<"$output")" = null ]
  done
  PUSH_AT=2026-11-02T10:05:00Z \
    LABELS="[$(lb Test User 2026-11-02T10:05:01Z)]" with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 0 ]
  [ "$(jq -r .approval.humanApproval.at <<<"$output")" = 2026-11-02T10:05:01Z ]
}

@test "CLAUDE-363: a head repository the account may not read costs the label, not a review" {
  config 'review_approval_gate: enforce'
  denied() { # denied <last path element>
    MOCK_GH_MRA_BODY=$(jq -c --arg f "$1" '.data.repository.pullRequest.headRepository = null
      | .errors = [{type:"FORBIDDEN", path:["repository","pullRequest",$f]}]' <<<"$MOCK_GH_MRA_BODY")
    run --separate-stderr "$SCRIPT" test/repo 7
  }
  LABELS="[$(lb Test User 2026-11-02T10:05:00Z)]" with_files src/a.js
  denied headRepository
  [ "$status" -eq 3 ]
  [ "$(jq -c .approval.missing <<<"$output")" = '["head_time_unknown"]' ]
  REVIEWS="[$(rv APPROVED Test User "$HEAD_SHA")]" with_files src/a.js
  denied headRepository
  [ "$status" -eq 0 ]
  [ "$(jq -r .approval.humanApproval.via <<<"$output")" = review ]
  # Any other error still fails the lookup.
  REVIEWS="[$(rv APPROVED Test User "$HEAD_SHA")]" with_files src/a.js
  denied reviews
  [ "$status" -eq 3 ]
  [ "$(jq -c .approval.missing <<<"$output")" = '["tier_unknown"]' ]
}

@test "CLAUDE-363: an unreadable label list is unknown, not stale" {
  config 'review_approval_gate: enforce'
  LABELS="[$(lb Test User 2026-11-02T10:05:00Z)]" with_files src/a.js
  MOCK_GH_MRA_BODY=$(jq -c '.data.repository.pullRequest.labels = null' <<<"$MOCK_GH_MRA_BODY")
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  [ "$(jq -c .approval.missing <<<"$output")" = '["label_events_unknown"]' ]
}

@test "CLAUDE-363: a head that left the branch and came back is dated by its return" {
  config 'review_approval_gate: enforce'
  LABELS="[$(lb Test User 2026-11-02T10:05:00Z)]" with_files src/a.js
  # Pushed 10:01, rewound 10:03, labeled 10:05, pushed back 10:06. The
  # branch's own history decides, so it does not matter whether the rewind
  # came before the PR or before the head's first check suite.
  old="$(act 2026-11-02T10:03:00Z "$OLD_SHA" force_push),$(act 2026-11-02T10:01:00Z "$HEAD_SHA")"
  for kind in push force_push branch_creation; do
    MOCK_GH_MR_ACTIVITY="[$(act 2026-11-02T10:06:00Z "$HEAD_SHA" "$kind"),$old]"
    run --separate-stderr "$SCRIPT" test/repo 7
    [ "$status" -eq 1 ]
    [ "$(jq -c .blockers <<<"$output")" = '["approval_stale"]' ]
  done
  # Back before the label: approved.
  MOCK_GH_MR_ACTIVITY="[$(act 2026-11-02T10:04:00Z "$HEAD_SHA"),$old]"
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 0 ]
  # The newest entry is not the head: its older push proves nothing.
  MOCK_GH_MR_ACTIVITY="[$old]"
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  [ "$(jq -c .approval.missing <<<"$output")" = '["head_time_unknown"]' ]
}

@test "CLAUDE-519: the head leaves and returns just before the final head response" {
  config 'review_approval_gate: enforce'
  LABELS="[$(lb Test User 2026-11-02T10:05:00Z)]" with_files src/a.js
  # Only activity read after the final head can see the return. All three
  # head queries see the same commit.
  export MOCK_GH_MR_END_ACTIVITY="[$(act 2026-11-02T10:06:00Z "$HEAD_SHA"),$(act 2026-11-02T10:05:30Z "$OLD_SHA" force_push)]"
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  jq -e --arg h "$HEAD_SHA" '.head == $h and .verdict == "unknown" and .unknowns == ["approval"]
    and .approval.humanApproval == null and .approval.missing == ["head_time_unknown"]' <<<"$output"
  [[ "$stderr" == *"activity changed"* ]]
}

@test "CLAUDE-519: different activity IDs in the same second still mean a new arrival" {
  config 'review_approval_gate: enforce'
  LABELS="[$(lb Test User 2026-11-02T10:05:00Z)]" with_files src/a.js
  export MOCK_GH_MR_END_ACTIVITY
  MOCK_GH_MR_END_ACTIVITY=$(jq -c '.[0].id = 12' <<<"$MOCK_GH_MR_ACTIVITY")
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  jq -e '.approval.humanApproval == null and .approval.missing == ["head_time_unknown"]' <<<"$output"
}

@test "CLAUDE-519: matching activity without a reliable ID cannot approve by label" {
  config 'review_approval_gate: enforce'
  LABELS="[$(lb Test User 2026-11-02T10:05:00Z)]" with_files src/a.js
  for edit in 'del(.[0].id)' '.[0].id = null' '.[0].id = 9007199254740992'; do
    MOCK_GH_MR_ACTIVITY=$(jq -c "$edit" <<<"$MOCK_GH_MR_ACTIVITY")
    run --separate-stderr "$SCRIPT" test/repo 7
    [ "$status" -eq 3 ]
    jq -e '.approval.humanApproval == null and .approval.missing == ["head_time_unknown"]' <<<"$output"
  done
  REVIEWS="[$(rv APPROVED Test User "$HEAD_SHA")]" \
    LABELS="[$(lb Test User 2026-11-02T10:05:00Z)]" with_files src/a.js
  MOCK_GH_MR_ACTIVITY=$(jq -c 'del(.[0].id)' <<<"$MOCK_GH_MR_ACTIVITY")
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 0 ]
  jq -e '.approval.humanApproval.via == "review"' <<<"$output"
}

@test "CLAUDE-519: missing, unreadable or timed-out final activity cannot confirm a label" {
  config 'review_approval_gate: enforce'
  LABELS="[$(lb Test User 2026-11-02T10:05:00Z)]" with_files src/a.js
  export MOCK_GH_MR_END_ACTIVITY
  for MOCK_GH_MR_END_ACTIVITY in '[]' "[$(act bad "$HEAD_SHA")]" timeout; do
    run --separate-stderr "$SCRIPT" test/repo 7
    [ "$status" -eq 3 ]
    jq -e '.approval.humanApproval == null and .approval.missing == ["head_time_unknown"]' <<<"$output"
    [[ "$stderr" == *"activity"* ]]
  done
  [[ "$stderr" == *"timed out"*"final branch activity lookup"* ]]
  # The timeout affects only the label. A review binds directly to the SHA.
  REVIEWS="[$(rv APPROVED Test User "$HEAD_SHA")]" \
    LABELS="[$(lb Test User 2026-11-02T10:05:00Z)]" with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 0 ]
  jq -e '.approval.humanApproval.via == "review" and .approval.missing == []' <<<"$output"
}

@test "CLAUDE-519: final activity naming another commit voids a direct review too" {
  config 'review_approval_gate: enforce'
  REVIEWS="[$(rv APPROVED Test User "$HEAD_SHA")]" \
    LABELS="[$(lb Test User 2026-11-02T10:05:00Z)]" with_files src/a.js
  # All three head reads still return the old commit.
  export MOCK_GH_MR_END_ACTIVITY="[$(act 2026-11-02T10:06:00Z "$OLD_SHA")]"
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  jq -e '.verdict == "unknown" and .approval.tier == "unknown"
    and .approval.humanApproval == null and .approval.missing == ["tier_unknown"]' <<<"$output"
  [[ "$stderr" == *"the head moved"* ]]
}

@test "CLAUDE-563: advisory is not ready when final activity names another commit" {
  LABELS="[$(lb Test User 2026-11-02T10:05:00Z)]" with_files src/a.js
  # All three head reads still return the old commit.
  export MOCK_GH_MR_END_ACTIVITY="[$(act 2026-11-02T10:06:00Z "$OLD_SHA")]"
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  jq -e '.approval.mode == "advisory" and .verdict == "unknown" and .unknowns == ["head"]' <<<"$output"
  [[ "$stderr" == *"the head moved"* ]]
}

@test "CLAUDE-563: advisory is not ready when the final head read names another commit" {
  export MOCK_GH_MRH_OID=$OLD_SHA
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  jq -e '.verdict == "unknown" and .unknowns == ["head"]' <<<"$output"
}

@test "CLAUDE-563: enforce names both the changed head and the unknown approval" {
  config 'review_approval_gate: enforce'
  export MOCK_GH_MRH_OID=$OLD_SHA
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  jq -e '.unknowns == ["head", "approval"]' <<<"$output"
}

@test "CLAUDE-519: an unreadable arrival timestamp explains head_time_unknown" {
  config 'review_approval_gate: enforce'
  for at in nonsense 2026-02-31T10:01:00Z 2026-11-02T10:01:00+30:00; do
    PUSH_AT=$at LABELS="[$(lb Test User 2026-11-02T10:05:00Z)]" with_files src/a.js
    run --separate-stderr "$SCRIPT" test/repo 7
    [ "$status" -eq 3 ]
    jq -e '.approval.humanApproval == null and .approval.missing == ["head_time_unknown"]' <<<"$output"
    [[ "$stderr" == *"arrival time could not be read"* ]]
  done
}

@test "CLAUDE-363: label evidence that cannot be evaluated is unknown, and a review still approves" {
  config 'review_approval_gate: enforce'
  LABELS="[$(lb Test User 2026-11-02T10:05:00Z)]" with_files src/a.js
  MOCK_GH_MRA_BODY=$(jq -c '.data.repository.pullRequest.labels = "not an object"' <<<"$MOCK_GH_MRA_BODY")
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  [ "$(jq -c .approval.missing <<<"$output")" = '["label_events_unknown"]' ]
  [ "$(jq -r .approval.humanApproval <<<"$output")" = null ]
  [[ "$stderr" == *"could not evaluate the label evidence"* ]]
  REVIEWS="[$(rv APPROVED Test User "$HEAD_SHA")]" with_files src/a.js
  MOCK_GH_MRA_BODY=$(jq -c '.data.repository.pullRequest.labels = "not an object"' <<<"$MOCK_GH_MRA_BODY")
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 0 ]
  [ "$(jq -r .approval.humanApproval.via <<<"$output")" = review ]
}

@test "CLAUDE-363: unreadable label events with the label off and a review of an older commit are approval_stale" {
  config 'review_approval_gate: enforce'
  REVIEWS="[$(rv APPROVED Test User 2222222222222222222222222222222222222222)]" with_files src/a.js
  MOCK_GH_MRA_BODY=$(jq -c '.data.repository.pullRequest.labels.nodes = []' <<<"$MOCK_GH_MRA_BODY")
  MOCK_GH_MR_EVENTS_FAIL=1 run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -c .approval.missing <<<"$output")" = '["approval_stale"]' ]
}

@test "CLAUDE-360: an impossible label event date is unknown with the label on, and a definite miss with it off" {
  config 'review_approval_gate: enforce'
  LABELS="[$(lb Test User 2026-11-02T10:05:00Z),$(lb Test User 2026-99-02T10:20:00Z | jq -c '.event = "unlabeled"')]" with_files src/a.js
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 3 ]
  [ "$(jq -c .approval.missing <<<"$output")" = '["label_events_unknown"]' ]
  MOCK_GH_MRA_BODY=$(jq -c '.data.repository.pullRequest.labels.nodes = []' <<<"$MOCK_GH_MRA_BODY")
  run --separate-stderr "$SCRIPT" test/repo 7
  [ "$status" -eq 1 ]
  [ "$(jq -c .approval.missing <<<"$output")" = '["approval_required"]' ]
}
