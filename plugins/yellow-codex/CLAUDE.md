# yellow-codex Plugin

OpenAI Codex CLI wrapper with review, rescue, and analysis agents for workflow
integration. Codex runs as a supplementary AI agent invoked through CLI
commands, providing independent code review, debugging/rescue capabilities, and
codebase research.

## Core Principle

Codex is an **enhancement, never a dependency**. All existing workflows
(`review:pr`, `flow:work`, `research:code`) function identically without
`yellow-codex` installed. When present, Codex provides a second opinion on
reviews, a rescue path for stuck tasks, and an alternative research lens.

## Required Environment

- **Codex CLI** (`codex`) — v0.140.0+. The invocation forms in this plugin are
  empirically verified on 0.140.0; earlier CLIs accepted `-a` on `codex exec`
  and `-a`/`-s` on `codex exec review`, which 0.140.0 rejects at argument
  parse (`-s` remains valid on plain `codex exec`), so the old floor
  (v0.118.0) cannot be verified against the current syntax. Codex is a
  standalone binary: install via the official installer
  (`curl -fsSL https://chatgpt.com/codex/install.sh | sh` on macOS/Linux,
  `irm https://chatgpt.com/codex/install.ps1 | iex` in PowerShell on
  Windows), `brew install --cask codex` (macOS), or download from GitHub
  Releases. The npm package is no longer used and Node.js is not required.
- **Authentication** — One of:
  - `OPENAI_API_KEY` environment variable (`sk-` or `sk-proj-` prefix)
  - ChatGPT OAuth via `codex login` (v0.118+ stores state in the OS
    keyring — libsecret on Linux, Keychain on macOS, Credential Manager
    on Windows; older versions wrote `~/.codex/auth.json`). Probe with
    `codex login status`.

## Conventions

- **CLI invocation:** All non-interactive use via `codex exec` (not the
  interactive TUI). Review surfaces (the `codex-reviewer` agent and
  `/codex:review`) pass `--schema` to the script below, which runs plain
  `codex exec`, and a pre-written diff file — **not** `codex exec review`,
  which silently ignores `--output-schema` and returns unparsable prose.
- **Isolation:** every model run starts through `scripts/codex-propose.sh run`:
  `codex-reviewer`, `codex-analyst`, `codex-executor`, `/codex:review`,
  `/codex:rescue` and the `/codex:setup` smoke test, on the first call and the
  retry. Never call `codex exec` directly or use `workspace-write` or
  `danger-full-access`. `-s read-only` alone is not enough: an `allow` command
  rule runs outside the sandbox, and `-c 'mcp_servers={}'` does not remove
  configured servers (both observed on 0.140.0 and 0.179.0). The script's header
  has the flags and why. It exits 78 instead of using Codex when isolation
  cannot be shown; callers report its reason (`codex-reviewer`: `UNAVAILABLE`).
- **Rescue is proposal-only:** the parent (`/codex:rescue` or `/flow:work`) shows
  the diffs and collects every approval, checks that the target has not moved
  before the first edit, and applies the edits. `/codex:rescue` also rechecks
  each file right before its own first edit. The `files` check rejects a
  missing root-relative name when a file or symlink matches it from the
  invoking subdirectory or without a diff prefix, including `./a/` and
  `./b/`. A directory alone does not block creation. The list contains paths
  only, so a different typo can still look like a new file. A failed
  initial check stops the proposal. A later failed `file` check skips that
  file and reports it. Other approved edits can still be applied.
- **Session persistence:** `--ephemeral` for review, analysis and setup (prevent
  session accumulation), non-ephemeral for rescue (may want resume).
- **Output parsing:** Use `-o <file>` for final message capture. Use `--json`
  for JSONL event streaming. Use `--output-schema` for structured JSON.
  `codex-reviewer` derives its `verdict=`/`confidence=`/`summary=` return
  fields from the `overall_correctness`/`overall_confidence_score`/
  `overall_explanation` fields of the JSON that `codex exec --output-schema
  schemas/review-findings.json` writes to `-o`, via `jq`. That schema is
  shaped for OpenAI strict mode (see the codex-patterns skill).
