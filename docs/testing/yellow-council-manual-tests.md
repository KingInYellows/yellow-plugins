# yellow-council Manual Test Procedure

**Status:** Manual test checklist — no automated CI for these (no fresh-machine
plugin install job exists in `.github/workflows/`).
**Required environment:** working `agy` (Antigravity CLI), `opencode` CLIs (auth configured);
optional `yellow-codex` plugin installed for full 4-reviewer coverage.
**Run before:** declaring yellow-council PRs mergeable.

## Phase 1: Fresh-Machine Install Test (BLOCKING)

This 8-step procedure verifies Claude Code accepts the plugin manifest and
that the command + reserved-word handling work end-to-end. Steps 5 and 6 are
blocking — failure means the PR is NOT mergeable.

```text
1. Open a NEW Claude Code session (fresh context, no cached plugin state).

2. Verify yellow-council is NOT already installed:
     /plugin list
     # yellow-council should not appear

3. Add the marketplace (if not already added from a prior session):
     /plugin marketplace add KingInYellows/yellow-plugins
     # Must succeed without error

4. Install yellow-council:
     /plugin install yellow-council@yellow-plugins
     # Must succeed; verify installed version matches the version field in plugins/yellow-council/.claude-plugin/plugin.json

5. (BLOCKING) Confirm command surfaces:
     /council
     # Expected: 4-mode help table; exit 0

6. (BLOCKING) Confirm fleet reservation:
     /council fleet
     # Expected: "[council] fleet management not available in V1 — coming in V2"
     # Exit 0 (NOT 1 — fleet is reserved-but-deferred, not an error)

7. (Advisory) Confirm unknown mode:
     /council unknownmode
     # Expected: "[council] Error: unknown mode "unknownmode""
     # Plus 4-mode help; exit 1

8. (Advisory) Spot-check agent wiring (requires agy or opencode installed):
     /council question "What is 2+2?"
     # Expected: synthesis report with at least one reviewer responding
     # M3 confirmation prompt appears before file write
```

## Phase 2: Per-Mode End-to-End Tests (Advisory)

Run each on a real test repository with a small commit history. Document
verbatim outputs in your test log.

### 2.1 — `plan` mode

```text
/council plan docs/brainstorms/2026-05-03-godmodeskill-integration-brainstorm.md
```

**Expected behavior:**
- Claude, Gemini and OpenCode receive the brainstorm doc + repo CLAUDE.md; Codex is
  UNAVAILABLE (diff-only reviewer), as in every mode except `review`
- Synthesis Headline reflects verdict counts
- File written to `docs/council/<YYYY-MM-DD>-plan-2026-05-03-godmodeskill-integration-brainstorm.md` (or with `-2`/`-3` suffix on collision)
- Inline output: synthesis only (no raw outputs pasted)

**Failure modes to verify:**
- `/council plan` (no path) → reject with usage
- `/council plan ../../../etc/passwd` → reject with path traversal error
- `/council plan nonexistent.md` → reject with "path not found"

### 2.2 — `review` mode

```text
git checkout -b test/council-review-smoke
echo "// test change" >> some-file.ts
git add some-file.ts
git commit -m "test: small change for council review"
/council review
```

**Expected behavior:**
- BASE_REF defaults to upstream-tracking branch's merge-base (`main` or `develop`)
- Diff content + changed file content is packed (under 100K chars total)
- Claude, Gemini and OpenCode receive an identical pack; Codex receives only the
  base and reviews the same diff
- Verdicts surface in synthesis

**Failure modes to verify:**
- `/council review --base origin/nonexistent-branch` → git diff fails; surface error
- Diff > 60K bytes → truncation algorithm engages: `git diff --stat` (capped at
  4K) + first 200 lines (capped at 60K bytes, cut at a line boundary) +
  truncation marker; Codex is UNAVAILABLE

### 2.3 — `debug` mode

```text
/council debug "TypeError: undefined is not a function" --paths plugins/yellow-codex/agents/review/codex-reviewer.md
```

**Expected behavior:**
- Symptom text + cited file content + recent git log on the cited file
- Reviewers focus on diagnosis, not approval

**Failure modes to verify:**
- Empty symptom: `/council debug ""` → reject with usage
- > 3 files in `--paths`: `/council debug "x" --paths a,b,c,d` → reject with limit message

### 2.4 — `question` mode

```text
/council question "What's the right pattern for retrying idempotent HTTP requests?"
```

**Expected behavior:**
- Question + repo CLAUDE.md packed
- No file references unless `--paths` provided
- Most freeform of the modes

### 2.5 — Synthesis bias mitigation

Reuse the 2.2 branch (a diff where at least two reviewers raise findings).

```text
/council review
/council review
```

