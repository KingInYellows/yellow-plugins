# yellow-council Plugin

On-demand cross-lineage code review plugin. Fans out to four reviewers in
parallel — an in-process Claude reviewer plus Codex (via yellow-codex optional
dependency), Gemini, and OpenCode CLIs via subprocess spawn-and-wait —
synthesizes verdicts inline, and persists the full report to
`docs/council/<date>-<mode>-<slug>.md`.

## Core Principle

The council is **on-demand and advisory** — never automatic, never blocking.
It is invoked deliberately when the user wants a heavyweight cross-lineage
opinion. Output never gates a merge, never triggers an automatic fix pass,
and never auto-commits. The user decides what to do with the verdicts.

## Required Environment

- **Bash 4.3+ or zsh** — `/council`'s blocks run in the user's login shell
  and use associative arrays (native in zsh). Keep them to constructs both
  shells accept: no `${!arr[@]}` key expansion or `${var^}` case conversion,
  and `>|` wherever a redirect overwrites an existing file (zsh `noclobber`)
- **GNU coreutils + findutils** — `timeout`, `mktemp`, `mv`, `awk`, `sed`,
  `grep`, `find`, `od`, `sort`, `cp`, `ln`, `chmod`, and `cmp` (the last four
  save the report in Step 9; `find` drives the stale-`/tmp` sweep;
  without it a cancelled run leaves raw reviewer output behind until the OS
  reaps `/tmp`. `od` and `sort` randomize the Step 5 reviewer labels from
  `/dev/urandom`, which `/council` requires and fails closed without)
- **`jq`** — required for OpenCode JSON event stream parsing and for the
  Step 5b evidence check
- **yellow-core `>=2.8.0`** (a declared dependency) — Tier 1 evidence
  verification runs its `lib/quote-ground.sh batch`, which needs **bash 4.4+**
  and **`iconv`** on PATH; without them Tier 1 falls back to Tier 2
- **python3 + `rapidfuzz` (optional)** — Tier 2 fuzzy evidence verification.
  Debian/Ubuntu: `sudo apt install python3-rapidfuzz` (a bare `pip install`
  fails there under PEP 668); elsewhere `pip install rapidfuzz`. Without it
  `/council` warns once and Tier 2 candidates are `unverified`
  (`tier2-skipped`); the first `python3` on PATH is the one probed and run
- **External CLIs (user-installed; soft-skipped if missing):**
  - `agy` — Google Antigravity CLI v1.0+ (replaces Gemini CLI, which stopped
    serving consumer subscriptions on 2026-06-18; run `agy` once
    interactively to migrate auth, `agy plugin import gemini` for extensions)
  - `opencode` — OpenCode CLI v1.14+ (curl install or npm `opencode-ai`); the
    model routing and error classification were verified on 1.18.34 only
- **Optional cross-plugin dependency:** `yellow-codex` ≥ 0.2.0 — provides the
  `yellow-codex:review:codex-reviewer` agent. If absent, council runs with
  3 of 4 reviewers (graceful soft-skip). It only ever joins `review`.

## Conventions

- **Synchronous parallel fan-out.** Every eligible reviewer is spawned in a
  single message via Agent tool; Claude Code's harness runs them concurrently.
  council.md collects return values after all spawned reviewers complete.
- **One in-process slot, three CLI slots.** `claude-reviewer` runs inside
  Claude Code with no `Bash` and no subprocess. Consequences: `COUNCIL_TIMEOUT`
  does not bound it, it has no not-installed degradation branch, and its
  redaction and fence-escaping safeguards are prompt-level prose rather than
  the `awk`/`sed` mechanics the CLI wrappers run. It also cannot mint its own
  temp path, so `council.md` mints its fenced-output path with `mktemp -u` and
  passes the literal path in the spawn prompt.
- **Quota exhaustion is a non-voting verdict.** A reviewer whose provider
  reports quota or credit exhaustion returns `verdict=QUOTA_EXHAUSTED` with the
  parsed reset ETA, `confidence=N/A`, `fenced_output_path=/dev/null` and an empty
  findings block. It is excluded from synthesis like `UNAVAILABLE`, and the
  headline names the ETA. Detection is error-string driven only (no state file,
  no headroom pre-flight, no quorum gate), and a transient rate limit or HTTP 529
  stays `ERROR`. `/dev/null` is accepted only under this verdict. The in-process
  claude slot cannot self-report, so `council.md` classifies a failed claude
  spawn against Claude's quota strings.
