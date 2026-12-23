#!/usr/bin/env bats
# Content-pinning tests for commands/linear/delegate.md — the provider-neutral
# remote-agent refactor. delegate.md has no shell library to source (it's a
# markdown command body), so this suite asserts directly against the file's
# text and structure via grep/line-number checks. This is the FIRST test
# suite for yellow-linear — added as regression coverage for a refactor that
# previously had zero content-pinning tests.
#
# Run from the plugin directory: `bats tests/`

setup() {
  PLUGIN_DIR="$(cd "$(dirname "$BATS_TEST_FILENAME")/.." && pwd)"
  DELEGATE_MD="$PLUGIN_DIR/commands/linear/delegate.md"
}

@test "delegate.md exists" {
  [ -f "$DELEGATE_MD" ]
}

@test "never references the Devin API host directly" {
  run grep -F 'api.devin.ai' "$DELEGATE_MD"
  [ "$status" -eq 1 ]
}

@test "never validates a Devin credential's format (no cog_ token regex)" {
  # DEVIN_SERVICE_USER_TOKEN/DEVIN_ORG_ID may legitimately appear as a
  # presence check feeding the remote-agent tooling probe (see Step 3) —
  # what must be absent is the old dedicated FORMAT validation regex.
  run grep -F 'cog_' "$DELEGATE_MD"
  [ "$status" -eq 1 ]
}

@test "no dedicated Devin token/org-id format-validation step" {
  run grep -E 'Validate (token format|org ID)' "$DELEGATE_MD"
  [ "$status" -eq 1 ]
}

@test "never curls a remote-agent provider directly" {
  run grep -E '\bcurl\b' "$DELEGATE_MD"
  [ "$status" -eq 1 ]
}

@test "routes the Devin path through the existing /devin:delegate command" {
  run grep -F 'devin:delegate' "$DELEGATE_MD"
  [ "$status" -eq 0 ]
}

@test "provider resolution step appears before the launch step" {
  resolve_line=$(grep -n '^### Step 3: Resolve the Provider' "$DELEGATE_MD" | head -1 | cut -d: -f1)
  launch_line=$(grep -n '^### Step 7: Launch' "$DELEGATE_MD" | head -1 | cut -d: -f1)
  [ -n "$resolve_line" ]
  [ -n "$launch_line" ]
  [ "$resolve_line" -lt "$launch_line" ]
}

@test "provider resolution step appears before the Linear status transition" {
  resolve_line=$(grep -n '^### Step 3: Resolve the Provider' "$DELEGATE_MD" | head -1 | cut -d: -f1)
  transition_line=$(grep -n '^### Step 9: Update Status' "$DELEGATE_MD" | head -1 | cut -d: -f1)
  [ -n "$resolve_line" ]
  [ -n "$transition_line" ]
  [ "$resolve_line" -lt "$transition_line" ]
}

@test "the launch confirm (Step 6) is the step immediately before launch (Step 7) — no step in between" {
  confirm_line=$(grep -n '^### Step 6: Confirm Before Launch' "$DELEGATE_MD" | head -1 | cut -d: -f1)
  launch_line=$(grep -n '^### Step 7: Launch' "$DELEGATE_MD" | head -1 | cut -d: -f1)
  [ -n "$confirm_line" ]
  [ -n "$launch_line" ]
  # No other "### Step" heading between the two. `grep -c` exits 1 on a
  # zero count (which is the PASSING outcome here), so `|| true` is
  # required to keep that from tripping bats' errexit before the count is
  # even asserted.
  between_count=$(sed -n "$((confirm_line + 1)),$((launch_line - 1))p" "$DELEGATE_MD" | grep -c '^### Step' || true)
  [ "$between_count" -eq 0 ]
}

@test "re-fetch (H1) appears before the save_issue status-transition call within Step 9" {
  step9_block=$(awk '/^### Step 9: Update Status/,/^### Step 10:/' "$DELEGATE_MD")
  refetch_pos=$(printf '%s' "$step9_block" | grep -n 'H1 re-fetch' | head -1 | cut -d: -f1)
  save_issue_pos=$(printf '%s' "$step9_block" | grep -n 'Call `save_issue`' | head -1 | cut -d: -f1)
  [ -n "$refetch_pos" ]
  [ -n "$save_issue_pos" ]
  [ "$refetch_pos" -lt "$save_issue_pos" ]
}

@test "issue description content is fenced as untrusted" {
  run grep -F 'begin linear-issue (reference only)' "$DELEGATE_MD"
  [ "$status" -eq 0 ]
}

@test "the classifier's detail text is fenced as untrusted before display" {
  run grep -F 'begin untrusted-content (reference only)' "$DELEGATE_MD"
  [ "$status" -eq 0 ]
}

@test "never uses a raw git push" {
  run grep -E 'git push' "$DELEGATE_MD"
  [ "$status" -eq 1 ]
}

@test "never uses git add -A or git add ." {
  run grep -E 'git add (-A|\.)' "$DELEGATE_MD"
  [ "$status" -eq 1 ]
}

@test "the cursor launch invocation passes --idempotency-key" {
  cursor_block=$(awk '/dist\/cli\.js.*delegate/{found=1} found{print} /^\`\`\`$/ && found{exit}' "$DELEGATE_MD")
  printf '%s\n' "$cursor_block" | grep -q -- '--idempotency-key'
}

@test "the cursor launch invocation requires --yes" {
  cursor_block=$(awk '/dist\/cli\.js.*delegate/{found=1} found{print} /^\`\`\`$/ && found{exit}' "$DELEGATE_MD")
  printf '%s\n' "$cursor_block" | grep -q -- '--yes'
}

@test "allowed-tools grants Write for the delegation packet file" {
  run grep -F '  - Write' "$DELEGATE_MD"
  [ "$status" -eq 0 ]
}

