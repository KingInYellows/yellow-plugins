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

# Sets $root, the same value in every call from one checkout.
set_root() {
  if root=$(git rev-parse --absolute-git-dir 2>/dev/null); then
    root="$root/tmp"
  else
    root="${TMPDIR:-/tmp}"
  fi
  # The caller puts the printed path between single quotes.
  case "$root" in *\'*) root=/tmp ;; esac
}

allocate() {
  local dir
  mkdir -p "$root" || exit 1
  dir=$(mktemp -d "$root/yellow-cursor.XXXXXX") || exit 1
  printf '%s/prompt.txt\n' "$dir"
}

# Only a path that allocate printed is read, written or deleted.
check_file() {
  [[ "$1" == "$root"/yellow-cursor.* && "${1#"$root"/yellow-cursor.}" =~ ^[A-Za-z0-9]{6}/prompt\.txt$ &&
    ! -L "${1%/*}" ]] ||
    die 'the file is not from the allocate step of this checkout.'
}

# One line per option, sorted, plus the checksum of $prompt: what a dry run
# or a first follow-up showed the user. The key and the mode are left out.
fingerprint() {
  local arg line=
  {
    for arg in "$@"; do
      case "$arg" in
        --*) printf '%s\n' "$line"; line=$arg ;;
        *) line="$line=$arg" ;;
      esac
    done
    printf '%s\n' "$line"
  } | grep -v -e '^$' -e '^--dry-run$' -e '^--yes$' -e '^--idempotency-key=' | LC_ALL=C sort
  printf '%s' "$prompt" | cksum
}

discard() {
  rm -f -- "$1" "${1%/prompt.txt}/plan" "${1%/prompt.txt}/key" "${1%/prompt.txt}/key.new"
  rmdir -- "${1%/prompt.txt}" 2>/dev/null || :
}

