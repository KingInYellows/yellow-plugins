#!/usr/bin/env bash
# The only writer of a fix behind /semgrep:fix.
#
#   semgrep-fix.sh start <path>            copy a clean, tracked file into a private plan
#   semgrep-fix.sh autofix <plan> <rule>   run the rule's own fix on the copy
#   semgrep-fix.sh reset <plan>            take the copy back to the original
#   semgrep-fix.sh preview <plan>          print the exact change, write nothing in the checkout
#   semgrep-fix.sh apply <plan> <digest>   after the user approves: write that change
#   semgrep-fix.sh check <plan>            stop unless the file still holds the applied fix
#   semgrep-fix.sh revert <plan>           the same check, then put the original back
#   semgrep-fix.sh discard <plan>          drop the plan, leave the checkout alone
#
# Every fix is made on the copy, by semgrep or with the Edit tool. Apply writes
# the copy that preview showed, and refuses when the file, the branch or the
# commit is no longer the one the plan was made from.
# Run as a program, never sourced.
set -uo pipefail

PLAN_RE='^yellow-semgrep-fix\.[A-Za-z0-9]+$'
RULE_RE='^[a-zA-Z0-9._/-]+$'
TMP="${TMPDIR:-/tmp}"
TMP="${TMP%/}"

die() {
  printf '[semgrep-fix] ERROR: %s\n' "$1" >&2
  exit 1
}

root=$(git rev-parse --show-toplevel 2>/dev/null) || die 'not in a git repository'
cd "$root" || die 'cannot enter the repository root'

# Hash the exact bytes, without the line-ending and filter rules git applies.
bytes() { git hash-object --no-filters -- "$1"; }

state() {
  local head
  head=$(git rev-parse --verify --quiet HEAD) || die 'the repository has no commit yet'
  # A detached HEAD has no branch name.
  printf '%s\n%s\n' "$(git symbolic-ref --quiet HEAD || printf detached)" "$head"
}

staged_blob() { git --literal-pathspecs ls-files -s -- "$1" | awk '{ print $2 }'; }

# Remove the plan with this name. The fixed prefix keeps the target a plan folder
# whatever the argument is.
drop() {
  [[ "$1" =~ $PLAN_RE ]] || die 'invalid plan name'
  rm -rf -- "$TMP/yellow-semgrep-fix.${1#yellow-semgrep-fix.}"
}

# Sets plan, ref, head, path, base (exact bytes) and copy.
load() {
  [[ "$1" =~ $PLAN_RE ]] || die 'invalid plan name'
  plan="$TMP/$1"
  [ -d "$plan" ] && [ ! -L "$plan" ] && [ -O "$plan" ] || die 'the plan no longer exists. Start again.'
  { read -r ref && read -r head && read -r base && IFS= read -r path; } <"$plan/meta" || die 'the plan is incomplete'
  copy="$plan/b/$path"
  [ -f "$copy" ] && [ ! -L "$copy" ] || die 'the working copy of the plan is gone. Start again.'
  # The plan covers one file. Anything else in there was not asked for.
  [ "$(find "$plan/b" ! -type d | wc -l)" -eq 1 ] || die 'the plan holds more than one file. Start again.'
}

same_state() {
  local now
  now=$(state) || exit 1
  [ "$now" = "$ref"$'\n'"$head" ]
}

plan_digest() {
  local sum=(sha256sum) out
  command -v sha256sum >/dev/null 2>&1 || sum=(shasum -a 256)
  out=$({ cat -- "$plan/meta" && printf '\0' && cat -- "$plan/a/$path" && printf '\0' && cat -- "$copy"; } | "${sum[@]}") || return 1
  printf '%s\n' "${out%% *}"
}

start() {
  local path="$1" plan now base dir
  case "$path" in
    '' | /* | -* | .. | ../* | */.. | */../* | ./* | */./* | *[[:cntrl:]]*) die 'the path must be relative to the repository root, without . or .. parts' ;;
  esac
  # Only a tracked file can be put back.
  git --literal-pathspecs ls-files --error-unmatch -- "$path" >/dev/null 2>&1 || die 'git does not track this file, so a fix could not be undone. No files were changed.'
  [ -f "$path" ] && [ ! -L "$path" ] || die 'the path is not a regular file'
  { git --literal-pathspecs diff --quiet HEAD -- "$path" && git --literal-pathspecs diff --cached --quiet HEAD -- "$path"; } \
    || die 'the file has uncommitted changes. Commit or stash them first.'
  now=$(state) || exit 1
  plan=$(mktemp -d "$TMP/yellow-semgrep-fix.XXXXXX") || die 'cannot create a private folder'
  dir=$(dirname -- "$path")
  { mkdir -p -- "$plan/a/$dir" "$plan/b/$dir" && cat -- "$path" >"$plan/a/$path" && cat -- "$plan/a/$path" >"$plan/b/$path" \
    && base=$(bytes "$plan/a/$path") && printf '%s\n%s\n%s\n' "$now" "$base" "$path" >"$plan/meta"; } \
    || { drop "${plan##*/}"; die 'cannot copy the file'; }
  printf 'plan: %s\noriginal: %s\ncopy: %s\n' "${plan##*/}" "$plan/a/$path" "$plan/b/$path"
}

