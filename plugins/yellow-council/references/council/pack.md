<!-- /council reference, read at Step 3 by commands/council/council.md. Moved verbatim from the former single-file command; blocks run under the spine's run context. -->

### Step 3: Per-mode input validation and pack assembly

Read the `council-patterns` skill for the per-mode pack template.

For each mode:

**`plan` mode:** `$REST` is either a file path or freeform text.

- If it's a file path: validate path (per skill `validate_path` function), read
  file content, cap at 100K chars total pack budget.
- If it's freeform: use as-is, cap at 100K chars.
- Pack: `## Task: plan` + `### Planning Document` + content +
  `### Repo Conventions` + truncated CLAUDE.md (first 4K chars).

**`review` mode:** Optional `--base <ref>` flag.

- Parse `--base` from `$REST` first; fall through to upstream-tracking default
  only when the flag is absent. An invalid or non-existent ref must fail loudly
  rather than silently falling back, otherwise the advertised flag would be
  non-functional.

  ```bash
  # Re-derive REST — this is its own bash fence, i.e. a fresh subprocess, so
  # Step 2's REST does not survive into it. Without this, `set -- $REST` sets
  # $# to 0, the parse loop never runs, EXPLICIT_BASE stays empty, and
  # `--base <ref>` silently falls through to the origin/main default —
  # contradicting the loud-failure contract stated directly above.
  REST=$(printf '%s' "$ARGUMENTS" | sed -E 's|^[^[:space:]]+[[:space:]]*||' \
    | sed -E -e ':a' -e 's/(^|[[:space:]])--single-pass$//' -e 's/(^|[[:space:]])--single-pass[[:space:]]/\1/' -e 'ta')

  EXPLICIT_BASE=""
  # Split through a command substitution: zsh does not split a bare $REST, so
  # `--base <ref>` would arrive as one word and be ignored.
  # shellcheck disable=SC2046
  set -- $(printf '%s' "$REST")
  while [ $# -gt 0 ]; do
    case "${1}" in
      --base)
        [ -n "${2}" ] || { printf '[council] Error: --base requires a ref argument\n' >&2; exit 1; }
        EXPLICIT_BASE="${2}"
        shift 2
        ;;
      *) shift ;;
    esac
  done

  if [ -n "$EXPLICIT_BASE" ]; then
    case "$EXPLICIT_BASE" in
      -*) printf '[council] Error: --base requires a ref argument, got "%s"\n' "$EXPLICIT_BASE" >&2; exit 1 ;;
    esac
    BASE_COMMIT=$(git rev-parse --verify --quiet "${EXPLICIT_BASE}^{commit}") || {
      printf '[council] Error: --base ref "%s" does not name a commit\n' "$EXPLICIT_BASE" >&2
      exit 1
    }
    BASE_REF=$(git merge-base HEAD "$BASE_COMMIT") || {
      printf '[council] Error: cannot resolve merge-base with %s\n' "$EXPLICIT_BASE" >&2
      exit 1
    }
  else
    # Keep the full ref: other/team/topic is neither origin/topic nor
    # other/topic. Fall back only when no upstream is configured; one that is
    # configured but not fetched must not silently become origin/main.
    # Not --short: with a tag of the same name it prints heads/<branch>.
    BRANCH=$(git symbolic-ref --quiet HEAD)
    BRANCH=${BRANCH#refs/heads/}
    if UPSTREAM=$(git rev-parse --verify --quiet --symbolic-full-name '@{u}' 2>/dev/null) && [ -n "$UPSTREAM" ]; then
      # The branch's own pushed copy holds all but the unpushed commits, so use
      # the remote's default branch instead. On that branch itself, keep it.
      REMOTE=$(git config --get "branch.${BRANCH}.remote")
      if [ "$UPSTREAM" = "refs/remotes/${REMOTE}/${BRANCH}" ]; then
        DEFAULT_REF=$(git symbolic-ref --quiet "refs/remotes/${REMOTE}/HEAD") || DEFAULT_REF="refs/remotes/${REMOTE}/main"
        if [ "$UPSTREAM" = "$DEFAULT_REF" ]; then
          :
        elif git rev-parse --verify --quiet "${DEFAULT_REF}^{commit}" >/dev/null; then
          printf '[council] The upstream is the pushed copy of this branch — using %s as the base\n' "$DEFAULT_REF" >&2
          UPSTREAM="$DEFAULT_REF"
        else
          printf '[council] Warning: no default branch found for %s — reviewing only unpushed commits; pass --base <ref> for more\n' "$REMOTE" >&2
        fi
      fi
    elif [ -n "$BRANCH" ] && git config --get "branch.${BRANCH}.merge" >/dev/null; then
      printf '[council] Error: the upstream of %s is not available locally — fetch it or pass --base <ref>\n' "$BRANCH" >&2
      exit 1
    else
      printf '[council] Warning: no upstream tracking branch — falling back to origin/main\n' >&2
      UPSTREAM="refs/remotes/origin/main"
    fi
    BASE_REF=$(git merge-base HEAD "$UPSTREAM") || {
      printf '[council] Error: cannot resolve merge-base with %s — fetch the remote or pass --base <ref>\n' "$UPSTREAM" >&2
      exit 1
    }
  fi

  # Print the resolved base. The diff-assembly steps below run in a SEPARATE
  # fence, i.e. a separate subprocess, so `$BASE_REF` does not survive to
  # them. Without this line it expands empty there and
  # `git diff "...HEAD"` succeeds against an empty range — handing reviewers
  # no diff at all while every command reports success. That silent no-op is
  # the same class of bug this step exists to remove, one stage further down.
  HEAD_OID=$(git rev-parse --verify 'HEAD^{commit}') || exit 1
  printf 'BASE_REF=%s\n' "$BASE_REF"
  printf 'HEAD_OID=%s\n' "$HEAD_OID"
  ```

