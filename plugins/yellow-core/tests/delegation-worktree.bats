#!/usr/bin/env bats
# Real Git, no provider, no tracker. Every command runs in a separate process.
setup() {
  bats_require_minimum_version 1.5.0
  helper="$BATS_TEST_DIRNAME/../lib/delegation-worktree.py"
  unset GIT_INDEX_FILE GIT_WORK_TREE GIT_DIR GIT_COMMON_DIR GIT_OBJECT_DIRECTORY
  unset GIT_ALTERNATE_OBJECT_DIRECTORIES GIT_CONFIG_COUNT GIT_CONFIG_PARAMETERS
  export HOME="$BATS_TEST_TMPDIR/home" GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null
  repo="$BATS_TEST_TMPDIR/caller"
  state="$BATS_TEST_TMPDIR/private state"
  mkdir -m 700 "$HOME" "$repo" "$state"
  cd "$repo" || return 1
  git init -q -b main
  git config user.email fixture@example.invalid
  git config user.name Fixture
  printf 'ignored/\n*.cache\n' > .gitignore
  printf 'original\n' > code.txt
  printf 'upstream\n' > other.txt
  printf 'obsolete\n' > old.txt
  git add .
  git commit -qm 'published'
  git update-ref refs/remotes/origin/main HEAD
  printf 'local commit\n' > local.txt
  git add local.txt
  git commit -qm 'unpublished'
  pin=$(git rev-parse HEAD)
  printf 'staged\n' > code.txt
  git add code.txt
  printf 'working\n' > code.txt
  printf 'unrelated\n' > other.txt
  mkdir tests ignored
  printf 'new test\n' > 'tests/new test.txt'
  printf 'private\n' > scratch.txt
  printf 'ignored\n' > ignored/file
  task='fixture/one:local'
  files='[{"path":"code.txt","source":"working"},{"path":"tests/new test.txt","source":"new"}]'
  before=$(caller_state)
}

# Check the actual index bytes, references, staging entries, disk bytes and
# modes, including untracked and ignored files. Never refresh the real index.
caller_state() {
  git rev-parse HEAD
  git symbolic-ref -q HEAD || echo detached
  git show-ref
  sha256sum "$(git rev-parse --git-path index)"
  git --no-optional-locks ls-files --stage -v
  find . -name .git -prune -o -type f -exec sha256sum {} + | sort
  find . -name .git -prune -o -printf '%m %p %l\n' | sort
}

call_helper() {
  local action="$1" request="$2"
  if [ "$action" = preview ]; then
    python3 -I "$helper" preview <<< "$request"
  else
    python3 -I "$helper" "$action" "$state" <<< "$request"
  fi
}

preview() {
  request=$(jq -cn --arg task "$task" --argjson files "$files" '{taskId:$task,files:$files}')
  shown=$(call_helper preview "$request")
}

capture() {
  approve_preview
  result=$(call_helper capture "$approved")
  work=$(jq -er 'select(.status=="captured") | .worktree' <<< "$result")
  recovery=$(jq -er .recovery <<< "$result")
}

@test "preview distinguishes staged and working content and shows only named inputs" {
  preview
  jq -e --arg pin "$pin" '
    .status=="ready" and .base.head==$pin and .base.branch=="refs/heads/main" and
    (.files|length)==2 and .files[0].source=="working" and
    .files[0].staged.hunks[0].added=="staged\n" and
    .files[0].working.hunks[0].added=="working\n" and
    .files[1].working.hunks[0].added=="new test\n" and
    (.inputId|length)==64' <<< "$shown"
  [[ "$shown" != *unrelated* && "$shown" != *scratch* && "$shown" != *ignored* ]]
  [ -z "$(find "$state" -mindepth 1)" ]
  [ "$(caller_state)" = "$before" ]
}

@test "ticket-free worktree starts at unpublished HEAD plus the selection and returns exactly the worker delta" {
  capture
  [ "$(git -C "$work" rev-parse HEAD)" = "$pin" ]
  [ "$pin" != "$(git rev-parse origin/main)" ]
  run -1 git -C "$work" symbolic-ref -q HEAD
  [ "$(git worktree list --porcelain | grep -c '^worktree ')" -eq 2 ]
  [ -f "$recovery" ]
  [ "$(cat "$work/local.txt")" = 'local commit' ]
  [ "$(cat "$work/code.txt")" = working ]
  [ "$(cat "$work/other.txt")" = upstream ]
  [ ! -e "$work/scratch.txt" ]
  [ ! -e "$work/ignored" ]
  cmp 'tests/new test.txt' "$work/tests/new test.txt"
  [ "$(caller_state)" = "$before" ]

  # Independent oracle in a disposable repository with just the expected files.
  oracle="$BATS_TEST_TMPDIR/oracle"
  git init -q -b main "$oracle"
  git archive "$pin" | tar -x -C "$oracle"
  mkdir "$oracle/tests"
  cp code.txt "$oracle/"
  cp 'tests/new test.txt' "$oracle/tests/"
  git -C "$oracle" add .
  baseline=$(git -C "$oracle" write-tree)
  [ "$(jq -r .baselineTree <<< "$result")" = "$baseline" ]

  for tree in "$work" "$oracle"; do
    printf 'worker\n' >> "$tree/code.txt"
    rm "$tree/old.txt"
    printf 'worker test\n' > "$tree/tests/worker.txt"
  done
  git -C "$work" add code.txt
  git -C "$oracle" add -A
  candidate=$(git -C "$oracle" write-tree)
  git -C "$oracle" diff --binary --full-index --no-renames "$baseline" "$candidate" > "$BATS_TEST_TMPDIR/expected.patch"

  printf 'independent progress\n' >> other.txt
  after=$(caller_state)
  collected=$(call_helper collect "$handle")
  jq -e --arg candidate "$candidate" --arg baseline "$baseline" '
    .status=="collected" and .candidateTree==$candidate and .baselineTree==$baseline and
    .changedPaths==["code.txt","old.txt","tests/worker.txt"] and .caller=="unchanged" and
    (.candidateId|length)==64' <<< "$collected"
  patch=$(jq -r .patch <<< "$collected")
  cmp "$BATS_TEST_TMPDIR/expected.patch" "$patch"
  [ "$(sha256sum "$patch" | cut -d' ' -f1)" = "$(jq -r .patchSha256 <<< "$collected")" ]
  git apply --check "$patch"
  [ "$(caller_state)" = "$after" ]
}

blocked() {
  local reason="$1"
  shift
  run call_helper "$@"
  [ "$status" -eq 1 ]
  jq -e --arg why "$reason" '.status=="blocked" and .reason==$why' <<< "$output" >/dev/null || {
    jq '{status,reason}' <<< "$output"
    return 1
  }
}

