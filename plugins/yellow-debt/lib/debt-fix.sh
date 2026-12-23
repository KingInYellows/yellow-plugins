#!/usr/bin/env bash
# The only writer behind /debt:fix once the fixer agent has finished.
#
#   debt-fix.sh check                        stop unless a fix could be committed here
#   debt-fix.sh preview <todo-id> <agent-id> print the exact fix, write nothing in the checkout
#   debt-fix.sh apply <todo-id> <plan> <digest> <graphite|github>
#                                            after the user approves: apply, commit, submit
#   debt-fix.sh discard <todo-id> [<agent-id>] [<plan>]
#                                            drop the fix and set the todo back to ready
#
# The agent edits its own git worktree and cannot reach the user, so its report
# is never an approval. Preview reads the change from that worktree, not from the
# report, and stores it as a private plan. Apply takes only the plan: later edits
# in the worktree have no effect, and it refuses when the checkout has moved on.
# Run as a program, never sourced.
set -uo pipefail

PLAN_RE='^yellow-debt-fix\.[A-Za-z0-9]+$'
AGENT_RE='^[a-z0-9]{6,64}$'
TMP="${TMPDIR:-/tmp}"
TMP="${TMP%/}"

die() {
  printf '[debt-fix] ERROR: %s\n' "$1" >&2
  exit 1
}

usage() {
  die 'usage: debt-fix.sh check | preview <todo-id> <agent-id> | apply <todo-id> <plan> <digest> <graphite|github> | discard <todo-id> [<agent-id>] [<plan>]'
}

# The host fills in ${CLAUDE_PLUGIN_ROOT} in a command's text but may not export it.
CLAUDE_PLUGIN_ROOT=$(cd "$(dirname "$0")/.." && pwd) || die 'cannot find the plugin directory'
export CLAUDE_PLUGIN_ROOT
# shellcheck source=./validate.sh
. "$CLAUDE_PLUGIN_ROOT/lib/validate.sh" || die 'cannot load lib/validate.sh'
root=$(git rev-parse --show-toplevel 2>/dev/null) || die 'not in a git repository'
cd "$root" || die 'cannot enter the repository root'

