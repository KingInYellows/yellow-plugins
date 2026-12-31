#!/usr/bin/env bash
# The only writer of a fix behind /semgrep:fix.
#
#   semgrep-fix.sh stash <path>            stash the user's edits to that file, print its ID
#   semgrep-fix.sh unstash <stash>         restore exactly that entry, at most once
#   semgrep-fix.sh start <path>            copy a clean, tracked file into a private plan
#   semgrep-fix.sh autofix <plan> <rule>   run the rule's own fix on the copy
#   semgrep-fix.sh reset <plan>            take the copy back to the original
#   semgrep-fix.sh preview <plan>          print the exact change, write nothing in the checkout
#   semgrep-fix.sh apply <plan> <digest>   after the user approves: write that change
#   semgrep-fix.sh check <plan>            stop unless the file still holds the applied fix
#   semgrep-fix.sh commit <plan> <graphite|github> <finding-id> <rule> <severity> <autofix|llm> <pass|warning|no-cli|no-verdict>
#                                          the same check, then commit only that file and submit
#   semgrep-fix.sh revert <plan>           the same check, then put the original back
#   semgrep-fix.sh discard <plan>          drop the plan, leave the checkout alone
#
# Every fix is made on the copy, by semgrep or with the Edit tool. Preview freezes
# the original and the copy under shown/. The patch, the digest, the write and the
# later checks all read that snapshot, so an edit to the copy can't come between
# them. Apply refuses when the file, the branch or the commit is no longer the one
# the plan was made from.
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

# Before the cd: $0 can be relative.
lib=$(cd -- "$(dirname -- "$0")" && pwd) || die 'cannot find the plugin directory'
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

# Sets plan, ref, head, path, base (exact bytes), copy and shown.
load() {
  [[ "$1" =~ $PLAN_RE ]] || die 'invalid plan name'
  plan="$TMP/$1"
  [ -d "$plan" ] && [ ! -L "$plan" ] && [ -O "$plan" ] || die 'the plan no longer exists. Start again.'
  { read -r ref && read -r head && read -r base && IFS= read -r path; } <"$plan/meta" || die 'the plan is incomplete'
  copy="$plan/b/$path"
  shown="$plan/shown/b/$path"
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
  out=$({ cat -- "$plan/meta" && printf '\0' && cat -- "$plan/shown/a/$path" && printf '\0' && cat -- "$shown"; } | "${sum[@]}") || return 1
  printf '%s\n' "${out%% *}"
}

good_path() {
  case "$1" in
    '' | /* | -* | .. | ../* | */.. | */../* | ./* | */./* | *[[:cntrl:]]*) die 'the path must be relative to the repository root, without . or .. parts' ;;
  esac
}

# The stash list is shared by every worktree and can only be dropped by place, so
# the edits go to a private ref instead. The entry is a normal stash commit that
# holds this one file, so `git stash apply <id>` can restore it by hand too.
# Linked worktrees share this ref too, so the entry names the one it came from.
STASH_REF='refs/yellow-semgrep'

# This worktree, as a hash: Git rewrites a message that is not UTF-8, and a path
# does not have to be.
this_worktree() { git rev-parse --absolute-git-dir | git hash-object --stdin; }

forget() { git update-ref -d "$STASH_REF/$1" "$1"; }

# Usage: message ENTRY. The raw message, which `git log` would re-encode.
message() { git cat-file commit "$1" | sed '1,/^$/d'; }

# Usage: same_mount A B. The mount point is all that follows the capacity (50% or
# -), since it can contain spaces.
same_mount() {
  local at
  at=$(df -P -- "$1" | sed -n '2s/^.* [0-9]*[%-]  *\//\//p') && [ -n "$at" ] \
    && [ "$at" = "$(df -P -- "$2" | sed -n '2s/^.* [0-9]*[%-]  *\//\//p')" ]
}

# Usage: put_back ASIDE PATH. Never replaces a file that is there again, and
# never moves into a directory that took its place.
put_back() {
  [ ! -e "$2" ] && [ ! -L "$2" ] || return 1
  mv -n -- "$1" "$2"
  [ -e "$1" ] && return 1
  [ ! -d "$2" ] && return 0
  # The directory appeared after the check above.
  mv -n -- "$2/${1##*/}" "$1"
  return 1
}

