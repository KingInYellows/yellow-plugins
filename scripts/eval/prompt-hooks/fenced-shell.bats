#!/usr/bin/env bats

setup() {
  hook="$BATS_TEST_DIRNAME/fenced-shell.js"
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
        and (.hookSpecificOutput.additionalContext | contains("SHC-004") and contains("line 2") and length <= 512)' <<<"$output"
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

@test "an uppercase redirect alone does not trigger a cross-file handoff warning" {
  printf '%s\n' '```sh' 'printf done > "$OUTPUT_FILE"' '```' > "$file"
  run probe bash "$(event Edit "$file")"
  jq -e '. == {"continue":true}' <<<"$output"
}
