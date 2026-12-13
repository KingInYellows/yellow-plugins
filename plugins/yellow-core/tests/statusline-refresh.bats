#!/usr/bin/env bats
# Exercise the public CLI against private copies of the real plugin files.
bats_require_minimum_version 1.5.0

setup() {
  SHELLS=(bash)
  if command -v zsh >/dev/null 2>&1; then
    SHELLS+=(zsh)
  else
    case "${CI:-}" in
      ''|false|0) ;;
      *) echo "zsh required in CI" >&2; return 1 ;;
    esac
  fi
  local core="$BATS_TEST_DIRNAME/.." plugin="$BATS_TEST_TMPDIR/installed plugin"
  export HOME="$BATS_TEST_TMPDIR/home"
  export CLAUDE_CONFIG_DIR="$HOME/config with 'quotes' and \$literal"
  CONFIG="$CLAUDE_CONFIG_DIR"
  SETTINGS="$CONFIG/settings.json"
  LIVE="$CONFIG/yellow-statusline.py"
  HELPER="$plugin/lib/statusline-settings.py"
  TEMPLATE="$plugin/references/statusline-setup/statusline-template.py"
  ORIGINAL="$core/references/statusline-setup/statusline-template.py"
  mkdir -p "$CONFIG" "$plugin/lib" "$(dirname "$TEMPLATE")"
  cp "$core/lib/statusline-settings.py" "$core/lib/context-observer.py" "$plugin/lib/"
  cp "$ORIGINAL" "$TEMPLATE"
  SPEC='{"plugins":{},"env":{},"ruvector":false}'
  BASE=$(python3 -c 'import shlex,sys; print("python3 " + shlex.quote(sys.argv[1]))' "$LIVE")
  CUSTOM="printf 'fixture-private-command'"
  printf '#!/usr/bin/env python3\nprint("working statusline")\n' > "$LIVE"
  chmod 700 "$LIVE"
  cp "$LIVE" "$HOME/old.py"
  seed_settings "$BASE"
}

seed_settings() {
  jq -n --arg cmd "$1" '{statusLine:{type:"command", command:$cmd, padding:0,
    extra:"fixture-private-extension"}, unrelated:true}' > "$SETTINGS"
  cp "$SETTINGS" "$HOME/old.json"
}

# Neither the previous command nor any mock or extension text belongs in
# stdout, stderr, a diagnostic, or the observer's proposed shell pipeline.
session() {
  local action="$1"
  shift
  run --separate-stderr env -i PATH="$PATH" HOME="$HOME" CLAUDE_CONFIG_DIR="$CONFIG" \
    python3 "$HELPER" "$action" --session "$@" <<< "$SPEC"
  [[ "${stderr+x}" = x && "$output${stderr-}" != *fixture-private-* ]]
  jq -es 'length == 1 and (.[0] |
    (keys - ["action","error_code","backup","reason","proposed_command"] == []) and
    (if .action == "statusline-set" or .action == "recovered" then true
     else (has("proposed_command") | not) end))' <<< "$output" >/dev/null
}

expect_action() {
  [ "$status" -eq 0 ]
  jq -e --arg expected "$1" '.action == $expected and .error_code == null' <<< "$output" >/dev/null
}

expect_error() {
  [ "$status" -eq 1 ]
  jq -e '.action == "error" and (.error_code | type == "string")' <<< "$output" >/dev/null
}

# Prepend a deterministic mock to the real template. Prove the failing script
# actually ran and that the old script was still installed while it ran.
mock_template() {
  python3 - "$ORIGINAL" "$TEMPLATE" "$LIVE" "$HOME" "$1" <<'PY'
from pathlib import Path
import sys
source, template, live, home = map(Path, sys.argv[1:5])
mock = f"""
from pathlib import Path
import sys, time
live = Path({str(live)!r})
home = Path({str(home)!r})
staged = Path(__file__).resolve()
assert staged != live and staged.stat().st_dev == live.stat().st_dev
assert live.read_bytes() == (home / 'old.py').read_bytes()
(home / 'ran').write_text(str(staged))
print('fixture-private-mock-error', file=sys.stderr)
{sys.argv[5]}
sys.exit(0)
"""
template.write_text(mock + source.read_text())
PY
}

