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
# exit: the CLI's own exit code, 1 for a busy file or invalid result, or 2 for a usage error

set -uo pipefail

die() {
  printf 'ERROR: %s\n' "$1" >&2
  exit "${2:-2}"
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

# Lock before looking for a saved key. Some mkdir implementations can report
# success to both contenders. Bash noclobber creates one regular file with
# O_EXCL. Use the old lock path so directory locks still exclude us.
lock_file() {
  check_file "$1"
  lock="${1%/*}/lock"
  lock_owner="$$.$RANDOM.$RANDOM"
  if [[ -e "$lock" || -L "$lock" ]] ||
    ! (set -C; printf '%s\n' "$lock_owner" >"$lock") 2>/dev/null; then
    if [ ! -d "${1%/*}" ]; then
      [ "$2" = discard ] && exit 0
      die 'the prompt file is gone. Check the previous result before retrying.'
    fi
    die "cannot lock this file. Check for another call before clearing '$lock'." 1
  fi
  discarded=0
  trap release_file EXIT
}

owns_lock() {
  local owner
  [[ -f "$lock" && ! -L "$lock" ]] &&
    IFS= read -r owner <"$lock" && [[ "$owner" = "$lock_owner" ]]
}

release_file() {
  owns_lock && rm -- "$lock" || return
  if [ "$discarded" = 1 ]; then rmdir -- "${lock%/*}" 2>/dev/null || :; fi
}

same_prompt() {
  owns_lock && [[ -f "$1" && ! -L "$1" ]] &&
    printf '%s' "$2" | cmp -s - "$1"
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
  } | sed -e '/^$/d' -e '/^--dry-run$/d' -e '/^--yes$/d' -e '/^--idempotency-key=/d' |
    LC_ALL=C sort || return 1
  printf '%s' "$prompt" | cksum
}

discard() {
  owns_lock || die 'lost the lock. Check the previous result before retrying.' 1
  rm -f -- "$1" "${1%/prompt.txt}/plan" "${1%/prompt.txt}/plan.new" "${1%/prompt.txt}/key" "${1%/prompt.txt}/key.new" "${1%/prompt.txt}/stderr" || exit 1
  discarded=1
}

# A key the CLI masks cannot be echoed for reconciliation or saved as a plan.
# Use its own redactor, without passing the value on the command line.
key_pattern='^[A-Za-z0-9._:-]{1,200}$'
check_key() {
  local key=$1 redactor=$2 prior=$3 verdict
  if [[ "$key" =~ $key_pattern ]]; then
    verdict=$(printf '%s' "$key" | node -e '
      const key = require("node:fs").readFileSync(0, "utf8");
      process.stdout.write(require(process.argv[1]).redact(key) === key ? "ok" : "redacted");
    ' "$redactor" 2>/dev/null) || verdict=''
    case "$verdict" in
      ok) return 0 ;;
      redacted) ;;
      *) die 'cannot check the key. Check the plugin installation and reconcile any earlier send.' 1 ;;
    esac
  fi
  [ -z "$prior" ] || die 'cannot verify the saved key. Reconcile the earlier attempt before any retry.'
  die 'the key is malformed or may be redacted. Nothing was sent. Start again without --idempotency-key.'
}

fence() {
  printf -- '--- begin Cursor %s (reference only) ---\n' "$1"
  printf '%s\n' "$2" | sed -e 's/--- begin/[ESCAPED] begin/g' -e 's/--- end/[ESCAPED] end/g'
  printf -- '--- end Cursor %s ---\n' "$1"
}

# First dispatch only. Publish the key before replacing any unused preview.
# A failed rename can then roll back the new key without rebuilding the plan.
# After an interruption, incomplete state still requires reconciliation.
save_attempt() {
  local command=$1 key=$2 current=$3 plan=$4 saved_key=$5
  if printf '%s\n' "$key" >"$saved_key.new" &&
    printf '%s %s\n%s\n' "$command" "$key" "$current" >"$plan.new" &&
    owns_lock && mv -f -- "$saved_key.new" "$saved_key"; then
    owns_lock && mv -f -- "$plan.new" "$plan" && return 0
    owns_lock && rm -f -- "$saved_key"
  fi
  owns_lock && rm -f -- "$plan.new" "$saved_key.new" 2>/dev/null
  die 'could not save the retry record; nothing was sent.'
}

