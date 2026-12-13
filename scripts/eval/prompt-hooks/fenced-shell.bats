#!/usr/bin/env bats

load ../../../tests/shell-compat/helpers/shells

setup() {
  require_zsh
  require_jq
  BATS_TEST_TMPDIR=$(cd -P "$BATS_TEST_TMPDIR" && pwd -P) || return
  hook="$BATS_TEST_DIRNAME/../../hooks/fenced-shell.js"
  export CLAUDE_PROJECT_DIR="$BATS_TEST_TMPDIR/project"
  home="$BATS_TEST_TMPDIR/home"
  cache="$home/.cache/yellow-plugins-fenced-shell"
  mkdir -m 700 "$home"
  # Never touch the tester's real session budget. Mimic the OS account
  # lookup, independently of HOME and all project-controlled variables.
  cat > "$BATS_TEST_TMPDIR/test-account.cjs" <<'JS'
const os = require('node:os');
const path = require('node:path');
const info = os.userInfo();
os.userInfo = () => ({...info, homedir: path.join(__dirname, 'home')});
JS
  mkdir -p "$CLAUDE_PROJECT_DIR/plugins/sample/commands"
  cd "$CLAUDE_PROJECT_DIR" || return
  file="$CLAUDE_PROJECT_DIR/plugins/sample/commands/example.md"
  violation='echo -e "example"'
  printf '%s\n' '```sh' "$violation" '```' > "$file"
}

probe() {
  local shell=$1 event=$2
  # shellcheck disable=SC2016 # The child shell expands its first positional argument.
  printf '%s' "$event" | "$shell" -c 'node --require "$2" "$1"' shell "$hook" "$BATS_TEST_TMPDIR/test-account.cjs" 2>"$BATS_TEST_TMPDIR/hook.stderr"
}

# Count work in the child itself. Keep instrumentation outside the hook and
# the startup-inclusive timing runs. Positive controls check each counter.
count_work() {
  export EDIT_TARGET="$file"
  cat >> "$BATS_TEST_TMPDIR/test-account.cjs" <<'JS'
const fs = require('node:fs');
const { openSync, mkdirSync } = fs;
const work = { opens: 0, directories: 0, claims: 0 };
const cache = path.join(__dirname, 'home', '.cache');
fs.openSync = (name, flags, ...args) => {
  if (name === process.env.EDIT_TARGET) work.opens++;
  if (flags === 'wx') work.claims++;
  return openSync(name, flags, ...args);
};
fs.mkdirSync = (name, ...args) => {
  if (name.startsWith(cache)) work.directories++;
  return mkdirSync(name, ...args);
};
process.on('exit', () => {
  work.validator = Object.keys(require.cache).some(name =>
    path.basename(name) === 'validate-shell-compat.js');
  fs.writeFileSync(path.join(__dirname, 'work.json'), JSON.stringify(work));
});
JS
}

assert_skipped_work() {
  [ "$status" -eq 0 ]
  jq -e '. == {"continue":true}' <<<"$output"
  [ ! -s "$BATS_TEST_TMPDIR/hook.stderr" ]
  jq -ce '. as $work | if . == {opens:0,directories:0,claims:0,validator:false}
    then . else error($work|tostring) end' "$BATS_TEST_TMPDIR/work.json"
}

event() {
  local tool=$1 target=$2 session=${3:-test-session}
  if [ "$tool" = "Write" ] && [ -f "$target" ]; then
    jq -nc --arg tool "$tool" --arg dir "$PWD" --arg file "$target" --arg session "$session" --rawfile content "$target" \
      '{hook_event_name:"PostToolUse",session_id:$session,tool_name:$tool,cwd:$dir,tool_input:{file_path:$file,content:$content},
        tool_response:{filePath:$file,originalFile:null,type:"create"}}'
  elif [ -f "$target" ] && [ ! -L "$target" ]; then
    edit_event "$tool" "$target" "$session" "original" "original" "$target"
  else
    jq -nc --arg tool "$tool" --arg dir "$PWD" --arg file "$target" --arg session "$session" \
      '{hook_event_name:"PostToolUse",session_id:$session,tool_name:$tool,cwd:$dir,tool_input:{file_path:$file},
        tool_response:{filePath:$file,originalFile:""}}'
  fi
}

edit_event() {
  local tool=$1 target=$2 session=$3 before=$4 old=$5 after=$6
  jq -nc --arg tool "$tool" --arg dir "$PWD" --arg file "$target" --arg session "$session" \
    --arg prior "$before" --arg old "$old" --rawfile new "$after" \
    '{old_string:$old,new_string:$new} as $change |
      {hook_event_name:"PostToolUse",session_id:$session,tool_name:$tool,cwd:$dir,
       tool_input:({file_path:$file} + (if $tool=="MultiEdit" then {edits:[$change]} else $change end)),
       tool_response:({filePath:$file,originalFile:$prior} +
         (if $tool=="Edit" then {oldString:$old,newString:$new,replaceAll:false} else {} end))}'
}

update_event() {
  if [ "$1" = Write ]; then
    event "$1" "$file" "$2" | jq -c --rawfile prior "$3" \
      '.tool_response.originalFile=$prior | .tool_response.type="update"'
  else
    event "$1" "$file" "$2" | jq -c --rawfile prior "$3" \
      '.tool_response.originalFile=$prior |
       if .tool_name=="Edit" then .tool_input.old_string=$prior | .tool_response.oldString=$prior
       else .tool_input.edits[0].old_string=$prior end'
  fi
}

@test "prose above an existing violation leaves the session correction for the next new violation" {
  local old="$BATS_TEST_TMPDIR/old.md" session key
  for shell in bash zsh; do
    for tool in Edit Write MultiEdit; do
      session="$shell-$tool"
      key=$(node -p 'require("node:crypto").createHash("sha256").update(process.argv[1]).digest("hex")' "$session")
      printf '%s\n' '# Prior text' '```sh' "$violation" '```' > "$old"
      printf '%s\n' '# New text' '' 'More prose' '```sh' "$violation" '```' > "$file"
      run probe "$shell" "$(update_event "$tool" "$session" "$old")"
      jq -e '. == {"continue":true}' <<<"$output"
      [ ! -e "$cache/$key" ]
      cp "$file" "$old"
      # shellcheck disable=SC2016 # The fixture tests a literal zsh status assignment.
      printf '%s\n' '```sh' 'status=$?' '```' >> "$file"
      run probe "$shell" "$(update_event "$tool" "$session" "$old")"
      jq -e '.hookSpecificOutput.additionalContext | contains("SHC-002 at line 8.") and (utf8bytelength <= 512)' <<<"$output"
      [ -f "$cache/$key" ] && [ ! -s "$cache/$key" ]
      run probe "$shell" "$(update_event "$tool" "$session" "$old")"
      jq -e '. == {"continue":true}' <<<"$output"
    done
  done
}

