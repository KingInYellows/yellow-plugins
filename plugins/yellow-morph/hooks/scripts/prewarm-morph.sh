#!/bin/bash
# yellow-morph SessionStart hook — pre-warm @morphllm/morphmcp install before
# the first MCP tool call so morph startup is fast on first use.
#
# Note: -e omitted intentionally — hook must output {"continue": true} on all
# paths, even when individual commands fail. start-morph.sh handles install
# synchronously as a correctness gate; this hook is purely an optimization.
#
# Async background pattern (H-01, audit 2026-05-07):
# The actual install work runs in a detached subshell so the parent process
# can yield to Claude Code in <1s. The previous synchronous form held the
# session-start critical path for up to 30s on cold caches — single largest
# user-visible perf cost in the marketplace. The accepted trade-off: if the
# user invokes a morph tool within ~30s of session start on a slow connection,
# they may still hit a cold cache (start-morph.sh runs install synchronously
# as the correctness fallback). The hook is purely an optimization; missing
# the async window is no worse than not having the hook at all.
#
# The parent acquires the lock; the subshell holds the install work and is
# the SOLE owner of the release trap. The parent has no EXIT trap on the
# lock, so its early exit does not orphan release. The parent then writes
# the subshell's PID (via $!) to the lock's pid file — works on bash 3.2+
# unlike $BASHPID, and collapses the race window between mkdir and pid
# overwrite to zero so concurrent stale-lock recovery never sees a dead
# owner.
set -uo pipefail

# Centralized JSON-output exit. Claude Code BLOCKS session startup if a
# SessionStart hook exits without printing this line, so every code path —
# including failures — must terminate via json_exit.
json_exit() {
  local msg="${1:-}"
  [ -n "$msg" ] && printf '[yellow-morph] %s\n' "$msg" >&2
  printf '{"continue": true}\n'
  exit 0
}

# Source install primitives. The lib must be present; if it's missing the
# plugin install is broken in a more fundamental way and we can't safely
# do anything except yield.
if [ -z "${CLAUDE_PLUGIN_ROOT:-}" ]; then
  json_exit "CLAUDE_PLUGIN_ROOT unset; skipping prewarm"
fi
LIB="${CLAUDE_PLUGIN_ROOT}/lib/install-morphmcp.sh"
if [ ! -r "$LIB" ]; then
  json_exit "lib/install-morphmcp.sh missing; skipping prewarm"
fi
# shellcheck source=../../lib/install-morphmcp.sh
. "$LIB"

yellow_morph_validate_paths || json_exit "path validation failed; skipping prewarm"

# Already in sync — nothing to do.
yellow_morph_needs_install || json_exit

mkdir -p "$CLAUDE_PLUGIN_DATA" || json_exit "mkdir failed; skipping prewarm"

# Acquire the lock in the parent — $$ is the parent's real, live PID at this
# point. Budget = 2 attempts (~2s worst case): the hook's overall timeout is
# 5s, and under live contention we must yield with budget left to spare for
# the json_exit print, or Claude Code SIGKILLs us mid-output and blocks
# session startup. 2 attempts still recover a dead owner's lock (i=1 detects
# it and continues; i=2 acquires). An empty or invalid pid needs a second
# sighting, so that lock is left to start-morph.sh's 20 attempts.
if ! yellow_morph_acquire_install_lock 2; then
  json_exit "install lock held by another process; yielding to start-morph.sh"
fi

# Re-check under the lock — wrapper or a previous prewarm may have finished
# while we were waiting.
if ! yellow_morph_needs_install; then
  yellow_morph_release_install_lock
  json_exit
fi

# Detached background install. The subshell's trap is the SOLE release
# point; parent has no EXIT trap, so its early exit does not orphan the
# lock. All child output → /dev/null to keep the parent's `{"continue":
# true}` stdout uncorrupted.
(
  trap 'yellow_morph_release_install_lock' EXIT
  trap '' INT TERM # Until the handoff, so that a signal cannot release early.
  # Wait until the parent has put this child's pid in the lock (below). Released
  # earlier, the lock could be another install's when the parent writes. With no
  # handoff the lock names a dead owner, so leave the install to start-morph.sh.
  # Any other pid there is another install's lock, not this child's. Give up only
  # once the parent is gone, so that it can never write after the release. The
  # hook timeout ends the parent long before the 60 s limit, which is for a pid
  # that the OS has reused.
  me=${BASHPID:-$(exec sh -c 'echo "$PPID"')} # bash 3.2 has no BASHPID.
  tries=0 gone=
  until [ "$(cat "${CLAUDE_PLUGIN_DATA}/.install.lock/pid" 2>/dev/null)" = "$me" ]; do
    [ -z "$gone" ] || exit 0
    kill -0 "$$" 2>/dev/null || { gone=1; continue; } # One last look.
    tries=$((tries + 1))
    [ "$tries" -le 600 ] || exit 0
    sleep 0.1
  done
  _YELLOW_MORPH_LOCK_OWNER=$me
  trap 'yellow_morph_release_install_lock' INT TERM
  if ! yellow_morph_do_install; then
    yellow_morph_cleanup_failed_install
  fi
) >/dev/null 2>&1 &
sub_pid=$!
disown

# Pin the file before checking its identity. A replacement between the
# check and the write must never receive this child's pid. Pad with newlines
# (stripped by command substitution) so a shorter pid overwrites all digits
# without truncating the file, even when the pid counter wraps.
(
  cd -- "${CLAUDE_PLUGIN_DATA}/.install.lock" || exit 1
  [ ! -L pid ] && [ -f pid ] && exec 3<> pid || exit 1
  [ "$(yellow_morph_inode pid)" = "$_YELLOW_MORPH_LOCK_INODE" ] &&
    [ pid -ef /dev/fd/3 ] && [ "$(cat pid)" = "$$" ] &&
    printf '%s\n\n\n\n\n\n\n\n\n\n' "$sub_pid" >&3
) 2>/dev/null || :

json_exit
