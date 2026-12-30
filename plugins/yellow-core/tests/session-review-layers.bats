#!/usr/bin/env bats
# lib/session-review-layers.js decides what /flow:review may read and which
# branch it may change next. Two stacked branches hold the same path with
# different bytes, so a fix on the wrong branch is visible.

setup() {
  PLUGIN="$(cd "$(dirname "$BATS_TEST_FILENAME")/.." && pwd)"
  HELPER="$PLUGIN/lib/session-review-layers.js"
  REVIEW="$PLUGIN/commands/flow/review.md"
  WORK="$(cd "$(mktemp -d)" && pwd -P)"
  export HOME="$WORK/home" GIT_CONFIG_GLOBAL="$WORK/gitconfig" PATH="$WORK/bin:$PATH" PRS="$WORK/prs"
  mkdir -p "$HOME" "$WORK/bin" "$PRS"
  git config --global user.name t
  git config --global user.email t@example.com
  git config --global init.defaultBranch main
  # `gh pr view <number|branch>` answers from $PRS; anything else is recorded.
  cat >"$WORK/bin/gh" <<'GH'
#!/bin/sh
if [ "$1 $2 $5" = "pr list --base" ] || [ "$1 $2 $5" = "pr list --head" ]; then
  exec jq -s --arg k "${5#--}RefName" --arg v "$6" 'map(select(.state == "OPEN" and .[$k] == $v) | {headRefName})' "$PRS"/[0-9]*
fi
[ "$1 $2" = "pr view" ] || { echo "gh $*" >>"$PRS/other"; exit 1; }
f="$PRS/$(printf %s "$3" | tr / _)"
[ -f "$f" ] || { echo 'no pull requests found for branch' >&2; exit 1; }
cat "$f"
GH
  chmod +x "$WORK/bin/gh"
  # The provider's own stack: `<branch> <parent>` lines, whatever git says.
  printf 'feat/a main\nfeat/b feat/a\nfix/c main\n' >"$WORK/stack"
  cat >"$WORK/bin/gt" <<'GT'
#!/bin/sh
[ "$1" = state ] || exit 1
jq -Rn '[inputs | split(" ") | {(.[0]): {trunk: false, parents: [{ref: .[1]}]}}] | add + {main: {trunk: true}}' "$PRS/../stack"
GT
  chmod +x "$WORK/bin/gt"
  git init -q --bare "$WORK/acme/app.git"
  git init -q "$WORK/repo"
  cd "$WORK/repo"
  git remote add origin "$WORK/acme/app.git"
  commit main 'base' ''
  commit feat/a 'from a' main
  commit feat/b 'from b' feat/a
  git push -q origin main
  pr 1 feat/a main
  pr 2 feat/b feat/a
  git checkout -q main
}

teardown() {
  cd /
  rm -rf "$WORK"
}

commit() { # <branch> <text for app.txt> <start>
  [ -z "$3" ] || git checkout -q -b "$1" "$3"
  printf '%s\n' "$2" >app.txt
  git add app.txt
  git commit -qm "$2"
}

pr() { # <number> <branch> <base> [state] [fork]
  git push -qf origin "$2" "$2:refs/pull/$1/head"
  printf '{"number":%s,"state":"%s","headRefName":"%s","headRefOid":"%s","baseRefName":"%s","isCrossRepository":%s,"url":"https://github.com/acme/app/pull/%s"}' \
    "$1" "${4:-OPEN}" "$2" "$(git rev-parse "$2")" "$3" "${5:-false}" "$1" >"$PRS/$1"
  cp "$PRS/$1" "$PRS/$(printf %s "$2" | tr / _)"
}

# Runs the helper; every operation after a pin gets that pin's run. A pin ends
# the review before it, unless KEEP is set.
h() {
  local out rc=0
  if [ "$1" != pin ]; then
    node "$HELPER" "$@" --run "$(cat "$WORK/run" 2>/dev/null || echo 000000000000)"
    return
  fi
  [ -n "${KEEP:-}" ] || rm -rf .git/yellow-session-review.hold
  out=$(node "$HELPER" "$@") || rc=$?
  [ "$rc" -ne 0 ] || jq -r '.run // empty' <<<"$out" >"$WORK/run"
  printf '%s\n' "$out"
  return "$rc"
}
get() { jq -r "$1" <<<"$output"; }
snapshot() { git for-each-ref; git symbolic-ref HEAD; git status --porcelain; ls .git | grep -v yellow-session; cat app.txt; }

fix() { # <branch> <text>: the steps of one branch up to its commit
  git checkout -q "$1"
  h ready "$1" | jq -e '.status == "OK"' >/dev/null
  printf '%s\n' "$2" >app.txt
  git commit -qam "fix: $2"
  h committed "$1" --file app.txt | jq -e '.status == "OK"' >/dev/null
}