# Usage: late_save ASIDE BYTES. Names the file that was moved aside if an editor
# that still had it open wrote to it afterwards.
late_save() {
  [ -e "$1" ] && [ "$(bytes "$1")" != "$2" ] || return 0
  printf 'the file was saved again while the edits were set aside. That version is in %s' "$1"
}

# Usage: missing ENTRY PATH. How the file differs from the version with the edits.
missing() { git --literal-pathspecs diff --binary --no-ext-diff --no-textconv "$1" -- "$2"; }

# Usage: undo_stash ENTRY ASIDE PATH STAGED. For a stash that could not be
# finished. STAGED is the index entry (MODE,BLOB) if the edits were staged.
undo_stash() {
  local index=''
  if [ -n "$4" ] && git --literal-pathspecs diff --cached --quiet "$1^1" -- "$3"; then
    git update-index --cacheinfo "$4,$3" >&2 || index=' They may no longer be staged.'
  fi
  if [ -e "$2" ] && ! put_back "$2" "$3"; then
    printf '[semgrep-fix] ERROR: %s is there again, so it was left as it is. The edits that were set aside are kept: `git show %s:%s` shows the file with them.%s The file they came from is %s\n' "$3" "$1" "$3" "$index" "$2" >&2
    return
  fi
  forget "$1"
  if [ -n "$index" ]; then
    printf '[semgrep-fix] ERROR: the file could not be cleaned. Its edits are all there.%s Nothing was stashed.\n' "$index" >&2
  else
    printf '[semgrep-fix] ERROR: the file could not be cleaned. It was left as it is. Nothing was stashed.\n' >&2
  fi
}

