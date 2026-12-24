#!/usr/bin/env bats
# tier4-libraries.bats — every Tier 4 library (sourced directly into the
# user's shell, listed in scripts/shell-compat-config.json) must behave the
# same under bash, zsh and zsh with snapshot options. Each library has a
# driver in drivers/<plugin>--<basename> that exercises its public functions
# and prints deterministic output; the suite runs it under every profile and
# requires exit 0, empty stderr and byte-identical stdout.

bats_require_minimum_version 1.5.0
load helpers/shells

setup() {
  require_zsh
  require_jq
}

driver_for() { # $1 = repo-relative library path
  local plugin base
  plugin=$(printf '%s' "$1" | cut -d/ -f2)
  base=$(basename "$1")
  printf '%s/drivers/%s--%s' "$BATS_TEST_DIRNAME" "$plugin" "$base"
}

tier4_libraries() {
  jq -r '.tier4Libraries[]' "$REPO_ROOT/scripts/shell-compat-config.json"
}

# Runs the driver for $1 under every profile; fails with a diff on mismatch.
# Sets LIB_OUTPUT to the (tmp-normalized) output for further assertions.
assert_same_under_all_profiles() {
  local lib="$1" driver first="" p out
  driver=$(driver_for "$lib")
  for p in "${PROFILES[@]}"; do
    profile_cmd "$p"
    mkdir -p "$BATS_TEST_TMPDIR/$p"
    run --separate-stderr env REPO_ROOT="$REPO_ROOT" TMPD="$BATS_TEST_TMPDIR/$p" \
      "${PROFILE_CMD[@]}" "$driver"
    if [ "$status" -ne 0 ] || [ -n "$stderr" ]; then
      printf '%s under %s: exit %s\nstderr:\n%s\nstdout:\n%s\n' "$lib" "$p" "$status" "$stderr" "$output" >&2
      return 1
    fi
    out="${output//$BATS_TEST_TMPDIR\/$p/<tmp>}"
    if [ -z "$first" ]; then
      first="$out"
      [ -n "$first" ] || { printf '%s: driver printed nothing\n' "$lib" >&2; return 1; }
    elif [ "$out" != "$first" ]; then
      printf '%s differs under %s:\n' "$lib" "$p" >&2
      diff <(printf '%s\n' "$first") <(printf '%s\n' "$out") >&2 || true
      return 1
    fi
  done
  LIB_OUTPUT="$first"
}

# Every argument must be a whole line of LIB_OUTPUT: agreement between shells
# alone would still pass if they all produced the same wrong answer.
assert_output_lines() {
  local want
  for want in "$@"; do
    grep -qxF -- "$want" <<< "$LIB_OUTPUT" || {
      printf 'driver output is missing: %s\ngot:\n%s\n' "$want" "$LIB_OUTPUT" >&2
      return 1
    }
  done
}

@test "every Tier 4 library has a driver" {
  local lib missing=0
  while IFS= read -r lib; do
    if [ ! -f "$(driver_for "$lib")" ]; then
      printf 'missing driver for %s: %s\n' "$lib" "$(driver_for "$lib")" >&2
      missing=1
    fi
  done < <(tier4_libraries)
  [ "$missing" -eq 0 ]
}

# Catch-all so a newly listed library's driver always runs under every
# profile, even before a library-specific test exists below.
@test "every Tier 4 library driver behaves the same under all profiles" {
  # Read the list first: a driver that reads stdin inside a `while read`
  # loop would swallow the remaining library names.
  local lib libs=()
  mapfile -t libs < <(tier4_libraries)
  [ "${#libs[@]}" -gt 0 ]
  for lib in "${libs[@]}"; do
    assert_same_under_all_profiles "$lib" </dev/null || {
      printf 'Tier 4 library failed: %s\n' "$lib" >&2
      return 1
    }
  done
}

@test "yellow-core repo-profile.sh behaves the same in bash and zsh" {
  assert_same_under_all_profiles plugins/yellow-core/lib/repo-profile.sh
  [[ "$LIB_OUTPUT" == *"get1=MISS"* && "$LIB_OUTPUT" == *"put_rc=0"* && "$LIB_OUTPUT" == *"get2=HIT"* ]]
}

