#!/usr/bin/env bats
# All fixtures live below BATS_TEST_TMPDIR. No network or real npm.

setup() {
  export CLAUDE_PLUGIN_DATA="$BATS_TEST_TMPDIR/data"
  export CLAUDE_PLUGIN_ROOT="$BATS_TEST_TMPDIR/plugin"
  export PATH="$BATS_TEST_TMPDIR/bin:$PATH"
  mkdir -p "$CLAUDE_PLUGIN_DATA" "$CLAUDE_PLUGIN_ROOT/lib" "$BATS_TEST_TMPDIR/bin"
  d="$CLAUDE_PLUGIN_DATA/.install.lock"
  lib="$BATS_TEST_DIRNAME/../lib/install-morphmcp.sh"
  # shellcheck source=../lib/install-morphmcp.sh
  . "$lib"
}

@test "failed or empty stat never publishes a lock without a release identity" {
  yellow_morph_inode() { return 1; }
  run yellow_morph_acquire_install_lock 1
  [ "$status" -eq 1 ]
  yellow_morph_inode() { return 0; }
  run yellow_morph_acquire_install_lock 1
  [ "$status" -eq 1 ]
  [ -z "$(ls -A "$CLAUDE_PLUGIN_DATA")" ]
}

@test "release requires both the original inode and its current owner" {
  yellow_morph_acquire_install_lock 1
  echo 777 > "$d/pid" # Same inode as one reused after manual removal.
  yellow_morph_release_install_lock
  [ "$(cat "$d/pid")" = 777 ]
}

@test "a late link wins atomically over stale removal and blocks a third installer" {
  mkdir "$d"
  rmdir() {
    yellow_morph_claim_pid "$d" || return 9
    command rmdir "$@" && return 8
    mkdir "$d" 2>/dev/null && return 7
    return 1
  }
  run yellow_morph_clear_stale_lock "$d" "$(yellow_morph_lock_id "$d")"
  [ "$status" -eq 1 ]
  [ "$(cat "$d/pid")" = "$$" ]
}

@test "a fallback writer resuming after the empty read loses to the reaper" {
  mkdir "$d"
  # Pause at stat, after the exclusive open but before writing.
  cat > "$BATS_TEST_TMPDIR/bin/stat" <<'SH'
#!/bin/sh
if [ "$3" = pid ]; then
  [ ! -s pid ] || exit 9
  : > .decision
fi
exec /usr/bin/stat "$@"
SH
  printf '#!/bin/sh\nexit 1\n' > "$BATS_TEST_TMPDIR/bin/ln"
  chmod +x "$BATS_TEST_TMPDIR"/bin/*
  run yellow_morph_claim_pid "$d"
  [ "$status" -eq 1 ]
  [ "$(cat "$d/pid")" = "$$" ]
  # The decision survives a crashed reaper, with or without the empty pid.
  for state in empty missing; do
    mkdir -p "$d"; : > "$d/.decision"
    if [ "$state" = empty ]; then : > "$d/pid"; fi
    yellow_morph_clear_stale_lock "$d" "$(yellow_morph_lock_id "$d")"
    [ ! -d "$d" ]
  done
}

@test "handoff cannot overwrite a replacement between stat and write" {
  cp "$lib" "$CLAUDE_PLUGIN_ROOT/lib/"
  touch "$CLAUDE_PLUGIN_ROOT"/package{,-lock}.json
  printf '#!/bin/sh\ntouch "%s/npm-called"\nexit 1\n' "$BATS_TEST_TMPDIR" > "$BATS_TEST_TMPDIR/bin/npm"
  chmod +x "$BATS_TEST_TMPDIR/bin/npm"
  run bash -c '
    disown() {
      yellow_morph_inode() {
        d="$CLAUDE_PLUGIN_DATA/.install.lock"
        stat -c %i "$1" 2>/dev/null || stat -f %i "$1"
        mv "$d/pid" "$d/old"; echo 777 > "$d/pid"
      }
    }
    . "$1"' _ "$BATS_TEST_DIRNAME/../hooks/scripts/prewarm-morph.sh" </dev/null
  [ "$status" -eq 0 ]
  [ -e "$d/old" ]
  [ "$(cat "$d/pid")" = 777 ]
  [ ! -e "$BATS_TEST_TMPDIR/npm-called" ]
}
