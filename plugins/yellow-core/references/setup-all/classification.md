# Marketplace readiness rules and dashboard order

<!-- setup-all-classification:start -->

**gt-workflow:**

If `gt` reads `SKIPPED (stack provider is github)`, the repository uses GitHub
stacks: report **NOT USED** with detail "stack provider is github" and skip the
rules below. An enabled gt-workflow here is a provider conflict that Step 2.5
reports; it is not a setup gap.

`/gt-workflow:gt-setup` stops when the repo is not initialised (`graphite_repo` missing OR
`gt_trunk` unavailable), so both checks are required. `gt_trunk: SKIPPED` (no
`gt`, or not in a git repo) is a failure, not a pass.

- READY: `git_repo` ok AND `gt` OK AND `jq` OK AND `graphite_auth` present AND
  `graphite_repo` present AND `gt_trunk` names a branch (not `UNAVAILABLE`, not
  `SKIPPED`) AND `.graphite.yml` present
- PARTIAL: every READY condition except `.graphite.yml`, which is missing
- NEEDS SETUP: any of `git_repo`, `gt`, `jq`, `graphite_auth`, `graphite_repo`
  or `gt_trunk` fails

Whatever the status, if `gt_mcp_check` is `too_old`, add to the Detail column:
"gt is below 1.6.7 (show the version from that row), so the bundled Graphite MCP
server is unavailable; upgrade gt". The CLI workflow still works, so this does
not change the status.

**github-workflow:**

Provider of the `stacked-pr` capability group and the recommended one when none
is selected (see the Alternative Provider Groups section below). It is
classified like any other plugin, but its setup is only ever offered when it is
the **enabled** provider — a user running Graphite must never be asked to
configure GitHub stacks as well.

If `gh_stack_ext` reads `SKIPPED (stack provider is graphite)`, report **NOT
USED** with detail "stack provider is graphite" and skip the rules below, for
the same reason as gt-workflow above.

- READY: `gh` OK AND `gh_auth` OK AND `gh_stack_ext` OK AND `gh_stack_git` OK
- PARTIAL: `gh` OK AND `gh_auth` OK AND `gh_stack_ext` OK AND `gh_stack_git` is
  `OUTDATED` — gh-stack needs Git 2.36+; detail: "upgrade git to 2.36 or newer
  (show the version from that row)"
- UNKNOWN: `gh` OK AND `gh_auth` OK AND `gh_stack_ext` OK AND `gh_stack_git` is
  `UNAVAILABLE` — git's version was never read; do NOT report READY
- PARTIAL: `gh` OK AND `gh_auth` OK AND `gh_stack_ext` is `OUTDATED` — the
  official extension is older than the tested version; detail: "upgrade with
  `gh extension upgrade stack`, in every clone's environment at once"
- PARTIAL: `gh` OK AND `gh_auth` OK AND `gh_stack_ext` is `MISSING` — the
  provider plugin is installed but the official `github/gh-stack` extension is
  not; detail: "install with `gh extension install github/gh-stack`"
- PARTIAL: `gh` OK AND `gh_auth` OK AND `gh_stack_ext` is `WRONG_OWNER` — a
  third-party extension holds the `gh stack` name, so the official one cannot be
  installed beside it; detail: "a `stack`-named gh extension is installed that
  is not `github/gh-stack`; remove it with `gh extension remove stack`, then
  `gh extension install github/gh-stack`"
- UNKNOWN: `gh` OK AND `gh_auth` OK AND `gh_stack_ext` is `UNAVAILABLE` —
  `gh extension list` itself failed, so the extension's state was never read.
  Report it as undetermined; do NOT offer the install and do NOT report READY.
  Suggest re-running after checking `gh auth status`.
- NEEDS SETUP: `gh` missing OR `gh_auth` NOT AUTHENTICATED

**yellow-ruvector:**

- READY: `node20_check` ok AND `npm` OK AND `jq` OK AND `ruvector` OK
  (plugin-managed install) AND `.ruvector/` exists
- PARTIAL: `node20_check` ok AND `npm` OK AND `jq` OK AND `.ruvector/` exists
  AND `ruvector` NOT INSTALLED — the plugin installs it on the next session
  start (prewarm hook) or via `/ruvector:setup`; detail: "plugin-managed
  ruvector not installed yet"