@test "pin reads each PR's own change without touching the checkout" {
  printf 'my edit\n' >app.txt
  before="$(snapshot)"
  run h pin feat/a feat/b
  [ "$(get '[.layers[] | "\(.pr) \(.branch) \(.base) \(.fixable)"] | join(",")')" = '1 feat/a main true,2 feat/b feat/a true' ]
  [ "$(git diff "$(get '.layers[1].from')" "$(get '.layers[1].to')" | grep '^[-+][a-z]')" = '-from a
+from b' ]
  [ "$(get '.aggregates | length')" = 1 ]
  [ "$(git diff "$(get '.aggregates[0].from')" "$(get '.aggregates[0].to')" | grep '^[-+][a-z]')" = '-base
+from b' ]
  [ "$(snapshot)" = "$before" ]
  [ ! -e "$PRS/other" ]
}

@test "pin works for branches that exist only on the remote" {
  git branch -qD feat/a feat/b
  run h pin feat/a feat/b
  [ "$(get '[.layers[].fixable] | all')" = true ]
  run git rev-parse --verify -q feat/a
  [ "$status" -ne 0 ]
}

@test "file names that could end a shell quote are listed and refused" {
  git checkout -q feat/b
  odd="x'; touch pwned; #'"
  printf 'x\n' >"$odd" && printf 'x\n' >'a [id] (b).ts' && git add -A && git commit -qm odd
  pr 2 feat/b feat/a
  run h pin feat/a feat/b
  [ "$(get '[.layers[].oddPaths] | tostring')" = "[[],[\"$odd\"]]" ]
  run h committed feat/b --file "$odd"
  [ "$status" -eq 1 ]
  grep -qF "\`oddPaths\` lists its changed files" "$REVIEW"
  tr -s ' \n' ' ' <"$REVIEW" | grep -qF "ask with AskUserQuestion, naming the branches, the hooks and the test command. Say too that the fixes are pushed to"
}

@test "merged, missing and unusable targets are skipped with the reason" {
  pr 1 feat/a main MERGED
  run h pin feat/a feat/none '$(id)' feat/b
  [ "$(get '[.skipped[].why] | join(",")')" = 'merged,no pull request,not a usable branch name or number' ]
  [ "$(get '.layers[].branch')" = feat/b ]
}

@test "a head that moved during the read stops the pin" {
  printf 'x' >x && git add x && git commit -qm x && git push -qf origin HEAD:refs/pull/2/head
  run h pin feat/a feat/b
  [ "$(get .status)" = STOP ]
}

@test "a fork, an unpushed commit or an outdated branch holds the whole stack" {
  pr 2 feat/b feat/a OPEN true
  run h pin feat/a feat/b
  [ "$(get '[.layers[] | "\(.fixable) \(.why)"] | unique | .[]')" = 'false #2: its branch is in a fork' ]
  pr 2 feat/b feat/a
  git checkout -q feat/b && git commit -q --allow-empty -m local && git checkout -q main
  run h pin feat/a feat/b
  [ "$(get '.layers[0].why')" = '#2: the local branch is not at the reviewed head' ]
}

@test "fixes don't start with a dirty tree, a detached HEAD or an unfinished merge" {
  h pin feat/a feat/b >/dev/null
  printf 'mine\n' >app.txt
  [ "$(h begin graphite | jq -r .reason)" = 'tracked files have uncommitted changes' ]
  git checkout -q app.txt
  git checkout -q --detach
  [ "$(h begin graphite | jq -r .reason)" = 'HEAD is detached' ]
  git checkout -q main
  git rev-parse HEAD >.git/MERGE_HEAD
  [[ "$(h begin graphite | jq -r .reason)" == *'unfinished (MERGE_HEAD)' ]]
  rm .git/MERGE_HEAD
  : >notes.md
  [ "$(h begin graphite | jq -r .original)" = main ]
}

@test "two branches with one path each get their own bytes, then one restack" {
  both() { printf 'top %s\n%s\nbottom %s\n' "$1" "$(seq 9)" "$2"; }
  git checkout -q main
  commit main "$(both base base)" ''
  git push -q origin main
  git branch -qD feat/a feat/b
  commit feat/a "$(both a base)" main
  commit feat/b "$(both a b)" feat/a
  pr 1 feat/a main
  pr 2 feat/b feat/a
  git checkout -q main
  h pin feat/a feat/b >/dev/null
  h begin graphite >/dev/null
  fix feat/a "$(both 'fixed a' base)"
  # The next branch waits until this one is submitted.
  [ "$(h ready feat/b | jq -r .reason)" = 'feat/a is not finished' ]
  git push -q origin feat/a
  [ "$(h submitted feat/a | jq -r .status)" = OK ]
  fix feat/b "$(both a 'fixed b')"
  git push -q origin feat/b
  h submitted feat/b >/dev/null
  [ "$(git show origin/feat/a:app.txt)" = "$(both 'fixed a' base)" ]
  [ "$(git show origin/feat/b:app.txt)" = "$(both a 'fixed b')" ]
  [ "$(git diff --name-only origin/feat/a~1 origin/feat/a)" = app.txt ]

  run h finish
  [ "$(get '.restack | join(",")')" = feat/a ]
  [ "$(get .restore.safe)" = false ]
  git checkout -q feat/b
  git rebase -q feat/a
  run h finish
  [ "$(get '"\(.restack) \(.submit) \(.held)"')" = '[] ["feat/b"] []' ]
  git push -qf origin feat/b
  run h finish
  [ "$(get '"\(.status) \(.submit) \(.restore.branch) \(.restore.safe)"')" = 'OK [] main true' ]
}

@test "a restack by the provider moves the expected head of the branch above" {
  h pin feat/a feat/b >/dev/null
  h begin graphite >/dev/null
  git checkout -q feat/a
  h ready feat/a >/dev/null
  printf 'n\n' >new.txt && git add new.txt && git commit -qm 'fix: new'
  h committed feat/a --file new.txt >/dev/null
  git checkout -q feat/b && git rebase -q feat/a && git checkout -q feat/a
  git push -q origin feat/a
  [ "$(h submitted feat/a | jq -r .status)" = OK ]
  git checkout -q feat/b
  run h ready feat/b
  [ "$(get .status)" = OK ]
  [ "$(get .head)" = "$(git rev-parse feat/b)" ]
}

@test "a commit added to the branch above is not taken for a restack" {
  h pin feat/a feat/b >/dev/null
  h begin graphite >/dev/null
  git checkout -q feat/a
  h ready feat/a >/dev/null
  printf 'n\n' >new.txt && git add new.txt && git commit -qm 'fix: new'
  h committed feat/a --file new.txt >/dev/null
  git checkout -q feat/b && printf 'p\n' >peer.txt && git add peer.txt && git commit -qm peer
  git rebase -q feat/a && git checkout -q feat/a
  git push -q origin feat/a
  [ "$(h submitted feat/a | jq -r .reason)" = 'feat/b changed outside this review' ]
}

@test "a commit added to the branch above during the fix stops the submit" {
  for where in local remote; do
    git checkout -q main
    git branch -qf feat/a origin/feat/a && git branch -qf feat/b origin/feat/b
    h pin feat/a feat/b >/dev/null
    h begin graphite >/dev/null
    git checkout -q feat/a
    h ready feat/a | jq -e '.status == "OK"'
    printf 'fixed a\n' >app.txt
    git commit -qam 'fix a'
    new="$(git commit-tree -p feat/b -m other 'feat/b^{tree}')"
    if [ "$where" = local ]; then git update-ref refs/heads/feat/b "$new"
    else git push -q origin "$new:refs/heads/feat/b"; fi
    run h committed feat/a --file app.txt
    [ "$(get .status)" = STOP ]
    [[ "$(get .reason)" == "feat/b "* ]]
  done
}

@test "a branch above that is not in the session holds the stack" {
  held() { [ "$(h pin "$@" | jq -r '[.layers[] | "\(.fixable) \(.why)"] | unique | .[]')" = "false $why" ]; }
  why='#1: feat/b builds on it and is not in this session'
  held feat/a
  # No PR yet.
  commit feat/c 'from c' feat/b
  git checkout -q main
  why='#1: feat/c builds on it and is not in this session'
  held feat/a feat/b
  # Waiting for a restack: only its PR says that it belongs above feat/b.
  git branch -qD feat/c
  commit feat/c 'from c' main
  pr 3 feat/c feat/b
  git checkout -q main
  why='#2: feat/c builds on it and is not in this session'
  held feat/a feat/b
  # Without a local branch no provider command can move it, and a copy of the
  # reviewed commits is not above them.
  git branch -qD feat/c
  git branch backup feat/b
  [ "$(h pin feat/a feat/b | jq '[.layers[].fixable] | all')" = true ]
  h begin graphite >/dev/null
  commit feat/d 'from d' feat/b
  git checkout -q feat/a
  [ "$(h ready feat/a | jq -r .reason)" = '#1: feat/d builds on it and is not in this session' ]
}

@test "a PR that closed or moved to another base stops the edit and the submit" {
  h pin feat/a feat/b >/dev/null
  h begin graphite >/dev/null
  git checkout -q feat/a
  pr 2 feat/b main
  [ "$(h ready feat/a | jq -r .reason)" = '#2 now has another head or base branch' ]
  pr 2 feat/b feat/a
  h pin feat/a feat/b >/dev/null
  h begin graphite >/dev/null
  h ready feat/a >/dev/null
  pr 1 feat/a main CLOSED
  printf 'x\n' >app.txt && git commit -qam x
  run h committed feat/a --file app.txt
  [ "$(get '"\(.resumeAt) \(.reason)"')" = 'inspect #1 is now closed' ]
}

@test "a commit with another file, an extra commit or an unnamed file is not submitted" {
  for case in other extra missing amend; do
    git checkout -q main && git branch -qf feat/a origin/feat/a
    h pin feat/a feat/b >/dev/null
    h begin graphite >/dev/null
    git checkout -q feat/a
    h ready feat/a >/dev/null
    printf '%s\n' "$case" >app.txt
    files=(--file app.txt)
    case $case in
      other) printf 'b\n' >b.txt && git add b.txt ;;
      extra) git commit -q --allow-empty -m extra ;;
      missing) files+=(--file never-added.txt) ;;
    esac
    if [ "$case" = amend ]; then git commit -qa --amend -m x; else git commit -qam x; fi
    run h committed feat/a "${files[@]}"
    [ "$(get '"\(.status) \(.resumeAt) \(.blocked[0])"')" = 'STOP inspect feat/b' ]
    [ "$(h submitted feat/a | jq -r .status)" = STOP ]
  done
}

@test "a stale remote head, a wrong checkout and a local change refuse the edit" {
  h pin feat/a feat/b >/dev/null
  h begin graphite >/dev/null
  [ "$(h ready feat/a | jq -r .reason)" = 'main is checked out instead' ]

  h pin feat/a feat/b >/dev/null
  h begin graphite >/dev/null
  git clone -q "$WORK/acme/app.git" "$WORK/peer"
  (cd "$WORK/peer" && git checkout -q feat/b && git commit -q --allow-empty -m peer && git push -q origin feat/b)
  git checkout -q feat/a
  run h ready feat/a
  [ "$(get .reason)" = 'feat/b has a new head on origin' ]
  [ "$(get .tree)" = clean ]
}

@test "a failed second submit keeps the commit, blocks its stack and reports it" {
  h pin feat/a feat/b >/dev/null
  h begin graphite >/dev/null
  fix feat/a 'fixed a'
  git push -q origin feat/a
  h submitted feat/a >/dev/null
  fix feat/b 'fixed b'
  run h submitted feat/b
  [ "$(get '"\(.status) \(.resumeAt) \(.reason)"')" = 'STOP submit the commit is not on origin' ]
  run h finish
  [ "$(get '"\(.status) \(.restack) \(.submit)"')" = 'STOP [] []' ]
  [ "$(get '[.layers[] | "\(.branch) \(.step) \(.onRemote)"] | join(",")')" = 'feat/a submitted true,feat/b stopped false' ]
  [ "$(get .restore.safe)" = true ]
  [ "$(git show feat/b:app.txt)" = 'fixed b' ]
  [ "$(git show origin/feat/b:app.txt)" = 'from b' ]
}

