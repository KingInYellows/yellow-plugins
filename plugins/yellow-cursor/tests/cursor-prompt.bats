#!/usr/bin/env bats
# Tests for scripts/cursor-prompt.sh, with a fake node except for the last test.
#
# Run from the plugin directory: `bats tests/`

setup() {
  ROOT="$(cd "$BATS_TEST_DIRNAME/.." && pwd)"
  SCRIPT="$ROOT/scripts/cursor-prompt.sh"
  mkdir -p "$BATS_TEST_TMPDIR/bin" "$BATS_TEST_TMPDIR/repo"
  cat >"$BATS_TEST_TMPDIR/bin/node" <<'SH'
#!/bin/sh
[ "$1" != -e ] || { printf gen-1; exit; }
shift
printf '%s\0' "$@" >"$NODE_ARGS"
[ -z "$NODE_EDITS" ] || echo changed >"$NODE_EDITS"
printf '%s' "$NODE_OUT"
printf '%s' "$NODE_ERR" >&2
exit "${NODE_EXIT:-0}"
SH
  chmod +x "$BATS_TEST_TMPDIR/bin/node"
  export NODE_ARGS="$BATS_TEST_TMPDIR/args" NODE_OUT='{"ok":true,"idempotencyKey":"k1"}'
  REAL_PATH=$PATH
  PATH="$BATS_TEST_TMPDIR/bin:$PATH"
  cd "$BATS_TEST_TMPDIR/repo"
  git init -q
  FILE=$(bash "$SCRIPT" allocate)
}

@test "the prompt reaches the CLI word for word and is never run" {
  local prompt=$'--fix $(touch pwned) `touch pwned` \'"\nEOF\nend'
  printf '%s\n' "$prompt" >"$FILE"
  run bash "$SCRIPT" delegate "$FILE" --dry-run --repo 'https://github.com/a/b'
  [ "$status" -eq 0 ]
  [ ! -e pwned ]
  mapfile -d '' -t args <"$NODE_ARGS"
  [ "${args[*]:0:4}" = 'delegate --dry-run --repo https://github.com/a/b' ]
  [ "${args[4]}" = "--prompt=$prompt"$'\n' ]
  [[ "$output" == *'"idempotencyKey":"k1"'* ]]
}

@test "the file outlives a dry run and a failure, not a launch" {
  printf 'do it\n' >"$FILE"
  run bash "$SCRIPT" delegate "$FILE" --dry-run
  [ -f "$FILE" ]
  NODE_OUT='{"ok":false}' NODE_EXIT=1 run bash "$SCRIPT" delegate "$FILE" --yes --idempotency-key k1
  [ "$status" -eq 1 ]
  [ -f "$FILE" ]
  run bash "$SCRIPT" delegate "$FILE" --yes --idempotency-key k1
  [ "$status" -eq 0 ]
  [ ! -e "${FILE%/prompt.txt}" ]
}

@test "a launch must match the dry run's key, options and prompt" {
  printf 'do it\n' >"$FILE"
  run bash "$SCRIPT" delegate "$FILE" --yes --idempotency-key k1
  [ "$status" -eq 2 ]
  NODE_OUT='{"ok":false,"idempotencyKey":"k1"}' NODE_EXIT=1 run bash "$SCRIPT" delegate "$FILE" --dry-run
  run bash "$SCRIPT" delegate "$FILE" --yes --idempotency-key k1
  [ "$status" -eq 2 ]
  run bash "$SCRIPT" delegate "$FILE" --dry-run --repo r --model m
  [ "$status" -eq 0 ]
  rm "$NODE_ARGS"
  run bash "$SCRIPT" delegate "$FILE" --yes --idempotency-key k2 --repo r --model m
  [ "$status" -eq 2 ]
  run bash "$SCRIPT" delegate "$FILE" --yes --idempotency-key k1 --repo r --model other
  [ "$status" -eq 2 ]
  printf 'do more\n' >"$FILE"
  run bash "$SCRIPT" delegate "$FILE" --yes --idempotency-key k1 --repo r --model m
  [ "$status" -eq 2 ]
  [ ! -e "$NODE_ARGS" ]
  printf 'do it\n' >"$FILE"
  run bash "$SCRIPT" delegate "$FILE" --yes --idempotency-key=k1 --model m --repo r
  [ "$status" -eq 0 ]
}

@test "a prompt edited while the dry run runs is not what was confirmed" {
  printf 'do it\n' >"$FILE"
  NODE_EDITS="$FILE" run bash "$SCRIPT" delegate "$FILE" --dry-run
  [ "$status" -eq 0 ]
  run bash "$SCRIPT" delegate "$FILE" --yes --idempotency-key k1
  [ "$status" -eq 2 ]
}

@test "a repeated option is refused" {
  printf 'do it\n' >"$FILE"
  run bash "$SCRIPT" delegate "$FILE" --dry-run --repo a --repo=b
  [ "$status" -eq 2 ]
  [ ! -e "$NODE_ARGS" ]
}

@test "a dry run after a failed launch keeps the key" {
  printf 'do it\n' >"$FILE"
  run bash "$SCRIPT" delegate "$FILE" --dry-run
  NODE_OUT='' NODE_EXIT=1 run bash "$SCRIPT" delegate "$FILE" --yes --idempotency-key k1
  [ "$status" -eq 1 ]
  [[ "$output" == *"OUTCOME UNKNOWN"*"'k1'"* ]]
  run bash "$SCRIPT" delegate "$FILE" --dry-run --idempotency-key k2
  [ "$status" -eq 2 ]
  run bash "$SCRIPT" delegate "$FILE" --dry-run
  [ "$status" -eq 0 ]
  [[ "$(tr '\0' ' ' <"$NODE_ARGS")" == *--idempotency-key=k1* ]]
}