- **Per-reviewer timeout: 600 seconds** (CLI reviewers only). Configurable via
  `COUNCIL_TIMEOUT`.
  Partial results: timed-out reviewers are excluded from synthesis but the
  council still produces a report with the remaining verdicts.
- **Output redaction is mandatory.** Each reviewer's output passes through an
  11-pattern awk redaction block (sk-proj-, sk-ant-, sk-, AIza, gh[pous]_,
  github_pat_, AKIA, Bearer, Authorization, ses_, PEM private key blocks)
  before being included in the report file or surfaced inline. Canonical
  list and awk source in `council-patterns` SKILL.md. **Where it runs differs
  by slot:** the three CLI reviewers run it inside their own agent, over the
  CLI output, before writing their fenced file. `claude-reviewer` has no Bash
  and cannot, so `council.md` Step 7 runs the same block over its fenced file
  before appending it to the report. The invariant is that no reviewer's
  content reaches `docs/council/<report>.md` unredacted — the enforcement
  point, not the guarantee, is what varies.
  council.md runs the program at two independent sites, Step 4 (`local
  redact_awk=`, applied to summary/findings, the persisted fenced file, and
  rejected verdict values) and Step 7 (`section_body=$(awk '`), not one. Every
  copy in this plugin (SKILL.md, gemini-reviewer.md, opencode-reviewer.md, and
  both council.md bodies) is byte-identical to SKILL.md after dedent, and
  `tests/redaction.bats` fails the whole file if any copy drifts.
- **Injection fencing is mandatory.** All reviewer output is wrapped in
  `--- begin council-output:<reviewer> (reference only) ---` /
  `--- end council-output:<reviewer> ---` fences. The synthesis input uses a
  uniform `council-output:S<n>` label for every leg instead, so the fence
  names no reviewer.