stash() {
  local path="$1" head dir tree index entry worktree aside before staged=''
  good_path "$path"
  git --literal-pathspecs ls-files --error-unmatch -- "$path" >/dev/null 2>&1 || die 'git does not track this file. Nothing was stashed.'
  [ -f "$path" ] && [ ! -L "$path" ] || die 'the path is not a regular file. Nothing was stashed.'
  worktree=$(git rev-parse --absolute-git-dir) || die 'cannot find the git directory'
  head=$(git rev-parse --verify --quiet HEAD) && git cat-file -e "$head:$path" 2>/dev/null \
    || die 'the file was never committed. Commit it first. Nothing was stashed.'
  # The entry holds one version, so a second one must not get lost.
  git --literal-pathspecs diff --cached --quiet HEAD -- "$path" || git --literal-pathspecs diff --quiet -- "$path" \
    || die 'the staged version of the file differs from the file itself. Stage or unstage all of it first. Nothing was stashed.'
  before=$(bytes "$path") || die 'cannot read the file. Nothing was stashed.'
  dir=$(mktemp -d "$TMP/yellow-semgrep-stash.XXXXXX") || die 'cannot create a private folder'
  tree=$(export GIT_INDEX_FILE="$dir/index" && git read-tree "$head" && git update-index --add --remove -- "$path" && git write-tree) || tree=''
  rm -rf -- "$dir"
  [ -n "$tree" ] || die 'git could not read the edits. Nothing was stashed.'
  [ "$tree" != "$(git rev-parse "$head^{tree}")" ] || die 'the file has no changes to stash'
  # `git stash apply` expects a second parent, for the index.
  # The random folder name makes the ID unique, also within one second.
  { index=$(git commit-tree "$head^{tree}" -p "$head" -m "index of $path") \
    && entry=$(git commit-tree "$tree" -p "$head" -p "$index" -m "yellow-semgrep-fix: $path" -m "$(this_worktree)"$'\n'"$before"$'\n'"${dir##*/}") \
    && git update-ref "$STASH_REF/$entry" "$entry" ''; } || die 'git could not save the edits. Nothing was stashed.'
  # Someone may have saved the file again in the meantime. Move it aside before
  # the last look, so that a save can't come between the look and the cleaning.
  # It is never deleted, because an editor can still have it open.
  aside="$worktree/yellow-semgrep/$entry"
  # A move to another filesystem is a copy, and an editor that has the file open
  # would go on writing to the deleted one. A hard link shows that it is the same.
  # Not every filesystem has hard links, so the mount point counts too.
  mkdir -p -- "${aside%/*}" \
    && { { ln -- "$path" "$aside" 2>/dev/null && rm -f -- "$aside"; } || same_mount "$path" "${aside%/*}"; } || {
    forget "$entry"
    die 'the git directory is on another filesystem than the file, so the edits can not be set aside safely. Commit them first. Nothing was stashed.'
  }
  git --literal-pathspecs diff --cached --quiet "$head" -- "$path" \
    || staged=$(git --literal-pathspecs ls-files -s -- "$path" | awk '{ print $1 "," $2 }')
  trap 'undo_stash "$entry" "$aside" "$path" "$staged"; exit 1' HUP INT TERM
  git --literal-pathspecs diff --quiet "$entry" -- "$path" \
    && { git --literal-pathspecs diff --cached --quiet "$entry" -- "$path" || git --literal-pathspecs diff --cached --quiet "$head" -- "$path"; } \
    && mv -- "$path" "$aside" || {
    forget "$entry"
    die 'the file changed while it was being saved, or could not be moved. It was left as it is. Nothing was stashed.'
  }
  if [ "$(bytes "$aside")" != "$before" ]; then
    forget "$entry"
    put_back "$aside" "$path" || die "the file was saved twice while it was being stashed. The earlier version is in $aside. Nothing was stashed."
    die 'the file changed while it was being saved. It was left as it is. Nothing was stashed.'
  fi
  # Without -f, checkout-index never replaces a file that is there again.
  { { git --literal-pathspecs diff --cached --quiet "$head" -- "$path" || git --literal-pathspecs reset -q "$head" -- "$path"; } \
    && git checkout-index -u -- "$path"; } >&2 || {
    undo_stash "$entry" "$aside" "$path" "$staged"
    exit 1
  }
  trap - HUP INT TERM
  printf 'stash: %s\n' "$entry"
}