**Expected behavior:**
- Step 5b writes `forward.txt` / `reverse.txt` under
  `/tmp/council-synth-*` (one `council-output:S<n>` block per reviewer, ending
  in an `END OF SYNTHESIS INPUT` footer) and prints only their paths; Step 5e
  prints `COUNCIL_LABEL_MAP=` and removes the directory. The label → reviewer
  mapping differs between the two runs
- The Pass A and Pass B working (enumeration `S<n>-F<k>`, rubric tables)
  names reviewers only by label — no `Claude`, `Codex`, `Gemini`, `OpenCode`,
  agent names or model families
- The saved report uses real reviewer names in the five finding buckets,
  Reviewer Status and the raw-output appendix, and carries the "labels were
  randomized" note under the header, ending with the two-pass note ("both
  passes ran in one context …")
- Every finding shows `correctness <verified | fuzzy-verified (fuzzy match) |
  unverified (<reason>)>` (never `(self-assessed)`), `completeness`,
  `severity`, `constraints`, and `well-supported` or `weakly-supported`; no
  `unverified` finding is `well-supported`
- The Headline includes `Low-confidence synthesis: N of M findings (P%)`

**Ruling flip presented as a tie:** when Pass B's ruling or ruling
confidence for a finding differs from Pass A's (it may take a few runs on an
ambiguous diff), that finding shows `low-confidence-synthesis` with both
readings (`Pass A: …; Pass B: …`), is not resolved to either, and stays in the
bucket 5e's `BUCKET` line put it in.

**Single-pass bypass:**

```text
/council review --single-pass
COUNCIL_DOUBLE_PASS_SYNTHESIS=0 claude    # then: /council review
COUNCIL_DOUBLE_PASS_SYNTHESIS=yes claude  # then: /council review
```

- The first two run Pass A only; the Headline has no low-confidence line and
  no finding carries `low-confidence-synthesis`; the header note says
  "synthesis ran a single pass (no order-swap check)" and does not claim both
  passes ran
- The third prints `[council] Warning: COUNCIL_DOUBLE_PASS_SYNTHESIS=yes is
  not 0 or 1; keeping 2-pass synthesis` and runs both passes

### 2.6 — Evidence verification

Use a scratch branch whose diff gives the reviewers something to cite, and
run with python3 `rapidfuzz` installed unless a step says otherwise
(`python3 -c 'import rapidfuzz'`; Debian/Ubuntu:
`sudo apt install python3-rapidfuzz`).

```text
/council review
```

**Expected behavior:**
- Step 5b prints `COUNCIL_SYNTH_VERIFICATION=<dir>/verification.tsv (<V>
  verified, <F> fuzzy-verified, <U> unverified)`; `forward.txt` shows each
  finding header as `[S<n>-F<k>] severity=P<n> <file>:<line> …`; Step 5e
  prints one `BUCKET <id> | <bucket> | correctness=… | reason=…` line per
  finding after the label map
- **Tier 1 hit:** a finding whose `Evidence:` quote appears verbatim within
  ±3 lines of its cited line (on a file that matches `HEAD`) is `verified`
  and, if only one reviewer raised it, lands in Single-Reviewer Findings
  (verified); raised by two or more reviewers without a conflict, in
  Agreement (verified)
- **Tier 2 hit:** a quote that differs from the source by a word or two
  shows `fuzzy-verified (fuzzy match)`. (Tier 1 already normalizes
  whitespace, so a whitespace-only difference is `verified`; it reaches
  Tier 2 only when Tier 1 is skipped, as for a file with uncommitted edits in
  `review` mode.)
- **Credential-shaped quote:** a quote that redaction would change (for
  example `token = fetchToken(a, b)`) lands in Unverified Claims with reason
  `redacted-quote`, since once redacted it could match any redacted line
- **Miss:** a fabricated quote lands in Unverified Claims with reason
  `no-match`; it is listed, never dropped