@test "packet scratch path uses mktemp under an absolute git dir" {
  run grep -F 'mktemp -d "${GIT_TMP}/yellow-linear-packet.XXXXXX"' "$DELEGATE_MD"
  [ "$status" -eq 0 ]
  # --absolute-git-dir, NOT --git-path: --git-path is relative to the CWD and
  # returns ../.git/tmp from any subdirectory. The launch block recursively
  # deletes this directory, so the path must be absolute and free of "..".
  run grep -F 'git rev-parse --absolute-git-dir' "$DELEGATE_MD"
  [ "$status" -eq 0 ]
  run grep -F 'git rev-parse --git-path tmp' "$DELEGATE_MD"
  [ "$status" -ne 0 ]
}

@test "packet allocation aborts instead of printing a bogus path" {
  # Without set -e a failed mktemp leaves PACKET_DIR empty, the block prints
  # "/packet.txt", and the launch block's recursive cleanup then targets "/".
  alloc_block=$(awk '/Then allocate a unique packet path/,/Write the packet verbatim/' "$DELEGATE_MD")
  printf '%s\n' "$alloc_block" | grep -qF 'set -euo pipefail'
}

@test "launch metadata is substituted into single quotes, never double" {
  # Substitution happens before this block's own checks run. In double quotes
  # bash expands $(...) at assignment time, so validation would only reject a
  # value whose payload had already executed. Single quotes keep it inert text.
  launch_block=$(awk '/^### Step 7: Launch/,/^### Step 8:/' "$DELEGATE_MD")
  printf '%s\n' "$launch_block" | grep -qF "ISSUE_ID='YELLOW_TODO_issue_id'"
  printf '%s\n' "$launch_block" | grep -qF "DELEGATION_REV='YELLOW_TODO_delegation_rev'"
  printf '%s\n' "$launch_block" | grep -qF "PACKET_FILE='YELLOW_TODO_packet_path_from_path_step'"
  run grep -F 'ISSUE_ID="YELLOW_TODO' "$DELEGATE_MD"
  [ "$status" -ne 0 ]
  run grep -F 'DELEGATION_REV="YELLOW_TODO' "$DELEGATE_MD"
  [ "$status" -ne 0 ]
  run grep -F 'PACKET_FILE="YELLOW_TODO' "$DELEGATE_MD"
  [ "$status" -ne 0 ]
}

@test "cleanup target is shape-checked before the recursive delete" {
  # dirname "/packet.txt" is "/" and dirname "packet.txt" is "."; the EXIT trap
  # would delete either wholesale, so only an allocated packet path is accepted.
  launch_block=$(awk '/^### Step 7: Launch/,/^### Step 8:/' "$DELEGATE_MD")
  printf '%s\n' "$launch_block" | grep -qF '/*/yellow-linear-packet.??????/packet.txt'
  printf '%s\n' "$launch_block" | grep -qF 'is not an allocated packet path'
}

@test "packet scratch directory is removed via trap on all exit paths" {
  run grep -F 'trap cleanup EXIT' "$DELEGATE_MD"
  [ "$status" -eq 0 ]
  run grep -F "trap 'exit 130' INT" "$DELEGATE_MD"
  [ "$status" -eq 0 ]
  run grep -F "trap 'exit 143' TERM" "$DELEGATE_MD"
  [ "$status" -eq 0 ]
}

@test "idempotency key uses canonical CURSOR_REPO_URL" {
  launch_block=$(awk '/^### Step 7: Launch/,/^### Step 8:/' "$DELEGATE_MD")
  printf '%s\n' "$launch_block" | grep -q 'IDEMPOTENCY_INPUT="${CURSOR_REPO_URL}'
}

@test "launch block re-reads git remote and branch instead of template substitution" {
  launch_block=$(awk '/^### Step 7: Launch/,/^### Step 8:/' "$DELEGATE_MD")
  printf '%s\n' "$launch_block" | grep -q 'git remote get-url origin'
  printf '%s\n' "$launch_block" | grep -q 'git branch --show-current'
  run grep -F 'YELLOW_TODO_repository_remote_url' "$DELEGATE_MD"
  [ "$status" -eq 1 ]
}

@test "resolves sibling plugin roots via installPath, never via a relative .. guess" {
  run grep -F 'installPath' "$DELEGATE_MD"
  [ "$status" -eq 0 ]
  # The specific broken pattern this refactor deliberately avoids.
  run grep -F 'CLAUDE_PLUGIN_ROOT}/../yellow-cursor' "$DELEGATE_MD"
  [ "$status" -eq 1 ]
}

@test "resolve_plugin_root filters project/local rows to the current repository" {
  run grep -F 'row.projectPath === projectPath' "$DELEGATE_MD"
  [ "$status" -eq 0 ]
}

@test "--provider documented as overriding only the CONFLICT state" {
  run grep -F 'CONFLICT' "$DELEGATE_MD"
  [ "$status" -eq 0 ]
  # The sentence wraps across markdown lines, so normalize whitespace
  # before matching rather than requiring a single-line hit.
  normalized=$(tr '\n' ' ' < "$DELEGATE_MD")
  printf '%s' "$normalized" | grep -q -- 'ONLY.*state.*--provider.*may override'
}

@test "--provider accepts exactly cursor, devin, jules, or agy" {
  run grep -F 'is exactly `cursor`, `devin`, `jules`, or `agy`' "$DELEGATE_MD"
  [ "$status" -eq 0 ]
  run grep -F "argument-hint: '[issue-id] [--provider cursor|devin|jules|agy]'" "$DELEGATE_MD"
  [ "$status" -eq 0 ]
}

@test "READY_AGY maps to the agy provider, and --provider agy needs localAgent.ready" {
  providers_block=$(awk '/<!-- linear-delegate-providers:start -->/,/<!-- linear-delegate-providers:end -->/' "$DELEGATE_MD")
  printf '%s\n' "$providers_block" | grep -qF '**`READY_AGY`** → provider = `agy`'
  normalized=$(tr '\n' ' ' < "$DELEGATE_MD")
  printf '%s' "$normalized" | grep -qF 'use provider = `agy` when `classification.localAgent.ready` is `true`'
}

