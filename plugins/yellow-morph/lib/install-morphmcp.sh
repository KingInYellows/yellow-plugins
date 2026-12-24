#!/bin/false
# yellow-morph install primitives. Sourced by:
#   - scripts/start-morph.sh                 (synchronous correctness gate)
#   - hooks/scripts/prewarm-morph.sh     (SessionStart pre-warmer)
#   - commands/morph/setup.md            (manual /morph:setup)
#
# This file MUST NOT set -e or call exit — callers control termination so
# they can choose between bare exit (wrapper, setup command) and json_exit
# (SessionStart hook). Functions return 0 on success, non-zero on failure,
# and print diagnostics to stderr.
#
# All functions are prefixed yellow_morph_ to avoid namespace collisions
# when sourced into a long-lived shell.

# Validate that CLAUDE_PLUGIN_ROOT and CLAUDE_PLUGIN_DATA are set and point
# at expected locations. Returns 1 if either is unset or has an unexpected
# prefix — defense in depth so cp / npm ci cannot write to /etc, /var, etc.
yellow_morph_validate_paths() {
  if [ -z "${CLAUDE_PLUGIN_ROOT:-}" ]; then
    printf 'yellow-morph: CLAUDE_PLUGIN_ROOT unset\n' >&2
    return 1
  fi
  if [ -z "${CLAUDE_PLUGIN_DATA:-}" ]; then
    printf 'yellow-morph: CLAUDE_PLUGIN_DATA unset\n' >&2
    return 1
  fi

  # Canonicalize before the prefix-guard so a traversal-laced value like
  # "$HOME/../../etc" resolves to "/etc" and trips the case-guard instead
  # of passing the naive string-prefix match on "$HOME/*". Capability test
  # (not `command -v realpath`) because BSD realpath on stock macOS lacks
  # the `-m` flag — `command -v` would falsely advertise a feature whose
  # call then errors and silently leaves the raw value in place. With the
  # capability test, fail-open posture preserves current behaviour on
  # macOS without GNU coreutils; on Linux/WSL2/Homebrew-coreutils macOS
  # the canonicalization runs and the export propagates the resolved
  # paths to callers (start-morph.sh, prewarm hook, setup.md).
  local canonical
  if canonical=$(realpath -m -- "$CLAUDE_PLUGIN_ROOT" 2>/dev/null); then
    CLAUDE_PLUGIN_ROOT="$canonical"
  fi
  if canonical=$(realpath -m -- "$CLAUDE_PLUGIN_DATA" 2>/dev/null); then
    CLAUDE_PLUGIN_DATA="$canonical"
  fi
  export CLAUDE_PLUGIN_ROOT CLAUDE_PLUGIN_DATA

  # Canonicalize HOME with the same capability-gated method so the prefix
  # guards below still match when HOME itself is a symlink (e.g.
  # /home/alice -> /mnt/storage/alice). ROOT/DATA above are now physical
  # paths, so a raw-HOME compare would reject a valid $HOME/.claude/... dir.
  # Accept BOTH raw and canonical HOME prefixes: when realpath -m is absent
  # (BSD macOS), home_canonical stays the raw value, preserving prior
  # behaviour (fail-open).
  local home_canonical="${HOME:-/__unset__}"
  if [ -n "${HOME:-}" ] && canonical=$(realpath -m -- "$HOME" 2>/dev/null); then
    home_canonical="$canonical"
  fi

  case "$CLAUDE_PLUGIN_DATA" in
    "${HOME:-/__unset__}"/*|"${home_canonical}"/*|/tmp/*) ;;
    *)
      printf 'yellow-morph: refusing — CLAUDE_PLUGIN_DATA outside HOME/tmp: %s\n' \
        "$CLAUDE_PLUGIN_DATA" >&2
      return 1 ;;
  esac
  case "$CLAUDE_PLUGIN_ROOT" in
    "${HOME:-/__unset__}"/*|"${home_canonical}"/*|/tmp/*|/usr/*|/opt/*) ;;
    *)
      printf 'yellow-morph: refusing — CLAUDE_PLUGIN_ROOT unexpected prefix: %s\n' \
        "$CLAUDE_PLUGIN_ROOT" >&2
      return 1 ;;
  esac
  return 0
}

# Returns 0 if morphmcp needs to be (re)installed, 1 if the cached install
# is in sync with the plugin's committed lockfile. Treats any diff failure
# (missing files, permission errors) as "needs install" — fail-open and
# safe.
yellow_morph_needs_install() {
  local entry="${CLAUDE_PLUGIN_DATA}/node_modules/@morphllm/morphmcp/dist/index.js"
  [ ! -f "$entry" ] && return 0
  ! diff -q "${CLAUDE_PLUGIN_ROOT}/package-lock.json" \
            "${CLAUDE_PLUGIN_DATA}/package-lock.json" >/dev/null 2>&1
}

# yellow_morph_lock_id <lock-dir> — print "<pid>@<inode>-<mtime>", which names
# one holding of the lock: an inode number that is reused comes with a later
# mtime, and the pid changes when the prewarm hook hands the lock over.
yellow_morph_lock_id() {
  printf '%s@%s' "$(cat "$1/pid" 2>/dev/null)" \
    "$(stat -c '%i-%Y' -- "$1" 2>/dev/null || stat -f '%i-%m' -- "$1" 2>/dev/null)"
}

# yellow_morph_claim_pid <lock-dir> — claim the lock by creating its pid file.
# uutils mkdir (ubuntu-26.04) can tell several racing callers they created the
# directory, so the pid file decides. It is written beside the lock and linked
# in: the link fails when a pid is already there, and no waiter ever sees a
# claim without its pid, however long this process is paused. Where hard links
# are not supported, fall back to an exclusive create followed by the write.
# `sh -C` is an O_EXCL open in every shell (zsh's CLOBBER_EMPTY would not be).
# Returns 1 when another caller holds the lock, 2 when the pid could not be
# written (full disk). On success _YELLOW_MORPH_LOCK_INODE names the pid file for
# the release. It is read before the link, because a waiter can have the lock
# aside right after it.
yellow_morph_claim_pid() {
  local tmp="$1.pid.$$" inode
  # Created anew, so that the write never goes through a link left at that name.
  rm -f -- "$tmp" 2>/dev/null
  # shellcheck disable=SC2016 # The child expands its arguments.
  if ! command sh -C -c 'printf "%s" "$2" > "$1"' sh "$tmp" "$$" 2>/dev/null; then
    rm -f -- "$tmp" 2>/dev/null
    return 2
  fi
  inode=$(yellow_morph_inode "$tmp")
  if command ln -- "$tmp" "$1/pid" 2>/dev/null; then
    _YELLOW_MORPH_LOCK_INODE="$inode"
    rm -f -- "$tmp" 2>/dev/null
    return 0
  fi
  rm -f -- "$tmp" 2>/dev/null
  # The child reads the inode from inside the directory and writes through the
  # open file, so both still work while a waiter has the lock aside. No pid in
  # there means that the name was another directory by then: give up the claim.
  # shellcheck disable=SC2016 # The child expands its arguments.
  inode=$(command sh -C -c '
    cd -- "$1" || exit 1
    exec 3> "$1/pid" || exit 1
    stat -c "%i" pid 2>/dev/null || stat -f "%i" pid 2>/dev/null \
      || { [ "$1/pid" -ef /dev/fd/3 ] && rm -f -- "$1/pid"; exit 1; }
    printf "%s" "$2" >&3 || { rm -f pid; exit 3; }
    # A waiter that saw the pid empty for a second has reaped this lock.
    [ -e pid ] || exit 1
  ' sh "$1" "$$" 2>/dev/null) || {
    # dash ends a failed exec with 2, so 3 is the write.
    [ $? -eq 3 ] && return 2
    return 1
  }
  _YELLOW_MORPH_LOCK_INODE="$inode"
}

# yellow_morph_restore_lock <aside-dir> <lock-dir> — put a wrongly moved lock back.
# Returns 1 when it is not put back: another caller has the name by now, or
# nobody holds the moved lock. A plain mv would then move
# the directory inside that caller's lock, so GNU `mv -T` is tried first, and
# without it a nested copy is removed again.
yellow_morph_restore_lock() {
  # With no pid, its maker was still claiming it and fails to now. Put back, it
  # would be a lock that nobody holds and that is never reclaimed.
  [ -e "$1/pid" ] || return 1
  [ ! -e "$2" ] && [ ! -L "$2" ] || return 1
  command mv -T -- "$1" "$2" 2>/dev/null && return 0
  [ ! -e "$2" ] || return 1
  command mv -- "$1" "$2" 2>/dev/null || return 1
  [ -e "$2/${1##*/}" ] || return 0
  rm -rf -- "$2/${1##*/}" 2>/dev/null
  return 1
}

