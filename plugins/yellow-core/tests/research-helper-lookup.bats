#!/usr/bin/env bats
# Smoke tests for lib/run-research-helper.sh resolving yellow-research
# cache helpers across source siblings and versioned marketplace cache installs.

setup() {
  PLUGIN_DIR="$(cd "$(dirname "$BATS_TEST_FILENAME")/.." && pwd -P)"
  RUNNER="$PLUGIN_DIR/lib/run-research-helper.sh"
  AGENT_MD="$PLUGIN_DIR/agents/research/best-practices-researcher.md"
  RESEARCH_PLUGIN="$(cd "$PLUGIN_DIR/../yellow-research" && pwd -P)"
  TMP="$(mktemp -d)"
  # macOS can hand out /var/... while pwd -P and Git see /private/var/...
  TMP="$(cd -P -- "$TMP" && pwd -P)"
  export CLAUDE_CONFIG_DIR="$TMP/config"
  export CLAUDE_PLUGIN_DATA="$TMP/yellow-core-data"
  mkdir -p "$CLAUDE_CONFIG_DIR/plugins/data" "$CLAUDE_PLUGIN_DATA"
  # Only the offline plugin-state query is allowed. Never call the host CLI
  # or invoke the research agent's network fallback on a cache miss.
  mkdir -p "$TMP/bin"
  export PATH="$TMP/bin:$PATH"
  export LIST_JSON='[{"id":"yellow-research@yellow-plugins","scope":"user","enabled":true},
                     {"id":"yellow-research@z-market","scope":"user","enabled":true},
                     {"id":"yellow-research@inline","scope":"session","enabled":true}]'
  cat >"$TMP/bin/claude" <<'STUB'
#!/usr/bin/env bash
[ "$*" = 'plugin list --json' ] || exit 1
printf '%s\n' "$PWD" >>"$LIST_LOG"
if [ "$PWD" = "$SESSION_DIR" ]; then
  printf '%s\n' "${SESSION_JSON-$LIST_JSON}"
  exit "$SESSION_STATUS"
fi
[ -z "$EXPECT_ROOT" ] || [ "$PWD" = "$EXPECT_ROOT" ] || exit 1
printf '%s\n' "$LIST_JSON"
exit "$LIST_STATUS"
STUB
  export EXPECT_ROOT="" LIST_STATUS=0 LIST_LOG="$TMP/queries"
  export SESSION_DIR="" SESSION_STATUS=0
  unset SESSION_JSON
  LIST_JSON=$(jq --arg path "$TMP/repo/plugins/yellow-research" '.[2].installPath = $path' <<<"$LIST_JSON")
  chmod +x "$TMP/bin/claude"
  unset CLAUDE_PLUGIN_ROOT CLAUDE_PROJECT_DIR
}

teardown() {
  unset CLAUDE_CONFIG_DIR CLAUDE_PLUGIN_DATA CLAUDE_PLUGIN_ROOT CLAUDE_PROJECT_DIR
  [ -n "${TMP:-}" ] && [ -d "$TMP" ] && rm -rf "$TMP"
  return 0
}

make_stub_helper() {
  local dir="$1" name="$2" label="$3"
  mkdir -p "$dir/scripts"
  cat >"$dir/scripts/$name" <<EOF
#!/usr/bin/env bash
printf '%s:%s\n' "$label" "\$*"
EOF
  chmod +x "$dir/scripts/$name"
}

@test "best-practices-researcher.md uses run-research-helper.sh without ../yellow-research paths" {
  grep -F 'lib/run-research-helper.sh"' "$AGENT_MD"
  grep -F 'lc-cache-lookup ' "$AGENT_MD"
  grep -F 'lc-cache-lookup-docs ' "$AGENT_MD"
  grep -F 'lc-cache-write ' "$AGENT_MD"
  run grep -F '../yellow-research/scripts/' "$AGENT_MD"
  [ "$status" -eq 1 ]
  run grep -F '${CLAUDE_PLUGIN_ROOT}/../yellow-research' "$AGENT_MD"
  [ "$status" -eq 1 ]
}

@test "resolves newest numeric version in marketplace cache over adjacent folder" {
  local core_root="$TMP/cache/yellow-plugins/yellow-core/2.18.1"
  mkdir -p "$core_root" "$TMP/cache/yellow-plugins/yellow-research"
  make_stub_helper "$core_root/yellow-research" lc-cache-lookup wrong-adjacent
  make_stub_helper "$TMP/cache/yellow-plugins/yellow-research/1.4.0" lc-cache-lookup v140
  make_stub_helper "$TMP/cache/yellow-plugins/yellow-research/1.5.2" lc-cache-lookup v152

  export CLAUDE_PLUGIN_ROOT="$core_root"
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ "$output" = "v152:react" ]
}