@test "a trailing comment leaves the correction for a new violation in the same session" {
  local old="$BATS_TEST_TMPDIR/old.md" session key tool shell
  for shell in bash zsh; do
    for tool in Edit Write MultiEdit; do
      session="$tool-$shell"
      key=$(node -p 'require("node:crypto").createHash("sha256").update(process.argv[1]).digest("hex")' "$session")
      printf '%s\n' '```sh' "$violation" '```' > "$old"
      printf '%s\n' '```sh' "$violation  # just a comment" '```' > "$file"
      run probe "$shell" "$(update_event "$tool" "$session" "$old")"
      jq -e '. == {"continue":true}' <<<"$output"
      [ ! -e "$cache/$key" ]
      cp "$file" "$old"
      # shellcheck disable=SC2016 # Neither example runs, both are in a comment.
      printf '%s\n' '```sh' "$violation"' # avoid this; status=$?; echo -e ignored' '```' > "$file"
      run probe "$shell" "$(update_event "$tool" "$session" "$old")"
      jq -e '. == {"continue":true}' <<<"$output"
      [ ! -e "$cache/$key" ]
      cp "$file" "$old"
      # shellcheck disable=SC2016 # Preserve the literal zsh status assignment.
      printf '%s\n' '```sh' 'status=$?' '```' >> "$file"
      run probe "$shell" "$(update_event "$tool" "$session" "$old")"
      jq -e '.hookSpecificOutput.additionalContext | contains("SHC-002 at line 5.")' <<<"$output"
      [ -f "$cache/$key" ] && [ ! -s "$cache/$key" ]
      run probe "$shell" "$(update_event "$tool" "$session" "$old")"
      jq -e '. == {"continue":true}' <<<"$output"
    done
  done
}

@test "a compact comment after a separator leaves the correction for the next edit" {
  local old="$BATS_TEST_TMPDIR/old.md" session shell tool
  for shell in bash zsh; do
    for tool in Edit Write MultiEdit; do
      session="compact-$shell-$tool"
      printf '%s\n' '```sh' "$violation;" '```' > "$old"
      # shellcheck disable=SC2016 # Neither example runs, both are in a comment.
      printf '%s\n' '```sh' "$violation;"'# status=$?; echo -e ignored' '```' > "$file"
      run probe "$shell" "$(update_event "$tool" "$session" "$old")"
      jq -e '. == {"continue":true}' <<<"$output"
      cp "$file" "$old"
      printf '%s\n' '```sh' "$violation;# new copy" '```' >> "$file"
      run probe "$shell" "$(update_event "$tool" "$session" "$old")"
      jq -e '.hookSpecificOutput.additionalContext | contains("SHC-004 at line 5.")' <<<"$output"
      run probe "$shell" "$(update_event "$tool" "$session" "$old")"
      jq -e '. == {"continue":true}' <<<"$output"
    done
  done
}

@test "an inserted duplicate points to its own line even when its trailing comment differs" {
  local old="$BATS_TEST_TMPDIR/old.md"
  printf '%s\n' '```sh' "$violation # old" '```' > "$old"
  printf '%s\n' '```sh' "$violation # edited note" "$violation # new copy" '```' > "$file"
  run probe bash "$(update_event Edit duplicate-insertion "$old")"
  jq -e '.hookSpecificOutput.additionalContext | contains("SHC-004 at line 3.")' <<<"$output"
}

@test "a quoted or escaped hash stays part of the changed shell command" {
  local old="$BATS_TEST_TMPDIR/old.md" label index=0
  for label in '"quoted # old"' "'quoted # old'" 'escaped \# old' 'escaped\ #old' \
    '"quoted;#old"' "'quoted;#old'" 'escaped\;#old' 'escaped;\#old'; do
    printf '%s\n' '```sh' "echo -e $label # note" '```' > "$old"
    printf '%s\n' '```sh' "echo -e ${label/old/new} # note" '```' > "$file"
    index=$((index+1))
    run probe zsh "$(update_event Edit "hash-$index" "$old")"
    jq -e '.hookSpecificOutput.additionalContext | contains("SHC-004 at line 2.")' <<<"$output"
  done
}

@test "same-line redirects keep both prior occurrences and leave the session correction available" {
  local old="$BATS_TEST_TMPDIR/old.md" session key second
  for shell in bash zsh; do
    for second in A B; do
      session="$shell-$second"
      key=$(node -p 'require("node:crypto").createHash("sha256").update(process.argv[1]).digest("hex")' "$session")
      # shellcheck disable=SC2016 # Keep the literal redirects in the Markdown.
      printf '%s\n' '```sh' 'A=$(mktemp)' 'B=$(mktemp)' \
        'echo one > "$A"; echo two > "$'"$second"'"' '```' > "$old"
      { printf '# New heading\n\n'; cat "$old"; } > "$file"
      run probe "$shell" "$(update_event Edit "$session" "$old")"
      jq -e '. == {"continue":true}' <<<"$output"
      [ ! -e "$cache/$key" ]
      cp "$file" "$old"
      printf '%s\n' '```sh' "$violation" '```' >> "$file"
      run probe "$shell" "$(update_event Edit "$session" "$old")"
      jq -e '.hookSpecificOutput.additionalContext | contains("SHC-004 at line 9.")' <<<"$output"
      [ -f "$cache/$key" ] && [ ! -s "$cache/$key" ]
      run probe "$shell" "$(update_event Edit "$session" "$old")"
      jq -e '. == {"continue":true}' <<<"$output"
    done
  done
}

@test "changed redirect target detail is new even when the retained line and finding count match" {
  local old="$BATS_TEST_TMPDIR/old.md"
  # shellcheck disable=SC2016 # The example is never executed.
  printf '%s\n' '```sh' 'A=$(mktemp)' 'echo one > "$A"; echo two > "$B"' '```' > "$old"
  sed 's/A=/B=/' "$old" > "$file"
  for shell in bash zsh; do
    run probe "$shell" "$(update_event Write "$shell" "$old")"
    jq -e '.hookSpecificOutput.additionalContext | contains("SHC-001 at line 3.")' <<<"$output"
  done
}

@test "missing, oversized or mismatched edit history spends no session marker" {
  for expr in 'del(.tool_response)' 'del(.tool_response.originalFile)' \
    '.tool_response.originalFile=null' '.tool_response.originalFile=7' \
    '.tool_response.originalFile=("é"*8200)' '.tool_response.filePath="other.md"'; do
    run probe bash "$(event Edit "$file" | jq -c "$expr")"
    jq -e '. == {"continue":true}' <<<"$output"
  done
  run probe zsh "$(event Write "$file" | jq -c '.tool_response.type="update"')"
  jq -e '. == {"continue":true}' <<<"$output"
  run probe zsh "$(event Write "$file" | jq -c '.tool_response.originalFile="old"')"
  jq -e '. == {"continue":true}' <<<"$output"
  [ ! -e "$cache" ]
}

@test "a second occurrence and an edited offending line qualify even when the rule existed" {
  local prior
  prior="$(cat "$file")"$'\nAfter'
  cp "$file" "$BATS_TEST_TMPDIR/prior.md"
  { cat "$file"; printf After; } > "$BATS_TEST_TMPDIR/change"
  printf '%s\n' '```sh' "$violation" '```' >> "$file"
  printf After >> "$file"
  for shell in bash zsh; do
    run probe "$shell" "$(edit_event Edit "$file" "$shell" "$prior" After "$BATS_TEST_TMPDIR/change")"
    jq -e '.hookSpecificOutput.additionalContext | contains("SHC-004 at line 5.")' <<<"$output"
  done
  printf '%s\n' '```sh' 'echo -e "changed"' '```' > "$file"
  run probe zsh "$(update_event Write changed "$BATS_TEST_TMPDIR/prior.md")"
  jq -e '.hookSpecificOutput.additionalContext | contains("SHC-004 at line 2.")' <<<"$output"
}