unstash() {
  local entry="$1" path tree ours worktree aside before late gap
  [[ "$entry" =~ ^([0-9a-f]{40}|[0-9a-f]{64})$ ]] || die 'invalid stash id'
  git rev-parse --verify --quiet "$STASH_REF/$entry" >/dev/null || {
    printf 'restored: no, nothing is saved under this ID. If the edits are missing, try `git stash apply %s`.\n' "$entry"
    return 0
  }
  worktree=$(git rev-parse --absolute-git-dir) && [ "$(message "$entry" | sed -n 3p)" = "$(this_worktree)" ] \
    || die "these edits were saved in another worktree. They are kept. Run this there, or \`git stash apply $entry\` to restore them here."
  # The entry changes one file. -z gives its name as it is.
  path=$(git diff-tree -r --name-only -z "$entry^1" "$entry" | tr -d '\0') && [ -n "$path" ] || die 'cannot read the entry. The edits are kept.'
  before=$(message "$entry" | sed -n 4p)
  aside="$worktree/yellow-semgrep/$entry"
  late=$(late_save "$aside" "$before")
  # Git would follow a rename and restore the edits into the other file.
  git --literal-pathspecs ls-files --error-unmatch -- "$path" >/dev/null 2>&1 \
    || die "git no longer tracks $path. The edits are kept. \`git stash apply $entry\` restores them, into the new file if it was renamed.${late:+ Also, $late.}"
  # Edits that overlap the fix would leave conflict markers and an unmerged
  # index, which also stops the next commit. Try the same merge without writing
  # it: Git merges into the staged version. With no change since the stash there
  # is nothing to overlap.
  git --literal-pathspecs diff --cached --quiet "$entry^1" -- "$path" || {
    tree=$(git write-tree) && ours=$(git commit-tree "$tree" -p "$entry^1" -m "index before unstash") \
      || die 'cannot read the staged version. The edits are kept.'
    git merge-tree --write-tree "$ours" "$entry" >/dev/null 2>&1
    case $? in
      0) ;;
      1) die "the stashed edits overlap the current version of $path. The file was left as it is and the edits are kept. \`git stash apply $entry\` merges them and marks the conflicts.${late:+ Also, $late.}" ;;
      *) die "Git could not check whether the stashed edits overlap the current version of $path (this needs Git 2.38). The file was left as it is and the edits are kept. \`git stash apply $entry\` restores them, and marks any conflicts.${late:+ Also, $late.}" ;;
    esac
  }
  gap=$(missing "$entry" "$path" | git hash-object --stdin)
  git stash apply -q "$entry" >&2 \
    || die "the stashed edits did not apply cleanly. They are kept. Check \`git status\`. Once the file is clean, \`git stash apply $entry\` tries again.${late:+ Also, $late.}"
  # Outside the sparse checkout, Git can report success and remove the file.
  [ -f "$path" ] || die "Git removed $path, which is outside your sparse checkout, instead of restoring the edits. They are kept. Add its folder with \`git sparse-checkout add\`, restore the committed file, then run \`git stash apply $entry\`.${late:+ Also, $late.}"
  # A merge driver can report success and drop the edits.
  if [ -n "$(missing "$entry" "$path" | head -c 1)" ] && [ "$(missing "$entry" "$path" | git hash-object --stdin)" = "$gap" ]; then
    die "restoring the edits changed nothing in $path. Either it already has them, or a merge driver dropped them. They are kept. \`git show $entry:$path\` shows the file with the edits.${late:+ Also, $late.}"
  fi
  printf 'restored: yes\n'
  forget "$entry" >&2 \
    || printf 'kept: the edits are restored, but %s/%s could not be deleted\n' "$STASH_REF" "$entry"
  late=$(late_save "$aside" "$before")
  [ -z "$late" ] || printf 'kept: %s\n' "$late"
}

start() {
  local path="$1" plan now base dir
  good_path "$path"
  # Only a tracked file can be put back.
  git --literal-pathspecs ls-files --error-unmatch -- "$path" >/dev/null 2>&1 || die 'git does not track this file, so a fix could not be undone. No files were changed.'
  [ -f "$path" ] && [ ! -L "$path" ] || die 'the path is not a regular file'
  { git --literal-pathspecs diff --quiet HEAD -- "$path" && git --literal-pathspecs diff --cached --quiet HEAD -- "$path"; } \
    || die 'the file has uncommitted changes. Stash them with `stash`, or stop.'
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

# The change as a patch, read from the snapshot, never from the checkout.
change() {
  (cd "$plan/shown" && GIT_CEILING_DIRECTORIES="$TMP" git --no-pager diff --no-index --no-ext-diff --no-textconv \
    --no-color "$@" --src-prefix= --dst-prefix= -- "a/$path" "b/$path")
  [ $? -le 1 ]
}

preview() {
  local digest numstat dir
  load "$1"
  same_state || die 'the branch or commit changed since the plan was made. Start again.'
  # A later preview must not replace what an applied fix is checked against.
  [ ! -e "$plan/used" ] || die 'the plan was already used. Start again.'
  dir=$(dirname -- "$path")
  { rm -rf -- "$plan/shown" && mkdir -p -- "$plan/shown/a/$dir" "$plan/shown/b/$dir" \
    && cat -- "$plan/a/$path" >"$plan/shown/a/$path" && cat -- "$copy" >"$shown"; } || die 'cannot copy the change'
  ! cmp -s -- "$plan/shown/a/$path" "$shown" || die 'the fix changes nothing'
  numstat=$(change --numstat) || die 'cannot read the change'
  case "$numstat" in -*) die 'git treats this file as binary, so the change cannot be shown for approval' ;; esac
  digest=$(plan_digest) || die 'cannot compute the digest of the plan'
  change >|"$plan/fix.patch" || die 'cannot read the change'
  printf 'branch: %s\ndigest: %s\npatch: %s\nlines: %s\n' "${ref#refs/heads/}" "$digest" "$plan/fix.patch" \
    "$(awk '{ n += $1 + $2 } END { print n + 0 }' <<<"$numstat")"
  # The change can hold any text, so it must not pose as output of this script.
  printf '%s\n' '--- begin fix-proposal (reference only) ---'
  LC_ALL=C sed -e 's/---\([[:space:]]*[Bb][Ee][Gg][Ii][Nn]\)/-[ESCAPED]--\1/g' \
    -e 's/---\([[:space:]]*[Ee][Nn][Dd]\)/-[ESCAPED]--\1/g' "$plan/fix.patch"
  printf '%s\n' '--- end fix-proposal ---'
}