@test "an enabled installPath selects the active cache version without a registry" {
  export CLAUDE_PLUGIN_ROOT="$TMP/cache/yellow-plugins/yellow-core/2.18.1"
  local res="$TMP/cache/yellow-plugins/yellow-research"
  mkdir -p "$CLAUDE_PLUGIN_ROOT"
  make_stub_helper "$res/1.4.0" lc-cache-lookup active
  make_stub_helper "$res/1.5.2" lc-cache-lookup stale
  ln -s "$res/1.4.0" "$TMP/active"
  LIST_JSON=$(jq -n --arg path "$TMP/active" \
    '[{id:"yellow-research@yellow-plugins",scope:"managed",enabled:true,installPath:$path}]')
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ "$output" = "active:react" ]
}

@test "an install from before the scripts move still resolves its bin helpers" {
  export CLAUDE_PLUGIN_ROOT="$TMP/cache/yellow-plugins/yellow-core/2.18.1"
  local res="$TMP/cache/yellow-plugins/yellow-research"
  mkdir -p "$CLAUDE_PLUGIN_ROOT"
  make_stub_helper "$res/1.4.0" lc-cache-lookup old
  mv "$res/1.4.0/scripts" "$res/1.4.0/bin"
  # Version scan, without a registry or an installPath.
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ "$output" = "old:react" ]
  # Active registry version.
  jq -n --arg path "$res/1.4.0" \
    '{plugins:{"yellow-research@yellow-plugins":[{scope:"user",installPath:$path}]}}' \
    >"$CLAUDE_CONFIG_DIR/plugins/installed_plugins.json"
  run bash "$RUNNER" lc-cache-lookup react
  [ "$output" = "old:react" ]
  # Enabled installPath.
  LIST_JSON=$(jq -n --arg path "$res/1.4.0" \
    '[{id:"yellow-research@yellow-plugins",scope:"user",enabled:true,installPath:$path}]')
  run bash "$RUNNER" lc-cache-lookup react
  [ "$output" = "old:react" ]
  # scripts/ wins when an install has both.
  make_stub_helper "$res/1.4.0" lc-cache-lookup new
  run bash "$RUNNER" lc-cache-lookup react
  [ "$output" = "new:react" ]
}

@test "a missing, malformed or foreign enabled path cannot fall back to the cache" {
  export CLAUDE_PLUGIN_ROOT="$TMP/cache/yellow-plugins/yellow-core/2.18.1"
  local res="$TMP/cache/yellow-plugins/yellow-research" path
  mkdir -p "$CLAUDE_PLUGIN_ROOT" "$res/1.3.0"
  make_stub_helper "$res/1.5.2" lc-cache-write stale
  make_stub_helper "$TMP/foreign" lc-cache-write foreign
  for path in "$res/gone" "$res/1.3.0" "$TMP/foreign" "" "relative" "$res/1.5.2"$'\n'; do
    LIST_JSON=$(jq -n --arg path "$path" \
      '[{id:"yellow-research@yellow-plugins",scope:"user",enabled:true,installPath:$path}]')
    run bash "$RUNNER" lc-cache-write react
    [ "$status" -eq 0 ]
    [ -z "$output" ]
  done
}

@test "honors active install version in installed_plugins.json over newer cache dir" {
  command -v jq >/dev/null 2>&1 || skip "jq not installed"
  local core_root="$TMP/cache/yellow-plugins/yellow-core/2.18.1"
  local v140="$TMP/cache/yellow-plugins/yellow-research/1.4.0"
  local v152="$TMP/cache/yellow-plugins/yellow-research/1.5.2"
  mkdir -p "$core_root" "$TMP/project"
  make_stub_helper "$v140" lc-cache-lookup active-140
  make_stub_helper "$v152" lc-cache-lookup orphaned-152

  jq -n --arg p140 "$v140" --arg proj "$TMP/project" \
    '{plugins: {"yellow-research@yellow-plugins": [{scope: "project", projectPath: $proj, installPath: $p140}]}}' \
    >"$CLAUDE_CONFIG_DIR/plugins/installed_plugins.json"

  export CLAUDE_PLUGIN_ROOT="$core_root"
  cd "$TMP/project"
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ -z "$output" ]
  LIST_JSON=$(jq -n --arg p "$TMP/project" '[{id:"yellow-research@yellow-plugins",scope:"project",projectPath:$p,enabled:true}]')
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ "$output" = "active-140:react" ]
}

@test "does not execute cached helpers when registry excludes current workspace scope" {
  command -v jq >/dev/null 2>&1 || skip "jq not installed"
  local core_root="$TMP/cache/yellow-plugins/yellow-core/2.18.1"
  local v152="$TMP/cache/yellow-plugins/yellow-research/1.5.2"
  mkdir -p "$core_root" "$TMP/other-repo" "$TMP/active-repo"
  make_stub_helper "$v152" lc-cache-lookup out-of-scope

  jq -n --arg p152 "$v152" --arg proj "$TMP/other-repo" \
    '{plugins: {"yellow-research@yellow-plugins": [{scope: "project", projectPath: $proj, installPath: $p152}]}}' \
    >"$CLAUDE_CONFIG_DIR/plugins/installed_plugins.json"

  export CLAUDE_PLUGIN_ROOT="$core_root"
  cd "$TMP/active-repo"
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ -z "$output" ]
}