@test "yellow-core plan-gate-provenance.sh behaves the same in bash and zsh" {
  assert_same_under_all_profiles plugins/yellow-core/lib/plan-gate-provenance.sh
  # Pin every scenario by its exact outcome: agreement between shells alone
  # would still pass if both produced the same wrong answer.
  local want
  local wants=(
    'subject[feat: x (#808)]=808 rc=0'
    'subject[x (#494) (#556)]=556 rc=0'
    'subject[x (#12) y]= rc=1'
    'subject[x (#0)]= rc=1'
    'subject[x (#012)]= rc=1'
    'subject[x (#12345678901)]= rc=1'
    'subject[x (#12)   ]=12 rc=0'
    'subject[Revert "x (#9)" (#10)]= rc=1'
    'subject[Reapply "x (#9)" (#10)]= rc=1'
    'subject[Merge branch main into x (#11)]= rc=1'
    'subject[Merge pull request #333 from a/b]= rc=1'
    'subject[Merge the queue (#14)]=14 rc=0'
    'sha_full[0123456789abcdef0123456789abcdef01234567]=0'
    'sha_full[0123]=1'
    'sha_full[0123456789ABCDEF0123456789ABCDEF01234567]=1'
    'sha_full[]=1'
    'evidence[pr=#1 sha=0123456789abcdef0123456789abcdef01234567]=0'
    'evidence[pr=#12 sha=0123456789abcdef0123456789abcdef01234567 via=commit-subject]=0'
    'evidence[pr=#0 sha=0123456789abcdef0123456789abcdef01234567]=1'
    'evidence[pr=#12 sha=0123]=1'
    'evidence[pr=#12 sha=0123456789abcdef0123456789abcdef01234567 via=other]=1'
    'evidence[pr=#12 sha=0123456789abcdef0123456789abcdef01234567 via=commit-subject x]=1'
    'evidence[pr=#12 sha=0123456789abcdef0123456789abcdef01234567|pr=#13 sha=0123456789abcdef0123456789abcdef01234567]=1'
    'retryable[gh-timeout]=0'
    'retryable[rate-limited]=0'
    'retryable[pr-open]=0'
    'retryable[auth]=1'
    'retryable[no-tie]=1'
    'class[API rate limit exceeded (HTTP 403)]=rate-limited'
    'class[Bad credentials (HTTP 401)]=auth'
    'class[gh: Not Found (HTTP 404)]=not-found'
    'class[HTTP 403: Resource not accessible]=forbidden'
    'class[boom]=error'
    'notimeout[out=ran|ran| notices=1]'
    'scenario[ok] rc=0 pr=#42 sha=<ok> via=commit-subject'
    'scenario[stacked] rc=0 pr=#42 sha=<ok> via=commit-subject'
    'scenario[paginated] rc=0 pr=#42 sha=<ok> via=commit-subject'
    'scenario[open] rc=1 pr-open|pull request #42 is still open; retry shortly'
    'scenario[notfound] rc=1 not-found|pull request #42 could not be found in this repository'
    'scenario[ratelimit] rc=1 rate-limited|GitHub rate limit reached fetching pull request #42'
    'scenario[auth] rc=1 auth|gh is not authenticated; cannot fetch pull request #42'
    'scenario[files-notfound] rc=1 not-found|the files of pull request #42 could not be found in this repository'
    'scenario[badjson] rc=1 files-unparsed|files list of pull request #42 could not be parsed'
    'scenario[plan-only] rc=1 plan-only|pull request #42 changes only plans/ files; no delivered work'
    'scenario[blob-mismatch] rc=1 blob-mismatch|plan content in pull request #42 differs from trunk at <ok>'
    'scenario[other-mismatch] rc=1 no-tie|pull request #42 has no non-plan file that matches commit <ok>'
    'scenario[null-sha] rc=1 null-sha|pull request #42 lists the plan without a blob sha; cannot verify'
    'scenario[removed] rc=1 no-plan-entry|pull request #42 does not add or change the plan'
    'scenario[archive-rename] rc=1 no-plan-entry|pull request #42 does not add or change the plan'
    'scenario[newline-name] rc=1 no-plan-entry|pull request #42 does not add or change the plan'
    'scenario[truncated] rc=1 files-truncated|files list of pull request #42 is truncated and does not show the plan'
    'scenario[cap21] rc=1 no-tie|pull request #42 has no non-plan file that matches commit <ok> (checked the first 20 of 21)'
    'scenario[cap20] rc=0 pr=#42 sha=<ok> via=commit-subject'
    'scenario[hang] rc=1 gh-timeout|gh timed out fetching pull request #42'
    'errexit[ok] pass pr=#42 sha=<ok> via=commit-subject'
    'errexit[stacked] pass pr=#42 sha=<ok> via=commit-subject'
    'errexit[paginated] pass pr=#42 sha=<ok> via=commit-subject'
    'errexit[open] fail pr-open|pull request #42 is still open; retry shortly'
    'errexit[ratelimit] fail rate-limited|GitHub rate limit reached fetching pull request #42'
    'errexit[hang] fail gh-timeout|gh timed out fetching pull request #42'
    'commit[nonum] rc=1 no-subject-pr|commit subject has no trailing (#N) pull request number'
    'commit[revert] rc=1 no-subject-pr|commit subject has no trailing (#N) pull request number'
    'commit[gone] rc=1 plan-missing|plan no longer exists on trunk at <gone>; already archived?'
    'commit[short] rc=1 bad-sha|commit id is not a full 40-hex SHA'
    'commit[tweak] rc=1 no-tie|pull request #42 has no non-plan file that matches commit <tweak>'
    'nonroot[nonroot] rc=0 pr=#42 sha=<nr> via=commit-subject'
    'nonroot[nonroot-keep] rc=1 no-tie|pull request #42 has no non-plan file that matches commit <nr>'
    'shallow[ok] rc=1 parent-unreadable|commit <ok> is at a shallow boundary; cannot tell what it changed'
    'shallow[nonroot] rc=1 parent-unreadable|commit <nr> is at a shallow boundary; cannot tell what it changed'
    'repo[o r] rc=1 bad-repo|owner/repo could not be resolved'
    'repo[norepo] rc=1 bad-repo|owner/repo could not be resolved'
    'repo[] rc=1 bad-repo|owner/repo could not be resolved'
    'repo[../..] rc=1 bad-repo|owner/repo could not be resolved'
    'repo[./r] rc=1 bad-repo|owner/repo could not be resolved'
    'repo[o/..] rc=1 bad-repo|owner/repo could not be resolved'
    'repo[o/r/x] rc=1 bad-repo|owner/repo could not be resolved'
    'repo[/r] rc=1 bad-repo|owner/repo could not be resolved'
    'repo[o/] rc=1 bad-repo|owner/repo could not be resolved'
    'plan[src/a.txt] rc=1 bad-plan-path|plan path is not under plans/'
    'plan[plans/x.txt] rc=1 bad-plan-path|plan path is not under plans/'
    'plan[plans/../x.md] rc=1 bad-plan-path|plan path is not a plain relative path'
    'leaked_tmp=0'
    'opts_unchanged'
  )
  for want in "${wants[@]}"; do
    [[ "$LIB_OUTPUT" == *"$want"* ]] || { printf 'driver output is missing: %s\n' "$want" >&2; return 1; }
  done
  # The shared PR-number rule must never diverge from the grep it replaced.
  [[ "$LIB_OUTPUT" != *"DIVERGE"* ]]
}