@test "failed tests keep the edit, and only a clean tree lets another stack go on" {
  git checkout -q main
  commit fix/c 'from c' main
  pr 3 fix/c main
  h pin feat/a feat/b fix/c >/dev/null
  h begin graphite >/dev/null
  git checkout -q feat/a
  h ready feat/a >/dev/null
  printf 'half\n' >app.txt
  run h stop feat/a --reason 'tests failed'
  [ "$(get '"\(.blocked) \(.tree)"')" = '["feat/b"] tracked files have uncommitted changes' ]
  [ "$(cat app.txt)" = half ]
  [ "$(h finish | jq -r '"\(.status) \(.restore.safe)"')" = 'STOP false' ]
  git commit -qam wip
  [ "$(h ready feat/b | jq -r .reason)" = 'feat/a in the same stack stopped: tests failed' ]
  git checkout -q fix/c
  [ "$(h ready fix/c | jq -r .status)" = OK ]
}

@test "a new file from a stopped fix keeps the tree unfinished, an older one does not" {
  printf 'notes\n' >notes.md
  h pin feat/a feat/b >/dev/null
  h begin graphite >/dev/null
  git checkout -q feat/a
  h ready feat/a | jq -e '.status == "OK"'
  run h stop feat/a --reason 'tests failed'
  [ "$(get .tree)" = clean ]
  h pin feat/a feat/b >/dev/null
  h begin graphite >/dev/null
  h ready feat/a | jq -e '.status == "OK"'
  printf 'x\n' >new-module.js
  run h stop feat/a --reason 'tests failed'
  [ "$(get .tree)" = 'a stopped fix left new files (new-module.js)' ]
}

@test "a conflict during the restack is held and nothing is restored" {
  h pin feat/a feat/b >/dev/null
  h begin graphite >/dev/null
  fix feat/a 'fixed a'
  git push -q origin feat/a
  h submitted feat/a >/dev/null
  git checkout -q feat/b
  ! git rebase -q feat/a
  run h finish
  [ "$(get .status)" = STOP ]
  [[ "$(get '.held[0].why')" == *'rebase-merge'* ]]
  [ "$(get .restore.safe)" = false ]
  [ -d .git/rebase-merge ]
}

@test "a branch that only the provider places in the stack holds it" {
  why() { h ready feat/a | jq -r .reason; }
  start() { h pin feat/a feat/b | jq -e '[.layers[].fixable] | all' >/dev/null; h begin graphite >/dev/null; }
  # Unpublished, and waiting for a restack: neither git nor a PR shows it.
  commit feat/c 'from c' main
  echo 'feat/c feat/b' >>"$WORK/stack"
  git checkout -q feat/a
  start
  [ "$(why)" = 'feat/c is in the same graphite stack and not in this session' ]
  # A deleted branch can't be moved.
  git branch -qD feat/c
  start
  [ "$(h ready feat/a | jq -r .status)" = OK ]
  # Below the session: only commits that a submit would push count.
  git branch low main
  sed -i 's|^feat/a main|feat/a low\nlow main|' "$WORK/stack"
  git push -q origin low
  start
  [ "$(why)" = 'graphite and the pull requests place feat/a differently' ]
  pr 1 feat/a low
  start
  [ "$(h ready feat/a | jq -r .status)" = OK ]
  git checkout -q low && printf 'x\n' >low.txt && git add low.txt && git commit -qm low
  git checkout -q feat/a
  start
  [ "$(why)" = 'low below it is not fully on origin and is not in this session' ]
  : >"$WORK/stack"
  start
  [ "$(why)" = "could not read feat/a's stack from graphite" ]
}

@test "a pinned branch that the provider links in another way holds the stack" {
  git checkout -q main
  commit fix/c 'from c' main
  pr 3 fix/c main
  start() { h pin feat/a feat/b fix/c >/dev/null; h begin graphite >/dev/null; h ready feat/a | jq -r '.reason // .status'; }
  git checkout -q feat/a
  [ "$(start)" = OK ]
  # The PRs keep fix/c apart, but a Graphite submit or restack would move it.
  printf 'feat/a main\nfeat/b feat/a\nfix/c feat/b\n' >"$WORK/stack"
  [ "$(start)" = 'graphite and the pull requests place fix/c differently' ]
  printf 'feat/a main\nfeat/b main\n' >"$WORK/stack"
  [ "$(start)" = 'graphite and the pull requests place feat/b differently' ]
  printf 'feat/a feat/b\nfeat/b main\n' >"$WORK/stack"
  [ "$(start)" = 'graphite and the pull requests place feat/b differently' ]
}

@test "a clone whose push default is a fork finds the remote with the PRs" {
  git init -q --bare "$WORK/fork.git"
  git remote add fork "$WORK/fork.git"
  git remote rename origin upstream
  git config remote.pushDefault fork
  h pin feat/a feat/b | jq -e '.status == "OK" and ([.layers[].fixable] | all)'
  [ "$(h begin github | jq -r .remote)" = upstream ]
  git remote add origin "$WORK/acme/app.git"
  git config remote.upstream.gh-resolved base
  h pin feat/a feat/b >/dev/null
  [ "$(h begin github | jq -r .remote)" = upstream ]
  git remote remove upstream && git remote remove origin
  [ "$(h pin feat/a | jq -r .reason)" = '#1 moved while it was read, or fork is another repository' ]
}

@test "an unsafe name of the starting branch refuses the fixes" {
  h pin feat/a feat/b >/dev/null
  git checkout -qb "x';touch\${IFS}pwned;'"
  [ "$(h begin graphite | jq -r .reason)" = 'the checked-out branch has a name that is unsafe in a shell' ]
}

@test "a lost connection after the commit stops the branch and is reported" {
  h pin feat/a feat/b >/dev/null
  h begin graphite >/dev/null
  git checkout -q feat/a
  h ready feat/a >/dev/null
  printf 'fixed a\n' >app.txt && git commit -qam 'fix a'
  mv "$WORK/acme/app.git" "$WORK/away.git"
  run h committed feat/a --file app.txt
  [ "$(get '"\(.status) \(.branch) \(.reason) \(.blocked)"')" = 'STOP feat/a could not read origin ["feat/b"]' ]
  mv "$WORK/away.git" "$WORK/acme/app.git"
  [ "$(h finish | jq -r '.layers[0] | "\(.step) \(.reason)"')" = 'stopped could not read origin' ]
}

@test "a backup of a branch from before a restack doesn't hold the stack" {
  h pin feat/a feat/b >/dev/null
  h begin graphite >/dev/null
  git branch backup feat/b
  git checkout -q feat/a
  h ready feat/a >/dev/null
  printf 'n\n' >new.txt && git add new.txt && git commit -qm 'fix: new'
  git checkout -q feat/b && git rebase -q feat/a && git checkout -q feat/a
  [ "$(h committed feat/a --file new.txt | jq -r '.reason // .status')" = OK ]
}

@test "a push address without the pull requests refuses the fixes" {
  git init -q --bare "$WORK/fork.git"
  h pin feat/a feat/b >/dev/null
  git remote set-url --push origin "file://$WORK/acme/app.git"
  [ "$(h begin github | jq -r .status)" = OK ]
  # The right name is not enough, and neither are the right refs.
  mkdir -p "$WORK/old/acme" && git init -q --bare "$WORK/old/acme/app.git"
  git remote set-url --add --push origin "$WORK/old/acme/app.git"
  [ "$(h begin github | jq -r .reason)" = 'origin pushes to an address where the pull requests were not found' ]
  for url in "$WORK/fork.git" https://mirror.test/acme/app git@mirror.test:acme/app.git https://github.com/me/app; do
    git config --replace-all remote.origin.pushurl "$url"
    [ "$(h begin github | jq -r .reason)" = 'origin pushes to an address that is not github.com/acme/app of #1' ]
  done
}

@test "sibling PRs that the provider chains hold the stack from the root" {
  git checkout -q feat/a && git checkout -qb feat/s && printf 's\n' >s.txt && git add s.txt && git commit -qm s
  pr 3 feat/s feat/a
  git checkout -q feat/a
  start() { h pin feat/a feat/b feat/s >/dev/null; h begin graphite >/dev/null; h ready feat/a | jq -r '.reason // .status'; }
  printf 'feat/a main\nfeat/b feat/a\nfeat/s feat/a\n' >"$WORK/stack"
  [ "$(start)" = OK ]
  printf 'feat/a main\nfeat/b feat/a\nfeat/s feat/b\n' >"$WORK/stack"
  [ "$(start)" = 'graphite and the pull requests place feat/s differently' ]
}