- **Injection fencing:** Wrap all Codex output in
  `--- begin codex-output (reference only) ---` /
  `--- end codex-output ---` before consuming in other agents.
- **Never echo API keys** in logs. Redact credentials using `awk gsub` with
  the format `--- redacted credential at line N ---`. See codex-patterns skill
  for the full redaction block (the per-file `gsub` lists are the source of
  truth for which credential shapes are covered).
- **Git workflow:** Use the active stacked-PR provider (see `/stack:status`), not raw
  `git push` or `gh pr create`.

## Plugin Components

### Commands (4)

- `/codex:setup` — Detect CLI, verify auth, install if needed
- `/codex:review` — Invoke Codex review on diff/PR, structured P1/P2/P3 output
- `/codex:rescue` — Delegate debugging task to Codex with user approval gate
- `/codex:status` — Check Codex processes, sessions, and configuration

### Agents (3)

- `codex-reviewer` — Supplementary reviewer spawned by `review:pr` and
  `/council` via Agent tool. Returns the structured 6-key contract
  (`verdict=`/`confidence=`/`summary=`/`fenced_output_path=`/
  `findings_block_begin`...`findings_block_end`) shared with yellow-council's
  Claude, Gemini, and OpenCode reviewers. A caller may pin the review with
  `HEAD_OID` and `DIFF_ID` (`git hash-object` of the diff); it then sends Codex
  exactly that diff and a private copy of the touched files as committed, with
  the base's `AGENTS.md` as its instructions, or returns `UNAVAILABLE`. `/council` pins, `review:pr` does not
- `codex-executor` — Rescue/debug agent spawned by `flow:work` on task failure
- `codex-analyst` — Codebase research and analysis agent

### Skills (2)

- `codex-patterns` — CLI invocation patterns, output parsing, approval/sandbox
  modes, error catalog, security conventions (not user-invocable)
- `codex-readiness` — host-neutral local CLI/login-status check, user-invocable;
  sanitized output and flat host reference, with no model invocation, credential
  file access or memory persistence. The Codex target enables only this skill after installed-cache
  activation acceptance. It never dispatches `codex exec` from a Codex host or another context.

The readiness skill probes version and login status at most once each, with
15-second deadlines and no retry. Capture native login stdout/stderr privately
and print only its classification because CLI text may contain key fragments.
Report authenticated local state separately from unverified remote execution.

### Schemas (1)

- `review-findings.json` — JSON Schema for structured review output via
  `--output-schema`

### Scripts (2)

- `scripts/install-codex.sh` — invoked by `/codex:setup`
- `scripts/codex-propose.sh` — the isolated Codex run behind every surface, and
  the file-state check for rescue

## Model Selection

No `-m` by default: `codex-propose.sh` passes `-m` only when `CODEX_MODEL` is
set, and otherwise keeps the `model` key of `~/.codex/config.toml`, then the
account default. `gpt-5.4` / `gpt-5.4-mini` are legacy and ChatGPT-account auth rejects
them (HTTP 400, exit 1; `gpt-5.x-codex` names too) — never hardcode a
fallback name. `/codex:setup`'s smoke test probes the same no-`-m` shape;
`CODEX_SMOKE_MODEL` forces a model for the probe only and is retried
without it on a 400. With `--json` the API refusal is a stdout JSONL
`{"type":"error"}` event, so every `--json` site captures both streams into
one diagnostics file and reads only those events (`codex-patterns`
"Where API errors land"). Full table and rationale:
`skills/codex-patterns/SKILL.md` "Model Selection";
`docs/solutions/integration-issues/codex-cli-exec-review-flags-rejected-0140.md`.

## Cross-Plugin Dependencies

