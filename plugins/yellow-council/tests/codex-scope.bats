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

# values <ok-line> — the four literals of that line.
values() { printf '%s\n' "$1" | sed -E 's/^CODEX_SCOPE=ok//; s/ [a-z]+=/ /g'; }

# record — run it with what `start` prints now, or with the ok line in $1.
record() {
  # shellcheck disable=SC2046
  bash "$SCOPE" record $(values "${1:-$(start)}") "$PACK"
}

# recheck — run `check` with the values of the recorded ok line in $line.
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
  [[ "$line" == "CODEX_SCOPE=ok base=$BASE head=$HEAD_OID diff="*" tree="* ]]
  run recheck
  [ "$output" = "$line" ]
}

@test "record skips when a file or HEAD changed while the pack was built" {
  begun=$(start)
  [ "$(record "$begun")" = "$begun" ]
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
  [[ "$output" == "CODEX_SCOPE=ok "* ]]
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

@test "check skips after HEAD or the working tree moves" {
  line=$(record)
  printf 'edit\n' >> change
  run recheck
  assert_skip "working tree"
  git checkout -q -- change
  run recheck
  [ "$output" = "$line" ]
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
  [[ "$line" == "CODEX_SCOPE=ok "* ]]
  printf 'local\n' > 'old name'
  run recheck
  assert_skip "deletes still exists"
  run start
  assert_skip "deletes still exists"
}

@test "discard removes only a path codex-reviewer mints" {
  fenced=$(mktemp /tmp/council-codex-fenced-XXXXXX.txt)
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