@test "ordinary Replace preserves the active script and settings on every failed mock" {
  local variant
  for variant in 'sys.exit(9)' 'pass' 'print("  \t ")' \
    'print("fixture-private-mock-output"); sys.exit(8)' \
    'time.sleep(8); print("too late")'; do
    mock_template "$variant"
    session statusline
    expect_error
    [ -s "$HOME/ran" ]
    [ ! -e "$(cat "$HOME/ran")" ]
    rm "$HOME/ran"
    cmp "$HOME/old.py" "$LIVE"
    cmp "$HOME/old.json" "$SETTINGS"
    [ -x "$LIVE" ]
    [ -z "$(find "$CONFIG" -mindepth 1 ! -name yellow-statusline.py ! -name settings.json -print)" ]
  done
}

@test "a private backup preserves the custom entry, then Replace publishes the actual executable template" {
  local backup
  seed_settings "$CUSTOM"
  session backup
  expect_action backed-up
  backup=$(jq -er '.backup' <<< "$output")
  jq -e --slurpfile old "$HOME/old.json" '. == ($old[0] | {statusLine})' "$backup/statusLine.json"
  cmp "$HOME/old.py" "$backup/yellow-statusline.py"
  cmp "$HOME/old.json" "$SETTINGS"
  # An open handle retains the original inode across an atomic replacement.
  exec 7< "$LIVE"
  local SPEC='{"plugins":{"yellow-research":["perplexity"]},"env":{"perplexity":["PERPLEXITY_API_KEY"]},"ruvector":false}'
  session statusline
  expect_action statusline-set
  cmp "$HOME/old.py" - <&7
  exec 7<&-
  jq -e --arg base "$BASE" '.proposed_command == $base' <<< "$output"
  jq -e --arg base "$BASE" --slurpfile old "$HOME/old.json" \
    '. == ($old[0] | .statusLine.command = $base)' "$SETTINGS"
  python3 - "$LIVE" "$ORIGINAL" "$backup" <<'PY'
from pathlib import Path
import stat, sys
live, template, backup = map(Path, sys.argv[1:])
assert stat.S_IMODE(backup.stat().st_mode) == 0o700
assert all(p.stat().st_mode & 0o077 == 0 for p in backup.iterdir())
assert live.is_file() and not live.is_symlink()
assert live.stat().st_mode & 0o100 and not live.stat().st_mode & 0o022
version, = [s for s in template.read_text().splitlines() if s.startswith("STATUSLINE_VERSION = ")]
assert version in live.read_text().splitlines() and "REPLACE_WITH_" not in live.read_text()
PY
  run env -i PATH="$PATH" HOME="$HOME" CLAUDE_CONFIG_DIR="$CONFIG" \
    PERPLEXITY_API_KEY=fixture-private-value python3 "$LIVE" <<< '{"cwd":"/tmp"}'
  [ "$status" -eq 0 ]
  [[ "$output" == *research:OK* && "$output" != *fixture-private-value* ]]
}

@test "refresh rejects malformed render data and a linked or incomplete template" {
  local SPEC
  for SPEC in 'not-json' '{}' \
    '{"plugins":{"bad label":[]},"env":{},"ruvector":false}' \
    '{"plugins":{},"env":{"one":"fixture-private-argument"},"ruvector":true}' \
    '{"plugins":{},"env":{},"ruvector":"false"}' \
    '{"plugins":{},"env":{},"ruvector":false,"extra":123}'; do
    session statusline
    expect_error
    cmp "$HOME/old.py" "$LIVE"
    cmp "$HOME/old.json" "$SETTINGS"
  done
  SPEC='{"plugins":{},"env":{},"ruvector":false}'
  printf '%s\n' 'print("unexpected template")' > "$TEMPLATE"
  session statusline
  expect_error
  rm "$TEMPLATE"
  ln -s "$ORIGINAL" "$TEMPLATE"
  session statusline
  expect_error
  cmp "$HOME/old.py" "$LIVE"
  cmp "$HOME/old.json" "$SETTINGS"
}

@test "refresh renders label data once and installs from an empty config" {
  rm "$LIVE" "$SETTINGS"
  local SPEC='{"plugins":{"test":["REPLACE_WITH_BOOLEAN"]},"env":{"REPLACE_WITH_BOOLEAN":["FLAG"]},"ruvector":true}'
  session statusline
  expect_action statusline-set
  [ -x "$LIVE" ]
  grep -Fx "DETECTED_PLUGINS = {'test': ['REPLACE_WITH_BOOLEAN']}" "$LIVE"
  grep -Fx "ENV_REQUIREMENTS = {'REPLACE_WITH_BOOLEAN': ['FLAG']}" "$LIVE"
  grep -F 'RUVECTOR_CHECK = True' "$LIVE"
  jq -e --arg cmd "$BASE" '.statusLine == {type:"command",command:$cmd}' "$SETTINGS"
}

