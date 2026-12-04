<!-- /council reference, read at Steps 6 and 7 by commands/council/council.md. Moved verbatim from the former single-file command; blocks run under the spine's run context. -->

### Step 6: Slug + target path derivation

Use the skill's `build_slug` and `build_target_path` helpers. Because each bash
block runs as a fresh subprocess, these functions are not in scope unless you
define them first. Before running this block, copy the `build_slug` and
`build_target_path` function bodies verbatim from the `council-patterns` skill
and paste them at the top of the block (before the first call site).

```bash
# Re-derive state — each bash block runs in a fresh subprocess
MODE=$(printf '%s' "$ARGUMENTS" | awk '{print $(1)}')
REST=$(printf '%s' "$ARGUMENTS" | sed -E 's|^[^[:space:]]+[[:space:]]*||' \
  | sed -E -e ':a' -e 's/(^|[[:space:]])--single-pass$//' -e 's/(^|[[:space:]])--single-pass[[:space:]]/\1/' -e 'ta')
GIT_ROOT=$(git rev-parse --show-toplevel 2>/dev/null) || { printf '[council] Error: not in a git repository\n' >&2; exit 1; }
cd "$GIT_ROOT"

# For plan mode with a file path: use filename stem
# For other modes / text input: use first N words of input
case "$MODE" in
  plan)
    if [ -f "$REST" ]; then
      SLUG_BASE=$(basename "$REST" .md | sed 's/\..*//')
    else
      SLUG_BASE=$(printf '%s' "$REST" | head -c 80)
    fi
    ;;
  review)
    SLUG_BASE=$(git rev-parse --abbrev-ref HEAD)
    ;;
  debug|question)
    SLUG_BASE=$(printf '%s' "$REST" | head -c 80)
    ;;
esac

SLUG=$(build_slug "$SLUG_BASE")

# NOTE: the slug/path derivation that can exit (build_target_path returns
# non-zero on >10 same-day collisions) is deliberately placed AFTER
# council_cleanup_temps is defined, below — a shell function does not exist
# until its definition has been executed, so an exit above that point could
# not call it and would strand every reviewer's fenced output in /tmp.
#
# Any exit from here onward happens AFTER Step 4 spawned the reviewers, so all
# four fenced-output files may already be on disk. Steps 8 and 9 own the normal
# cleanup; an early exit reaches neither, so it must clean up for itself or the
# run strands redacted reviewer output in /tmp. `council_cleanup_temps` below is
# that snippet. It is local to THIS fence — a function does not survive into
# another bash block, so Step 7 defines its own `council_cleanup_claude_only`
# rather than calling this one.
#
# Steps 8 and 9 do NOT call it: their cleanup is the normal path, inlined and
# separately maintained. Counting the read guard in Step 7, the per-reviewer
# shape-check therefore exists at FOUR sites — here, Step 7, Step 8, Step 9 —
# so a change to one must be mirrored to the other three.
#
# It does not unlink .git/council-synth.state: 5e already removed it before this
# step (and a 5e or 5d failure runs the Step 8 Cancel cleanup), so an early exit
# here has no synthesis state file to reclaim.
council_cleanup_temps() {
  # `_v`/`_c` are declared too: an undeclared assignment inside a function
  # leaks into the caller's scope, and this snippet is pasted into other blocks.
  local sf r _v _c fp gd
  # The checkout's git dir, not $GIT_ROOT/.git (a file in a linked worktree).
  sf=""
  gd=$(git rev-parse --absolute-git-dir 2>/dev/null) && sf="$gd/council-state.tsv"
  if [ -f "$sf" ]; then
    # Same per-reviewer shape check as Steps 7/8/9 — $STATE_FILE holds the raw
    # reviewer-supplied value, so an unguarded rm here is an arbitrary delete.
    # Skip claude here: a shape match alone (e.g. an injected
    # /tmp/council-claude-fenced-victim.txt) is not proof this run minted it,
    # only Step 7's identity check against the literal CLAUDE_FENCED_FILE
    # value is — the dedicated block below this loop applies that check and
    # is unconditional, so claude's temp file is still reclaimed.
    while IFS=$'\t' read -r r _v _c fp; do
      [ "$r" = "claude" ] && continue
      case "$fp" in
        "") ;;
        # A QUOTA_EXHAUSTED stub (R18) names /dev/null: nothing to reclaim.
        "/dev/null") ;;
        *..*|"/tmp/council-${r}-fenced-"*/*)
          printf '[council] Warning: refusing to unlink %s path with traversal or an extra separator (%s)\n' "$r" "$fp" >&2 ;;
        "/tmp/council-${r}-fenced-"*.txt) rm -f "$fp" ;;
        *)
          printf '[council] Warning: refusing to unlink unexpected %s fenced_output_path (%s)\n' "$r" "$fp" >&2 ;;
      esac
    done < "$sf"
    rm -f "$sf"
  fi
  # Substitute the literal CLAUDE_FENCED_FILE value printed in Step 4 — the
  # in-process reviewer writes its file before it reports the path, so the
  # state file alone cannot be trusted to name it. The shape check makes a
  # missed substitution loud; the value cannot be re-derived (random suffix).
  # ONE substitution point: bind it to a variable first, exactly as Steps 8
  # and 9 do. Substituting the placeholder in two places invites a half-done
  # edit where the check tests one string and the rm deletes another.
  local claude_fenced
  claude_fenced="<literal CLAUDE_FENCED_FILE value from Step 4>"
  case "$claude_fenced" in
    # Traversal/extra-separator arm FIRST — `*` matches `/` and `..`.
    *..*|/tmp/council-claude-fenced-*/*)
      printf '[council] Warning: claude fenced-path contains traversal or an extra separator (%s) — refusing to unlink it\n' "$claude_fenced" >&2 ;;
    /tmp/council-claude-fenced-*.txt) rm -f "$claude_fenced" ;;
    *) printf '[council] Warning: claude fenced-path placeholder was not substituted — a /tmp file may be orphaned\n' >&2 ;;
  esac
}

# Now that council_cleanup_temps exists, derive the report path — this is the
# first step here that can fail, and it must be able to clean up after itself.
REPORT_PATH=$(build_target_path "$MODE" "$SLUG") || {
  # build_target_path already printed the >10-collision error.
  council_cleanup_temps
  exit 1
}
REPORT_PATH_ABS="${CLAUDE_PROJECT_DIR:-$(pwd)}/${REPORT_PATH}"

# Ensure docs/council/ directory exists.
mkdir -p "$(dirname "$REPORT_PATH_ABS")" || {
  printf '[council] Error: cannot create %s\n' "$(dirname "$REPORT_PATH_ABS")" >&2
  council_cleanup_temps
  exit 1
}
# Step 8 shows REPORT_PATH and Step 9 takes it as a literal. Only this
# repo-relative path travels: its characters are fixed by build_slug, while the
# absolute path carries the checkout directory, which may hold shell syntax.
printf 'COUNCIL_REPORT_PATH=%s\n' "$REPORT_PATH"
```