- NEEDS SETUP: `node20_check` not ok, `npm` or `jq` missing (the install runs
  `npm ci` and the hooks need `jq`), or `.ruvector/` missing

**yellow-morph:**

The Morph API key can be supplied via either the plugin's `userConfig` prompt
(stored in the system keychain, preferred) or a shell `MORPH_API_KEY` export
(power-user fallback). Neither is visible to shell checks directly, so treat
READY as "key is configured via _some_ path" and rely on `/morph:status` for
authoritative OFFLINE detection.

- READY: `node2222_check` ok AND `npm` OK AND `rg` OK AND either of: (a) shell
  `MORPH_API_KEY` set, OR (b) `pluginConfigs.yellow-morph.options.morph_api_key`
  present in `~/.claude/.credentials.json` (userConfig was answered). Detection:
  classification derives from the `MORPH_API_KEY` row already produced by Step 1
  — if it shows `set (shell env)` or `set (userConfig)`, condition (b) is
  satisfied. Do NOT re-run a grep here; the Step 1 row is the source. It is a
  key-name match in `${CLAUDE_CONFIG_DIR:-~/.claude}/.credentials.json`, not a
  path-scoped lookup, and `/morph:status` remains authoritative.
- PARTIAL: local prerequisites are satisfied but neither the shell env var nor
  the userConfig option is detectable — the plugin will install but the MCP
  server will not start. Recommend running `/morph:setup` or answering the
  userConfig prompt at next plugin-enable.
- NEEDS SETUP: any local prerequisite missing (`node2222_check` — `/morph:setup`
  requires Node 22.22.0 or later — `npm`, or `rg`).

**yellow-cursor:**

Alternative provider of the `remote-agent` capability group (see the Alternative
Provider Groups section below) and the **preferred** member — `yellow-devin`
below is the legacy path. `credential-status.json` is not emitted for this
plugin in v1 (it has no MCP server and no SessionStart hook writing that file),
so classification reads Step 1's `CURSOR_API_KEY` row plus the
`cursor_stored_login`, `cursor_cli_resolved` and `cursor_sdk_resolved` probes
directly. The plugin has no `userConfig`: the CLI reads `CURSOR_API_KEY` or the
Cursor SDK's stored login. Every command fails with `CURSOR_SDK_MISSING` until
`/cursor:setup` installs `@cursor/sdk`.

- READY: `cursor_cli_resolved` is `OK` AND `cursor_sdk_resolved` is `OK` AND
  `jq` OK AND `node2222_lt25_check` ok AND (`CURSOR_API_KEY` shows
  `set (shell env)` OR `cursor_stored_login` is `present`)
- PARTIAL: plugin enabled but any READY condition fails while at least one of
  the CLI or a credential source resolved — detail names the gap, e.g.
  "@cursor/sdk not installed — run `/cursor:setup`"
- NEEDS SETUP: neither the CLI nor any credential source resolved

**yellow-devin:**

Legacy remote-agent provider — `yellow-cursor` above is preferred; this plugin
remains supported for existing Devin workflows and security fixes only.
Credentials may come from shell env vars or the plugin's `userConfig` prompt,
but 8 of 9 devin commands read `$DEVIN_SERVICE_USER_TOKEN` / `$DEVIN_ORG_ID`
directly via curl — only shell env is fully functional. Classification derives
from the two Step 1 rows (`set (shell env)` / `set (userConfig)` / `NOT SET`).
On macOS, userConfig values live in the system keychain and are invisible to
Step 1's file grep — a keychain-only credential shows `NOT SET`; `/devin:setup`
is the authoritative check.

- READY: `curl` OK AND `jq` OK AND both rows show `set (shell env)`
- PARTIAL: `curl` OK AND `jq` OK AND both rows resolved, but at least one only
  as `set (userConfig)` — detail: "userConfig is set but the shell env var is
  unset; /devin:\* commands call curl directly and will return 401. Export the
  vars (or see /devin:setup)."
- NEEDS SETUP: `curl` missing OR `jq` missing OR either row `NOT SET`

**yellow-jules:**

