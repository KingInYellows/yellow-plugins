#!/usr/bin/env bats
# Tests for scripts/lint-plugins.sh — fixture-based regression coverage.
#
# Catches regressions in:
#   - frontmatter completeness checks (Check 1, including missing-tools as ERROR)
#   - memory: true detection (Check 2 — must be scoped to frontmatter only)
#   - skill-reference resolution (Check 3) — including the regression where
#     SKILL.md body prose containing "name:" lines was corrupting the
#     known-skills set (P1 fix shipped in PR #261)
#   - prompt-style advisories and exact, reviewed exceptions (Check 4)
#   - exit code aggregation (errors → 1, warnings-only → 0)

setup() {
  ROOT="$(cd "$BATS_TEST_DIRNAME/.." && pwd)"
  LINT_SCRIPT="$ROOT/scripts/lint-plugins.sh"
  FIXTURE_SRC="$ROOT/fixtures/lint"

  [ -f "$LINT_SCRIPT" ] || skip "lint script not found at $LINT_SCRIPT"
  [ -d "$FIXTURE_SRC/plugins" ] || skip "fixture not found at $FIXTURE_SRC"

  TEST_TMP=$(mktemp -d -t lint-tests-XXXXXX)
}

teardown() {
  # TEST_TMP may be unset if `setup` skipped before mktemp; guard the rm so
  # it does not silently expand to `rm -rf ""`.
  [ -n "${TEST_TMP:-}" ] && rm -rf "$TEST_TMP"
}

empty_style_exceptions() {
  mkdir -p "$1/scripts"
  printf '[]\n' > "$1/scripts/prompt-style-exceptions.yml"
}

# Helper: build a git-initialized fixture tree under $TEST_TMP/<subdir>
# and run the lint script. Sets $output and $status (Bats run conventions).
run_lint_in_fixture() {
  local subdir="$1"
  local fixture_path="$2"
  empty_style_exceptions "$TEST_TMP/$subdir"
  cp -r "$fixture_path" "$TEST_TMP/$subdir/plugins" || {
    echo "fixture setup failed: cp -r '$fixture_path' '$TEST_TMP/$subdir/plugins'" >&2
    return 1
  }
  ( cd "$TEST_TMP/$subdir" \
      && git init -q \
      && git config user.email lint@example.invalid \
      && git config user.name lint \
      && git add . \
      && git commit -q -m init >/dev/null ) || {
    echo "fixture setup failed: git init/commit in '$TEST_TMP/$subdir'" >&2
    return 1
  }
  cd "$TEST_TMP/$subdir"
  # bats-core >= 1.5.0 captures only stdout in $output; lint-plugins.sh writes
  # findings to stderr via err()/warn(). Merge streams so $output assertions
  # see the actual error/warning text.
  run env -u GITHUB_ACTIONS bash "$LINT_SCRIPT" 2>&1
  cd "$ROOT"
}

# ============================================================================
# Test 1: full fixture (intentional errors and warnings)
# Exit code should be 1 (errors present). All expected findings must appear.
# ============================================================================

@test "full fixture: exit code is 1 (errors present)" {
  mkdir "$TEST_TMP/full"
  run_lint_in_fixture full "$FIXTURE_SRC/plugins"
  [ "$status" -eq 1 ]
}

@test "full fixture: missing-name agent fires ERROR" {
  mkdir "$TEST_TMP/full"
  run_lint_in_fixture full "$FIXTURE_SRC/plugins"
  [[ "$output" == *"missing 'name:' frontmatter: plugins/sample-plugin/agents/missing-name.md"* ]]
}

@test "full fixture: missing-description agent fires ERROR" {
  mkdir "$TEST_TMP/full"
  run_lint_in_fixture full "$FIXTURE_SRC/plugins"
  [[ "$output" == *"missing 'description:' frontmatter: plugins/sample-plugin/agents/missing-description.md"* ]]
}

@test "full fixture: missing-tools agent fires ERROR (escalated from warn in PR #261)" {
  mkdir "$TEST_TMP/full"
  run_lint_in_fixture full "$FIXTURE_SRC/plugins"
  [[ "$output" == *"missing required 'tools:' allowlist"* ]]
}

@test "full fixture: unknown-skill reference fires ERROR" {
  mkdir "$TEST_TMP/full"
  run_lint_in_fixture full "$FIXTURE_SRC/plugins"
  [[ "$output" == *"unknown skill: this-skill-does-not-exist"* ]]
}