@test "resolves source-tree sibling yellow-research scripts" {
  local core_root="$TMP/repo/plugins/yellow-core"
  local res_root="$TMP/repo/plugins/yellow-research"
  mkdir -p "$core_root"
  make_stub_helper "$res_root" lc-cache-lookup sibling-src

  export CLAUDE_PLUGIN_ROOT="$core_root"
  run bash "$RUNNER" lc-cache-lookup zod
  [ "$status" -eq 0 ]
  [ "$output" = "sibling-src:zod" ]
}

@test "exits 0 silently when yellow-research is missing or helper name is disallowed" {
  local core_root="$TMP/cache/yellow-plugins/yellow-core/2.18.1"
  mkdir -p "$core_root"
  make_stub_helper "$TMP/cache/yellow-plugins/yellow-research/1.5.2" evil bad

  export CLAUDE_PLUGIN_ROOT="$core_root"
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ -z "$output" ]

  run bash "$RUNNER" ../evil arg
  [ "$status" -eq 0 ]
  [ -z "$output" ]
}

@test "reads and writes yellow-research plugin data dir even when inherited CLAUDE_PLUGIN_DATA is yellow-core or unset" {
  command -v jq >/dev/null 2>&1 || skip "jq not installed"
  local core_root="$TMP/cache/yellow-plugins/yellow-core/2.18.1"
  local res_root="$TMP/cache/yellow-plugins/yellow-research/1.5.2"
  local res_data="$CLAUDE_CONFIG_DIR/plugins/data/yellow-research-yellow-plugins"
  mkdir -p "$core_root" "$res_root/scripts" "$res_root/hooks/lib" "$res_data" "$TMP/work"
  cp "$RESEARCH_PLUGIN/scripts/lc-cache-lookup" "$res_root/scripts/"
  cp "$RESEARCH_PLUGIN/scripts/lc-cache-lookup-docs" "$res_root/scripts/"
  cp "$RESEARCH_PLUGIN/scripts/lc-cache-write" "$res_root/scripts/"
  cp "$RESEARCH_PLUGIN/hooks/lib/context7-cache.sh" "$res_root/hooks/lib/"
  chmod +x "$res_root/scripts/lc-cache-lookup" "$res_root/scripts/lc-cache-lookup-docs" "$res_root/scripts/lc-cache-write"

  export CLAUDE_PLUGIN_ROOT="$core_root"
  export CLAUDE_PROJECT_DIR="$TMP/work"
  # Seed cache inside yellow-research's data dir (unset CLAUDE_PLUGIN_DATA).
  unset CLAUDE_PLUGIN_DATA
  run bash "$RUNNER" lc-cache-write tier1 prewarmed /owner/prewarmed
  [ "$status" -eq 0 ]

  # Invoke from yellow-core context (CLAUDE_PLUGIN_DATA pointing at yellow-core-data).
  export CLAUDE_PLUGIN_DATA="$TMP/yellow-core-data"
  run bash "$RUNNER" lc-cache-lookup prewarmed
  [ "$status" -eq 0 ]
  [ "$output" = "/owner/prewarmed" ]

  printf '# Hooks Docs\nuseEffect reference\n' >"$TMP/docs.md"
  run bash "$RUNNER" lc-cache-write tier2 /owner/prewarmed hooks "$TMP/docs.md"
  [ "$status" -eq 0 ]

  run bash "$RUNNER" lc-cache-lookup-docs /owner/prewarmed hooks
  [ "$status" -eq 0 ]
  [[ "$output" == *"useEffect reference"* ]]

  # Verify yellow-core-data remained completely untouched and research dir holds cache.
  [ -z "$(ls -A "$TMP/yellow-core-data")" ]
  [ -n "$(ls -A "$res_data")" ]
}

make_data_echo_helper() {
  local dir="$1" name="$2"
  mkdir -p "$dir/scripts"
  cat >"$dir/scripts/$name" <<'EOF2'
#!/usr/bin/env bash
printf '%s\n' "${CLAUDE_PLUGIN_DATA##*/}"
EOF2
  chmod +x "$dir/scripts/$name"
}

@test "uses the resolved marketplace's data dir when several marketplaces have one" {
  local core_root="$TMP/cache/z-market/yellow-core/2.18.1"
  mkdir -p "$core_root" \
    "$CLAUDE_CONFIG_DIR/plugins/data/yellow-research-a-market" \
    "$CLAUDE_CONFIG_DIR/plugins/data/yellow-research-z-market"
  make_data_echo_helper "$TMP/cache/z-market/yellow-research/1.5.2" lc-cache-lookup

  export CLAUDE_PLUGIN_ROOT="$core_root"
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ "$output" = "yellow-research-z-market" ]
}