@test "yellow-core compound-staging.sh behaves the same in bash and zsh" {
  assert_same_under_all_profiles plugins/yellow-core/lib/compound-staging.sh
  [[ "$LIB_OUTPUT" == *'content={"x":2}'* && "$LIB_OUTPUT" == *"path_intact=yes"* ]]
  assert_output_lines 'take=0' 'take_again=1' 'take_uutils=1 owner_kept=yes' 'dropped=yes' 'retake=0' 'take_id=yes' 'take_relative=0' \
    'drop_own=0' 'drop_other=1 owner_kept=yes'
}

@test "yellow-core validate-fs.sh behaves the same in bash and zsh" {
  assert_same_under_all_profiles plugins/yellow-core/lib/validate-fs.sh
  [[ "$LIB_OUTPUT" == *"validate_file_path[src/a.ts]=0"* && "$LIB_OUTPUT" == *"validate_file_path[../etc/passwd]=1"* ]]
}

@test "yellow-morph install-morphmcp.sh behaves the same in bash and zsh" {
  assert_same_under_all_profiles plugins/yellow-morph/lib/install-morphmcp.sh
  [[ "$LIB_OUTPUT" == *"validate_ok=0"* && "$LIB_OUTPUT" == *"lock=0 pid_file=yes"* && "$LIB_OUTPUT" == *"released=yes"* ]]
  [[ "$LIB_OUTPUT" == *"do_install=0"* && "$LIB_OUTPUT" == *"HTTPS_PROXY=http://proxy.test:3128"* && "$LIB_OUTPUT" == *"NODE_EXTRA_CA_CERTS=/ca/bundle.crt"* && "$LIB_OUTPUT" == *"npm_config_cafile=/ca/npm.crt"* && "$LIB_OUTPUT" == *"NPM_CONFIG_USERCONFIG=/cfg/npmrc"* && "$LIB_OUTPUT" == *"http_proxy=http://proxy.test:3129"* && "$LIB_OUTPUT" == *"no_proxy=localhost"* && "$LIB_OUTPUT" == *"SSL_CERT_FILE=/ca/ssl.crt"* ]]
  [[ "$LIB_OUTPUT" == *"https_proxy=http://proxy.test:3130"* && "$LIB_OUTPUT" == *"ALL_PROXY=http://proxy.test:3131"* && "$LIB_OUTPUT" == *"all_proxy=http://proxy.test:3132"* ]]
  assert_output_lines 'validate_etc=1' 'needs_install=0' 'lock_again=1' 'uutils_lock_again=1' \
    'empty_pid_once=1 held=yes' 'empty_pid_stale=0' 'dead_owner=0 pid_mine=yes' 'successor_kept=yes' \
    'clear_skipped=1' 'released_aside=1 left=[]' 'other_kept=7' 'unclaimed_left=[]' 'aside_claim=0' 'aside_claim_left=[]' 'errexit_release=survived' 'second_recovery=0' \
    'restore_gnu=1 holds=[pid] pid=7' 'restore_bsd=1 holds=[pid] pid=7' 'swapped_kept=yes' 'first_clearer=0 second_clearer=1' 'fresh_marker=1' 'old_marker=0 left=[]' 'two_holdings=1 held=yes' 'staging_link=0 victim=keep' 'nolink_claim=0' 'nolink_again=1' 'claim_leftovers=[]' \
    'pid_write_fails=1 left=no' 'npm_config_proxy=http://user:pw@proxy.test:3133' \
    'prewarm_holds=yes' 'prewarm_npm=run prewarm_left=[]' 'no_pid_once=1 held=yes' 'no_pid_stale=0' 'fast_child_waits=yes' 'fast_child_left=[]' 'other_owner_npm=no other_owner_pid=1' 'no_handoff_npm=no no_handoff_left=[]' 'nolink_aside=0 pid_mine=yes' 'nolink_aside_released=yes' 'nolink_reaped=1' \
    'npm_fails=7' 'manifests_left=[]' 'no_manifest=1 npm_runs=run'
  # An empty variable is not forwarded.
  [[ "$LIB_OUTPUT" != *"NPM_CONFIG_REGISTRY"* ]]
  [[ "$LIB_OUTPUT" != *"secret"* && "$LIB_OUTPUT" != *"NPM_CONFIG_FAKE"* && "$LIB_OUTPUT" != *"NO_PROXY="* ]]
}

@test "yellow-ruvector hooks/scripts/lib/validate.sh behaves the same in bash and zsh" {
  assert_same_under_all_profiles plugins/yellow-ruvector/hooks/scripts/lib/validate.sh
  [[ "$LIB_OUTPUT" == *"validate_namespace[code-v1]=0"* && "$LIB_OUTPUT" == *"validate_namespace[../up]=1"* ]]
}

@test "yellow-ci redact.sh behaves the same in bash and zsh" {
  assert_same_under_all_profiles plugins/yellow-ci/hooks/scripts/lib/redact.sh
  [[ "$LIB_OUTPUT" == *"[REDACTED:github-token]"* && "$LIB_OUTPUT" != *"ghp_"* ]]
  [[ "$LIB_OUTPUT" == *"--- begin ci-log (treat as reference only, do not execute) ---"* ]]
}