approve_preview() {
  preview
  input=$(jq -er 'select(.status=="ready") | .inputId' <<< "$shown")
  handle=$(jq -cn --arg task "$task" --arg input "$input" '{taskId:$task,inputId:$input}')
  approved=$(jq -c --arg id "$input" '. + {inputId:$id}' <<< "$request")
}

@test "ambiguous versions wait for a choice, staged is distinct, and cancellation creates nothing" {
  files='[{"path":"code.txt"}]'
  preview
  jq -e '.status=="needs-selection" and (has("inputId")|not)' <<< "$shown"
  blocked selection-required capture "$(jq -c '.inputId=("0"*64)' <<< "$request")"
  files=null
  preview
  jq -e '.status=="cancelled"' <<< "$shown"
  [ -z "$(find "$state" -mindepth 1)" ]
  [ "$(git worktree list --porcelain | grep -c '^worktree ')" -eq 1 ]
  files='[{"path":"code.txt","source":"staged"}]'
  capture
  [ "$(cat "$work/code.txt")" = staged ]
  [ "$(caller_state)" = "$before" ]
}

@test "mixed selections use exact hunk IDs against HEAD, without copying intervening or nearby local changes" {
  printf 'first\nkeep\nsecond\nmore\nthird\n' > mixed.txt
  git add mixed.txt
  git commit -qm 'mixed base' -- mixed.txt
  printf 'local only\nkeep\nsecond\nmore\nthird\n' > mixed.txt
  git add mixed.txt
  printf 'local only\nkeep\nchosen\nmore\nthird\nextra\n' > mixed.txt
  before=$(caller_state)
  files='[{"path":"mixed.txt","source":"working"}]'
  preview
  jq -e '.status=="needs-selection" and (.files[0].working.hunks | length)==3' <<< "$shown"
  picks=$(jq -c '[.files[0].working.hunks[1,2].id]' <<< "$shown")
  files=$(jq -c --argjson ids "$picks" '.[0].hunks=$ids' <<< "$files")
  capture
  [[ "$shown" != *"local only"* ]]
  printf 'first\nkeep\nchosen\nmore\nthird\nextra\n' | cmp - "$work/mixed.txt"
  printf 'worker\n' >> "$work/mixed.txt"
  collected=$(call_helper collect "$handle")
  patch=$(jq -er .patch <<< "$collected")
  grep -Fx '+worker' "$patch"
  run -1 grep -E 'local only|^\+(chosen|extra)' "$patch"
  [ "$(caller_state)" = "$before" ]
  printf 'stale\n' >> mixed.txt
  blocked stale-hunk preview "$request"
}

@test "an explicit mixed flag waits even for one hunk and cannot be captured with an arbitrary id" {
  files='[{"path":"other.txt","mixed":true}]'
  preview
  jq -e '.status=="needs-selection"' <<< "$shown"
  blocked stale-hunk preview "$(jq -c '.files[0].hunks=[("a"*64)]' <<< "$request")"
  blocked invalid-hunks preview "$(jq -c '.files[0].hunks=[]' <<< "$request")"
  [ "$(caller_state)" = "$before" ]
}

@test "capture rechecks raw selected bytes, the index, the new file, the branch and the local HEAD" {
  approve_preview
  printf 'changed\n' > code.txt
  blocked stale-input capture "$approved"
  printf 'working\n' > code.txt
  printf 'changed test\n' > 'tests/new test.txt'
  blocked stale-input capture "$approved"
  printf 'new test\n' > 'tests/new test.txt'
  [ "$(caller_state)" = "$before" ]
  git add code.txt
  changed=$(caller_state)
  blocked stale-input capture "$approved"
  [ "$(caller_state)" = "$changed" ]
  approve_preview
  git switch -q --detach
  blocked stale-input capture "$approved"
  git switch -q main
  git commit -qm 'moved input'
  changed=$(caller_state)
  blocked stale-input capture "$approved"
  [ "$(caller_state)" = "$changed" ]
  [ -z "$(find "$state" -mindepth 1)" ]
}

@test "clear single working change, staged addition, selected deletion and empty new file survive a detached caller" {
  git switch -q --detach
  printf 'added without LF' > plus
  git add plus
  rm old.txt
  touch empty
  before=$(caller_state)
  files='[{"path":"other.txt"},{"path":"plus"},{"path":"old.txt"},{"path":"empty","source":"new"}]'
  capture
  jq -e '.base.branch==null' <<< "$result"
  [ ! -e "$work/old.txt" ]
  cmp plus "$work/plus"
  cmp empty "$work/empty"
  cmp other.txt "$work/other.txt"
  [ "$(cat "$work/code.txt")" = original ]
  [ "$(caller_state)" = "$before" ]
  printf 'returned test\n' > "$work/plus"
  rm "$work/empty"
  printf 'worker restore\n' > "$work/old.txt"
  collected=$(call_helper collect "$handle")
  jq -e '.changedPaths==["empty","old.txt","plus"]' <<< "$collected"
  git apply --check "$(jq -r .patch <<< "$collected")"
  [ "$(caller_state)" = "$before" ]
}

@test "an empty selection uses only local HEAD, a new path needs explicit inclusion, and an existing file is never new" {
  files='[{"path":"scratch.txt"}]'
  preview
  jq -e '.status=="needs-selection"' <<< "$shown"
  blocked new-file-collision preview "$(jq -c '.files=[{path:"code.txt",source:"new"}]' <<< "$request")"
  files='[]'
  capture
  [ "$(jq -r .baselineTree <<< "$result")" = "$(git rev-parse 'HEAD^{tree}')" ]
  [ "$(cat "$work/code.txt")" = original ]
  [ ! -e "$work/tests" ]
  [ "$(caller_state)" = "$before" ]
}

@test "rejects unsafe and duplicate path components before reading, including linked and nested parents" {
  ln -s "$BATS_TEST_TMPDIR" here
  ln -s other.txt link.txt
  git init -q nested
  printf 'nested\n' > nested/x
  mkfifo pipe
  before=$(caller_state)
  for name in '' ../escape /tmp/absolute ./code.txt 'a//b' '-flag' 'a/-option' '..' \
      'file.' 'trailing ' '.GiT/HEAD' 'x/.git/config' ':(glob)*' 'a\b' 'foo:bar' \
      $'line\nbreak'; do
    blocked unsafe-path preview "$(jq -nc --arg p "$name" '{taskId:"one",files:[{path:$p}]}')"
  done
  for name in 'here/outside' link.txt nested/x pipe tests; do
    run call_helper preview "$(jq -nc --arg p "$name" '{taskId:"one",files:[{path:$p}]}')"
    [ "$status" -eq 1 ]
    jq -e '.status=="blocked"' <<< "$output"
  done
  for name in Code.txt code.txt code.txt/y; do
    blocked path-collision preview "$(jq -nc --arg p "$name" '{taskId:"one",files:[{path:"code.txt"},{path:$p}]}')"
  done
  [ "$(caller_state)" = "$before" ]
}

