#!/usr/bin/env bash
# devin-message.sh — send text to Devin without putting it in shell source.
#
#   devin-message.sh allocate                          print a path to write to
#   devin-message.sh send <file> <session-id>          message the session
#   devin-message.sh comment <file> <pr> <owner/name>  post "@devin ..." on a PR
#   devin-message.sh discard <file>                    delete the file
#   devin-message.sh discard <file> --confirmed-not-posted  abandon a verified non-post
#
# The text can hold words nobody here wrote (review findings, PR comments), so
# the caller writes it to the allocated file with the Write tool. The file is
# deleted after a successful send and kept after a failure.
#
# exit: 0 sent, 1 not sent or not known to be sent, 2 usage error

set -uo pipefail
post_lock=''

die() {
  printf 'ERROR: %s\n' "$1" >&2
  exit "${2:-2}"
}

redact() {
  # Mask full-length tokens even inside other text. For short fragments,
  # keep identifiers like release_apk_path but handle JSON escape boundaries.
  sed -E -e 's/(cog|apk)_[a-zA-Z0-9_-]{20,}/***REDACTED***/g' \
    -e 's/(^|[^a-zA-Z0-9_]|\\[nrt])(cog|apk)_[a-zA-Z0-9_-]*/\1***REDACTED***/g'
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
  dir=$(mktemp -d "$root/yellow-devin.XXXXXX") || exit 1
  printf '%s/message.txt\n' "$dir"
}

# Only a path that allocate printed is read, written or deleted.
check_file() {
  [[ "$1" == "$root"/yellow-devin.* && "${1#"$root"/yellow-devin.}" =~ ^[A-Za-z0-9]{6}/message\.txt$ &&
    ! -L "${1%/*}" ]] ||
    die 'the file is not from the allocate step of this checkout.'
}

# Send, comment and discard all change the draft. Hold the same lock through
# cleanup and release it only if we still own it.
lock_file() {
  check_file "$1"
  lock="${1%/*}/lock"
  if ! mkdir -- "$lock" 2>/dev/null; then
    if [ ! -d "${1%/*}" ]; then
      [ "$2" = discard ] && exit 0
      [ "$2" != confirm ] || die 'the original draft is gone. Check the PR using an identical draft.' 1
      die 'the message file is gone. Check the session or PR before retrying.'
    fi
    die "cannot lock this file. Check for another call before removing the owner directory inside '$lock' and then the lock." 1
  fi
  mkdir -- "$lock/$$" || { rmdir -- "$lock"; exit 1; }
  discarded=0
  trap release_file EXIT
}

release_file() {
  if owns_post_lock; then
    rmdir -- "$post_lock/$$" 2>/dev/null && rmdir -- "$post_lock"
  fi
  [ ! -L "$lock" ] && rmdir -- "$lock/$$" 2>/dev/null && rmdir -- "$lock" || return
  if [ "$discarded" = 1 ]; then rmdir -- "${lock%/*}" 2>/dev/null || :; fi
}

# A retry stays a retry even after the owner resolves the post. Keep a
# reference for verification under a distinct name from an owner's "attempt".
# If another caller is still preparing the post, there may be no marker yet.
observe_post() {
  local dir=$1
  if [[ -e "$dir/attempt" || -L "$dir/attempt" || -e "$dir/observed" || -L "$dir/observed" ]]; then
    return
  fi
  if [[ -f "$pending" && ! -L "$pending" && -O "$pending" ]] &&
    ln -- "$pending" "$dir/observed" 2>/dev/null; then
    return
  fi
  (umask 077; set -C; : >"$dir/observed") || die 'could not remember the competing comment. Check the PR.' 1
}