@test "refresh refuses linked or nonregular script destinations without changing settings" {
  mv "$LIVE" "$HOME/target"
  ln -s "$HOME/target" "$LIVE"
  session statusline
  expect_error
  [ -L "$LIVE" ]
  cmp "$HOME/old.py" "$HOME/target"
  cmp "$HOME/old.json" "$SETTINGS"
  rm "$LIVE"
  ln "$HOME/target" "$LIVE"
  session statusline
  expect_error
  [ "$LIVE" -ef "$HOME/target" ]
  cmp "$HOME/old.py" "$HOME/target"
  cmp "$HOME/old.json" "$SETTINGS"
  rm "$LIVE"
  mkdir "$LIVE"
  session statusline
  expect_error
  [ -d "$LIVE" ]
  cmp "$HOME/old.json" "$SETTINGS"
}

@test "observer session operations hide custom tails, preserve symlinked settings and retain the observer on refresh" {
  seed_settings "$CUSTOM"
  mv "$SETTINGS" "$HOME/dotfile"
  ln -s "$HOME/dotfile" "$SETTINGS"
  session status
  expect_action not-enabled
  session plan
  expect_action install
  session install --observer-src "$HOME/fixture-private-missing"
  expect_error
  cmp "$HOME/old.json" "$SETTINGS"
  session install
  expect_action installed
  jq -e --arg custom "$CUSTOM" '.statusLine.command | endswith($custom)' "$SETTINGS"
  session remove
  expect_action removed
  jq -e --arg custom "$CUSTOM" '.statusLine.command == $custom' "$SETTINGS"
  session install
  expect_action installed
  session statusline
  expect_action statusline-set
  jq -e --slurpfile config "$SETTINGS" '.proposed_command == $config[0].statusLine.command' <<< "$output"
  [ -L "$SETTINGS" ]
  jq -e --arg base "$BASE" '.statusLine.command | endswith(" | " + $base)' "$HOME/dotfile"
  session status
  expect_action enabled
}

@test "direct automation without --session retains its raw JSON and dry-run contract" {
  seed_settings "$CUSTOM"
  run --separate-stderr env -i PATH="$PATH" HOME="$HOME" CLAUDE_CONFIG_DIR="$CONFIG" \
    python3 "$HELPER" statusline --dry-run
  expect_action statusline
  jq -e --arg old "$CUSTOM" --arg base "$BASE" \
    '.existing_command == $old and .proposed_command == $base and
     keys == ["action","backup","error_code","existing_command","observer","proposed_command","reason","settings"]' \
    <<< "$output"
  cmp "$HOME/old.py" "$LIVE"
  cmp "$HOME/old.json" "$SETTINGS"
}

# Emit a concurrent editor save while the actual private mock is running.
change_during_mock() {
  python3 - "$ORIGINAL" "$TEMPLATE" "$SETTINGS" "$1" <<'PY'
import sys
from pathlib import Path
original, template, settings = map(Path, sys.argv[1:4])
update = {
    "unrelated": 's["external"] = {"nested": True}',
    "command": 's["statusLine"]["command"] = "new fixture-private-cmd"',
    "remove": 'del s["statusLine"]',
    "padding": 's["statusLine"]["padding"] = 3',
    "added": 's["statusLine"] = {"command": "new fixture-private-cmd"}',
}[sys.argv[4]]
mock = f"""
import json, pathlib
p = pathlib.Path({str(settings)!r})
s = json.loads(p.read_text())
{update}
p.write_text(json.dumps(s))
print("ok")
raise SystemExit
"""
template.write_text(mock + original.read_text())
PY
}

@test "a refresh preserves unrelated settings saved during mock validation" {
  seed_settings "$CUSTOM"
  change_during_mock unrelated
  session statusline
  expect_action statusline-set
  jq -e --arg base "$BASE" '.external.nested and .statusLine.command == $base' "$SETTINGS"
}