- Capture the printed `BASE_REF=` and `HEAD_OID=` values and substitute them as
  literals in the commands below — do not reference `${BASE_REF}`, which is
  unset in their subprocess. The Codex leg in Step 4 needs the same two values.
- **Start the Codex scope before you read the diff or any changed file.** It
  fingerprints the diff and the working tree, so a file saved while you build the
  pack is noticed. Capture the printed `CODEX_SCOPE=` line; a `skip` line never
  stops the run.

  ```bash
  bash "${CLAUDE_PLUGIN_ROOT}/lib/codex-scope.sh" start '<literal BASE_REF>' '<literal HEAD_OID>'
  ```

- Get diff:
  `git diff "<literal BASE_REF value printed above>...<literal HEAD_OID value printed above>"`
- If the diff is empty, stop and report
  `[council] Error: empty diff for the resolved base — nothing to review`. Do
  NOT fan out reviewers on an empty pack: every reviewer would return an
  unfounded APPROVE.
- If diff exceeds **60K bytes** (the diff budget below, not 200K): apply
  truncation algorithm (see skill — `git diff --stat` + first 200 lines +
  marker). That block runs in its own Bash call and prints the truncated diff on
  stdout; **capture that output** and use it as the diff for the rest of this
  step. Do not expect `$DIFF_FILE` or any other variable from it to be readable
  here.
- Per changed file:
  `git diff --name-only "<literal BASE_REF value printed above>...<literal HEAD_OID value printed above>"` then
  read each file capped at 4K chars. **The file COUNT is bounded too, by a total
  budget, not just per file.** Unlike `debug`/`question` there is no 3-file
  limit here, so a wide change would otherwise append excerpts without end. Add
  files in listed order until their combined content reaches 30K chars, then
  stop and append a single line naming how many files were omitted.