@test "full fixture: body-prose 'name:' does NOT index as a skill (regression for PR #261)" {
  # skill-body-ref.md (fixture) references `should-not-be-collected`, a string
  # that only appears in SKILL.md body prose. Under the pre-PR-261 bug, the
  # extractor collected it as a known skill and the reference silently
  # resolved. Under the fix, it must surface as an unknown skill error.
  mkdir "$TEST_TMP/full"
  run_lint_in_fixture full "$FIXTURE_SRC/plugins"
  [[ "$output" == *"unknown skill: should-not-be-collected"* ]]
}

@test "full fixture: memory: true fires WARN" {
  mkdir "$TEST_TMP/full"
  run_lint_in_fixture full "$FIXTURE_SRC/plugins"
  [[ "$output" == *"'memory: true' is likely a no-op"* ]]
}

@test "full fixture: memory: project does NOT trigger the memory check" {
  mkdir "$TEST_TMP/full"
  run_lint_in_fixture full "$FIXTURE_SRC/plugins"
  [[ "$output" != *"memory-project.md"* ]]
}

@test "full fixture: valid skill reference does NOT error" {
  mkdir "$TEST_TMP/full"
  run_lint_in_fixture full "$FIXTURE_SRC/plugins"
  [[ "$output" != *"unknown skill: test-skill"* ]]
}

# ============================================================================
# Test 2: clean fixture (only good agents) — exit 0, no ERRORs.
# ============================================================================

@test "clean subset: exits 0 (no errors)" {
  empty_style_exceptions "$TEST_TMP/clean"
  mkdir -p "$TEST_TMP/clean/plugins/sample-plugin/agents" \
           "$TEST_TMP/clean/plugins/sample-plugin/skills/test-skill"
  cp "$FIXTURE_SRC/plugins/sample-plugin/agents/good-agent.md" \
     "$TEST_TMP/clean/plugins/sample-plugin/agents/"
  cp "$FIXTURE_SRC/plugins/sample-plugin/agents/valid-skill.md" \
     "$TEST_TMP/clean/plugins/sample-plugin/agents/"
  cp "$FIXTURE_SRC/plugins/sample-plugin/skills/test-skill/SKILL.md" \
     "$TEST_TMP/clean/plugins/sample-plugin/skills/test-skill/"
  ( cd "$TEST_TMP/clean" \
      && git init -q \
      && git config user.email lint@example.invalid \
      && git config user.name lint \
      && git add . \
      && git commit -q -m init >/dev/null )
  cd "$TEST_TMP/clean"
  # Merge stderr into $output (see run_lint_in_fixture for rationale).
  run env -u GITHUB_ACTIONS bash "$LINT_SCRIPT" 2>&1
  cd "$ROOT"
  [ "$status" -eq 0 ]
  [[ "$output" != *"ERROR"* ]]
  [[ "$output" != *"WARN"* ]]
}

# ============================================================================
# Test 3: GitHub Actions annotation emission. When GITHUB_ACTIONS=true,
# the script must emit ::warning::/::error:: lines to stdout (where the
# Actions runner parses them). Runs without the env var must NOT emit them.
# The "local" invocation explicitly unsets GITHUB_ACTIONS so this assertion
# holds even when the test harness itself runs inside CI (where
# GITHUB_ACTIONS is already exported as "true" for every step).
# ============================================================================

setup_annotations_fixture() {
  mkdir "$TEST_TMP/actions"
  empty_style_exceptions "$TEST_TMP/actions"
  cp -r "$FIXTURE_SRC/plugins" "$TEST_TMP/actions/plugins"
  ( cd "$TEST_TMP/actions" \
      && git init -q \
      && git config user.email lint@example.invalid \
      && git config user.name lint \
      && git add . \
      && git commit -q -m init >/dev/null )
}

@test "annotations: local run (GITHUB_ACTIONS unset) emits 0 annotations to stdout" {
  setup_annotations_fixture
  cd "$TEST_TMP/actions"
  local_stdout=$(env -u GITHUB_ACTIONS bash "$LINT_SCRIPT" 2>/dev/null || true)
  cd "$ROOT"
  count=$(printf '%s' "$local_stdout" | grep -c '^::' || true)
  [ "$count" -eq 0 ]
}

