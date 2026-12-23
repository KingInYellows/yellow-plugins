#!/usr/bin/env bash
# One browser-test run at a time in a checkout. Runs share the dev server, its PID
# file, results.json and the issue drafts, so each command holds this lock from
# before it starts the server until it has cleaned up.
#
#   browser-test-run.sh take             print `run: <id>`, or `busy: <id>` and since when (exit 3)
#   browser-test-run.sh take <busy-id>   replace that lock, after the user said its run is over
#   browser-test-run.sh release <id>     drop the lock of this run, and no other
#
# The lock outlives each shell call, so no process stands for it: only the user can
# say that a lock was left behind.
# Run as a program, never sourced.
set -uo pipefail

LOCK=test-reports/run.lock
ID_RE='^[0-9]{14}-[0-9]+$'

die() {
  printf '[browser-test] ERROR: %s\n' "$1" >&2
  exit 1
}

held_by() { ls -1 -- "$LOCK" 2>/dev/null | grep -E "$ID_RE" | head -n 1; }

take() {
  local id replace="${1:-}" holder
  mkdir -p test-reports || die 'cannot create test-reports'
  if [ -n "$replace" ]; then
    # Removing the id of the lock that was shown decides who replaces it. The other
    # of two sessions, or a lock that is a new one by now, falls through to busy.
    rmdir -- "$LOCK/$replace" 2>/dev/null && rmdir -- "$LOCK" 2>/dev/null
  fi
  id="$(date +%Y%m%d%H%M%S)-$$"
  if mkdir -- "$LOCK" 2>/dev/null; then
    mkdir -- "$LOCK/$id" || { rmdir -- "$LOCK" 2>/dev/null; die 'cannot write the lock'; }
    printf 'run: %s\n' "$id"
    return
  fi
  { [ -d "$LOCK" ] && [ ! -L "$LOCK" ]; } || die "cannot create $LOCK"
  holder=$(held_by)
  [ -n "$holder" ] || die "$LOCK holds no run, so one stopped while it took the lock. Remove that folder if no browser test is running."
  printf 'busy: %s\nsince: %s-%s-%s %s:%s\n' "$holder" "${holder:0:4}" "${holder:4:2}" "${holder:6:2}" "${holder:8:2}" "${holder:10:2}"
  exit 3
}

release() {
  rmdir -- "$LOCK/$1" 2>/dev/null || die 'this run no longer holds the lock. Nothing was removed.'
  rmdir -- "$LOCK" || die "cannot remove $LOCK"
  printf 'released: %s\n' "$1"
}

[ ! -L test-reports ] || die 'test-reports is a symbolic link'
[ $# -lt 2 ] || [[ "$2" =~ $ID_RE ]] || die 'invalid run id'
case "${1:-}:$#" in
  take:1 | take:2) take "${2:-}" ;;
  release:2) release "$2" ;;
  *) die 'usage: browser-test-run.sh take [<busy-id>] | release <id>' ;;
esac