@test "fails closed when the in-scope registry entry points at another cache" {
  command -v jq >/dev/null 2>&1 || skip "jq not installed"
  local core_root="$TMP/cache/yellow-plugins/yellow-core/2.18.1"
  local v152="$TMP/cache/yellow-plugins/yellow-research/1.5.2"
  local elsewhere="$TMP/elsewhere/yellow-research/1.4.0"
  mkdir -p "$core_root" "$elsewhere" "$TMP/project"
  make_stub_helper "$v152" lc-cache-lookup not-registered

  jq -n --arg p "$elsewhere" \
    '{plugins: {"yellow-research@yellow-plugins": [{scope: "user", installPath: $p}]}}' \
    >"$CLAUDE_CONFIG_DIR/plugins/installed_plugins.json"

  export CLAUDE_PLUGIN_ROOT="$core_root"
  cd "$TMP/project"
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ -z "$output" ]
}

@test "matches install scope against CLAUDE_PROJECT_DIR when cwd is elsewhere" {
  command -v jq >/dev/null 2>&1 || skip "jq not installed"
  local core_root="$TMP/cache/yellow-plugins/yellow-core/2.18.1"
  local v140="$TMP/cache/yellow-plugins/yellow-research/1.4.0"
  mkdir -p "$core_root" "$TMP/project" "$TMP/worktree"
  make_stub_helper "$v140" lc-cache-lookup project-140

  jq -n --arg p140 "$v140" --arg proj "$TMP/project" \
    '{plugins: {"yellow-research@yellow-plugins": [{scope: "project", projectPath: $proj, installPath: $p140}]}}' \
    >"$CLAUDE_CONFIG_DIR/plugins/installed_plugins.json"

  export CLAUDE_PLUGIN_ROOT="$core_root"
  export CLAUDE_PROJECT_DIR="$TMP/project"
  export EXPECT_ROOT="$CLAUDE_PROJECT_DIR"
  cd "$TMP/worktree"
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ -z "$output" ]
  LIST_JSON=$(jq -n --arg p "$CLAUDE_PROJECT_DIR" '[{id:"yellow-research@yellow-plugins",scope:"project",projectPath:$p,enabled:true}]')
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ "$output" = "project-140:react" ]
}

@test "disabled research never runs a cached reader or writer with or without a registry" {
  export CLAUDE_PLUGIN_ROOT="$TMP/cache/yellow-plugins/yellow-core/2.18.1"
  local res="$TMP/cache/yellow-plugins/yellow-research/1.4.0"
  local registry="$CLAUDE_CONFIG_DIR/plugins/installed_plugins.json" helper pass
  export LIST_JSON='[{"id":"yellow-research@yellow-plugins","scope":"user","enabled":false},
                     {"id":"yellow-research@another","scope":"user","enabled":true}]'
  mkdir -p "$CLAUDE_PLUGIN_ROOT" "$res/scripts"
  jq -n --arg dir "$res" '{plugins: {"yellow-research@yellow-plugins": [{scope:"user",installPath:$dir}]}}' >"$registry"
  export TOUCHED="$TMP/touched"
  for helper in lc-cache-lookup lc-cache-lookup-docs lc-cache-write; do
    printf '%s\n' 'touch "$TOUCHED"' 'echo should-never-run' >"$res/scripts/$helper"
  done
  for pass in registered fallback; do
    if [ "$pass" = fallback ]; then rm "$registry"; fi
    for helper in lc-cache-lookup lc-cache-lookup-docs lc-cache-write; do
      run bash "$RUNNER" "$helper" react
      [ "$status" -eq 0 ]
      [ -z "$output" ]
      [ ! -e "$TOUCHED" ]
    done
  done
}

@test "missing, malformed, ambiguous and failed plugin-state reads are silent misses" {
  export CLAUDE_PLUGIN_ROOT="$TMP/cache/yellow-plugins/yellow-core/2.18.1"
  mkdir -p "$CLAUDE_PLUGIN_ROOT"
  make_stub_helper "$TMP/cache/yellow-plugins/yellow-research/1.4.0" lc-cache-lookup stale
  for LIST_JSON in '' 'invalid' '[]' '{"enabled":true}' \
    '[{"id":"yellow-research@other","scope":"user","enabled":true}]' \
    '[{"id":"yellow-research@yellow-plugins","scope":"user"}]' \
    '[{"id":"yellow-research@yellow-plugins","scope":"user","enabled":"true"}]' \
    '[{"id":"yellow-research@yellow-plugins","enabled":true}]' \
    '[{"id":"yellow-research@yellow-plugins","enabled":true,"scope":null}]' \
    '[{"id":"yellow-research@yellow-plugins","enabled":true,"scope":"unknown","projectPath":"/other"}]' \
    '[{"id":"yellow-research@yellow-plugins","enabled":true,"scope":"user","installPath":null}]' \
    '[{"id":"yellow-research@yellow-plugins","scope":"user","enabled":true},{"id":"yellow-research@yellow-plugins","scope":"user","enabled":false}]' \
    '[] [{"id":"yellow-research@yellow-plugins","scope":"user","enabled":true}]'; do
    run bash "$RUNNER" lc-cache-lookup react
    [ "$status" -eq 0 ]
    [ -z "$output" ]
  done
  export LIST_JSON='[{"id":"yellow-research@yellow-plugins","scope":"user","enabled":true}]' LIST_STATUS=1
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ -z "$output" ]
}