@test "Step 3 probes the yellow-agy CLI and passes it to the classifier" {
  run grep -F 'YELLOW_AGY_ROOT=$(resolve_plugin_root yellow-agy dist/cli.js)' "$DELEGATE_MD"
  [ "$status" -eq 0 ]
  run grep -F '"$TOOLING_JULES" "$TOOLING_AGY")' "$DELEGATE_MD"
  [ "$status" -eq 0 ]
}

@test "after the Jules cutoff, READY_JULES points the user to yellow-agy" {
  providers_block=$(awk '/<!-- linear-delegate-providers:start -->/,/<!-- linear-delegate-providers:end -->/' "$DELEGATE_MD")
  printf '%s\n' "$providers_block" | grep -qF '`20261111`'
  printf '%s\n' "$providers_block" | grep -qF 'pass `--provider agy`'
}

@test "the agy branch launches through the yellow-agy CLI with a packet file and a request id" {
  block=$(awk '/^```bash$/{buf="";inb=1;next} /^```$/{if(inb && buf ~ /NEW_BRANCH=/){printf "%s", buf; exit} inb=0;next} inb{buf=buf $0 "\n"}' "$DELEGATE_MD")
  [ -n "$block" ]
  printf '%s\n' "$block" | grep -qF 'CLI="${YELLOW_AGY_ROOT}/dist/cli.js"'
  printf '%s\n' "$block" | grep -qF -- '--prompt-file "$PACKET_FILE" --request-id "$REQUEST_ID")'
  # Git Bash must not rewrite the WSL repo path on its way to node.
  printf '%s\n' "$block" | grep -qF 'OUTPUT=$(MSYS_NO_PATHCONV=1 node "$CLI" delegate'
  printf '%s\n' "$block" | grep -qF "PACKET_FILE='YELLOW_TODO_packet_path_from_path_step'"
  # agy never pushes and this command never writes a grant.
  ! printf '%s\n' "$block" | grep -qE 'git push|authorize --repo "\$'
}

agy_block_script() {
  block=$(awk '/^```bash$/{buf="";inb=1;next} /^```$/{if(inb && buf ~ /NEW_BRANCH=/){printf "%s", buf; exit} inb=0;next} inb{buf=buf $0 "\n"}' "$DELEGATE_MD")
  repo="$BATS_TEST_TMPDIR/repo"
  mkdir -p "$repo" "$BATS_TEST_TMPDIR/bin" "$BATS_TEST_TMPDIR/agy/dist"
  git -C "$repo" init -q -b main
  mkdir -p "$repo/.git/tmp"
  packet_dir=$(mktemp -d "$repo/.git/tmp/yellow-linear-packet.XXXXXX")
  printf 'packet body\n' > "$packet_dir/packet.txt"
  printf '[{"id":"yellow-agy@yellow-plugins","scope":"user","enabled":true,"installPath":"%s"}]\n' "$BATS_TEST_TMPDIR/agy" > "$BATS_TEST_TMPDIR/plugins.json"
  printf '#!/bin/sh\ncat "%s"\n' "$BATS_TEST_TMPDIR/plugins.json" > "$BATS_TEST_TMPDIR/bin/claude"
  chmod +x "$BATS_TEST_TMPDIR/bin/claude"
  script="$BATS_TEST_TMPDIR/block.sh"
  printf '%s\n' "$block" \
    | sed -e "s|^ISSUE_ID=.*|ISSUE_ID='ENG-7'|" \
          -e "s|^DELEGATION_REV=.*|DELEGATION_REV='2'|" \
          -e "s|^PACKET_FILE=.*|PACKET_FILE='$packet_dir/packet.txt'|" > "$script"
}

@test "agy block: a grant refusal prints the owner's authorize line and removes the packet" {
  agy_block_script
  cat > "$BATS_TEST_TMPDIR/agy/dist/cli.js" <<'JS'
require('fs').writeFileSync(process.env.ARGV_OUT, JSON.stringify(process.argv.slice(2)));
process.stdout.write(JSON.stringify({ ok: false, operation: 'delegate', error: { code: 'AGY_AUTHORITY_DENIED', message: 'no grant', recoveryAction: 'authorize' } }) + '\n');
process.exitCode = 2;
JS
  cd "$repo"
  ARGV_OUT="$BATS_TEST_TMPDIR/argv.json" PATH="$BATS_TEST_TMPDIR/bin:$PATH" run bash "$script"
  [ "$status" -eq 0 ]
  [[ "$output" == *"branch=agy/ENG-7-r2"* ]]
  [[ "$output" == *"  MSYS_NO_PATHCONV=1 node '"*"' authorize --repo '$repo' --branch 'agy/ENG-7-*'"* ]]
  [ ! -e "$packet_dir" ]
  argv=$(cat "$BATS_TEST_TMPDIR/argv.json")
  [[ "$argv" == '["delegate","--repo","'"$repo"'","--branch","agy/ENG-7-r2","--base","main","--remote","origin","--prompt-file","'"$packet_dir"'/packet.txt","--request-id","linear-'* ]]
}

@test "agy block: a created task prints its id and fences the plan" {
  agy_block_script
  cat > "$BATS_TEST_TMPDIR/agy/dist/cli.js" <<'JS'
process.stdout.write(JSON.stringify({ ok: true, operation: 'delegate', localId: 'at-1', state: 'PLAN_PENDING', requiresAttention: true, plan: { summary: 'do it' } }) + '\n');
JS
  cd "$repo"
  PATH="$BATS_TEST_TMPDIR/bin:$PATH" run bash "$script"
  [ "$status" -eq 0 ]
  [[ "$output" == *'"localId":"at-1"'* ]]
  [[ "$output" == *"PLAN_PENDING"* ]]
  [[ "$output" != *"authorize --repo"* ]]
  [[ "$output" == *"--- begin untrusted-content"* ]]
  [ ! -e "$packet_dir" ]
}

@test "agy block: output that is not a JSON envelope stops with an error" {
  agy_block_script
  printf 'process.exitCode = 1;\n' > "$BATS_TEST_TMPDIR/agy/dist/cli.js"
  cd "$repo"
  PATH="$BATS_TEST_TMPDIR/bin:$PATH" run bash "$script"
  [ "$status" -ne 0 ]
  [[ "$output" == *"agy returned no usable result (exit=1)"* ]]
}