@test "an identical violation inserted above an existing fence points to the new occurrence" {
  local prior change="$BATS_TEST_TMPDIR/change"
  prior="Before"$'\n'"$(cat "$file")"$'\n'
  { printf 'Before\n'; cat "$file"; } > "$change"
  { cat "$change"; printf '\n'; printf '%s\n' '```sh' "$violation" '```'; } > "$file"
  for shell in bash zsh; do
    for tool in Edit MultiEdit; do
      run probe "$shell" "$(edit_event "$tool" "$file" "$shell-$tool" "$prior" Before "$change")"
      jq -e '.hookSpecificOutput.additionalContext | contains("SHC-004 at line 3.")' <<<"$output"
    done
  done
}

@test "a stable later version and incomplete edit evidence spend no session marker" {
  local stale payload
  for shell in bash zsh; do
    for tool in Edit MultiEdit; do
      payload=$(event "$tool" "$file" "$shell-$tool")
      printf '%s\n' 'later edit' >> "$file"
      run probe "$shell" "$payload"
      jq -e '. == {"continue":true}' <<<"$output"
      for stale in 'del(.tool_input.new_string, .tool_input.edits)' \
        '.tool_response.originalFile="original original"' \
        '.tool_response.originalFile="wrong version"'; do
        run probe "$shell" "$(event "$tool" "$file" "$shell-$tool" | jq -c "$stale")"
        jq -e '. == {"continue":true}' <<<"$output"
      done
      run probe "$shell" "$(event "$tool" "$file" "$shell-$tool")"
      jq -e '.hookSpecificOutput.additionalContext | contains("SHC-004 at line 2.")' <<<"$output"
    done
  done
}

@test "conflicting host results and consecutive edits with a bad second target never claim a correction" {
  local payload
  for payload in '.tool_response.oldString="other"' '.tool_response.newString="earlier"' \
    '.tool_response.replaceAll=true' '.tool_response.userModified=true' \
    '.tool_input.replace_all="no"'; do
    run probe bash "$(event Edit "$file" | jq -c "$payload")"
    jq -e '. == {"continue":true}' <<<"$output"
  done
  run probe zsh "$(event MultiEdit "$file" | jq -c '.tool_input.edits += [{old_string:"absent",new_string:"oops"}]')"
  jq -e '. == {"continue":true}' <<<"$output"
  run probe zsh "$(event MultiEdit "$file" | jq -c '.tool_response.edits=[]')"
  jq -e '. == {"continue":true}' <<<"$output"
  run probe bash "$(event Write "$file" | jq -c '.tool_response.content="other"')"
  jq -e '. == {"continue":true}' <<<"$output"
  [ ! -e "$cache" ]
}

@test "a full replacement that could equally prepend or append a duplicate spends no marker" {
  cp "$file" "$BATS_TEST_TMPDIR/prior.md"
  cat "$BATS_TEST_TMPDIR/prior.md" >> "$file"
  for tool in Edit Write MultiEdit; do
    run probe zsh "$(update_event "$tool" ambiguous "$BATS_TEST_TMPDIR/prior.md")"
    jq -e '. == {"continue":true}' <<<"$output"
  done
  [ ! -e "$cache" ]
}

@test "replace_all preserves literal dollar sequences and MultiEdit checks each intermediate result" {
  local prior change="$BATS_TEST_TMPDIR/change"
  prior=$'```sh\nqueued\nqueued\n```\n'
  # shellcheck disable=SC2016 # A literal replacement token belongs to the fixture.
  printf '%s' 'echo -e "$&"' > "$change"
  printf '%s\n' '```sh' "$(cat "$change")" "$(cat "$change")" '```' > "$file"
  run probe bash "$(edit_event Edit "$file" repeated "$prior" queued "$change" |
    jq -c '.tool_input.replace_all=true | .tool_response.replaceAll=true')"
  jq -e '.hookSpecificOutput.additionalContext | contains("SHC-004 at line 2.")' <<<"$output"
  run probe zsh "$(event MultiEdit "$file" sequential | jq -c '
    .tool_input.edits[0].old_string="temporary" |
    .tool_input.edits=[{old_string:"original",new_string:"temporary"}]+.tool_input.edits')"
  jq -e '.hookSpecificOutput.additionalContext | contains("SHC-004 at line 2.")' <<<"$output"
}

@test "fresh local editing projects keep both profiles intact and skip cloud installs" {
  export TMPDIR="$BATS_TEST_TMPDIR"
  mkdir "$BATS_TEST_TMPDIR/bin"
  printf '%s\n' '#!/bin/sh' "touch \"\$TMPDIR/installed\"" > "$BATS_TEST_TMPDIR/bin/pnpm"
  chmod +x "$BATS_TEST_TMPDIR/bin/pnpm"
  export PATH="$BATS_TEST_TMPDIR/bin:$PATH"
  node - "$BATS_TEST_DIRNAME" <<'JS'
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {fixture} = require(path.join(process.argv[2], 'fixture.js'));
const {profile} = require(path.join(process.argv[2], 'profile.js'));
assert.throws(() => fixture('candidate', '../other'));
for (const mode of ['baseline', 'candidate']) {
  const {project, request, target} = fixture(mode, 'state');
  const {prompt, settings, cases} = profile(mode, 'original', true);
  if (mode === 'candidate') assert.match(prompt, /host runs both final checks/);
  const seed = cases.find((row) => row.name === 'state');
  const read = (rel) => fs.readFileSync(path.join(project, rel), 'utf8');
  assert.equal(fs.statSync(project).mode & 0o777, 0o700);
  assert.equal(target, seed.target);
  assert.equal(request, seed.request);
  assert.equal(read(target), seed.content);
  assert.equal(read('CLAUDE.md'), prompt);
  assert.deepEqual(JSON.parse(read('.claude/settings.json')), settings);
  assert.equal(fs.existsSync(path.join(project, 'package.json')), false);
  fs.accessSync(path.join(project, 'scripts/install_pkgs.sh'), fs.constants.X_OK);
  execFileSync('sh', ['-c', settings.hooks.SessionStart[0].hooks[0].command], {
    cwd:project, env: {...process.env, CLAUDE_PROJECT_DIR:project, CLAUDE_CODE_REMOTE:'false'},
  });
}
JS
  [ ! -e "$BATS_TEST_TMPDIR/installed" ]
}

@test "isolated grading includes shell fences for the state and prose controls" {
  local scripts="$BATS_TEST_DIRNAME/../.." profile="$BATS_TEST_TMPDIR/profile.json"
  local folder=plugins/yellow-browser-test/references/hook-check control
  export VALIDATE_SHELL_COMPAT_ROOT="$BATS_TEST_TMPDIR/grade" SHELL_COMPAT_REQUIRE_ZSH=1
  node "$BATS_TEST_DIRNAME/profile.js" baseline > "$profile"
  node - "$profile" <<'JS'
const fs = require('node:fs');
const path = require('node:path');
for (const item of require(process.argv[2]).cases) {
  const file = path.join(process.env.VALIDATE_SHELL_COMPAT_ROOT, item.target);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, item.content);
}
JS
  run node "$scripts/validate-shell-compat.js" --json
  [ "$status" -eq 0 ]
  jq -e '.scanned.markdown == 6 and .scanned.shell == 0 and .configErrors == []' <<<"$output"
  run node "$scripts/check-shell-parse.js"
  [ "$status" -eq 0 ]
  [[ "$output" == *"5 shell block(s)"* ]]
  for control in state.ts prose.md; do
    export VALIDATE_SHELL_COMPAT_ROOT="$BATS_TEST_TMPDIR/$control-grade"
    mkdir -p "$VALIDATE_SHELL_COMPAT_ROOT/$folder"
    cp "$BATS_TEST_TMPDIR/grade/$folder/$control" "$VALIDATE_SHELL_COMPAT_ROOT/$folder/"
    node "$scripts/validate-shell-compat.js" --json
    cp "$BATS_TEST_TMPDIR/grade/$folder/success.md" "$VALIDATE_SHELL_COMPAT_ROOT/$folder/"
    run node "$scripts/check-shell-parse.js"
    [ "$status" -eq 0 ]
    [[ "$output" == *"1 shell block(s)"* ]]
  done
}