Experimental remote-agent provider — `yellow-cursor` above is preferred. The CLI
reads `JULES_API_KEY` from the shell environment only (no `userConfig`), so
classification reads Step 1's `JULES_API_KEY` row and the `jules_cli_resolved`
probe. Whether the pinned Jules SDK is installed is not visible here;
`/jules:setup` is the authoritative check and installs it only with consent.

- READY: `jules_cli_resolved` is `OK` AND `JULES_API_KEY` shows
  `set (shell env)` — detail notes that `/jules:setup` verifies the SDK
- PARTIAL: plugin enabled but `jules_cli_resolved` is `NOT FOUND`, OR the CLI
  resolved but `JULES_API_KEY` is `NOT SET` — detail: "export `JULES_API_KEY`,
  then run `/jules:setup` to verify or install the SDK"
- NEEDS SETUP: neither the CLI nor the credential resolved

**yellow-agy:**

Local successor to yellow-jules (`/agy:*` delegate commands). Classify from Step
1's `agy:` row (the same row yellow-council reads), the `agy_cli_resolved` row,
and `jq`, which `/agy:setup` needs to record the host. On Windows agy may live
only inside WSL, which this dashboard does not probe. `/agy:setup` is
authoritative: it checks agy 1.4.12 or later, no API-key or Vertex variables,
overages off (`useG1Credits: false`), no loose permission settings, and no
enabled agy MCP server the owner has not allowed by name
(`setup --allow-mcp <name>`, run by the owner), then records the host.

Never READY: the version row alone cannot confirm subscription-only auth,
overages off, the permission settings or the MCP servers, so `/agy:setup` must
run.

- PARTIAL: `agy_cli_resolved` OK AND `jq` OK AND either `agy` OK with version
  1.4.12 or later, OR `agy` NOT FOUND on a host where Step 1's `wsl.exe` row is
  OK — detail: "run `/agy:setup` to check auth, overages, permissions, MCP
  servers and the WSL bridge"
- NEEDS SETUP: `agy` NOT FOUND and the `wsl.exe` row is NOT FOUND; `agy` OK but
  older than 1.4.12 or with no parseable version (`AGY_VERSION`: update agy);
  `agy_cli_resolved` NOT FOUND; or `jq` NOT FOUND. The `agy_cli_resolved` suffix
  picks the detail: `(not enabled here)` with the plugin installed → "installed
  but disabled; enable yellow-agy", and do not offer `/agy:setup` until it is
  enabled; `(enabled, dist/cli.js missing)` → "reinstall yellow-agy";
  `(plugin state unknown)` (`claude plugin list --json` or its parse failed) →
  UNKNOWN, "plugin state unknown; re-run /setup:all", and offer nothing for
  yellow-agy.

**yellow-semgrep:**

Prefer the credential-status file from Step 1.6 over shell-env-only probes; a
file reported `malformed` counts as absent. The wrapper script honors both
userConfig and shell env as of v4.1.0.

- READY: `curl` OK AND `jq` OK AND `semgrep` OK AND (status file shows
  `semgrep_app_token` present, OR status file absent AND `SEMGREP_APP_TOKEN` set
  in shell env)
- PARTIAL: token resolved (per status file or shell env) but `semgrep` CLI is
  missing
- NEEDS SETUP: token absent (status file shows `0/1 present` OR file absent AND
  shell env unset) OR `curl` missing OR `jq` missing

**yellow-research:**

Prefer the credential-status file from Step 1.6 over shell-env-only probes; a
file reported `malformed` counts as absent. The 3-element fallback wrapper means
keys may be resolved from the keychain (invisible to the dashboard's Bash
subprocess) — the status file is the only accurate signal.

Compute bundled source availability out of 5:

1. `exa_api_key` present per status file, OR `EXA_API_KEY` set in shell env
   (legacy path when status file absent)
2. `tavily_api_key` present per status file, OR `TAVILY_API_KEY` set
3. `perplexity_api_key` present per status file, OR `PERPLEXITY_API_KEY` set
4. Parallel Task tool visible via ToolSearch
5. Ceramic counts when `ceramic_search` is visible via ToolSearch (OAuth; no API
   key).

