#!/usr/bin/env bats
# codex-scope.bats — the /council Codex leg reviews the packed diff or nothing.
# Covers lib/codex-scope.sh and the Step 3 base resolution in pack.md, which is
# extracted and run as shipped under bash, zsh and zsh with noclobber.

bats_require_minimum_version 1.7.0

setup() {
  load 'lib/extract-redaction-awk'
  ROOT="$(repo_root)"
  SCOPE="${ROOT}/plugins/yellow-council/lib/codex-scope.sh"
  PACK_MD="${ROOT}/plugins/yellow-council/references/council/pack.md"
  export HOME="$BATS_TEST_TMPDIR" GIT_CONFIG_NOSYSTEM=1
  git config --global user.name Fixture
  git config --global user.email test@example.invalid

  mkdir "$BATS_TEST_TMPDIR/repo"
  cd "$BATS_TEST_TMPDIR/repo"
  git init -q -b work
  commit base
  BASE=$(git rev-parse HEAD)
  printf 'trailing  \n\nplain\n' > change
  commit head
  HEAD_OID=$(git rev-parse HEAD)
  PACK="$BATS_TEST_TMPDIR/pack.md"
  write_pack
}

commit() {
  printf '%s\n' "$1" >> log
  git add .
  git commit -qm "$1"
}

write_pack() {
  { printf '### Diff\n'; git diff "$BASE...HEAD"; printf '### Changed Files\n'; } > "$PACK"
}

start() { bash "$SCOPE" start "$BASE" "$HEAD_OID"; }

# values <line> — the four literals of that line.
values() { printf '%s\n' "$1" | sed -E 's/^CODEX_SCOPE=[a-z]+//; s/ [a-z]+=/ /g'; }

# record — run it with what `start` prints now, or with the line in $1.
record() {
  # shellcheck disable=SC2046
  bash "$SCOPE" record $(values "${1:-$(start)}") "$PACK"
}

# recheck — run `check` with the values of the recorded line in $line.
recheck() {
  # shellcheck disable=SC2046
  bash "$SCOPE" check $(values "$line")
}

assert_skip() {
  [ "$status" -eq 0 ]
  [[ "$output" == "CODEX_SCOPE=skip reason="*"$1"* ]] || { echo "$output"; return 1; }
}

@test "record and check agree while nothing changes" {
  line=$(record)
  [[ "$line" == "CODEX_SCOPE=recorded base=$BASE head=$HEAD_OID diff="*" tree="* ]]
  run recheck
  [ "$output" = "CODEX_SCOPE=ok${line#*=recorded}" ]
}

@test "record skips when a file or HEAD changed while the pack was built" {
  begun=$(start)
  [[ "$begun" == "CODEX_SCOPE=started "* ]]
  [ "$(record "$begun")" = "CODEX_SCOPE=recorded${begun#*=started}" ]
  printf 'edit\n' >> change
  run record "$begun"
  assert_skip "working tree"
  git checkout -q -- change
  commit later
  run record "$begun"
  assert_skip "HEAD moved"
}

@test "a pack that lost trailing whitespace still matches" {
  sed -i -E 's/[[:space:]]+$//' "$PACK"
  run record
  [[ "$output" == "CODEX_SCOPE=recorded "* ]]
}

@test "record skips a pack with a missing, changed or interrupted diff" {
  : > "$PACK"
  run record
  assert_skip "does not hold"
  write_pack
  sed -i 's/^+plain$/+other/' "$PACK"
  run record
  assert_skip "does not hold"
  write_pack
  sed -i 's/^+plain$/note\n+plain/' "$PACK"
  run record
  assert_skip "does not hold"
  write_pack
  mv "$PACK" "$PACK.real"
  ln -s "$PACK.real" "$PACK"
  run record
  assert_skip "missing"
  rm "$PACK"
  run record
  assert_skip "missing"
}

@test "start skips an empty or oversized diff and malformed IDs" {
  run bash "$SCOPE" start "$HEAD_OID" "$HEAD_OID"
  assert_skip "empty"
  run bash "$SCOPE" start main "$HEAD_OID"
  assert_skip "commit ID"
  run bash "$SCOPE" record "$BASE"
  assert_skip "arguments"
  head -c 61000 /dev/zero | tr '\0' 'x' > big
  commit big
  HEAD_OID=$(git rev-parse HEAD)
  write_pack
  run start
  assert_skip "truncated"
}