@test "agy block: an unallocated packet path is refused before anything runs" {
  agy_block_script
  sed -i "s|^PACKET_FILE=.*|PACKET_FILE='/tmp/packet.txt'|" "$script"
  cd "$repo"
  PATH="$BATS_TEST_TMPDIR/bin:$PATH" run bash "$script"
  [ "$status" -ne 0 ]
  [[ "$output" == *"not an allocated packet path"* ]]
}

@test "agy block: a WSL UNC clone path becomes the WSL path, a drive path never reaches the CLI" {
  agy_block_script
  cat > "$BATS_TEST_TMPDIR/agy/dist/cli.js" <<'JS'
require('fs').writeFileSync(process.env.ARGV_OUT, JSON.stringify(process.argv.slice(2)));
process.stdout.write(JSON.stringify({ ok: true, operation: 'delegate', localId: 'at-2', state: 'PLAN_PENDING' }) + '\n');
JS
  cd "$repo"
  printf '#!/bin/sh\nprintf "%%s\\r\\n" "${FAKE_DISTRO:-Ubuntu-24.04}"\n' > "$BATS_TEST_TMPDIR/bin/wsl.exe"
  chmod +x "$BATS_TEST_TMPDIR/bin/wsl.exe"
  sed "s|^repo_root=\$(git rev-parse.*|repo_root='//wsl.localhost/Ubuntu-24.04/home/k/proj'|" "$script" > "$BATS_TEST_TMPDIR/unc.sh"
  ARGV_OUT="$BATS_TEST_TMPDIR/argv.json" PATH="$BATS_TEST_TMPDIR/bin:$PATH" run bash "$BATS_TEST_TMPDIR/unc.sh"
  [ "$status" -eq 0 ]
  [[ "$(cat "$BATS_TEST_TMPDIR/argv.json")" == '["delegate","--repo","/home/k/proj",'* ]]
  # A clone in another distro than agy's is refused before the CLI runs.
  rm -f "$BATS_TEST_TMPDIR/argv.json"
  mkdir -p "$packet_dir" && printf 'packet body\n' > "$packet_dir/packet.txt"
  FAKE_DISTRO=Debian ARGV_OUT="$BATS_TEST_TMPDIR/argv.json" PATH="$BATS_TEST_TMPDIR/bin:$PATH" run bash "$BATS_TEST_TMPDIR/unc.sh"
  [ "$status" -ne 0 ]
  [[ "$output" == *'is in WSL distro "Ubuntu-24.04" but agy runs in "Debian"'* ]]
  [ ! -e "$BATS_TEST_TMPDIR/argv.json" ]
  sed "s|^repo_root=\$(git rev-parse.*|repo_root='C:/Users/k/proj'|" "$script" > "$BATS_TEST_TMPDIR/drive.sh"
  rm -f "$BATS_TEST_TMPDIR/argv.json"
  ARGV_OUT="$BATS_TEST_TMPDIR/argv.json" PATH="$BATS_TEST_TMPDIR/bin:$PATH" run bash "$BATS_TEST_TMPDIR/drive.sh"
  [ "$status" -ne 0 ]
  [ ! -e "$BATS_TEST_TMPDIR/argv.json" ]
}

@test "a FAILED agy task goes on to a Failed comment so the next run gets a new revision" {
  grep -qF 'with a `localId` and state `FAILED`' "$DELEGATE_MD"
  grep -qF 'continue to Step 8 with `**Status:** Failed' "$DELEGATE_MD"
  grep -qF '`**Status:** Failed (<code>)` instead.' "$DELEGATE_MD"
}

@test "READY_JULES maps to the jules provider inside the marked decision list" {
  providers_block=$(awk '/<!-- linear-delegate-providers:start -->/,/<!-- linear-delegate-providers:end -->/' "$DELEGATE_MD")
  printf '%s\n' "$providers_block" | grep -qF '**`READY_JULES`** → provider = `jules`'
  printf '%s\n' "$providers_block" | grep -qF '`cursor`, `devin`, or `jules`'
}

@test "the jules branch launches through the yellow-jules CLI, and only with a --grant-id" {
  jules_block=$(awk '/^\*\*Jules\.\*\*/{found=1} found{print} /^\*\*Devin\*\*/ && found{exit}' "$DELEGATE_MD")
  [ -n "$jules_block" ]
  # The live path: dry-run first, then a real delegate that carries the grant.
  printf '%s\n' "$jules_block" | grep -qF 'delegate --repo "$REPO_PATH"'
  printf '%s\n' "$jules_block" | grep -qF -- '--dry-run)'
  printf '%s\n' "$jules_block" | grep -qF -- '--grant-id "$GRANT_ID")'
  printf '%s\n' "$jules_block" | grep -qF -- '--request-id "$REQUEST_ID"'
  # A clean failure must not spend the id forever: both calls advance past failed records.
  [ "$(printf '%s\n' "$jules_block" | grep -cF -- '--request-id "$REQUEST_ID" --retry-failed')" -eq 2 ]
  # The CLI comes from the resolved plugin root, never a relative guess.
  printf '%s\n' "$jules_block" | grep -qF 'CLI="${YELLOW_JULES_ROOT}/dist/cli.js"'
  # The old fail-closed stub is gone.
  run grep -F 'Jules delegation is not available yet' "$DELEGATE_MD"
  [ "$status" -eq 1 ]
}

@test "the jules branch previews the covering grant and confirms with AskUserQuestion before launching" {
  jules_block=$(awk '/^\*\*Jules\.\*\*/{found=1} found{print} /^\*\*Devin\*\*/ && found{exit}' "$DELEGATE_MD")
  printf '%s\n' "$jules_block" | grep -qF '`AskUserQuestion`: "Launch this Jules session'
  printf '%s\n' "$jules_block" | grep -qF 'MODE='"'"'launch'"'"''
  # The launch path is only reachable behind MODE=launch, after the confirmation.
  printf '%s\n' "$jules_block" | grep -qF 'if [ "$MODE" = "launch" ]; then'
  printf '%s\n' "$jules_block" | grep -qF 'plan approval is required'  || printf '%s\n' "$jules_block" | grep -qF 'Plan approval is required'
}