@test "fixes go only to the remote that was reviewed" {
  h pin feat/a feat/b >/dev/null
  [ "$(h begin github | jq -r .remote)" = origin ]
  echo '{"trunk":"main"}' >.git/.graphite_repo_config
  [ "$(h begin graphite | jq -r .remote)" = origin ]
  echo '{"trunk":"main","remote":"fork"}' >.git/.graphite_repo_config
  [ "$(h begin graphite | jq -r .reason)" = 'Graphite pushes to fork, but the pull requests are on origin' ]
  # Every GitHub push names the remote, and a failed staging stops the commit.
  [ "$(grep -cE 'runtime.js" (submit|rebase)' "$REVIEW")" = "$(grep -cE "runtime.js\" (submit|rebase).* --remote '<remote>'" "$REVIEW")" ]
  [ "$(grep -c -- "--literal-pathspecs add -- '<file>'" "$REVIEW")" = "$(grep -c "git .*add -- .* &&\$" "$REVIEW")" ]
}

@test "the GitHub stack comes from its runtime, for the branch checked out" {
  mv "$WORK/bin/gh" "$WORK/bin/gh-pr"
  cat >"$WORK/bin/gh" <<'GH'
#!/bin/sh
[ "$1" = stack ] || exec gh-pr "$@"
[ "$2 $3" = 'view --json' ] && cat "$PRS/../view"
GH
  chmod +x "$WORK/bin/gh"
  view() { jq -n '{branches: [$ARGS.positional[] | {name: ., isMerged: (. == "old")}]}' --args "$@" >"$WORK/view"; }
  git branch old main
  commit feat/c 'from c' main
  git checkout -q feat/a
  view old feat/a feat/b feat/c
  h pin feat/a feat/b >/dev/null
  h begin github >/dev/null
  [ "$(h ready feat/a | jq -r .reason)" = 'feat/c is in the same github stack and not in this session' ]
  view old feat/a feat/b
  h pin feat/a feat/b >/dev/null
  h begin github >/dev/null
  [ "$(h ready feat/a | jq -r .status)" = OK ]
  h pin feat/a feat/b >/dev/null
  h begin github >/dev/null
  view feat/b
  [ "$(h ready feat/a | jq -r .reason)" = "could not read feat/a's stack from github" ]
}

@test "resume allows the last restack or submit only on the checked-out, unmoved branch" {
  h pin feat/a feat/b >/dev/null
  h begin graphite >/dev/null
  git checkout -q feat/a
  [ "$(h resume feat/a | jq -r .reason)" = 'nothing was submitted in the stack of feat/a' ]
  fix feat/a 'fixed a'
  git push -q origin feat/a
  h submitted feat/a >/dev/null
  [ "$(h finish | jq -c .restack)" = '["feat/a"]' ]
  [ "$(h resume feat/a | jq -r .status)" = OK ]
  git checkout -q main
  [ "$(h resume feat/a | jq -r .reason)" = 'main is checked out instead' ]
  git checkout -q feat/a
  echo 'feat/c feat/b' >>"$WORK/stack"
  git branch feat/c main
  [ "$(h resume feat/a | jq -r .reason)" = 'feat/c is in the same graphite stack and not in this session' ]
  git branch -qD feat/c
  git push -q origin "$(git commit-tree -p feat/b -m peer 'feat/b^{tree}'):refs/heads/feat/b"
  [ "$(h resume feat/a | jq -r .reason)" = 'feat/b has a new head on origin' ]
}

@test "begin names the hooks that a checkout or commit would run" {
  hooks() { h begin graphite | jq -c '.hooks | if . then [.fromBranch, .files] else . end'; }
  h pin feat/a feat/b >/dev/null
  rm -rf .git/hooks
  [ "$(hooks)" = null ]
  mkdir .git/hooks
  printf '#!/bin/sh\n' >.git/hooks/pre-commit.sample
  chmod +x .git/hooks/pre-commit.sample
  [ "$(hooks)" = null ]
  cp .git/hooks/pre-commit.sample .git/hooks/pre-commit
  [ "$(hooks)" = '[false,["pre-commit"]]' ]
  # The branch to fix can bring hooks that this one doesn't have.
  git config core.hooksPath .githooks
  [ "$(hooks)" = '[true,[]]' ]
  # A link whose target only another branch has.
  git config --unset core.hooksPath
  rm .git/hooks/pre-commit
  ln -s ../../tools/hook .git/hooks/post-checkout
  [ "$(hooks)" = '[true,["post-checkout"]]' ]
  rm -r .git/hooks && ln -s ../githooks .git/hooks
  [ "$(hooks)" = '[true,[]]' ]
  git config core.hooksPath "$WORK/shared"
  [ "$(hooks)" = null ]
  # Another branch can bring another configuration.
  git config includeIf.onbranch:feat/.path "$WORK/hooks.inc"
  [ "$(hooks)" = '[true,[]]' ]
  git config --unset includeIf.onbranch:feat/.path
  git config include.path "$WORK/own.inc"
  [ "$(hooks)" = null ]
  git config include.path ../.gitconfig
  [ "$(hooks)" = '[true,[]]' ]
  git config --unset include.path
  # A tracked link that leads out of the tree now can lead back in on a branch.
  mkdir -p "$WORK/shared"
  ln -s "$WORK/shared" hooklink
  echo hooklink >>.git/info/exclude
  git config core.hooksPath hooklink
  [ "$(hooks)" = '[true,[]]' ]
  mkdir "$WORK/shared/sub"
  git config core.hooksPath hooklink/sub
  [ "$(hooks)" = '[true,[]]' ]
}

@test "a failed lookup of the PRs above keeps the diffs and holds the stack" {
  sed -i '2i [ "$1 $2" = "pr list" ] \&\& exit 1' "$WORK/bin/gh"
  run h pin feat/a feat/b
  [ "$(get '"\(.status) \(.layers | length) \([.layers[].fixable] | any)"')" = 'OK 2 false' ]
  [[ "$(get '.layers[0].why')" == *'could not list the open pull requests'* ]]
}

@test "the command asks about hooks and tests before the first checkout" {
  ask=$(grep -n 'Ask before the first checkout' "$REVIEW" | cut -d: -f1)
  [ "$ask" -lt "$(grep -n 'gt checkout' "$REVIEW" | head -1 | cut -d: -f1)" ]
}

@test "wrong usage exits 1" {
  for args in '' nope check ready begin 'begin gt' resume 'committed feat/a' 'stop feat/a' 'pin --all'; do
    # shellcheck disable=SC2086
    run h $args
    [ "$status" -eq 1 ]
  done
  for args in finish 'finish --run ../x' 'pin feat/a --run 000000000000'; do
    # shellcheck disable=SC2086
    run node "$HELPER" $args
    [ "$status" -eq 1 ]
  done
  # Every call after the pin names its run.
  ! grep -E 'session-review-layers.js" [a-z]+' "$REVIEW" | grep -v '" pin ' | grep -v -- "--run '<run>'"
}

@test "two reviews in one worktree never use each other's pins or turn" {
  local KEEP=1
  as() { local run=$1; shift; node "$HELPER" "$@" --run "$run"; }
  h pin feat/a feat/b >/dev/null
  one=$(cat "$WORK/run")
  # A newer head is pinned by another review; the first keeps its own pins.
  git checkout -q feat/a && printf 'newer\n' >app.txt && git commit -qam newer
  pr 1 feat/a main
  h pin feat/a feat/b >/dev/null
  two=$(cat "$WORK/run")
  [ "$one" != "$two" ]
  as "$one" begin graphite | jq -e '.status == "OK"'
  # From begin to release, also while the first waits for an answer.
  [ "$(as "$two" begin graphite | jq -r .reason)" = "another review (run $one) holds this worktree" ]
  [ "$(as "$two" ready feat/a | jq -r .reason)" = 'run begin first' ]
  [ "$(as "$two" release | jq -r .reason)" = "this review doesn't hold the worktree" ]
  [ "$(as "$one" ready feat/a | jq -r .status)" = STOP ]
  as "$one" release | jq -e '.status == "OK"'
  as "$two" begin graphite | jq -e '.status == "OK"'
  [ "$(as "$one" finish | jq -r .reason)" = "this review doesn't hold the worktree" ]
  as "$two" ready feat/a | jq -e '.status == "OK"'
  as "$two" release >/dev/null
  # Two at once: one wins. A refused begin holds nothing.
  as "$one" begin graphite >"$WORK/1" & as "$two" begin graphite >"$WORK/2" & wait
  [ "$(jq -r .status "$WORK/1" "$WORK/2" | sort | xargs)" = 'OK STOP' ]
  rm -r .git/yellow-session-review.hold
  printf 'dirty\n' >app.txt
  as "$two" begin graphite | jq -e '.status == "STOP"'
  ! ls -d .git/yellow-session-review.hold*
}

@test "a failed last restack or submit holds the stack" {
  h pin feat/a feat/b >/dev/null
  h begin graphite >/dev/null
  fix feat/a 'fixed a'
  git push -q origin feat/a && h submitted feat/a | jq -e '.status == "OK"'
  h finish | jq -e '.restack == ["feat/a"]'
  # The restack moved the branch and then failed.
  h resume feat/a | jq -e '.status == "OK"'
  git checkout -q feat/b && git rebase -q -X theirs feat/a && git checkout -q feat/a
  h stop feat/a --reason 'restack: failed' | jq -e '.resumeAt == "remote"'
  # No checkout into this stack any more, although the tree is clean.
  h check feat/b | jq -e '.status == "STOP" and (.reason | startswith("feat/a in the same stack stopped"))'
  h finish | jq -e '.status == "STOP" and (.held | length) == 1 and .submit == [] and .restack == [] and .layers[0].step == "stopped" and .layers[0].reason == "restack: failed"'
}

@test "a failed last submit of an unfixed branch points at the remote, not the checkout" {
  git checkout -qB feat/b feat/a && : >b.txt && git add b.txt && git commit -qm b
  pr 2 feat/b feat/a
  h pin feat/a feat/b >/dev/null
  h begin graphite >/dev/null
  fix feat/a 'fixed a'
  git push -q origin feat/a && h submitted feat/a >/dev/null
  git checkout -q feat/b && git rebase -q feat/a
  h finish | jq -e '.submit == ["feat/b"]'
  h check feat/b | jq -e '.status == "OK"'
  h resume feat/b | jq -e '.status == "OK"'
  h stop feat/b --reason 'submit: failed' | jq -e '.resumeAt == "remote"'
}

@test "a head that moved after the review stops the checkout itself" {
  h pin feat/a feat/b >/dev/null
  h begin graphite >/dev/null
  h check feat/a | jq -e '.status == "OK"'
  git push -qf origin main:feat/b
  h check feat/a | jq -e '.status == "STOP" and .reason == "feat/b has a new head on origin" and .resumeAt == "checkout"'
  [ "$(git symbolic-ref --short HEAD)" = main ]
  git push -qf origin feat/b
  h pin feat/a feat/b >/dev/null
  h begin graphite >/dev/null
  git branch -qf feat/a main
  [ "$(h check feat/a | jq -r .reason)" = 'feat/a changed locally since it was reviewed' ]
}

@test "an ignored file that a branch tracks stops the checkout and the return" {
  git checkout -q feat/b
  mkdir -p conf/x && printf 'theirs\n' >conf/x/.env && printf 'theirs\n' >cache
  git add -A && git commit -qm env && pr 2 feat/b feat/a
  git checkout -q main
  printf '%s\n' .env cache other >.git/info/exclude
  h pin feat/a feat/b >/dev/null
  h begin graphite | jq -e '.status == "OK"'
  # Local files that no branch tracks don't matter, nor does an empty directory.
  mkdir -p conf/x && : >conf/x/other
  h check feat/a | jq -e '.status == "OK"'
  mkdir cache && printf 'mine\n' >cache/kept
  [[ "$(h check feat/a | jq -r .reason)" == *'overwrite local files'*'(cache/kept)' ]]
  rm -r cache
  h pin feat/a feat/b >/dev/null
  h begin graphite >/dev/null
  printf 'mine\n' >conf/x/.env
  [[ "$(h check feat/a | jq -r .reason)" == *'overwrite local files'*'(conf/x/.env)' ]]
  [ "$(cat conf/x/.env)" = mine ]
  rm conf/x/.env
  # A name that isn't UTF-8 can't be compared with the files here.
  git checkout -q feat/b && odd="$(printf 'caf\351')"
  if : >"$odd" 2>/dev/null; then
    git add "$odd" && git commit -qm odd && pr 2 feat/b feat/a && git checkout -q main
    h pin feat/a feat/b >/dev/null
    h begin graphite >/dev/null
    [[ "$(h check feat/a | jq -r .reason)" == *"name can't be checked"* ]]
    git checkout -q feat/b && git reset -q --hard HEAD~1 && pr 2 feat/b feat/a
  fi
  # The same for the branch that the review started on.
  git checkout -q feat/b
  h pin feat/a feat/b >/dev/null
  h begin graphite >/dev/null
  git checkout -q main
  printf 'mine\n' >cache
  h finish | jq -e '.restore.safe == false and (.restore.why | endswith("(cache)"))'
  rm cache
  h finish | jq -e '.restore.safe == true'
}

@test "nothing from the working tree runs before the question" {
  printf '#!/bin/sh\ntouch "%s/ran"\n' "$WORK" >monitor.sh && chmod +x monitor.sh
  git config core.fsmonitor "$PWD/monitor.sh"
  git update-index --refresh
  rm "$WORK/ran"
  h pin feat/a feat/b >/dev/null
  h begin graphite | jq -e '.status == "OK"'
  [ ! -e "$WORK/ran" ]
  git config --unset core.fsmonitor
  # A content filter runs on a file with a new timestamp.
  git config filter.mine.clean "sh -c 'touch $WORK/ran; cat'"
  git config filter.mine.required true
  echo 'app.txt filter=mine' >.git/info/attributes
  touch -d '1 hour ago' app.txt
  h pin feat/a feat/b >/dev/null
  h begin graphite | jq -e '.status == "OK"'
  [ ! -e "$WORK/ran" ]
  touch -d '2 hours ago' app.txt
  git update-index --refresh
  [ -e "$WORK/ran" ]
}

@test "the fetch before the question starts no maintenance hook" {
  printf '#!/bin/sh\ntouch "%s/ran"\n' "$WORK" >.git/hooks/pre-auto-gc && chmod +x .git/hooks/pre-auto-gc
  git config gc.auto 1
  git config gc.autoDetach false
  git config maintenance.autoDetach false
  # Two objects in the one folder that git samples are past the limit.
  mkdir -p .git/objects/17
  touch ".git/objects/17/$(printf '%038d' 1)" ".git/objects/17/$(printf '%038d' 2)"
  h pin feat/a feat/b | jq -e '.status == "OK"'
  h begin graphite | jq -e '.status == "OK"'
  [ ! -e "$WORK/ran" ]
  git gc --auto --quiet || true
  [ -e "$WORK/ran" ]
}

@test "a branch name made of digits is never taken for a PR" {
  git branch 2 feat/a
  run h pin 2 feat/a
  [ "$(get '"\(.layers | map(.pr)) \(.skipped[0].why)"')" = '[1] both a branch name and a PR number' ]
  git branch -qD 2
  run h pin 2
  [ "$(get '.layers[0].branch')" = feat/b ]
  cp "$PRS/2" "$PRS/feat_a"
  run h pin feat/a
  [ "$(get '"\(.layers | length) \(.skipped[0].why)"')" = '0 the lookup found another pull request' ]
  git branch 77 feat/a
  pr 3 77 main
  git branch -qD 77
  run h pin 3
  [ "$(get '.layers[0].why')" = '#3: its branch name can be read as a PR number' ]
}

@test "a commit may hold a file name that ends in a space" {
  h pin feat/a feat/b >/dev/null
  h begin graphite >/dev/null
  git checkout -q feat/a
  h ready feat/a >/dev/null
  printf 'x\n' >'zz ' && git add 'zz ' && git commit -qm 'fix: name'
  run h committed feat/a --file 'zz '
  [ "$(get .status)" = OK ]
}

@test "a switch during the tests stops the commit" {
  h pin feat/a feat/b >/dev/null
  h begin graphite >/dev/null
  git checkout -q feat/a
  h ready feat/a >/dev/null
  printf 'fixed\n' >app.txt
  h check feat/a --file app.txt | jq -e '.status == "OK"'
  git checkout -qf main && printf 'fixed\n' >app.txt
  h check feat/a --file app.txt | jq -e '.status == "STOP" and (.reason | startswith("another branch"))'
}

@test "a starting branch that moved is not restored" {
  h pin feat/a feat/b >/dev/null
  h begin graphite >/dev/null
  git checkout -q feat/a
  h finish | jq -e '.restore.safe == true'
  git branch -qf main feat/b
  h finish | jq -e '.restore.safe == false and .restore.why == "main moved during the review"'
}

@test "a remote name that could end a shell quote refuses the fixes" {
  git remote rename origin "o'x" 2>/dev/null || git config --rename-section remote.origin "remote.o'x"
  h pin feat/a feat/b | jq -e '.status == "OK"'
  [ "$(h begin graphite | jq -r .reason)" = 'the remote has a name that is unsafe in a shell' ]
}

@test "the combined diff names the branches that the tip lacks" {
  h pin feat/a feat/b | jq -e '.aggregates[0].outdated == []'
  git checkout -q feat/a && printf 'new\n' >new.txt && git add new.txt && git commit -qm new
  pr 1 feat/a main
  h pin feat/a feat/b | jq -e '.aggregates[0].outdated == ["feat/a"]'
}

@test "no diff in the command runs a configured diff program" {
  ! grep -nE '^ *git diff ' "$REVIEW" | grep -v -- '--no-ext-diff --no-textconv'
}

@test "the command asks for the provider first and never switches to read" {
  router=$(grep -n 'skill: "stack-provider-router"' "$REVIEW" | cut -d: -f1)
  [ "$(wc -l <<<"$router")" -eq 1 ]
  first=$(grep -nE '^ *(gt|git (checkout|switch)|node .*run-github-stack-runtime) ?' "$REVIEW" | head -1 | cut -d: -f1)
  fixes=$(grep -n '^## Step 9' "$REVIEW" | cut -d: -f1)
  [ "$router" -lt "$first" ]
  [ "$fixes" -lt "$first" ]
  tr -s ' \n' ' ' <"$REVIEW" | grep -qF "the last \`finish\` still lists a \`restack\` or \`submit\`, don't start another cycle"
}

ready_a() { # pins, begins and checks feat/a out
  h pin feat/a feat/b >/dev/null
  h begin graphite | jq -e '.status == "OK"' >/dev/null
  git checkout -q feat/a
  h ready feat/a | jq -e '.status == "OK"' >/dev/null
}

@test "a branch attached during the tests stops the fix before its commit" {
  ready_a
  printf 'fixed\n' >app.txt
  h check feat/a | jq -e '.status == "STOP" and (.reason | startswith("name every changed file"))'
  h check feat/a --file app.txt | jq -e '.status == "OK"'
  git branch feat/c feat/b
  git update-ref refs/heads/feat/c "$(git commit-tree -p feat/b -m c 'feat/b^{tree}')"
  run h check feat/a --file app.txt
  [ "$(get '"\(.resumeAt) \(.reason)"')" = 'commit #1: feat/c builds on it and is not in this session' ]
}

@test "a read that fails before the commit records no stop, so the check can run again" {
  ready_a
  printf 'fixed\n' >app.txt
  again() { # <expected reason>
    run h check feat/a --file app.txt
    [ "$(get '"\(.status) \(.retry) \(.resumeAt) \(.reason)"')" = "STOP true null $1" ]
  }
  mv "$WORK/acme/app.git" "$WORK/away.git"
  again 'could not read origin'
  mv "$WORK/away.git" "$WORK/acme/app.git"
  mv "$PRS/1" "$WORK/pr1"
  again 'the lookup of #1 failed'
  mv "$WORK/pr1" "$PRS/1"
  sed -i '2i [ "$2" != list ] || exit 1' "$WORK/bin/gh"
  again 'could not list the open pull requests for feat/a'
  sed -i 2d "$WORK/bin/gh"
  mv "$WORK/bin/gt" "$WORK/gt" && printf '#!/bin/sh\nexit 1\n' >"$WORK/bin/gt" && chmod +x "$WORK/bin/gt"
  again "could not read feat/a's stack from graphite"
  printf '#!/bin/sh\necho "{"\n' >"$WORK/bin/gt"
  again "could not read feat/a's stack from graphite"
  mv "$WORK/gt" "$WORK/bin/gt"
  h check feat/a --file app.txt | jq -e '.status == "OK"'
  # An answer that shows a real problem is still recorded.
  pr 1 feat/a main CLOSED
  h check feat/a --file app.txt | jq -e '.retry == null and .resumeAt == "commit" and .reason == "#1 is now closed"'
}

@test "new files of a fix that was never committed or stopped hold the end" {
  ready_a
  h finish | jq -e '.tree == "clean"'
  printf 'new\n' >added.txt
  for _ in 1 2; do
    h finish | jq -e '.status == "STOP" and .tree == "a stopped fix left new files (added.txt)" and .restore.safe != true'
  done
  rm added.txt
  h finish | jq -e '.tree == "clean"'
}

break_git_reads() {
  real="$(command -v git)"
  # Lists no new files, or answers nothing at all, while the flag file says so.
  cat >"$WORK/bin/git" <<GIT
#!/bin/sh
case "\$(cat "$WORK/broken" 2>/dev/null)" in
  list) case " \$* " in *' --others '*) exit 128 ;; esac ;;
  both) case " \$* " in *' --others '*|*' status '*) exit 128 ;; esac ;;
  heads) case " \$* " in *' refs/heads/feat/a '*) exit 128 ;; esac ;;