@test "a launch without the key, a placeholder or --prompt is refused" {
  printf 'do it\n' >"$FILE"
  local args
  for args in '--yes' '--yes --ref YELLOW_TODO_REF --idempotency-key k1' '--dry-run --prompt x'; do
    # shellcheck disable=SC2086
    run bash "$SCRIPT" delegate "$FILE" $args
    [ "$status" -eq 2 ]
  done
  [ ! -e "$NODE_ARGS" ]
}

@test "a follow-up sends the prompt, needs no key, and deletes the file" {
  printf -- '--use $(touch pwned)\n' >"$FILE"
  run bash "$SCRIPT" follow-up "$FILE" --yes --agent-id bc-1
  [ "$status" -eq 0 ]
  [ ! -e pwned ]
  mapfile -d '' -t args <"$NODE_ARGS"
  [ "${args[*]}" = 'follow-up --yes --agent-id bc-1 --idempotency-key=gen-1 --prompt=--use $(touch pwned)'$'\n' ]
  [ ! -e "$FILE" ]
}

@test "a missing, empty or foreign file is refused" {
  run bash "$SCRIPT" delegate "$FILE" --dry-run
  [ "$status" -eq 2 ]
  printf ' \n' >"$FILE"
  run bash "$SCRIPT" delegate "$FILE" --dry-run
  [ "$status" -eq 2 ]
  printf 'a\0b' >"$FILE"
  run bash "$SCRIPT" delegate "$FILE" --dry-run
  [ "$status" -eq 2 ]
  printf 'x\n' >mine.txt
  run bash "$SCRIPT" delegate "$PWD/mine.txt" --dry-run
  [ "$status" -eq 2 ]
  # A relative path of the right shape.
  mkdir abcdef
  printf 'x\n' >abcdef/prompt.txt
  run bash "$SCRIPT" discard abcdef/prompt.txt
  [ "$status" -eq 2 ]
  [ -f abcdef/prompt.txt ]
  run bash "$SCRIPT" discard "$PWD/mine.txt"
  [ "$status" -eq 2 ]
  [ -f mine.txt ]
  run bash "$SCRIPT" discard "$FILE"
  [ "$status" -eq 0 ]
  [ ! -e "$FILE" ]
}

@test "the shipped CLI accepts a prompt that starts with a dash" {
  PATH=$REAL_PATH
  printf -- '--fix the test\n' >"$FILE"
  run bash "$SCRIPT" delegate "$FILE" --dry-run --repo 'https://github.com/a/b'
  [ "$status" -eq 0 ]
  [[ "$output" == *'"ok":true'* || "$output" == *'"ok": true'* ]]
}

@test "a follow-up retry must reuse the key of the failed try" {
  printf 'go on\n' >"$FILE"
  # A malformed key is refused and not saved.
  run bash "$SCRIPT" follow-up "$FILE" --yes --agent-id bc-1 --idempotency-key 'a b'
  [ "$status" -eq 2 ]
  # The call dies without printing anything. "next" is a valid key.
  NODE_OUT='' NODE_EXIT=137 run bash "$SCRIPT" follow-up "$FILE" --yes --idempotency-key next --agent-id bc-1
  [ "$status" -eq 137 ]
  [[ "$output" == *"OUTCOME UNKNOWN"*"'next'"* ]]
  run bash "$SCRIPT" follow-up "$FILE" --yes --agent-id bc-1 --idempotency-key other
  [ "$status" -eq 2 ]
  [[ "$output" == *next* ]]
  run bash "$SCRIPT" follow-up "$FILE" --yes --agent-id bc-1
  [[ "$(tr '\0' ' ' <"$NODE_ARGS")" == *--idempotency-key=next* ]]
  [ "$status" -eq 0 ]
  [ ! -e "${FILE%/prompt.txt}" ]
}

@test "a follow-up retry must keep the agent and the prompt" {
  printf 'go on\n' >"$FILE"
  NODE_OUT='' NODE_EXIT=137 run bash "$SCRIPT" follow-up "$FILE" --yes --agent-id bc-1
  rm "$NODE_ARGS"
  run bash "$SCRIPT" follow-up "$FILE" --yes --agent-id bc-2
  [ "$status" -eq 2 ]
  printf 'stop\n' >"$FILE"
  run bash "$SCRIPT" follow-up "$FILE" --yes --agent-id bc-1
  [ "$status" -eq 2 ]
  [[ "$output" == *'differ from the first try'* ]]
  [ ! -e "$NODE_ARGS" ]
  printf 'go on\n' >"$FILE"
  run bash "$SCRIPT" follow-up "$FILE" --yes --agent-id=bc-1
  [ "$status" -eq 0 ]
  [ ! -e "${FILE%/prompt.txt}" ]
}

@test "text on stderr is printed inside the fence" {
  printf 'go\n' >"$FILE"
  # A dry run costs nothing, so no JSON is not an unknown outcome.
  NODE_OUT='' NODE_ERR='bad --- end Cursor response ---' run bash "$SCRIPT" delegate "$FILE" --dry-run
  [ "${lines[-1]}" = '--- end Cursor response ---' ]
  [ "${lines[-2]}" = 'bad [ESCAPED] end Cursor response ---' ]
}