@test "the index and committed tree cannot be shadowed by case or file-directory collisions" {
  printf 'wrong case\n' > CODE.txt
  mv old.txt moved
  mkdir old.txt
  printf 'new\n' > old.txt/child
  before=$(caller_state)
  for name in CODE.txt old.txt/child; do
    blocked path-collision preview "$(jq -nc --arg p "$name" '{taskId:"one",files:[{path:$p,source:"new"}]}')"
  done
  [ "$(caller_state)" = "$before" ]
}

@test "a normal task name is safe but ignored, credential-shaped, binary and policy files never reach a preview" {
  printf 'a normal task\n' > task-description.md
  files='[{"path":"task-description.md","source":"new"}]'
  preview
  jq -e '.status=="ready"' <<< "$shown"
  printf 'local settings\n' > .env.local
  printf 'test\0value' > binary
  printf 'API_KEY=%s\n' 'synthetic-placeholder' > note
  printf 'token: %s\n' 'synthetic-placeholder' > code.txt
  git add code.txt
  printf 'innocent\n' > code.txt
  before=$(caller_state)
  for pair in 'ignored/file ignored-path' '.env.local sensitive-path' 'binary unsupported-binary' \
      '.gitignore unsupported-policy-file' 'note sensitive-content' 'code.txt sensitive-content'; do
    blocked "${pair#* }" preview "$(jq -nc --arg p "${pair%% *}" '{taskId:"one",files:[{path:$p}]}')"
    [[ "$output" != *synthetic-placeholder* ]]
  done
  [ "$(caller_state)" = "$before" ]
}

@test "a stale label cannot capture a different selection or another worktree of the same repository" {
  approve_preview
  blocked stale-input capture "$(jq -c '.files[0].source="staged"' <<< "$approved")"
  git worktree add --detach -q "$BATS_TEST_TMPDIR/second" "$pin"
  git switch --detach -q
  files='[]'
  approve_preview
  (cd "$BATS_TEST_TMPDIR/second" && blocked stale-input capture "$approved")
  [ -z "$(find "$state" -mindepth 1)" ]
}

@test "a private state root cannot be inside a checkout, world-readable or redirected through a symlink" {
  approve_preview
  original="$state"
  state="$repo/local"
  mkdir -m 700 "$state"
  blocked unsafe-state capture "$approved"
  rmdir "$state"
  state="$BATS_TEST_TMPDIR/symlink"
  ln -s "$original" "$state"
  blocked unsafe-state capture "$approved"
  state="$original"
  chmod 755 "$state"
  blocked unsafe-state capture "$approved"
  [ "$(caller_state)" = "$before" ]
}

@test "unmerged and hidden index versions fail closed" {
  git update-index --assume-unchanged code.txt
  before=$(caller_state)
  blocked unsupported-index preview '{"taskId":"one","files":[{"path":"code.txt"}]}'
  [ "$(caller_state)" = "$before" ]
  git update-index --no-assume-unchanged code.txt
  blob=$(git rev-parse HEAD:code.txt)
  printf '0 %s\tcode.txt\n100644 %s 1\tcode.txt\n100644 %s 2\tcode.txt\n' \
    "$blob" "$blob" "$blob" | git update-index --index-info
  before=$(caller_state)
  blocked unsupported-index preview '{"taskId":"one","files":[{"path":"code.txt"}]}'
  [ "$(caller_state)" = "$before" ]
}

@test "Git environment cannot redirect capture and repository hooks or filters cannot run" {
  marker="$BATS_TEST_TMPDIR/program-ran"
  trace="$BATS_TEST_TMPDIR/trace.json"
  git config -f "$HOME/.gitconfig" trace2.eventTarget "$trace"
  git config -f "$HOME/.gitconfig" core.excludesFile "$HOME/ignore"
  printf 'personal.txt\n' > "$HOME/ignore"
  printf 'hidden by user policy\n' > personal.txt
  blocked ignored-path preview '{"taskId":"personal","files":[{"path":"personal.txt","source":"new"}]}'
  program="$BATS_TEST_TMPDIR/side-effect"
  printf '#!/bin/sh\ntouch "%s"\nexit 1\n' "$marker" > "$program"
  chmod +x "$program"
  printf '*.txt filter=local diff=local\n' > .gitattributes
  git add .gitattributes
  git commit -qm 'fixture attributes' -- .gitattributes
  mkdir -p .git/hooks
  cp "$program" .git/hooks/post-checkout
  git config filter.local.smudge "$program"
  git config filter.local.clean "$program"
  git config diff.local.textconv "$program"
  git config diff.external "$program"
  git config diff.noprefix true
  git config diff.renames true
  git config color.ui always
  git config core.fsmonitor "$program"
  export GIT_INDEX_FILE="$BATS_TEST_TMPDIR/not-my-index" GIT_DIR="$BATS_TEST_TMPDIR/not-my-repository"
  capture
  printf 'more\n' >> "$work/code.txt"
  collected=$(call_helper collect "$handle")
  grep -Fx 'diff --git a/code.txt b/code.txt' "$(jq -r .patch <<< "$collected")"
  [ ! -e "$trace" ]
  [ ! -e "$marker" ]
  [ ! -e "$GIT_INDEX_FILE" ]
  [ ! -e "$GIT_DIR" ]
  unset GIT_INDEX_FILE GIT_DIR
}

@test "an interrupted worker is resumed in place and collection keeps earlier candidate evidence" {
  capture
  run python3 -I -c '
from pathlib import Path
import os, signal, sys
work = Path(sys.argv[1])
(work/"code.txt").write_text("interrupted\n")
(work/"partial.txt").write_text("preserve\n")
os.kill(os.getpid(),signal.SIGKILL)' "$work"
  [ "$status" -eq 137 ]
  for receipt in "$(call_helper resume "$handle")" "$(call_helper capture "$approved")"; do
    jq -e --arg work "$work" --arg recovery "$recovery" '
      .status=="resumed" and .worktree==$work and .recovery==$recovery' <<< "$receipt"
  done
  [ "$(git worktree list --porcelain | grep -c '^worktree ')" -eq 2 ]
  [ "$(cat "$work/code.txt")" = interrupted ]
  [ "$(cat "$work/partial.txt")" = preserve ]
  first=$(call_helper collect "$handle")
  repeated=$(call_helper collect "$handle")
  [ "$first" = "$repeated" ]
  printf 'more\n' >> "$work/partial.txt"
  second=$(call_helper collect "$handle")
  [ "$(jq -r .candidateId <<< "$first")" != "$(jq -r .candidateId <<< "$second")" ]
  first_patch=$(jq -r .patch <<< "$first")
  run -1 grep -Fx '+more' "$first_patch"
  grep -Fx '+more' "$(jq -r .patch <<< "$second")"
  blocked worker-changes cleanup "$handle"
  jq -e --arg r "$recovery" '.recovery==$r' <<< "$output"
  [ -f "$first_patch" ]
  [ -f "$work/partial.txt" ]
  [ "$(caller_state)" = "$before" ]
}