# Todo files, audit output and agent worktrees are not part of a fix.
# Prints each change that would get in the way of one, as git status shows it.
tree_changes() {
  local line status name
  status=$(git status --porcelain --untracked-files=all) || return 1
  while IFS= read -r line; do
    [ -n "$line" ] || continue
    name="${line:3}"
    name="${name#\"}"
    case "$line" in
      # An already staged file would end up in the fix's commit.
      [!\ ?]*) printf '%s\n' "$line"; continue ;;
    esac
    case "$name" in
      .debt/* | todos/debt/* | .claude/worktrees/*) ;;
      *) printf '%s\n' "$line" ;;
    esac
  done <<<"$status"
}

check_checkout() {
  local branch trunk changes
  command -v yq >/dev/null 2>&1 || die 'yq is not installed'
  changes=$(tree_changes) || die 'cannot read the state of the checkout'
  if [ -n "$changes" ]; then
    printf '[debt-fix] Changed files in the checkout (reference only):\n%s\n' "$changes" >&2
    # It was clean when `check` ran, before the fixer started.
    [ "${1:-}" != after-fix ] \
      || die 'the checkout was clean before the fixer ran and now has the changes above. The fixer may have made them, or someone edited the files meanwhile. Review them before you keep, commit or drop them.'
    die 'the checkout has uncommitted changes (.debt/ and unstaged todos/debt/ are ignored). Commit or stash them first.'
  fi
  branch=$(git symbolic-ref --quiet --short HEAD) || die 'HEAD is detached. Switch to the branch that should get the fix.'
  trunk=$(git symbolic-ref --quiet --short refs/remotes/origin/HEAD) || trunk=''
  # Without origin/HEAD, the usual names stand in for the default branch.
  [ -n "$trunk" ] || case "$branch" in main | master) trunk="$branch" ;; esac
  [ "$branch" != "${trunk#origin/}" ] || die "$branch is the default branch. Switch to the branch that should get the fix."
}

# Print the path of the worktree the host made for this agent. Only a worktree
# git has registered counts, so a path named in a report is never used.
agent_worktree() {
  local line
  [[ "$1" =~ $AGENT_RE ]] || die 'invalid agent id'
  while IFS= read -r line; do
    case "$line" in
      "worktree "*"/.claude/worktrees/agent-$1")
        printf '%s\n' "${line#worktree }"
        return 0
        ;;
    esac
  done < <(git worktree list --porcelain)
  return 1
}

plan_dir() {
  [[ "$1" =~ $PLAN_RE ]] || die 'invalid plan name'
  [ -d "$TMP/$1" ] && [ ! -L "$TMP/$1" ] && [ -O "$TMP/$1" ] || return 1
  printf '%s\n' "$TMP/$1"
}

# One digest over the todo, branch, commit, file list and patch.
plan_digest() {
  local sum=(sha256sum) out
  command -v sha256sum >/dev/null 2>&1 || sum=(shasum -a 256)
  out=$({ cat -- "$1/meta" && printf '\0' && cat -- "$1/files" && printf '\0' && cat -- "$1/fix.patch"; } | "${sum[@]}") || return 1
  printf '%s\n' "${out%% *}"
}

remove_worktree() {
  local wt
  wt=$(agent_worktree "$1") || return 0
  git worktree unlock "$wt" 2>/dev/null
  git worktree remove --force "$wt" || {
    printf '[debt-fix] Warning: could not remove the worktree %s\n' "$wt" >&2
    return 0
  }
  git branch -q -D "worktree-agent-$1" 2>/dev/null
  return 0
}

# Read NUL-separated names from FILE and stop at one that a fix must not touch.
# Leaves the names, indented, in $checked_files. Usage: check_names FILE ALLOWED
check_names() {
  local name loc ok
  checked_files=''
  while IFS= read -r -d '' name; do
    case "$name" in
      *[[:cntrl:]]*) die 'a changed file has a control character in its name' ;;
      .env* | *.env | *.env.* | */.env* | *.pem | *.key | *credential* | *secret*)
        die "refusing to change a credential-like file: $name" ;;
    esac
    ok=''
    while IFS= read -r loc; do
      # Drop only a line suffix, so that a colon in a path survives.
      [[ "$loc" =~ ^(.*):[0-9]+(-[0-9]+)?$ ]] && loc="${BASH_REMATCH[1]}"
      [ "$name" != "$loc" ] || ok=1
    done <<<"$2"
    [ -n "$ok" ] || die "the agent changed a file outside affected_files: $name"
    checked_files="$checked_files  $name"$'\n'
  done <"$1"
}

# A binary patch can't be read, and .gitattributes can turn any text file into one.
check_text_patch() {
  local numstat
  # Read the whole list first: grep -q in a pipe can stop git early, which pipefail reports as a failure.
  numstat=$(git apply --numstat "$1") || die 'cannot read the patch'
  ! grep -q '^-' <<<"$numstat" \
    || die 'the fix changes a file that git treats as binary, so it cannot be shown for approval'
}