# yellow_morph_clear_stale_lock <lock-dir> <id> — remove the lock judged stale,
# but not one that another caller has taken since <id> was read. The lock is
# renamed aside, checked again, and put back if it changed hands in between.
# One caller at a time clears a given holding, under a marker file. Without it,
# a second caller that judged the same holding stale could move the lock that the
# first one has taken since, and a third could take the free name meanwhile. A
# marker older than a minute was left by a caller that was killed.
# Returns 1 when it left the lock in place.
yellow_morph_clear_stale_lock() {
  local marker="$1.reclaim.${2##*@}" rc=0
  # A symlink is never a lock taken here: remove the link, never reach through.
  [ -L "$1" ] && { rm -f -- "$1" 2>/dev/null; return 0; }
  find "$(dirname -- "$1")" -maxdepth 1 -name "${1##*/}.reclaim.*" -type f -mmin +1 \
    -exec rm -f -- {} + 2>/dev/null
  # shellcheck disable=SC2016 # The child expands its argument.
  if ! command sh -C -c ': > "$1"' sh "$marker" 2>/dev/null; then
    sleep 1
    return 1
  fi
  _yellow_morph_clear_marked_lock "$1" "$2" || rc=1
  rm -f -- "$marker" 2>/dev/null
  return "$rc"
}