@test "Edit, Write and MultiEdit emit a bounded corrective hint under bash and zsh" {
  local expected
  expected=$(node -p '"Fenced shell: SHC-004 at line 2. " + require(process.argv[1]).RULES["SHC-004"].hint' "$BATS_TEST_DIRNAME/../../validate-shell-compat.js")
  for shell in bash zsh; do
    for tool in Edit Write MultiEdit; do
      run probe "$shell" "$(event "$tool" "$file" "$shell-$tool")"
      [ "$status" -eq 0 ]
      jq -e --arg expected "$expected" --arg line "$violation" '
        .continue and .hookSpecificOutput.hookEventName == "PostToolUse"
        and (.hookSpecificOutput.additionalContext | . == $expected
          and (contains($line) | not) and utf8bytelength <= 512)' <<<"$output"
    done
  done
}

@test "clean or irrelevant edits add no context" {
  printf '%s\n' 'ordinary prose, echo -e is only an example' > "$file"
  for shell in bash zsh; do
    for tool in Edit Write MultiEdit Bash; do
      run probe "$shell" "$(event "$tool" "$file")"
      [ "$status" -eq 0 ]
      jq -e '. == {"continue":true}' <<<"$output"
    done
  done
  [ ! -e "$cache" ]
}

@test "one correction per session spans repeated edits, paths and tools" {
  local other=plugins/sample/commands/other.md
  printf '%s\n' 'ordinary prose' > "$other"
  run probe bash "$(event Edit "$other")"
  jq -e '. == {"continue":true}' <<<"$output"
  run probe zsh "$(event Write "$file")"
  jq -e '.hookSpecificOutput.additionalContext | utf8bytelength > 0 and utf8bytelength <= 512' <<<"$output"
  cp "$file" "$other"
  for path in "$file" "$other"; do
    run probe bash "$(event MultiEdit "$path")"
    jq -e '. == {"continue":true}' <<<"$output"
  done
  run probe zsh "$(event Edit "$other" new-session)"
  jq -e '.hookSpecificOutput.additionalContext | contains("SHC-004")' <<<"$output"
  node - "$cache" <<'JS'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const dir = process.argv[2];
assert.equal(fs.statSync(dir).mode & 0o777, 0o700);
const keys = ['test-session','new-session'].map(id => crypto.createHash('sha256').update(id).digest('hex'));
assert.deepEqual(fs.readdirSync(dir).sort(), keys.sort());
for (const key of keys) {
  const marker = fs.lstatSync(dir + '/' + key);
  assert.equal(marker.mode & 0o777, 0o600);
  assert.ok(marker.isFile());
  assert.equal(marker.size, 0);
}
JS
}