run() {
  local command=$1 file=$2 cli arg output code plan saved_key errors prompt dry_run=0 yes=0 key= key_next=0 seen=' '
  shift 2
  command -v jq >/dev/null || die 'jq is required.'
  check_file "$file"
  [ -f "$file" ] && [ ! -L "$file" ] || die 'the prompt file does not exist.'
  grep -q '[^[:space:]]' "$file" || die 'the prompt is empty.'
  [ "$(tr -d '\0' <"$file" | wc -c)" -eq "$(wc -c <"$file")" ] || die 'the prompt holds a NUL byte.'
  # Read once, so that the text checked is the text sent. The x keeps the
  # trailing line breaks that $(...) would drop.
  prompt=$(cat "$file"; printf x)
  prompt=${prompt%x}
  plan="${file%/prompt.txt}/plan"
  saved_key="${file%/prompt.txt}/key"
  errors="${file%/prompt.txt}/stderr"
  for arg in "$@"; do
    if [ "$key_next" = 1 ]; then key=$arg key_next=0; fi
    # The CLI takes the last of a repeated option, which the sorted fingerprint
    # cannot show.
    case "$arg" in
      --*)
        case "$seen" in *" ${arg%%=*} "*) die "${arg%%=*} is given twice." ;; esac
        seen="$seen${arg%%=*} "
        ;;
    esac
    case "$arg" in
      *YELLOW_TODO_*) die "replace or leave out $arg." ;;
      --prompt | --prompt=*) die 'the prompt comes from the file, not from --prompt.' ;;
      --dry-run) dry_run=1 ;;
      --yes) yes=1 ;;
      --idempotency-key) key_next=1 ;;
      --idempotency-key=*) key=${arg#*=} ;;
    esac
  done
  # Once a paid call was tried with this file, its key is fixed.
  if [ -s "$saved_key" ]; then
    [ "${key:-$(cat "$saved_key")}" = "$(cat "$saved_key")" ] ||
      die "an earlier try used --idempotency-key '$(cat "$saved_key")'; pass the same one."
    [ -n "$key" ] || { key=$(cat "$saved_key"); set -- "$@" "--idempotency-key=$key"; }
  fi
  if [ "$command" = follow-up ] && [ -z "$key" ]; then
    key=$(node -e 'process.stdout.write(require("crypto").randomUUID())') && [ -n "$key" ] ||
      die 'could not create an idempotency key.'
    set -- "$@" "--idempotency-key=$key"
  fi
  # The CLI's own rule. A key that it refuses must not be saved.
  [[ -z "$key" || "$key" =~ ^[A-Za-z0-9._:-]{1,200}$ ]] || die 'the idempotency key is malformed.'
  # A launch must be what the user confirmed. Another key could also start a
  # second paid agent for the same task.
  if [ "$command" = delegate ] && [ "$yes" = 1 ]; then
    [ -f "$plan" ] || die 'run the dry run for this prompt file first.'
    [ "$(printf '%s\n' "$key"; fingerprint "$@")" = "$(cat "$plan")" ] ||
      die 'the prompt, options or --idempotency-key differ from the dry run.'
  fi
  # Cursor may already have the first try under this key, so a retry must send
  # the same prompt to the same agent.
  if [ "$command" = follow-up ] && [ -s "$saved_key" ]; then
    [ "$(fingerprint "$@")" = "$(cat "$plan")" ] ||
      die 'the prompt or options differ from the first try. Restore them, or allocate a new file to send something else.'
  fi
  cli="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/dist/cli.js"
  [ -f "$cli" ] || die "yellow-cursor CLI not found at $cli. Reinstall the plugin or report a bug."

  # Saved before the first paid call: the call can go through and still report
  # nothing. The key comes last, because it marks the file as tried.
  if [ ! -s "$saved_key" ] && { [ "$command" = follow-up ] || [ "$yes" = 1 ]; }; then
    if ! { { [ "$command" != follow-up ] || fingerprint "$@" >"$plan"; } &&
      printf '%s\n' "$key" >"$saved_key.new" && mv -f -- "$saved_key.new" "$saved_key"; }; then
      die 'could not save the idempotency key; nothing was sent.'
    fi
  fi

  # --prompt=<text>, so that a prompt starting with a dash is not an option.
  output=$(node "$cli" "$command" "$@" "--prompt=$prompt" 2>"$errors")
  code=$?
  printf '%s\n' '--- begin Cursor response (reference only) ---'
  { printf '%s\n' "$output"; [ ! -s "$errors" ] || printf '%s\n' "$(cat "$errors")"; } |
    sed -e 's/--- begin/[ESCAPED] begin/g' -e 's/--- end/[ESCAPED] end/g'
  printf '%s\n' '--- end Cursor response ---'
  rm -f -- "$errors"
  if { [ "$command" = follow-up ] || [ "$yes" = 1 ]; } && [ "$dry_run" = 0 ] && ! printf '%s' "$output" | jq -e 'type == "object"' >/dev/null 2>&1; then
    printf "OUTCOME UNKNOWN: the CLI printed no JSON, so the paid call may have gone through. Check before a retry, which needs this file and --idempotency-key '%s'.\n" "$key"
  fi
  if [ "$(printf '%s' "$output" | jq -r '.ok' 2>/dev/null)" = true ]; then
    if [ "$dry_run" = 1 ]; then
      { printf '%s' "$output" | jq -er '.idempotencyKey' && fingerprint "$@"; } >"$plan" || {
        rm -f -- "$plan"
        die 'could not save the plan; run the dry run again.'
      }
    else
      discard "$file"
    fi
  fi
  exit "$code"
}

set_root
case "${1:-}" in
  allocate) [ "$#" -eq 1 ] || die 'allocate takes no arguments.'; allocate ;;
  delegate | follow-up) [ "$#" -ge 2 ] || die "$1 needs a file."; run "$@" ;;
  discard) [ "$#" -eq 2 ] || die 'discard needs a file.'; check_file "$2"; discard "$2" ;;
  *) die 'usage: cursor-prompt.sh allocate | delegate|follow-up <file> [options] | discard <file>' ;;
esac