# _yellow_morph_clear_marked_lock <lock-dir> <id> — the clear itself, for the
# caller that holds the marker.
_yellow_morph_clear_marked_lock() {
  local gone="$1.drop.$$"
  [ "$(yellow_morph_lock_id "$1")" = "$2" ] || return 1
  rm -rf -- "$gone" 2>/dev/null
  command mv -- "$1" "$gone" 2>/dev/null || return 0
  if [ "$(yellow_morph_lock_id "$gone")" != "$2" ] \
     && yellow_morph_restore_lock "$gone" "$1"; then
    return 1
  fi
  rm -f -- "$gone/pid" 2>/dev/null
  rmdir -- "$gone" 2>/dev/null
  return 0
}

# Try to acquire the mkdir-based install lock (see yellow_morph_claim_pid).
# $1 = max retry count
# (1s sleep between attempts). Returns 0 on success, 1 on timeout.
#
# Stale-lock recovery: when mkdir fails with EEXIST, read the recorded
# owner PID from $LOCK_DIR/pid. If the owner is no longer alive (kill -0
# fails), clear the lock and retry once. This recovers from SIGKILL / OOM
# of a prior holder without requiring 20s of timeout-then-manual-cleanup
# on every subsequent install.
#
# Stale recovery happens at most once per call to bound the worst-case
# behavior: a directory that mkdir cannot create for unrelated reasons
# (permission denied, ENOSPC) does not loop forever.
yellow_morph_acquire_install_lock() {
  local max_attempts="${1:-20}"
  local lock_dir="${CLAUDE_PLUGIN_DATA}/.install.lock"
  local stale_recovered=0 prev_invalid="unset" seen="" owner_pid=""
  local i

  for ((i=1; i<=max_attempts; i++)); do
    if mkdir "$lock_dir" 2>/dev/null; then
      yellow_morph_claim_pid "$lock_dir"
      case $? in
        0) return 0 ;;
        2) # An empty lock directory is never reclaimed, so do not leave one.
           rmdir "$lock_dir" 2>/dev/null
           return 1 ;;
      esac
      # Lost the race: the winner's pid is there. With no pid at all the
      # create failed (full disk): drop the ownerless directory.
      [ -e "${lock_dir}/pid" ] || rmdir "$lock_dir" 2>/dev/null
      sleep 1
      continue
    fi

    if [ "$stale_recovered" -eq 0 ] && [ -d "$lock_dir" ]; then
      seen=$(yellow_morph_lock_id "$lock_dir")
      owner_pid="${seen%@*}"
      # An empty or non-numeric pid file means a partial write or
      # corruption — treat it as a stale lock rather than passing garbage
      # to `kill -0` (which would print a spurious error and skip the
      # recovery path entirely).
      case "$owner_pid" in
        '' | *[!0-9]* | 0)
          # Reject empty / non-numeric values and 0 (kernel swapper, never
          # a valid lock owner). Do NOT reject PID 1: in containerized
          # installer runs (Docker, K8s init), the installer process itself
          # may legitimately be PID 1, and clearing its lock would create
          # a concurrency hazard (codex P2 #532).
          # The pid is missing until a new owner links it, and stays missing if
          # that owner is killed first. Without hard links it can also be empty
          # for a moment. So a missing or invalid value is only stale when the same
          # holding of the lock still has it on the next attempt a second
          # later.
          if [ "$seen" != "$prev_invalid" ]; then
            prev_invalid="$seen"
            sleep 1
            continue
          fi
          printf 'yellow-morph: lock pid file missing or invalid (got %q); clearing stale lock\n' "$owner_pid" >&2
          yellow_morph_clear_stale_lock "$lock_dir" "$seen" && stale_recovered=1
          continue
          ;;
      esac
      if ! kill -0 "$owner_pid" 2>/dev/null; then
        printf 'yellow-morph: stale lock owner PID %s no longer running; clearing\n' \
          "$owner_pid" >&2
        yellow_morph_clear_stale_lock "$lock_dir" "$seen" && stale_recovered=1
        continue
      fi
    fi

    sleep 1
  done
  return 1
}