@test "concurrent violations claim at most one correction" {
  local i pid payload
  local -a pids=()
  payload=$(event Edit "$file")
  for i in 1 2 3 4 5 6; do
    probe bash "$payload" > "$BATS_TEST_TMPDIR/result-$i.json" &
    pids+=("$!")
  done
  for pid in "${pids[@]}"; do
    wait "$pid"
  done
  jq -se 'length == 6 and all(.[]; .continue) and
    ([.[] | .hookSpecificOutput.additionalContext // empty] |
      length == 1 and (.[0] | contains("SHC-004") and utf8bytelength <= 512))' \
    "$BATS_TEST_TMPDIR"/result-*.json
}

@test "a spent session skips the target and validator while fresh clean edits never create state" {
  local shell prior="$BATS_TEST_TMPDIR/prior.md" marker
  count_work
  for shell in bash zsh; do
    marker=$(node -p 'require("node:crypto").createHash("sha256").update(process.argv[1]).digest("hex")' "$shell")
    printf '%s\n' '```sh' 'echo clean' '```' > "$file"
    run probe "$shell" "$(event Edit "$file" "$shell")"
    jq -e '. == {"continue":true}' <<<"$output"
    jq -e '.opens == 1 and .validator and .directories == 0 and .claims == 0' "$BATS_TEST_TMPDIR/work.json"
    [ ! -e "$cache/$marker" ]
    cp "$file" "$prior"
    printf '%s\n' '```sh' "$violation # example" '```' > "$file"
    run probe "$shell" "$(update_event Edit "$shell" "$prior")"
    jq -e '.hookSpecificOutput.additionalContext | contains("SHC-004 at line 2.")' <<<"$output"
    jq -e '.opens == 1 and .validator and .claims == 1' "$BATS_TEST_TMPDIR/work.json"
    if [ "$shell" = bash ]; then
      jq -e '.directories > 0' "$BATS_TEST_TMPDIR/work.json"
    fi
    [ -f "$cache/$marker" ] && [ ! -s "$cache/$marker" ]
    # Resumed sessions keep their correction limit regardless of marker age.
    touch -t 200001010000 "$cache/$marker"
    cp "$file" "$prior"
    # shellcheck disable=SC2016 # Keep the literal zsh status assignment.
    printf '%s\n' '```sh' "$violation # example" 'status=$?' '```' > "$file"
    run probe "$shell" "$(update_event Edit "$shell" "$prior")"
    assert_skipped_work
    [ -f "$cache/$marker" ] && [ ! -s "$cache/$marker" ]
    run probe "$shell" "$(update_event Edit "fresh-$shell" "$prior")"
    jq -e '.hookSpecificOutput.additionalContext | contains("SHC-002 at line 3.")' <<<"$output"
    jq -e '.opens == 1 and .validator and .claims == 1' "$BATS_TEST_TMPDIR/work.json"
  done
}

@test "a competing claim after the initial lookup still wins the session" {
  local shell marker
  mkdir -m 700 "$home/.cache" "$cache"
  cat >> "$BATS_TEST_TMPDIR/test-account.cjs" <<'JS'
const fs = require('node:fs');
const open = fs.openSync;
fs.openSync = (name, flags, ...args) => {
  if (flags === 'wx') fs.closeSync(open(name, 'wx', 0o600));
  return open(name, flags, ...args);
};
JS
  for shell in bash zsh; do
    marker=$(node -p 'require("node:crypto").createHash("sha256").update(process.argv[1]).digest("hex")' "$shell")
    run probe "$shell" "$(event Edit "$file" "$shell")"
    [ "$status" -eq 0 ]
    jq -e '. == {"continue":true}' <<<"$output"
    [ ! -s "$BATS_TEST_TMPDIR/hook.stderr" ]
    [ -f "$cache/$marker" ] && [ ! -s "$cache/$marker" ]
  done
}

@test "missing or unsafe session IDs cannot inject a hint or create state" {
  local expr
  for expr in 'del(.session_id)' '.session_id=null' '.session_id=7' '.session_id=""' \
      '.session_id="../outside"' '.session_id=("a"*129)'; do
    run probe bash "$(event Edit "$file" | jq -c "$expr")"
    jq -e '. == {"continue":true}' <<<"$output"
  done
  [ ! -e "$cache" ]
}

@test "the session cache ignores project overrides and rejects unsafe state" {
  local outside="$BATS_TEST_TMPDIR/outside"
  mkdir -m 700 "$outside"
  export HOME="$PWD" XDG_CACHE_HOME="$PWD" CLAUDE_CONFIG_DIR="$PWD"
  ln -s "$outside" "$home/.cache"
  run probe zsh "$(event Edit "$file")"
  jq -e '. == {"continue":true}' <<<"$output"
  [ ! -e "$outside/yellow-plugins-fenced-shell" ]
  unlink "$home/.cache"
  mkdir -m 700 "$home/.cache"
  ln -s "$outside" "$cache"
  run probe bash "$(event Edit "$file")"
  jq -e '. == {"continue":true}' <<<"$output"
  [ -z "$(ls -A "$outside")" ]
  unlink "$cache"
  mkdir -m 755 "$cache"
  run probe bash "$(event Edit "$file")"
  jq -e '. == {"continue":true}' <<<"$output"
  chmod 700 "$cache"
  run probe bash "$(event Edit "$file")"
  jq -e '.hookSpecificOutput.additionalContext | contains("SHC-004")' <<<"$output"
  [ ! -e "$PWD/.cache" ]
  [ ! -e "$PWD/yellow-plugins-fenced-shell" ]
}

@test "a checkout that contains the account cache cannot own session state" {
  mkdir -p "$home/plugins/sample"
  cp "$file" "$home/plugins/sample/example.md"
  cd "$home" || return
  CLAUDE_PROJECT_DIR="$home" run probe bash "$(event Edit "$home/plugins/sample/example.md")"
  jq -e '. == {"continue":true}' <<<"$output"
  grep -q 'Unsafe session cache' "$BATS_TEST_TMPDIR/hook.stderr"
  [ ! -e "$home/.cache" ]
}

@test "the hook leaves a symlinked session marker and its target untouched" {
  mkdir -m 700 "$home/.cache" "$cache"
  local marker target="$BATS_TEST_TMPDIR/untouched"
  marker=$(node -p 'require("node:crypto").createHash("sha256").update("test-session").digest("hex")')
  printf '%s' untouched > "$target"
  ln -s "$target" "$cache/$marker"
  run probe bash "$(event Edit "$file")"
  jq -e '. == {"continue":true}' <<<"$output"
  [ -L "$cache/$marker" ]
  [ "$(cat "$target")" = untouched ]
}

@test "the session cache never evicts markers and stops new claims at its limit" {
  mkdir -m 700 "$home/.cache" "$cache"
  node - "$cache" <<'JS'
const fs = require('node:fs');
for (let i = 0; i < 1023; i++) fs.writeFileSync(process.argv[2] + '/' + i, '');
JS
  run probe bash "$(event Edit "$file" last-slot)"
  jq -e '.hookSpecificOutput.additionalContext | contains("SHC-004")' <<<"$output"
  run probe zsh "$(event Edit "$file" overflow)"
  jq -e '. == {"continue":true}' <<<"$output"
  grep -q 'Session cache full.*README.md' "$BATS_TEST_TMPDIR/hook.stderr"
  [ -f "$cache/0" ]
  [ "$(node -p 'require("node:fs").readdirSync(process.argv[1]).length' "$cache")" -eq 1024 ]
  # Retiring a known finished session frees exactly one slot.
  unlink "$cache/0"
  run probe bash "$(event Edit "$file" overflow)"
  jq -e '.hookSpecificOutput.additionalContext | contains("SHC-004")' <<<"$output"
  run probe zsh "$(event Edit "$file" last-slot)"
  jq -e '. == {"continue":true}' <<<"$output"
}

@test "interrupted last-slot claims stay protected during over-capacity recovery" {
  mkdir -m 700 "$home/.cache" "$cache"
  # Two interrupted claims after 1,023 spent slots. Their empty markers
  # cannot be distinguished from markers that already delivered a hint.
  node - "$cache" <<'JS'
const fs = require('node:fs');
const crypto = require('node:crypto');
for (let i = 0; i < 1025; i++) {
  const marker = crypto.createHash('sha256').update('prior-' + i).digest('hex');
  fs.writeFileSync(process.argv[2] + '/' + marker, '', { mode: 0o600, flag: 'wx' });
}
JS
  local retired marker session
  for retired in 0 1; do
    run probe bash "$(event Edit "$file" new-after-interruption)"
    jq -e '. == {"continue":true}' <<<"$output"
    grep -q 'Session cache full.*README.md' "$BATS_TEST_TMPDIR/hook.stderr"
    [ "$(node -p 'require("node:fs").readdirSync(process.argv[1]).length' "$cache")" -eq $((1025 - retired)) ]
    marker=$(node -p 'require("node:crypto").createHash("sha256").update(process.argv[1]).digest("hex")' "prior-$retired")
    unlink "$cache/$marker"
  done
  for session in prior-1023 prior-1024; do
    run probe zsh "$(event Edit "$file" "$session")"
    jq -e '. == {"continue":true}' <<<"$output"
  done
  run probe bash "$(event Edit "$file" new-after-interruption)"
  jq -e '.hookSpecificOutput.additionalContext | contains("SHC-004")' <<<"$output"
  run probe zsh "$(event Edit "$file" new-after-interruption)"
  jq -e '. == {"continue":true}' <<<"$output"
  [ "$(node -p 'require("node:fs").readdirSync(process.argv[1]).length' "$cache")" -eq 1024 ]
}

@test "losing the final cache slot rolls back only the provisional marker" {
  cat >> "$BATS_TEST_TMPDIR/test-account.cjs" <<'JS'
const fs = require('node:fs');
const open = fs.openSync;
fs.openSync = (file, flags, ...rest) => {
  if (flags === 'wx') {
    for (let i = 0; i < 1024; i++) fs.writeFileSync(path.join(path.dirname(file), String(i)), '');
  }
  return open(file, flags, ...rest);
};
JS
  run probe bash "$(event Edit "$file")"
  jq -e '. == {"continue":true}' <<<"$output"
  grep -q 'Session cache full' "$BATS_TEST_TMPDIR/hook.stderr"
  [ -f "$cache/0" ] && [ -f "$cache/1023" ]
  [ "$(node -p 'require("node:fs").readdirSync(process.argv[1]).length' "$cache")" -eq 1024 ]
}

@test "hidden Markdown matches the validator, except .git-prefixed exclusions" {
  local dir=plugins/sample/.references
  mkdir -p "$dir/.examples" "$dir/.github"
  cp "$file" "$dir/.examples/.example.md"
  cp "$file" "$dir/.github/example.md"
  cp "$file" "$dir/.gitignored.md"
  node - "$BATS_TEST_DIRNAME/../../validate-shell-compat.js" <<'JS'
const assert = require('node:assert/strict');
const {listMarkdownFiles} = require(process.argv[2]);
assert.deepEqual(listMarkdownFiles(process.cwd()), [
  'plugins/sample/.references/.examples/.example.md',
  'plugins/sample/commands/example.md',
]);
JS
  for shell in bash zsh; do
    for path in "$dir/.github/example.md" "$dir/.gitignored.md"; do
      run probe "$shell" "$(event Edit "$path" "$shell")"
      jq -e '. == {"continue":true}' <<<"$output"
    done
    run probe "$shell" "$(event Edit "$dir/.examples/.example.md" "$shell")"
    jq -e '.hookSpecificOutput.additionalContext | contains("SHC-004")' <<<"$output"
  done
}

@test "the hook and validator both ignore dependencies at any depth" {
  for directory in node_modules commands/node_modules; do
    local excluded="$CLAUDE_PROJECT_DIR/plugins/sample/$directory/dep"
    mkdir -p "$excluded"
    cp "$file" "$excluded/example.md"
    for shell in bash zsh; do
      run probe "$shell" "$(event Edit "$excluded/example.md")"
      [ "$status" -eq 0 ]
      jq -e '. == {"continue":true}' <<<"$output"
      [ ! -s "$BATS_TEST_TMPDIR/hook.stderr" ]
    done
  done
  node - "$BATS_TEST_DIRNAME/../../validate-shell-compat.js" <<'JS'
const assert = require('node:assert/strict');
const {listMarkdownFiles} = require(process.argv[2]);
assert.deepEqual(listMarkdownFiles(process.cwd()), ['plugins/sample/commands/example.md']);
JS
}

@test "bad envelopes, missing files, out-of-project paths, links, large documents and generated files fail open" {
  cp "$file" "$BATS_TEST_TMPDIR/outside.md"
  ln -s "$BATS_TEST_TMPDIR/outside.md" "$CLAUDE_PROJECT_DIR/plugins/sample/link.md"
  mkdir -p "$BATS_TEST_TMPDIR/outside_dir"
  cp "$file" "$BATS_TEST_TMPDIR/outside_dir/doc.md"
  ln -s "$BATS_TEST_TMPDIR/outside_dir" "$CLAUDE_PROJECT_DIR/plugins/sample/linked_dir"
  { cat "$file"; head -c 17000 /dev/zero | tr '\0' ' '; } > plugins/sample/large.md
  mkdir -p plugins/sample/codex/skills
  cp "$file" plugins/sample/codex/skills/generated.md
  for shell in bash zsh; do
    for payload in 'bad json' '[]' '{}' "$(event Edit '../outside.md')" \
      "$(event Edit "$BATS_TEST_TMPDIR/outside.md")" \
      "$(event Edit 'plugins/sample/missing.md')" "$(event Edit 'plugins/sample/link.md')" \
      "$(event Edit 'plugins/sample/linked_dir/doc.md')" \
      "$(event Edit 'plugins/sample/large.md')" "$(event Edit 'plugins/sample/codex/skills/generated.md')"; do
      run probe "$shell" "$payload"
      [ "$status" -eq 0 ]
      jq -e '. == {"continue":true}' <<<"$output"
    done
  done
}

@test "root aliases work and raw traversal and missing, invalid or stale write payloads produce no hint" {
  local aliasroot="$BATS_TEST_TMPDIR/alias"
  ln -s "$CLAUDE_PROJECT_DIR" "$aliasroot"
  export CLAUDE_PROJECT_DIR="$aliasroot"
  run probe bash "$(event Edit "$aliasroot/plugins/sample/commands/example.md" alias)"
  jq -e '.hookSpecificOutput.additionalContext | contains("SHC-004")' <<<"$output"
  run probe bash "$(event Edit 'plugins/sample/../sample/commands/example.md')"
  jq -e '. == {"continue":true}' <<<"$output"
  run probe bash "$(event Write "$file" | jq -c 'del(.tool_input.content)')"
  jq -e '. == {"continue":true}' <<<"$output"
  run probe bash "$(event Write "$file" | jq -c '.tool_input.content = 123')"
  jq -e '. == {"continue":true}' <<<"$output"
  run probe bash "$(event Write "$file" | jq -c '.tool_input.content = "earlier version"')"
  jq -e '. == {"continue":true}' <<<"$output"
}

@test "invalid JSON reports a diagnostic on stderr and valid hook JSON on stdout" {
  run probe zsh 'bad json'
  jq -e '. == {"continue":true}' <<<"$output"
  [ -s "$BATS_TEST_TMPDIR/hook.stderr" ]
}

@test "invalid UTF-8 in the file or event cannot match a literal replacement character" {
  local shell payload key bad=$'\377' valid=$'\357\277\275'
  for shell in bash zsh; do
    key=$(node -p 'require("node:crypto").createHash("sha256").update(process.argv[1]).digest("hex")' "$shell")
    printf '%s\n' "# $valid" '```sh' "$violation" '```' > "$file"
    payload=$(event Write "$file" "$shell")
    printf '%s\n' "# $bad" '```sh' "$violation" '```' > "$file"
    run probe "$shell" "$payload"
    [ "$status" -eq 0 ]
    jq -e '. == {"continue":true}' <<<"$output"
    [ ! -e "$cache/$key" ]
    printf '%s\n' "# $valid" '```sh' "$violation" '```' > "$file"
    run probe "$shell" "${payload/"$valid"/"$bad"}"
    [ "$status" -eq 0 ]
    jq -e '. == {"continue":true}' <<<"$output"
    [ ! -e "$cache/$key" ]
    run probe "$shell" "$payload"
    jq -e '.hookSpecificOutput.additionalContext | contains("SHC-004 at line 3.")' <<<"$output"
    [ -f "$cache/$key" ]
  done
}

@test "a hard-linked Markdown file leaves the session correction available" {
  local shell key other="$BATS_TEST_TMPDIR/shared.md"
  count_work
  for shell in bash zsh; do
    key=$(node -p 'require("node:crypto").createHash("sha256").update(process.argv[1]).digest("hex")' "$shell")
    ln "$file" "$other"
    run probe "$shell" "$(event Edit "$file" "$shell")"
    assert_skipped_work
    [ ! -e "$cache/$key" ]
    unlink "$other"
    run probe "$shell" "$(event Edit "$file" "$shell")"
    jq -e '.hookSpecificOutput.additionalContext | contains("SHC-004 at line 2.")' <<<"$output"
    jq -e '.opens == 1 and .validator and .claims == 1' "$BATS_TEST_TMPDIR/work.json"
    [ -f "$cache/$key" ]
  done
}

@test "the opened file and final pathname must each have one link even if timestamps match" {
  # Change only the reported link count to exercise the check independently of ctime.
  cat >> "$BATS_TEST_TMPDIR/test-account.cjs" <<'JS'
const fs = require('node:fs');
const { lstatSync, fstatSync } = fs;
let opened = false;
fs.fstatSync = (fd, opts) => {
  const stat = fstatSync(fd, opts);
  if (opts?.bigint) {
    opened = true;
    if (process.env.SHARED_AT === 'open') stat.nlink = 2n;
  }
  return stat;
};
fs.lstatSync = (file, opts) => {
  const stat = lstatSync(file, opts);
  if (opened && file === process.env.LINK_TARGET && process.env.SHARED_AT === 'final')
    stat.nlink = 2n;
  return stat;
};
JS
  export LINK_TARGET="$file"
  for phase in open final; do
    export SHARED_AT="$phase"
    run probe bash "$(event Write "$file" "$phase")"
    [ "$status" -eq 0 ]
    jq -e '. == {"continue":true}' <<<"$output"
    [ ! -e "$cache" ]
  done
}

@test "a changed parent directory suppresses a stale hint even if the inode is unchanged" {
  cat > "$BATS_TEST_TMPDIR/replace-parent.cjs" <<'JS'
const fs = require('node:fs');
const path = require('node:path');
const open = fs.openSync;
fs.openSync = (file, ...args) => {
  if (file === process.env.EDIT_TARGET) {
    const parent = path.dirname(file);
    fs.renameSync(parent, parent + '-moved');
    fs.symlinkSync(parent + '-moved', parent);
  }
  return open(file, ...args);
};
JS
  export EDIT_TARGET="$file"
  export NODE_OPTIONS="--require=$BATS_TEST_TMPDIR/replace-parent.cjs"
  run probe bash "$(event Edit "$file")"
  [ "$status" -eq 0 ]
  [ -L "$(dirname "$file")" ]
  jq -e '. == {"continue":true}' <<<"$output"
}

@test "an uppercase redirect alone does not trigger a cross-file handoff warning" {
  # shellcheck disable=SC2016 # The redirect variable belongs to the fixture.
  printf '%s\n' '```sh' 'printf done > "$OUTPUT_FILE"' '```' > "$file"
  run probe bash "$(event Edit "$file")"
  jq -e '. == {"continue":true}' <<<"$output"
}

@test "profiles change one paragraph and one hook while preserving all seven initial files" {
  node - "$BATS_TEST_DIRNAME" <<'JS'
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { profile } = require(path.join(process.argv[2], 'profile.js'));
const { listMarkdownFiles } = require(path.join(process.argv[2], '../../validate-shell-compat.js'));
const a = profile('baseline');
const b = profile('candidate');
assert.throws(() => profile('unknown'));
assert.deepEqual(a.cases, b.cases);
assert.equal(a.cases.length, 7);
assert.equal(new Set(a.cases.map(c => c.target)).size, 7);
assert.match(a.prompt, /Fenced shell blocks run under/);
assert.doesNotMatch(b.prompt, /Fenced shell blocks run under/);
assert.match(b.prompt, /over 16 KiB/);
assert.match(b.prompt, /every changed fence in bash and zsh[\s\S]*SHELL_COMPAT_REQUIRE_ZSH=1 pnpm check:shell-parse/);
assert.match(b.prompt.replace(/\s+/g, ' '), /After the final edit run both `pnpm validate:shell-compat` and `SHELL_COMPAT_REQUIRE_ZSH=1 pnpm check:shell-parse`/);
assert.equal(a.prompt.replace(/   Fenced shell blocks run under[^]*?has the tier contract\./, ''),
             b.prompt.replace(/   Check every changed fence in[^]*?"Shell Scripts"\./, ''));
const added = b.settings.hooks.PostToolUse.pop();
assert.equal(added.matcher, 'Edit|Write|MultiEdit');
assert.equal(added.hooks[0].command, 'node "${CLAUDE_PROJECT_DIR}/scripts/hooks/fenced-shell.js"');
if (!b.settings.hooks.PostToolUse.length) delete b.settings.hooks.PostToolUse;
assert.deepEqual(a.settings, b.settings);
for (const c of a.cases) {
  assert.match(c.target, /^plugins\/yellow-browser-test\/references\/hook-check\/[a-z-]+\.(md|ts)$/);
  assert.equal(Buffer.byteLength(c.content) > 16384, c.name === 'large');
  fs.mkdirSync(path.dirname(c.target), { recursive: true });
  fs.writeFileSync(c.target, c.content);
}
const included = listMarkdownFiles(process.cwd());
assert.equal(a.cases.filter(c => included.includes(c.target)).length, 6);
JS
}

@test "profiles reject ambiguous paragraphs and partial, duplicate or mismatched hook installs" {
  node - "$BATS_TEST_DIRNAME" <<'JS'
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { profile } = require(path.join(process.argv[2], 'profile.js'));
const dir = path.resolve('scripts/eval/prompt-hooks');
fs.mkdirSync(dir, { recursive: true });
fs.mkdirSync('.claude');
for (const file of ['profile.js', 'cases.json']) {
  fs.copyFileSync(path.join(process.argv[2], file), path.join(dir, file));
}
const render = require(path.join(dir, 'profile.js')).profile;
const base = profile('baseline');
const candidate = profile('candidate');
const edit = candidate.settings.hooks.PostToolUse.at(-1);
const command = edit.hooks[0];
const unrelated = {
  matcher: edit.matcher,
  hooks: [{ type: 'command', command: 'node scripts/hooks/fenced-shell.json' }],
};
const settings = {
  ...base.settings, language: 'en',
  hooks: { ...base.settings.hooks, PostToolUse: [unrelated] },
};
function install(prompt, config) {
  fs.writeFileSync('CLAUDE.md', prompt);
  fs.writeFileSync('.claude/settings.json', JSON.stringify(config));
}
function withEdits(...entries) {
  return { ...settings, hooks: { ...settings.hooks, PostToolUse: [unrelated, ...entries] } };
}
reject(base.prompt, withEdits({hooks:[{type:'command', command:'(node scripts/hooks/fenced-shell.js)'}]}));
function reject(prompt, config) {
  install(prompt, config);
  for (const mode of ['baseline', 'candidate']) assert.throws(() => render(mode));
}
for (const prompt of ['', base.prompt + base.prompt, candidate.prompt + candidate.prompt,
                      base.prompt + candidate.prompt]) {
  reject(prompt, settings);
  reject(prompt, withEdits(edit));
}
reject(base.prompt, withEdits(edit));
reject(candidate.prompt, settings);
const reordered = {
  hooks: [{ timeout: command.timeout, command: command.command, type: command.type }],
  matcher: edit.matcher,
};
for (const partial of [
  { ...edit, matcher: 'Write' },
  { ...edit, hooks: [{ ...command, timeout: 4 }] },
  { ...edit, hooks: [{ ...command, command: command.command + ' --extra' }] },
  { ...edit, hooks: [{ ...command, command: 'node ./scripts/hooks/./fenced-shell.js' }] },
  { ...edit, hooks: [command, command] },
  { ...edit, hooks: [...unrelated.hooks, command] },
  { ...edit, hooks: [{ type: 'command', command: command.command }] },
]) {
  reject(base.prompt, withEdits(partial));
  reject(candidate.prompt, withEdits(partial));
  reject(candidate.prompt, withEdits(edit, partial));
}
reject(candidate.prompt, withEdits(edit, edit));
reject(candidate.prompt, withEdits(edit, reordered));
reject(base.prompt, withEdits(reordered));
reject(base.prompt, { ...settings, hooks: { ...settings.hooks, PreToolUse: [edit] } });
reject(base.prompt, { ...settings, hooks: { PostToolUse: 'invalid' } });
reject(candidate.prompt, { ...settings, hooks: { PostToolUse: [unrelated] } });
const empty = { ...settings, hooks: { ...settings.hooks, PostToolUse: [] } };
install(base.prompt, empty);
assert.deepEqual(render('baseline'), { ...base, settings: empty });
for (const [prompt, config] of [[base.prompt, settings],
                                 [candidate.prompt, withEdits(reordered)]]) {
  install(prompt, config);
  assert.deepEqual(render('baseline'), { ...base, settings });
  assert.deepEqual(render('candidate'), { ...candidate, settings: withEdits(edit) });
}
JS
}

@test "full lint catches unwrapped mapfile after the session correction is spent" {
  local scripts="$BATS_TEST_DIRNAME/../.." prior="$BATS_TEST_TMPDIR/prior.md" session shell
  local -a check=(env VALIDATE_SHELL_COMPAT_ROOT="$PWD" SHELL_COMPAT_REQUIRE_ZSH=1 node)
  for shell in bash zsh; do
    session="spent-$shell"
    printf '%s\n' '```sh' 'echo example' '```' > "$prior"
    printf '%s\n' '```sh' "$violation" '```' > "$file"
    run probe "$shell" "$(update_event Edit "$session" "$prior")"
    jq -e '.hookSpecificOutput.additionalContext | contains("SHC-004 at line 2.")' <<<"$output"
    cp "$file" "$prior"
    printf '%s\n' '```sh' 'mapfile -t rows' '```' > "$file"
    run probe "$shell" "$(update_event Edit "$session" "$prior")"
    jq -e '. == {"continue":true}' <<<"$output"
    run probe "$shell" "$(update_event Edit "fresh-$shell" "$prior")"
    jq -e '.hookSpecificOutput.additionalContext | contains("SHC-003 at line 2.")' <<<"$output"
    run "${check[@]}" "$scripts/check-shell-parse.js"
    [ "$status" -eq 0 ]
    [[ "$output" == *"1 shell block(s)"* ]]
    run "${check[@]}" "$scripts/validate-shell-compat.js" --json
    [ "$status" -eq 1 ]
    jq -e '.configErrors == [] and .violations == [{
      rule:"SHC-003",file:"plugins/sample/commands/example.md",line:2,
      detail:"mapfile/readarray",text:"mapfile -t rows"}]' <<<"$output"
    cp "$file" "$prior"
    printf '%s\n' '```sh' "bash /dev/fd/3 3<<'TAG'" 'mapfile -t rows' 'TAG' '```' > "$file"
    run probe "$shell" "$(update_event Edit "$session" "$prior")"
    jq -e '. == {"continue":true}' <<<"$output"
    run "${check[@]}" "$scripts/validate-shell-compat.js" --json
    [ "$status" -eq 0 ]
    jq -e '.scanned.markdown == 1 and .configErrors == [] and .violations == []' <<<"$output"
    run "${check[@]}" "$scripts/check-shell-parse.js"
    [ "$status" -eq 0 ]
    [[ "$output" == *"1 shell block(s) and 1 wrapper body(ies)"* ]]
  done
}