# Distinct drafts can represent the same instruction. Serialize just that
# target and redacted text. A pending post outlives this short-lived lock.
lock_post() {
  [[ "$1" =~ ^[0-9a-f]{40}([0-9a-f]{24})?$ ]] || die 'invalid comment fingerprint.' 1
  pending="$root/yellow-devin-post.$UID.$1"
  if ! mkdir -m 700 -- "$pending.lock" 2>/dev/null; then
    [ -z "${2:-}" ] || observe_post "$2"
    die "another call may be posting this feedback. Check the PR and '$pending.lock'." 1
  fi
  post_lock="$pending.lock"
  mkdir -- "$post_lock/$$" || { rmdir -- "$post_lock"; exit 1; }
}

owns_post_lock() {
  [[ -n "${post_lock:-}" && ! -L "$post_lock" && -d "$post_lock/$$" ]]
}

same_reservation() {
  [[ ! -L "$pending" && ! -L "${1%/*}" && ! -L "$1" && "$1" -ef "$pending" ]]
}

check_text() {
  [[ -f "$1" && ! -L "$1" ]] || die 'the message file does not exist.'
  grep -q '[^[:space:]]' "$1" || die 'the message is empty.'
}

# A call waiting on gh or curl may outlive its lock or the checked draft.
same_message() {
  [[ ! -L "$lock" && -d "$lock/$$" && -f "$1" && ! -L "$1" ]] && cmp -s - "$1"
}

github_user() {
  local id
  id=$(gh api user --jq .id) && [[ "$id" =~ ^[1-9][0-9]*$ ]] || return 1
  printf '%s\n' "$id"
}