- READY: all 5 bundled sources available
- PARTIAL: 1-4 bundled sources available
- NEEDS SETUP: 0 bundled sources available

If the status file is absent AND no shell env vars are set, surface a hint:
"yellow-research credentials not detected — restart Claude Code to populate the
status file, or run
`/plugin disable yellow-research && /plugin enable yellow-research` to
re-trigger the userConfig prompts."

**yellow-linear:**

- READY: the stack provider's tooling is ready AND
  `mcp__plugin_yellow-linear_linear__list_teams` is visible. The tooling is
  `gh` OK AND `gh_stack_ext` OK when `stack_probe_target` is `github`; `gt` OK
  when it is `graphite`; and either of those when it is `both`
- PARTIAL: Linear MCP is visible but that tooling is not ready (branch-driven
  workflows lose their stack path)
- NEEDS SETUP: Linear MCP tool is not visible in the current session

**yellow-debt:**

- READY: `git_repo` ok AND `repo_root` writable AND `git` OK AND `jq` OK AND
  `yq` OK AND `realpath` OK AND `yellow-core` installed AND `yellow-linear`
  installed. `gt` is not required: `/debt:fix` submits through the enabled
  stacked-PR provider, whose own row reports its tooling.
- PARTIAL: all required local checks pass AND `yellow-core` installed, but
  `yellow-linear` is NOT INSTALLED (optional — only `/debt:sync` needs it)
- NEEDS SETUP: any required local check fails OR `yellow-core` is NOT INSTALLED
  (non-optional dependency: debt commands source `validate_file_path()` from
  yellow-core/lib/validate-fs.sh and fail without it)

**yellow-ci:**

- READY: `gh` OK AND `jq` OK AND `ssh` OK AND `gh_auth` OK AND
  `.claude/yellow-ci.local.md` exists AND `yellow-linear` installed
- PARTIAL: `gh` OK AND `jq` OK AND `gh_auth` OK AND config exists, but `ssh` is
  missing (only self-hosted runner diagnosis needs it) — OR all other READY
  conditions hold but `yellow-linear` is NOT INSTALLED (optional — only
  `/ci:report-linear` needs it)
- NEEDS SETUP: `gh` missing OR `jq` missing OR `gh_auth` NOT AUTHENTICATED (the
  `ci-setup` skill stops on it) OR config missing

**yellow-review:**

- READY: `gh` OK AND `jq` OK AND `gh_auth` OK AND `awk` OK AND `flock` OK AND
  `realpath` OK AND `yellow-core` installed. `gt` is not required: review pushes
  route through the enabled stacked-PR provider, whose own row reports its
  tooling.
- PARTIAL: required local review checks pass, but `yellow-core` is NOT
  INSTALLED, OR `flock` or `realpath` is NOT FOUND — reviews still run, but
  every review-findings ledger write fails; detail: "ledger degraded: install
  flock/realpath (macOS: `brew install flock coreutils`), then run
  `/review:setup`"
- NEEDS SETUP: any required local review check fails (`awk` NOT FOUND means
  `/review:resolve`'s commit and verify scripts cannot run)

**yellow-browser-test:**

Run a project-type heuristic before classifying. Read `web_signal_count` from
Step 1's "Web App Signals" section (the bash dashboard probes `package.json` for
framework deps, `Gemfile` for Rails, `requirements.txt`/ `pyproject.toml` for
Django/Flask/FastAPI, `go.mod` for Gin/Echo/Fiber/Chi/ Gorilla, `Cargo.toml` for
Axum/Actix/Rocket/Warp, PaaS configs
`fly.toml`/`render.yaml`/`vercel.json`/`netlify.toml`, and Compose files
(`compose.y*ml`, `docker-compose.y*ml`) for HTTP port mappings).

If `web_signal_count` is `0` AND `.claude/yellow-browser-test.local.md` is
absent, OMIT this plugin from the dashboard entirely — a non-web-app repo
(dotfiles, CLI tool, library) has nothing for browser-test to target.

Classification when `web_signal_count >= 1` OR config file present:

- READY: `.claude/yellow-browser-test.local.md` exists AND `agent-browser` OK
- RECOMMENDED: `web_signal_count >= 1` but
  `.claude/yellow-browser-test.local.md` is missing — emit "Web app detected;
  run `/browser-test:setup` to enable testing." This is informational, not a
  NEEDS SETUP error.