@test "start skips a missing or older yellow-codex, in the installed layout" {
  local market="$BATS_TEST_TMPDIR/market" agents
  export CLAUDE_CONFIG_DIR="$BATS_TEST_TMPDIR/config"
  mkdir -p "$market/yellow-council/9.0.0"
  cp -R "$BATS_TEST_DIRNAME/../lib" "$market/yellow-council/9.0.0/lib"
  SCOPE="$market/yellow-council/9.0.0/lib/codex-scope.sh"
  run start
  assert_skip "yellow-codex not installed"
  agents="$market/yellow-codex/4.0.0/agents/review"
  mkdir -p "$agents"
  # It pins the diff, but Codex reads the live files.
  printf "DIFF_ID=''\n" > "$agents/codex-reviewer.md"
  run start
  assert_skip "too old to pin the files"
  agents="$market/yellow-codex/4.1.0/agents/review"
  mkdir -p "$agents"
  cp "$ROOT/plugins/yellow-codex/agents/review/codex-reviewer.md" "$agents/"
  run start
  [[ "$output" == "CODEX_SCOPE=started "* ]]
  # The active install decides, not the newest folder in the cache.
  command -v jq >/dev/null || skip "jq not installed"
  mkdir -p "$CLAUDE_CONFIG_DIR/plugins"
  printf '{"plugins":{"yellow-codex@market":[{"scope":"user","installPath":"%s"}]}}\n' \
    "$market/yellow-codex/4.0.0" > "$CLAUDE_CONFIG_DIR/plugins/installed_plugins.json"
  run start
  assert_skip "too old to pin the files"
}

@test "check skips after HEAD or the working tree moves" {
  line=$(record)
  printf 'edit\n' >> change
  run recheck
  assert_skip "working tree"
  git checkout -q -- change
  run recheck
  [ "$output" = "CODEX_SCOPE=ok${line#*=recorded}" ]
  commit later
  run recheck
  assert_skip "HEAD moved"
}

@test "a local file at a path the diff deletes is skipped" {
  mkdir -p sub
  printf 'x\n' > 'sub/old name'
  commit add
  BASE=$(git rev-parse HEAD)
  git rm -q 'sub/old name'
  commit drop
  HEAD_OID=$(git rev-parse HEAD)
  write_pack
  mkdir -p sub
  cd sub
  line=$(record)
  [[ "$line" == "CODEX_SCOPE=recorded "* ]]
  printf 'local\n' > 'old name'
  run recheck
  assert_skip "deletes still exists"
  run start
  assert_skip "deletes still exists"
  # A link counts too, also one that points nowhere.
  rm 'old name'
  ln -s missing 'old name'
  run recheck
  assert_skip "deletes still exists"
  # An untracked file at any other path does not.
  rm 'old name'
  printf 'local\n' > other
  run recheck
  [[ "$output" == "CODEX_SCOPE=ok "* ]]
}

# Match codex-reviewer. BSD mktemp only replaces trailing Xs.
discard_fixture() {
  local base
  base=$(mktemp /tmp/council-codex-fenced-XXXXXX) || return 1
  if ! ln "$base" "$base.txt" || [ ! -f "$base.txt" ] || [ -L "$base.txt" ]; then
    rm -f "$base"
    return 1
  fi
  rm -f "$base"
  printf '%s\n' "$base.txt"
}