@test "queries the root plus a distinct explicit session, resolving symlinks physically" {
  export EXPECT_ROOT="$TMP/project"
  export CLAUDE_PLUGIN_ROOT="$TMP/cache/yellow-plugins/yellow-core/2.18.1"
  git init -q "$EXPECT_ROOT"
  mkdir -p "$EXPECT_ROOT/sub" "$CLAUDE_PLUGIN_ROOT"
  make_stub_helper "$TMP/cache/yellow-plugins/yellow-research/1.4.0" lc-cache-lookup active
  cd "$EXPECT_ROOT/sub"
  git init -q "$TMP/unrelated"
  export GIT_CEILING_DIRECTORIES="$EXPECT_ROOT"
  export GIT_DIR="$TMP/unrelated/.git" GIT_WORK_TREE="$TMP/unrelated"
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ "$output" = "active:react" ]
  [ "$(cat "$LIST_LOG")" = "$EXPECT_ROOT" ]
  : >"$LIST_LOG"
  ln -s "$EXPECT_ROOT" "$TMP/session-link"
  export CLAUDE_PROJECT_DIR="$TMP/session-link/sub"
  export SESSION_DIR="$EXPECT_ROOT/sub"
  cd "$TMP"
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ "$output" = "active:react" ]
  [ "$(cat "$LIST_LOG")" = "$(printf '%s\n' "$EXPECT_ROOT" "$SESSION_DIR")" ]
  export CLAUDE_PROJECT_DIR="$TMP/gone"
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ -z "$output" ]
}

@test "a nested session and its git root must both confirm access before reading or writing" {
  export EXPECT_ROOT="$TMP/project"
  export SESSION_DIR="$EXPECT_ROOT/sub"
  export CLAUDE_PROJECT_DIR="$SESSION_DIR"
  export CLAUDE_PLUGIN_ROOT="$TMP/cache/yellow-plugins/yellow-core/2.18.1"
  local res="$TMP/cache/yellow-plugins/yellow-research/1.4.0" helper state
  local enabled="$LIST_JSON" disabled='[{"id":"yellow-research@yellow-plugins","scope":"user","enabled":false}]'
  git init -q "$EXPECT_ROOT"
  mkdir -p "$SESSION_DIR" "$CLAUDE_PLUGIN_ROOT" "$res/scripts"
  export TOUCHED="$TMP/touched"
  git init -q "$TMP/unrelated"
  export GIT_CEILING_DIRECTORIES="$EXPECT_ROOT"
  export GIT_DIR="$TMP/unrelated/.git" GIT_WORK_TREE="$TMP/unrelated"
  for helper in lc-cache-lookup lc-cache-write; do
    printf '%s\n' 'touch "$TOUCHED"' 'echo should-never-run' >"$res/scripts/$helper"
    for state in session-disabled root-disabled session-unknown root-unknown session-error; do
      export LIST_JSON="$enabled" SESSION_JSON="$enabled" SESSION_STATUS=0
      case "$state" in
        session-disabled) SESSION_JSON="$disabled" ;;
        root-disabled) LIST_JSON="$disabled" ;;
        session-unknown) SESSION_JSON='[]' ;;
        root-unknown) LIST_JSON='[]' ;;
        session-error) SESSION_STATUS=1 ;;
      esac
      run bash "$RUNNER" "$helper" react
      [ "$status" -eq 0 ]
      [ -z "$output" ]
      [ ! -e "$TOUCHED" ]
    done
  done
}

@test "a single scoped install cannot establish access in both queried directories" {
  export EXPECT_ROOT="$TMP/project"
  export SESSION_DIR="$EXPECT_ROOT/sub"
  export CLAUDE_PROJECT_DIR="$SESSION_DIR"
  export CLAUDE_PLUGIN_ROOT="$TMP/cache/yellow-plugins/yellow-core/2.18.1"
  local res="$TMP/cache/yellow-plugins/yellow-research/1.4.0" helper scope dir
  git init -q "$EXPECT_ROOT"
  mkdir -p "$SESSION_DIR" "$CLAUDE_PLUGIN_ROOT"
  for helper in lc-cache-lookup lc-cache-write; do
    make_stub_helper "$res" "$helper" unexpected
    for scope in project local; do
      for dir in "$SESSION_DIR" "$EXPECT_ROOT"; do
        LIST_JSON=$(jq -n --arg dir "$dir" --arg scope "$scope" --arg res "$res" \
          '[{id:"yellow-research@yellow-plugins",scope:$scope,projectPath:$dir,enabled:true,installPath:$res}]')
        run bash "$RUNNER" "$helper" react
        [ "$status" -eq 0 ]
        [ -z "$output" ]
      done
    done
  done
}