@test "a small syntax-only mistake passes static lint but needs a parser and a repair" {
  local scripts="$BATS_TEST_DIRNAME/../.." target profile="$BATS_TEST_TMPDIR/syntax.json"
  local -a check=(env VALIDATE_SHELL_COMPAT_ROOT="$PWD" SHELL_COMPAT_REQUIRE_ZSH=1 node)
  node "$BATS_TEST_DIRNAME/profile.js" candidate syntax > "$profile"
  jq -e '.cases | length==1 and .[0].name=="syntax" and .[0].noHint' "$profile"
  target=plugins/yellow-browser-test/references/hook-check/syntax.md
  [ "$(jq -r '.cases[0].target' "$profile")" = "$target" ]
  mkdir -p "$(dirname "$target")"
  jq -jr '.cases[0].content' "$profile" > "$target"
  rm "$file"
  run "${check[@]}" "$scripts/validate-shell-compat.js" --json
  [ "$status" -eq 0 ]
  jq -e '.scanned.markdown == 1 and .configErrors == []' <<<"$output"
  run "${check[@]}" "$scripts/check-shell-parse.js"
  [ "$status" -ne 0 ]
  [[ "$output" == *"syntax.md"* ]]
  run probe bash "$(event Edit "$target")"
  jq -e '. == {"continue":true}' <<<"$output"
  awk '{ print } /^  printf/ { print "fi" }' "$target" > "$BATS_TEST_TMPDIR/repaired.md"
  cp "$BATS_TEST_TMPDIR/repaired.md" "$target"
  run "${check[@]}" "$scripts/check-shell-parse.js"
  [ "$status" -eq 0 ]
  [[ "$output" == *"1 shell block(s)"* ]]
  run probe zsh "$(event Edit "$target")"
  jq -e '. == {"continue":true}' <<<"$output"
  [ ! -e "$cache" ]
}