preview() {
  local id="$1" agent="$2" todo wt plan allowed digest branch checked_files
  check_checkout after-fix
  branch=$(git symbolic-ref --quiet --short HEAD) || die 'HEAD is detached'
  todo=$(debt_resolve_todo "$id" in-progress) || exit 1
  wt=$(agent_worktree "$agent") || die 'the agent left no worktree, so it changed nothing'
  allowed=$(extract_frontmatter "$todo" | yq -r '.affected_files[]') || die "cannot read affected_files from $todo"
  [ -n "$allowed" ] || die "no affected_files in $todo"

  plan=$(mktemp -d "$TMP/yellow-debt-fix.XXXXXX") || die 'cannot create a private folder'
  # shellcheck disable=SC2064  # expand now: remove this plan unless it is complete
  trap "rm -rf -- '$plan'" EXIT
  # `add` stores the content of every changed file in the repository, so check
  # the names first. A private index sees new files too, without touching the
  # worktree's own.
  { GIT_INDEX_FILE="$plan/index" git -C "$wt" read-tree HEAD \
    && GIT_INDEX_FILE="$plan/index" git -C "$wt" diff --name-only --no-renames -z HEAD >"$plan/files" \
    && GIT_INDEX_FILE="$plan/index" git -C "$wt" ls-files --others --exclude-standard -z >>"$plan/files"; } \
    || die "cannot read the agent's changes"
  check_names "$plan/files" "$allowed"
  GIT_INDEX_FILE="$plan/index" git -C "$wt" add -A \
    && GIT_INDEX_FILE="$plan/index" git -C "$wt" diff --cached --name-only --no-renames -z HEAD >"$plan/files" \
    && GIT_INDEX_FILE="$plan/index" git -C "$wt" diff --cached --no-renames --no-ext-diff --no-textconv \
      --no-color --binary --src-prefix=a/ --dst-prefix=b/ HEAD >"$plan/fix.patch" \
    || die "cannot read the agent's changes"
  rm -f -- "$plan/index"
  [ -s "$plan/files" ] || die 'the agent changed nothing'

  check_names "$plan/files" "$allowed"
  check_text_patch "$plan/fix.patch"

  # The host may base the worktree on the default branch, not on this one.
  git apply --check --index --whitespace=nowarn "$plan/fix.patch" 2>/dev/null \
    || die 'the fix does not apply to this branch, because its files differ from the version the agent worked on. Set worktree.baseRef to "head" in the Claude Code settings and try again.'
  # The patch can still fit a file that differs elsewhere. Show and keep the
  # change as it lands on this branch, not as the agent's version had it.
  GIT_INDEX_FILE="$plan/index" git read-tree HEAD \
    && GIT_INDEX_FILE="$plan/index" git apply --cached --whitespace=nowarn "$plan/fix.patch" \
    && GIT_INDEX_FILE="$plan/index" git diff --cached --no-renames --no-ext-diff --no-textconv \
      --no-color --binary --src-prefix=a/ --dst-prefix=b/ HEAD >"$plan/target.patch" \
    && mv -- "$plan/target.patch" "$plan/fix.patch" \
    || die 'cannot build the change for this branch'
  rm -f -- "$plan/index"
  # The same file can have other attributes on this branch.
  check_text_patch "$plan/fix.patch"

  { git symbolic-ref HEAD && git rev-parse HEAD && printf '%s\n%s\n' "$((10#$id))" "$agent"; } >"$plan/meta" \
    || die 'cannot save the plan'
  digest=$(plan_digest "$plan") && [ -n "$digest" ] || die 'cannot compute the digest of the plan'
  trap - EXIT
  printf 'branch: %s\nplan: %s\ndigest: %s\npatch: %s\nlines: %s\n' "$branch" "${plan##*/}" "$digest" "$plan/fix.patch" \
    "$(git apply --numstat "$plan/fix.patch" | awk '{ n += $1 + $2 } END { print n + 0 }')"
  # The agent wrote this text, so it must not pose as output of this script. The
  # mark goes after the first dash, so a deleted "-- end" line keeps all of them.
  printf '%s\n' '--- begin debt-fix-patch (reference only) ---'
  { printf 'files:\n%s\n' "$checked_files" && cat -- "$plan/fix.patch"; } \
    | LC_ALL=C sed -e 's/---\([[:space:]]*[Bb][Ee][Gg][Ii][Nn]\)/-[ESCAPED]--\1/g' -e 's/---\([[:space:]]*[Ee][Nn][Dd]\)/-[ESCAPED]--\1/g'
  printf '%s\n' '--- end debt-fix-patch ---'
}

# The approved change was applied but not committed: take it back out and stop.
undo_fix() {
  git apply -R --index --whitespace=nowarn "$1/fix.patch" 2>/dev/null \
    || die "the commit failed and the fix could not be taken back out. Check: $2"
  die 'the commit failed, so the fix was taken back out. See the output above.'
}