apply() {
  load "$1"
  [[ "$2" =~ ^[0-9a-f]{64}$ ]] && [ -f "$shown" ] && [ "$(plan_digest)" = "$2" ] && cmp -s -- "$copy" "$shown" \
    || die 'the plan is not the one that was shown. Nothing was changed. Preview the fix again.'
  same_state || die 'the branch or commit changed since the plan was made. Nothing was changed. Start again.'
  { [ -f "$path" ] && [ ! -L "$path" ] && [ "$(bytes "$path")" = "$base" ] \
    && git --literal-pathspecs diff --quiet HEAD -- "$path" && git --literal-pathspecs diff --cached --quiet HEAD -- "$path"; } \
    || die 'the file changed since the plan was made. Nothing was changed.'
  mkdir -- "$plan/used" 2>/dev/null || die 'the plan was already used. Nothing was changed.'
  # Write into the file, so that its mode stays.
  cat -- "$shown" >|"$path" || die "the file could not be written completely. Check $path."
  cmp -s -- "$shown" "$path" || die "the file is not what was approved. Someone may have edited it at the same time. Check $path."
  printf 'applied: %s\n' "$path"
}

# Stop unless the file, the index and the branch are as apply left them.
check() {
  local staged
  load "$1"
  [ -d "$plan/used" ] || die 'the plan was not applied'
  same_state || die 'the branch or commit changed after the fix. Nothing was changed.'
  { [ -f "$path" ] && [ ! -L "$path" ] && cmp -s -- "$shown" "$path"; } \
    || die 'the file was edited after the fix. Nothing was changed.'
  staged=$(staged_blob "$path")
  [ "$staged" = "$(git rev-parse --verify --quiet "HEAD:$path")" ] || [ "$staged" = "$(git hash-object -- "$path")" ] \
    || die 'another version of the file was staged after the fix. Nothing was changed.'
}

# The tree that a commit of only this file gives, built in an index of its own.
only_this_file() {
  local index="$plan/index"
  rm -f -- "$index"
  GIT_INDEX_FILE="$index" git read-tree HEAD && GIT_INDEX_FILE="$index" git --literal-pathspecs add -- "$path" \
    && GIT_INDEX_FILE="$index" git write-tree
}

