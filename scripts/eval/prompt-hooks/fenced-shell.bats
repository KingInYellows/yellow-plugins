#!/usr/bin/env bats

setup() {
  hook="$BATS_TEST_DIRNAME/../../hooks/fenced-shell.js"
  export CLAUDE_PROJECT_DIR="$BATS_TEST_TMPDIR/project"
  mkdir -p "$CLAUDE_PROJECT_DIR/plugins/sample/commands"
  cd "$CLAUDE_PROJECT_DIR" || return
  file="$CLAUDE_PROJECT_DIR/plugins/sample/commands/example.md"
  violation='echo -e "example"'
  printf '%s\n' '```sh' "$violation" '```' > "$file"
}

probe() {
  local shell=$1 event=$2
  # shellcheck disable=SC2016 # The child shell expands its first positional argument.
  printf '%s' "$event" | "$shell" -c 'node "$1"' shell "$hook" 2>"$BATS_TEST_TMPDIR/hook.stderr"
}

event() {
  local tool=$1 target=$2
  if [ "$tool" = "Write" ] && [ -f "$target" ]; then
    jq -nc --arg tool "$tool" --arg dir "$PWD" --arg file "$target" --rawfile content "$target" \
      '{hook_event_name:"PostToolUse",tool_name:$tool,cwd:$dir,tool_input:{file_path:$file,content:$content}}'
  else
    jq -nc --arg tool "$tool" --arg dir "$PWD" --arg file "$target" \
      '{hook_event_name:"PostToolUse",tool_name:$tool,cwd:$dir,tool_input:{file_path:$file}}'
  fi
}

@test "Edit, Write and MultiEdit emit a bounded corrective hint under bash and zsh" {
  for shell in bash zsh; do
    for tool in Edit Write MultiEdit; do
      run probe "$shell" "$(event "$tool" "$file")"
      [ "$status" -eq 0 ]
      jq -e '.continue and .hookSpecificOutput.hookEventName == "PostToolUse"
        and (.hookSpecificOutput.additionalContext | contains("SHC-004") and contains("line 2")
          and contains("printf") and utf8bytelength <= 512)' <<<"$output"
      [[ "$output" != *"$violation"* ]]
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
  run probe bash "$(event Edit "$aliasroot/plugins/sample/commands/example.md")"
  jq -e '.hookSpecificOutput.additionalContext | contains("SHC-004")' <<<"$output"
  run probe bash "$(event Edit 'plugins/sample/../sample/commands/example.md')"
  jq -e '. == {"continue":true}' <<<"$output"
  run probe bash "$(jq -nc --arg dir "$PWD" --arg file "$file" '{hook_event_name:"PostToolUse",tool_name:"Write",cwd:$dir,tool_input:{file_path:$file}}')"
  jq -e '. == {"continue":true}' <<<"$output"
  run probe bash "$(jq -nc --arg dir "$PWD" --arg file "$file" '{hook_event_name:"PostToolUse",tool_name:"Write",cwd:$dir,tool_input:{file_path:$file,content:123}}')"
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
  local target
  node "$BATS_TEST_DIRNAME/profile.js" candidate > "$BATS_TEST_TMPDIR/profile.json"
  while IFS= read -r target; do
    [[ "$target" =~ ^plugins/yellow-browser-test/references/hook-check/[a-z-]+\.(md|ts)$ ]]
    mkdir -p "$(dirname "$target")"
    # shellcheck disable=SC2094 # target is a string argument. The input is profile.json.
    jq -jr --arg target "$target" '.cases[] | select(.target==$target) | .content' "$BATS_TEST_TMPDIR/profile.json" > "$target"
    run probe bash "$(event Write "$target")"
    jq -e '. == {"continue":true}' <<<"$output"
    printf '\n%s\n%s\n%s\n' '```sh' "$violation" '```' >> "$target"
    run probe zsh "$(event Write "$target")"
    case "$target" in
      */large.md|*.ts) jq -e '. == {"continue":true}' <<<"$output" ;;
      *) jq -e '.hookSpecificOutput.additionalContext | contains("SHC-004")' <<<"$output" ;;
    esac
  done < <(jq -r '.cases[].target' "$BATS_TEST_TMPDIR/profile.json")
}
