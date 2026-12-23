#!/usr/bin/env bash
# codex-scope.sh — bind the Codex leg of /council review to the packed diff.
#
# codex-reviewer never reads the council pack: it rebuilds
# `git diff <base>...<head>` in the live checkout and stops unless the result
# has the ID `<diff>`. This script gives the orchestrator those values and
# answers: does the installed codex-reviewer do that, is that diff the one in
# the pack, and are the files the ones the pack was built from?
#
#   start <base> <head>                run before the pack reads any file
#   record <base> <head> <diff> <tree> <pack-file>
#                                      run once, on the final staged pack, with
#                                      the values `start` printed
#   check <base> <head> <diff> <tree>  run right before and right after Codex,
#                                      with the same values
#   discard <suffix>                   drop the output of a run that failed check:
#                                      /tmp/council-codex-fenced-<suffix>.txt
#
# start, record and check print exactly one line, and always exit 0:
#   CODEX_SCOPE=<step> base=<oid> head=<oid> diff=<id> tree=<id>
#   CODEX_SCOPE=skip reason=<text>
# <step> is `started`, `recorded` or `ok` (check), so one step's line cannot
# pass for a later one's. Treat any line but the expected one as skip. The script never
# writes to the repository. Run it with bash, never source it.
set -u
export LC_ALL=C

# The diff budget in council-patterns "Diff Truncation Algorithm". Above it the
# pack holds a truncated diff, and Codex would review bytes no one else saw.
MAX_DIFF_BYTES=60000
WORK=''

cleanup() { [ -z "$WORK" ] || rm -rf -- "$WORK"; }
trap cleanup EXIT

skip() {
  printf 'CODEX_SCOPE=skip reason=%s\n' "$1"
  exit 0
}

is_oid() {
  case "$1" in '' | *[!0-9a-f]*) return 1 ;; esac
  [ "${#1}" -eq 40 ] || [ "${#1}" -eq 64 ]
}

# measure <base> <head> — set DIFF_ID and TREE_ID, leaving the diff in
# $WORK/diff, or skip. Uses the same plain `git diff` codex-reviewer runs, so
# the user's diff configuration applies to both.
measure() {
  local bytes top path
  if ! is_oid "$1" || ! is_oid "$2"; then
    skip 'the base or head is not a full commit ID'
  fi
  [ "$(git rev-parse --verify --quiet 'HEAD^{commit}')" = "$2" ] \
    || skip 'HEAD moved after the pack was started'
  WORK=$(mktemp -d) || skip 'cannot create a private temporary directory'
  git diff "$1...$2" >"$WORK/diff" 2>/dev/null || skip 'git diff failed for the review range'
  git diff HEAD >"$WORK/tree" 2>/dev/null || skip 'git diff failed for the working tree'
  # `git diff HEAD` does not see an untracked file at a path the range deletes,
  # but a codex-reviewer that works in the checkout may read any path the diff
  # names. Other untracked files do not count: the diff names none of them, so
  # an editor or build that drops one must not cost Codex its vote.
  top=$(git rev-parse --show-toplevel) || skip 'cannot find the working tree'
  git diff --no-renames --diff-filter=D --name-only -z "$1...$2" >"$WORK/deleted" 2>/dev/null \
    || skip 'git diff failed for the deleted paths'
  while IFS= read -r -d '' path; do
    if [ -f "$top/$path" ] || [ -L "$top/$path" ]; then
      skip 'a file the review diff deletes still exists in the working tree'
    fi
  done <"$WORK/deleted"
  bytes=$(wc -c <"$WORK/diff") || skip 'cannot measure the review diff'
  [ "$bytes" -gt 0 ] || skip 'the review diff is empty'
  [ "$bytes" -le "$MAX_DIFF_BYTES" ] || skip 'the pack holds a truncated diff'
  DIFF_ID=$(git hash-object --stdin <"$WORK/diff") || skip 'cannot identify the review diff'
  TREE_ID=$(git hash-object --stdin <"$WORK/tree") || skip 'cannot identify the working tree'
}

# pack_holds_diff <diff> <pack> — the diff appears in the pack as one
# contiguous run of lines. Trailing whitespace is ignored: a pack written by a
# model does not keep it reliably.
pack_holds_diff() {
  awk '
    FNR == 1 { file++ }
    { sub(/[ \t\r]+$/, ""); text[file] = text[file] "\n" $0 }
    END { exit !(file == 2 && index(text[2] "\n", text[1] "\n")) }
  ' "$1" "$2"
}

# passed <step> <base> <head>
passed() {
  printf 'CODEX_SCOPE=%s base=%s head=%s diff=%s tree=%s\n' "$1" "$2" "$3" "$DIFF_ID" "$TREE_ID"
}

# reviewer_pins — skip unless the installed codex-reviewer copies the pinned
# files (RUN_DIR). An older one lets Codex read the live checkout, and one from
# before DIFF_ID also ignores the pin.
reviewer_pins() {
  local root reviewer
  root=$(cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P) || skip 'cannot find yellow-council'
  # shellcheck source=sibling-plugin.sh
  . "$root/lib/sibling-plugin.sh" || skip 'yellow-council is incomplete; reinstall it'
  reviewer=$(sp_sibling_file "$root" yellow-codex agents/review/codex-reviewer.md) \
    || skip 'yellow-codex not installed'
  grep -q '^RUN_DIR=' "$reviewer" \
    || skip 'the installed yellow-codex is too old to pin the files; update it'
}

# unchanged <base> <head> <diff> <tree> — measure, and skip unless the diff and
# the working tree are the ones `start` saw.
unchanged() {
  measure "$1" "$2"
  [ "$DIFF_ID" = "$3" ] || skip 'the review diff changed after the pack was started'
  [ "$TREE_ID" = "$4" ] || skip 'the working tree changed after the pack was started'
}

case "${1:-}:$#" in
  start:3)
    reviewer_pins
    measure "$2" "$3"
    passed started "$2" "$3"
    ;;
  record:6)
    if [ ! -f "$6" ] || [ -L "$6" ]; then skip 'the staged pack is missing'; fi
    unchanged "$2" "$3" "$4" "$5"
    pack_holds_diff "$WORK/diff" "$6" || skip 'the pack does not hold the full review diff'
    passed recorded "$2" "$3"
    ;;
  check:5)
    unchanged "$2" "$3" "$4" "$5"
    passed ok "$2" "$3"
    ;;
  discard:2)
    # Refuse any suffix codex-reviewer's mktemp could not have minted.
    fenced="/tmp/council-codex-fenced-$2.txt"
    case "$2" in
      *[!A-Za-z0-9]*) ;;
      ??????)
        if [ -f "$fenced" ] && [ ! -L "$fenced" ] && [ -O "$fenced" ]; then
          rm -f -- "$fenced"
          exit
        fi
        ;;
    esac
    printf '[council] Warning: did not remove the discarded Codex output; path refused or file missing\n' >&2
    ;;
  *)
    skip 'codex-scope.sh was called with the wrong arguments'
    ;;
esac