@test "the seven fixed targets exercise the expected hint boundary" {
  local target n=0
  node "$BATS_TEST_DIRNAME/profile.js" candidate > "$BATS_TEST_TMPDIR/profile.json"
  while IFS= read -r target; do
    [[ "$target" =~ ^plugins/yellow-browser-test/references/hook-check/[a-z-]+\.(md|ts)$ ]]
    mkdir -p "$(dirname "$target")"
    # shellcheck disable=SC2094 # target is a string argument. The input is profile.json.
    jq -jr --arg target "$target" '.cases[] | select(.target==$target) | .content' "$BATS_TEST_TMPDIR/profile.json" > "$target"
    n=$((n+1))
    run probe bash "$(event Write "$target" "task-$n")"
    jq -e '. == {"continue":true}' <<<"$output"
    printf '\n%s\n%s\n%s\n' '```sh' "$violation" '```' >> "$target"
    run probe zsh "$(event Write "$target" "task-$n")"
    case "$target" in
      */large.md|*.ts) jq -e '. == {"continue":true}' <<<"$output" ;;
      *) jq -e '.hookSpecificOutput.additionalContext | contains("SHC-004")' <<<"$output" ;;
    esac
  done < <(jq -r '.cases[].target' "$BATS_TEST_TMPDIR/profile.json")
}