@test "the jules launch is bound to the confirmed dry run's remote and branch" {
  jules_block=$(awk '/^\*\*Jules\.\*\*/{found=1} found{print} /^\*\*Devin\*\*/ && found{exit}' "$DELEGATE_MD")
  printf '%s\n' "$jules_block" | grep -qF "DRY_RUN_BINDING='YELLOW_TODO_binding_from_dry_run_or_empty'"
  # The binding covers repo, branch, issue, revision, packet bytes and grant.
  printf '%s\n' "$jules_block" | grep -qF '${REPO_PATH}|${BRANCH}|${ISSUE_ID}|${DELEGATION_REV}|${PACKET_SHA}|${1}'
  printf '%s\n' "$jules_block" | grep -qF 'PACKET_SHA=$(printf '"'"'%s'"'"' "$PROMPT" | bind_hash)'
  printf '%s\n' "$jules_block" | grep -qF 'BINDING=$(make_binding "$GRANT_ID")'
  printf '%s\n' "$jules_block" | grep -qF "printf 'binding=%s\\n' \"\$(make_binding \"\$FOUND\")\""
  # The dispatched prompt is the hashed variable, not a second read of the file.
  printf '%s\n' "$jules_block" | grep -qF '"--prompt=$PROMPT"'
  ! printf '%s\n' "$jules_block" | grep -qF '"--prompt=$(cat'
  printf '%s\n' "$jules_block" | grep -qF "grep -qE '^[0-9a-f]{64}\$'"
  printf '%s\n' "$jules_block" | grep -qF 'if [ "$DRY_RUN_BINDING" != "$BINDING" ]; then'
  printf '%s\n' "$jules_block" | grep -qF 'ask for confirmation again'
  # Remote and branch are still never substituted into the template.
  ! printf '%s\n' "$jules_block" | grep -qE "(REPO_URL|REPO_PATH|BRANCH)='YELLOW_TODO"
  # The comparison precedes the launch call.
  cmp_line=$(printf '%s\n' "$jules_block" | grep -nF 'if [ "$DRY_RUN_BINDING" != "$BINDING" ]' | head -1 | cut -d: -f1)
  launch_line=$(printf '%s\n' "$jules_block" | grep -nF -- '--grant-id "$GRANT_ID")' | head -1 | cut -d: -f1)
  [ -n "$cmp_line" ] && [ -n "$launch_line" ] && [ "$cmp_line" -lt "$launch_line" ]
}

@test "with no covering grant the jules branch prints the terminal authorize command and sends nothing" {
  jules_block=$(awk '/^\*\*Jules\.\*\*/{found=1} found{print} /^\*\*Devin\*\*/ && found{exit}' "$DELEGATE_MD")
  printf '%s\n' "$jules_block" | grep -qF 'grant_id=NONE'
  printf '%s\n' "$jules_block" | grep -qF 'authorize --repo %s --branch %s --task-ref %s --operations create,approve,reply --owner YOUR_NAME'
  printf '%s\n' "$jules_block" | grep -qF 'separate terminal window'
  printf '%s\n' "$jules_block" | grep -qF 'Do not try to run `authorize` yourself'
  # The refusal path ends before any launch and posts no Linear comment.
  printf '%s\n' "$jules_block" | grep -qF 'no Linear comment is posted'
}

@test "the jules grant selection skips a grant with an unreconciled deviation" {
  jules_block=$(awk '/^\*\*Jules\.\*\*/{found=1} found{print} /^\*\*Devin\*\*/ && found{exit}' "$DELEGATE_MD")
  printf '%s\n' "$jules_block" | grep -qF 'and (.unreconciledDeviation | not)'
  # Run the real selection program: the blocked grant expires last but must lose.
  program=$(printf '%s\n' "$jules_block" | awk -v q="'" '/^FOUND=\$\(/{f=1; sub(/.*\x27/, "")} f{ if (substr($0, length($0) - 1) == q ")") {print substr($0, 1, length($0) - 2); exit} print }')
  grant='{"repository":"o/r","operations":["create"],"taskRefs":["T-1"],"branchPattern":"b","revoked":false,"expired":false,"maxActiveSessions":2,"maxTotalTasks":5,"usage":{"activeSessionRefs":[],"totalTasks":0}}'
  list=$(jq -n --argjson g "$grant" '{grants: [($g + {grantId:"blocked", expiresAt:"2030-01-02T00:00:00Z", unreconciledDeviation:true}), ($g + {grantId:"usable", expiresAt:"2030-01-01T00:00:00Z", unreconciledDeviation:false})]}')
  run bash -c 'printf "%s" "$1" | jq -r --arg repo o/r --arg branch b --arg task T-1 "$2"' _ "$list" "$program"
  [ "$status" -eq 0 ]
  [ "$output" = "usable" ]
}

@test "the jules branch can only ever run authorize --list, never grant creation" {
  jules_block=$(awk '/^\*\*Jules\.\*\*/{found=1} found{print} /^\*\*Devin\*\*/ && found{exit}' "$DELEGATE_MD")
  # Every executed (node ...) authorize call is --list; creation appears only inside printf text.
  run bash -c 'printf "%s\n" "$1" | grep -E "^[[:space:]]*[A-Z_]+=\$\(node .* authorize " | grep -v -- "--list"' _ "$jules_block"
  [ "$status" -eq 1 ]
  run bash -c 'printf "%s\n" "$1" | grep -E "^[[:space:]]*node .* authorize "' _ "$jules_block"
  [ "$status" -eq 1 ]
}

@test "the jules branch never talks to the vendor API directly" {
  jules_block=$(awk '/^\*\*Jules\.\*\*/{found=1} found{print} /^\*\*Devin\*\*/ && found{exit}' "$DELEGATE_MD")
  run bash -c 'printf "%s\n" "$1" | grep -E "curl|jules\.googleapis|JULES_API_KEY"' _ "$jules_block"
  [ "$status" -eq 1 ]
  run grep -F 'jules.googleapis.com' "$DELEGATE_MD"
  [ "$status" -eq 1 ]
}