- NEEDS SETUP: config file exists but `agent-browser` missing — detail notes
  that installing it needs `npm` and Node 22.22.0 or later

If `web_signal_count` is `0` AND no config file: omit from dashboard.

**yellow-docs:**

- READY: `git_repo` ok AND `git` OK
- NEEDS SETUP: `git` missing OR not in a git repository

**yellow-composio:**

The bundled MCP is native HTTP at `https://connect.composio.dev/mcp`. Claude
Code authenticates it with browser OAuth. There is no API key and no
credential-status file.

Define `composio_tools_visible` from Step 1.5: the recorded tool
`mcp__plugin_yellow-composio_composio-server__COMPOSIO_SEARCH_TOOLS` is present,
OR ToolSearch also returned `mcp__claude_ai_composio__COMPOSIO_SEARCH_TOOLS` or
`mcp__composio-server__COMPOSIO_SEARCH_TOOLS`. The last two are legacy prefixes
and are not in the recorded probe list.

- READY: `composio_tools_visible` AND `.claude/composio-usage.json` exists. `jq`
  missing is degraded usage tracking, not a setup failure. Tool visibility
  proves registration, not authentication (a rejected OAuth session can still
  leave a stale usage file behind) — set the Detail column to "tools visible;
  auth not verified — run `/composio:status` or `/composio:setup` to probe"
  rather than implying a live health check happened.
- PARTIAL: `composio_tools_visible` AND the usage counter
  (`.claude/composio-usage.json`) is missing → run `/composio:setup`.
- NEEDS SETUP: not `composio_tools_visible`. Open `/mcp`, select
  `composio-server`, and choose Authenticate. Complete the browser login, then
  restart Claude Code if the tools are still missing. On WSL or headless hosts,
  run `claude mcp login plugin:yellow-composio:composio-server --no-browser` in
  a separate terminal; `/composio:setup` has the rest.

**yellow-codex:**

- READY: `codex` binary found in PATH AND version >= 0.140.0 AND
  (`OPENAI_API_KEY` set OR `codex_login` ok OR `~/.codex/auth.json` exists).
  Current CLIs keep ChatGPT login in the OS keyring, so `codex_login` is the
  normal signal; `auth.json` only covers pre-0.118 installs. `timeout`,
  `probe_error` and `unverified` mean auth is unknown, not absent: report it as
  such and point at `/codex:setup`.
- PARTIAL: `codex` binary found AND version >= 0.140.0, but auth not configured
- NEEDS SETUP: `codex` binary not found OR version < 0.140.0

**yellow-council:**

Required system tools: `bash` on PATH (the council scripts run under `bash`,
even from a zsh session), `shell_check` ok (bash 4.3+ or zsh), `timeout`, `jq`,
`od`, `sort` and `council_extra_tools` ok (`mktemp`, `awk`, `sed`, `grep`,
`find`, `cp`, `ln`, `chmod`, `cmp`, readable `/dev/urandom`), plus `yellow-core`
installed (Claude Code disables the council without it). Reviewer CLIs: `agy` >=
1.0 (Gemini slot; a legacy `gemini` binary does not count), `opencode` >= 1.14,
and yellow-codex installed. OpenRouter auth for OpenCode is not probed here;
`/council:setup` checks it.

- READY: required system tools present AND all 3 reviewer CLIs installed
- PARTIAL: required system tools present AND 1 or 2 of 3 reviewer CLIs installed
  — council runs with reduced coverage
- NEEDS SETUP: any required system tool missing, `yellow-core` NOT INSTALLED, OR
  0 of 3 reviewer CLIs installed

**yellow-goal:**

Classify from Step 1's `goal-gen` row (`$GOAL_GEN_BIN` or `goal-gen`,
`version --json`); the pin is `0.5.0` (`plugins/yellow-goal/src/pin.ts`) and
`/goal:setup` is authoritative.

- READY: `goal-gen` OK with version `0.5.0` AND `yellow-core` installed AND
  `node2222_lt25_check` ok (engines pin `>=22.22.0 <25.0.0`)