- Pack: `## Task: review` + `### Diff` + truncated diff + `### Changed Files` +
  per-file content. Copy the diff exactly, as one block.
- **After assembling, MEASURE the pack and cap it.** Stage the assembled pack
  inside a private directory minted with `mktemp -d`, then `Write` it to a
  **not-yet-existing** child of that directory and check `wc -c` on it. Do NOT
  stage into a file `mktemp` created: `Write` refuses to populate a file it has
  not read, and routing the pack through a Bash heredoc instead is unsafe — a
  crafted diff can terminate the delimiter and become shell input. `mktemp -d`
  gives a 0700 directory, which is what keeps the UNREDACTED pack private; this
  matches the `mktemp -u` minting contract the fenced-output staging in
  `council-patterns` uses for the same reason. Remove the directory on every
  path, success or failure. If it exceeds 100000 bytes, drop changed-file
  excerpts from the end (they are the lowest-value section) until it is under,
  and append a line naming how many were omitted. If dropping every excerpt
  still leaves it over, the diff itself is too big — re-run the truncation
  algorithm against a smaller byte cap rather than fanning out an oversized
  pack. A content-only budget is not a serialization bound: it counts neither
  the per-file path, heading and fence framing — which a diff touching hundreds
  of tiny files pays for every one of them — nor the fact that non-ASCII content
  costs more bytes than characters. The arithmetic below sizes the sections so
  this check rarely has to fire; the check is what makes the ceiling true.
- **Record the Codex scope on the final staged pack**, before removing its
  directory, with the literal values of the `CODEX_SCOPE=started` line from
  `start`. Codex rebuilds the diff itself instead of reading the pack, so this
  proves both are the same and that no file changed while the pack was built.
  Capture the printed line for Step 4. If `start` printed `skip`, do not run
  this; that line is the one Step 4 needs.

  ```bash
  bash "${CLAUDE_PLUGIN_ROOT}/lib/codex-scope.sh" record '<base>' '<head>' '<diff>' '<tree>' '<literal staged pack path>'
  ```

- **Hard ceiling on the assembled pack: 100K bytes.** It is the tightest budget
  the pack has to clear, and OpenCode rejects anything over 120000 bytes
  outright (`opencode-reviewer.md`), returning `UNAVAILABLE` without invoking
  its CLI. The bounds above are sized to land under it — truncated diff ≤ 60K,
  stat ≤ 4K, excerpt content ≤ 30K, framing ~3K. If a future change adds a pack
  section, re-derive these rather than assuming headroom exists — and rely on
  the measured check above, not on the arithmetic.

**`debug` mode:** `$REST` starts with quoted symptom text, then optional
`--paths file1,file2,...`.

- Parse symptom (first quoted block).
- Parse `--paths`: validate each (limit 3 files, 8K chars each).
- For each path: capture `git log -10 --oneline -- "$path"` for recent history.
- Pack: `## Task: debug` + `### Symptom` + symptom text + `### Cited Files` +
  content + `### Recent History` + git log output.

**`question` mode:** `$REST` starts with quoted text, then optional `--paths`.

- Parse question (first quoted block).
- Parse `--paths` (same as debug).
- Pack: `## Task: question` + `### Question` + text + `### Referenced Files` (if
  any) + content + `### Repo Conventions` + truncated CLAUDE.md.

For all modes, append the standard `## Required Output Format` block from the
`council-patterns` skill at the end of the pack. This is what makes each
reviewer emit `Verdict: / Confidence: / Findings: / Summary:`.

Path validation MUST use the skill's `validate_path` function. Reject:

- Empty paths
- Path traversal (`..`, leading `/`, leading `~`)
- Characters outside `[a-zA-Z0-9._/-]`
- Non-existent paths
- Symlinks

Per-file content cap: `${COUNCIL_PATH_CHAR_CAP:-8000}` chars. Per-invocation
file count cap: `${COUNCIL_PATH_MAX_FILES:-3}`.