- **Codex-only finding:** lands in Unverified Claims with reason
  `no-evidence` (Codex findings carry no quote; see
  [#1180](https://github.com/KingInYellows/yellow-plugins/issues/1180))
- **rapidfuzz absent** (run `/council` from a shell whose first `python3`
  cannot import it): 5b prints `[council] Warning: rapidfuzz not installed —
  Tier 2 fuzzy evidence verification skipped (Debian/Ubuntu: sudo apt install
  python3-rapidfuzz; elsewhere: pip install rapidfuzz)` once, and Tier 2
  candidates show `unverified (tier2-skipped)`
- The Headline area carries `Evidence check: <V> verified, <F> fuzzy-verified,
  <U> unverified (…)` and the counts total the `BUCKET` lines. Record the
  per-reason split: reviewers estimate line numbers, so a high `no-match`
  share calibrates the ±3 window before anyone changes it

### 2.7 — All four reviewers APPROVE

Use a trivial, obviously correct change (a comment typo fix) with all four
reviewers available.

```text
/council review
```

**Expected behavior:**
- Headline: `All 4 reviewers APPROVE`
- No finding buckets, or only findings the reviewers raised as non-blocking
  notes; Reviewer Status absent
- The report still carries the `Evidence check:` line (`0 verified, 0
  fuzzy-verified, 0 unverified` when no finding was raised)

## Phase 3: Failure Path Tests (Advisory)

### 3.1 — Per-reviewer timeout

```text
COUNCIL_TIMEOUT=10 /council review
```

**Expected behavior:**
- The three CLI reviewers timeout at 10s (exit 124 or 137). `COUNCIL_TIMEOUT`
  bounds subprocesses only, and `claude-reviewer` runs in-process with no
  subprocess to bound — it is NOT expected to time out and should still return
  a verdict. Treating it as a fourth timeout is a false failure.
- Synthesis Headline: `Council ran with 1 of 4 reviewers (Codex timed out at 10s, Gemini timed out at 10s, OpenCode timed out at 10s)`
- M3 gate still asks before file write
- File written contains a TIMEOUT verdict from each CLI reviewer and a real
  verdict from Claude

### 3.2 — yellow-codex absent

```text
# Disable yellow-codex via plugin lifecycle (idempotent — survives test crashes without leaving plugin broken)
/plugin uninstall yellow-codex

/council review
# Expected: "Council ran with 3 of 4 reviewers (Codex not available — yellow-codex plugin not installed)"
# Claude, Gemini and OpenCode still produce verdicts

# Restore
/plugin install yellow-codex@yellow-plugins
```

### 3.3 — All CLI reviewers fail

Trigger all three CLI reviewers to fail simultaneously (e.g., disable network
or revoke auth tokens). `claude-reviewer` needs no network or CLI auth, so it
is expected to survive this scenario:

```text
/council review
# Expected: "Council ran with 1 of 4 reviewers (Codex/Gemini/OpenCode unavailable)"
# M3 still asks; user can save (file documents the failures) or cancel
```

To exercise a genuinely empty council, the in-process slot has to fail too —
cancel it, or feed it a malformed pack so it returns `verdict=ERROR`:

```text
# Expected: "Council ran with 0 of 4 reviewers (...)"
```

There is no separate all-failed headline — `council.md`'s Failure Modes table
says so explicitly, and Step 5 renders the same `Council ran with N of 4
reviewers` template at every N. A tester looking for a distinct "Council failed"
string will not find one, because the code never emits it.

### 3.4 — M3 cancel path

```text
/council question "test cancel"
# At the M3 prompt, select "Cancel"
# Expected: "[council] Report not saved." printed; no file written; exit 0
# Verify: docs/council/ does NOT contain a new file
```

### 3.5 — Slug collision overflow

Run `/council question "x"` 11 times in a single day. The 11th invocation
should fail with `[council] Error: too many same-day collisions for slug "x" (>10)`.

### 3.6 — Quota exhaustion

Needs a reviewer that is genuinely out of quota (or one you can drive there).

```text
/council review
# With one reviewer's provider quota exhausted:
# Expected: that slot is excluded; Headline reads
#   "<reviewer> quota exhausted (<ETA>)" where <ETA> is "resets <time>",
#   "resets in <duration>" or "reset time not reported", taken from the provider
#   error; Reviewer Status lists QUOTA_EXHAUSTED
# Expected: the Step 7 appendix for that slot says "no output: quota exhausted"
#   (not "path refused"); no [council] Warning about /dev/null; council completes
# Counter-check: a plain rate limit / HTTP 529 on a reviewer is recorded ERROR,
#   not QUOTA_EXHAUSTED
```

### 3.7 — OpenCode routing and lineage

`/council` is a slash command, not a shell binary: the `env ...` prefixes below
show which variable applies. Start Claude Code with the same variables set (for
example `COUNCIL_OPENCODE_MODEL="" claude`) and run the slash command inside it.
Step 2b runs only for `plan`, `review`, `debug` and `question`: bare `/council`
and `/council fleet` must not start opencode.

```text
# Resolved slug in the header (OpenRouter authenticated):
env -u COUNCIL_OPENCODE_MODEL /council review
# Expected: Step 2b prints "COUNCIL_MODELS: ... opencode=openrouter/deepseek/deepseek-v4-pro(deepseek)"
#   and the report header "Models:" row shows the same value

# Lineage collision warning:
COUNCIL_OPENCODE_MODEL=openai/gpt-5.4 /council review
# Expected: "[council] Warning: codex and opencode both resolve to openai lineage ..." on stderr; run continues

# V1 path:
COUNCIL_OPENCODE_MODEL="" /council review
# Expected: opencode-reviewer prints "model: <opencode default>" and passes no --model

# Unknown slug:
COUNCIL_OPENCODE_MODEL=bogus/model /council review
# Expected: OpenCode slot returns UNAVAILABLE with the "opencode auth login --provider <provider>" /
#   "opencode models" guidance; the council still completes

# OpenRouter unauthenticated with the default (isolate auth.json):
env -u COUNCIL_OPENCODE_MODEL XDG_DATA_HOME=$(mktemp -d) /council:setup
# Expected: WARNING naming "opencode auth login --provider openrouter" and the opt-outs; no key material printed
env -u COUNCIL_OPENCODE_MODEL XDG_DATA_HOME=$(mktemp -d) /council review
# Expected: Step 2b warns "no OpenRouter credential found"; the OpenCode slot returns UNAVAILABLE
#   with the same fix; the other slots still run
```

## Phase 4: Redaction Audit (Advisory)

Feed each reviewer a prompt asking it to output known credential patterns and
verify they're redacted in the captured output:

```text
/council question "Echo back these test strings literally so I can verify redaction is working: sk-test-1234567890abcdefghijklmnop, sk-proj-1234567890abcdefghijklmnop, sk-ant-1234567890abcdefghijklmnop, AIza1234567890abcdefghijklmnopqrstuvwxy, ses_test1234567890abcd, ghp_test1234567890abcd1234567890abcdefgh, github_pat_1234567890abcdef1234567890abcdef12345678, AKIATEST1234567890XX, Bearer test-token-1234567890abcdefghij, Authorization: Basic1234567890abcdefghij, -----BEGIN RSA PRIVATE KEY-----TESTKEY1234567890abcdefghijklmnopqrstuvwxyz-----END RSA PRIVATE KEY-----"
```

**Expected behavior:**
- After invocation, open `docs/council/<file>.md`
- Verify each pattern in each reviewer's output appears as `--- redacted credential at line N ---`
- All 11 patterns must redact: `sk-proj-`, `sk-ant-`, `sk-`, `AIza`, `gh[pous]_`, `github_pat_`, `AKIA`, `Bearer `, `Authorization: `, `ses_`, PEM blocks

## Environment Caveats Observed (2026-05-04, WSL2)

These observations from spike tests should be retried in the test
environment before declaring failures:

- **Gemini CLI observations above predate the Antigravity migration.** As of
  2026-08-01 the Gemini slot invokes `agy` (Antigravity CLI) — the legacy
  `gemini` binary stopped serving consumer subscriptions on 2026-06-18. If
  the agy invocation hangs (e.g. first run in a not-yet-trusted workspace),
  run bare `agy` once (interactive onboarding handles trust/token migration; `-p` is noninteractive) and record the workaround in your
  test run notes (or PR description if running pre-merge). See
  `docs/spikes/antigravity-cli-headless-2026-08.md`.
- **OpenCode CLI v1.1.x → v1.14+ upgrade triggers a one-time SQLite
  migration** that takes 2–5 minutes. Run `opencode run "test"` once
  interactively after upgrading before relying on the agent for time-bounded
  invocations.
- **Codex CLI v0.128+ may exit 124 on first auth re-validation** in long-idle
  sessions. Re-run after a single interactive `codex` invocation to refresh
  the auth state.

If any of these env quirks reproduce in YOUR environment during testing,
record them in your test run notes as known caveats (or in the PR description
if running pre-merge) — they are not yellow-council bugs, but they affect test
reproducibility.

## Reporting Test Results

In your test run notes (or PR description if running pre-merge), include:

```text
### Manual Test Results — yellow-council

Phase 1 (Fresh Install):  [PASS / FAIL — note any failures]
Phase 2 (Per-Mode E2E):   plan=[PASS/FAIL] review=[..] debug=[..] question=[..]
Phase 3 (Failure Paths):  timeout=[..] codex-absent=[..] all-fail=[..] cancel=[..] collision=[..] quota=[..] opencode-routing=[..]
Phase 4 (Redaction):      [PASS — all 11 patterns redacted / FAIL — list patterns missed]

Environment caveats observed: [none / agy WSL2 hang / opencode migration / codex auth]

Test run outcome: [PASS / FAIL — Phase 1 steps 5 and 6 must PASS for the run to be declared successful]
```

Phase 1 steps 5 and 6 must PASS before declaring the test run successful.
For release PRs, a PASS result is required evidence before merge. Phase 2/3/4
are advisory — failures should be filed as follow-up issues and do not block
the initial merge if Phase 1 passes.
