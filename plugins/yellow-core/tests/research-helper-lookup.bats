#!/usr/bin/env bats
# Smoke tests for lib/run-research-helper.sh resolving yellow-research
# cache helpers across source siblings and versioned marketplace cache installs.

setup() {
  PLUGIN_DIR="$(cd "$(dirname "$BATS_TEST_FILENAME")/.." && pwd -P)"
  RUNNER="$PLUGIN_DIR/lib/run-research-helper.sh"
  AGENT_MD="$PLUGIN_DIR/agents/research/best-practices-researcher.md"
  RESEARCH_PLUGIN="$(cd "$PLUGIN_DIR/../yellow-research" && pwd -P)"
  TMP="$(mktemp -d)"
  export CLAUDE_CONFIG_DIR="$TMP/config"
  export CLAUDE_PLUGIN_DATA="$TMP/data"
  mkdir -p "$CLAUDE_CONFIG_DIR/plugins" "$CLAUDE_PLUGIN_DATA"
  unset CLAUDE_PLUGIN_ROOT
}

teardown() {
  unset CLAUDE_CONFIG_DIR CLAUDE_PLUGIN_DATA CLAUDE_PLUGIN_ROOT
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
  grep -F 'lib/run-research-helper.sh" lc-cache-lookup ' "$AGENT_MD"
  grep -F 'lib/run-research-helper.sh" lc-cache-lookup-docs ' "$AGENT_MD"
  grep -F 'lib/run-research-helper.sh" lc-cache-write ' "$AGENT_MD"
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
  [ "$output" = "active-140:react" ]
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

@test "end-to-end cache write and read through real yellow-research helpers in versioned cache" {
  command -v jq >/dev/null 2>&1 || skip "jq not installed"
  local core_root="$TMP/cache/yellow-plugins/yellow-core/2.18.1"
  local res_root="$TMP/cache/yellow-plugins/yellow-research/1.5.2"
  mkdir -p "$core_root" "$res_root/scripts" "$res_root/hooks/lib" "$TMP/work"
  cp "$RESEARCH_PLUGIN/scripts/lc-cache-lookup" "$res_root/scripts/"
  cp "$RESEARCH_PLUGIN/scripts/lc-cache-lookup-docs" "$res_root/scripts/"
  cp "$RESEARCH_PLUGIN/scripts/lc-cache-write" "$res_root/scripts/"
  cp "$RESEARCH_PLUGIN/hooks/lib/context7-cache.sh" "$res_root/hooks/lib/"
  chmod +x "$res_root/scripts/lc-cache-lookup" "$res_root/scripts/lc-cache-lookup-docs" "$res_root/scripts/lc-cache-write"

  export CLAUDE_PLUGIN_ROOT="$core_root"
  export CLAUDE_PROJECT_DIR="$TMP/work"

  run bash "$RUNNER" lc-cache-write tier1 react /facebook/react
  [ "$status" -eq 0 ]

  run bash "$RUNNER" lc-cache-lookup react
  [ "$status" -eq 0 ]
  [ "$output" = "/facebook/react" ]

  printf '# Hooks Docs\nuseEffect reference\n' >"$TMP/docs.md"
  run bash "$RUNNER" lc-cache-write tier2 /facebook/react hooks "$TMP/docs.md"
  [ "$status" -eq 0 ]

  run bash "$RUNNER" lc-cache-lookup-docs /facebook/react hooks
  [ "$status" -eq 0 ]
  [[ "$output" == *"useEffect reference"* ]]
}