@test "the jules branch checks the branch exists on origin and the remote is github.com" {
  jules_block=$(awk '/^\*\*Jules\.\*\*/{found=1} found{print} /^\*\*Devin\*\*/ && found{exit}' "$DELEGATE_MD")
  printf '%s\n' "$jules_block" | grep -qF 'git ls-remote --exit-code --heads origin "refs/heads/$BRANCH"'
  printf '%s\n' "$jules_block" | grep -qF 'https://github.com/*) REPO_PATH='
  printf '%s\n' "$jules_block" | grep -qF 'git@github.com:*) REPO_PATH='
}

@test "the jules branch substitutes values into single quotes and shape-checks the packet path" {
  jules_block=$(awk '/^\*\*Jules\.\*\*/{found=1} found{print} /^\*\*Devin\*\*/ && found{exit}' "$DELEGATE_MD")
  printf '%s\n' "$jules_block" | grep -qF "ISSUE_ID='YELLOW_TODO_issue_id'"
  printf '%s\n' "$jules_block" | grep -qF "PACKET_FILE='YELLOW_TODO_packet_path_from_path_step'"
  printf '%s\n' "$jules_block" | grep -qF '/*/yellow-linear-packet.??????/packet.txt) ;;'
}

@test "the intro and error table describe the live jules path" {
  run grep -F 'cannot launch yet' "$DELEGATE_MD"
  [ "$status" -eq 1 ]
  run grep -F 'Provider resolves to `jules` and no grant covers the issue' "$DELEGATE_MD"
  [ "$status" -eq 0 ]
  run grep -F 'Jules CLI returns `{ok:false}`' "$DELEGATE_MD"
  [ "$status" -eq 0 ]
  run grep -F 'JULES_UNKNOWN_OUTCOME' "$DELEGATE_MD"
  [ "$status" -eq 0 ]
}

@test "the classifier receives the jules tooling probe" {
  run grep -F 'TOOLING_JULES=$([ -n "$YELLOW_JULES_ROOT" ]' "$DELEGATE_MD"
  [ "$status" -eq 0 ]
  run grep -F '"$TOOLING_CURSOR" "$TOOLING_DEVIN" "$TOOLING_JULES" "$TOOLING_AGY")' "$DELEGATE_MD"
  [ "$status" -eq 0 ]
  run grep -F 'resolve_plugin_root yellow-jules dist/cli.js' "$DELEGATE_MD"
  [ "$status" -eq 0 ]
}

@test "the jules block re-resolves the CLI from installPath instead of a substituted root" {
  jules_block=$(awk '/^\*\*Jules\.\*\*/{found=1} found{print} /^\*\*Devin\*\*/ && found{exit}' "$DELEGATE_MD")
  run bash -c 'printf "%s\n" "$1" | grep -F "YELLOW_TODO_yellow_jules_root"' _ "$jules_block"
  [ "$status" -eq 1 ]
  printf '%s\n' "$jules_block" | grep -qF 'YELLOW_JULES_ROOT=$(resolve_plugin_root yellow-jules dist/cli.js)'
  printf '%s\n' "$jules_block" | grep -qF '_plugin_list_json=$(plugin_list_json "$(git rev-parse --show-toplevel 2>/dev/null)" 2>/dev/null)'
}

@test "the jules block binds the packet to an allocated, unlinked directory under the git scratch root" {
  jules_block=$(awk '/^\*\*Jules\.\*\*/{found=1} found{print} /^\*\*Devin\*\*/ && found{exit}' "$DELEGATE_MD")
  printf '%s\n' "$jules_block" | grep -qF '[ "$PACKET_PARENT_REAL" != "$GIT_TMP_REAL" ]'
  printf '%s\n' "$jules_block" | grep -qF '[ -L "$PACKET_DIR" ]'
  printf '%s\n' "$jules_block" | grep -qF '[ ! -O "$PACKET_DIR" ]'
  printf '%s\n' "$jules_block" | grep -qF '[ -L "$PACKET_FILE" ]'
}

@test "the jules confirmation preview applies the same allocation binding before reading the packet" {
  preview=$(awk '/^\*\*Confirm\.\*\*/{found=1} found{print} /FENCE_TAG ---/ && found{exit}' "$DELEGATE_MD")
  printf '%s\n' "$preview" | grep -qF '[ "$PACKET_PARENT_REAL" != "$GIT_TMP_REAL" ]'
  printf '%s\n' "$preview" | grep -qF '[ -L "$PACKET_DIR" ]'
  printf '%s\n' "$preview" | grep -qF '[ ! -O "$PACKET_DIR" ]'
  printf '%s\n' "$preview" | grep -qF '[ -L "$PACKET_FILE" ]'
  bind_line=$(printf '%s\n' "$preview" | grep -nF '[ -L "$PACKET_FILE" ]' | head -1 | cut -d: -f1)
  jq_line=$(printf '%s\n' "$preview" | grep -n "jq -Rrs 'gsub" | head -1 | cut -d: -f1)
  [ "$bind_line" -lt "$jq_line" ]
}

@test "the jules launch passes the packet as an inline --prompt= so a leading dash is not a flag" {
  run grep -cF '"--prompt=$PROMPT"' "$DELEGATE_MD"
  [ "$status" -eq 0 ]
  [ "$output" -ge 2 ]
  run grep -cF 'PROMPT=$(cat -- "$PACKET_FILE")' "$DELEGATE_MD"
  [ "$status" -eq 0 ]
}

@test "Jules launch preview prints the packet inside a randomized reference-only fence" {
  run grep -F 'begin untrusted-content $FENCE_TAG (reference only)' "$DELEGATE_MD"
  [ "$status" -eq 0 ]
  run grep -F '.[0:500]' "$DELEGATE_MD"
  [ "$status" -eq 1 ]
}