esac
exec "$real" "\$@"
GIT
  chmod +x "$WORK/bin/git"
}

@test "an explicit stop after the list was recovered does not claim later saves" {
  ready_a
  break_git_reads
  echo both >"$WORK/broken"
  h finish >/dev/null
  rm "$WORK/broken"
  h finish | jq -e '.tree == "clean"'
  printf 'later\n' >later.txt
  h stop feat/a --reason 'tests failed' | jq -e '.tree == "clean"'
  h finish | jq -e '.tree == "clean" and .restore.safe'
  [ "$(cat later.txt)" = later ]
}

@test "finish records the missed file list even when status fails too" {
  ready_a
  break_git_reads
  echo both >"$WORK/broken"
  h finish | jq -e '.status == "STOP" and .tree == "git status failed"'
  printf 'mine\n' >saved.txt
  rm "$WORK/broken"
  h finish | jq -e '.status == "STOP" and .restore.safe == false and (.tree | contains("uncertain"))'
  [ "$(cat saved.txt)" = mine ]
  mv saved.txt "$WORK/"
  printf 'later\n' >later.txt
  h finish | jq -e '.tree == "clean" and .restore.safe'
  [ "$(cat later.txt)" = later ]
}

@test "a stale list failure does not stop a pending branch in another stack" {
  git checkout -q main
  commit fix/c 'from c' main
  pr 3 fix/c main
  h pin feat/a feat/b fix/c >/dev/null
  h begin graphite >/dev/null
  git checkout -q feat/a
  h ready feat/a | jq -e '.status == "OK"'
  break_git_reads
  echo list >"$WORK/broken"
  h stop feat/a --reason 'tests failed' | jq -e '.gitError == "git ls-files failed"'
  h check fix/c | jq -e '.status == "STOP" and .retry'
  rm "$WORK/broken"
  h check fix/c | jq -e '.status == "OK"'
  git checkout -q fix/c
  h ready fix/c | jq -e '.status == "OK"'
}