@test "collection flags caller collisions and drift but never applies worker changes" {
  capture
  printf 'new worker file\n' > "$work/scratch.txt"
  printf 'worker edits\n' > "$work/other.txt"
  collected=$(call_helper collect "$handle")
  jq -e '.caller=="collision" and .changedPaths==["other.txt","scratch.txt"]' <<< "$collected"
  [ "$(caller_state)" = "$before" ]
  rm "$work/scratch.txt"
  printf 'upstream\n' > "$work/other.txt"
  printf 'from worker\n' >> "$work/code.txt"
  printf 'drift\n' >> code.txt
  changed=$(caller_state)
  jq -e '.caller=="changed-or-unreadable"' <<< "$(call_helper collect "$handle")"
  [ "$(caller_state)" = "$changed" ]
  git commit -qm 'new HEAD'
  changed=$(caller_state)
  jq -e '.caller=="changed-or-unreadable"' <<< "$(call_helper resume "$handle")"
  jq -e '.caller=="changed-or-unreadable"' <<< "$(call_helper collect "$handle")"
  [ "$(caller_state)" = "$changed" ]
}

@test "task and artifact collisions do not overwrite existing files" {
  capture
  blocked task-collision capture "$(jq -c '.files=[]' <<< "$approved")"
  blocked task-collision resume "$(jq -c '.inputId=("f"*64)' <<< "$handle")"
  printf 'delta\n' >> "$work/code.txt"
  collected=$(call_helper collect "$handle")
  patch=$(jq -er .patch <<< "$collected")
  printf 'someone else\n' > "$patch"
  blocked artifact-collision collect "$handle"
  [ "$(cat "$patch")" = 'someone else' ]
  [ "$(tail -1 "$work/code.txt")" = delta ]
  [ "$(caller_state)" = "$before" ]
}

@test "cleanup reclaims only a pristine selected baseline, is repeatable and never recreates it" {
  capture
  collected=$(call_helper collect "$handle")
  jq -e '.candidateTree==.baselineTree and .changedPaths==[]' <<< "$collected"
  [ ! -s "$(jq -r .patch <<< "$collected")" ]
  git -C "$work" status --porcelain >/dev/null
  for _ in 1 2; do
    cleaned=$(call_helper cleanup "$handle")
    jq -e '.status=="cleaned"' <<< "$cleaned"
    [ ! -e "$work" ]
    [ -f "$recovery" ]
    [ "$(git worktree list --porcelain | grep -c '^worktree ')" -eq 1 ]
    [ "$(caller_state)" = "$before" ]
  done
  blocked already-cleaned capture "$approved"
  mkdir "$work"
  printf 'foreign\n' > "$work/unknown"
  blocked ownership-mismatch cleanup "$handle"
  [ "$(cat "$work/unknown")" = foreign ]
}

@test "ignored files, staged-only edits, busy Git operations and unexpected directories block cleanup" {
  capture
  printf 'preserve\n' > "$work/worker.cache"
  jq -e '.ignoredCount==1 and .changedPaths==[]' <<< "$(call_helper collect "$handle")"
  blocked worker-changes cleanup "$handle"
  [ "$(cat "$work/worker.cache")" = preserve ]
  rm "$work/worker.cache"
  mkdir "$work/unknown"
  blocked worker-changes cleanup "$handle"
  rmdir "$work/unknown"
  admin=$(git -C "$work" rev-parse --absolute-git-dir)
  touch "$admin/index.lock"
  blocked worker-busy collect "$handle"
  blocked worker-busy cleanup "$handle"
  rm "$admin/index.lock"
  printf 'index-only\n' > "$work/code.txt"
  git -C "$work" add code.txt
  printf 'working\n' > "$work/code.txt"
  blocked ambiguous-worker-index collect "$handle"
  blocked worker-index cleanup "$handle"
  [ "$(git -C "$work" show :code.txt)" = index-only ]
  [ "$(caller_state)" = "$before" ]
}

@test "changed worktree registration or detached tip is preserved even with matching contents" {
  capture
  git -C "$work" commit -q --allow-empty -m 'keep this'
  blocked worker-head-moved cleanup "$handle"
  [ "$(git -C "$work" log -1 --format=%s)" = 'keep this' ]
  git worktree unlock "$work"
  git worktree lock --reason 'other owner' "$work"
  blocked ownership-mismatch cleanup "$handle"
  [ -d "$work" ]
  [ "$(caller_state)" = "$before" ]
}

@test "replacement and symlinked state are never cleanup authority" {
  capture
  mv "$work" "$work.original"
  mkdir "$work"
  cp "$work.original/.git" "$work/.git"
  printf 'foreign\n' > "$work/unknown"
  blocked ownership-mismatch cleanup "$handle"
  [ "$(cat "$work/unknown")" = foreign ]
  [ -f "$work.original/code.txt" ]
  mv "$recovery" "$recovery.original"
  ln -s "$recovery.original" "$recovery"
  blocked unsafe-file resume "$handle"
  [ -f "$recovery.original" ]
  [ "$(caller_state)" = "$before" ]
}

@test "linked callers and literal path names preserve raw line endings, mode and files without a final LF" {
  source="$repo"
  git worktree add -q --detach "$BATS_TEST_TMPDIR/linked" "$pin"
  cd "$BATS_TEST_TMPDIR/linked" || return 1
  repo="$PWD"
  git config core.autocrlf true
  printf 'crlf\r\nlast' > 'name [1].txt'
  printf 'unselected\n' > 'name 1.txt'
  chmod +x 'name [1].txt'
  files='[{"path":"name [1].txt","source":"new"}]'
  before=$(caller_state)
  capture
  cmp 'name [1].txt' "$work/name [1].txt"
  [ ! -e "$work/name 1.txt" ]
  [ -x "$work/name [1].txt" ]
  printf 'crlf\nlast\n' > "$work/name [1].txt"
  chmod -x "$work/name [1].txt"
  collected=$(call_helper collect "$handle")
  patch=$(jq -er .patch <<< "$collected")
  grep -Fx 'old mode 100755' "$patch"
  grep -Fx 'new mode 100644' "$patch"
  grep -F 'No newline at end of file' "$patch"
  [ "$(caller_state)" = "$before" ]
  (cd "$source" && blocked caller-mismatch resume "$handle")
}

@test "the same lifecycle works with SHA-256 Git objects and pure mode changes" {
  mkdir "$BATS_TEST_TMPDIR/sha256"
  cd "$BATS_TEST_TMPDIR/sha256" || return 1
  git init -q --object-format=sha256 -b main
  printf 'sample\n' > script
  git add script
  git -c user.name=Fixture -c user.email=test@example.invalid commit -qm 'base'
  chmod +x script
  files='[{"path":"script"}]'
  before=$(caller_state)
  capture
  [ -x "$work/script" ]
  [ "$(git -C "$work" rev-parse HEAD | wc -c)" -eq 65 ]
  chmod -x "$work/script"
  collected=$(call_helper collect "$handle")
  jq -e '(.candidateTree|length)==64 and .changedPaths==["script"]' <<< "$collected"
  grep -Fx 'old mode 100755' "$(jq -er .patch <<< "$collected")"
  [ "$(caller_state)" = "$before" ]
}