discard() {
  local dir=${1%/*} key account original viewer='' record=${1%/*}/attempt
  # If the owner directory vanished, an observer still holds the same
  # private record. An ordinary discard never releases that reservation.
  if [[ "${2:-}" = --confirmed-not-posted && ! -e "$record" && ! -L "$record" ]]; then
    record="$dir/observed"
    [[ -f "$record" && -s "$record" && ! -L "$record" && -O "$record" ]] ||
      die 'this draft has no verifiable comment attempt. Check the PR.' 1
    viewer=$(github_user) || die 'could not verify the original GitHub account.' 1
  fi
  [ -d "$lock/$$" ] || die 'lost the lock. Check the session or PR before retrying.' 1
  if [[ -f "$record" && ! -L "$record" ]]; then
    read -r key account original <"$record" || die 'could not read the comment attempt.' 1
    [ -n "${post_lock:-}" ] || lock_post "$key"
    owns_post_lock || die 'lost the comment lock. Check the PR before discarding.' 1
    if same_reservation "$record"; then
      if [ -n "$viewer" ]; then
        [[ "$viewer" == "$account" && "$original" =~ ^yellow-devin\.[A-Za-z0-9]{6}$ &&
          ! -e "$root/$original" && ! -L "$root/$original" ]] ||
          die 'cannot confirm owner loss and GitHub account. Check the original PR.' 1
      else
        [[ "$dir" == "$root/$original" ]] || die 'only the original draft can discard this attempt.' 1
      fi
      [ "${2:-}" = --confirmed-not-posted ] ||
        die 'OUTCOME UNKNOWN. Check the PR. Use discard with --confirmed-not-posted only if the comment did not land.' 1
      rm -- "$pending" || exit 1
    elif [ "${2:-}" = --confirmed-not-posted ]; then
      die 'the pending attempt changed. Check the PR.' 1
    fi
  fi
  rm -f -- "$1" "$dir/attempt" "$dir/observed" || exit 1
  discarded=1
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
  # A partial response may lack curl's status trailer. Never print body
  # text as an unfenced status line.
  if [[ "$response" = *$'\n'[0-9][0-9][0-9] ]]; then
    http_code=${response##*$'\n'}
    body=${response%$'\n'*}
  else
    http_code=000
    body=$response
  fi
}

send() {
  local file=$1 session=$2 payload length api=https://api.devin.ai/v3
  lock_file "$file" send
  check_text "$file"
  [[ ! -e "${file%/*}/attempt" && ! -L "${file%/*}/attempt" &&
    ! -e "${file%/*}/observed" && ! -L "${file%/*}/observed" ]] ||
    die 'this draft was used for a PR comment. Check the PR first.' 1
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
    0:2[0-9][0-9])
      # Both endpoints return one SessionResponse. A 2xx without that
      # confirmation may still mean Devin accepted the message.
      jq -se --arg id "$session" 'length == 1 and .[0].session_id == $id
        and (.[0].status | type == "string" and test("[^[:space:]]"))' <<<"$body" >/dev/null 2>&1 ||
        die 'OUTCOME UNKNOWN. Check the session and ask before sending again.' 1
      if jq -j .message <<<"$payload" | same_message "$file"; then
        discard "$file"
      else
        printf 'WARN: the send succeeded but the lock or message changed. Skipping cleanup.\n' >&2
      fi ;;
    6:*|7:*|0:4[0-9][0-9]) exit 1 ;;
    *) die 'OUTCOME UNKNOWN. Check the session and ask before sending again.' 1 ;;
  esac
}

# gh api --paginate prints a stream of arrays. Match a single complete
# comment from the authenticated account. Read the rendered draft (including
# its final newline) directly so the feedback never appears in jq's argv.
comment_status() {
  gh api --paginate "repos/$1/issues/$2/comments?per_page=100" |
    jq -ser --argjson viewer "$3" --arg marker "$4" --rawfile text "$5" '
      if length == 0 or any(.[]; type != "array") or any(.[][]; (.body|type) != "string")
      then error("incomplete response") else . end |
      [.[][] | select(.body | contains($marker))] |
      ($text + "\n" + $marker) as $expected |
      map(select(.user.id == $viewer and
        (.body == $expected or .body == ($expected + "\n")))) as $matches |
      if length == 0 then "absent"
      elif ($matches | length) == 1 then "found"
      else "conflict" end' 2>/dev/null
}

# Publish only a complete record. Until dispatch begins we can undo our own
# links if setup fails, even if the message was edited in the meantime.
reserve_comment() {
  local file=$1 text=$2 attempt=${1%/*}/attempt prepared
  prepared=$(mktemp "${1%/*}/reserve.XXXXXX") || die 'cannot reserve the comment. Nothing was posted.' 1
  if printf '%s %s %s\n' "$3" "$4" "$5" >"$prepared" &&
    ln -- "$prepared" "$attempt" && ln -- "$prepared" "$pending" &&
    owns_post_lock && same_reservation "$attempt" && same_reservation "$prepared" &&
    printf '%s\n' "$text" | same_message "$file"; then
    rm -- "$prepared" || exit 1
    return
  fi
  if owns_post_lock && [[ ! -L "$lock" && -d "$lock/$$" && ! -L "${file%/*}" ]]; then
    if same_reservation "$prepared"; then rm -- "$pending" || exit 1; fi
    if [[ ! -L "$attempt" && "$attempt" -ef "$prepared" ]]; then rm -- "$attempt" || exit 1; fi
  fi
  rm -- "$prepared" || exit 1
  die 'cannot reserve the comment. Nothing was posted.' 1
}

comment() {
  local file=$1 pr=$2 repo=$3 text marker posted viewer key dir=${1%/*}
  local attempt=$dir/attempt original=${dir##*/} saved_key saved_user holder='' target record=''
  lock_file "$file" comment
  check_text "$file"
  [[ "$pr" =~ ^[1-9][0-9]*$ ]] || die 'the PR number is malformed.'
  [[ "$repo" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || die 'the repository is not owner/name.'

  if ! text=$(redact <"$file") || [[ ! "$text" =~ [^[:space:]] ]]; then
    die 'could not read the message. Nothing was posted.' 1
  fi
  # Devin reads a comment only when the mention comes first.
  case "$text" in '@devin '*) ;; *) text="@devin $text" ;; esac
  # Overwrite the file first, so that a failed post keeps no token on disk.
  printf '%s\n' "$text" >"$file" || exit 1

  target=$(LC_ALL=C tr '[:upper:]' '[:lower:]' <<<"$repo") || die 'could not normalize the repository.' 1
  key=$(printf '%s\n%s\n%s' "$target" "$pr" "$text" |
    git hash-object --stdin) || die 'could not fingerprint the comment.' 1
  lock_post "$key" "$dir"
  if [[ -e "$pending" || -L "$pending" ]]; then observe_post "$dir"; fi
  if [[ -e "$attempt" || -L "$attempt" ]]; then
    record=$attempt
  elif [[ -e "$dir/observed" || -L "$dir/observed" ]]; then
    record="$dir/observed"
    [ -s "$record" ] || die 'another draft was active. Check the PR and discard this draft before starting a new one.' 1
  fi
  if ! viewer=$(github_user); then
    die 'could not identify the authenticated GitHub user. Nothing was posted.' 1
  fi
  if [ -n "$record" ]; then
    if [[ ! -f "$record" || -L "$record" || ! -O "$record" ]] ||
      ! read -r saved_key saved_user original <"$record" ||
      [[ "$saved_key" != "$key" || "$saved_user" != "$viewer" || ! "$original" =~ ^yellow-devin\.[A-Za-z0-9]{6}$ ]]; then
      die 'cannot verify the pending comment or its GitHub account. Check the original PR.' 1
    fi
    if same_reservation "$record"; then holder=$record; fi
  fi
  marker="<!-- $original -->"
  posted=$(comment_status "$repo" "$pr" "$viewer" "$marker" "$file") ||
    die 'could not read the PR comments; nothing was posted.' 1
  if ! owns_post_lock || ! printf '%s\n' "$text" | same_message "$file"; then
    die 'the lock or message changed. Nothing was posted.' 1
  fi
  if [ "$posted" = found ]; then
    printf 'The comment is already on the PR; it was not posted again.\n'
  elif [ "$posted" != absent ]; then
    die 'the marker does not identify exactly one comment with the expected author and text. Check the PR before retrying.' 1
  elif [ -n "$holder" ]; then
    local recovery="$root/$original/message.txt"
    if [[ ! -e "$root/$original" && ! -L "$root/$original" ]]; then
      recovery=$file
    elif ! same_reservation "$root/$original/attempt"; then
      die 'OUTCOME UNKNOWN. The original comment record changed. Check the PR.' 1
    fi
    die "OUTCOME UNKNOWN. Check the PR. Only after confirming no post, use discard '$recovery' --confirmed-not-posted." 1
  elif [ -n "$record" ]; then
    die 'cannot verify the earlier comment. Check the PR. This draft cannot post again.' 1
  else
    reserve_comment "$file" "$text" "$key" "$viewer" "$original"
    holder=$attempt
    printf '%s\n\n%s\n' "$text" "$marker" |
      gh pr comment "$pr" --repo "$repo" --body-file - ||
      die 'OUTCOME UNKNOWN. Check the PR. Retry with this draft to verify the comment.' 1
  fi
  if ! owns_post_lock || { [ -n "$holder" ] && ! same_reservation "$holder"; } ||
    ! printf '%s\n' "$text" | same_message "$file"; then
    printf 'WARN: the comment is on the PR but the lock, reservation or message changed. Skipping cleanup.\n' >&2
    return 0
  fi
  if [ -n "$holder" ]; then
    rm -- "$pending" || die 'comment confirmed but retry metadata could not be cleared.' 1
  fi
  discard "$file"
}

set_root
case "${1:-}:$#" in
  allocate:1) allocate ;;
  send:3) send "$2" "$3" ;;
  comment:4) comment "$2" "$3" "$4" ;;
  discard:2) lock_file "$2" discard; discard "$2" ;;
  discard:3)
    [ "$3" = --confirmed-not-posted ] || die 'invalid discard option.'
    lock_file "$2" confirm
    discard "$2" "$3" ;;
  *) die 'usage: devin-message.sh allocate | send <file> <session-id> | comment <file> <pr> <owner/name> | discard <file>' ;;
esac