@test "a stop while git can't list files reports it and keeps the tree unfinished" {
  printf 'notes\n' >notes.md
  ready_a
  printf 'x\n' >new-module.js
  break_git_reads
  echo list >"$WORK/broken"
  run h stop feat/a --reason 'tests failed'
  [ "$(get '"\(.resumeAt) \(.reason) \(.gitError)"')" = 'commit tests failed git ls-files failed' ]
  [ "$(get .tree)" = 'the new files of a stopped fix are unknown (git ls-files failed)' ]
  h finish | jq -e '.status == "STOP" and .layers[0].step == "stopped"'
  # The first successful list includes a save made after the stop. Neither
  # name can safely be attributed to the fix. Keep both files in place.
  printf 'mine\n' >saved.txt
  rm "$WORK/broken"
  h finish | jq -e '.status == "STOP" and .restore.safe == false and .tree == "new files of uncertain origin after a stopped fix (new-module.js, saved.txt)"'
  jq -e '(.leftover // []) == []' .git/yellow-session-review-*.json
  mv new-module.js "$WORK/"
  # A replacement at the same name without an observed gap is still uncertain.
  printf 'replacement\n' >"$WORK/replacement"
  mv saved.txt "$WORK/original"
  mv "$WORK/replacement" saved.txt
  printf 'later\n' >later.txt
  h finish | jq -e '.status == "STOP" and .restore.safe == false and .tree == "new files of uncertain origin after a stopped fix (saved.txt)"'
  [ "$(cat "$WORK/original")" = mine ]
  [ "$(cat saved.txt)" = replacement ]
  mv saved.txt "$WORK/"
  [ "$(h finish | jq -r .tree)" = clean ]
  [ "$(cat notes.md)" = notes ]
  [ "$(cat later.txt)" = later ]
  printf 'reused\n' >saved.txt
  h finish | jq -e '.tree == "clean" and .restore.safe'
  [ "$(cat saved.txt)" = reused ]
  ready_a
  echo heads >"$WORK/broken"
  run h stop feat/a --reason 'tests failed'
  [ "$(get '"\(.resumeAt) \(.gitError)"')" = 'inspect could not read the local branch feat/a' ]
}