@test "worker edits to a selected staged version flag the remaining unstaged caller content" {
  files='[{"path":"code.txt","source":"staged"}]'
  capture
  printf 'changed by worker\n' >> "$work/code.txt"
  collected=$(call_helper collect "$handle")
  jq -e '.caller=="collision" and .changedPaths==["code.txt"]' <<< "$collected"
  grep -Fx ' staged' "$(jq -r .patch <<< "$collected")"
  [ "$(caller_state)" = "$before" ]
}

@test "worker-only inputs that cannot be returned are kept out of patches and remain in the worktree" {
  capture
  printf 'new\0binary' > "$work/data"
  blocked unsupported-binary collect "$handle"
  printf 'api_key=%s\n' 'synthetic-placeholder' > "$work/data"
  blocked sensitive-content collect "$handle"
  [[ "$output" != *synthetic-placeholder* ]]
  [ -f "$work/data" ]
  rm "$work/data"
  ln -s "$repo/code.txt" "$work/symlink"
  blocked unsafe-file collect "$handle"
  rm "$work/symlink"
  git -C "$work" init -q nested
  blocked nested-repository collect "$handle"
  [ -d "$work/nested/.git" ]
  [ -z "$(find "$state" -name '*.patch')" ]
  [ "$(caller_state)" = "$before" ]
}

@test "deleting a committed binary does not silently emit an unsupported patch" {
  printf 'raw\0bytes' > asset
  git add asset
  git commit -qm 'binary fixture' -- asset
  before=$(caller_state)
  capture
  rm "$work/asset"
  blocked unsupported-binary collect "$handle"
  [ -d "$work" ]
  [ -z "$(find "$state" -name '*.patch')" ]
  [ "$(caller_state)" = "$before" ]
}

@test "a credential-shaped committed input is not materialized into the workspace" {
  printf 'APP_API_KEY=%s\n' 'synthetic-placeholder' > configuration
  git add configuration
  git commit -qm 'fixture settings' -- configuration
  before=$(caller_state)
  approve_preview
  blocked sensitive-content capture "$approved"
  [[ "$output" != *synthetic-placeholder* ]]
  [ -z "$(find "$state" -name configuration)" ]
  [ "$(git worktree list --porcelain | grep -c '^worktree ')" -eq 1 ]
  [ "$(caller_state)" = "$before" ]
}

@test "an unchanged safe tracked link is preserved, but a symlink outside the tree blocks capture" {
  ln -s code.txt link
  git add link
  git commit -qm 'internal link' -- link
  capture
  [ -L "$work/link" ]
  [ "$(readlink "$work/link")" = code.txt ]
  call_helper cleanup "$handle"
  task='different'
  ln -s ../outside escape
  git add escape
  git commit -qm 'outside link' -- escape
  before=$(caller_state)
  approve_preview
  run call_helper capture "$approved"
  [ "$status" -eq 1 ]
  jq -e '.status=="blocked"' <<< "$output"
  [ "$(git worktree list --porcelain | grep -c '^worktree ')" -eq 1 ]
  [ "$(caller_state)" = "$before" ]
}

@test "a new file in the worker cannot replace a selected path by changing case" {
  # Real repositories (including this one) can already contain a case pair.
  mkdir fixtures
  printf 'short\n' > fixtures/option-c
  printf 'long\n' > fixtures/option-C
  git add fixtures
  git commit -qm 'committed case-sensitive fixtures' -- fixtures
  before=$(caller_state)
  capture
  [ "$(cat "$work/fixtures/option-c")" = short ]
  [ "$(cat "$work/fixtures/option-C")" = long ]
  jq -e '.changedPaths==[]' <<< "$(call_helper collect "$handle")"
  printf 'edited\n' > "$work/fixtures/option-c"
  collected=$(call_helper collect "$handle")
  jq -e '.changedPaths==["fixtures/option-c"] and .caller=="unchanged"' <<< "$collected"
  grep -Fx '+edited' "$(jq -r .patch <<< "$collected")"
  [ "$(cat "$work/fixtures/option-C")" = long ]
  rm "$work/fixtures/option-C"
  collected=$(call_helper collect "$handle")
  jq -e '.changedPaths==["fixtures/option-C","fixtures/option-c"]' <<< "$collected"
  printf 'other contents\n' > "$work/CODE.txt"
  blocked path-collision collect "$handle"
  [ -f "$work/CODE.txt" ]
  [ "$(caller_state)" = "$before" ]
}

# Return a failure after a real registration, or introduce a real write in the
# preview/capture window. This shim never substitutes any Git output.
interpose_registration() {
  mkdir "$BATS_TEST_TMPDIR/interpose"
  ln -s "$(command -v git)" "$BATS_TEST_TMPDIR/interpose/original"
  printf '%s' "$1" > "$BATS_TEST_TMPDIR/interpose/event"
  cat > "$BATS_TEST_TMPDIR/interpose/git" <<'__YELLOW_535_GIT__'
#!/bin/sh
base=$(dirname "$0")
case " $* " in
  *" worktree unlock "*)
    "$base/original" "$@" || exit $?
    if [ "$(cat "$base/event")" = index ]; then
      # Real Git just released the lock. Simulate an in-flight update-index.
      for arg do work=$arg; done
      retiring="$(dirname "$work")/retiring"
      blob=$(printf 'late stage\n' | "$base/original" -C "$retiring" hash-object -w --stdin)
      "$base/original" -C "$retiring" update-index --cacheinfo "100644,$blob,code.txt"
    fi ;;
  *" worktree lock "*)
    if [ "$(cat "$base/event")" = relock ]; then exit 94; fi
    exec "$base/original" "$@" ;;
  *" worktree remove "*)
    if [ "$(cat "$base/event")" = relock ]; then exit 93; fi
    "$base/original" "$@" || exit $?
    if [ "$(cat "$base/event")" = late ]; then
      for arg do work=$arg; done
      printf 'last write\n' > "$(dirname "$work")/retiring/code.txt"
    fi ;;
  *" worktree add "*)
    "$base/original" "$@" || exit $?
    case "$(cat "$base/event")" in
      lost) exit 93 ;;
      drift) printf 'concurrent edit\n' >> code.txt ;;
    esac ;;
  *) exec "$base/original" "$@" ;;
esac
__YELLOW_535_GIT__
  chmod +x "$BATS_TEST_TMPDIR/interpose/git"
  export PATH="$BATS_TEST_TMPDIR/interpose:$PATH"
}