commit() {
  local provider="$2" id="$3" CHECK_ID="$4" severity="$5" type="$6" verified others tree status=0 submit
  case "$provider" in graphite | github) ;; *) die 'the provider must be graphite or github' ;; esac
  [[ "$id" =~ ^[0-9]+$ ]] || die 'invalid finding id'
  [[ "$CHECK_ID" =~ $RULE_RE ]] || die 'invalid rule id'
  [[ "$severity" =~ ^[A-Za-z]+$ ]] || die 'invalid severity'
  case "$type" in autofix | llm) ;; *) die 'the fix type must be autofix or llm' ;; esac
  case "$7" in
    pass) verified=pass ;;
    warning) verified='warning (findings at modified lines, not proven regression)' ;;
    no-cli) verified='unverified (semgrep CLI unavailable)' ;;
    no-verdict) verified='unverified (no verifier result)' ;;
    *) die 'the verification must be pass, warning, no-cli or no-verdict' ;;
  esac
  check "$1"
  if [ "$provider" = graphite ]; then
    # gt commits the whole index and takes no path.
    others=$(git diff --cached --name-only --no-renames -z HEAD | while IFS= read -r -d '' f; do [ "$f" = "$path" ] || printf 'x'; done)
    [ -z "$others" ] || die 'other files are staged, and gt would commit them too. Nothing was committed. Unstage them, then commit the fix again.'
  fi
  tree=$(only_this_file) && [ -n "$tree" ] || die 'cannot read the change to commit. Nothing was committed.'
  printf 'fix(security): resolve %s in %s\n\nFinding-ID: %s\nRule: %s\nSeverity: %s\nFix-Type: %s\nVerified: %s\n' \
    "$CHECK_ID" "$path" "$id" "$CHECK_ID" "$severity" "$type" "$verified" >|"$plan/message" || die 'cannot write the commit message. Nothing was committed.'
  if [ "$provider" = graphite ]; then
    # `--commit` adds a commit. Without it, gt amends the user's last one.
    git --literal-pathspecs add -- "$path" && gt modify --commit --no-interactive -m "$(cat -- "$plan/message")" >&2 || status=$?
  else
    # With a path, git leaves everything else that is staged out of the commit.
    git --literal-pathspecs commit -q -F "$plan/message" -- "$path" >&2 || status=$?
  fi
  [ "$(git rev-parse HEAD)" != "$head" ] || die "the commit failed (status $status). The fix is still in $path, not committed. See the output above."
  printf 'committed: %s\n' "$(git rev-parse --short HEAD)"
  # A commit hook can change files and still succeed. Submit only what was shown.
  if [ "$(git rev-parse 'HEAD^{tree}')" != "$tree" ] || [ "$(git rev-parse 'HEAD^')" != "$head" ]; then
    die "the commit is not the change that was approved, for example because a commit hook edited it. It was not submitted. Review it with \`git diff $tree HEAD\`, then submit it, or undo it with \`git reset --keep $head\`."
  fi
  if [ "$provider" = graphite ]; then
    gt submit --no-interactive >&2 || die 'gt submit failed. The commit exists locally. Retry the submit.'
  else
    submit=$(node "$lib/run-github-stack-runtime.js" submit)
    [ "$(printf '%s' "$submit" | jq -r '.status')" = SUCCESS ] \
      || die "submit did not succeed. The commit exists locally. Recovery: $(printf '%s' "$submit" | jq -r '.recoveryAction')"
  fi
  printf 'submitted: yes\n'
}

case "${1:-}:$#" in
  stash:2) stash "$2" ;;
  unstash:2) unstash "$2" ;;
  start:2) start "$2" ;;
  autofix:3) autofix "$2" "$3" ;;
  reset:2) reset "$2" ;;
  preview:2) preview "$2" ;;
  apply:3) apply "$2" "$3" ;;
  check:2) check "$2" && printf 'unchanged: %s\n' "$path" ;;
  commit:8) shift && commit "$@" ;;
  revert:2)
    check "$2"
    git --literal-pathspecs checkout -q HEAD -- "$path" || die "git could not restore $path"
    drop "$2"
    printf 'reverted: %s\n' "$path"
    ;;
  discard:2) drop "$2" ;;
  *) die 'usage: semgrep-fix.sh stash|start <path> | unstash <stash> | autofix <plan> <rule> | reset|preview|check|revert|discard <plan> | apply <plan> <digest> | commit <plan> <provider> <finding-id> <rule> <severity> <fix-type> <verification>' ;;
esac