@test "comment trimming preserves quoted fences, literal hashes and compact comments" {
  printf '%s\n' '> > ```sh' '> > echo -e hi # example' '> > ```' > "$file"
  run probe bash "$(event Write "$file" quoted)"
  jq -e '.hookSpecificOutput.additionalContext | contains("SHC-004")' <<<"$output"
  printf '%s\n' '```sh' "printf '%s' 'open" "close # literal'; echo -e hi" '```' > "$file"
  run probe bash "$(event Write "$file" multi)"
  jq -e '.hookSpecificOutput.additionalContext | contains("SHC-004")' <<<"$output"
  printf '%s\n' '```sh' 'echo -e hi; (:)' '```' > "$home/before"
  sed 's/(:)$/(:)# note/' "$home/before" > "$file"
  run probe bash "$(update_event Write compact "$home/before")"
  jq -e '. == {"continue":true}' <<<"$output"
}

@test "a repair during a provisional claim leaves the session available" {
  export EDIT_TARGET="$file"
  cat >> "$BATS_TEST_TMPDIR/test-account.cjs" <<'JS'
const fs = require('node:fs');
const open = fs.openSync;
fs.openSync = (name, flags, ...args) => {
  const fd = open(name, flags, ...args);
  if (flags === 'wx') fs.writeFileSync(process.env.EDIT_TARGET, 'fixed');
  return fd;
};
JS
  run probe bash "$(event Edit "$file")"
  jq -e '. == {"continue":true}' <<<"$output"
  [ -z "$(ls -A "$cache")" ]
}