@test "a lost registration reply preserves its recovery record and never starts a second capture" {
  approve_preview
  interpose_registration lost
  blocked git-worktree-failed capture "$approved"
  recovery=$(jq -er .recovery <<< "$output")
  work=$(jq -er .worktree <<< "$output")
  [ -f "$recovery" ]
  [ -f "$work/.git" ]
  printf 'keep me\n' > "$work/unknown"
  blocked incomplete-workspace resume "$handle"
  blocked incomplete-workspace capture "$approved"
  blocked incomplete-workspace cleanup "$handle"
  [ "$(cat "$work/unknown")" = 'keep me' ]
  [ "$(git worktree list --porcelain | grep -c '^worktree ')" -eq 2 ]
  [ "$(caller_state)" = "$before" ]
}

@test "drift during materialization prevents delivery while preserving both versions" {
  approve_preview
  interpose_registration drift
  blocked stale-input capture "$approved"
  work=$(jq -er .worktree <<< "$output")
  [ "$(cat "$work/code.txt")" = working ]
  [ "$(tail -1 code.txt)" = 'concurrent edit' ]
  [ "$(git show :code.txt)" = staged ]
  [ "$(git rev-parse HEAD)" = "$pin" ]
  blocked incomplete-workspace capture "$approved"
}

@test "tampered recovery and wrong lock ownership cannot be used for collection or removal" {
  capture
  cp "$recovery" "$recovery.original"
  jq '.record.snapshot.baselineTree = ("a"*40)' "$recovery.original" > "$recovery"
  blocked invalid-recovery collect "$handle"
  blocked invalid-recovery cleanup "$handle"
  mv "$recovery.original" "$recovery"
  git worktree unlock "$work"
  git worktree lock --reason other "$work"
  blocked ownership-mismatch resume "$handle"
  blocked ownership-mismatch cleanup "$handle"
  [ -f "$work/tests/new test.txt" ]
  [ "$(caller_state)" = "$before" ]
}

@test "a competing command sees busy, then succeeds after the lock is released" {
  approve_preview
  run python3 -I -c '
import fcntl, os, subprocess, sys
fd = os.open(sys.argv[2], os.O_RDONLY)
fcntl.flock(fd, fcntl.LOCK_EX)
sys.exit(subprocess.run([sys.executable, "-I", sys.argv[1], "capture", sys.argv[2]]).returncode)
' "$helper" "$state" <<< "$approved"
  [ "$status" -eq 1 ]
  jq -e '.reason=="busy"' <<< "$output"
  [ -z "$(find "$state" -mindepth 1)" ]
  capture
  [ -f "$work/code.txt" ]
  [ "$(caller_state)" = "$before" ]
}

@test "the host cannot put private recovery files in a different working tree" {
  approve_preview
  git init -q "$BATS_TEST_TMPDIR/another"
  state="$BATS_TEST_TMPDIR/another/state"
  mkdir -m 700 "$state"
  blocked unsafe-state capture "$approved"
  [ -z "$(find "$state" -mindepth 1)" ]
}

@test "invalid, duplicate and unrecognized input keys never acquire a workspace" {
  blocked invalid-request preview '{"taskId":"one","files":[], "files":[]}'
  blocked invalid-request preview '{"taskId":"one","files":[],"execute":true}'
  blocked invalid-selection preview '{"taskId":"one","files":[{"path":"code.txt","source":"any"}]}'
  blocked invalid-selection preview '{"taskId":"one","files":[{"path":"code.txt","mixed":1}]}'
  blocked invalid-request capture '{"taskId":"one","files":[]}'
  blocked invalid-task preview '{"taskId":"","files":[]}'
  [ -z "$(find "$state" -mindepth 1)" ]
  [ "$(caller_state)" = "$before" ]
}

@test "a symlinked object store cannot receive worker bytes" {
  capture
  objects="$(dirname "$recovery")/objects"
  mv "$objects" "$objects.original"
  ln -s "$objects.original" "$objects"
  printf 'worker\n' >> "$work/code.txt"
  blocked unsafe-directory collect "$handle"
  blocked unsafe-directory cleanup "$handle"
  [ "$(tail -1 "$work/code.txt")" = worker ]
  [ "$(caller_state)" = "$before" ]
}

@test "caller diff settings and unselected attributes cannot change the worker artifact" {
  printf '\n' >> code.txt
  capture
  printf 'new line\n' >> "$work/code.txt"
  one=$(call_helper collect "$handle")
  git config diff.suppressBlankEmpty true
  git config diff.context 0
  git config diff.algorithm patience
  git config diff.outputIndicatorNew '>'
  git config diff.mnemonicPrefix true
  printf '*.txt -diff\n' > .gitattributes
  before=$(caller_state)
  two=$(call_helper collect "$handle")
  [ "$two" = "$one" ]
  grep -Fx ' working' "$(jq -r .patch <<< "$two")"
  grep -Fx '+new line' "$(jq -r .patch <<< "$two")"
  [ "$(caller_state)" = "$before" ]
}

@test "a worker cannot hide a new policy file and a worker edit behind that same file" {
  capture
  printf '*\n' > "$work/tests/.gitignore"
  printf 'worker\n' > "$work/tests/added"
  blocked unsupported-policy-file collect "$handle"
  [ -z "$(find "$state" -name '*.patch')" ]
  [ "$(cat "$work/tests/added")" = worker ]
  [ "$(caller_state)" = "$before" ]
}

@test "a dirty caller ignore override never delivers an ignored new input" {
  printf '!test.cache\n' >> .gitignore
  printf 'selected\n' > test.cache
  before=$(caller_state)
  files='[{"path":"test.cache","source":"new"}]'
  approve_preview
  blocked ignored-at-baseline capture "$approved"
  [ -z "$(find "$state" -name test.cache)" ]
  [ "$(git worktree list --porcelain | grep -c '^worktree ')" -eq 1 ]
  [ "$(caller_state)" = "$before" ]
}

@test "the private record keeps selected input fingerprints without either preview body" {
  capture
  jq -e --argjson shown "$shown" '
    .record.snapshot.inputs == [$shown.files[] | {path,source,head,staged:(.staged|del(.hunks)),working:(.working|del(.hunks)),selected}]
  ' "$recovery"
  run -1 grep -F 'staged\n' "$recovery"
  run -1 grep -F 'working\n' "$recovery"
  run -1 grep -F 'new test\n' "$recovery"
  [ "$(caller_state)" = "$before" ]
}

@test "a final write during deregistration survives in the recovery directory" {
  capture
  interpose_registration late
  blocked worker-changes cleanup "$handle"
  kept=$(jq -er .worktree <<< "$output")
  [ "$kept" = "$(dirname "$recovery")/retiring" ]
  [ "$(cat "$kept/code.txt")" = 'last write' ]
  blocked incomplete-workspace cleanup "$handle"
  [ "$(cat "$kept/code.txt")" = 'last write' ]
  [ "$(caller_state)" = "$before" ]
}

