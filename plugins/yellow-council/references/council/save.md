<!-- /council reference, read at Steps 8 and 9 by commands/council/council.md. Moved verbatim from the former single-file command; blocks run under the spine's run context. -->

### Step 8: Confirmation gate (AskUserQuestion)

Saving the report into `docs/council/` must be gated by AskUserQuestion — there
is no batch-size threshold below which confirmation may be skipped. Staging,
state and temp files earlier steps wrote are not gated. Show the user:

- Resolved `$REPORT_PATH` (the `COUNCIL_REPORT_PATH` value Step 6 printed)
- Headline summary (one line)
- Two-line synthesis preview (from `SYNTHESIS_MD`, or read 7c's `report.md`)

Use `AskUserQuestion` with these options:

> "Save council report to `<REPORT_PATH>`?" (show repo-relative path)
>
> Options:
>
> - "Save report (Recommended)" — write the file and proceed
> - "Cancel" — skip the file write, exit without saving

If user selects **Cancel**:

```bash
# Self-contained: fresh subprocess, so re-load state inline
# 1 only when THIS run's 5a claimed the synthesis state file (5a printed
# COUNCIL_SYNTH_DIR). Any other value, including this placeholder left
# unsubstituted, leaves the state path alone: after a refused 5a it holds another
# run's capability or the symlink or foreign entry 5a protected, not ours to delete.
SYNTH_STATE_CLAIMED="<1 once 5a printed COUNCIL_SYNTH_DIR for this run, otherwise 0>"
# The path 5a printed as COUNCIL_SYNTH_DIR for this run (leave the placeholder
# when 5a printed nothing). Claimed is not enough to unlink: 5e may have already
# released the file, and another /council may have created a live claim at the
# same path since. The unlink below also requires the file to be this run's
# (its first line equals this path); an unsubstituted placeholder fails closed.
SYNTH_OWN_DIR="<the COUNCIL_SYNTH_DIR value 5a printed for this run>"
# Same function as 5a's, 5b's and 5e's (keep the four in step): rm -rf, then one
# chmod -R u+rwx retry on a real directory we own under the staging root. It has
# no shape check before its first rm -rf, so the caller checks the path first
# (council_synth_dir_is_ours below).
council_rm_synth_dir() {
  local d="${1}"
  rm -rf -- "$d" 2>/dev/null && return 0
  case "$d" in
    *..*|/tmp/council-synth-*/*) return 1 ;;
    /tmp/council-synth-*) ;;
    *) return 1 ;;
  esac
  [ -d "$d" ] && [ ! -L "$d" ] && [ -O "$d" ] || return 1
  chmod -R u+rwx -- "$d" 2>/dev/null
  rm -rf -- "$d" 2>/dev/null
}
# Cancel only (no other fence carries it). True only when ${1} is THIS run's
# staging directory: a /tmp/council-synth-* path with no `..` or extra `/`, a
# state file (${2}) that is a regular non-symlink file we own whose line 1 equals
# ${1} and whose line 2 is a 32-character hex token, a real non-symlink directory
# we own, and a regular non-symlink ${1}/.token whose first line equals that token.
# It runs BEFORE the claim is released: afterwards the state file can no longer
# prove which directory is this run's.
council_synth_dir_is_ours() {
  local d="${1}" f="${2}" sd="" st=""
  case "$d" in
    *..*|/tmp/council-synth-*/*) return 1 ;;
    /tmp/council-synth-*) ;;
    *) return 1 ;;
  esac
  [ -f "$f" ] && [ ! -L "$f" ] && [ -O "$f" ] || return 1
  { IFS= read -r sd && IFS= read -r st; } < "$f" 2>/dev/null || return 1
  [ "$sd" = "$d" ] || return 1
  [ "${#st}" -eq 32 ] || return 1
  case "$st" in
    *[!0-9a-f]*) return 1 ;;
  esac
  [ -d "$d" ] && [ ! -L "$d" ] && [ -O "$d" ] || return 1
  [ -f "$d/.token" ] && [ ! -L "$d/.token" ] || return 1
  [ "$(head -n 1 "$d/.token")" = "$st" ]
}
# 7a's report staging directory, which 7c keeps for Step 9. Substitute the two
# 7a literals when 7a ran; leave both placeholders when it did not (a 5d or 5e
# failure, or a failed 7a), and nothing is touched.
REPORT_FILE="<literal COUNCIL_REPORT_FILE value from 7a, or this placeholder when 7a did not run>"
REPORT_TOKEN="<literal COUNCIL_REPORT_TOKEN value from 7a, or this placeholder when 7a did not run>"
# Same function as 7c's and Step 9's (keep the three in step).
council_report_dir_ok() {
  local d="${1}" suffix
  suffix="${d#/tmp/council-synth-}"
  [ -n "$d" ] && [ "$suffix" != "$d" ] && [ -n "$suffix" ] || return 1
  case "$suffix" in */* | *..*) return 1 ;; esac
  [ -d "$d" ] && [ ! -L "$d" ] && [ -O "$d" ] || return 1
  [ "${#REPORT_TOKEN}" -eq 32 ] || return 1
  case "$REPORT_TOKEN" in *[!0-9a-f]*) return 1 ;; esac
  [ -f "$d/.token" ] && [ ! -L "$d/.token" ] || return 1
  [ "$(head -n 1 "$d/.token")" = "$REPORT_TOKEN" ]
}
# Same function as 5b's (keep the five in step): unlink the state file only when
# it is THIS run's claim (regular, non-symlink, ours, line 1 equals this run's
# directory, token equals that directory's .token while it exists). Missing is
# success; anything else is left alone with a note.
# Residual: the final unlink is by pathname after validation, so a reclaim that
# lands between the check and the `rm` can remove another run's fresh claim;
# narrow, same class as the reclaim race.
council_rm_synth_state() {
  local own_dir="${1}" f="${2}" sd="" st=""
  [ -e "$f" ] || [ -L "$f" ] || return 0
  case "$own_dir" in
    *..*|/tmp/council-synth-*/*) own_dir="" ;;
    /tmp/council-synth-*) ;;
    *) own_dir="" ;;
  esac
  if [ -L "$f" ] || [ ! -f "$f" ] || [ ! -O "$f" ] || [ -z "$own_dir" ] \
    || ! { IFS= read -r sd && IFS= read -r st; } < "$f" 2>/dev/null \
    || [ "$sd" != "$own_dir" ] || [ -L "$sd" ] \
    || { [ -d "$sd" ] && { [ ! -f "$sd/.token" ] || [ -L "$sd/.token" ] || [ "$(head -n 1 "$sd/.token")" != "$st" ]; }; }; then
    printf '[council] Note: leaving %s in place (another run owns it, or it is not this run'\''s claim)\n' "$f" >&2
    return 1
  fi
  rm -f -- "$f" || {
    printf '[council] Warning: could not remove %s\n' "$f" >&2
    return 1
  }
}
# Do NOT `|| exit 1` here: this line sits INSIDE the cleanup section, so
# exiting on it skips the very unlinks this section exists to guarantee. A
# missing git root only costs us the state file's contents — the minted claude
# path is still known by substitution and is still unlinked below.
GIT_ROOT=$(git rev-parse --show-toplevel 2>/dev/null) || GIT_ROOT=""
# The checkout's git dir; $GIT_ROOT/.git is a file in a linked worktree.
COUNCIL_GIT_DIR=$(git rev-parse --absolute-git-dir 2>/dev/null) || COUNCIL_GIT_DIR=""
STATE_FILE="${COUNCIL_GIT_DIR:+$COUNCIL_GIT_DIR/council-state.tsv}"
SYNTH_STATE="${COUNCIL_GIT_DIR:+$COUNCIL_GIT_DIR/council-synth.state}"
declare -A REVIEWER_FENCED_PATHS
STATE_REVIEWERS=()
if [ -n "$STATE_FILE" ] && [ -f "$STATE_FILE" ]; then
  while IFS=$'\t' read -r r v c fp; do
    REVIEWER_FENCED_PATHS[$r]=$fp
    STATE_REVIEWERS+=("$r")
  done < "$STATE_FILE"
fi
printf '[council] Report not saved.\n'
# Shape-check before unlinking, exactly as Step 7 does before reading. Step 7's
# guard filters only that block's local copy; $STATE_FILE still holds the RAW
# value `parse_reviewer_return` persisted, so an unguarded `rm -f` here would
# delete an attacker-chosen path — a strictly worse outcome than the arbitrary
# READ the Step 7 guard closed. Iterate reviewer names, not values: the
# pattern is per-reviewer. (A plain name list, not "${!array[@]}" — key
# expansion is bash-only and these blocks may run under zsh.)
# Skip claude here: a shape match alone (e.g. an injected
# /tmp/council-claude-fenced-victim.txt) is not proof this run minted it, only
# an identity check against the literal CLAUDE_FENCED_FILE value is — the
# dedicated block below this loop applies that check and is unconditional, so
# claude's temp file is still reclaimed.
for reviewer in "${STATE_REVIEWERS[@]}"; do
  [ "$reviewer" = "claude" ] && continue
  fenced_path="${REVIEWER_FENCED_PATHS[$reviewer]}"
  case "$fenced_path" in
    "") ;;
    # A QUOTA_EXHAUSTED stub (R18) names /dev/null: nothing to reclaim.
    "/dev/null") ;;
    *..*|"/tmp/council-${reviewer}-fenced-"*/*)
      printf '[council] Warning: refusing to unlink %s path with traversal or an extra separator (%s)\n' \
        "$reviewer" "$fenced_path" >&2
      ;;
    "/tmp/council-${reviewer}-fenced-"*.txt)
      rm -f "$fenced_path"
      ;;
    *)
      printf '[council] Warning: refusing to unlink unexpected %s fenced_output_path (%s)\n' \
        "$reviewer" "$fenced_path" >&2
      ;;
  esac
done
# Also unlink the claude-reviewer path THIS command minted, independently of
# what the agent returned. The loop above can only clean paths that came back
# through `fenced_output_path=`; claude-reviewer writes its file (Step 3)
# BEFORE it composes that return line (Step 4), so a malformed or missing
# return leaves a written file with no recorded path and the loop skips it.
# The orchestrator knows the path regardless — substitute the literal
# CLAUDE_FENCED_FILE value printed back in Step 4. `rm -f` is a no-op when the
# agent never wrote it (mktemp -u created no file).
#
# The shape check makes a MISSED substitution loud. Every other placeholder in
# this file fails visibly (7c and Step 9 refuse an unsubstituted report literal,
# and Step 9 refuses an unsubstituted target), but a bare `rm -f` on an
# unsubstituted placeholder silently succeeds — and unlike those, this value
# cannot be re-derived later, because the mktemp suffix is random.
CLAUDE_FENCED="<literal CLAUDE_FENCED_FILE value from Step 4>"
case "$CLAUDE_FENCED" in
  # Traversal/extra-separator arm FIRST, same as the per-reviewer guard above:
  # `*` matches `/` and `..`, so a lone /tmp/council-claude-fenced-*.txt arm
  # accepts /tmp/council-claude-fenced-../../etc/passwd.txt and would rm it.
  *..*|/tmp/council-claude-fenced-*/*)
    printf '[council] Warning: claude fenced-path contains traversal or an extra separator (%s) — refusing to unlink it\n' "$CLAUDE_FENCED" >&2 ;;
  /tmp/council-claude-fenced-*.txt) rm -f "$CLAUDE_FENCED" ;;
  *) printf '[council] Warning: claude fenced-path placeholder was not substituted — a /tmp file may be orphaned (expected /tmp/council-claude-fenced-*.txt)\n' >&2 ;;
esac
[ -n "$STATE_FILE" ] && rm -f "$STATE_FILE"
# Unlink the synthesis state file only when this run claimed it AND it is still
# this run's claim (council_rm_synth_state: a regular file we own, naming this
# run's directory, with a matching token). Missing is success; a symlink,
# another run's live claim or a token mismatch is left in place with a note. A
# run whose 5a refused claimed nothing: an existing entry is left in place and
# reported (remove it by hand if it is stale).
# Authenticate the staging directory BEFORE releasing the claim: once the state
# file is gone it can no longer prove which directory is this run's. Only a run
# that claimed the file (SYNTH_STATE_CLAIMED=1) can pass; a run whose 5a refused
# never reaches the directory code.
SYNTH_DIR_OK=0
if [ -n "$SYNTH_STATE" ] && [ "$SYNTH_STATE_CLAIMED" = 1 ] \
  && council_synth_dir_is_ours "$SYNTH_OWN_DIR" "$SYNTH_STATE"; then
  SYNTH_DIR_OK=1
fi
if [ -n "$SYNTH_STATE" ]; then
  if [ "$SYNTH_STATE_CLAIMED" = 1 ]; then
    council_rm_synth_state "$SYNTH_OWN_DIR" "$SYNTH_STATE"
  elif [ -e "$SYNTH_STATE" ] || [ -L "$SYNTH_STATE" ]; then
    printf '[council] Note: leaving %s in place (this run did not claim it); remove it by hand if it is stale\n' "$SYNTH_STATE" >&2
  fi
fi
# Release first, then remove the directory (same order and reason as 5e: a rm -rf
# that fails partway can delete .token, and the claim must already be gone then).
# A directory that cannot be removed never blocks a new /council: it is reported
# with the manual command and left for the 5a sweep.
if [ "$SYNTH_DIR_OK" = 1 ]; then
  council_rm_synth_dir "$SYNTH_OWN_DIR" \
    || printf '[council] Warning: could not remove %s; remove it by hand: chmod -R u+rwx %s && rm -rf %s\n' "$SYNTH_OWN_DIR" "$SYNTH_OWN_DIR" "$SYNTH_OWN_DIR" >&2
fi
# The assembled report 7c kept for Step 9. Removed only when it passes the same
# shape, owner and token check 7c applied; an unsubstituted placeholder (7a did
# not run) is skipped quietly, anything else is reported and left for the sweep.
case "$REPORT_FILE" in
  "<"*) ;;
  */synthesis.md)
    REPORT_DIR="${REPORT_FILE%/synthesis.md}"
    if council_report_dir_ok "$REPORT_DIR"; then
      rm -rf -- "$REPORT_DIR" \
        || printf '[council] Warning: could not remove %s; remove it by hand\n' "$REPORT_DIR" >&2
    else
      printf '[council] Warning: %s is not the report staging directory 7a minted — leaving it for the 24-hour sweep\n' "$REPORT_DIR" >&2
    fi
    ;;
  *) printf '[council] Warning: unexpected COUNCIL_REPORT_FILE value (%s) — nothing removed\n' "$REPORT_FILE" >&2 ;;
esac
exit 0
```

If user selects **Save report**: continue to Step 9.

### Step 9: Copy the assembled report into docs/council/

Copy 7c's `report.md` to the target path with a shell `cp`, published with an
exclusive `ln` so an existing file is never overwritten. Do not use `Write` and
do not retype the report: the copy is what carries the claude leg's redaction
pass and fence rebuild into the saved file. Substitute the `COUNCIL_REPORT_PATH`
literal from Step 6, the two 7a literals, the `CLAUDE_FENCED_FILE` literal from
Step 4 and the `COUNCIL_SYNTH_DIR` literal from 5a.

```bash
# Record the copy result but do NOT exit on it yet — the cleanup below must run
# whether or not the copy landed, or a failure strands every reviewer's fenced
# output in /tmp. Exit code is applied at the end.
WRITE_OK=0
# Single quotes: nothing in the pasted value is expanded before it is checked.
REPORT_PATH='<literal COUNCIL_REPORT_PATH value from Step 6>'
REPORT_PATH_ABS=""
REPORT_FILE="<literal COUNCIL_REPORT_FILE value from 7a>"
REPORT_TOKEN="<literal COUNCIL_REPORT_TOKEN value from 7a>"
REPORT_DIR=""
# Same function as 7c's and the Step 8 Cancel block's (keep the three in step).
council_report_dir_ok() {
  local d="${1}" suffix
  suffix="${d#/tmp/council-synth-}"
  [ -n "$d" ] && [ "$suffix" != "$d" ] && [ -n "$suffix" ] || return 1
  case "$suffix" in */* | *..*) return 1 ;; esac
  [ -d "$d" ] && [ ! -L "$d" ] && [ -O "$d" ] || return 1
  [ "${#REPORT_TOKEN}" -eq 32 ] || return 1
  case "$REPORT_TOKEN" in *[!0-9a-f]*) return 1 ;; esac
  [ -f "$d/.token" ] && [ ! -L "$d/.token" ] || return 1
  [ "$(head -n 1 "$d/.token")" = "$REPORT_TOKEN" ]
}
case "$REPORT_FILE" in
  */synthesis.md) REPORT_DIR="${REPORT_FILE%/synthesis.md}" ;;
esac
ASSEMBLED_REPORT="$REPORT_DIR/report.md"
if ! council_report_dir_ok "$REPORT_DIR"; then
  printf '[council] Error: %s is not the report staging directory 7a minted (wrong shape, symlink, owner or token) — report not saved\n' "${REPORT_DIR:-$REPORT_FILE}" >&2
  REPORT_DIR=""
elif [ ! -f "$ASSEMBLED_REPORT" ] || [ -L "$ASSEMBLED_REPORT" ] || [ ! -O "$ASSEMBLED_REPORT" ]; then
  printf '[council] Error: %s is missing, a symlink, or not ours — 7c did not finish; report not saved\n' "$ASSEMBLED_REPORT" >&2
else
  # The target: docs/council/<name>.md, where <name> uses only the characters
  # build_target_path emits ([a-z0-9-]), re-anchored at the same root Step 6
  # used, not yet present (build_target_path picked a free name), in a real
  # directory.
  DEST_OK=0
  case "$REPORT_PATH" in
    docs/council/?*.md)
      REPORT_NAME="${REPORT_PATH#docs/council/}"
      REPORT_NAME="${REPORT_NAME%.md}"
      case "$REPORT_NAME" in
        *[!a-z0-9-]*) ;;
        *) DEST_OK=1 ;;
      esac
      ;;
  esac
  if [ "$DEST_OK" -eq 1 ]; then
    SAVE_ROOT=$(git rev-parse --show-toplevel 2>/dev/null) || SAVE_ROOT=""
    if [ -n "$SAVE_ROOT" ] && cd "$SAVE_ROOT"; then
      REPORT_PATH_ABS="${CLAUDE_PROJECT_DIR:-$(pwd)}/${REPORT_PATH}"
    else
      DEST_OK=0
    fi
  fi
  if [ "$DEST_OK" -ne 1 ]; then
    printf '[council] Error: unexpected report target (%s) — expected the docs/council/<name>.md path Step 6 printed, inside a git checkout; report not saved\n' "$REPORT_PATH" >&2
  elif [ -e "$REPORT_PATH_ABS" ] || [ -L "$REPORT_PATH_ABS" ]; then
    printf '[council] Error: %s already exists — refusing to overwrite it; re-run Step 6 for a free name\n' "$REPORT_PATH_ABS" >&2
  elif [ ! -d "${REPORT_PATH_ABS%/*}" ]; then
    printf '[council] Error: %s is not a directory — report not saved\n' "${REPORT_PATH_ABS%/*}" >&2
  else
    # Copy to a private temp file beside the target, give it the mode a plain
    # file gets under this umask, check it, then publish it with `ln`, which
    # fails if the target exists. A concurrent /council that picked the same
    # name therefore cannot be overwritten, and the cmp never runs against a
    # file another run may own.
    PUBLISH_TMP=$(mktemp "${REPORT_PATH_ABS%/*}/.council-report-XXXXXX") || PUBLISH_TMP=""
    if [ -z "$PUBLISH_TMP" ]; then
      printf '[council] Error: cannot create a temp file in %s — report not saved\n' "${REPORT_PATH_ABS%/*}" >&2
    elif ! cp -- "$ASSEMBLED_REPORT" "$PUBLISH_TMP" \
      || ! chmod "$(umask -S)" "$PUBLISH_TMP" || ! chmod a-x "$PUBLISH_TMP"; then
      printf '[council] Error: copying the report to %s failed — report not saved\n' "$PUBLISH_TMP" >&2
    elif ! cmp -s -- "$ASSEMBLED_REPORT" "$PUBLISH_TMP"; then
      printf '[council] Error: the copy does not match the assembled report — report not saved\n' >&2
    elif ! ln -- "$PUBLISH_TMP" "$REPORT_PATH_ABS"; then
      printf '[council] Error: %s appeared while saving (another /council?) — refusing to overwrite it; re-run Step 6 for a free name\n' "$REPORT_PATH_ABS" >&2
    else
      WRITE_OK=1
    fi
    [ -z "$PUBLISH_TMP" ] || rm -f -- "$PUBLISH_TMP"
  fi
fi
# A saved report frees the staging directory. On failure keep it (0700, ours)
# so the redacted report can still be copied by hand; 5a's sweep reclaims it
# after 24 hours.
if [ -n "$REPORT_DIR" ]; then
  if [ "$WRITE_OK" -eq 1 ]; then
    rm -rf -- "$REPORT_DIR" \
      || printf '[council] Warning: could not remove %s; remove it by hand\n' "$REPORT_DIR" >&2
  elif [ -f "$ASSEMBLED_REPORT" ] && [ ! -L "$ASSEMBLED_REPORT" ]; then
    printf '[council] Note: the assembled report is still at %s\n' "$ASSEMBLED_REPORT" >&2
  fi
fi

# Cleanup fenced output files, the Step 4 state file and the Step 5a synthesis
# state file (content is in the report file).
# Self-contained: fresh subprocess, so re-load state inline.
# Do NOT `|| exit 1` here: this line sits INSIDE the cleanup section, so
# exiting on it skips the very unlinks this section exists to guarantee. A
# missing git root only costs us the state file's contents — the minted claude
# path is still known by substitution and is still unlinked below.
GIT_ROOT=$(git rev-parse --show-toplevel 2>/dev/null) || GIT_ROOT=""
# The checkout's git dir; $GIT_ROOT/.git is a file in a linked worktree.
COUNCIL_GIT_DIR=$(git rev-parse --absolute-git-dir 2>/dev/null) || COUNCIL_GIT_DIR=""
STATE_FILE="${COUNCIL_GIT_DIR:+$COUNCIL_GIT_DIR/council-state.tsv}"
SYNTH_STATE="${COUNCIL_GIT_DIR:+$COUNCIL_GIT_DIR/council-synth.state}"
declare -A REVIEWER_FENCED_PATHS
STATE_REVIEWERS=()
if [ -n "$STATE_FILE" ] && [ -f "$STATE_FILE" ]; then
  while IFS=$'\t' read -r r v c fp; do
    REVIEWER_FENCED_PATHS[$r]=$fp
    STATE_REVIEWERS+=("$r")
  done < "$STATE_FILE"
fi
# Shape-check before unlinking, exactly as Step 7 does before reading. Step 7's
# guard filters only that block's local copy; $STATE_FILE still holds the RAW
# value `parse_reviewer_return` persisted, so an unguarded `rm -f` here would
# delete an attacker-chosen path — a strictly worse outcome than the arbitrary
# READ the Step 7 guard closed. Iterate reviewer names, not values: the
# pattern is per-reviewer. (A plain name list, not "${!array[@]}" — key
# expansion is bash-only and these blocks may run under zsh.)
# Skip claude here: a shape match alone (e.g. an injected
# /tmp/council-claude-fenced-victim.txt) is not proof this run minted it, only
# an identity check against the literal CLAUDE_FENCED_FILE value is — the
# dedicated block below this loop applies that check and is unconditional, so
# claude's temp file is still reclaimed.
for reviewer in "${STATE_REVIEWERS[@]}"; do
  [ "$reviewer" = "claude" ] && continue
  fenced_path="${REVIEWER_FENCED_PATHS[$reviewer]}"
  case "$fenced_path" in
    "") ;;
    # A QUOTA_EXHAUSTED stub (R18) names /dev/null: nothing to reclaim.
    "/dev/null") ;;
    *..*|"/tmp/council-${reviewer}-fenced-"*/*)
      printf '[council] Warning: refusing to unlink %s path with traversal or an extra separator (%s)\n' \
        "$reviewer" "$fenced_path" >&2
      ;;
    "/tmp/council-${reviewer}-fenced-"*.txt)
      rm -f "$fenced_path"
      ;;
    *)
      printf '[council] Warning: refusing to unlink unexpected %s fenced_output_path (%s)\n' \
        "$reviewer" "$fenced_path" >&2
      ;;
  esac
done
# Also unlink the claude-reviewer path THIS command minted, independently of
# what the agent returned. The loop above can only clean paths that came back
# through `fenced_output_path=`; claude-reviewer writes its file (Step 3)
# BEFORE it composes that return line (Step 4), so a malformed or missing
# return leaves a written file with no recorded path and the loop skips it.
# The orchestrator knows the path regardless — substitute the literal
# CLAUDE_FENCED_FILE value printed back in Step 4. `rm -f` is a no-op when the
# agent never wrote it (mktemp -u created no file).
#
# The shape check makes a MISSED substitution loud. Every other placeholder in
# this file fails visibly (7c and Step 9 refuse an unsubstituted report literal,
# and Step 9 refuses an unsubstituted target), but a bare `rm -f` on an
# unsubstituted placeholder silently succeeds — and unlike those, this value
# cannot be re-derived later, because the mktemp suffix is random.
CLAUDE_FENCED="<literal CLAUDE_FENCED_FILE value from Step 4>"
case "$CLAUDE_FENCED" in
  # Traversal/extra-separator arm FIRST, same as the per-reviewer guard above:
  # `*` matches `/` and `..`, so a lone /tmp/council-claude-fenced-*.txt arm
  # accepts /tmp/council-claude-fenced-../../etc/passwd.txt and would rm it.
  *..*|/tmp/council-claude-fenced-*/*)
    printf '[council] Warning: claude fenced-path contains traversal or an extra separator (%s) — refusing to unlink it\n' "$CLAUDE_FENCED" >&2 ;;
  /tmp/council-claude-fenced-*.txt) rm -f "$CLAUDE_FENCED" ;;
  *) printf '[council] Warning: claude fenced-path placeholder was not substituted — a /tmp file may be orphaned (expected /tmp/council-claude-fenced-*.txt)\n' >&2 ;;
esac
[ -n "$STATE_FILE" ] && rm -f "$STATE_FILE"
# Synthesis state file (Step 5a): 5e normally removed it already (then it is
# missing, or another /council's live claim, which stays); this covers a run that
# skipped 5e. Step 9 runs only after 5a succeeded, so this run held the claim,
# but the unlink also requires the file to still be this run's
# (council_rm_synth_state; same function as 5b's, keep the five in step).
SYNTH_STATE_CLAIMED=1
# The path 5a printed as COUNCIL_SYNTH_DIR for this run. An unsubstituted
# placeholder never equals the state file's first line, so it fails closed.
SYNTH_OWN_DIR="<literal COUNCIL_SYNTH_DIR value from 5a>"
# Residual: the final unlink is by pathname after validation, so a reclaim that
# lands between the check and the `rm` can remove another run's fresh claim;
# narrow, same class as the reclaim race.
council_rm_synth_state() {
  local own_dir="${1}" f="${2}" sd="" st=""
  [ -e "$f" ] || [ -L "$f" ] || return 0
  case "$own_dir" in
    *..*|/tmp/council-synth-*/*) own_dir="" ;;
    /tmp/council-synth-*) ;;
    *) own_dir="" ;;
  esac
  if [ -L "$f" ] || [ ! -f "$f" ] || [ ! -O "$f" ] || [ -z "$own_dir" ] \
    || ! { IFS= read -r sd && IFS= read -r st; } < "$f" 2>/dev/null \
    || [ "$sd" != "$own_dir" ] || [ -L "$sd" ] \
    || { [ -d "$sd" ] && { [ ! -f "$sd/.token" ] || [ -L "$sd/.token" ] || [ "$(head -n 1 "$sd/.token")" != "$st" ]; }; }; then
    printf '[council] Note: leaving %s in place (another run owns it, or it is not this run'\''s claim)\n' "$f" >&2
    return 1
  fi
  rm -f -- "$f" || {
    printf '[council] Warning: could not remove %s\n' "$f" >&2
    return 1
  }
}
if [ -n "$SYNTH_STATE" ] && [ "$SYNTH_STATE_CLAIMED" = 1 ]; then
  council_rm_synth_state "$SYNTH_OWN_DIR" "$SYNTH_STATE"
fi

# Apply the verification result now that cleanup has run.
[ "$WRITE_OK" -eq 1 ] || exit 1
```