### Step 7: Construct full report content

The synthesis markdown reaches the shell through a file, never through a
heredoc: reviewer quotes inside it are attacker-influenced, and a line equal to
a heredoc delimiter would end the heredoc and run as shell input. Step 7 is
three tool calls.

#### 7a — stage

Mint a private directory for the synthesis markdown. There is deliberately no
trap here: the `Write` in 7b happens in a later tool call, after this shell has
exited, and a trap would delete the directory before it is used.

```bash
# Same /tmp/council-synth- root as 5a, so 5a's 24-hour sweep reclaims a
# directory a cancelled run leaves between 7a and 7c. mktemp -d makes it 0700.
REPORT_DIR=$(mktemp -d /tmp/council-synth-XXXXXX) || {
  printf '[council] Error: cannot create the report staging directory\n' >&2
  exit 1
}
REPORT_TOKEN=$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')
case "$REPORT_TOKEN" in
  *[!0-9a-f]*) REPORT_TOKEN="" ;;
esac
if [ "${#REPORT_TOKEN}" -ne 32 ]; then
  rm -rf -- "$REPORT_DIR"
  printf '[council] Error: cannot draw the report staging token\n' >&2
  exit 1
fi
printf '%s\n' "$REPORT_TOKEN" >| "$REPORT_DIR/.token" || {
  rm -rf -- "$REPORT_DIR"
  printf '[council] Error: cannot write the report staging token\n' >&2
  exit 1
}
printf 'COUNCIL_REPORT_FILE=%s/synthesis.md\n' "$REPORT_DIR"
printf 'COUNCIL_REPORT_TOKEN=%s\n' "$REPORT_TOKEN"
```

If 7a exits non-zero, run the Step 8 Cancel cleanup block, then stop.

#### 7b — write the synthesis

Use the `Write` tool to create the file at exactly the `COUNCIL_REPORT_FILE`
path 7a printed (a new file), holding `SYNTHESIS_MD` from Step 5 verbatim. Write
nothing else into that directory.

`Write` is not path-scoped: nothing stops a stray write elsewhere. The guarantee
is narrower: nothing destructive trusts a relayed path. 7c refuses any directory
that is not a real `/tmp/council-synth-*` directory this user owns holding the
token 7a minted, reads only `<dir>/synthesis.md`, and its trap re-checks all of
that before `rm -rf`. A write outside that one file is never read or deleted.
The real mitigation is a `Write` deny rule in your Claude Code settings. This
removes the relayed-literal vector, not a deliberate `Write`.

#### 7c — assemble

Substitute both 7a literals (the directory and token are carried as literals
from 7a's output; 7c never re-reads the expected token from the directory), plus
the `CLAUDE_FENCED_FILE` literal from Step 4 and the `COUNCIL_SYNTH_DIR` literal
from 5a. `REPORT_DIR` (this step's staging) and `SYNTH_OWN_DIR` (5a's claim,
used only to release the state file) are different directories.

7c writes the assembled report to `<dir>/report.md` and prints
`COUNCIL_ASSEMBLED_REPORT=<path>`. On success it keeps the staging directory:
Step 9 copies that file into `docs/council/` byte for byte, and Step 9 or the
Step 8 Cancel block removes the directory. That copy is how the claude leg's
redaction pass and fence rebuild reach the saved report; never retype the report
or write it with `Write`. 7c's output does not echo the report (the Bash tool
truncates long output), so read `report.md` when Step 8 needs a preview.