# Release the install lock. Idempotent — safe to call from EXIT/INT/TERM
# traps and again before exec. Only the lock whose pid file the claim recorded
# is removed: by inode, because the prewarm hook hands the lock to a background
# child and rewrites the pid in place. A waiter that judged an earlier holding stale can
# have this one aside for a moment and then put it back, so look in both
# places, and again.
yellow_morph_release_install_lock() {
  local lock_dir="${CLAUDE_PLUGIN_DATA}/.install.lock"
  local gone="${lock_dir}.drop.$$" mine="${_YELLOW_MORPH_LOCK_INODE:-}" held
  [ -n "$mine" ] || return 0
  _YELLOW_MORPH_LOCK_INODE=""
  for _ in 1 2 3; do
    held="$lock_dir"
    [ "$(yellow_morph_inode "$lock_dir/pid")" = "$mine" ] || held=$(yellow_morph_lock_aside "$lock_dir" "$mine")
    [ -n "$held" ] || continue
    if [ "$held" != "$gone" ]; then
      rm -rf -- "$gone" 2>/dev/null || :
      command mv -- "$held" "$gone" 2>/dev/null || continue
    fi
    # Not ours: it changed hands between the check and the rename.
    if [ "$(yellow_morph_inode "$gone/pid")" != "$mine" ] \
       && yellow_morph_restore_lock "$gone" "$lock_dir"; then
      continue
    fi
    rm -f -- "${gone}/pid" 2>/dev/null || :
    rmdir -- "$gone" 2>/dev/null || :
    return 0
  done
  return 0
}

# yellow_morph_inode <path> — print its inode number, which a rename keeps.
yellow_morph_inode() {
  stat -c '%i' -- "$1" 2>/dev/null || stat -f '%i' -- "$1" 2>/dev/null
}

# yellow_morph_lock_aside <lock-dir> <inode> — print where a waiter has moved
# the lock whose pid file has that inode, if it has. Always succeeds, because
# start-morph.sh releases under `set -e`.
yellow_morph_lock_aside() {
  local d
  find "$(dirname -- "$1")" -maxdepth 1 -name "${1##*/}.drop.*" -type d 2>/dev/null \
    | while IFS= read -r d; do
        [ "$(yellow_morph_inode "$d/pid")" = "$2" ] && printf '%s' "$d" && break
      done || :
}

# Copy the manifest+lockfile from the plugin install into the data dir,
# then run `npm ci` with a sanitized environment. env -i keeps inherited
# secrets (ANTHROPIC_API_KEY, GITHUB_TOKEN, etc.) away from npm
# postinstall scripts — a tighter boundary than `unset MORPH_API_KEY`,
# which only blocks the one variable.
#
# Forward the proxy, CA and npm configuration settings needed for installation.
# Keep npm credential variables outside the child process environment.
yellow_morph_do_install() {
  cp "${CLAUDE_PLUGIN_ROOT}/package.json" \
     "${CLAUDE_PLUGIN_DATA}/package.json"      || return 1
  cp "${CLAUDE_PLUGIN_ROOT}/package-lock.json" \
     "${CLAUDE_PLUGIN_DATA}/package-lock.json" || return 1

  local -a env_args=(
    "HOME=${HOME:-/}"
    "PATH=${PATH:-/usr/local/bin:/usr/bin:/bin}"
  )
  # Read only known names. printenv works under both bash and zsh.
  local name value
  for name in HTTPS_PROXY https_proxy HTTP_PROXY http_proxy ALL_PROXY all_proxy \
    NO_PROXY no_proxy NODE_EXTRA_CA_CERTS SSL_CERT_FILE \
    NPM_CONFIG_REGISTRY npm_config_registry NPM_CONFIG_CAFILE npm_config_cafile \
    NPM_CONFIG_PROXY npm_config_proxy NPM_CONFIG_HTTPS_PROXY npm_config_https_proxy \
    NPM_CONFIG_NOPROXY npm_config_noproxy NPM_CONFIG_PREFIX npm_config_prefix \
    NPM_CONFIG_USERCONFIG npm_config_userconfig NPM_CONFIG_GLOBALCONFIG npm_config_globalconfig; do
    value=$(printenv "$name") || continue
    [ -n "$value" ] && env_args+=("${name}=${value}")
  done

  ( cd "$CLAUDE_PLUGIN_DATA" \
    && env -i "${env_args[@]}" \
       npm ci --no-audit --no-fund --loglevel=error )
}

# Remove copied manifest+lockfile after a failed install so the next run
# retries from a clean state instead of seeing an out-of-sync install.
yellow_morph_cleanup_failed_install() {
  rm -f "${CLAUDE_PLUGIN_DATA}/package.json" \
        "${CLAUDE_PLUGIN_DATA}/package-lock.json" 2>/dev/null
}