@test "discard removes only a path codex-reviewer mints" {
  fenced=$(discard_fixture)
  suffix=${fenced#/tmp/council-codex-fenced-}
  suffix=${suffix%.txt}
  bash "$SCOPE" discard "$suffix"
  [ ! -e "$fenced" ]
  ln -s "$PACK" "$fenced"
  for bad in "$suffix" "$PACK" "/../..$PACK" "ab/../" "abc" "abcdefg" ""; do
    run bash "$SCOPE" discard "$bad"
    [[ "$output" == *"did not remove"* ]] || { rm -f "$fenced"; return 1; }
  done
  [ -L "$fenced" ] && [ -f "$PACK" ]
  rm -f "$fenced"
}

@test "discard leaves a file that someone else owns" {
  fenced=$(discard_fixture)
  suffix=${fenced#/tmp/council-codex-fenced-}
  if [ "$(id -u)" -eq 0 ]; then
    chown 65534 "$fenced"
  else
    # Only fake the ownership predicate. A missing guard will delete the
    # disposable regular file and fail the assertion below.
    export BASH_ENV="$BATS_TEST_TMPDIR/foreign-owner"
    cat > "$BASH_ENV" <<'SH'
function [ {
  [[ "$1" != -O ]] || return 1
  builtin [ "$@"
}
SH
  fi
  run bash "$SCOPE" discard "${suffix%.txt}"
  [ -e "$fenced" ] || { echo "removed"; return 1; }
  rm -f "$fenced"
  [[ "$output" == *"did not remove"* ]]
}

# resolve <shell...> — run the shipped base resolution; prints its stdout.
resolve() {
  sed -n '/^\*\*`review` mode:\*\*/,/^  ```$/p' "$PACK_MD" \
    | sed -n '/^  ```bash$/,/^  ```$/p' | sed '1d;$d' > "$BATS_TEST_TMPDIR/resolve.sh"
  "$@" "$BATS_TEST_TMPDIR/resolve.sh"
}

@test "base resolution keeps the full upstream ref and fails loudly" {
  git update-ref refs/remotes/origin/main "$BASE"
  git update-ref refs/remotes/origin/topic "$BASE"
  commit next
  tip=$(git rev-parse HEAD)
  git branch release "$HEAD_OID"

  shells=("bash")
  if command -v zsh >/dev/null 2>&1; then
    shells+=("zsh -f" "zsh -f -o noclobber")
  elif [ -n "${CI:-}" ]; then
    echo "zsh not installed (required in CI)"; return 1
  fi
  for shell in "${shells[@]}"; do
    echo "# $shell"
    read -ra cmd <<< "$shell"
    git remote add other . 2>/dev/null || true
    git update-ref refs/remotes/other/team/topic "$HEAD_OID"
    git branch -q -u other/team/topic
    ARGUMENTS=review run resolve "${cmd[@]}"
    [ "$output" = "BASE_REF=$HEAD_OID"$'\n'"HEAD_OID=$tip" ]

    git update-ref -d refs/remotes/other/team/topic
    ARGUMENTS=review run resolve "${cmd[@]}"
    [ "$status" -ne 0 ]
    [[ "$output" == *"not available locally"* ]]
    # A tag that shares the branch name must not hide the missing upstream.
    git tag work
    ARGUMENTS=review run resolve "${cmd[@]}"
    [ "$status" -ne 0 ]
    [[ "$output" == *"upstream of work is not available"* ]]
    git tag -d work >/dev/null

    git branch --unset-upstream
    ARGUMENTS=review run resolve "${cmd[@]}"
    [[ "$output" == *"BASE_REF=$BASE"* ]]

    ARGUMENTS="review --base release --single-pass" run resolve "${cmd[@]}"
    [[ "$output" == *"BASE_REF=$HEAD_OID"* ]]
    for bad in missing --all release:log ""; do
      ARGUMENTS="review --base $bad" run resolve "${cmd[@]}"
      [ "$status" -ne 0 ]
    done
  done
}

@test "the branch's own pushed copy is not the default base" {
  local shell
  local -a shells=("bash") cmd
  if command -v zsh >/dev/null 2>&1; then shells+=("zsh -f -o noclobber"); fi
  git remote add origin .
  git checkout -qb feat/topic
  git update-ref refs/remotes/origin/trunk "$BASE"
  git update-ref refs/remotes/origin/feat/topic "$HEAD_OID"
  git branch -q -u origin/feat/topic
  for shell in "${shells[@]}"; do
    read -ra cmd <<< "$shell"
    # No default branch is known: say that only unpushed commits are reviewed.
    ARGUMENTS=review run resolve "${cmd[@]}"
    [[ "$output" == *"only unpushed commits"*"BASE_REF=$HEAD_OID"* ]] || { echo "$shell: $output"; return 1; }
    # With both branches available but no remote HEAD the fallback is
    # main, even if the remote's real default is trunk. --base overrides it.
    git update-ref refs/remotes/origin/main "$HEAD_OID"
    ARGUMENTS=review run resolve "${cmd[@]}"
    [[ "$output" == *"using refs/remotes/origin/main"*"BASE_REF=$HEAD_OID"* ]] || { echo "$shell: $output"; return 1; }
    ARGUMENTS="review --base origin/trunk" run resolve "${cmd[@]}"
    [ "$output" = "BASE_REF=$BASE"$'\n'"HEAD_OID=$HEAD_OID" ] || { echo "$shell: $output"; return 1; }
    git update-ref -d refs/remotes/origin/main
    git symbolic-ref refs/remotes/origin/HEAD refs/remotes/origin/trunk
    ARGUMENTS=review run resolve "${cmd[@]}"
    [[ "$output" == *"using refs/remotes/origin/trunk"*"BASE_REF=$BASE"* ]] || { echo "$shell: $output"; return 1; }
    # On the default branch, the upstream stays the base.
    git symbolic-ref refs/remotes/origin/HEAD refs/remotes/origin/feat/topic
    ARGUMENTS=review run resolve "${cmd[@]}"
    [ "$output" = "BASE_REF=$HEAD_OID"$'\n'"HEAD_OID=$HEAD_OID" ] || { echo "$shell: $output"; return 1; }
    git symbolic-ref --delete refs/remotes/origin/HEAD
  done
}

@test "the offline replay hands Codex only the packed diff" {
  run python3 "$ROOT/scripts/eval/model-swap/fixtures/claude-453-scope/replay.py" --require-scope
  echo "$output"
  [ "$status" -eq 0 ]
}

@test "a truncated diff stays on the captured commit when HEAD moves" {
  seq 20000 >numbers && git add numbers && commit big
  HEAD_OID=$(git rev-parse HEAD)
  awk '/^### Diff Truncation Algorithm/ { on = 1 }
    on && /^```bash$/ { inside = 1; next } inside && /^```$/ { exit } inside' \
    "$BATS_TEST_DIRNAME/../skills/council-patterns/SKILL.md" |
    sed "s/^BASE=.*/BASE='$BASE'/; s/^TIP=.*/TIP='$HEAD_OID'/" >"$BATS_TEST_TMPDIR/fence"
  run -0 bash "$BATS_TEST_TMPDIR/fence"
  [[ "$output" == *'numbers'*'truncated'* ]]
  local before=$output
  echo later >later && git add later && commit later
  run -0 bash "$BATS_TEST_TMPDIR/fence"
  [ "$output" = "$before" ]
}