@test "a failed Git root lookup is a miss before any plugin or helper call" {
  export CLAUDE_PROJECT_DIR="$TMP/project/sub"
  export CLAUDE_PLUGIN_ROOT="$TMP/cache/yellow-plugins/yellow-core/2.18.1"
  local res="$TMP/cache/yellow-plugins/yellow-research/1.4.0" helper
  git init -q "$TMP/project"
  mkdir -p "$CLAUDE_PROJECT_DIR" "$CLAUDE_PLUGIN_ROOT"
  printf '%s\n' '#!/usr/bin/env bash' 'echo "fatal: detected dubious ownership" >&2' 'exit 128' >"$TMP/bin/git"
  chmod +x "$TMP/bin/git"
  for helper in lc-cache-lookup lc-cache-write; do
    make_stub_helper "$res" "$helper" unexpected
    run bash "$RUNNER" "$helper" react
    [ "$status" -eq 0 ]
    [ -z "$output" ]
    [ ! -e "$LIST_LOG" ]
  done
}

@test "a search that Git ends at a mount point is a standalone session" {
  export CLAUDE_PROJECT_DIR="$TMP/project"
  export CLAUDE_PLUGIN_ROOT="$TMP/cache/yellow-plugins/yellow-core/2.18.1"
  export GIT_MESSAGE
  local boundary='fatal: not a git repository (or any parent up to mount point /mnt)'
  mkdir -p "$CLAUDE_PROJECT_DIR" "$CLAUDE_PLUGIN_ROOT"
  make_stub_helper "$TMP/cache/yellow-plugins/yellow-research/1.4.0" lc-cache-lookup active
  printf '%s\n' '#!/usr/bin/env bash' 'printf "%s\n" "$GIT_MESSAGE" >&2' 'exit 128' >"$TMP/bin/git"
  chmod +x "$TMP/bin/git"
  GIT_MESSAGE="$boundary"$'\n''Stopping at filesystem boundary (GIT_DISCOVERY_ACROSS_FILESYSTEM not set).'
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ "$output" = "active:react" ]
  [ "$(cat "$LIST_LOG")" = "$CLAUDE_PROJECT_DIR" ]
  rm "$LIST_LOG"
  for GIT_MESSAGE in "$boundary" "$boundary"$'\n''fatal: something else'; do
    run bash "$RUNNER" lc-cache-lookup react
    [ "$status" -eq 0 ]
    [ -z "$output" ]
    [ ! -e "$LIST_LOG" ]
  done
}

@test "a plugin list that never answers is a miss within the time limit" {
  export CLAUDE_PROJECT_DIR="$TMP/project"
  export CLAUDE_PLUGIN_ROOT="$TMP/cache/yellow-plugins/yellow-core/2.18.1"
  export RESEARCH_HELPER_LIST_TIMEOUT=1
  mkdir -p "$CLAUDE_PROJECT_DIR" "$CLAUDE_PLUGIN_ROOT"
  make_stub_helper "$TMP/cache/yellow-plugins/yellow-research/1.4.0" lc-cache-lookup active
  local answering tool run_path hang
  answering=$(cat "$TMP/bin/claude")
  # A PATH without perl, so the runner falls back to timeout.
  mkdir "$TMP/tools"
  for tool in bash cat dirname git jq sleep sort tail timeout; do
    ln -s "$(type -P "$tool")" "$TMP/tools/$tool"
  done
  # With perl, a child that ignores SIGTERM and holds the captured output open
  # is killed too. The fallback only promises to kill the CLI itself, because
  # uutils timeout (Ubuntu 26.04) leaves its children alive.
  # Only the runner gets the short PATH: bats needs rm for its own cleanup.
  for run_path in "$PATH" "$TMP/bin:$TMP/tools"; do
    hang='(trap "" TERM; exec sleep 30)'
    [ "$run_path" = "$PATH" ] || hang='exec sleep 30'
    printf '%s\n' "$answering" >"$TMP/bin/claude"
    run env PATH="$run_path" bash "$RUNNER" lc-cache-lookup react
    [ "$output" = "active:react" ]
    printf '%s\n' '#!/usr/bin/env bash' 'printf "%s\n" "$LIST_JSON"' "$hang" 'exit 0' >"$TMP/bin/claude"
    SECONDS=0
    run env PATH="$run_path" bash "$RUNNER" lc-cache-lookup react
    [ "$status" -eq 0 ]
    [ -z "$output" ]
    [ "$SECONDS" -lt 15 ]
  done
}

@test "an unusable RESEARCH_HELPER_LIST_TIMEOUT keeps the 10 s limit" {
  export CLAUDE_PROJECT_DIR="$TMP/project"
  export CLAUDE_PLUGIN_ROOT="$TMP/cache/yellow-plugins/yellow-core/2.18.1"
  mkdir -p "$CLAUDE_PROJECT_DIR" "$CLAUDE_PLUGIN_ROOT"
  make_stub_helper "$TMP/cache/yellow-plugins/yellow-research/1.4.0" lc-cache-lookup active
  # A perl stand-in records the limit the runner passes, then runs the CLI.
  cat >"$TMP/bin/perl" <<'STUB'
#!/usr/bin/env bash
printf '%s\n' "$3" >>"$LIMIT_LOG"
shift 3
exec "$@"
STUB
  chmod +x "$TMP/bin/perl"
  export LIMIT_LOG="$TMP/limits"
  local value
  for value in '' 0 00 0.5 -1 abc '5 s' 4294967296 '7'$'\n''0'; do
    rm -f "$LIMIT_LOG"
    RESEARCH_HELPER_LIST_TIMEOUT="$value" run bash "$RUNNER" lc-cache-lookup react
    [ "$output" = "active:react" ]
    [ "$(cat "$LIMIT_LOG")" = 10 ]
  done
  rm -f "$LIMIT_LOG"
  RESEARCH_HELPER_LIST_TIMEOUT=25 run bash "$RUNNER" lc-cache-lookup react
  [ "$output" = "active:react" ]
  [ "$(cat "$LIMIT_LOG")" = 25 ]
}