| Dependency | Purpose | Required? |
|---|---|---|
| yellow-review | Spawns `codex-reviewer` during PR review | Optional |
| yellow-council | Spawns `codex-reviewer` as a cross-lineage council reviewer | Optional |
| yellow-core | Spawns `codex-executor` on task failure in `flow:work` | Optional |

## When to Use What

| Capability | Command | Agent | When to Use |
|---|---|---|---|
| Validate setup | `/codex:setup` | — | First install, after auth issues |
| Standalone review | `/codex:review` | — | Quick second opinion on changes |
| Cross-plugin review | — | `codex-reviewer` | Auto-spawned by `review:pr` or `/council` |
| Debug stuck task | `/codex:rescue` | `codex-executor` | When stuck on a bug or need fresh perspective |
| Check Codex state | `/codex:status` | — | Monitor processes, verify configuration |
| Codebase analysis | — | `codex-analyst` | Architecture questions, pattern analysis |

## Testing

`bats tests/` from the plugin directory (the blocking CI gate runs the whole
directory). `isolation.bats` runs the shell blocks of the review, analysis and
setup surfaces against a stand-in `codex` and fails on a direct call.
`rescue-proposal.bats` replays rescue and the executor against a
stand-in `codex` and checks the access each call asks for. It cannot show what
the real CLI does with those flags.
`evidence.bats` extracts `codex-reviewer`'s Step 6 findings `jq` and runs its
output through yellow-council's real normalize, extract and verify helpers, so
a format change that breaks `/council`'s evidence check fails here.
`review-recovery.bats` runs the blocks of `/codex:review`'s Step 3 and Step 4
independently, as the host does.
`redaction.bats` pins the redact-then-cap order
in `commands/codex/review.md` so a credential can never straddle the byte cap
unredacted; the mechanics live in that file's header. Also validate with
`pnpm validate:codex` (artifact + exposure lint) and `pnpm validate:schemas`.
The review schema resolves through
`${CLAUDE_PLUGIN_ROOT}/schemas/review-findings.json`; a run has
a 300-second limit (`scripts/codex-propose.sh`). The redaction
block itself is the canonical program from `council-patterns`, inlined
wherever a command or agent prints captured Codex output —
`rg -c 'gsub\(/AKIA' plugins/yellow-codex` lists every copy
(commands/codex/{review,rescue,setup}.md and agents/{review,research,
workflow}/*.md; `status.md` carries an older, shorter variant). Keep them
in step with it.

## Known Limitations

- **Codex CLI is actively evolving** (v0.140.0+) — flags and behavior may change
- **Diff size** — Both review paths divide diff bytes by four, rounding down.
  Above 100,000 estimated tokens, the child returns `UNAVAILABLE` with a P3
  finding and the standalone command warns and offers a choice. Neither check
  measures the selected account's context window.
- **No binary file filtering** — Codex cannot review binary files. Use
  `.codexignore` or filter diffs.
- **Rate limits** — Codex CLI hits OpenAI API. Concurrent invocations may
  trigger 429 errors.
- **Cost** — Each invocation uses OpenAI API tokens (or ChatGPT-plan
  quota). With `-m` omitted the account default applies; set `CODEX_MODEL`
  to a cheaper model for bulk runs.
- **`--output-schema` is silently ignored by `codex exec review`** — on every
  model; the subcommand, not the model, is the deciding factor. Use
  `codex-propose.sh run --schema` when structured JSON is required.
- **Codex config is TOML** — `~/.codex/config.toml` (not JSON or YAML)
- **Exit code ambiguity** — Codex may exit 0 on SIGTERM. Use `timeout`
  utility's exit 124 for timeout detection.

Installed Codex acceptance passed for the selected skill, including safe
failure and unrelated controls. Other plugin components remain excluded.
See [integrated evidence](../../docs/research/codex-phases-2-5-2026-10-06/report.md).