# Runs the Jules confirmation-preview block against a packet of $1 characters
# inside a throwaway git repo (the block binds the packet to .git/tmp).
run_preview_block() {
  local chars="$1" repo block
  repo="$(mktemp -d)"
  git -C "$repo" init -q
  mkdir -p "$repo/.git/tmp"
  local dir
  dir="$(mktemp -d "$repo/.git/tmp/yellow-linear-packet.XXXXXX")"
  PREVIEW_PACKET_DIR="$dir"
  { printf 'HEAD-'; head -c "$chars" /dev/zero | tr '\0' 'x'; printf 'TAIL-MARKER'; } > "$dir/packet.txt"
  block="$(awk '
    /PACKET_FILE=.YELLOW_TODO_packet_file./ { found=1 }
    found { print }
    found && /^```$/ { exit }
  ' "$DELEGATE_MD" | sed '$d' | sed "s#YELLOW_TODO_packet_file#$dir/packet.txt#")"
  cd "$repo"
  run bash -c "$block"
}

@test "Jules launch preview prints a packet longer than 500 characters in full" {
  run_preview_block 1500
  [ "$status" -eq 0 ]
  [[ "$output" == *"TAIL-MARKER"* ]]
}

@test "Jules launch preview refuses a packet too long to show in full" {
  run_preview_block 20001
  [ "$status" -eq 1 ]
  [[ "$output" == *"cannot be confirmed"* ]]
  [[ "$output" != *"TAIL-MARKER"* ]]
}

# Like run_preview_block, with $1 written to the packet verbatim (printf escapes).
run_preview_block_text() {
  local text="$1" repo block dir
  repo="$(mktemp -d)"
  git -C "$repo" init -q
  mkdir -p "$repo/.git/tmp"
  dir="$(mktemp -d "$repo/.git/tmp/yellow-linear-packet.XXXXXX")"
  PREVIEW_PACKET_DIR="$dir"
  printf "$text" > "$dir/packet.txt"
  block="$(awk '
    /PACKET_FILE=.YELLOW_TODO_packet_file./ { found=1 }
    found { print }
    found && /^```$/ { exit }
  ' "$DELEGATE_MD" | sed '$d' | sed "s#YELLOW_TODO_packet_file#$dir/packet.txt#")"
  cd "$repo"
  run bash -c "$block"
}

@test "Jules launch preview refuses a packet holding a bidi or zero-width character" {
  for text in 'Fix it\xe2\x80\xae end' 'Fix\xe2\x80\x8b it' 'Fix\x07 it'; do
    run_preview_block_text "$text"
    [ "$status" -eq 1 ]
    [[ "$output" == *"hidden characters"* ]]
    [[ "$output" != *"packet_sha="* ]]
  done
}

@test "Jules launch preview removes the packet directory when it refuses a packet" {
  for text in 'Fix\xe2\x80\x8b it' 'Fix\x07 it'; do
    run_preview_block_text "$text"
    [ "$status" -eq 1 ]
    [ ! -e "$PREVIEW_PACKET_DIR" ]
  done
  run_preview_block 20001
  [ "$status" -eq 1 ]
  [ ! -e "$PREVIEW_PACKET_DIR" ]
}

@test "Jules launch preview keeps the packet directory after a successful preview" {
  run_preview_block 300
  [ "$status" -eq 0 ]
  [ -f "$PREVIEW_PACKET_DIR/packet.txt" ]
}

@test "Jules launch preview still binds a packet with newlines, tabs and dash runs" {
  run_preview_block_text 'Run --force \xe2\x80\x94 now\n\tindented\n'
  [ "$status" -eq 0 ]
  [[ "$output" == *"packet_sha="* ]]
}

@test "Jules launch preview prints the digest of the exact bytes it showed, from one read" {
  run_preview_block 300
  [ "$status" -eq 0 ]
  expected=$(printf '%s' "HEAD-$(head -c 300 /dev/zero | tr '\0' 'x')TAIL-MARKER" | sha256sum | cut -c1-64)
  [[ "$output" == *"packet_sha=$expected"* ]]
  preview=$(awk '/^\*\*Confirm\.\*\*/{found=1} found{print} /FENCE_TAG ---/ && found{exit}' "$DELEGATE_MD")
  # The packet file is read exactly once in the preview block.
  [ "$(printf '%s\n' "$preview" | grep -cF 'cat -- "$PACKET_FILE"')" -eq 1 ]
  ! printf '%s\n' "$preview" | grep -qE 'jq .*"\$PACKET_FILE"'
}

@test "the Jules launch refuses a packet whose digest differs from the preview's" {
  jules_block=$(awk '/^\*\*Jules\.\*\*/{found=1} found{print} /^\*\*Devin\*\*/ && found{exit}' "$DELEGATE_MD")
  printf '%s\n' "$jules_block" | grep -qF "PREVIEW_PACKET_SHA='YELLOW_TODO_packet_sha_from_preview_or_empty'"
  printf '%s\n' "$jules_block" | grep -qF 'if [ "$PREVIEW_PACKET_SHA" != "$PACKET_SHA" ]; then'
  cmp_line=$(printf '%s\n' "$jules_block" | grep -nF 'if [ "$PREVIEW_PACKET_SHA" != "$PACKET_SHA" ]' | head -1 | cut -d: -f1)
  launch_line=$(printf '%s\n' "$jules_block" | grep -nF 'node "$CLI" delegate --repo "$REPO_PATH" --branch "$BRANCH" --task-ref "$ISSUE_ID" "--prompt=$PROMPT"' | head -1 | cut -d: -f1)
  [ "$cmp_line" -lt "$launch_line" ]
}