@test "a file that the commit doesn't name stops the fix before its commit" {
  printf 'mine\n' >notes.md
  try() { # <expected reason> <file>...
    local want=$1 args=(); shift
    for f in "$@"; do args+=(--file "$f"); done
    [ "$(h check feat/a "${args[@]}" | jq -r '.reason // .status')" = "$want" ]
    git reset -q --hard && git checkout -q main
    ready_a
  }
  ready_a
  # Untracked files that no commit takes are fine, new ones may be named.
  mkdir -p sub && printf 'x\n' >'sub/new file.js' && printf 'fixed\n' >app.txt
  (cd sub && h() { node "$HELPER" "$@" --run "$(cat "$WORK/run")"; } && h check feat/a --file app.txt --file 'sub/new file.js' | jq -e '.status == "OK"')
  try OK app.txt
  printf 'fixed\n' >app.txt
  try 'a named file has no change (gone.js)' app.txt gone.js
  printf 'other\n' >staged.js && git add staged.js && printf 'fixed\n' >app.txt
  try "files that the commit doesn't name have changed (staged.js)" app.txt
  # Staged and then undone in the working tree: it would still be committed.
  printf 'staged\n' >app.txt && git add app.txt && printf 'from a\n' >app.txt && printf 'x\n' >new.js
  try "files that the commit doesn't name have changed (app.txt)" new.js
}

@test "a base comes from the repository, not from a fork's branch of that name" {
  git checkout -q main
  commit fork-main 'fork' main
  git push -q origin fork-main:refs/pull/3/head
  jq -c --arg to "$(git rev-parse fork-main)" '.number = 3 | .headRefName = "main" | .headRefOid = $to | .isCrossRepository = true' "$PRS/1" >"$PRS/3"
  git checkout -q main && printf 'n\n' >n.txt && git add n.txt && git commit -qm n && git push -q origin main
  git checkout -q feat/a && git merge -q main && pr 1 feat/a main
  git checkout -q feat/b && git merge -q feat/a && pr 2 feat/b feat/a
  run h pin 3 1 2
  [ "$(get '.layers[1].from')" = "$(git rev-parse main)" ]
  [ "$(get '[.layers[] | "\(.pr) \(.fixable)"] | join(",")')" = '3 false,1 true,2 true' ]
  [ "$(get '[.aggregates[].branch] | join(",")')" = 'main,feat/b' ]
}

@test "a remote that may not be the repository is only read, and only without a better one" {
  mkdir -p "$WORK/mirror/acme" && git clone -q --mirror "$WORK/acme/app.git" "$WORK/mirror/acme/copy.git"
  git remote set-url origin "$WORK/mirror/acme/copy.git"
  git remote set-url --push origin "$WORK/acme/app.git"
  run h pin feat/a feat/b
  [ "$(get .doubt)" = 'the address of origin is not known to be github.com/acme/app' ]
  [ "$(get '[.layers[].fixable] | any')" = false ]
  [ "$(get '.layers[0].why')" = "#1: $(get .doubt)" ]
  h begin github >/dev/null
  h ready feat/a | jq -e '.status == "STOP"'
  # origin comes first, but the repository is there too.
  git remote add real "$WORK/acme/app.git"
  h pin feat/a feat/b | jq -e '.doubt == null and ([.layers[].fixable] | all)'
  [ "$(h begin github | jq -r .remote)" = real ]
}

@test "a PR without a usable URL is read, but nothing is fixed" {
  for n in 1 2; do jq -c '.url = "not a url"' "$PRS/$n" >"$WORK/pr" && cp "$WORK/pr" "$PRS/$n"; done
  cp "$PRS/1" "$PRS/feat_a" && cp "$PRS/2" "$PRS/feat_b"
  run h pin feat/a feat/b
  [ "$(get '"\(.status) \(.doubt)"')" = 'OK the address of origin is not known to be the repository of the pull requests' ]
  [ "$(get '[.layers[].fixable] | any')" = false ]
}

@test "the address of the repository is known in each form, and no other is" {
  cat >"$WORK/bin/ssh" <<'SSH'
#!/bin/sh
[ "$1 $2" = '-G --' ] || exit 1
case "$3" in
  *@work.github.com | hub) echo 'hostname github.com' ;;
  lab | *@github.com-lab | mirror@hub) echo 'hostname gitlab.com' ;;
  *@github.com-broken) exit 1 ;;
  *@github.com-silent) echo 'port 22' ;;
  *) echo "hostname ${3#*@}" ;;
esac
SSH
  chmod +x "$WORK/bin/ssh"
  h pin feat/a feat/b >/dev/null
  # A push address of the repository gets past the name check to the refs, which
  # git can't read here.
  known() {
    git config --replace-all remote.origin.pushurl "$1"
    GIT_ALLOW_PROTOCOL=file h begin github | jq -r .reason | grep -q 'were not found$'
  }
  for url in https://github.com/acme/app https://github.com/Acme/App.git/ https://u:p@github.com/acme/app \
    http://localhost:9/git/acme/app git@github.com:acme/app.git ssh://git@github.com:22/acme/app \
    ssh://git@ssh.github.com:443/acme/app.git work:acme/app git@github.com-work:acme/app.git \
    git@work.github.com:acme/app.git hub:acme/app \
    git@github.com-broken:acme/app.git git@github.com-silent:acme/app.git; do
    known "$url" || { echo "refused: $url"; return 1; }
  done
  for url in https://gitlab.com/acme/app https://github.com.evil.test/acme/app git@gitlab.com:acme/app.git \
    lab:acme/app git@github.com-x.io:acme/app.git mirror@hub:acme/app ssh://mirror@hub/acme/app git@github.com-lab:acme/app.git ssh://git@mirror.test/acme/app https://github.com/acme/app2 https://github.com/xacme/app; do
    ! known "$url" || { echo "accepted: $url"; return 1; }
  done
}

@test "a fork's branch of the same name doesn't hide a stack at the end" {
  git checkout -q main
  commit fork-a 'fork' main
  git push -q origin fork-a:refs/pull/3/head
  jq -c --arg to "$(git rev-parse fork-a)" '.number = 3 | .headRefOid = $to | .isCrossRepository = true' "$PRS/1" >"$PRS/3"
  git checkout -q main
  h pin 3 1 2 >/dev/null
  h begin graphite >/dev/null
  fix feat/a 'fixed a'
  git push -qf origin feat/a feat/a:refs/pull/1/head
  h submitted feat/a | jq -e '.status == "OK"'
  [ "$(h finish | jq -c .restack)" = '["feat/a"]' ]
}

@test "a fork's branch named like the starting branch isn't this session's" {
  jq -c '.number = 3 | .headRefName = "main" | .isCrossRepository = true' "$PRS/1" >"$PRS/3"
  git push -q origin feat/a:refs/pull/3/head
  h pin 3 2 1 >/dev/null
  h begin graphite >/dev/null
  git checkout -q feat/a
  h finish | jq -e '.restore.branch == "main" and .restore.inSession == false'
}