apply() {
  local id="$1" name="$2" digest="$3" provider="$4" todo plan ref head plan_id agent title category severity files=() file submit tree
  case "$provider" in graphite | github) ;; *) usage ;; esac
  plan=$(plan_dir "$name") || die 'the plan no longer exists. Nothing was changed. Preview the fix again.'
  # The plan is a file, so check that it is still the one that preview printed.
  [[ "$digest" =~ ^[0-9a-f]{64}$ ]] && [ "$(plan_digest "$plan")" = "$digest" ] \
    || die 'the plan is not the one that was shown. Nothing was changed. Preview the fix again.'
  { read -r ref && read -r head && read -r plan_id && read -r agent; } <"$plan/meta" || die 'the plan is incomplete'
  [[ "$id" =~ ^[0-9]{1,6}$ ]] && [ "$((10#$id))" = "$plan_id" ] || die 'the plan belongs to another todo'
  todo=$(debt_resolve_todo "$id" in-progress) || exit 1
  check_checkout
  [ "$(git symbolic-ref HEAD)" = "$ref" ] && [ "$(git rev-parse HEAD)" = "$head" ] \
    || die 'the branch changed since the preview. Nothing was changed. Preview the fix again.'
  mkdir -- "$plan/used" 2>/dev/null || die 'the plan was already used. Nothing was changed.'

  while IFS= read -r -d '' file; do files+=("$file"); done <"$plan/files"
  title=$(extract_frontmatter "$todo" | yq -r '.title // "Untitled"')
  category=$(extract_frontmatter "$todo" | yq -r '.category')
  severity=$(extract_frontmatter "$todo" | yq -r '.severity')
  title=$(printf '%s' "$title" | LC_ALL=C tr -cd '[:alnum:][:space:]_.-' | tr '\n' ' ' | cut -c1-72)
  printf 'fix: resolve %s\n\nResolves todo: %s\nCategory: %s\nSeverity: %s\n' \
    "$title" "$todo" "$category" "$severity" >"$plan/message"

  git apply --index --whitespace=nowarn "$plan/fix.patch" || die 'the fix no longer applies. Nothing was changed.'
  tree=$(git write-tree) || undo_fix "$plan" "${files[*]}"
  # `--commit` adds a commit. Without it, gt amends the user's last one.
  if [ "$provider" = graphite ]; then
    gt modify --commit --no-interactive -m "$(cat -- "$plan/message")" >&2
  else
    git commit -q -F "$plan/message" >&2
  fi
  if [ "$(git rev-parse HEAD)" = "$head" ]; then
    # A failed commit, for example a hook. Take the fix back out.
    undo_fix "$plan" "${files[*]}"
  fi
  printf 'committed: %s\n' "$(git rev-parse --short HEAD)"
  remove_worktree "$agent"
  # A commit hook can change files and still succeed. Submit only what was shown.
  if [ "$(git rev-parse 'HEAD^{tree}')" != "$tree" ] || [ "$(git rev-parse 'HEAD^')" != "$head" ]; then
    git --no-pager diff --no-ext-diff --stat "$tree" HEAD >&2
    die "the commit is not the change that was approved, for example because a commit hook edited it. It was not submitted and the todo is still in-progress. Review it with \`git diff $tree HEAD\`, then submit it, or undo it with \`git reset --keep $head\`."
  fi

  if [ "$provider" = graphite ]; then
    gt submit --no-interactive >&2 || die 'gt submit failed. The commit exists locally and the todo is still in-progress. Retry the submit.'
  else
    submit=$(node "$CLAUDE_PLUGIN_ROOT/lib/run-github-stack-runtime.js" submit)
    [ "$(printf '%s' "$submit" | jq -r '.status')" = SUCCESS ] \
      || die "submit did not succeed. The commit exists locally and the todo is still in-progress. Recovery: $(printf '%s' "$submit" | jq -r '.recoveryAction')"
  fi
  printf 'submitted: yes\n'
  transition_todo_state "$todo" complete || die 'the fix was submitted, but the todo is still in-progress. Close it by hand and do not apply the fix again.'
  printf 'todo: complete\n'
  rm -rf -- "$plan"
}

discard() {
  local id="$1" todo agent='' plan='' arg
  shift
  for arg in "$@"; do
    if [[ "$arg" =~ $PLAN_RE ]]; then
      plan="$arg"
    elif [[ "$arg" =~ $AGENT_RE ]]; then
      agent="$arg"
    else
      die 'invalid agent id or plan name'
    fi
  done
  [[ "$id" =~ ^[0-9]{1,6}$ ]] || die 'invalid todo id'
  # The worktree and the plan go even when the todo was closed meanwhile.
  [ -z "$agent" ] || remove_worktree "$agent"
  if [ -n "$plan" ] && plan=$(plan_dir "$plan"); then rm -rf -- "$plan"; fi
  todo=$(debt_resolve_todo "$id" in-progress) \
    || die 'the fix was dropped. The todo is no longer in-progress, so it was left as it is.'
  transition_todo_state "$todo" ready
}

case "${1:-}:$#" in
  check:1) check_checkout ;;
  preview:3) preview "$2" "$3" ;;
  apply:5) apply "$2" "$3" "$4" "$5" ;;
  discard:2 | discard:3 | discard:4) shift && discard "$@" ;;
  *) usage ;;
esac