```bash
# Re-load reviewer state — fresh subprocess (Steps 8 and 9 must start with
# this same snippet before touching REVIEWER_* arrays)
# Both guards below exit AFTER the fan-out, so both must clean up first.
# Cleanup is INLINED here rather than calling Step 6's `council_cleanup_temps`:
# that function was defined in a different bash fence, i.e. a different
# subprocess, so it does not exist here. In both of these cases the Step 4
# state is missing or unusable, so the reclaimable artifacts are the path this
# run minted (the same shape guard as everywhere else applies) and the Step 5a
# synthesis state file.
# Defined BEFORE the git-root guard below: the minted claude path does not
# depend on GIT_ROOT, and a guard that exits before this function exists
# would strand that file in /tmp with no cleanup at all.
# Step 5a claimed the synthesis state file for this run (see the unlink below).
SYNTH_STATE_CLAIMED=1
# The path 5a printed as COUNCIL_SYNTH_DIR for this run. An unsubstituted
# placeholder never equals the state file's first line, so it fails closed.
SYNTH_OWN_DIR="<literal COUNCIL_SYNTH_DIR value from 5a>"
# Same function as 5b's (keep the five in step): unlink the state file only when
# it is THIS run's claim (regular, non-symlink, ours, line 1 equals this run's
# directory, token equals that directory's .token while it exists). Missing is
# success (5e normally removed it); anything else is left alone with a note.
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
# 7a's staging directory and token, carried as literals.
REPORT_FILE="<literal COUNCIL_REPORT_FILE value from 7a>"
REPORT_TOKEN="<literal COUNCIL_REPORT_TOKEN value from 7a>"
REPORT_DIR=""
# council_report_dir_ok <dir> — true only for a real /tmp/council-synth-<suffix>
# directory this user owns whose .token equals the 7a literal. The suffix must
# be non-empty, a single path segment, and free of "..".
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
# The trap repeats the whole check, so nothing that failed it reaches rm -rf.
council_rm_report_dir() {
  if [ -n "$REPORT_DIR" ] && council_report_dir_ok "$REPORT_DIR"; then
    rm -rf -- "$REPORT_DIR" \
      || printf '[council] Warning: could not remove %s; remove it by hand\n' "$REPORT_DIR" >&2
  fi
}
case "$REPORT_FILE" in
  */synthesis.md) REPORT_DIR="${REPORT_FILE%/synthesis.md}" ;;
esac
if ! council_report_dir_ok "$REPORT_DIR"; then
  printf '[council] Error: %s is not the report staging directory 7a minted (wrong shape, symlink, owner or token) — refusing to read or delete it\n' "${REPORT_DIR:-$REPORT_FILE}" >&2
  REPORT_DIR=""
  exit 1
fi
trap council_rm_report_dir EXIT
council_cleanup_claude_only() {
  local cf
  cf="<literal CLAUDE_FENCED_FILE value from Step 4>"
  case "$cf" in
    *..*|/tmp/council-claude-fenced-*/*)
      printf '[council] Warning: claude fenced-path contains traversal or an extra separator (%s) — refusing to unlink it\n' "$cf" >&2 ;;
    /tmp/council-claude-fenced-*.txt) rm -f "$cf" ;;
    *) printf '[council] Warning: claude fenced-path placeholder was not substituted — a /tmp file may be orphaned\n' >&2 ;;
  esac
  [ -n "$STATE_FILE" ] && rm -f "$STATE_FILE"
  # Synthesis handoff state file (Step 5a); removing it never touches the dir.
  # Step 7 runs only after 5a succeeded (a refused 5a stops at the Step 8 Cancel
  # block), but 5e normally released the claim already and another /council may
  # have created a live one since, so the unlink is tied to the claim AND to
  # ownership: council_rm_synth_state leaves a symlink or another run's file.
  if [ -n "$COUNCIL_GIT_DIR" ] && [ "$SYNTH_STATE_CLAIMED" = 1 ]; then
    SYNTH_STATE="$COUNCIL_GIT_DIR/council-synth.state"
    council_rm_synth_state "$SYNTH_OWN_DIR" "$SYNTH_STATE"
  fi
}
GIT_ROOT=$(git rev-parse --show-toplevel 2>/dev/null) || { printf '[council] Error: not in a git repository\n' >&2; council_cleanup_claude_only; exit 1; }
COUNCIL_GIT_DIR=$(git rev-parse --absolute-git-dir 2>/dev/null) || { printf '[council] Error: cannot resolve the git directory\n' >&2; council_cleanup_claude_only; exit 1; }
STATE_FILE="$COUNCIL_GIT_DIR/council-state.tsv"
[ -f "$STATE_FILE" ] || { printf '[council] Error: state file missing — Step 4 did not run\n' >&2; council_cleanup_claude_only; exit 1; }
declare -A REVIEWER_VERDICTS REVIEWER_CONFIDENCES REVIEWER_FENCED_PATHS
while IFS=$'\t' read -r r v c fp; do
  REVIEWER_VERDICTS[$r]=$v; REVIEWER_CONFIDENCES[$r]=$c; REVIEWER_FENCED_PATHS[$r]=$fp
done < "$STATE_FILE"
[ "${#REVIEWER_VERDICTS[@]}" -gt 0 ] || { printf '[council] Error: state file empty — Step 4 was interrupted; re-run /council\n' >&2; council_cleanup_claude_only; exit 1; }

# $SYNTHESIS_MD does not survive into this fresh subprocess: 7b staged it.
# Read exactly <dir>/synthesis.md, a regular file this user owns. A failed
# Write leaves it missing; the trap still removes the validated directory.
if [ ! -f "$REPORT_FILE" ] || [ -L "$REPORT_FILE" ] || [ ! -O "$REPORT_FILE" ]; then
  printf '[council] Error: %s is missing, a symlink, or not ours — the 7b Write did not land; this staging directory is now removed, so re-run Step 7 from 7a (a new directory and token)\n' "$REPORT_FILE" >&2
  exit 1
fi
REPORT_CONTENT=$(cat -- "$REPORT_FILE") || {
  printf '[council] Error: cannot read %s — re-run Step 7 from 7a\n' "$REPORT_FILE" >&2
  exit 1
}

# Append reviewer raw output sections from fenced_output_path files.
#
# Shape-validate the path before dereferencing it. Every path here arrives
# from the reviewer's OWN `fenced_output_path=` return line, not from a value
# this command controls. For the three CLI reviewers that line is printed by
# scripted bash (`printf 'fenced_output_path=%s\n' "$FENCED_OUTPUT_FILE"`), so
# its provenance is a shell expansion. claude-reviewer has no Bash: its line is
# composed by the model retyping the path it was handed, which is a strictly
# weaker guarantee. Since the next step `cat`s this file straight into a report
# that gets written to the repo, constrain it to the expected per-reviewer
# /tmp shape and refuse anything else.
# For the claude leg specifically we can do better than a shape check: this
# command MINTED that path, so it can require exact identity. A shape-only
# glob still admits any conforming string the reviewer composed — including
# /tmp/council-claude-fenced-.txt, since `*` matches zero characters, which is
# a fixed predictable name needing no entropy guess. Substitute the literal
# printed in Step 4.
CLAUDE_FENCED="<literal CLAUDE_FENCED_FILE value from Step 4>"

for reviewer in claude codex gemini opencode; do
  # Title-case for the report heading (`${reviewer^}` is bash-only).
  reviewer_title=$(printf '%s' "$reviewer" | awk '{ print toupper(substr($(0), 1, 1)) substr($(0), 2) }')
  fenced_path="${REVIEWER_FENCED_PATHS[$reviewer]}"
  omit_reason=""
  # A QUOTA_EXHAUSTED stub (R18) carries /dev/null by design: there is no
  # fenced file to read, and that is not a refused path. Only this verdict
  # earns the exemption; /dev/null under any other verdict falls through to
  # the shape check below and is refused like any other unexpected path.
  if [ "$fenced_path" = "/dev/null" ] && [ "${REVIEWER_VERDICTS[$reviewer]:-}" = "QUOTA_EXHAUSTED" ]; then
    fenced_path=""
    omit_reason="no output: quota exhausted"
  fi
  # Identity check for the leg whose path we minted; shape check for the rest.
  if [ "$reviewer" = "claude" ] && [ -n "$fenced_path" ] \
     && [ "$fenced_path" != "$CLAUDE_FENCED" ]; then
    printf '[council] Warning: claude returned a fenced_output_path (%s) that is not the one this run minted — refusing to read it\n' \
      "$fenced_path" >&2
    omit_reason="output withheld: reported path did not match the path this run minted (see stderr)"
    fenced_path=""
  fi
  case "$fenced_path" in
    "") ;;
    # Traversal and extra-separator rejects MUST come before the shape arm:
    # `*` in a case pattern matches `/` and `..` freely, so a lone
    # "/tmp/council-${reviewer}-fenced-"*.txt arm accepts
    # /tmp/council-claude-fenced-../../etc/passwd.txt and would cat it into
    # the report. Mirrors the skill's validate_path `..` reject.
    *..*|"/tmp/council-${reviewer}-fenced-"*/*)
      printf '[council] Warning: %s returned a fenced_output_path with traversal or an extra separator (%s) — refusing to read it\n' \
        "$reviewer" "$fenced_path" >&2
      fenced_path=""
      omit_reason="output withheld: path refused (see stderr)"
      ;;
    "/tmp/council-${reviewer}-fenced-"*.txt) ;;
    *)
      printf '[council] Warning: %s returned an unexpected fenced_output_path (%s) — refusing to read it\n' \
        "$reviewer" "$fenced_path" >&2
      fenced_path=""
      omit_reason="output withheld: path refused (see stderr)"
      ;;
  esac
  # `! -L` per the skill's validate_path symlink rule — the shape check above
  # constrains the path text, not what it resolves to.
  if [ -n "$fenced_path" ] && [ -f "$fenced_path" ] && [ ! -L "$fenced_path" ]; then
    if [ "$reviewer" = "claude" ]; then
      # MANDATORY for this leg only. The plugin invariant is that every
      # reviewer's output is credential-redacted before it reaches the report
      # file. gemini/opencode/codex satisfy it inside their own agents, which
      # run the 11-pattern awk block over their output before writing the
      # fenced file. claude-reviewer has no Bash and cannot: its redaction is
      # a prose rule with nothing executing it. Without this pass the
      # invariant would silently lose a member and unredacted key material
      # could land in docs/council/<report>.md — a file committed to the repo.
      # Canonical program: council-patterns SKILL.md "11-Pattern Credential
      # Redaction" — byte-identical to it after dedent; tests/redaction.bats
      # fails the whole suite if any copy drifts.
      section_body=$(awk '
      function strip_deco(s,   pre) {
        # Remove every layer of leading decoration in ONE anchored match, so the
        # cost is linear in the line whatever the attacker nests. Decoration nests
        # in arbitrary order and depth: a blockquote inside a list item
        # ("- > <header>"), a combined diff with one prefix character per parent
        # ("++"/"--"), a numbered excerpt wrapping either. The tokens are
        # whitespace, a blockquote or table bar, a diff "+" or "-", a "*" list
        # marker followed by whitespace, a numbered-list prefix ("3. ", "3) ") and
        # a numbered-excerpt bar ("12 | "). The longest prefix made of those tokens
        # is exactly where an earlier strip-one-layer-per-pass loop stopped, but
        # that loop copied the rest of the line once per layer, so a hostile run of
        # "- " or "-+" pairs, or of numbered prefixes, was quadratic (seconds under
        # gawk for a 100,000-character prefix).
        #
        # A "-" run is part of a PEM delimiter as well as a diff prefix. The match
        # takes every dash, so when what is left starts with BEGIN or END and the
        # stripped prefix ended in at least five dashes, the five dashes of the delimiter
        # are put back: "------BEGIN" and "+-----BEGIN" both normalise to
        # "-----BEGIN", and "---BEGIN" (not a delimiter) loses its dashes as before.
        if (match(s, /^([[:space:]]|[>|+-]|[*][[:space:]]|[0-9]+[.)][[:space:]]|[0-9]+[[:space:]]*[|])+/)) {
          pre = substr(s, 1, RLENGTH)
          s = substr(s, RLENGTH + 1)
          if (s ~ /^(BEGIN|END)/ && pre ~ /-----$/) s = "-----" s
        }
        sub(/[[:space:]]+$/, "", s)
        return s
      }
      function cred_hit(prefix, class, n,   re, i) {
        # True when the line holds `prefix` followed by at least n characters of
        # `class` ANYWHERE, tested with one regex match over the line.
        # mawk (the default /usr/bin/awk on Debian/Ubuntu) does not support
        # interval expressions ({n,}/{n}) and matches them literally, so the
        # regex spells the class out n times instead: POSIX, mawk-safe, and built
        # once per prefix. A regex search tries every start position itself, so a
        # short placeholder sharing the prefix ("example sk-ant-xxx ...
        # sk-ant-<real>") cannot shadow a real token later on the line, and an
        # occurrence beginning inside a shorter one ("sk-sk-ant-<real>") is found
        # too. The previous walk re-ran match() on a fresh suffix copy after every
        # short hit, which was quadratic in the number of hits: a 300KB line of
        # short "sk-" placeholders outlasted a 100-second timeout under gawk in a
        # UTF-8 locale.
        if (!(prefix in cred_re)) {
          re = prefix
          for (i = 0; i < n; i++) re = re class
          cred_re[prefix] = re
        }
        return $(0) ~ cred_re[prefix]
      }
      function is_base64_line(s, minlen) {
        if (s !~ /^[A-Za-z0-9+\/=]+$/) return 0
        return length(s) >= minlen
      }
      # The text of a line that may be key material: decoration stripped, then the
      # serialisation a reviewer wraps a quoted key in. A key pasted as a JSON
      # string array, a markdown table column or an escaped "\n"-joined string
      # keeps its base64 slices, but the quotes, trailing commas, table bars and
      # literal "\n" escapes around them failed the base64 test, so every body
      # line counted as stray, the bounded window released after three of them,
      # and the rest of the key printed. Only the body tests use this: the
      # real-versus-prose decision at BEGIN time still sees strip_deco alone, so
      # a quoted MENTION is still a mention (normalising the marker line itself
      # promoted `- "<marker>"` bullets to real keys and swallowed the report).
      # A table row is split into cells, since its other columns stay populated
      # ("| key.pem | <slice> |"). An END marker in any cell is returned as the
      # END. Otherwise every cell is tested with is_key_body(), the same test the
      # bounded window applies to a whole line (width chain included), and the
      # longest cell that passes is returned. Only when none passes does a proxy
      # pick one: the base64-only cell with a digit or +/= and a non-hex letter,
      # then a non-hex letter alone, then any, longest within a rank, so a real
      # block still learns its body width. Choosing by proxy alone let a longer hex
      # checksum, or a shorter digit-bearing label beside a digit-free slice, stand
      # in for the slice and release the window. A slice never contains "|", so a
      # body line is never split. kt_widths lists the width of every passing cell
      # so the caller can learn them all (see note_widths): returning only the
      # longest dropped the width of a narrower key column beside a wider peer.
      function key_text(s,   n, i, c, best, rank, r, hit, cell) {
        s = strip_deco(s)
        gsub(/\\[nr]/, "", s)
        kt_widths = ""
        if (index(s, "|") > 0) {
          n = split(s, cell, "|")
          best = ""
          hit = ""
          rank = -1
          for (i = 1; i <= n; i++) {
            c = unwrap_cell(cell[i])
            if (c ~ /^-----END [A-Z ]*PRIVATE KEY-----$/) return c
            if (c !~ /^[A-Za-z0-9+\/=]+$/) continue
            if (is_key_body(c)) {
              kt_widths = kt_widths "," length(c)
              if (length(c) > length(hit)) hit = c
            }
            r = (c ~ /[G-Zg-z+\/=]/) + (c ~ /[G-Zg-z+\/=]/ && c ~ /[0-9+\/=]/)
            if (r > rank || (r == rank && length(c) > length(best))) { best = c; rank = r }
          }
          if (hit != "") return hit
          if (best != "") return best
        }
        return unwrap_cell(s)
      }
      function unwrap_cell(s) {
        sub(/^[[:space:]"`]+/, "", s)
        sub(/[",;|`[:space:]]+$/, "", s)
        return s
      }
      # Narrow-wrapped key body. A real key whose BEGIN shared its line with prose
      # runs under the bounded stray window, and a decoy END inside a real key
      # hands the rest of the body to the re-arm window; both used the 20-char
      # floor below, so a body wrapped narrower than that released redaction and
      # printed the tail. A body line of 12 to 19 characters counts as key-shaped
      # only when it carries BOTH a digit, "+", "/" or "=" AND a character outside
      # the hex alphabet, the same exclusion the 20-char branch applies: base64
      # key material has both in nearly every slice that wide, an English word or
      # identifier has no digit, and a short git SHA or hash fragment has no
      # non-hex letter. So a short list after a quoted marker still counts as
      # stray and cannot swallow the report. Bodies wrapped under 12 characters,
      # and the rare slice with no digit or with hex characters only, remain a
      # documented residual.
      function is_narrow_key_line(s) {
        if (!is_base64_line(s, 12) || length(s) >= 20) return 0
        return s ~ /[0-9+\/=]/ && s ~ /[G-Zg-z+\/=]/
      }
      # The narrow rule plus the width chain, shared by the two sites that decide
      # whether a line inside a bounded window is key material: the re-arm test
      # after a decoy END and the stray-counter test. One helper so a future
      # tweak cannot land at one site and not its sibling, which is how the
      # 20-char floor survived at the re-arm test after it was fixed below.
      # pem_key_len is the width of the last key-shaped line in the current
      # block; a pure base64 line of exactly that width is body even when the
      # slice carries no digit (the fixed PKCS#8 DER prefix yields such slices).
      function is_narrow_key_run(s) {
        if (is_narrow_key_line(s)) return 1
        # A digit-free slice continues the body only at the established width and
        # only when it does not read as a plain word: one optional capital then
        # lowercase ("Recommendation", "consideration"). Base64 of random bytes
        # mixes case on nearly every line (about 1 slice in 4000 at width 12 reads
        # as a word, and one such line only counts as stray, it does not release
        # the window), while a run of equal-length words after a quoted marker or
        # a genuine END no longer extends the window toward the verdict.
        return pem_key_len > 0 && is_base64_line(s, 12) &&
          (length(s) == pem_key_len || index(pem_widths, "," length(s) ",") > 0) &&
          s !~ /^[A-Z]?[a-z]+$/
      }
      # Learn the widths of every key-shaped table cell on a body line, kept as
      # ",12,21," in pem_widths and cleared with pem_key_len at each BEGIN. A
      # table row can hold a key column beside a wider base64 peer; one width
      # per line kept the peer and dropped the key column, so its digit-free
      # slices failed the chain and released the window.
      function note_widths(list,   n, i, w) {
        if (pem_widths == "") pem_widths = ","
        n = split(list, w, ",")
        for (i = 1; i <= n; i++)
          if (w[i] != "" && index(pem_widths, "," w[i] ",") == 0) pem_widths = pem_widths w[i] ","
      }
      # The body test of the bounded window: a wide base64 slice with a non-hex
      # character, or a narrow one by the rules above. key_text applies it to each
      # table cell, so the two can never disagree about what a body line is.
      function is_key_body(s) {
        return (is_base64_line(s, 20) && s ~ /[G-Zg-z+\/=]/) || is_narrow_key_run(s)
      }
      {
        line = $(0)
        # OpenAI / Anthropic / Google / GitHub / AWS / Bearer / Authorization
        if (cred_hit("sk-proj-", "[A-Za-z0-9_-]", 20)) line = "--- redacted credential at line " NR " ---"
        else if (cred_hit("sk-ant-", "[A-Za-z0-9_-]", 20)) line = "--- redacted credential at line " NR " ---"
        else if (cred_hit("sk-", "[A-Za-z0-9]", 20)) line = "--- redacted credential at line " NR " ---"
        else if (cred_hit("AIza", "[0-9A-Za-z_-]", 35)) line = "--- redacted credential at line " NR " ---"
        else if (cred_hit("gh[pous]_", "[A-Za-z0-9]", 36)) line = "--- redacted credential at line " NR " ---"
        else if (cred_hit("github_pat_", "[A-Za-z0-9_]", 40)) line = "--- redacted credential at line " NR " ---"
        else if (cred_hit("AKIA", "[0-9A-Z]", 16)) line = "--- redacted credential at line " NR " ---"
        else if (cred_hit("Bearer ", "[A-Za-z0-9._~+\\/-]", 20)) line = "--- redacted credential at line " NR " ---"
        else if (cred_hit("Authorization: ", "[A-Za-z0-9 ._~+\\/-]", 20)) line = "--- redacted credential at line " NR " ---"
        else if (cred_hit("ses_", "[A-Za-z0-9]", 16)) line = "--- redacted credential at line " NR " ---"
        # PEM private key block — multi-line state machine.
        # NOTE: test the ORIGINAL line ($(0)) for BEGIN/END so the redaction-replacement
        # of `line` does not blind the END check (otherwise in_pem never resets).
        # UNANCHORED substring match on purpose: a full-line anchor
        # (^...[[:space:]]*$) lets a key flattened onto one line — or quoted
        # inline in prose ("leaked key: -----BEGIN PRIVATE KEY----- MII…") —
        # bypass redaction entirely because the BEGIN marker never matches.
        # `[A-Z ]*` not `[A-Z ]+`, so the bare PKCS#8 header (-----BEGIN PRIVATE
        # KEY-----, no algorithm word) matches as well.
        #
        # The END test below anchors the TAIL only ([[:space:]]*$), never a
        # full-line ^...$ anchor — do NOT "fix" this by anchoring the start too,
        # that reintroduces the exact bypass documented in
        # docs/solutions/security-issues/awk-pem-state-machine-variable-mutation.md.
        # A leading prefix (numbered excerpt, blockquote, JSON key) still matches
        # because there is no ^ anchor; only trailing content after the marker is
        # rejected.
        #
        # SCOPE: everything above is about ENTERING and LEAVING pem mode, which is
        # deliberately unanchored so no marker shape can dodge redaction. It is NOT
        # about the real-vs-prose classifier further below, which anchors
        # `pem_check` with `^...$` on purpose. The two are separate decisions and
        # must not be "made consistent": unanchoring entry keeps keys from escaping,
        # while anchoring the classifier keeps ordinary prose that merely ends by
        # quoting a header from being read as a real key and redacting the report to
        # EOF. Decoration is stripped before the classifier runs, so a diff- or
        # blockquote-prefixed real marker still reaches it anchored.
        #
        # A hostile producer can embed a decoy END mid-body with garbage
        # trailing it ("-----END PRIVATE KEY----- extra") specifically to disarm
        # redaction early — the tail anchor makes that decoy fail the
        # immediate-terminate path and fall through to the re-arm/stray logic
        # below instead, so it fails closed (stays redacted) rather than open.
        #
        # REAL-BLOCK vs PROSE-MENTION discrimination happens once, at BEGIN time,
        # via strip_deco(): if the BEGIN marker is essentially the WHOLE line
        # (nothing left over after stripping known decoration — blockquote, list,
        # numbered-excerpt, diff prefixes), this is a genuine key block: redact
        # unbounded until a real END or EOF, no width floor, no releasing span
        # cap — fail closed. If the BEGIN marker instead shares the line with
        # other prose (a report merely MENTIONING "-----BEGIN ... KEY-----"),
        # this is a stray mention: fall back to a bounded window (20-char body
        # floor or 12 with a digit, hex-SHA exclusion on both, 3-line stray
        # counter, 400-line span cap) so
        # the report is not swallowed and Verdict:/Confidence: survive. Without
        # this split, either every stray mention risks eating the whole report,
        # or every real key gets a floor/cap that lets it leak (a narrow-wrapped
        # or 200+-line key). A single line containing BOTH a BEGIN and an END is
        # a self-contained inline key — redact just that line, no state change.
        if (!in_pem && $(0) ~ /-----BEGIN [A-Z ]*PRIVATE KEY-----/) {
          if ($(0) ~ /-----END [A-Z ]*PRIVATE KEY-----/) {
            line = "--- redacted PEM key block at line " NR " ---"
            # Retire a re-arm window left by an earlier block here too. This arm changes no
            # other state -- the pair is self-contained -- but leaving the window
            # open lets a later base64-shaped line restore the mode of the PREVIOUS
            # block, redacting the report to EOF. Same reason as the
            # multiline arm below; the window belongs to the block that closed.
            pem_watch = 0
          } else {
            pem_check = strip_deco($(0))
            in_pem = 1
            pem_stray = 0
            pem_span = 0
            pem_key_len = 0
            pem_widths = ","
            pem_chain = 0
            # Retire any re-arm window left over from an EARLIER block. pem_watch is
            # only decremented while !in_pem, so a countdown still running when this
            # BEGIN opens is frozen for the whole of this block and resumes after it
            # with a stale count -- and the re-arm path restores pem_real from
            # pem_prev_real, which belongs to that older block. A prose mention could
            # then re-enter UNBOUNDED real mode on the strength of a key that ended
            # long before. The window belongs to the block that closed, so close it.
            pem_watch = 0
            if (pem_check ~ /^-----BEGIN [A-Z ]*PRIVATE KEY-----[[:space:]]*$/) pem_real = 1
            else pem_real = 0
          }
        }
        # PAIR-BOUND RE-ARM closes the gap the tail anchor alone leaves open: a
        # decoy END with NOTHING trailing it ("-----END PRIVATE KEY-----" alone
        # on its own line, injected mid-body) still passes the tail-anchor test
        # and would terminate redaction one line early, exposing the real
        # remaining key body. Checking only the SINGLE next line is not enough:
        # an attacker can put one or more non-key lines (a comment, a blank
        # separator, a stray line of prose) between the decoy END and the
        # resumed key body to slip past a one-line check. Instead, after any
        # clean END fires, watch a BOUNDED window of the next 5 lines for
        # key-shaped content — after the SAME decoration stripping the body
        # test uses, so a diff/blockquote/numbered-excerpt-decorated body line
        # is recognized too, not just bare base64. The FIRST key-shaped line
        # inside the window re-arms redaction in the SAME mode (real/prose) the
        # block was in when the END fired; non-key lines inside the window
        # decrement the window rather than cancel it outright, so a short run
        # of separators cannot be used to cancel the watch early. If the window
        # expires with no key-shaped line seen, watching stops and lines print
        # normally again — the window cannot be unbounded, or a genuine END
        # followed by an ordinary prose paragraph (the common case) would risk
        # the report being swallowed forever waiting for a line that never
        # comes (see the "normal report survives" check alongside this test).
        # A decoy padded with MORE separator lines than the window covers
        # defeats re-arm; this is an accepted, documented residual gap — the
        # same bounded-heuristic trade-off as the pem_stray/pem_span limits
        # below — because closing it completely would require watching
        # indefinitely, which reintroduces the "swallow the whole report"
        # failure the window exists to prevent.
        if (!in_pem && pem_watch > 0) {
          pem_check = key_text($(0))
          # The re-arm additionally requires a digit or a base64-only punctuation
          # character. Without it an ordinary camelCase identifier
          # ("additionalRecommendationsForReviewers") satisfies the shape test and
          # re-enters UNBOUNDED real mode on a single word, redacting the report
          # through EOF so Verdict:/Confidence:/Summary: never survive and the
          # reviewer is scored UNKNOWN. Real key material is base64 of random
          # bytes and effectively always carries digits or +//=; English
          # identifiers do not.
          # The wide clause here also requires a digit or +/= while the stray
          # branch below does not: re-arming is the higher-stakes decision (it can
          # inherit UNBOUNDED mode), so a camelCase identifier must not qualify.
          # The width continuation is only honoured while the chain is unbroken:
          # pem_chain is set by the last body line and cleared by the first line
          # in this window that is not key material. A genuine END followed by
          # prose therefore closes the chain, and an equal-width token further
          # down the window cannot re-open the block on width alone; a decoy END
          # injected mid-body is followed directly by the next slice, so the
          # chain survives it.
          if ((is_base64_line(pem_check, 20) && pem_check ~ /[G-Zg-z+\/=]/ &&
               pem_check ~ /[0-9+\/=]/) ||
              is_narrow_key_line(pem_check) ||
              (pem_chain && is_narrow_key_run(pem_check))) {
            in_pem = 1
            pem_stray = 0
            pem_span = 0
            # Inherit UNBOUNDED mode only with real base64-armor evidence. The
            # shape test above accepts any alphanumeric run with a digit and a
            # non-hex letter, which ordinary prose satisfies
            # ("HereIsSomeBase64LookingData12345AndMore7"): inheriting real mode
            # on that re-entered unbounded redaction and swallowed every
            # remaining line including Verdict:/Confidence:/Summary:, scoring the
            # reviewer UNKNOWN off one benign sentence. "+", "/" and "=" cannot
            # appear in an identifier, so requiring one gates the unbounded path
            # on evidence prose cannot forge. Without that evidence the block
            # still re-enters PEM mode, just BOUNDED -- key-shaped lines keep
            # resetting the stray counter, so a genuinely resumed body stays
            # redacted, and a false re-arm costs three lines instead of the
            # whole report.
            pem_real = (pem_prev_real && pem_check ~ /[+\/=]/) ? 1 : 0
            pem_watch = 0
            pem_chain = 1
          } else {
            pem_watch--
            pem_chain = 0
          }
        }
        # Decide the state transition BEFORE deciding whether to redact this line.
        # The stray cutoff fires ON the line that proves the window is over, and
        # that line is ordinary prose. Overwriting `line` first meant the cutoff
        # line was redacted anyway, so one quoted marker cost the mention plus
        # three following lines -- and with Verdict:/Confidence:/Summary: right
        # after it, all three were swallowed and the reviewer scored UNKNOWN, the
        # exact outcome this bounded window exists to prevent.
        pem_was_in = in_pem
        pem_release = 0
        if (in_pem) {
          # A delimiter quoted the way key_text unwraps body lines ("-----END
          # ... KEY-----",) closes the block too; garbage after the marker still
          # fails both tests, so a decoy END keeps failing closed.
          if ($(0) ~ /-----END [A-Z ]*PRIVATE KEY-----[[:space:]]*$/ ||
              key_text($(0)) ~ /^-----END [A-Z ]*PRIVATE KEY-----$/) {
            pem_prev_real = pem_real
            in_pem = 0
            pem_watch = 5
          } else if (pem_real) {
            # Real block: unbounded, fail closed. No floor, no releasing cap —
            # every line stays redacted until a genuine END or EOF, however
            # narrow the wrapping or long the block. Remember the body width all
            # the same: a decoy END injected mid-body hands the rest of the key to
            # the re-arm window, whose continuation test needs the width to
            # recognise a narrow, digit-free resumed line.
            pem_body = key_text($(0))
            if (is_base64_line(pem_body, 12)) {
              pem_key_len = length(pem_body); note_widths(kt_widths); pem_chain = 1
            }
          } else {
            # Stray prose mention: bounded window so an ordinary report does not
            # get swallowed by a BEGIN marker quoted in passing. PEM armor is
            # base64 plus the Proc-Type/DEK-Info headers, so count consecutive
            # lines that cannot be key material and leave PEM mode after 3 of
            # them. The body test also requires at least one character outside
            # the 0-9/a-f range: a bare 40- or 64-char hex token (git SHA, hash)
            # is common in ordinary reviewer prose and would otherwise satisfy a
            # length-only base64 check on every such line, resetting the stray
            # counter forever. A hard span cap (400 lines) backstops the stray
            # counter so this branch terminates even if some future input keeps
            # fooling the body classifier. 400, not 200: a 4096-bit key wrapped at
            # 12 characters is about 275 lines, and the cap releasing mid-key
            # printed its tail. Larger keys wrapped that narrowly remain a
            # documented residual.
            if (++pem_span > 400) {
              in_pem = 0
              pem_release = 1
            } else {
              pem_body = key_text($(0))
              if (pem_body != "") {
                # The width chain (is_narrow_key_run) closes the digit-free-slice
                # gap: without it roughly one real key in six released the window
                # on its fifth line at width 12. The width survives a stray line (a
                # body line whose leading "+" strip_deco ate as decoration is one
                # character short) and survives a decoy END, and is cleared only by
                # a new BEGIN. Prose never earns it: the chain starts only from a
                # line that passed one of the strict tests, so equal-length words
                # after a mention stay stray.
                if (is_key_body(pem_body)) {
                  pem_stray = 0
                  # Only a base64 body line establishes the width: a Proc-Type or
                  # DEK-Info header, or a repeated BEGIN, resets the stray counter
                  # but must not feed its own length into the chain.
                  pem_key_len = length(pem_body)
                  note_widths(kt_widths)
                  pem_chain = 1
                } else if (pem_body ~ /^(Proc-Type|DEK-Info):/) {
                  pem_stray = 0
                } else if ($(0) ~ /-----BEGIN [A-Z ]*PRIVATE KEY-----/) {
                  # A bare BEGIN reopening inside this window is a NEW block, not
                  # more of the mention that opened it: a prose mention opened a
                  # BOUNDED window, and a genuine key starting inside it stayed on
                  # the floor path, so a body wrapped under 12 chars released the
                  # stray counter and printed the rest of the key plus its END.
                  # Reuse the real-vs-prose test the entry branch applies and promote
                  # only if it passes; an embedded mention keeps the stray reset.
                  pem_check = strip_deco($(0))
                  if (pem_check ~ /^-----BEGIN [A-Z ]*PRIVATE KEY-----[[:space:]]*$/) {
                    pem_real = 1; pem_span = 0; pem_key_len = 0; pem_widths = ","; pem_chain = 0
                  }
                  pem_stray = 0
                } else if (++pem_stray >= 3) { in_pem = 0; pem_release = 1 }
              }
            }
          }
        }
        # Redact when the line was ENTERED in PEM mode, unless the machine released
        # on THIS line via the stray cutoff or the span backstop -- in both cases
        # the line is the non-key prose that ended the window. The END branch
        # deliberately does not set pem_release: an END marker belongs to the key
        # block and must stay redacted.
        if (pem_was_in && !pem_release) line = "--- redacted PEM key block at line " NR " ---"
        # Blank lines are NEUTRAL — they neither reset nor increment pem_stray
        # (is_base64_line("") is false and pem_body == "" short-circuits above).
        # Counting them as valid body would reset pem_stray on every paragraph
        # gap in ordinary prose, so the cutoff would never be reached; counting
        # them as stray would end redaction inside a key that contains one.
        print line
      }
      ' "$fenced_path")
      # Wrap in a FRESHLY GENERATED sandwich rather than trusting anything
      # read from claude-reviewer's own file to already BE one. Its own
      # delimiter-escape rule (Rule 2 in its Safeguards section) is prose
      # only — nothing executes it — so the file it wrote may be missing its
      # begin delimiter, missing its end delimiter, or carry a forged extra
      # copy of either; no combination of those can be trusted to mark where
      # a genuine sandwich starts or ends. A prior version of this pass tried
      # to locate "the genuine pair" inside the file and escape only
      # everything else — that fails open exactly when the assumption breaks:
      # a missing begin left the whole body unfenced, and a missing end left
      # an unterminated fence. Escaping every delimiter-shaped line
      # UNCONDITIONALLY, then adding council.md's own begin/end pair around
      # the result below, guarantees a single well-formed sandwich regardless
      # of what the file actually contains — including when it contains
      # neither delimiter, only one, or a forged extra copy of both.
      #
      # Escape form matches claude-reviewer.md's own rule: replace the
      # leading "--- " with "[ESCAPED] " (not merely prefix it) so the exact
      # delimiter substring is gone from the result.
      #
      # Cover EVERY structural form claude-reviewer.md Safeguard 2 names, not
      # just this command's own fence. The reviewer is told four families are
      # structural; escaping only "council-output:" leaves a native
      # "--- end codex-output ---" or "--- code end ---" intact in the
      # appendix, and any later consumer that recognises those treats
      # everything after as unfenced attacker-controlled text. The two
      # sentinels have no leading "--- " to consume, so they are prefixed
      # instead, exactly as Safeguard 2 specifies.
      #
      # Each arm is anchored and specific, so this never touches the
      # "--- redacted ... ---" markers the redaction pass above emits. Order
      # is safe: once an arm rewrites the line it no longer starts with
      # "--- ", so no later arm can double-escape it.
      section_body=$(printf '%s\n' "$section_body" | awk '
        /^--- (begin|end) council-output:/ { sub(/^--- /, "[ESCAPED] ") }
        /^--- (begin|end) codex-output/    { sub(/^--- /, "[ESCAPED] ") }
        /^--- code (begin|end)/            { sub(/^--- /, "[ESCAPED] ") }
        /^findings_block_(begin|end)[[:space:]]*$/ { sub(/^/, "[ESCAPED] ") }
        { print }
      ')
      # The emitted pair is ASYMMETRIC — the begin line carries a
      # "(reference only)" annotation and the end line does not. Both forms
      # are copied verbatim from claude-reviewer.md's own output template
      # (its lines 294 and 301) and from the council-patterns Injection Fence
      # Format, so the appendix matches the shape the other three reviewers'
      # own in-agent fencing already produces.
      section_body="--- begin council-output:claude (reference only) ---
${section_body}
--- end council-output:claude ---"
    else
      section_body=$(cat "$fenced_path")
    fi
    REPORT_CONTENT="${REPORT_CONTENT}

## ${reviewer_title} Output

${section_body}
"
  else
    # Name WHY there is no output. A refused path and a genuinely silent
    # reviewer previously rendered identically here, and this text is what
    # persists into docs/council/<report>.md — where a later reader (or a V2
    # round-2 council) has no access to this run's stderr.
    if [ -z "$omit_reason" ]; then
      if [ -z "$fenced_path" ]; then
        omit_reason="reviewer reported no output path"
      elif [ -L "$fenced_path" ]; then
        omit_reason="output withheld: reported path is a symlink"
      else
        omit_reason="reported output file was missing"
      fi
    fi
    REPORT_CONTENT="${REPORT_CONTENT}

## ${reviewer_title} Output

(verdict ${REVIEWER_VERDICTS[$reviewer]} — ${omit_reason})
"
  fi
done

# Hand the assembled report to Step 9 as a file. Shell variables die with this
# subprocess, and printing REPORT_CONTENT is no substitute: the Bash tool
# truncates long output, so the model would rebuild the report from memory and
# the claude leg's redaction would not be guaranteed for the saved copy.
# report.md must not exist yet: 7c is its only writer, so anything already
# there is a stray Write and is refused (the trap removes the directory).
ASSEMBLED_REPORT="$REPORT_DIR/report.md"
if [ -e "$ASSEMBLED_REPORT" ] || [ -L "$ASSEMBLED_REPORT" ]; then
  printf '[council] Error: %s already exists — 7c is its only writer; this staging directory is now removed, so re-run Step 7 from 7a\n' "$ASSEMBLED_REPORT" >&2
  exit 1
fi
printf '%s\n' "$REPORT_CONTENT" >| "$ASSEMBLED_REPORT" || {
  printf '[council] Error: cannot write %s — re-run Step 7 from 7a\n' "$ASSEMBLED_REPORT" >&2
  exit 1
}
# Keep the directory: Step 9 copies report.md out of it, and Step 9 or the
# Step 8 Cancel block removes it. A run abandoned here is swept by 5a after
# 24 hours.
trap - EXIT
printf 'COUNCIL_ASSEMBLED_REPORT=%s\n' "$ASSEMBLED_REPORT"
```