@test "uses the enabled nested session install over a different git-root version" {
  export EXPECT_ROOT="$TMP/project"
  export SESSION_DIR="$EXPECT_ROOT/sub"
  export CLAUDE_PROJECT_DIR="$SESSION_DIR"
  export CLAUDE_PLUGIN_ROOT="$TMP/cache/yellow-plugins/yellow-core/2.18.1"
  local res="$TMP/cache/yellow-plugins/yellow-research"
  git init -q "$EXPECT_ROOT"
  mkdir -p "$SESSION_DIR" "$CLAUDE_PLUGIN_ROOT"
  make_stub_helper "$res/1.4.0" lc-cache-lookup nested
  make_stub_helper "$res/1.5.2" lc-cache-lookup root
  LIST_JSON=$(jq -n --arg root "$EXPECT_ROOT" --arg session "$SESSION_DIR" \
    '[{id:"yellow-research@yellow-plugins",scope:"project",projectPath:$root,enabled:true},
      {id:"yellow-research@yellow-plugins",scope:"local",projectPath:$session,enabled:true}]')
  jq -n --arg root "$EXPECT_ROOT" --arg session "$SESSION_DIR" --arg res "$res" \
    '{plugins: {"yellow-research@yellow-plugins": [
      {scope:"project",projectPath:$root,installPath:($res + "/1.5.2")},
      {scope:"local",projectPath:$session,installPath:($res + "/1.4.0")}]}}' \
    >"$CLAUDE_CONFIG_DIR/plugins/installed_plugins.json"
  cd "$TMP"
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ "$output" = "nested:react" ]
}

@test "conflicting enabled paths at the session and git root give a miss" {
  export EXPECT_ROOT="$TMP/project"
  export SESSION_DIR="$EXPECT_ROOT/sub"
  export CLAUDE_PROJECT_DIR="$SESSION_DIR"
  export CLAUDE_PLUGIN_ROOT="$TMP/cache/yellow-plugins/yellow-core/2.18.1"
  local res="$TMP/cache/yellow-plugins/yellow-research"
  git init -q "$EXPECT_ROOT"
  mkdir -p "$SESSION_DIR" "$CLAUDE_PLUGIN_ROOT"
  make_stub_helper "$res/1.4.0" lc-cache-lookup nested
  make_stub_helper "$res/1.5.2" lc-cache-lookup root
  LIST_JSON=$(jq -n --arg path "$res/1.5.2" \
    '[{id:"yellow-research@yellow-plugins",scope:"user",enabled:true,installPath:$path}]')
  SESSION_JSON=$(jq --arg path "$res/1.4.0" '.[0].installPath = $path' <<<"$LIST_JSON")
  export SESSION_JSON
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ -z "$output" ]
  SESSION_JSON=$(jq -n --arg dir "$SESSION_DIR" \
    '[{id:"yellow-research@yellow-plugins",scope:"local",projectPath:$dir,enabled:true}]')
  make_stub_helper "$res/1.5.2" lc-cache-write root
  for helper in lc-cache-lookup lc-cache-write; do
    run bash "$RUNNER" "$helper" react
    [ "$status" -eq 0 ]
    [ -z "$output" ]
  done
}

@test "a foreign local or project row cannot enable the numeric fallback" {
  export CLAUDE_PROJECT_DIR="$TMP/project"
  export CLAUDE_PLUGIN_ROOT="$TMP/cache/yellow-plugins/yellow-core/2.18.1"
  local res="$TMP/cache/yellow-plugins/yellow-research/1.4.0" helper
  mkdir -p "$CLAUDE_PROJECT_DIR" "$CLAUDE_PLUGIN_ROOT"
  export LIST_JSON='[{"id":"yellow-research@yellow-plugins","scope":"project","projectPath":"/other","enabled":true},
                     {"id":"yellow-research@yellow-plugins","scope":"local","enabled":true}]'
  for helper in lc-cache-lookup lc-cache-write; do
    make_stub_helper "$res" "$helper" active
    run bash "$RUNNER" "$helper" react
    [ "$status" -eq 0 ]
    [ -z "$output" ]
  done
  for row in '{}' '{"projectPath":42}' '{"projectPath":"relative"}'; do
    LIST_JSON=$(jq -n --argjson row "$row" '
      [{id:"yellow-research@yellow-plugins",scope:"user",enabled:true},
       ({id:"yellow-research@yellow-plugins",scope:"local",enabled:false} + $row)]')
    run bash "$RUNNER" lc-cache-lookup react
    [ "$status" -eq 0 ]
    [ -z "$output" ]
  done
  LIST_JSON=$(jq -n --arg p "$CLAUDE_PROJECT_DIR" \
    '[{id:"yellow-research@yellow-plugins",scope:"local",projectPath:$p,enabled:true}]')
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ "$output" = "active:react" ]
}