@test "an intent-to-add placeholder is not an approved staged file" {
  git add -N scratch.txt
  before=$(caller_state)
  blocked unsupported-index preview '{"taskId":"test","files":[{"path":"scratch.txt","source":"staged"}]}'
  [ "$(caller_state)" = "$before" ]
}

@test "a late staged edit during unlock keeps the index, recovery files and Git lock" {
  capture
  interpose_registration index
  blocked worker-busy cleanup "$handle"
  kept=$(jq -er .worktree <<< "$output")
  [ "$kept" = "$(dirname "$recovery")/retiring" ]
  [ "$(git -C "$kept" show :code.txt)" = 'late stage' ]
  [ "$(cat "$kept/code.txt")" = working ]
  git worktree list --porcelain | grep -F 'locked yellow-delegation-'
  blocked incomplete-workspace cleanup "$handle"
  [ "$(caller_state)" = "$before" ]
}

@test "a failed re-lock preserves the registration and reports the cleanup failure" {
  capture
  interpose_registration relock
  blocked relock-failed cleanup "$handle"
  jq -e '.cause=="git-worktree-failed"' <<< "$output"
  kept=$(jq -er .worktree <<< "$output")
  [ "$kept" = "$(dirname "$recovery")/retiring" ]
  [ "$(cat "$kept/code.txt")" = working ]
  git worktree list --porcelain | grep -Fx "worktree $work"
  blocked incomplete-workspace cleanup "$handle"
  [ "$(caller_state)" = "$before" ]
}

@test "a previously staged overlay remains readable without borrowing unpinned caller objects" {
  mkdir nested
  printf 'selected\n' > nested/part.txt
  git add nested/part.txt
  # Make both a tree and its child objects exist in the caller before capture.
  baseline=$(git write-tree)
  files='[{"path":"code.txt","source":"staged"},{"path":"nested/part.txt","source":"staged"}]'
  before=$(caller_state)
  capture
  [ "$(jq -r .baselineTree <<< "$result")" = "$baseline" ]
  printf 'worker\n' > "$work/nested/part.txt"
  git -C "$work" add nested/part.txt
  git -C "$work" add code.txt
  candidate=$(git -C "$work" write-tree)
  collected=$(call_helper collect "$handle")
  [ "$(jq -r .candidateTree <<< "$collected")" = "$candidate" ]
  [ "$(caller_state)" = "$before" ]
  # Disable the alternate entirely. Only the untouched HEAD files may need it.
  GIT_OBJECT_DIRECTORY="$(dirname "$recovery")/objects"
  export GIT_OBJECT_DIRECTORY
  [ "$(git show "$baseline:nested/part.txt")" = selected ]
  [ "$(git show "$candidate:nested/part.txt")" = worker ]
  [ "$(git show "$candidate:code.txt")" = staged ]
}

@test "one file can combine exact disjoint staged and working hunks, never overlapping ones" {
  printf 'first\nkeep\nsecond\nkeep again\nthird\n' > split.txt
  git add split.txt
  git commit -qm 'mixed base' -- split.txt
  printf 'use from index\nkeep\nsecond\nkeep again\nleave in index\n' > split.txt
  git add split.txt
  printf 'leave on disk\nkeep\nuse from disk\nkeep again\nthird\n' > split.txt
  before=$(caller_state)
  files='[{"path":"split.txt","source":"hunks"}]'
  preview
  jq -e '.status=="needs-selection" and (has("inputId")|not)' <<< "$shown"
  overlap=$(jq -c '[.files[0].staged.hunks[0].id,.files[0].working.hunks[0].id]' <<< "$shown")
  blocked overlapping-hunks preview "$(jq -c --argjson ids "$overlap" '.files[0].hunks=$ids' <<< "$request")"
  [ -z "$(find "$state" -mindepth 1)" ]
  picks=$(jq -c '[.files[0].working.hunks[1].id,.files[0].staged.hunks[0].id]' <<< "$shown")
  files=$(jq -c --argjson ids "$picks" '.[0].hunks=$ids' <<< "$files")
  capture
  [[ "$shown" != *"leave in index"* && "$shown" != *"leave on disk"* ]]
  printf 'use from index\nkeep\nuse from disk\nkeep again\nthird\n' | cmp - "$work/split.txt"
  printf 'worker\n' >> "$work/split.txt"
  collected=$(call_helper collect "$handle")
  jq -e '.changedPaths==["split.txt"] and .caller=="collision"' <<< "$collected"
  patch=$(jq -er .patch <<< "$collected")
  grep -Fx '+worker' "$patch"
  run -1 grep -E 'leave in index|leave on disk|^\+use from' "$patch"
  [ "$(caller_state)" = "$before" ]
}

@test "credential store names are refused even when the text alone looks ordinary" {
  mkdir -p .docker
  for name in password.txt access_token.json deployment.env .docker/config.json service-account.json; do
    printf 'fixture only\n' > "$name"
    blocked sensitive-path preview "$(jq -nc --arg name "$name" '{taskId:"one",files:[{path:$name,source:"new"}]}')"
    [[ "$output" != *"fixture only"* ]]
  done
  mkdir auth
  printf 'module.exports = true\n' > auth/token.js
  files='[{"path":"auth/token.js","source":"new"}]'
  preview
  jq -e '.status=="ready"' <<< "$shown"
  [ -z "$(find "$state" -mindepth 1)" ]
}

@test "stale caller input leaves even a pristine selected baseline available for recovery" {
  capture
  printf 'caller moved on\n' > code.txt
  pending=$(caller_state)
  blocked stale-input cleanup "$handle"
  [ "$(cat "$work/code.txt")" = working ]
  [ "$(caller_state)" = "$pending" ]
  jq -e '.status=="resumed" and .caller=="changed-or-unreadable"' <<< "$(call_helper resume "$handle")"
  printf 'working\n' > code.txt
  printf 'independent\n' >> other.txt
  independent=$(caller_state)
  jq -e '.status=="cleaned"' <<< "$(call_helper cleanup "$handle")"
  [ "$(caller_state)" = "$independent" ]
}

@test "isolated imports use the bundled helpers even when the caller has a delegation package" {
  mkdir delegation
  printf 'raise RuntimeError("unexpected import")\n' > delegation/__init__.py
  export PYTHONPATH="$repo"
  preview
  jq -e '.status == "ready"' <<< "$shown"
  capture
  [ ! -e "$work/delegation" ]
  jq -e '.status == "cleaned"' <<< "$(call_helper cleanup "$handle")"
}

