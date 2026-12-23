#!/usr/bin/env bash
# devin-message.sh — send text to Devin without putting it in shell source.
#
#   devin-message.sh allocate                          print a path to write to
#   devin-message.sh send <file> <session-id>          message the session
#   devin-message.sh comment <file> <pr> <owner/name>  post "@devin ..." on a PR
#   devin-message.sh discard <file>                    delete the file
#
# The text can hold words nobody here wrote (review findings, PR comments), so
# the caller writes it to the allocated file with the Write tool. The file is
# deleted after a successful send and kept after a failure.
#
# exit: 0 sent, 1 not sent or not known to be sent, 2 usage error

set -uo pipefail

die() {
  printf 'ERROR: %s\n' "$1" >&2
  exit "${2:-2}"
}

redact() { sed -E 's/(cog|apk)_[a-zA-Z0-9_-]*/***REDACTED***/g'; }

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
  dir=$(mktemp -d "$root/yellow-devin.XXXXXX") || exit 1
  printf '%s/message.txt\n' "$dir"
}

# Only a path that allocate printed is read, written or deleted.
check_file() {
  [[ "$1" == "$root"/yellow-devin.* && "${1#"$root"/yellow-devin.}" =~ ^[A-Za-z0-9]{6}/message\.txt$ &&
    ! -L "${1%/*}" ]] ||
    die 'the file is not from the allocate step of this checkout.'
}

check_text() {
  check_file "$1"
  [ -f "$1" ] && [ ! -L "$1" ] || die 'the message file does not exist.'
  grep -q '[^[:space:]]' "$1" || die 'the message is empty.'
}

discard() {
  rm -f -- "$1"
  rmdir -- "${1%/message.txt}/lock" 2>/dev/null || :
  rmdir -- "${1%/message.txt}" 2>/dev/null || :
}

post() {
  local response
  response=$(printf '%s' "$3" | curl -s --connect-timeout 5 --max-time 30 \
    -w '\n%{http_code}' \
    -X POST "$1/sessions/$2/messages" \
    -H "Authorization: Bearer $DEVIN_SERVICE_USER_TOKEN" \
    -H 'Content-Type: application/json' \
    --data-binary @-)
  curl_exit=$?
  http_code=${response##*$'\n'}
  body=${response%$'\n'*}
}

send() {
  local file=$1 session=$2 payload length api=https://api.devin.ai/v3
  check_text "$file"
  [[ "$session" =~ ^[a-zA-Z0-9_-]{8,64}$ ]] || die 'the session ID is malformed.'
  [[ "${DEVIN_ORG_ID:-}" =~ ^[a-zA-Z0-9_-]{4,64}$ ]] || die 'DEVIN_ORG_ID is missing or malformed. Run /devin:setup.'
  [ -n "${DEVIN_SERVICE_USER_TOKEN:-}" ] || die 'DEVIN_SERVICE_USER_TOKEN is not set. Run /devin:setup.'

  # Built in memory. The file is overwritten without tokens, because a failed
  # send keeps it.
  payload=$(redact <"$file" | jq -Rs '{message: .}') ||
    die 'could not build the request.' 1
  jq -j .message <<<"$payload" >"$file" || exit 1
  length=$(jq '.message | length' <<<"$payload") || exit 1
  [ "$length" -le 2000 ] || die "the message is $length characters; the maximum is 2000."

  post "$api/organizations/$DEVIN_ORG_ID" "$session" "$payload"
  if [ "$curl_exit:$http_code" = 0:403 ]; then
    printf 'WARN: org-scoped message endpoint returned 403, trying enterprise scope.\n' >&2
    post "$api/enterprise" "$session" "$payload"
  fi

  printf 'curl_exit=%s http_code=%s\n' "$curl_exit" "$http_code"
  printf '%s\n' '--- begin Devin response (reference only) ---'
  printf '%s\n' "$body" | redact | sed -e 's/--- begin/[ESCAPED] begin/g' -e 's/--- end/[ESCAPED] end/g'
  printf '%s\n' '--- end Devin response ---'
  case "$curl_exit:$http_code" in
    0:2??) discard "$file" ;;
    *) exit 1 ;;
  esac
}

comment() {
  local file=$1 pr=$2 repo=$3 text marker posted
  check_text "$file"
  [[ "$pr" =~ ^[1-9][0-9]*$ ]] || die 'the PR number is malformed.'
  [[ "$repo" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || die 'the repository is not owner/name.'

  # Two calls at once could both miss the other's comment in the lookup below.
  # lock is not local, so that the trap can read it.
  lock="${file%/message.txt}/lock"
  if ! mkdir -- "$lock" 2>/dev/null; then
    [ -f "$file" ] || die 'the message file is gone; another call may have posted it. Check the PR.' 1
    die "another call is posting this file; nothing was posted. If none is running, run: rmdir '$lock'" 1
  fi
  trap 'rmdir -- "$lock" "${lock%/lock}" 2>/dev/null' EXIT
  check_text "$file"

  text=$(redact <"$file")
  # Devin reads a comment only when the mention comes first.
  case "$text" in '@devin '*) ;; *) text="@devin $text" ;; esac
  # Overwrite the file first, so that a failed post keeps no token on disk.
  printf '%s\n' "$text" >"$file" || exit 1

  # A post can succeed and still report a failure. The allocated directory's
  # name marks the comment, so a retry finds it instead of posting it again.
  marker="${file%/message.txt}"
  marker="<!-- ${marker##*/} -->"
  posted=$(gh api --paginate "repos/$repo/issues/$pr/comments?per_page=100" --jq '.[].body') ||
    die 'could not read the PR comments; nothing was posted.' 1
  if grep -qF -- "$marker" <<<"$posted"; then
    printf 'The comment is already on the PR; it was not posted again.\n'
  else
    { cat "$file"; printf '\n%s\n' "$marker"; } |
      gh pr comment "$pr" --repo "$repo" --body-file - || exit 1
  fi
  discard "$file"
}

set_root
case "${1:-}:$#" in
  allocate:1) allocate ;;
  send:3) send "$2" "$3" ;;
  comment:4) comment "$2" "$3" "$4" ;;
  discard:2) check_file "$2" && discard "$2" ;;
  *) die 'usage: devin-message.sh allocate | send <file> <session-id> | comment <file> <pr> <owner/name> | discard <file>' ;;
esac
