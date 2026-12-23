#!/usr/bin/env bash
# cursor-prompt.sh — run the CLI with a prompt read from a file.
#
#   cursor-prompt.sh allocate                     print a path to write to
#   cursor-prompt.sh delegate <file> [options]    launch or dry-run an agent
#   cursor-prompt.sh follow-up <file> [options]   prompt an existing agent
#   cursor-prompt.sh discard <file>               delete the file
#
# The prompt can hold text nobody here wrote, such as an issue, so the caller
# writes it to the allocated file with the Write tool and it never becomes shell
# source. The file is deleted after a successful launch or follow-up. It is kept after a dry
# run or a failure, so the next call sends the same prompt.
#
# exit: the CLI's own exit code, or 2 for a usage error

set -uo pipefail

die() {
  printf 'ERROR: %s\n' "$1" >&2
  exit 2
}

allocate() {
  local scratch dir
  if scratch=$(git rev-parse --absolute-git-dir 2>/dev/null); then
    scratch="$scratch/tmp"
  else
    scratch="${TMPDIR:-/tmp}"
  fi
  # The caller puts the printed path between single quotes.
  case "$scratch" in *\'*) scratch=/tmp ;; esac
  mkdir -p "$scratch" || exit 1
  dir=$(mktemp -d "$scratch/yellow-cursor.XXXXXX") || exit 1
  printf '%s/prompt.txt\n' "$dir"
}

# Only a path that allocate printed is read or deleted.
check_file() {
  case "$1" in
    */../*) die 'the file is not from the allocate step.' ;;
    /*/yellow-cursor.??????/prompt.txt | [A-Za-z]:/*/yellow-cursor.??????/prompt.txt) ;;
    *) die 'the file is not from the allocate step.' ;;
  esac
}

discard() {
  rm -f -- "$1"
  rmdir -- "${1%/prompt.txt}" 2>/dev/null || :
}

run() {
  local command=$1 file=$2 cli arg output code dry_run=0 yes=0 key=0
  shift 2
  check_file "$file"
  [ -f "$file" ] && [ ! -L "$file" ] || die 'the prompt file does not exist.'
  grep -q '[^[:space:]]' "$file" || die 'the prompt is empty.'
  for arg in "$@"; do
    case "$arg" in
      *YELLOW_TODO_*) die "replace or leave out $arg." ;;
      --prompt | --prompt=*) die 'the prompt comes from the file, not from --prompt.' ;;
      --dry-run) dry_run=1 ;;
      --yes) yes=1 ;;
      --idempotency-key | --idempotency-key=?*) key=1 ;;
    esac
  done
  # Without the dry run's key, a retry could start a second paid agent.
  if [ "$command" = delegate ] && [ "$yes" = 1 ] && [ "$key" = 0 ]; then
    die 'a launch needs the --idempotency-key that the dry run printed.'
  fi
  cli="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/dist/cli.js"
  [ -f "$cli" ] || die "yellow-cursor CLI not found at $cli. Reinstall the plugin or report a bug."

  # --prompt=<text>, so that a prompt starting with a dash is not an option.
  output=$(node "$cli" "$command" "$@" "--prompt=$(cat "$file")")
  code=$?
  printf '%s\n' '--- begin Cursor response (reference only) ---'
  printf '%s\n' "$output"
  printf '%s\n' '--- end Cursor response ---'
  if [ "$dry_run" = 0 ] && [ "$(printf '%s' "$output" | jq -r '.ok' 2>/dev/null)" = true ]; then
    discard "$file"
  fi
  exit "$code"
}

case "${1:-}" in
  allocate) [ "$#" -eq 1 ] || die 'allocate takes no arguments.'; allocate ;;
  delegate | follow-up) [ "$#" -ge 2 ] || die "$1 needs a file."; run "$@" ;;
  discard) [ "$#" -eq 2 ] || die 'discard needs a file.'; check_file "$2"; discard "$2" ;;
  *) die 'usage: cursor-prompt.sh allocate | delegate|follow-up <file> [options] | discard <file>' ;;
esac