- PARTIAL: never — missing binary or version mismatch is fail-closed
- NEEDS SETUP: `goal-gen` NOT FOUND (`GOAL_ENGINE_MISSING`), a version other
  than `0.5.0` (`GOAL_ENGINE_VERSION_MISMATCH`), `UNPARSEABLE`
  (`GOAL_ENGINE_UNPARSEABLE`), `yellow-core` NOT INSTALLED (required
  dependency), or `node2222_lt25_check` not ok

**yellow-claudemod:**

- READY: Step 1's `claude:` row is OK with a version of 2.1.301 or later (the
  hooks module needs `agent.spawn` for Agent-tool subagents)
- PARTIAL: never — the downshift is off by default by design, and the ledger
  needs no setup
- NEEDS SETUP: the `claude:` row is NOT FOUND OR its version is older than
  2.1.301 or unparseable

**yellow-core:**

- If `statusLine_key` is `unavailable`, report UNKNOWN. If Python is
  missing, ask the user to install Python 3 and rerun setup. Otherwise
  report the unavailable helper. Offer no setup or refresh.
- UNKNOWN takes priority if `statusLine_key` is `parse_error`, the script is
  `invalid` or `unknown`, `disableAllHooks` is unverified, or any required
  probe is absent. Report the failed checks. Offer no setup or refresh.
- READY: `python37_check` ok AND `<config>/yellow-statusline.py` exists AND
  `statusLine_key` is `yellow` (the installed command, optionally preceded by
  its observer) AND `disableAllHooks` is `False`
- PARTIAL: same checks as READY, except `disableAllHooks` is `True`
- A different command (`other`) never confirms a refresh. Keep any custom
  command until the user approves a replacement.
- NEEDS SETUP: a known missing script or setting, a different command,
  or a failed Python prerequisite when all status probes are conclusive
<!-- setup-all-classification:end -->

Show **NOT USED** and **DISABLED** rows in the dashboard but leave them out of
the NEEDS SETUP count and the setup offers.

Display the dashboard in this order:

<!-- setup-all-dashboard-example:start -->

```text
Marketplace Setup Dashboard
===========================

  Plugin               Status          Detail
  -------------------  -----------     ------------------------------------------
  gt-workflow          READY           Graphite auth detected, repo initialized
  github-workflow      PARTIAL         gh authenticated, github/gh-stack not installed
  yellow-ruvector      PARTIAL         Plugin-managed ruvector not installed yet
  yellow-morph         PARTIAL         Local tools ready, Morph API key not configured
  yellow-cursor        READY           CLI resolved, credentials configured (alternative provider — not enabled)
  yellow-devin         NEEDS SETUP     DEVIN_SERVICE_USER_TOKEN not set
  yellow-jules         NEEDS SETUP     JULES_API_KEY not set (experimental provider — not enabled)
  yellow-agy           PARTIAL         agy not on PATH; run /agy:setup to check the WSL bridge
  yellow-semgrep       PARTIAL         Token set, semgrep CLI missing
  yellow-research      PARTIAL         2/5 bundled sources available
  yellow-linear        READY           Linear MCP visible, Graphite available
  yellow-debt          PARTIAL         Required tools ready, yellow-linear missing
  yellow-ci            READY           gh authenticated, runner config present
  yellow-review        PARTIAL         Review prerequisites ready, yellow-core missing
  yellow-browser-test  NEEDS SETUP     agent-browser missing
  yellow-docs          READY           git available, repo is a git repository
  yellow-composio      PARTIAL         MCP visible, usage counter missing
  yellow-codex         PARTIAL         codex v0.140.0 found, OPENAI_API_KEY not set
  yellow-council       PARTIAL         1 of 3 reviewer CLIs installed (Codex only)
  yellow-goal          NEEDS SETUP     goal-gen missing from PATH
  yellow-claudemod     READY           Claude Code 2.1.302 (downshift off)
  yellow-core          PARTIAL         statusLine installed, disableAllHooks=true

  Summary: X ready, Y partial, Z need setup
```

<!-- setup-all-dashboard-example:end -->

Be specific in the Detail column. Name the missing tool, env var, config file,
or bundled research source count rather than using generic labels.