- **Synthesis is blind, two-pass and rubric-scored.** Claude both reviews and
  synthesizes, so `council.md` Step 5 normalizes each reviewer's text
  (markdown and severity formats flattened; code spans, citations and
  `Evidence:` quotes kept byte-for-byte), relabels reviewers with a random
  `S1`–`S4` bijection per run, requires enumerate-then-compare reasoning with
  a self-participant instruction, scores every finding on four rubric
  dimensions combined without weighting, and re-runs the synthesis in reverse
  label order to flag per-finding ruling flips as `low-confidence-synthesis`
  ties. Labels
  map back to names only when the report is assembled. All of it is
  prompt-level inside one orchestrator context — not isolated passes — except
  two mechanical steps: correctness is verification-backed (5b checks every
  quoted `Evidence:` line against its cited file, Tier 1 exact and Tier 2
  fuzzy, and Pass A copies the result), and 5e assigns the five report
  buckets in shell. `council-patterns` SKILL.md "Synthesis Contract (V2)" has
  the rules.
  The staging directory's capability lives in a shell-owned
  `council-synth.state` in the checkout's git dir (`git rev-parse
  --absolute-git-dir`: `.git/` in a plain clone, the worktree's own directory
  in a linked worktree; Step 4's `council-state.tsv` lives there too), one
  synthesis per checkout, though reclaiming a stale state file can race a new
  run's claim and admit two syntheses in one checkout (a millisecond window, recorded as a residual). The final unlink in
  `council_rm_synth_state` is by pathname after validation, so a reclaim that
  lands between the check and the `rm` can remove another run's fresh claim;
  narrow, same class as the reclaim race. The Step 8 Cancel block also removes
  the staging directory after a 5d-resume or 5e failure: it proves the directory
  is this run's, attempts to release the claim, and only then removes the
  directory. If the release fails, the claim can remain and block a later run
  until it ages out. Validation, cleanup,
  that race ("Known residual (stale-state reclaim race)"), the pathname-unlink
  residual and the residual Write forgery are in `docs/security.md` "Synthesis staging directory
  (yellow-council)". The `CLAUDE_FENCED_FILE` literal handoff still
  relays its path through the model.
- **Synthesis helpers are a sourced library, cleanup stays inline.** The
  Step 5 helpers live in `lib/council-synthesis.sh`, a Tier 4 dual-shell
  library each fence sources through `${CLAUDE_PLUGIN_ROOT}` after an
  existence check that routes through the fence's abort path. It grew past
  what one fence can carry and is now shared by 5b and 5e. Cleanup-only
  blocks (Step 8 Cancel, Step 9, the `council_rm_synth_*` copies) stay
  inline, so removing staged files never depends on the library loading.
- **Read-only invocation.** Reviewers must NOT use
  `--dangerously-skip-permissions` (agy, OpenCode) or
  `--sandbox workspace-write` (Codex). Read-only behavior is enforced via
  prompt design + safe defaults (OpenCode default permissions, Codex
  `-c 'sandbox_mode="read-only"' -c 'approval_policy="never"'`). For agy
  there is NO read-only flag — `--sandbox` is terminal restrictions only
  (spike-verified it can still write files in print mode); containment is
  cwd-isolation to the throwaway pack dir plus an explicit prohibition in
  the `-p` prompt. See Known Limitations.
- **Path validation.** All `--paths` and file inputs validated via SKILL
  pattern (regex + `..` reject + existence check) before constructing shell
  args.
- **The report is saved by shell copy, never by `Write`.** Step 7c writes the
  assembled report (synthesis plus redacted, fenced reviewer sections) to
  `report.md` in its 0700 staging directory; Step 9 copies that file to
  `docs/council/<date>-<mode>-<slug>.md` (copy to a temp file beside it,
  `cmp`, then an exclusive `ln`, so an existing report is never overwritten).
  The model never retypes the report, so the claude leg's redaction reaches
  the saved file.

## Plugin Components

### Commands (2)

- `/council <mode> [args]` — main entry point with four modes:
  - `plan <path-or-text>` — council on a planning doc / design proposal
  - `review [--base <ref>] [--single-pass]` — council on the current diff
  - `debug "<symptom>" [--paths <files>]` — council on a debug investigation
  - `question "<text>" [--paths <files>]` — open-ended consultation
- `--single-pass` (accepted in every mode) skips the order-swapped second
  synthesis pass, as does `COUNCIL_DOUBLE_PASS_SYNTHESIS=0`.
- Bare `/council` prints the four-mode help and exits 0.
- `/council fleet` is reserved for V2 fleet management; prints "fleet management
  not available in V1 — coming in V2" and exits 0.
- `/council:setup` — prerequisite check (bash 4.3+ or zsh, `timeout`, `jq`, `od`, `sort`, readable `/dev/urandom`); evidence-verification
  probes that only warn (bash 4.4+ and `iconv` for Tier 1, yellow-core's three
  libraries, python3 `rapidfuzz` for Tier 2); plus a
  reviewer-availability summary. Does NOT verify CLI authentication, except that
  when the OpenCode model resolves to `openrouter/*` it checks `opencode auth list`
  for an OpenRouter credential (never reading or printing the key).

### Agents (3)

- `claude-reviewer` — the in-process slot. No CLI, no subprocess, no `Bash`:
  it reads the pack from its spawn prompt, investigates with Read/Grep/Glob,
  and returns the same 6-key contract as the CLI wrappers. Carries a
  contrarian review stance (R6) to decorrelate it from the synthesizer it
  shares a model family with. Holds `Write` for exactly one file — the
  fenced-output path `council.md` mints with `mktemp -u` — and is allowlisted
  for that in `scripts/validate-agent-authoring.js`. Spawned via
  `Agent(subagent_type="yellow-council:review:claude-reviewer")`.
- `gemini-reviewer` — Antigravity CLI (`agy`) wrapper for the Gemini slot.
  Invokes
  `cd "$PACK_DIR" && agy --sandbox --print-timeout <duration> -p "<short trusted pointer to $PACK_FILE>"`
  (pack delivered as a workspace file — agy ignores piped stdin, and argv is
  capped at ~128KiB; cwd-isolated to the pack dir; pack ingestion verified
  via a final-line INGEST_TOKEN echo — proves the file was read to its end,
  not that instructions were followed). Spawned via
  `Agent(subagent_type="yellow-council:review:gemini-reviewer")`.
- `opencode-reviewer` — OpenCode CLI wrapper. Invokes
  `opencode run --format json --variant high --model <slug> "<prompt>"` plus
  session cleanup via `opencode session delete <id>`. `--model` follows
  `COUNCIL_OPENCODE_MODEL` (unset: DeepSeek V4 Pro via OpenRouter for a
  non-Big-3 lineage; set but empty: no `--model`, V1 behaviour). Passes
  `--print-logs --log-level ERROR` because opencode 1.18 reports a missing model
  or unauthenticated provider only on stderr. Returns `UNAVAILABLE` naming the
  fix for those, and `QUOTA_EXHAUSTED` for provider quota or credit errors. Spawned via
  `Agent(subagent_type="yellow-council:review:opencode-reviewer")`.

(Codex reviewer is reused from yellow-codex when installed:
`yellow-codex:review:codex-reviewer`. yellow-council does NOT ship its own
Codex agent.)

codex-reviewer rebuilds a Git diff and never sees the pack, so
`lib/codex-scope.sh` gates it: `review` only and the whole packed diff only.
council passes it the commit and the diff ID, and it sends Codex that diff or
nothing. `start` skips Codex when the installed yellow-codex is missing or too
old to copy the committed files. The compatibility check looks for the
`RUN_DIR=` assignment in the installed reviewer. The versions immediately
before and after the private copy change both say `0.7.0`, so a version
check alone cannot distinguish them. The probe cannot detect a session
that loaded an older reviewer before an update. Copying stops above 20 MB
of changed files. A base `AGENTS.md` symlink supplies the link text only.
Codex's vote is dropped if
`HEAD`, the diff or the working tree changed between the start of the pack and
its return. `replay.py --require-scope` in the `claude-453-scope`
fixture (`scripts/eval/model-swap/fixtures/`) checks the diff the CLI receives.

### Libraries

- `lib/codex-scope.sh` — the Codex scope gate (`start`, `record`, `check`,
  `discard`). Run with `bash`, never sourced.
- `lib/sibling-plugin.sh` — a byte-identical copy of yellow-review's lookup of a
  file in another installed plugin; `codex-scope.sh` finds yellow-codex with it.
- `lib/council-synthesis.sh` — the Step 5 helpers (normalize, extract,
  label, fence, citation extraction, evidence verification, buckets). Tier 4
  dual-shell, sourced by the 5b and 5e fences.
- `lib/fuzzy-ratio.py` — the Tier 2 scorer (stdlib plus `rapidfuzz`; exits 3
  when rapidfuzz is missing). Reads the redacted `Q`/`L` tab-separated
  stream on stdin, normalizes it itself, touches no files.

### Skills (1)

- `council-patterns` — canonical reference for CLI invocation conventions,
  per-mode pack templates, redaction patterns, slug derivation, timeout/exit
  code handling, and output parsing. Cross-references yellow-codex's
  `codex-patterns` skill rather than duplicating Codex-specific logic.

## Cross-Plugin Dependencies

| Dependency | Purpose | Required? |
|---|---|---|
| yellow-codex | Provides `codex-reviewer` agent for the Codex leg of the council | Optional |
| yellow-core `>=2.8.0` | `lib/quote-ground.sh` (`batch`) runs the Tier 1 evidence check; `lib/validate-fs.sh` and `lib/compound-staging.sh` back the citation parse and the Tier 2 redaction | Required (declared in `plugin.json`) |
| yellow-review | None (yellow-council is a SEPARATE pipeline; yellow-review's Claude review pipeline runs unchanged) | — |

Claude Code has no optional dependencies: a missing, disabled or pre-2.8.0
yellow-core disables yellow-council entirely, and installing yellow-council
installs yellow-core from the same marketplace. The runtime fallback only
covers loads that skip that check (`--plugin-dir`, a local-folder marketplace
loaded in place). There, when `council_core_lib` cannot find yellow-core's
`validate-fs.sh` and `compound-staging.sh`, every finding is `unverified`
(`verifier-error`) with a warning; only a missing or failed `quote-ground.sh`
sends rows on to Tier 2.

## When to Use What

| Need | Command | Notes |
|---|---|---|
| Cross-lineage opinion on a design doc | `/council plan <path>` | Claude, Gemini and OpenCode see the doc + repo CLAUDE.md; Codex is skipped (diff-only) |
| Cross-lineage code review of current diff | `/council review` | Defaults to the configured upstream's merge-base, or the default branch's when the upstream is the branch's own pushed copy; the only mode Codex joins |
| Cross-lineage debug investigation | `/council debug "<symptom>" --paths <files>` | Up to 3 files, 8K chars each |
| Open-ended consultation | `/council question "<text>" [--paths]` | Most flexible; lowest context structure |
| Standard PR review (Claude only) | Use `/review:pr` from yellow-review | Council is for the heavyweight cross-lineage cases |

## Configuration

| Var | Type | Default | Purpose |
|-----|------|---------|---------|
| `COUNCIL_TIMEOUT` | integer seconds | `600` | Per-reviewer timeout passed to GNU `timeout`. Increase for very slow models / very large packs. Must be a plain integer number of seconds; non-integer values (e.g. `10m`, `600s`) fall back to 600 with a warning. |
| `COUNCIL_OPENCODE_MODEL` | model slug | `openrouter/deepseek/deepseek-v4-pro` | OpenCode `--model`, resolved by presence: **unset** uses the default, which needs OpenRouter auth (`opencode auth login --provider openrouter`, or `OPENROUTER_API_KEY`); **set but empty** (`export COUNCIL_OPENCODE_MODEL=""`) passes no `--model` (V1); **non-empty** is passed verbatim (e.g. `opencode/deepseek-v4-pro` for OpenCode Zen, verified listed). An unlisted model or unauthenticated provider returns `UNAVAILABLE`. The resolved model and lineage are printed in Step 2b and shown in the report header. |
| `COUNCIL_OPENCODE_VARIANT` | `high \| max \| minimal` | `high` | OpenCode `--variant` reasoning effort. `max` is significantly slower; reserve for explicit override. |
| `COUNCIL_PATH_CHAR_CAP` | integer chars | `8000` | Per-file content cap for `--paths` injection in `debug`/`question` modes. |
| `COUNCIL_PATH_MAX_FILES` | integer | `3` | Maximum number of files accepted via `--paths` in any single invocation. |
| `COUNCIL_DOUBLE_PASS_SYNTHESIS` | `0 \| 1` | `1` | `1` runs the order-swapped second synthesis pass and flags verdict flips as `low-confidence-synthesis` ties; `0` runs a single pass. Invalid values warn and keep `1`. `/council <mode> --single-pass` disables it for one invocation. |

## Testing

`bats tests/` from the plugin directory (`redaction.bats`, `extract.bats`,
`synthesis.bats`, `verification.bats`, `quota-lineage.bats` and
`codex-scope.bats` — the blocking CI gate runs the whole directory). `verification.bats` runs the
evidence check against yellow-core's real `quote-ground.sh`; its Tier 2 hit
cases need python3 with rapidfuzz and fail rather than skip in CI. The awk redaction program is
shipped as four synchronized carrier files (`REDACTION_SOURCES` in
`tests/lib/extract-redaction-awk.bash`): `agents/review/gemini-reviewer.md`,
`agents/review/opencode-reviewer.md`, `skills/council-patterns/SKILL.md`, and
`commands/council/council.md` (two independent sites — Step 4 `local
redact_awk=` and Step 7 `section_body=$(awk '`). The bats suite extracts and
runs the first entry, `gemini-reviewer.md`, and also asserts byte-identity
across every carrier — edit the patterns in all four files together, never
just one. The synthesis helpers live in `lib/council-synthesis.sh` (Tier 4,
sourced by the Step 5 fences); `synthesis.bats` sources it directly, extracts
the Step 2, 5a, 5b, 5d-resume, 5e, 7, 8 (Cancel) and 9 fences from
`council.md` (with `CLAUDE_PLUGIN_ROOT` pointing at the plugin, so they source
the same file), and runs them under bash, zsh and zsh with snapshot options, and
under every awk it finds; it needs zsh, and fails rather than skips in CI
without it. `quota-lineage.bats` extracts the `council-quota-lib` (Step 4) and
`council-lineage-lib` (Step 2b) marker pairs, runs the Step 4 parse fence, the
Step 2b fence (with a stub `opencode`) and the codex, gemini and opencode error
arms under bash, zsh and zsh with noclobber, and fails when the four copies of the
reset-ETA extraction or the OpenCode default slug drift. Its fixtures must never
point `rm` at a device path: a root runner would delete it. There is no
fresh-machine install CI (see Known Limitations).

## Known Limitations

- **Antigravity error text is withheld.** A failed `agy` call exits before the
  Step 5 redactor runs, so the reviewer reports only an error class and exit
  code, or for a quota error a reset time made entirely of bounded time words
  and, for region names such as `America/New_York`, a match in the host's
  zoneinfo. A missing database or a bare name such as `Japan` yields
  "reset time not reported". Run `agy` in a terminal to read the
  provider's message.
- **Quota detection is best-effort and string-matched.** Gemini (agy) detection is
  the `RESOURCE_EXHAUSTED` floor only: the Antigravity spike recorded no
  exhaustion catalog. A bare `RESOURCE_EXHAUSTED` or agy's "You have exhausted
  your quota on this model" is quota; `RESOURCE_EXHAUSTED` with rate-limit,
  too-many-requests, overload or capacity wording stays a transient `ERROR`
  (agy retries those itself, so little reaches the reviewer). The claude classifier runs only on
  a real spawn failure (no `verdict=` or `confidence=` line, no fenced file at the
  minted path, at most 2000 characters) and echoes an ETA only when it is a plain
  time or duration. It has not been verified against a real spawn-failure
  message, and an account-wide session or weekly limit may stop the orchestrating
  turn as well. Codex matches `insufficient_quota`,
  `model_cap_exceeded`, `usage_limit_reached` and the ChatGPT-plan "hit your usage
  limit" / "Quota exceeded. Check your plan" wording; OpenCode matches provider passthrough text and HTTP 402.
  A provider that words quota errors differently is recorded as `ERROR`.
- **Lineage detection is best-effort.** `/council` maps each slot's model to a
  lineage by slug prefix or family and warns on a collision, but codex's model
  may be unreadable (`~/.codex/config.toml`; assumed openai), and `agy` picks
  its own model, so the gemini slot is `unknown` and is left out of the
  collision check. The line shows configured models, never observed ones, and
  the warning never blocks.
- **The OpenCode default needs OpenRouter auth.** With `COUNCIL_OPENCODE_MODEL`
  unset the slot routes to `openrouter/deepseek/deepseek-v4-pro`; without an
  OpenRouter credential it returns `UNAVAILABLE` where V1 ran. Authenticate
  (`opencode auth login --provider openrouter`) or set
  `COUNCIL_OPENCODE_MODEL=""` to keep V1 behaviour.
- **OpenCode persistent sessions.** Every `opencode run` creates a SQLite
  session in `~/.local/share/opencode/`. yellow-council cleans up after each
  invocation via `opencode session delete <id>`, but if the cleanup itself
  fails (rare), sessions accumulate. Periodic manual `opencode session list`
  audit is recommended.
- **The in-process slot has no timeout bound.** `COUNCIL_TIMEOUT` covers only
  the three CLI reviewers; a `claude-reviewer` run that never returns blocks
  the whole fan-out with no fallback (detail: `council.md`'s Failure Modes
  table, "claude-reviewer never returns at all"). Mitigation is prompt-level
  only — see `claude-reviewer.md` Step 2, "Keep this bounded." Worst case,
  cancel and re-run. A real regression versus the 3-reviewer V1, accepted as
  the cost of the in-process slot.
- **"Orchestrator-minted path" is a two-hop trust chain, not one.**
  `council.md` mints `claude-reviewer`'s fenced-output path in a Bash block,
  but the value reaches the agent because the orchestrating model copied the
  printed literal into the spawn prompt — and that turn's context already
  holds the untrusted pack. The `mktemp -u` suffix carries real entropy (no
  attacker-chosen target is reachable) and both `council.md` Step 7 and the
  agent itself now shape-check the path against
  `/tmp/council-claude-fenced-*.txt`, so a substituted lookalike is refused
  rather than read. What is NOT enforced: the substitution itself is an LLM
  turn, not deterministic templating. Same class of prompt-plus-containment
  enforcement as the agy limitation below.
- **`review` mode truncates large changes.** A diff over 60K bytes is reduced
  to `git diff --stat` plus its first 200 lines; changed-file excerpts stop at a
  30K combined budget; and if the measured pack still exceeds 100K bytes,
  excerpts are dropped from the end until it fits. The thresholds are set by the
  tightest consumer — OpenCode rejects packs over 120000 bytes and returns
  `UNAVAILABLE` — not by what the reviewers could otherwise digest. Consequence
  worth stating plainly: on a wide change the council forms verdicts on a
  partial view. Both reductions are marked in the pack, so a reviewer that cites
  a file it never received is a bug, not a hallucination to ignore.
- **A cancelled claude-reviewer leaves its raw output readable until the
  sweep.** `claude-reviewer` creates its fenced-output file with the `Write`
  tool under the ordinary process umask (0644 on a default umask 022), and
  `council.md` takes the mode down to 0600 in Step 4 — but Step 4 only runs
  when the slot returns and parses. If the in-process reviewer is cancelled or
  hangs, the `chmod` never executes and the file, holding RAW un-redacted
  review text, stays world-readable in `/tmp` until the age-gated sweep
  reclaims it or the OS reaps `/tmp`. The sweep removes only files older than
  `STALE_MINUTES=1440` (24 hours is the eligibility threshold, not a maximum
  retention) and runs only when a later `/council` invocation reaches Step 4.
  Closing this properly means minting the path inside a private
  `mktemp -d`, which every path guard in `council.md` rejects on purpose —
  see the `chmod` site for why that trade was taken. On a multi-user host,
  cancel a hung `/council` and remove `/tmp/council-claude-fenced-*.txt`
  by hand rather than waiting for the sweep.
- **agy workspace trust in print mode is unverified.** The Antigravity CLI
  tracks `trustedWorkspaces` in its settings; the 2026-08-01 spike ran only
  in an already-trusted repo. If a first `/council` run in a new directory
  hangs, run bare `agy` once — interactive first-run onboarding handles trust and token migration (`-p` is explicitly noninteractive and may repeat the hang); the reviewer's timeout
  guard catches the hang and reports TIMEOUT either way.
- **agy has no read-only mode.** `--sandbox` restricts the terminal only —
  the 2026-08-01 spike confirmed agy will create files in print mode with
  no permission prompt, and agy 1.0.2 ships no read-only tool policy flag.
  What IS enforced: the reviewer runs agy with its cwd in the throwaway
  pack dir (repo checkout stays out of the workspace), an explicit
  no-file-modification instruction in the `-p` prompt, and agy's own
  output is fenced before being handed back to `/council` so an injected
  instruction in its response can't execute in the orchestrator's context
  either. What is NOT enforced: a prompt-injected pack (a hostile PR diff
  or issue body) could still instruct agy to attempt an absolute-path
  write outside the pack dir — nothing flag-level blocks that attempt;
  this is prompt-plus-containment enforcement, weaker than the retired
  `--approval-mode plan`. Follow-up: if a future agy release ships an
  enforceable read-only tool policy flag, adopt it here and retire this
  limitation. Treat any unexpected file mutation after a council run as a
  bug report for this plugin.
- **Private-key redaction has known leak shapes.** Redaction classifies at
  BEGIN time: a marker that is the whole line is a real key (redacted until
  END); a marker sharing its line with prose opens a bounded window that
  closes after three non-key-shaped lines. The canonical rule is
  `is_narrow_key_line()` in `skills/council-patterns/SKILL.md` (history in
  `CHANGELOG.md`). Still open: bodies wrapped under 12 characters behind a
  prose-sharing BEGIN; runs of equal-width camelCase tokens right after a
  key-shaped line; a 12–19-character first post-mention slice that lacks
  either required class — one from `[0-9+/=]` or one from `[G-Zg-z+/=]`
  (e.g. no digit, or hex letters only); and keys over 400 lines.
  Serializer-wrapped bodies (JSON string arrays, markdown table columns,
  `\n`-escaped strings) are unwrapped by `key_text()` for the body tests
  only; the BEGIN-time classifier still sees `strip_deco()` alone, because
  normalizing the marker line promoted ordinary quoted mentions to real keys
  and swallowed the reviewer's `Verdict:` block. Both directions are
  attacker-reachable: change the rule in SKILL.md,
  re-extract it into all four carriers (see Testing), and add a
  `tests/redaction.bats` fixture for each direction first.
- **agy `--dangerously-skip-permissions` is unsafe.** It auto-approves every
  tool permission request, including writes (same class as the retired
  gemini `--yolo`). yellow-council MUST NOT use it.
- **Legacy `gemini` binary is dead for consumer tiers.** Google stopped
  serving Gemini CLI requests for consumer subscriptions on 2026-06-18. A
  present `gemini` binary does not mean a working one; the reviewer checks
  for `agy` only.
- **Codex timeout cap is 300s when reused via yellow-codex.** The existing
  `codex-reviewer` agent uses a 300s timeout. yellow-council's `COUNCIL_TIMEOUT`
  affects only Gemini and OpenCode; Codex honors its own agent timeout, and
  the in-process `claude-reviewer` has no subprocess to bound at all. If
  Codex routinely times out at 300s for council use, file a yellow-codex
  enhancement issue rather than modifying `codex-reviewer.md`.
- **No fresh-machine install CI.** No automated CI job verifies that Claude
  Code's runtime accepts the plugin manifest. A manual fresh-install test
  is required before each release (procedure documented in
  `docs/testing/yellow-council-manual-tests.md`).
- **OpenCode large minor-version jumps trigger a one-time SQLite migration**
  (2–5 minutes). After running `opencode upgrade` from v1.1.x to v1.14+, the
  next `opencode run` invocation performs a database migration that may
  exceed the council's `COUNCIL_TIMEOUT` (default 600s). Run
  `opencode run "test"` once interactively after each upgrade before relying
  on the agent for time-bounded invocations.
- **Codex evidence depends on Codex quoting the line.** `codex-reviewer`
  asks Codex for the cited line and emits it as the finding's `Evidence:`
  quote; when Codex returns none it emits `Evidence: N/A`, which verifies as
  `no-evidence`, and a quote of the wrong line lands as `no-match`. An older
  yellow-codex without the quote leaves every Codex finding `no-evidence`.
- **Reviewer line numbers are estimates.** Packs do not number excerpt lines,
  so a citation can miss the ±3 window and land in Unverified Claims
  (`no-match`) though the code is real. Treat the manual 2.6 scenarios as the
  calibration before changing the window.
- **Step 7's `Write` is not path-scoped.** 7c refuses any staging directory
  that is not this run's (shape, owner, token) and reads only
  `<dir>/synthesis.md`, so nothing destructive trusts the relayed path and a
  stray write elsewhere is never read or deleted. It does not stop a
  deliberate `Write`; a `Write` deny rule does. A run abandoned between 7a and
  Step 9 leaves the staged synthesis (and, after 7c, the assembled report) in
  its 0700 `/tmp` directory until a later 5a sweep (24 hours).
- **Single-shot V1.** No multi-round iterative review. Deferred V2 features
  (XML evidence contract, quorum aggregation, `--round 2`, `/council fleet`) are
  listed once, in `commands/council/council.md` "V2 Trajectory".

## Attribution

Algorithmic ideas borrowed from `99xAgency/GodModeSkill` at commit
`b693d1da498cbcfc2e5cba1f85b3d341205bfeb0`, MIT-licensed. No code copied; if
verbatim code lift occurs in a future PR, add `third_party/GodModeSkill.LICENSE`
and per-file attribution headers per MIT requirements.