autofix() {
  local before after CHECK_ID="$2"
  [[ "$CHECK_ID" =~ $RULE_RE ]] || die 'invalid rule id'
  load "$1"
  command -v semgrep >/dev/null 2>&1 || die 'semgrep CLI not found'
  before=$(bytes "$copy") || die 'cannot read the working copy'
  # semgrep runs on the copy, so whatever the rule does stays out of the checkout.
  (cd "$plan/b" && semgrep scan --config "r/${CHECK_ID}" --autofix --metrics off -- "$path") >&2 \
    || die "semgrep failed. Run \`reset\` before another fix."
  after=$(bytes "$copy") || die 'cannot read the working copy'
  if [ "$before" = "$after" ]; then printf 'autofix: none\n'; else printf 'autofix: changed\n'; fi
}

reset() {
  load "$1"
  cat -- "$plan/a/$path" >|"$copy" || die 'cannot reset the working copy'
  printf 'reset: %s\n' "$path"
}

# The change as a patch. Both files are read from the plan, never the checkout.
change() {
  (cd "$plan" && GIT_CEILING_DIRECTORIES="$TMP" git --no-pager diff --no-index --no-ext-diff --no-textconv \
    --no-color "$@" --src-prefix= --dst-prefix= -- "a/$path" "b/$path")
  [ $? -le 1 ]
}

preview() {
  local digest numstat
  load "$1"
  same_state || die 'the branch or commit changed since the plan was made. Start again.'
  ! cmp -s -- "$plan/a/$path" "$copy" || die 'the fix changes nothing'
  numstat=$(change --numstat) || die 'cannot read the change'
  case "$numstat" in -*) die 'git treats this file as binary, so the change cannot be shown for approval' ;; esac
  digest=$(plan_digest) || die 'cannot compute the digest of the plan'
  change >|"$plan/fix.patch" || die 'cannot read the change'
  printf 'digest: %s\npatch: %s\nlines: %s\n' "$digest" "$plan/fix.patch" \
    "$(awk '{ n += $1 + $2 } END { print n + 0 }' <<<"$numstat")"
  # The change can hold any text, so it must not pose as output of this script.
  printf '%s\n' '--- begin fix-proposal (reference only) ---'
  LC_ALL=C sed -e 's/---\([[:space:]]*[Bb][Ee][Gg][Ii][Nn]\)/-[ESCAPED]--\1/g' \
    -e 's/---\([[:space:]]*[Ee][Nn][Dd]\)/-[ESCAPED]--\1/g' "$plan/fix.patch"
  printf '%s\n' '--- end fix-proposal ---'
}

apply() {
  load "$1"
  [[ "$2" =~ ^[0-9a-f]{64}$ ]] && [ "$(plan_digest)" = "$2" ] \
    || die 'the plan is not the one that was shown. Nothing was changed. Preview the fix again.'
  same_state || die 'the branch or commit changed since the plan was made. Nothing was changed. Start again.'
  { [ -f "$path" ] && [ ! -L "$path" ] && [ "$(bytes "$path")" = "$base" ] \
    && git --literal-pathspecs diff --quiet HEAD -- "$path" && git --literal-pathspecs diff --cached --quiet HEAD -- "$path"; } \
    || die 'the file changed since the plan was made. Nothing was changed.'
  mkdir -- "$plan/used" 2>/dev/null || die 'the plan was already used. Nothing was changed.'
  # Write into the file, so that its mode stays.
  cat -- "$copy" >|"$path" || die "the file could not be written completely. Check $path."
  cmp -s -- "$copy" "$path" || die "the file is not what was approved. Someone may have edited it at the same time. Check $path."
  printf 'applied: %s\n' "$path"
}

# Stop unless the file, the index and the branch are as apply left them.
check() {
  local staged
  load "$1"
  [ -d "$plan/used" ] || die 'the plan was not applied'
  same_state || die 'the branch or commit changed after the fix. Nothing was changed.'
  { [ -f "$path" ] && [ ! -L "$path" ] && cmp -s -- "$copy" "$path"; } \
    || die 'the file was edited after the fix. Nothing was changed.'
  staged=$(staged_blob "$path")
  [ "$staged" = "$(git rev-parse --verify --quiet "HEAD:$path")" ] || [ "$staged" = "$(git hash-object -- "$path")" ] \
    || die 'another version of the file was staged after the fix. Nothing was changed.'
}

case "${1:-}:$#" in
  start:2) start "$2" ;;
  autofix:3) autofix "$2" "$3" ;;
  reset:2) reset "$2" ;;
  preview:2) preview "$2" ;;
  apply:3) apply "$2" "$3" ;;
  check:2) check "$2" && printf 'unchanged: %s\n' "$path" ;;
  revert:2)
    check "$2"
    git --literal-pathspecs checkout -q HEAD -- "$path" || die "git could not restore $path"
    drop "$2"
    printf 'reverted: %s\n' "$path"
    ;;
  discard:2) drop "$2" ;;
  *) die 'usage: semgrep-fix.sh start <path> | autofix <plan> <rule> | reset|preview|check|revert|discard <plan> | apply <plan> <digest>' ;;
esac