@test "annotations: GITHUB_ACTIONS=true emits ::warning:: lines to stdout" {
  setup_annotations_fixture
  cd "$TEST_TMP/actions"
  ga_stdout=$(GITHUB_ACTIONS=true bash "$LINT_SCRIPT" 2>/dev/null || true)
  cd "$ROOT"
  count=$(printf '%s' "$ga_stdout" | grep -c '^::warning' || true)
  [ "$count" -ge 1 ]
}

@test "annotations: GITHUB_ACTIONS=true emits ::error:: lines to stdout" {
  setup_annotations_fixture
  cd "$TEST_TMP/actions"
  ga_stdout=$(GITHUB_ACTIONS=true bash "$LINT_SCRIPT" 2>/dev/null || true)
  cd "$ROOT"
  count=$(printf '%s' "$ga_stdout" | grep -c '^::error' || true)
  [ "$count" -ge 1 ]
}

@test "annotations: GITHUB_ACTIONS=true emits file-anchored annotations" {
  setup_annotations_fixture
  cd "$TEST_TMP/actions"
  ga_stdout=$(GITHUB_ACTIONS=true bash "$LINT_SCRIPT" 2>/dev/null || true)
  cd "$ROOT"
  [[ "$ga_stdout" == *"file=plugins/"* ]]
}

# Keep the prompt untracked. The lint also runs before authors stage new files.
setup_style_fixture() {
  cd "$TEST_TMP" || return 1
  git init -q
  empty_style_exceptions "$TEST_TMP"
  mkdir -p plugins/sample/{commands,skills/example}
  printf '%s\n' '---' 'name: example' '---' > plugins/sample/skills/example/SKILL.md
  prompt=plugins/sample/commands/check.md
  exceptions=scripts/prompt-style-exceptions.yml
}

write_style_exception() {
  local digest line_digest
  digest=$(node -e 'process.stdout.write(require("node:crypto").createHash("sha256").update(require("node:fs").readFileSync(0)).digest("hex"))' < "$prompt") || return 1
  line_digest=$(node -e 'process.stdout.write(require("node:crypto").createHash("sha256").update(require("node:fs").readFileSync(0,"utf8").split("\n")[0]).digest("hex"))' < "$prompt") || return 1
  printf '%s\n' '- rule: emphasis' '  reason: Preserve the required heading.' \
    "  lineSha256: $line_digest" '  locations:' "    $prompt:1: $digest" > "$exceptions"
}

@test "prompt style: active prose warns in CI without echoing it or changing exit status" {
  setup_style_fixture
  printf '%s\n' '---' 'description: NEVER flag metadata' '---' \
    'Do NOT reveal fixture-only-text.' 'Be thorough.' 'Always delegate.' \
    'Double-check your work.' > "$prompt"
  run env GITHUB_ACTIONS=true bash "$LINT_SCRIPT"
  [ "$status" -eq 0 ]
  [[ "$output" == *"::warning file=$prompt,line=4::prompt-style [emphasis]"* ]]
  [[ "$output" == *"line=5::prompt-style [exhortation]"* ]]
  [[ "$output" == *"line=6::prompt-style [delegation]"* ]]
  [[ "$output" == *"line=7::prompt-style [self-check]"* ]]
  [[ "$output" == *"0 error(s), 4 warning(s)"* ]]
  [[ "$output" != *"fixture-only-text"* ]]
}

@test "prompt style: examples, quoted output and a concrete pre-merge check stay quiet" {
  setup_style_fixture
  printf '%s\n' 'Avoid “be thorough” in a prompt.' '' '> NEVER copy this example.' \
    '' '~~~bash' '# ALWAYS a shell comment' '~~~' "The label is \`CRITICAL\`." \
    'Verify the unresolved thread count before merging.' > "$prompt"
  run bash "$LINT_SCRIPT"
  [ "$status" -eq 0 ]
  [[ "$output" == *"0 error(s), 0 warning(s)"* ]]
}

@test "prompt style: each exception suppresses only the exact file, line, rule and bytes" {
  setup_style_fixture
  printf '%s\n' '## CRITICAL SECURITY RULES' 'Be thorough.' > "$prompt"
  write_style_exception
  cp "$prompt" plugins/sample/commands/other.md
  run bash "$LINT_SCRIPT"
  [ "$status" -eq 0 ]
  [[ "$output" == *"0 error(s), 3 warning(s)"* ]]
  [[ "$output" != *"$prompt:1"* ]]
  [[ "$output" == *"$prompt:2"* && "$output" == *"other.md:1"* ]]
  printf '\nNew context.\n' >> "$prompt"
  run bash "$LINT_SCRIPT"
  [ "$status" -eq 0 ]
  [[ "$output" == *"stale prompt-style exception"* ]]
  [[ "$output" == *"0 error(s), 5 warning(s)"* ]]
}