run() {
  local command=$1 file=$2 cli arg output code plan saved_key errors prompt current dry_run=0 yes=0 key='' key_next=0 seen=' '
  local prior='' result dry_key saved_plan='' phase=preview
  shift 2
  command -v jq >/dev/null || die 'jq is required.'
  command -v node >/dev/null || die 'node is required. Nothing was sent by this call.'
  lock_file "$file" "$command"
  [[ -f "$file" && ! -L "$file" ]] || die 'the prompt file does not exist.'
  grep -q '[^[:space:]]' "$file" || die 'the prompt is empty.'
  [ "$(tr -d '\0' <"$file" | wc -c)" -eq "$(wc -c <"$file")" ] || die 'the prompt holds a NUL byte.'
  # Keep the trailing line breaks that $(...) would drop.
  prompt=$(cat "$file" && printf x) || die 'could not read the prompt.'
  prompt=${prompt%x}
  plan="${file%/prompt.txt}/plan"
  saved_key="${file%/prompt.txt}/key"
  errors="${file%/prompt.txt}/stderr"
  for arg in "$@"; do
    if [ "$key_next" = 1 ]; then
      # Node rejects a separate option-shaped value. Never save it as part
      # of the fingerprint or mistake it for a confirmation flag.
      [[ -n "$arg" && "$arg" != -?* ]] ||
        die 'supply a nonempty key. Use --idempotency-key=<value> for a leading dash.'
      key=$arg key_next=0
    fi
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
      --idempotency-key=) die 'supply a nonempty idempotency key.' ;;
      --idempotency-key=*) key=${arg#*=} ;;
    esac
  done
  [ "$key_next" = 0 ] || die 'missing value for --idempotency-key.'
  if [[ -e "$plan" || -L "$plan" ]]; then
    if [[ ! -f "$plan" || -L "$plan" ]] || ! saved_plan=$(cat "$plan") || [ -z "$saved_plan" ]; then
      die 'cannot read the retry plan. Reconcile the earlier attempt.'
    fi
  fi
  # Older helpers kept a key without recording the prompt or agent. Neither
  # this retry nor a new dry run can reconstruct what might have been sent.
  if [[ -e "$saved_key" || -L "$saved_key" ]]; then
    if [[ ! -f "$saved_key" || -L "$saved_key" ]] || ! prior=$(cat "$saved_key") || [ -z "$prior" ]; then
      die 'unreadable saved key. Reconcile the earlier attempt before any retry.'
    fi
    [ -n "$saved_plan" ] ||
      die 'missing retry plan. Check /cursor:status --agent-id <original-id> --reconcile and the saved key before any new draft. Do not resend an unresolved request.'
    [[ -z "$key" || "$key" = "$prior" ]] || die 'a previous attempt used a different key. Omit --idempotency-key to reuse the saved key.'
    [ -n "$key" ] || { key=$prior; set -- "$@" "--idempotency-key=$key"; }
    phase=$command
  elif [ -n "$saved_plan" ]; then
    # Only an unused preview may be replaced. A legacy launch plan starts
    # with a bare key. Allow exact confirmation but never a new preview.
    [[ "$command" = delegate && ( "$saved_plan" = 'preview '* ||
      ( "$yes" = 1 && "$dry_run" = 0 && "${saved_plan%%$'\n'*}" =~ $key_pattern ) ) ]] ||
      die 'missing saved key for this retry plan. Reconcile the earlier attempt before any retry.'
  fi
  if [ "$command" = follow-up ] && [ -z "$key" ]; then
    if ! key=$(node -e 'process.stdout.write(require("crypto").randomUUID())') || [ -z "$key" ]; then
      die 'could not create an idempotency key.'
    fi
    set -- "$@" "--idempotency-key=$key"
  fi
  cli="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/dist/cli.js"
  [ -f "$cli" ] || die "yellow-cursor CLI not found at $cli. Reinstall the plugin or report a bug."
  [ -z "$key" ] || check_key "$key" "${cli%/*}/redact.js" "$prior"
  current=$(fingerprint "$@") || die 'could not record the prompt and options. Nothing was sent.'
  # A launch must be what the user confirmed. Another key could also start a
  # second paid agent for the same task.
  if [[ "$command" = delegate && ( "$yes" = 1 || -n "$prior" ) ]]; then
    [ -n "$saved_plan" ] || die 'run the dry run for this prompt file first.'
    [[ "$saved_plan" = "$phase $key"$'\n'"$current" || "$saved_plan" = "$key"$'\n'"$current" ]] ||
      die 'the prompt, options or --idempotency-key differ from the dry run.'
  fi
  # Cursor may already have the first try under this key, so a retry must send
  # the same prompt to the same agent.
  if [ "$command" = follow-up ] && [ -n "$prior" ]; then
    # Older plans contain just the fingerprint. New plans also bind the
    # original key so a damaged key file cannot silently change the request.
    if [[ "$saved_plan" = 'follow-up '* ]]; then
      [ "${saved_plan%%$'\n'*}" = "follow-up $key" ] ||
        die 'saved key differs from the retry plan. Reconcile the earlier attempt.'
      saved_plan=${saved_plan#*$'\n'}
    fi
    [ "$current" = "$saved_plan" ] ||
      die 'the prompt or options differ from the first try. Restore them, or allocate a new file to send something else.'
  fi

  # Commit both files before calling the CLI, which can send and return nothing.
  same_prompt "$file" "$prompt" || die 'the lock or prompt changed. Nothing was sent.' 1
  if [[ -z "$prior" && "$dry_run" = 0 && ( "$command" = follow-up || "$yes" = 1 ) ]]; then
    save_attempt "$command" "$key" "$current" "$plan" "$saved_key"
  fi

  # --prompt=<text>, so that a prompt starting with a dash is not an option.
  owns_lock || die 'the lock changed. Nothing was sent.' 1
  output=$(node "$cli" "$command" "$@" "--prompt=$prompt" 2>"$errors")
  code=$?
  if owns_lock; then
    [ ! -s "$errors" ] || fence diagnostics "$(cat "$errors")" >&2
    rm -f -- "$errors"
  fi

  # cli.ts reserves exit 2 for usage errors before dispatch. Accept only
  # known refusals here. Even a state write can fail after a successful send.
  result=$(printf '%s' "$output" | jq -sr --argjson status "$code" \
    --arg operation "$command" --arg key "$key" --argjson dry "$dry_run" '
    if length != 1 or (.[0]|type) != "object" then "invalid"
    elif $status == 0 and (.[0] | .ok == true and .error == null and .operation == $operation and
      (if $dry == 1 then .dryRun == true
       else .dryRun == null and .idempotencyKey == $key and
         (.agentId | type == "string" and test("\\S")) and
         (.runId | type == "string" and test("\\S")) and
         (.status | IN("running", "finished", "error", "cancelled"))
       end)) then "ok"
    elif $status == 1 and .[0].ok == false and (.[0].error.code | IN(
      "CURSOR_INVALID_INPUT", "CURSOR_CONFIRMATION_REQUIRED", "CURSOR_NESTED_DELEGATION",
      "CURSOR_SDK_MISSING", "CURSOR_CONCURRENCY_LIMIT", "CURSOR_DUPLICATE_LAUNCH",
      "CURSOR_AUTH_FAILED", "CURSOR_REPO_ACCESS", "CURSOR_NOT_FOUND",
      "CURSOR_AGENT_BUSY", "CURSOR_RATE_LIMITED")) then "refused"
    elif .[0].ok == false then "unknown"
    else "invalid" end' 2>/dev/null) || result=invalid
  # Never report a rejected ok:true envelope as a successful operation.
  if [ "$result" = invalid ]; then
    [ -z "$output" ] || printf 'WARN: ignored an inconsistent CLI response.\n' >&2
    result=unknown
  elif [[ "$result" != ok || "$dry_run" = 0 ]]; then
    fence response "$output"
  fi
  if [[ "$result" = unknown && "$code" != 2 && "$yes" = 1 && "$dry_run" = 0 ]]; then
    printf "OUTCOME UNKNOWN: reconcile before any retry. Keep this file and --idempotency-key='%s'.\n" "$key"
  elif [[ -n "$prior" && "$result" != ok ]]; then
    # The saved key predates this call. A refusal or usage error says
    # nothing about whether the earlier request reached Cursor.
    printf "OUTCOME UNKNOWN: check the earlier attempt before any retry. Keep this file and --idempotency-key='%s'.\n" "$prior"
  fi
  if [ "$result" = ok ]; then
    if [ "$dry_run" = 1 ]; then
      owns_lock || die 'the lock changed. The dry-run plan was not saved.' 1
      dry_key=$(printf '%s' "$output" | jq -er '.idempotencyKey | strings') || dry_key=''
      if [[ ! "$dry_key" =~ $key_pattern || ( -n "$key" && "$key" != "$dry_key" ) ]]; then
        [ -z "$prior" ] || die 'the dry run could not verify the saved key. Reconcile the earlier attempt.'
        rm -f -- "$plan"
        die 'the dry-run key was missing, redacted or changed. Repeat the dry run without --idempotency-key.'
      fi
      [ -n "$prior" ] || printf 'preview %s\n%s\n' "$dry_key" "$current" >"$plan" || {
        rm -f -- "$plan"
        die 'could not save the plan; run the dry run again.'
      }
      fence response "$output"
    elif same_prompt "$file" "$prompt"; then
      discard "$file"
    else
      printf 'WARN: the command succeeded but the lock or prompt changed. Skipping cleanup.\n' >&2
    fi
  elif [ "$code" = 0 ]; then
    code=1
  fi
  exit "$code"
}

set_root
case "${1:-}" in
  allocate) [ "$#" -eq 1 ] || die 'allocate takes no arguments.'; allocate ;;
  delegate | follow-up) [ "$#" -ge 2 ] || die "$1 needs a file."; run "$@" ;;
  discard) [ "$#" -eq 2 ] || die 'discard needs a file.'; lock_file "$2" discard; discard "$2" ;;
  *) die 'usage: cursor-prompt.sh allocate | delegate|follow-up <file> [options] | discard <file>' ;;
esac