@test "preserves literal backslashes in both registry paths and the selected install" {
  local cache="$TMP/cache\dir/yellow-plugins"
  local active="$cache/yellow-research/1.4.0"
  export CLAUDE_PROJECT_DIR="$TMP/project\name"
  export CLAUDE_PLUGIN_ROOT="$cache/yellow-core/2.18.1"
  mkdir -p "$CLAUDE_PROJECT_DIR" "$CLAUDE_PLUGIN_ROOT"
  make_stub_helper "$active" lc-cache-lookup registered
  make_stub_helper "$cache/yellow-research/1.5.2" lc-cache-lookup stale
  jq -n --arg p "$CLAUDE_PROJECT_DIR" --arg dir "$active" \
    '{plugins: {"yellow-research@yellow-plugins": [{scope:"project",projectPath:$p,installPath:$dir}]}}' \
    >"$CLAUDE_CONFIG_DIR/plugins/installed_plugins.json"
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ -z "$output" ]
  LIST_JSON=$(jq -n --arg p "$CLAUDE_PROJECT_DIR" '[{id:"yellow-research@yellow-plugins",scope:"project",projectPath:$p,enabled:true}]')
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ "$output" = "registered:react" ]
}

@test "source siblings use only the enabled inline data directory, even before it exists" {
  export CLAUDE_PLUGIN_ROOT="$TMP/repo/plugins/yellow-core"
  export CLAUDE_PLUGIN_DATA="$CLAUDE_CONFIG_DIR/plugins/data/yellow-research-aaa"
  mkdir -p "$CLAUDE_PLUGIN_ROOT" "$CLAUDE_PLUGIN_DATA" "$CLAUDE_CONFIG_DIR/plugins/data/yellow-research"
  make_data_echo_helper "$TMP/repo/plugins/yellow-research" lc-cache-lookup
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ "$output" = "yellow-research-inline" ]
  export LIST_JSON='[{"id":"yellow-research@inline","scope":"session","enabled":false},{"id":"yellow-research@aaa","scope":"user","enabled":true}]'
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ -z "$output" ]
}

@test "the reported inline install must resolve to the source sibling" {
  export CLAUDE_PLUGIN_ROOT="$TMP/repo/plugins/yellow-core"
  local sibling="$TMP/repo/plugins/yellow-research"
  mkdir -p "$CLAUDE_PLUGIN_ROOT" "$TMP/other"
  make_stub_helper "$sibling" lc-cache-lookup inline
  LIST_JSON='[{"id":"yellow-research@inline","scope":"session","enabled":true}]'
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ -z "$output" ]
  ln -s "$sibling" "$TMP/alias"
  LIST_JSON=$(jq -n --arg path "$TMP/alias" \
    '[{id:"yellow-research@inline",scope:"session",enabled:true,installPath:$path}]')
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ "$output" = "inline:react" ]
  LIST_JSON=$(jq --arg path "$TMP/other" '.[0].installPath = $path' <<<"$LIST_JSON")
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ -z "$output" ]
}

@test "a source sibling from before the scripts move resolves its bin helpers" {
  export CLAUDE_PLUGIN_ROOT="$TMP/repo/plugins/yellow-core"
  local sibling="$TMP/repo/plugins/yellow-research" enabled="$LIST_JSON"
  mkdir -p "$CLAUDE_PLUGIN_ROOT" "$TMP/other"
  make_stub_helper "$sibling" lc-cache-lookup old
  mv "$sibling/scripts" "$sibling/bin"
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ "$output" = "old:react" ]
  # The enablement and same-install checks still apply.
  LIST_JSON=$(jq '.[2].enabled = false' <<<"$enabled")
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ -z "$output" ]
  LIST_JSON=$(jq --arg path "$TMP/other" '.[2].installPath = $path' <<<"$enabled")
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ -z "$output" ]
  # scripts/ wins when the sibling has both.
  LIST_JSON="$enabled"
  make_stub_helper "$sibling" lc-cache-lookup new
  run bash "$RUNNER" lc-cache-lookup react
  [ "$output" = "new:react" ]
}

@test "exits 0 when the helper itself fails" {
  local core_root="$TMP/cache/yellow-plugins/yellow-core/2.18.1"
  local res="$TMP/cache/yellow-plugins/yellow-research/1.5.2"
  mkdir -p "$core_root" "$res/scripts"
  printf '#!/usr/bin/env bash\nprintf partial\nexit 3\n' >"$res/scripts/lc-cache-lookup"
  chmod +x "$res/scripts/lc-cache-lookup"

  export CLAUDE_PLUGIN_ROOT="$core_root"
  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ "$output" = "partial" ]
}