@test "Jules block arms a packet-dir EXIT trap after validation and disarms it only once a grant covers the launch" {
  block=$(awk '/^```bash$/{buf="";inb=1;next} /^```$/{if(inb && buf ~ /dry-run_or_launch/){printf "%s", buf; exit} inb=0;next} inb{buf=buf $0 "\n"}' "$DELEGATE_MD")
  arm=$(printf '%s\n' "$block" | grep -nF 'trap cleanup_packet EXIT' | cut -d: -f1 | head -1)
  validated=$(printf '%s\n' "$block" | grep -nF 'is not inside a packet directory allocated under' | cut -d: -f1 | head -1)
  resolve=$(printf '%s\n' "$block" | grep -nF 'claude plugin list --json' | cut -d: -f1 | head -1)
  disarm=$(printf '%s\n' "$block" | grep -nF 'trap - EXIT' | cut -d: -f1 | head -1)
  found=$(printf '%s\n' "$block" | grep -nF "printf 'grant_id=%s" | cut -d: -f1 | head -1)
  [ -n "$arm" ] && [ -n "$disarm" ]
  [ "$arm" -gt "$validated" ]
  [ "$arm" -lt "$resolve" ]
  [ "$disarm" -gt "$found" ]
  [ "$(printf '%s\n' "$block" | grep -cF 'trap - EXIT')" -eq 1 ]
}

@test "Jules block removes the packet directory when it exits early" {
  block=$(awk '/^```bash$/{buf="";inb=1;next} /^```$/{if(inb && buf ~ /dry-run_or_launch/){printf "%s", buf; exit} inb=0;next} inb{buf=buf $0 "\n"}' "$DELEGATE_MD")
  repo="$BATS_TEST_TMPDIR/repo"
  mkdir -p "$repo" "$BATS_TEST_TMPDIR/bin"
  git -C "$repo" init -q
  mkdir -p "$repo/.git/tmp"
  packet_dir=$(mktemp -d "$repo/.git/tmp/yellow-linear-packet.XXXXXX")
  printf 'packet body\n' > "$packet_dir/packet.txt"
  # `claude plugin list` fails: the CLI cannot be resolved, an early exit.
  printf '#!/bin/sh\nexit 1\n' > "$BATS_TEST_TMPDIR/bin/claude"
  chmod +x "$BATS_TEST_TMPDIR/bin/claude"
  script="$BATS_TEST_TMPDIR/block.sh"
  printf '%s\n' "$block" \
    | sed -e "s|^MODE=.*|MODE='dry-run'|" \
          -e "s|^ISSUE_ID=.*|ISSUE_ID='ENG-1'|" \
          -e "s|^DELEGATION_REV=.*|DELEGATION_REV='0'|" \
          -e "s|^PACKET_FILE=.*|PACKET_FILE='$packet_dir/packet.txt'|" \
          -e "s|^GRANT_ID=.*|GRANT_ID=''|" \
          -e "s|^DRY_RUN_BINDING=.*|DRY_RUN_BINDING=''|" \
          -e "s|^PREVIEW_PACKET_SHA=.*|PREVIEW_PACKET_SHA=''|" > "$script"
  cd "$repo"
  PATH="$BATS_TEST_TMPDIR/bin:$PATH" run bash "$script"
  [ "$status" -ne 0 ]
  [ ! -e "$packet_dir" ]
  [ -d "$repo/.git/tmp" ]
}

@test "the Devin hand-off puts its options before the delimiter and the packet after it" {
  devin=$(awk '/^\*\*Devin\*\*:/{on=1} /^\*\*agy\.\*\*/{exit} on' "$DELEGATE_MD" | tr '\n' ' ')
  [[ "$devin" == *'`--tags linear,<issue-id-lowercase> --`, a space, and the packet text'* ]]
}

@test "the packet starts with the issue line, so session titles differ per issue" {
  first=$(awk '/^Build the packet/{f=1} f && on {print; exit} f && /^```text$/{on=1}' "$DELEGATE_MD")
  [ "$first" = 'Issue: <issue-id> — <title>' ]
}

@test "the Devin packet limit leaves room for the context /devin:delegate adds" {
  flat=$(tr '\n' ' ' <"$DELEGATE_MD")
  [[ "$flat" == *'at most 8000 characters, or 7000 for Devin'* ]]
  # The wrapper itself, a 255-character branch and a 300-character remote.
  wrapper=$(grep -E '"(Repository: |Branch: |--- begin repository|\\n--- end repository)' "$PLUGIN_DIR/../yellow-devin/commands/devin/delegate.md" | wc -m)
  [ "$wrapper" -gt 100 ]
  [ $((7000 + wrapper + 255 + 300)) -le 8000 ]
}

@test "--provider together with an issue ID is spelled out" {
  flat=$(tr '\n' ' ' <"$DELEGATE_MD")
  [[ "$flat" == *'may stand before or after the issue ID. Take the flag and its value out; what is left is the issue ID.'* ]]
}

@test "credentials in an https remote reach neither the packet nor the Cursor launch" {
  repo="$BATS_TEST_TMPDIR/creds"
  git init -q "$repo"
  git -C "$repo" remote add origin x
  lines=$(grep -n '^REPO_URL=.*get-url' "$DELEGATE_MD" | head -2 | cut -d: -f2-)
  [ "$(wc -l <<<"$lines")" -eq 2 ]
  while IFS= read -r line; do
    while read -r url want; do
      git -C "$repo" remote set-url origin "$url"
      got=$(cd "$repo" && bash -c "$line"$'\nprintf %s "$REPO_URL"')
      [ "$got" = "$want" ]
    done <<'URLS'
https://user:s3cret@github.com/acme/app.git https://github.com/acme/app.git
https://s3c@ret@github.com/acme/app.git https://github.com/acme/app.git
https://github.com/acme/app.git https://github.com/acme/app.git
git@git.example.com:acme/app.git git@git.example.com:acme/app.git
URLS
  done <<<"$lines"
}

@test "the packet step prints the cleaned origin URL, and no token" {
  repo="$BATS_TEST_TMPDIR/printed"
  git init -q -b main "$repo"
  git -C "$repo" remote add origin https://user:s3cret@github.com/acme/app.git
  block=$(awk '/^### Step 4/{f=1} f && /^```$/{exit} f && on; f && /^```bash$/{on=1}' "$DELEGATE_MD")
  cd "$repo"
  run bash -c "$block"
  [ "$status" -eq 0 ]
  [[ "$output" == *$'\nREPO_URL=https://github.com/acme/app.git\nBRANCH=main\n'* ]]
  [[ "$output" != *s3cret* ]]
  grep -qF 'only from these' "$DELEGATE_MD"
}
