#!/usr/bin/env bats
# /flow:work Phase 5 may only start a review that cannot edit the branch.
# lib/review-report-only.js decides from the active install's manifest.

setup() {
  PLUGIN_DIR="$(cd "$(dirname "$BATS_TEST_FILENAME")/.." && pwd -P)"
  TMP="$(cd -P -- "$(mktemp -d)" && pwd -P)"
  export CLAUDE_CONFIG_DIR="$TMP/config"
  CACHE="$CLAUDE_CONFIG_DIR/plugins/cache"
  CORE="$CACHE/market/yellow-core/3.0.0"
  mkdir -p "$CORE/lib" "$TMP/project"
  cp "$PLUGIN_DIR/lib/review-report-only.js" "$PLUGIN_DIR/lib/run-github-stack-runtime.js" "$CORE/lib/"
  cd "$TMP/project"
}

teardown() {
  cd /
  rm -rf "$TMP"
}

install() { # install <dir> <version> [name]
  mkdir -p "$1/.claude-plugin"
  printf '{"name":"%s","version":"%s"}' "${3:-yellow-review}" "$2" > "$1/.claude-plugin/plugin.json"
}

cached() { install "$CACHE/${2:-market}/yellow-review/$1" "$1"; }

record() { # record <installed_plugins entries as JSON>
  printf '{"version":2,"plugins":%s}' "$1" > "$CLAUDE_CONFIG_DIR/plugins/installed_plugins.json"
}

row() { # row <version> [marketplace] [scope] [project path]
  jq -cn --arg dir "$CACHE/${2:-market}/yellow-review/$1" --arg scope "${3:-user}" --arg project "${4:-}" \
    '{scope:$scope,installPath:$dir} + (if $project == "" then {} else {projectPath:$project} end)'
}

check() { # check <status> [versions]
  run node "$CORE/lib/review-report-only.js"
  echo "$output"
  [ "$status" -eq 0 ]
  [ "$(jq -r .status <<<"$output")" = "$1" ]
  [ "$(jq -r '.versions | join(",")' <<<"$output")" = "${2:-}" ]
}

@test "3.14.0 and later are supported, 3.13.0 is not" {
  for v in 3.14.0 3.100.0 4.2.0; do
    cached "$v"
    record "{\"yellow-review@market\":[$(row "$v")]}"
    check supported "$v"
  done
  cached 3.13.0
  record "{\"yellow-review@market\":[$(row 3.13.0)]}"
  check unsupported 3.13.0
}

@test "no install is missing, and an orphan cache directory does not count" {
  check missing
  cached 4.2.0
  check missing
  record '{"yellow-core@market":[]}'
  check missing
}

@test "the active version decides, not the newest directory" {
  cached 3.13.0
  cached 4.2.0
  record "{\"yellow-review@market\":[$(row 3.13.0)]}"
  check unsupported 3.13.0
}

@test "a project install wins inside its project only" {
  cached 3.13.0
  cached 4.2.0
  project="$(row 3.13.0 market project "$TMP/project")"
  record "{\"yellow-review@market\":[$(row 4.2.0),$project]}"
  check unsupported 3.13.0
  cd "$TMP"
  check supported 4.2.0
}

@test "installs for other projects alone cannot establish support" {
  cached 4.2.0
  project="$(row 4.2.0 market project "$TMP/project-other")"
  record "{\"yellow-review@market\":[$project]}"
  check unknown
}

@test "the innermost project wins, then local scope wins a tie" {
  cached 3.13.0
  cached 4.2.0
  outer="$(row 3.13.0 market local "$TMP/project")"
  inner="$(row 4.2.0 market project "$TMP/project/inner")"
  override="$(row 3.13.0 market local "$TMP/project/inner")"
  mkdir -p inner/src
  cd inner/src
  record "{\"yellow-review@market\":[$outer,$inner]}"
  check supported 4.2.0
  record "{\"yellow-review@market\":[$inner,$override]}"
  check unsupported 3.13.0
}

@test "every marketplace copy must support the flag" {
  cached 4.2.0
  cached 3.13.0 other
  record "{\"yellow-review@market\":[$(row 4.2.0)],\"yellow-review@other\":[$(row 3.13.0 other)]}"
  check unsupported 4.2.0,3.13.0
}

@test "a directory marketplace install is read at its recorded path" {
  at() { printf '{"scope":"user","installPath":"%s"}' "$1"; }
  cached 4.2.0
  install "$TMP/source/yellow-review" 4.2.0
  record "{\"yellow-review@dir\":[$(at "$TMP/source/yellow-review")]}"
  check supported 4.2.0
  install "$TMP/source/yellow-review" 3.9.0
  record "{\"yellow-review@market\":[$(row 4.2.0)],\"yellow-review@dir\":[$(at "$TMP/source/yellow-review")]}"
  check unsupported 4.2.0,3.9.0
  rm "$TMP/source/yellow-review/.claude-plugin/plugin.json"
  check unknown 4.2.0
}

@test "what cannot be proved is unknown" {
  record "{\"yellow-review@market\":[$(row 4.2.0)]}"
  check unknown
  install "$CACHE/market/yellow-review/4.2.0" 4.2.0 other-plugin
  check unknown
  install "$CACHE/market/yellow-review/4.2.0" 4.2.0-beta.1
  check unknown
  printf '{' > "$CLAUDE_CONFIG_DIR/plugins/installed_plugins.json"
  check unknown
  record '{"yellow-review@market":[{}]}'
  check unknown
}

@test "a source checkout uses the plugin beside it" {
  mkdir -p "$TMP/plugins/yellow-core"
  cp -R "$CORE/lib" "$TMP/plugins/yellow-core/"
  CORE="$TMP/plugins/yellow-core"
  install "$TMP/plugins/yellow-review" 4.2.0
  check supported 4.2.0
  install "$TMP/plugins/yellow-review" 3.13.0
  check unsupported 3.13.0
}

@test "the shipped yellow-review is supported and still documents the flag" {
  run node "$PLUGIN_DIR/lib/review-report-only.js"
  [ "$(jq -r .status <<<"$output")" = supported ]
  grep -qF 'exactly `--report-only`' "$PLUGIN_DIR/../yellow-review/commands/review/review-pr.md"
  # Phase 5 looks for this path to tell a current command from an old one.
  grep -qF 'references/review-pr/report-only.md' "$PLUGIN_DIR/../yellow-review/commands/review/review-pr.md"
}

@test "Phase 5 checks first, passes the flag and never retries without it" {
  phase="$(awk '/^## Phase 5/ {p=1; next} /^## / {p=0} p' "$PLUGIN_DIR/commands/flow/work.md" | tr -s ' \n' ' ')"
  [[ "$phase" == *'lib/review-report-only.js"'*'only when `status` is `supported`'*'`<PR#> --report-only`'* ]]
  [[ "$phase" == *'Never call `/review:pr` without `--report-only`'* ]]
  [[ "$phase" == *'Skill tool with `skill: "yellow-review:review:review-pr"`'* ]]
  [[ "$phase" != *'only the PR number'* ]]
  [[ "$phase" == *"doesn't tell you to read \`references/review-pr/report-only.md\`, follow none of it"* ]]
  for word in missing unsupported unknown; do [[ "$phase" == *"**\`$word\`"* ]]; done
  [[ "$phase" == *'review failed: `<error>`'* ]]
}