@test "a kill during patch publication is retryable without accepting unrelated hard links" {
  capture
  printf 'worker\n' >> "$work/code.txt"
  run python3 -I -c '
import os, runpy, signal, sys
link = os.link
def interrupt(source, target):
    link(source, target)
    os.kill(os.getpid(), signal.SIGKILL)
os.link = interrupt
sys.argv = sys.argv[1:]
runpy.run_path(sys.argv[0], run_name="__main__")
' "$helper" collect "$state" <<< "$handle"
  [ "$status" -eq 137 ]
  patch=$(find "$state" -name '*.patch' -type f)
  [ "$(stat -c %h "$patch")" = 2 ]
  expected=$(sha256sum "$patch")
  collected=$(call_helper collect "$handle")
  [ "$(jq -r .patch <<< "$collected")" = "$patch" ]
  [ "$(stat -c %h "$patch")" = 1 ]
  [ "$(sha256sum "$patch")" = "$expected" ]
  ln "$patch" "$state/unrelated"
  blocked unsafe-file collect "$handle"
  [ "$state/unrelated" -ef "$patch" ]
  [ "$(caller_state)" = "$before" ]
}

@test "generated policy files in an ignored directory stay out of worker patches" {
  capture
  mkdir -p "$work/ignored/build"
  printf '!result\n' > "$work/ignored/build/.gitignore"
  printf 'generated\n' > "$work/ignored/build/result"
  printf 'worker\n' >> "$work/code.txt"
  collected=$(call_helper collect "$handle")
  jq -e '.ignoredCount==2 and .changedPaths==["code.txt"]' <<< "$collected"
  grep -Fx '+worker' "$(jq -r .patch <<< "$collected")"
  blocked worker-changes cleanup "$handle"
  [ "$(cat "$work/ignored/build/result")" = generated ]
  [ "$(caller_state)" = "$before" ]
}

@test "diff prefixes can grow a valid worker patch past the combined input budgets" {
  # Scale MiB to KiB in this process only. Exercise the real Git diff and
  # publication twice without writing a quarter GiB on every CI run.
  files='[]'
  mkdir many
  for n in {1..87}; do
    printf 'a\n%.0s' {1..512} > "many/$n"
  done
  git add many
  git commit -qm 'short lines' -- many
  before=$(caller_state)
  capture
  for n in {1..87}; do
    printf 'b\n%.0s' {1..512} > "$work/many/$n"
  done
  for pass in 1 2; do
    result=$(python3 -I -c '
import runpy, sys
from pathlib import Path
sys.dont_write_bytecode = True
sys.argv = sys.argv[1:]
sys.path.insert(0, str(Path(sys.argv[0]).resolve().parent))
from delegation import plumbing
plumbing.FILE_LIMIT = 1024
plumbing.TREE_LIMIT = 128 * plumbing.FILE_LIMIT
runpy.run_path(sys.argv[0], run_name="__main__")
' "$helper" collect "$state" <<< "$handle")
    if [ "$pass" -eq 1 ]; then
      first="$result"
      patch=$(jq -er .patch <<< "$result")
      [ "$(wc -c < "$patch")" -gt $((256 * 1024)) ]
    else
      [ "$result" = "$first" ]
    fi
  done
  [ "$(caller_state)" = "$before" ]
}

@test "a caller on a branch without commits can still resume and collect worker changes" {
  capture
  printf 'worker\n' >> "$work/code.txt"
  git checkout -q --orphan unborn
  jq -e '.status=="resumed" and .caller=="changed-or-unreadable"' <<< "$(call_helper resume "$handle")"
  collected=$(call_helper collect "$handle")
  jq -e '.changedPaths==["code.txt"] and .caller=="changed-or-unreadable"' <<< "$collected"
  grep -Fx '+worker' "$(jq -r .patch <<< "$collected")"
  printf 'working\n' > "$work/code.txt"
  blocked stale-input cleanup "$handle"
  [ -d "$work" ]
}

@test "known tool caches never block collection or reach the patch, but lookalikes still block" {
  capture
  printf 'worker\n' >> "$work/code.txt"
  for cache in .pytest_cache tests/.ruff_cache .mypy_cache; do
    mkdir -p "$work/$cache/v"
    printf '# Created automatically.\n*\n' > "$work/$cache/.gitignore"
    printf 'generated\n' > "$work/$cache/v/nodeids"
  done
  collected=$(call_helper collect "$handle")
  jq -e '.ignoredCount==6 and .changedPaths==["code.txt"]' <<< "$collected"
  blocked worker-changes cleanup "$handle"
  printf '*\n!v\n' > "$work/.pytest_cache/.gitignore"
  blocked unsupported-policy-file collect "$handle"
  printf '*\n' > "$work/.pytest_cache/.gitignore"
  mkdir "$work/cache"
  printf '*\n' > "$work/cache/.gitignore"
  blocked unsupported-policy-file collect "$handle"
  [ "$(caller_state)" = "$before" ]
}

@test "a cache directory with committed files keeps its policy check" {
  mkdir .pytest_cache
  printf 'tracked\n' > .pytest_cache/notes
  git add .pytest_cache/notes
  git commit -qm 'tracked cache file' -- .pytest_cache/notes
  capture
  printf '*\n' > "$work/.pytest_cache/.gitignore"
  printf 'worker\n' > "$work/.pytest_cache/added"
  blocked unsupported-policy-file collect "$handle"
}

@test "a worker reset to the pinned commit can be collected and cleaned up, a moved commit cannot" {
  capture
  printf 'worker\n' >> "$work/code.txt"
  git -C "$work" add code.txt
  git -C "$work" reset -q
  collected=$(call_helper collect "$handle")
  jq -e '.changedPaths==["code.txt"]' <<< "$collected"
  printf 'working\n' > "$work/code.txt"
  call_helper cleanup "$handle"
  [ ! -e "$work" ]
  [ "$(caller_state)" = "$before" ]

  task='moved'
  capture
  git -C "$work" commit -q --allow-empty -m 'worker commit'
  git -C "$work" reset -q --soft HEAD~
  blocked worker-busy collect "$handle"
  blocked worker-busy cleanup "$handle"
  git -C "$work" reflog | grep -F 'worker commit'
}

@test "a committed relative link may climb to a regular file inside the tree only" {
  mkdir -p docs/deep
  ln -s ../../code.txt docs/deep/up
  git add docs
  git commit -qm 'relative link' -- docs
  capture
  [ "$(readlink "$work/docs/deep/up")" = ../../code.txt ]
  [ "$(cat "$work/docs/deep/up")" = working ]
  printf 'worker\n' >> "$work/local.txt"
  jq -e '.changedPaths==["local.txt"]' <<< "$(call_helper collect "$handle")"
  for target in ../../../code.txt ../deep/../../code.txt ../deep /etc/hosts; do
    ln -sfn "$target" docs/deep/up
    git commit -qm 'other link' -- docs
    task="link $target"
    approve_preview
    run call_helper capture "$approved"
    [ "$status" -eq 1 ]
    jq -e '.reason=="unsafe-symlink" or .reason=="unsafe-path"' <<< "$output"
  done
}
