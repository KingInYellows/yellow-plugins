#!/usr/bin/env bats
# Render only the literal test base. The two Step 3 and Step 4 fences run
# independently, as they do in the host. No live git driver or model.
bats_require_minimum_version 1.7.0

setup() {
  export CLAUDE_PLUGIN_ROOT="$BATS_TEST_DIRNAME/.."
  agent="$CLAUDE_PLUGIN_ROOT/agents/review/codex-reviewer.md"
  command_md="$CLAUDE_PLUGIN_ROOT/commands/codex/review.md"
  export bin="$BATS_TEST_TMPDIR/bin" calls="$BATS_TEST_TMPDIR/calls"
  mkdir "$bin"
  local name
  for name in awk bash dirname grep sed head timeout jq rm wc tr cat; do
    ln -s "$(command -v "$name")" "$bin/$name"
  done
  cat > "$bin/git" <<'SH'
#!/bin/sh
[ "$1" = diff ] && [ "$2" = 'release...HEAD' ] || exit 99
head -c "$SIZE" /dev/zero | tr '\000' x
exit "$DIFF_RC"
SH
  cat > "$bin/codex" <<'SH'
#!/bin/sh
[ "$1" = mcp ] && { echo '[]'; exit 0; }
[ "$1" = exec ] || exit 99
model=account
while [ "$#" -gt 0 ]; do
  if [ "$1" = -m ]; then model=$2; shift; fi
  shift
done
printf '%s\n' "$model" >> "$calls"
case "$REPLY" in
  reject) printf '%s\n' '{"type":"error","message":"The '\''fixture-model'\'' model is not supported"}'; exit 1 ;;
  timeout) exit 124 ;;
  error) printf 'error: fixture failure\n' >&2; exit 2 ;;
  *) exit 99 ;;
esac
SH
  cat > "$bin/mktemp" <<'SH'
#!/bin/sh
for last; do :; done
[ "$1" = -d ] && set -- -d || set --
exec /usr/bin/mktemp "$@" "$HOME/${last##*/}"
SH
  chmod +x "$bin/git" "$bin/codex" "$bin/mktemp"
  export SIZE=42 DIFF_RC=0 REPLY=reject
  unset CODEX_MODEL
}

step() {
  local path=$1 number=$2 script="$BATS_TEST_TMPDIR/step"
  awk -v n="$number" '
    /^### (Step )?[34][.:] / { active = ($2 == "Step" ? $3 : $2) ~ ("^" n "[.:]$") }
    active && /^```bash$/ { printing=1; next }
    printing && /^```$/ { done=1; exit }
    printing { print }
    END { if (!done) exit 1 }
  ' "$path" | sed -E "s/^BASE_REF='<substitute .*>'$/BASE_REF='release'/
    s/^(HEAD_OID|DIFF_ID)='<substitute .*>'$/\1=''/" > "$script"
  grep -q "^BASE_REF='release'$" "$script"
  run --separate-stderr env -i PATH="$bin" HOME="$BATS_TEST_TMPDIR" \
    CLAUDE_PLUGIN_ROOT="$CLAUDE_PLUGIN_ROOT" calls="$calls" SIZE="$SIZE" \
    DIFF_RC="$DIFF_RC" REPLY="$REPLY" CODEX_MODEL="${CODEX_MODEL:-}" /bin/bash "$script"
}

@test "automatic size verdict and standalone warning follow integer bytes/4 on both routes" {
  local route
  for route in '' fixture-model; do
    export CODEX_MODEL="$route"
    for SIZE in 399999 400000 400003 400004 400005; do
      step "$agent" 3
      [ "$status" -eq 0 ]
      if [ "$SIZE" -le 400003 ]; then
        [ -z "$output$stderr" ]
      else
        [[ "$output" == *'verdict=UNAVAILABLE'* && "$output" == *'[P3]'* ]]
        [[ "$output" == *'100001 estimated tokens'* && "$output" == *'file group'* ]]
      fi
      step "$command_md" 3
      [ "$status" -eq 0 ]
      if [ "$SIZE" -le 400003 ]; then
        [ -z "$output$stderr" ]
      else
        [[ "$output" == *'Warning:'*'100001'* ]]
      fi
      [ ! -e "$calls" ]
    done
  done
  grep -Fq '"Continue anyway" and "Skip review"' "$command_md"
}

@test "unsupported model preserves route and stops without retry on either surface" {
  local path route
  for path in "$agent" "$command_md"; do
    for route in '' fixture-model; do
      export CODEX_MODEL="$route"
      : > "$calls"
      step "$path" 4
      [ "$(cat "$calls")" = "${route:-account}" ]
      [[ "$output" == *'Codex rejected model fixture-model'* ]]
      if [ -n "$route" ]; then
        [[ "$output" == *CODEX_MODEL* ]]
      else
        [[ "$output" == *config.toml* ]]
      fi
      if [ "$path" = "$agent" ]; then [[ "$output" == *verdict=UNAVAILABLE* ]]; fi
    done
  done
}

assert_failure() {
  [ "$(grep '^verdict=' <<<"$output")" = "verdict=$1" ]
  [[ "$output$stderr" != *OUTPUT_FILE=* ]]
}

@test "partial or empty diff stops before exec and CLI timeout or auth failure cannot pass" {
  local path
  for path in "$agent" "$command_md"; do
    for DIFF_RC in 1 0; do
      SIZE=$((DIFF_RC * 20))
      step "$path" 4
      if [ "$path" = "$agent" ]; then assert_failure ERROR; fi
      [[ "$output$stderr" == *'partial diff'* ]]
      [ ! -e "$calls" ]
    done
    SIZE=42
    for REPLY in timeout error; do
      : > "$calls"
      step "$path" 4
      [ "$(cat "$calls")" = account ]
      if [ "$REPLY" = timeout ]; then
        if [ "$path" = "$agent" ]; then assert_failure TIMEOUT; fi
        [[ "$output$stderr" == *'timed out'* || "$output$stderr" == *'Timed out'* ]]
      else
        if [ "$path" = "$agent" ]; then assert_failure ERROR; fi
        [[ "$output$stderr" == *'authentication failed'* ]]
      fi
    done
    rm -f "$calls"
  done
}

@test "recovery guidance avoids obsolete window and route advice" {
  local path stale=0
  for path in "$agent" "$command_md" "$CLAUDE_PLUGIN_ROOT/skills/codex-patterns/SKILL.md" \
              "$CLAUDE_PLUGIN_ROOT/README.md" "$CLAUDE_PLUGIN_ROOT/CLAUDE.md"; do
    [ -s "$path" ]
    if grep -Eq '1M context|128K|CODEX_MODEL=gpt-|1M token' "$path"; then
      printf '# stale advice in %s\n' "$path" >&3
      stale=$((stale + 1))
    fi
  done
  [ "$stale" -eq 0 ]
}
