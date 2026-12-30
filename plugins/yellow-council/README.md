# yellow-council

On-demand cross-lineage code review for Claude Code. Fans out to four reviewers
in parallel — three external LLM CLIs (Codex, Gemini (via Antigravity CLI),
OpenCode) plus an in-process Claude reviewer that needs no CLI at all — and
synthesizes their verdicts inline.

## Install

```text
/plugin marketplace add KingInYellows/yellow-plugins
/plugin install yellow-council@yellow-plugins
```

yellow-council requires yellow-core `>=2.8.0` from the same marketplace
(installed with it; a missing, disabled or older yellow-core disables
yellow-council). Evidence verification also uses bash 4.4+ and `iconv` for
its exact-match tier, and, optionally, python3 `rapidfuzz` for its fuzzy tier
(`sudo apt install python3-rapidfuzz` on Debian/Ubuntu, `pip install
rapidfuzz` elsewhere). Run `/council:setup` to check them.

### Required external CLIs

- **Antigravity CLI** — `agy` v1.0+ (Google's successor to Gemini CLI, which
  stopped serving consumer subscriptions on 2026-06-18). Run `agy` once
  interactively to migrate auth from an existing Gemini login.
- **OpenCode CLI** — download-then-execute (v1.14+):
  ```bash
  TMP_INSTALLER="$(mktemp)" && trap 'rm -f "$TMP_INSTALLER"' EXIT
  curl -fsSL https://opencode.ai/install -o "$TMP_INSTALLER"
  # Optionally inspect: bat "$TMP_INSTALLER"
  bash "$TMP_INSTALLER"
  ```
- **Codex CLI (optional)** — install `yellow-codex` plugin for Codex coverage.
  Without it, the Codex slot is unavailable. Codex joins `/council review`
  only: its reviewer rebuilds a Git diff and cannot read a plan, symptom or
  question. It is also skipped, with the reason in the report, when that diff
  would not match the one the other reviewers got: the diff is over 60K bytes
  (so the pack is truncated), a file the diff deletes still exists locally, or
  `HEAD` or the working tree changed meanwhile. Its private copy of the
  changed files has a 20 MB total limit. One large file can make Codex
  unavailable. A symlinked `AGENTS.md` in the base supplies only the link
  text, so Codex can miss project rules.

## Usage

The `/council` command takes a mode and arguments:

### `plan` — review a planning doc or design proposal

```text
/council plan docs/brainstorms/2026-05-04-my-feature-brainstorm.md
/council plan "Should we replace the auth middleware with a service-layer guard?"
```

### `review` — council the current diff

```text
/council review
/council review --base origin/develop
/council review --single-pass
```

Without `--base`, review uses the merge base with the configured upstream,
or `origin/main` when there is no upstream. If the upstream tracks a remote
branch with the same name, review prefers the remote's locally recorded
default branch so it includes commits already pushed. If the local remote
`HEAD` is missing, it tries that remote's `main`, then falls back to the
upstream.

Check the reported base when you pushed under a different name or the
remote defaults to a branch other than `main`. Use an explicit base such
as `/council review --base origin/trunk` to include the intended commits.

`--single-pass` skips the order-swapped second synthesis pass in every mode.

### `debug` — investigate a symptom

```text
/council debug "TypeError: cannot read property 'x' of undefined" --paths src/foo.ts,src/bar.ts
```

### `question` — open-ended consultation

```text
/council question "What's the right pattern for retrying idempotent HTTP requests in Go?"
/council question "Is this approach overkill?" --paths plans/my-plan.md
```

### Bare `/council` — print help

```text
/council
```

## Output

Each invocation produces:

