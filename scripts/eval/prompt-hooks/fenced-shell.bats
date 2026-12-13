#!/usr/bin/env bats

setup() {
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

event() {
  local tool=$1 target=$2 session=${3:-test-session}
  if [ "$tool" = "Write" ] && [ -f "$target" ]; then
    jq -nc --arg tool "$tool" --arg dir "$PWD" --arg file "$target" --arg session "$session" --rawfile content "$target" \
      '{hook_event_name:"PostToolUse",session_id:$session,tool_name:$tool,cwd:$dir,tool_input:{file_path:$file,content:$content},
        tool_response:{filePath:$file,originalFile:null,type:"create"}}'
  else
    jq -nc --arg tool "$tool" --arg dir "$PWD" --arg file "$target" --arg session "$session" \
      '{hook_event_name:"PostToolUse",session_id:$session,tool_name:$tool,cwd:$dir,tool_input:{file_path:$file},
        tool_response:{filePath:$file,originalFile:""}}'
  fi
}

update_event() {
  event "$1" "$file" "$2" | jq -c --rawfile prior "$3" \
    '.tool_response.originalFile=$prior | if .tool_name=="Write" then .tool_response.type="update" else . end'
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
  cp "$file" "$BATS_TEST_TMPDIR/prior.md"
  printf '%s\n' '```sh' "$violation" '```' >> "$file"
  run probe bash "$(update_event Edit twice "$BATS_TEST_TMPDIR/prior.md")"
  jq -e '.hookSpecificOutput.additionalContext | contains("SHC-004 at line 5.")' <<<"$output"
  printf '%s\n' '```sh' 'echo -e "changed"' '```' > "$file"
  run probe zsh "$(update_event Write changed "$BATS_TEST_TMPDIR/prior.md")"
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
  const {prompt, settings, cases} = profile(mode);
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

@test "the session cache never evicts markers or grows past its limit" {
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
assert.equal(a.prompt.replace(/   Fenced shell blocks run under[^]*?has the tier contract\./, ''),
             b.prompt.replace(/   Check fenced shell in[^]*?"Shell Scripts"\./, ''));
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
