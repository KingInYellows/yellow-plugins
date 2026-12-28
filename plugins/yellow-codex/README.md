# yellow-codex

OpenAI Codex CLI wrapper with review, rescue, and analysis agents for
workflow integration. Codex runs as a supplementary AI agent, providing
independent code review, debugging/rescue capabilities, and codebase research.

## Install

```text
/plugin marketplace add KingInYellows/yellow-plugins
/plugin install yellow-codex@yellow-plugins
```

## Prerequisites

- **Codex CLI** (`codex`) v0.140.0+, a standalone binary: install via
  `curl -fsSL https://chatgpt.com/codex/install.sh | sh` (macOS/Linux), the
  PowerShell installer `irm https://chatgpt.com/codex/install.ps1 | iex`
  (Windows), `brew install --cask codex`, or GitHub Releases. No Node.js
  required.
- **Authentication** -- `OPENAI_API_KEY` env var or `codex login` OAuth

Run `/codex:setup` after install to detect the CLI, verify auth, and
install if needed.

## Model Selection

No command passes `-m` by default. Codex resolves the model in this order:

1. `CODEX_MODEL` environment variable, if set (every Codex run
   forwards it as `-m "$CODEX_MODEL"`).
2. The `model` key in `~/.codex/config.toml`.
3. Your account's default.

`CODEX_SMOKE_MODEL` is separate: it forces a model for `/codex:setup`'s
smoke test only and is retried without it if the API refuses.

If a command reports `Codex rejected model <name>`, the API returned HTTP
400 for that model name — typically a legacy `gpt-5.4`/`gpt-5.4-mini` or a
`gpt-5.x-codex` name under ChatGPT-account auth. Set `CODEX_MODEL` to a
model your account allows, or unset it (and remove the `model` key from
`~/.codex/config.toml`) to fall back to the account default.

## Commands

| Command          | Description                                              |
| ---------------- | -------------------------------------------------------- |
| `/codex:setup`   | Detect CLI, verify auth, install if needed               |
| `/codex:review`  | Invoke Codex review on diff/PR, structured P1/P2/P3 output |
| `/codex:rescue`  | Delegate debugging task to Codex with user approval gate |
| `/codex:status`  | Check Codex processes, sessions, and configuration       |

**Isolation.** Every command and agent here runs Codex read-only, without your
MCP servers, apps, plugins, hooks and command rules, because Codex reads diffs
and code that may contain hidden instructions. Your model, reasoning effort
and login settings still apply. Web search uses OpenAI's cached results, never
live pages, and `web_search = "disabled"` in your config or in
`/etc/codex/config.toml` turns it off. Commands that Codex runs see only basic environment variables such as `PATH`.

Codex is not used, and you get the reason, when:

- `config.toml` sets `profile`, `model_provider` (other than `openai`),
  `openai_base_url`, `chatgpt_base_url` or `oss_provider`. The isolated run
  ignores that file and would send your code somewhere you did not choose.
- System or managed Codex config adds MCP servers.

`/codex:setup` runs the same check, and `/review:pr` and `/council` go on without
the Codex reviewer.

**Rescue permissions.** In `/codex:rescue` and in the Codex option of
`/flow:work`, Codex returns a proposal, and Claude applies it only after you
approve. Rescue also stops when Git cannot record the state of your files, for
example outside a repository or with Git older than 2.31. The state shows later
whether the files moved.

`/codex:rescue` checks each file again just before its first edit. An
ambiguous missing path can stop the whole proposal. Use paths from the
repository root and omit Git's diff prefixes, including `./a/` and `./b/`.
If the edits must land together, discard the proposal before applying any
changes. A later save can cause rescue to skip a file after applying other
edits. If that happens, inspect the combined diff and test the result or
revert only the applied edits. Discarding a proposal cannot undo them.

A diagnosis that needs a build or test which writes files is reported as a
limitation.

## Agents

| Agent            | Category | Description                                                       |
| ---------------- | -------- | ------------------------------------------------------------------ |
| `codex-reviewer` | Review   | Supplementary reviewer spawned by `/review:pr` and `/council`; returns the structured 6-key contract. With `HEAD_OID` and `DIFF_ID`, as `/council` passes them, it sends Codex that exact diff and a copy of the committed files, or nothing |
| `codex-executor` | Workflow | Rescue/debug agent spawned on task failure                        |
| `codex-analyst`  | Research | Codebase research and analysis                                    |

## Skills

| Skill             | Description                                                                       |
| ----------------- | --------------------------------------------------------------------------------- |
| `codex-patterns`  | CLI invocation patterns, output parsing, security conventions                     |
| `codex-readiness` | Check the local Codex CLI and login without a model request                       |

## Bounded Codex support

The shared `codex-readiness` skill checks local CLI version and sanitized native
login status with a 15-second deadline per probe. It performs no model request,
review, rescue, install, login, config change, credential-file read or memory
operation. Native login status proves local authentication state only; remote
execution, quota and model access remain unverified.

Codex distribution is enabled after installed-cache model acceptance.
Only `codex-readiness` is proposed for exposure. Existing Claude commands and
agents keep their separate execution contracts; no Codex-hosted nested model
execution is advertised. Windows native and WSL CLI/login contexts are checked
independently on the selected canonical host.

## Cross-Plugin Dependencies

| Dependency     | Purpose                                                     | Required? |
| -------------- | ------------------------------------------------------------ | --------- |
| yellow-review  | Spawns `codex-reviewer` during PR review                      | Optional  |
| yellow-council | Spawns `codex-reviewer` as a cross-lineage council reviewer   | Optional  |
| yellow-core    | Spawns `codex-executor` on task failure                       | Optional  |

Codex is an enhancement, never a dependency. All existing workflows function
identically without `yellow-codex` installed.

## Limitations

- The automatic reviewer skips diffs above 100,000 estimated tokens. The
  standalone `/codex:review` command asks whether to continue or skip at the
  same threshold. Model selection cannot change either local check. For smaller
  reviews, split the change and record which files each group covers.
- Codex CLI is actively evolving (v0.140.0+) -- flags may change
- Each invocation uses OpenAI API tokens; concurrent use may trigger rate limits
- `codex-reviewer` sends diff content to OpenAI. Set `cross_model_review: off`
  in `yellow-plugins.local.md` (repo or user-level) to stop `/review:pr` and
  `/council` from dispatching it automatically
- `--output-schema` is silently ignored by the `codex exec review` subcommand
  on every model -- use `scripts/codex-propose.sh run --schema <file>` when
  structured JSON is required

## License

MIT

Installed Codex acceptance passed for the selected skill, including safe
failure and unrelated controls. Other plugin components remain excluded.
See [integrated evidence](../../docs/research/codex-phases-2-5-2026-10-06/report.md).