- **Inline synthesis** — Headline (verdict count, plus the share of
  low-confidence findings on a two-pass run), an evidence-check count, then
  five buckets: Agreement (verified), Agreement (unverified), Disagreement,
  Single-Reviewer Findings (verified) and Unverified Claims (each with its
  reason, such as `no-match` or `no-evidence`). Every finding's quoted
  `Evidence:` line is checked against the cited file — an exact match within
  three lines (yellow-core's `quote-ground.sh`), then a fuzzy match when
  python3 `rapidfuzz` is installed (`sudo apt install python3-rapidfuzz` on
  Debian/Ubuntu). Every finding carries rubric scores — correctness (from
  that check), completeness, severity calibration, constraint adherence —
  and a well-supported / weakly-supported result. Nothing is dropped:
  unverified findings are listed with their reason. The synthesizer works on
  normalized text under randomized `S1`–`S4` labels and checks itself with a
  second, reverse-order pass; a finding whose ruling flips is shown as a tie
  with both readings, never silently resolved.
- **Persisted report** at `docs/council/<date>-<mode>-<slug>.md` — synthesis
  plus four labeled raw reviewer outputs (each wrapped in injection fences and
  passed through credential redaction — **best-effort, not a guarantee**; see
  the note below before sharing a report).

The user is asked for confirmation before the report file is written.

**Antigravity failures.** When an `agy` call fails, the report shows the error
class and exit code, or the reset time for a quota error, not the CLI's own
message. Run `agy` in a terminal to see the full message.

> **Redaction is best-effort, not a guarantee.** The 11-pattern pass catches
> API keys, tokens and cleanly-formatted PEM private key blocks. It classifies
> a key block once, when it sees the `BEGIN` marker, and only treats the block
> as a real key when that marker is the whole line. A genuine key whose marker
> shares its line with prose (`leaked key: -----BEGIN PRIVATE KEY-----`) runs
> under a bounded window instead; since 2026-09-09 that window recognises a
> narrowly wrapped body by its key-shaped lines and their width, so that
> shape is redacted in full for wrappings of 12 characters or more once a
> key-shaped line starts the width chain and while the block stays within
> the 400-line cap (residuals: narrower wraps, a first slice with no digit
> or hex only, keys over 400 lines). A key wrapped by a serializer (a JSON
> string array, a markdown table column, a `\n`-escaped string) is unwrapped
> for those body tests, so its slices keep the window open until its `END`
> marker. The marker line itself is never unwrapped: treating a quoted marker
> as a real key lets any quoted mention redact a whole reviewer verdict,
> which a hostile diff can trigger deliberately.
>
> Treat `docs/council/` reports as you would any file that has passed through
> a scrubber — review before sharing, and do not commit them to a public
> repository without reading them first. Rationale and the follow-up work are
> in the plugin's `CLAUDE.md` Known Limitations.

> **Large reviews are truncated, and the council may not see the whole change.**
> `/council review` caps what it sends: a diff over 60K bytes is reduced to
> `git diff --stat` plus its first 200 lines, and changed-file excerpts are
> added only until a 30K combined budget is reached. If the assembled pack still
> exceeds 100K bytes, excerpts are dropped from the end until it fits. Every
> reduction is announced in the pack itself — a truncation marker on the diff,
> and a line naming how many files were omitted — so the reviewers know their
> view is partial, but their verdicts are still formed on less than the full
> change. The ceiling is not arbitrary: OpenCode rejects any pack over 120000
> bytes outright and would otherwise return `UNAVAILABLE` for the whole slot.

## Reviewer lineages

| Slot | Runs | Lineage |
|---|---|---|
| Claude | in-process reviewer | Anthropic |
| Codex | `codex` via yellow-codex | OpenAI |
| Gemini | Antigravity CLI (`agy`) | Unknown when unpinned |
| OpenCode | `opencode`, DeepSeek V4 Pro via OpenRouter by default | DeepSeek (a lineage outside the big three) |

`/council` resolves each slot's model from configuration before it fans out,
prints a `COUNCIL_MODELS:` line, shows it in the report header, and warns
(without blocking) when two slots share a known lineage, for example
`COUNCIL_OPENCODE_MODEL=openai/gpt-5.4` alongside Codex. These are configured
models, not observed ones. `agy` picks the Gemini slot's model itself, so that
slot is `agy-default(unknown)` and never triggers a warning: no warning does not
prove that the reviewers are independent.

Codex findings quote their cited line as `Evidence:` and are verified like
the other reviewers'. A finding Codex returns without a quote is `no-evidence`
and lands in Unverified Claims, as does every Codex finding from a yellow-codex
release older than the quote.

A reviewer whose provider reports quota or credit exhaustion returns
`QUOTA_EXHAUSTED`: it is left out of the synthesis like an unavailable reviewer
and the headline names the reset time. Detection matches provider error text, so
Gemini is covered by the `RESOURCE_EXHAUSTED` signal only; a transient rate limit
stays an ordinary error.

> **Upgrading: the OpenCode default now needs OpenRouter auth.** With
> `COUNCIL_OPENCODE_MODEL` unset, the OpenCode slot routes to
> `openrouter/deepseek/deepseek-v4-pro`. Without an OpenRouter credential it
> returns `UNAVAILABLE` where V1 ran. Authenticate with
> `opencode auth login --provider openrouter` (or export `OPENROUTER_API_KEY`),
> set `COUNCIL_OPENCODE_MODEL=""` to keep V1 behaviour, or use
> `COUNCIL_OPENCODE_MODEL=opencode/deepseek-v4-pro` for OpenCode Zen.
> The route spends OpenRouter credit on every run (the spike measured about 38k
> input tokens for a one-word prompt), and any OpenRouter credential found,
> including an `OPENROUTER_API_KEY` exported for another tool, is used.
> `/council:setup` checks the credential and warns when it is missing.

## Configuration

| Var | Default | Purpose |
|---|---|---|
| `COUNCIL_TIMEOUT` | `600` | Timeout in seconds for the three CLI reviewers. The in-process Claude reviewer spawns no subprocess and is not bounded by it |
| `COUNCIL_OPENCODE_MODEL` | `openrouter/deepseek/deepseek-v4-pro` | OpenCode model. Unset uses the default (needs OpenRouter auth); set but empty (`export COUNCIL_OPENCODE_MODEL=""`) passes no `--model`, the V1 behaviour; a non-empty value is passed verbatim, e.g. `opencode/deepseek-v4-pro` (OpenCode Zen) |
| `COUNCIL_OPENCODE_VARIANT` | `high` | OpenCode reasoning effort |
| `COUNCIL_PATH_CHAR_CAP` | `8000` | Per-file content cap for `--paths` |
| `COUNCIL_PATH_MAX_FILES` | `3` | Max `--paths` files per invocation |
| `cross_model_review` (key in `yellow-plugins.local.md`, not an env var) | `auto` | `off` in the repo's or your user-level file stops Codex, Gemini and OpenCode from receiving the pack; only the Claude reviewer runs unless your message for that run asks for the others by name |
| `COUNCIL_DOUBLE_PASS_SYNTHESIS` | `1` | `0` skips the order-swapped second synthesis pass (same as `--single-pass`) |

## What yellow-council does NOT do

- It does NOT block merges. Output is advisory.
- It does NOT modify git state. Read-only file inspection only.
- It does NOT replace `/review:pr` from yellow-review. Its Claude review
  pipeline runs unchanged. Council is for cases where you want
  cross-lineage input.
- It does NOT auto-trigger. Always invoked by the user explicitly.

## V1 / V2

V1 is single-shot, synchronous, advisory-only. V2 shipped the four-reviewer
roster, blind two-pass rubric-scored synthesis and quote-backed evidence
verification with the five-bucket report. Still to come: multi-round
iterative review, lineage-weighted quorum aggregation and persistent-session
fleet management. See `commands/council/council.md` "V2 Trajectory".

## License

MIT. Algorithmic ideas borrowed from `99xAgency/GodModeSkill` (also MIT).