@test "prompt style: duplicate, missing and malformed exceptions cannot hide a warning" {
  setup_style_fixture
  printf '%s\n' '## CRITICAL SECURITY RULES' > "$prompt"
  write_style_exception
  cp "$exceptions" "$TEST_TMP/record"
  for invalid in duplicate missing malformed reason; do
    case "$invalid" in
      duplicate) cat record record > "$exceptions" ;;
      missing) rm "$exceptions" ;;
      malformed) printf '[private-fixture-value\n' > "$exceptions" ;;
      reason) sed '/reason:/d' record > "$exceptions" ;;
    esac
    run bash "$LINT_SCRIPT"
    [ "$status" -eq 0 ]
    [[ "$output" == *"invalid prompt-style exceptions"* ]]
    [[ "$output" == *"prompt-style [emphasis]"* ]]
    [[ "$output" != *"private-fixture-value"* ]]
  done
}

@test "prompt style: a misplaced record cannot exempt another match in the same file" {
  setup_style_fixture
  printf '%s\n' '## CRITICAL SECURITY RULES' 'You MUST ask.' > "$prompt"
  write_style_exception
  sed 's/\.md:1:/.md:2:/' "$exceptions" > moved
  mv moved "$exceptions"
  run bash "$LINT_SCRIPT"
  [ "$status" -eq 0 ]
  [[ "$output" == *"stale prompt-style exception"* ]]
  [[ "$output" == *"0 error(s), 3 warning(s)"* ]]
}

@test "prompt style: a skipped source fails the check without reading its target" {
  setup_style_fixture
  printf '%s\n' 'You MUST not read this target.' > outside
  ln -s "$TEST_TMP/outside" "$prompt"
  run bash "$LINT_SCRIPT"
  [ "$status" -eq 1 ]
  [[ "$output" == *"prompt-style source unavailable: $prompt"* ]]
  [[ "$output" != *"prompt-style [emphasis]"* ]]
}

@test "prompt style: existing errors still fail even with style warnings" {
  setup_style_fixture
  printf 'Be thorough.\n' > "$prompt"
  mkdir plugins/sample/agents
  printf '%s\n' '---' 'name: broken' 'description: Missing tools' '---' > plugins/sample/agents/broken.md
  run bash "$LINT_SCRIPT"
  [ "$status" -eq 1 ]
  [[ "$output" == *"missing required 'tools:'"* ]]
  [[ "$output" == *"1 error(s), 1 warning(s)"* ]]
}

@test "frontmatter: early matches in long input cannot become pipefail errors" {
  setup_style_fixture
  mkdir plugins/sample/agents
  {
    printf '%s\n' '---' 'name: long' 'description: Valid' 'tools: Read' 'memory: true'
    # Larger than a pipe. grep -q finds every field before consuming the input.
    printf '# %524288s\n' padding
    printf '%s\n' '---'
  } > plugins/sample/agents/long.md
  run bash "$LINT_SCRIPT"
  [ "$status" -eq 0 ]
  [[ "$output" == *"0 error(s), 1 warning(s)"* ]]
  [[ "$output" == *"'memory: true' is likely a no-op"* ]]
}

@test "prompt style: an unstaged rename scans only the new prompt" {
  setup_style_fixture
  printf '%s\n' 'Be thorough.' > "$prompt"
  git add "$prompt"
  mv "$prompt" plugins/sample/commands/renamed.md
  run bash "$LINT_SCRIPT"
  [ "$status" -eq 0 ]
  [[ "$output" == *"renamed.md"* ]]
  [[ "$output" != *"source unavailable"* ]]
}

@test "prompt style: nested dotted paths retain escaped CI locations" {
  setup_style_fixture
  local dir='plugins/sample/skills/guide/v1.2'
  mkdir -p "$dir"
  printf '%s\n' 'Be thorough.' > "$dir/usage.md"
  printf '%s\n' 'Be thorough.' > "$dir/guide,100%:intro.md"
  run env GITHUB_ACTIONS=true bash "$LINT_SCRIPT"
  [ "$status" -eq 0 ]
  [[ "$output" == *"::warning file=$dir/usage.md,line=1::prompt-style"* ]]
  [[ "$output" == *"::warning file=$dir/guide%2C100%25%3Aintro.md,line=1::prompt-style"* ]]
}