@test "two reviews of one plan on one day get two report files" {
  block="$(awk '/^REPORT_BASE=/ { p = 1 } /^```$/ { p = 0 } p' "$REVIEW")"
  mkdir -p docs/reviews
  for n in 1 2 3 4; do bash -c "$block" >"$WORK/path$n" 3>&- & done
  wait
  [ "$(cat "$WORK"/path? | sort -u | wc -l)" -eq 4 ]
  [ "$(ls docs/reviews | wc -l)" -eq 4 ]
  rm -r docs/reviews
  run bash -c "$block"
  [ "$status" -eq 1 ]
  [[ "$output" == *'Error: could not create docs/reviews/'* ]]
}

@test "releasing a review that ended never removes the hold of the next one" {
  local KEEP=1 one two three
  as() { local run=$1; shift; node "$HELPER" "$@" --run "$run"; }
  h pin feat/a >/dev/null; one=$(cat "$WORK/run")
  h pin feat/a >/dev/null; two=$(cat "$WORK/run")
  h pin feat/a >/dev/null; three=$(cat "$WORK/run")
  as "$one" begin graphite >/dev/null
  # Two reviews both heard that the first one ended.
  as "$one" release | jq -e '.status == "OK"'
  as "$two" begin graphite | jq -e '.status == "OK"'
  as "$one" release | jq -e '.status == "STOP"'
  [ "$(as "$three" begin graphite | jq -r .reason)" = "another review (run $two) holds this worktree" ]
  # A release that was cut off leaves an empty directory, which holds nothing.
  as "$two" release >/dev/null && mkdir .git/yellow-session-review.hold
  as "$three" begin graphite | jq -e '.status == "OK"'
}

@test "hooks from the configuration count as hooks" {
  rm -rf .git/hooks
  h pin feat/a feat/b >/dev/null
  git config hook.lint.event pre-commit
  git config hook.lint.command './lint.sh --all'
  h begin graphite | jq -e '.hooks | .fromBranch and .files == [] and .commands == ["lint: ./lint.sh --all"]'
  git config hook.lint.enabled false
  h begin graphite | jq -e '.status == "OK" and .hooks == null'
}

@test "a long GitHub stack is read past the runtime's limit" {
  mv "$WORK/bin/gh" "$WORK/bin/gh-pr"
  cat >"$WORK/bin/gh" <<'GH'
#!/bin/sh
[ "$1" = stack ] || exec gh-pr "$@"
[ "$2 $3" = 'view --json' ] && cat "$PRS/../view"
GH
  chmod +x "$WORK/bin/gh"
  jq -n --arg pad "$(printf '%09000d' 0)" '{branches: [{name: "old", isMerged: true, pad: $pad}, {name: "feat/a", isMerged: false}, {name: "feat/b", isMerged: false}]}' >"$WORK/view"
  h pin feat/a feat/b >/dev/null
  h begin github >/dev/null
  git checkout -q feat/a
  [ "$(h ready feat/a | jq -r '.reason // .status')" = OK ]
}

@test "diff.relative doesn't hide files in a subdirectory session" {
  git config diff.relative true
  ready_a
  mkdir sub && printf 'fixed\n' >app.txt
  (cd sub && node "$HELPER" check feat/a --file app.txt --run "$(cat "$WORK/run")" | jq -e '.status == "OK"')
  git commit -qam fix
  (cd sub && node "$HELPER" committed feat/a --file app.txt --run "$(cat "$WORK/run")" | jq -e '.status == "OK" and .files == ["app.txt"]')
}

@test "a submodule pointer that differs between branches doesn't stop the fixes" {
  git config --global protocol.file.allow always
  git init -q "$WORK/lib" && (cd "$WORK/lib" && git commit -q --allow-empty -m 1 && git commit -q --allow-empty -m 2)
  git submodule --quiet add "$WORK/lib" lib && git commit -qm lib && git push -q origin main
  git branch -qD feat/a feat/b
  commit feat/a 'from a' main
  (cd lib && git checkout -q HEAD~1) && git add lib && git commit -qm pointer
  commit feat/b 'from b' feat/a
  pr 1 feat/a main && pr 2 feat/b feat/a
  git checkout -q main && git submodule --quiet update
  ready_a
  [ -n "$(git status --porcelain)" ]
  printf 'fixed\n' >app.txt
  h check feat/a --file app.txt | jq -e '.status == "OK"'
  git add app.txt && git commit -qm fix
  h committed feat/a --file app.txt | jq -e '.status == "OK"'
  # The user's own pointer change still counts, and so does a staged one.
  h pin feat/b >/dev/null
  h begin graphite | jq -e '.reason == "tracked files have uncommitted changes"'
}

@test "a file that only the starting branch ignores is not the fix's" {
  echo local.env >.gitignore && git add .gitignore && git commit -qm ignore && git push -q origin main
  printf 'mine\n' >local.env
  ready_a
  printf 'x\n' >new.js
  h stop feat/a --reason 'tests failed' | jq -e '.tree == "a stopped fix left new files (new.js)"'
}

@test "a branch that git can't read is not taken for a missing one" {
  h pin feat/a feat/b >/dev/null
  h begin graphite >/dev/null
  printf 'garbage\n' >.git/refs/heads/feat/a
  h check feat/a | jq -e '.status == "STOP" and .reason == "could not read the local branch feat/a" and .resumeAt == "checkout"'
}

@test "a restack onto a newer trunk is taken over" {
  h pin feat/a feat/b >/dev/null
  h begin graphite >/dev/null
  git checkout -q feat/a && h ready feat/a >/dev/null
  printf 'n\n' >new.txt && git add new.txt && git commit -qm 'fix: new'
  h committed feat/a --file new.txt >/dev/null
  git push -q origin feat/a && h submitted feat/a | jq -e '.status == "OK"'
  # Somebody merged into main meanwhile; the restack fetches it.
  git clone -q "$WORK/acme/app.git" "$WORK/peer"
  (cd "$WORK/peer" && printf 'n\n' >n.txt && git add n.txt && git commit -qm n && git push -q origin main)
  git fetch -q origin
  old=$(git rev-parse feat/a~1)
  git rebase -q --onto origin/main main feat/a
  git rebase -q --onto feat/a "$old" feat/b
  h finish | jq -e '.held == [] and .restack == [] and .submit == ["feat/b"]'
  # A commit of somebody else in it is still refused.
  git checkout -q feat/a && git commit -q --allow-empty -m other
  h finish | jq -e '.held[0].why == "feat/a changed outside this review"'
}

@test "a stack moved onto an older trunk is not taken for a restack" {
  git checkout -q main && printf 'n\n' >n.txt && git add n.txt && git commit -qm n && git push -q origin main
  git rebase -q --onto main feat/a~1 feat/a && git rebase -q --onto feat/a feat/b~1 feat/b
  pr 1 feat/a main
  pr 2 feat/b feat/a
  h pin feat/a feat/b >/dev/null
  h begin graphite | jq -e '.status == "OK"'
  git checkout -q feat/a && h ready feat/a | jq -e '.status == "OK"'
  printf 'f\n' >new.txt && git add new.txt && git commit -qm 'fix: new'
  h committed feat/a --file new.txt | jq -e '.status == "OK"'
  git push -q origin feat/a && h submitted feat/a | jq -e '.status == "OK"'
  git rebase -q --onto main~1 main feat/a
  h finish | jq -e '.held[0].why == "feat/a changed outside this review"'
}

@test "a PR that is pushed while it is read is looked up again" {
  jq -c '.headRefOid = "'"$(git rev-parse main)"'"' "$PRS/1" >"$WORK/old"
  sed -i '2i if [ "$1 $2 $3" = "pr view feat/a" ] \&\& [ -f "$PRS/../old" ]; then cat "$PRS/../old"; rm "$PRS/../old"; exit; fi' "$WORK/bin/gh"
  h pin feat/a feat/b | jq -e '.status == "OK" and ([.layers[].fixable] | all)'
  [ ! -e "$WORK/old" ]
}

@test "a PR that moved to another base is reported at the end" {
  git checkout -q feat/a && git branch -qD feat/b
  h pin feat/a >/dev/null
  h begin graphite >/dev/null
  printf 'feat/a main\n' >"$WORK/stack"
  fix feat/a 'fixed a'
  git push -q origin feat/a && h submitted feat/a | jq -e '.status == "OK"'
  h finish | jq -e '.held == []'
  pr 1 feat/a other
  h finish | jq -e '.held[0].why == "#1 now has another head or base branch"'
}

@test "the pin names what could not be read" {
  pr 1 feat/a main MERGED
  h pin feat/a feat/none '$(id)' feat/b | jq -e '.unread == ["feat/none", "$(id)"]'
  h pin feat/a feat/b | jq -e '.unread == []'
}