@test "changes to the selected entry during validation stop before either file is published" {
  local change
  for change in command padding remove added; do
    seed_settings "$CUSTOM"
    if [ "$change" = added ]; then printf '{}\n' > "$SETTINGS"; fi
    change_during_mock "$change"
    session statusline
    expect_error
    jq -e '.error_code == "settings_changed"' <<< "$output"
    cmp "$LIVE" "$HOME/old.py"
    case "$change" in
      remove) jq -e 'has("statusLine") | not' "$SETTINGS" ;;
      padding) jq -e '.statusLine.padding == 3' "$SETTINGS" ;;
      *) jq -e '.statusLine.command == "new fixture-private-cmd"' "$SETTINGS" ;;
    esac
  done
}

@test "backup preserves a present entry with no command or a blank command" {
  local entry dir
  for entry in '{"padding":0}' '{"command":"   ","extra":"fixture-private-extension"}' null; do
    jq -n --argjson value "$entry" '{unrelated:1,statusLine:$value}' > "$SETTINGS"
    session backup
    expect_action backed-up
    dir=$(jq -r '.backup' <<< "$output")
    jq -e --argjson value "$entry" '. == {statusLine:$value}' "$dir/statusLine.json"
    cmp "$LIVE" "$dir/yellow-statusline.py"
  done
  printf '{}\n' > "$SETTINGS"
  session backup
  expect_error
  jq -e '.error_code == "statusline_missing"' <<< "$output"
}


# Exercise just the statusline probe. The inputs use the same temp profile
# as the installer. Capture before the NEXT section of the dashboard.
dashboard() {
  local block
  block=$(sed -n '/^claude_config=/,/^printf .*Optional Working Paths/p' \
    "$BATS_TEST_DIRNAME/../lib/setup-all-dashboard.sh")
  run "$1" -fc "$block"
  [ "$status" -eq 0 ]
  [[ "$output" != *fixture-private-* ]]
}

@test "dashboard and final report both require one regular file with a version" {
  local shell
  export _setup_root="$(dirname "$(dirname "$HELPER")")"
  for shell in "${SHELLS[@]}"; do
    cp "$ORIGINAL" "$LIVE"
    dashboard "$shell"
    [[ "$output" == *"yellow-statusline.py:      exists"* && "$output" == *"statusLine_key:      yellow"* ]]
    ln "$LIVE" "$HOME/alias"
    dashboard "$shell"
    [[ "$output" == *"yellow-statusline.py:      invalid"* ]]
    rm "$LIVE"
    ln -s "$HOME/alias" "$LIVE"
    dashboard "$shell"
    [[ "$output" == *"yellow-statusline.py:      invalid"* ]]
    rm "$HOME/alias" "$LIVE"
    printf 'STATUSLINE_VERSION = "fixture-private-version"\n' > "$LIVE"
    dashboard "$shell"
    [[ "$output" == *"yellow-statusline.py:      invalid"* ]]
    rm "$LIVE"
    dashboard "$shell"
    [[ "$output" == *"yellow-statusline.py:      missing"* ]]
  done
}

@test "dashboard keeps failed status and hook probes separate from missing configuration" {
  local shell
  export _setup_root="$(dirname "$(dirname "$HELPER")")"
  for shell in "${SHELLS[@]}"; do
    printf '{// invalid\n}\n' > "$SETTINGS"
    dashboard "$shell"
    [[ "$output" == *"statusLine_key:      parse_error"* && "$output" == *"disableAllHooks:     unknown"* ]]
    printf '{"disableAllHooks":"fixture-private-bad"}\n' > "$SETTINGS"
    dashboard "$shell"
    [[ "$output" == *"statusLine_key:      missing"* && "$output" == *"disableAllHooks:     unknown"* ]]
    rm "$SETTINGS"
    dashboard "$shell"
    [[ "$output" == *"statusLine_key:      missing"* && "$output" == *"disableAllHooks:     False"* ]]
    mv "$HELPER" "$HELPER-away"
    dashboard "$shell"
    [[ "$output" == *"statusLine_key:      unavailable"* && "$output" == *"disableAllHooks:     unknown"* ]]
    mv "$HELPER-away" "$HELPER"
  done
}

@test "the candidate subprocess has a five-second timeout" {
  python3 - "$HELPER" <<'END'
import runpy, sys
from unittest.mock import patch
check = runpy.run_path(sys.argv[1])["check_script"]
with patch("subprocess.run") as run:
    run.return_value.returncode = 0
    run.return_value.stdout = b"ok"
    check("candidate")
    assert run.call_args[1]["timeout"] == 5
END
}
