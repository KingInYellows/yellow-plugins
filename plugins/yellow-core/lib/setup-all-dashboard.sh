# shellcheck shell=bash
# shell-compat: library
# Source inside a subshell so the probes see the caller's shell and cwd.
# Snapshot tool paths upfront to avoid PATH drift in long scripts
_gt=$(command -v gt 2>/dev/null || true)
_gh=$(command -v gh 2>/dev/null || true)

# setup-all-stack-provider:start
# >>> generated: plugin-list-json (source: scripts/snippets/plugin-list-json.sh) >>>
# DO NOT EDIT — regenerate with: pnpm generate:snippets
# shellcheck shell=bash
# `claude plugin list --json` folds project/local enable and disable
# overrides into each row's `enabled` value only for the settings under the
# CURRENT directory's .claude/. From a subdirectory, a project-scope disable
# of a user-scope plugin still reads as enabled. Run it from the repository
# root; an unreachable root is a failed read, never a read from elsewhere.
# Canonical source: scripts/snippets/plugin-list-json.sh — edit there, then
# run `pnpm generate:snippets`. CI (`pnpm validate:snippets`) fails on drift.
plugin_list_json() {
  if [ -n "${1:-}" ]; then
    (cd -- "${1}" >/dev/null 2>&1 && claude plugin list --json)
  else
    claude plugin list --json
  fi
}
# <<< generated: plugin-list-json <<<
# One `claude plugin list --json` call serves the stack-provider choice
# below, Installed Plugins and the remote-agent block. Enablement comes only
# from it: a copy left in ~/.claude/plugins/cache is not an installed plugin.
repo_top=$(git rev-parse --show-toplevel 2>/dev/null || true)
_plugin_list_ok=0
if _plugin_list_json=$(plugin_list_json "$repo_top" 2>/dev/null); then
  _plugin_list_ok=1
else
  _plugin_list_json=""
fi
_enabled_install_path() {
  printf '%s' "$_plugin_list_json" | PLUGIN_ID="${1}" ALL_PATHS="${2:-}" PROJECT_PATH="$repo_top" node -e '
    const fs = require("fs");
    let rows;
    try { rows = JSON.parse(fs.readFileSync(0, "utf8")); } catch { rows = []; }
    if (!Array.isArray(rows)) rows = [];
    // Same rule as summarizeProviders (remote-agent-provider-state.js): project
    // and local rows count only when they belong to the current repository
    // (PROJECT_PATH is the git toplevel; empty outside a repo, so none count).
    const projectPath = process.env.PROJECT_PATH || "";
    const scopeRank = { local: 0, project: 1, user: 2, managed: 3 };
    const candidates = rows
      .filter((row) =>
        row && typeof row === "object" &&
        row.id === process.env.PLUGIN_ID &&
        row.enabled === true &&
        typeof row.installPath === "string" && row.installPath.length > 0 &&
        ((row.scope !== "project" && row.scope !== "local") ||
          (projectPath.length > 0 && row.projectPath === projectPath))
      )
      .sort((a, b) => (scopeRank[a.scope] ?? 9) - (scopeRank[b.scope] ?? 9));
    // A second argument `all` prints every ranked path, one per line.
    const paths = candidates.map((c) => c.installPath).filter((p) => !p.includes("\n"));
    process.stdout.write(process.env.ALL_PATHS === "all" ? paths.join("\n") : (paths[0] || ""));
  ' 2>/dev/null
}
# Which stacked-PR provider's CLI to probe: the .yellow-stack.yml intent,
# else the single enabled provider, else both (probeTarget in
# lib/stack-provider-state.js, the rule /stack:status uses). A repository
# on GitHub stacks never runs gt; a Graphite one never runs
# `gh extension list`.
# Every ranked yellow-core install is tried, so a stale higher-ranked copy
# without the `target` mode does not hide a current lower-ranked one.
_stack_target=""
_stack_cores=""
[ "$_plugin_list_ok" -eq 1 ] && _stack_cores=$(_enabled_install_path 'yellow-core@yellow-plugins' all)
# Outside a repository the library keeps every project/local row, so drop
# them here, as the remote-agent block does: another checkout's provider
# must not decide this one.
_stack_rows=$_plugin_list_json
if [ -z "$repo_top" ] && [ -n "$_stack_cores" ]; then
  _stack_rows=$(printf '%s' "$_plugin_list_json" | node -e '
    let rows;
    try { rows = JSON.parse(require("fs").readFileSync(0, "utf8")); } catch { process.exit(1); }
    if (!Array.isArray(rows)) process.exit(1);
    process.stdout.write(JSON.stringify(rows.filter((r) => !(r && (r.scope === "project" || r.scope === "local")))));
  ' 2>/dev/null) || _stack_rows=$_plugin_list_json
fi
_stack_target=$(printf '%s\n' "$_stack_cores" | while IFS= read -r _stack_core; do
  [ -n "$_stack_core" ] || continue
  [ -f "$_stack_core/lib/stack-provider-state.js" ] || continue
  if _t=$(printf '%s' "$_stack_rows" | node "$_stack_core/lib/stack-provider-state.js" target \
      --plugins-file - --intent-file "${repo_top:-.}/.yellow-stack.yml" --project-path "$repo_top" 2>/dev/null); then
    printf '%s' "$_t"
    break
  fi
done)
case "$_stack_target" in graphite | github) ;; *) _stack_target=both ;; esac
printf 'stack_probe_target: %s\n' "$_stack_target"
unset _stack_cores _stack_rows
# setup-all-stack-provider:end

printf '=== Runtime ===\n'
if command -v node >/dev/null 2>&1; then
  node_ver=$(node --version 2>/dev/null)
  node_major=$(printf '%s' "$node_ver" | sed 's/^v//' | cut -d. -f1)
  printf 'node:               OK (%s)\n' "$node_ver"
  [ "${node_major:-0}" -ge 18 ] && printf 'node18_check:       ok\n' || printf 'node18_check:       too_old\n'
else
  printf 'node:               NOT FOUND\n'
  printf 'node18_check:       missing\n'
fi
# yellow-morph needs Node >= 22.22.0; yellow-cursor and yellow-goal pin
# engines to >=22.22.0 <25.0.0.
if command -v node >/dev/null 2>&1 && node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 22) ? 0 : 1)' 2>/dev/null; then
  printf 'node2222_check:     ok\n'
else
  printf 'node2222_check:     too_old_or_missing\n'
fi
if command -v node >/dev/null 2>&1 && node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit((a > 22 || (a === 22 && b >= 22)) && a < 25 ? 0 : 1)' 2>/dev/null; then
  printf 'node2222_lt25_check: ok\n'
else
  printf 'node2222_lt25_check: out_of_range_or_missing\n'
fi
command -v npm >/dev/null 2>&1 && printf 'npm:                OK (%s)\n' "$(npm --version 2>/dev/null)" || printf 'npm:                NOT FOUND\n'
command -v npx >/dev/null 2>&1 && printf 'npx:                OK\n' || printf 'npx:                NOT FOUND\n'
command -v git >/dev/null 2>&1 && printf 'git:                OK\n' || printf 'git:                NOT FOUND\n'
command -v curl >/dev/null 2>&1 && printf 'curl:               OK\n' || printf 'curl:               NOT FOUND\n'
command -v jq >/dev/null 2>&1 && printf 'jq:                 OK\n' || printf 'jq:                 NOT FOUND\n'
command -v rg >/dev/null 2>&1 && printf 'rg:                 OK\n' || printf 'rg:                 NOT FOUND\n'
[ -n "$_gh" ] && printf 'gh:                 OK\n' || printf 'gh:                 NOT FOUND\n'
command -v ssh >/dev/null 2>&1 && printf 'ssh:                OK\n' || printf 'ssh:                NOT FOUND\n'
command -v semgrep >/dev/null 2>&1 && printf 'semgrep:            OK\n' || printf 'semgrep:            NOT FOUND\n'
command -v yq >/dev/null 2>&1 && printf 'yq:                 OK\n' || printf 'yq:                 NOT FOUND\n'
command -v realpath >/dev/null 2>&1 && printf 'realpath:           OK\n' || printf 'realpath:           NOT FOUND\n'
command -v flock >/dev/null 2>&1 && printf 'flock:              OK\n' || printf 'flock:              NOT FOUND\n'
command -v bash >/dev/null 2>&1 && printf 'bash:               OK\n' || printf 'bash:               NOT FOUND\n'
command -v timeout >/dev/null 2>&1 && printf 'timeout:            OK\n' || printf 'timeout:            NOT FOUND\n'
command -v od >/dev/null 2>&1 && printf 'od:                 OK\n' || printf 'od:                 NOT FOUND\n'
command -v sort >/dev/null 2>&1 && printf 'sort:               OK\n' || printf 'sort:               NOT FOUND\n'
# The rest of /council:setup's required set, plus its /dev/urandom check.
_cn_miss=""
for _cn_t in mktemp awk sed grep find cp ln chmod cmp; do command -v "$_cn_t" >/dev/null 2>&1 || _cn_miss="$_cn_miss $_cn_t"; done
case "$(od -An -N4 -tu4 /dev/urandom 2>/dev/null | tr -d ' \n')" in
  '' | *[!0-9]*) _cn_miss="$_cn_miss /dev/urandom" ;;
esac
[ -z "$_cn_miss" ] && printf 'council_extra_tools: ok\n' || printf 'council_extra_tools: missing%s\n' "$_cn_miss"
unset _cn_miss _cn_t
# yellow-council's blocks need bash 4.3+ or zsh (associative arrays).
if [ -n "${BASH_VERSION:-}" ]; then
  case "$BASH_VERSION" in
    [0-3].*|4.[0-2].*) printf 'shell_check:        too_old (bash %s)\n' "$BASH_VERSION" ;;
    *) printf 'shell_check:        ok (bash %s)\n' "$BASH_VERSION" ;;
  esac
elif [ -n "${ZSH_VERSION:-}" ]; then
  printf 'shell_check:        ok (zsh %s)\n' "$ZSH_VERSION"
else
  printf 'shell_check:        unsupported\n'
fi
# yellow-review's /review:resolve scripts need an awk (any implementation).
command -v awk >/dev/null 2>&1 && printf 'awk:                OK\n' || printf 'awk:                NOT FOUND\n'
command -v ast-grep >/dev/null 2>&1 && printf 'ast-grep:           OK\n' || printf 'ast-grep:           NOT FOUND\n'
command -v agent-browser >/dev/null 2>&1 && printf 'agent-browser:      OK\n' || printf 'agent-browser:      NOT FOUND\n'
# setup-all-gt-probe:start
if [ "$_stack_target" = github ]; then
  printf 'gt:                 SKIPPED (stack provider is github)\n'
  printf 'gt_mcp_check:       SKIPPED (stack provider is github)\n'
else
  [ -n "$_gt" ] && printf 'gt:                 OK (%s)\n' "$("$_gt" --version 2>/dev/null | head -n1)" || printf 'gt:                 NOT FOUND\n'
  # gt-workflow's bundled Graphite MCP server (`gt mcp`) needs gt 1.6.7+.
  if [ -n "$_gt" ]; then
    _gt_ver=$("$_gt" --version 2>/dev/null | head -n1 | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -n1)
    if [ -z "$_gt_ver" ]; then
      printf 'gt_mcp_check:       unknown (could not parse gt --version)\n'
    elif printf '%s\n' "$_gt_ver" | awk -F. '{ exit !($(1) > 1 || ($(1) == 1 && ($(2) > 6 || ($(2) == 6 && $(3) >= 7)))) }'; then
      printf 'gt_mcp_check:       ok\n'
    else
      printf 'gt_mcp_check:       too_old (%s < 1.6.7)\n' "$_gt_ver"
    fi
    unset _gt_ver
  else
    printf 'gt_mcp_check:       SKIPPED (gt not found)\n'
  fi
fi
# setup-all-gt-probe:end
# yellow-ruvector installs ruvector into its own plugin data dir (not PATH):
# ~/.claude/plugins/data/<yellow-ruvector id>/, or the XDG fallback when the
# host does not set CLAUDE_PLUGIN_DATA. Count a dir only where the launcher
# accepts it (lib/install-ruvector.sh validate_paths): physically under HOME
# or /tmp, or under an absolute, non-system CLAUDE_CONFIG_DIR / XDG_DATA_HOME.
_rv_sys() { case "${1}" in ''|/|/bin|/bin/*|/boot|/boot/*|/dev|/dev/*|/etc|/etc/*|/lib|/lib/*|/lib32|/lib32/*|/lib64|/lib64/*|/libx32|/libx32/*|/proc|/proc/*|/run|/run/*|/sbin|/sbin/*|/sys|/sys/*|/usr|/usr/*|/var|/var/*|/System|/System/*|/Library|/Library/*|/private/etc|/private/etc/*|/private/var|/private/var/*) return 0 ;; esac; return 1; }
_rv_base_ok() { case "${1}" in /*) _rv_b=$(CDPATH='' cd -P -- "${1}" 2>/dev/null && pwd) && ! _rv_sys "$_rv_b" ;; *) return 1 ;; esac; }
_rv_home=$(CDPATH='' cd -P -- "${HOME:-/nonexistent}" 2>/dev/null && pwd) || _rv_home="/__unset__"
# _rv_probe <cli.js> — `node <cli.js> --version`, bounded to 10s: GNU
# timeout or gtimeout when present, otherwise (stock macOS) a background run
# with a watchdog that kills it, so a hanging install never stalls /setup:all.
_rv_probe() {
  local t out p w rc
  # Output goes to a file, never the caller's pipe: a child the CLI left
  # behind would hold the pipe open and stall the command substitution.
  # uutils timeout (Ubuntu 26.04) kills only its direct child, not the group.
  # A broken TMPDIR falls back to /tmp; with no temp file at all the probe
  # fails (the candidate reads as broken) rather than use the caller's pipe.
  out=$(mktemp 2>/dev/null) || out=$(TMPDIR=/tmp mktemp 2>/dev/null) || return 1
  # Only a timeout that supports --kill-after (GNU, uutils): a CLI that
  # ignores TERM is then KILLed 2s later. BusyBox-style ones use the watchdog.
  # ulimit -f caps every file the probe and anything it leaves behind can
  # write at 2 MiB (1 MiB in zsh, which counts 512-byte blocks), so an
  # orphan cannot fill the disk through the temp file.
  for t in timeout gtimeout; do
    if command -v "$t" >/dev/null 2>&1 && "$t" --kill-after=1 5 true >/dev/null 2>&1; then
      ( ulimit -f 2048 2>/dev/null; exec "$t" --kill-after=2 10 node "${1}" --version ) >|"$out" 2>/dev/null; rc=$?
      cat "$out"; rm -f "$out"
      return "$rc"
    fi
  done
  ( ulimit -f 2048 2>/dev/null; exec node "${1}" --version ) >|"$out" 2>/dev/null &
  p=$!
  ( sleep 10; kill -9 "$p" 2>/dev/null ) >/dev/null 2>&1 &
  w=$!
  wait "$p"; rc=$?
  kill "$w" 2>/dev/null
  cat "$out"; rm -f "$out"
  return "$rc"
}
_rv_cli=""; _rv_ver=""
# OK only when the entry actually runs (a missing or corrupt dependency
# makes --version fail). A broken candidate does not end the scan: a stale
# data dir from another plugin ID may sort before the live one. Only when no
# candidate runs is it NOT INSTALLED, so the classification offers
# /ruvector:setup, which repairs it.
# A relative XDG_DATA_HOME is invalid and ignored, as the launcher does:
# resolved against the cwd it would name a directory the project controls.
case "${XDG_DATA_HOME:-}" in /*) _rv_xdg=$XDG_DATA_HOME ;; *) _rv_xdg="$HOME/.local/share" ;; esac
# With no installed copy zsh's default nomatch would abort the whole
# dashboard. This script runs in a subshell so the caller keeps its options.
if [ -n "${ZSH_VERSION:-}" ]; then setopt NULL_GLOB; fi
for _rv_d in "${CLAUDE_CONFIG_DIR:-$HOME/.claude}"/plugins/data/yellow-ruvector*/ "${_rv_xdg}/yellow-ruvector/"; do
  [ -f "${_rv_d}current/node_modules/ruvector/bin/cli.js" ] || continue
  _rv_p=$(CDPATH='' cd -P -- "$_rv_d" 2>/dev/null && pwd) || continue
  case "$_rv_p" in
    "$_rv_home"/*|/tmp/*|/private/tmp/*) ;;
    */plugins/data/*)
      [ -n "${CLAUDE_CONFIG_DIR:-}" ] || continue
      _rv_base_ok "$CLAUDE_CONFIG_DIR" || continue
      case "$_rv_p" in "$_rv_b"/plugins/data/?*) ;; *) continue ;; esac
      ;;
    *)
      [ "$_rv_xdg" = "${XDG_DATA_HOME:-}" ] || continue
      _rv_base_ok "$_rv_xdg" || continue
      [ "$_rv_p" = "$_rv_b/yellow-ruvector" ] || continue
      ;;
  esac
  # `current` must name a sibling install-* dir, and every component down to
  # cli.js must be a real directory or regular file inside it: a tampered
  # candidate never makes node run a file outside its data dir.
  _rv_t=$(readlink "${_rv_p}/current" 2>/dev/null) || continue
  case "$_rv_t" in */*|'') continue ;; install-?*) ;; *) continue ;; esac
  _rv_i="${_rv_p}/${_rv_t}"
  for _rv_c in "$_rv_i" "$_rv_i/node_modules" "$_rv_i/node_modules/ruvector" "$_rv_i/node_modules/ruvector/bin"; do
    [ -d "$_rv_c" ] || continue 2
    [ ! -L "$_rv_c" ] || continue 2
  done
  _rv_cli="$_rv_i/node_modules/ruvector/bin/cli.js"
  if [ ! -f "$_rv_cli" ] || [ -L "$_rv_cli" ]; then
    _rv_cli=""
    continue
  fi
  _rv_ver=$(_rv_probe "$_rv_cli") || _rv_ver=""
  # The output comes from files on disk (a stale or tampered install): keep
  # it only when its first line is a plain version string, else the install
  # counts as broken, so nothing else reaches the dashboard.
  _rv_ver=$(printf '%s\n' "$_rv_ver" | head -n1 | grep -E '^v?[0-9]+(\.[0-9]+){1,3}([-+][0-9A-Za-z.]{1,32})?$' || true)
  [ -n "$_rv_ver" ] && break
done
if [ -n "$_rv_ver" ]; then printf 'ruvector:           OK (plugin-managed %s)\n' "$_rv_ver"
elif [ -n "$_rv_cli" ]; then printf 'ruvector:           NOT INSTALLED (plugin-managed install broken; /ruvector:setup repairs it)\n'
else printf 'ruvector:           NOT INSTALLED (plugin-managed)\n'; fi
[ "${node_major:-0}" -ge 20 ] && printf 'node20_check:       ok\n' || printf 'node20_check:       too_old_or_missing\n'
unset _rv_cli _rv_xdg _rv_d _rv_p _rv_b _rv_home _rv_ver _rv_t _rv_i _rv_c
unset -f _rv_sys _rv_base_ok _rv_probe
command -v codex >/dev/null 2>&1 && printf 'codex:              OK (%s)\n' "$(codex --version 2>/dev/null | head -n1)" || printf 'codex:              NOT FOUND\n'
# Codex v0.118+ keeps auth in the OS keyring, not ~/.codex/auth.json. Never
# echo the status text: it can include API key fragments.
if command -v codex >/dev/null 2>&1; then
  # Bounded per yellow-codex's readiness contract (15s; keyring access can
  # block). Prints only a label: ok, not_logged_in, unverified, probe_error,
  # timeout. Plain shell, since the standalone Codex CLI needs no Node.
  if command -v timeout >/dev/null 2>&1; then
    _cx_out=$(timeout -s KILL 15 codex login status 2>&1)
    _cx_rc=$?
    if [ "$_cx_rc" -eq 137 ] || [ "$_cx_rc" -eq 124 ]; then _cx_login=timeout
    elif printf '%s\n' "$_cx_out" | grep -qi '^[[:space:]]*not logged in'; then _cx_login=not_logged_in
    elif [ "$_cx_rc" -eq 0 ]; then
      printf '%s\n' "$_cx_out" | grep -qi '^[[:space:]]*logged in' && _cx_login=ok || _cx_login=unverified
    else _cx_login=probe_error; fi
  else
    _cx_login='unverified (no timeout command to bound the probe)'
  fi
  printf 'codex_login:        %s\n' "$_cx_login"
  unset _cx_login _cx_out _cx_rc
else
  printf 'codex_login:        SKIPPED\n'
fi
# yellow-council's Google slot is the Antigravity CLI; the legacy `gemini` CLI
# stopped serving consumer requests on 2026-06-18 and does not count.
command -v agy >/dev/null 2>&1 && printf 'agy:                OK (%s)\n' "$(agy --version 2>&1 | head -n1 | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -n1)" || printf 'agy:                NOT FOUND\n'
# yellow-agy reads the agy row too; on Windows agy may live only in WSL.
command -v wsl.exe >/dev/null 2>&1 && printf 'wsl.exe:            OK\n' || printf 'wsl.exe:            NOT FOUND\n'
command -v opencode >/dev/null 2>&1 && printf 'opencode:           OK (%s)\n' "$(opencode --version 2>&1 | head -n1)" || printf 'opencode:           NOT FOUND\n'
command -v claude >/dev/null 2>&1 && printf 'claude:             OK (%s)\n' "$(claude --version 2>/dev/null | head -n1)" || printf 'claude:             NOT FOUND\n'
# yellow-goal pins goal-gen engineVersion 0.4.0 (/goal:setup is authoritative).
# Same binary and output contract as src/spawn.ts and src/runtime.ts: honor
# GOAL_GEN_BIN, require exit 0, empty stderr and exactly one JSON stdout line.
_gg_bin=${GOAL_GEN_BIN:-goal-gen}
if command -v "$_gg_bin" >/dev/null 2>&1; then
  _gg_ver=$(_GG_BIN="$_gg_bin" node -e '
const r = require("child_process").spawnSync(process.env._GG_BIN, ["version", "--json"], { encoding: "utf8", timeout: 15000, killSignal: "SIGKILL", shell: false });
if (r.status !== 0 || String(r.stderr || "").trim()) process.exit(1);
const lines = String(r.stdout || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
if (lines.length !== 1) process.exit(1);
try {
  const v = JSON.parse(lines[0]).engineVersion;
  if (typeof v === "string" && /^[0-9][0-9A-Za-z.+-]*$/.test(v)) process.stdout.write(v);
} catch {}
' 2>/dev/null)
  [ -n "$_gg_ver" ] && printf 'goal-gen:           OK (%s)\n' "$_gg_ver" || printf 'goal-gen:           UNPARSEABLE\n'
  unset _gg_ver
else
  printf 'goal-gen:           NOT FOUND\n'
fi
unset _gg_bin

if command -v python3 >/dev/null 2>&1; then
  py_ver=$(python3 -c "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}')" 2>/dev/null)
  printf 'python3:            OK (%s)\n' "$py_ver"
  py37=$(python3 -c "import sys; print('ok' if sys.version_info >= (3, 7) else 'too_old')" 2>/dev/null)
  py313=$(python3 -c "import sys; print('ok' if sys.version_info >= (3, 13) else 'too_old')" 2>/dev/null)
  py310=$(python3 -c "import sys; print('ok' if sys.version_info >= (3, 10) else 'too_old')" 2>/dev/null)
  printf 'python37_check:     %s\n' "$py37"
  printf 'python310_check:    %s\n' "$py310"
  printf 'python313_check:    %s\n' "$py313"
else
  printf 'python3:            NOT FOUND\n'
  printf 'python37_check:     missing\n'
  printf 'python310_check:    missing\n'
  printf 'python313_check:    missing\n'
fi

printf '\n=== Environment Variables ===\n'
# Pass names and fixed status labels only. Values stay in presence tests.
_setup_env_row() {
  printf '%-27s%s\n' "$1:" "$2"
}
if [ -n "${MORPH_API_KEY:-}" ]; then
  _setup_env_row MORPH_API_KEY 'set (shell env)'
elif grep -qE '"morph_api_key"[[:space:]]*:' "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/.credentials.json" 2>/dev/null; then
  _setup_env_row MORPH_API_KEY 'set (userConfig)'
else
  _setup_env_row MORPH_API_KEY 'NOT SET (run /morph:setup if you configured via keychain)'
fi
# yellow-cursor has no userConfig: the CLI reads CURSOR_API_KEY or the SDK's stored login.
if [ -n "${CURSOR_API_KEY:-}" ]; then
  _setup_env_row CURSOR_API_KEY 'set (shell env)'
else
  _setup_env_row CURSOR_API_KEY 'NOT SET (export it, or use the Cursor stored login; /cursor:setup verifies)'
fi
if [ -f "$HOME/.cursor/sdk/auth.json" ]; then
  _setup_env_row cursor_stored_login 'present'
else
  _setup_env_row cursor_stored_login 'missing'
fi
if [ -n "${DEVIN_SERVICE_USER_TOKEN:-}" ]; then
  _setup_env_row DEVIN_SERVICE_USER_TOKEN 'set (shell env)'
elif grep -qE '"devin_service_user_token"[[:space:]]*:' "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/.credentials.json" 2>/dev/null; then
  _setup_env_row DEVIN_SERVICE_USER_TOKEN 'set (userConfig)'
else
  _setup_env_row DEVIN_SERVICE_USER_TOKEN 'NOT SET (run /devin:setup if you configured via keychain)'
fi
if [ -n "${DEVIN_ORG_ID:-}" ]; then
  _setup_env_row DEVIN_ORG_ID 'set (shell env)'
elif grep -qE '"devin_org_id"[[:space:]]*:' "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/.credentials.json" 2>/dev/null; then
  _setup_env_row DEVIN_ORG_ID 'set (userConfig)'
else
  _setup_env_row DEVIN_ORG_ID 'NOT SET (run /devin:setup if you configured via keychain)'
fi
if [ -n "${JULES_API_KEY:-}" ]; then
  _setup_env_row JULES_API_KEY 'set (shell env)'
else
  _setup_env_row JULES_API_KEY 'NOT SET (export it in your shell; see /jules:setup)'
fi
if [ -n "${SEMGREP_APP_TOKEN:-}" ]; then
  _setup_env_row SEMGREP_APP_TOKEN 'set'
else
  _setup_env_row SEMGREP_APP_TOKEN 'NOT SET'
fi
if [ -n "${OPENAI_API_KEY:-}" ]; then
  _setup_env_row OPENAI_API_KEY 'set'
else
  _setup_env_row OPENAI_API_KEY 'NOT SET'
fi
if [ -n "${EXA_API_KEY:-}" ]; then
  _setup_env_row EXA_API_KEY 'set'
else
  _setup_env_row EXA_API_KEY 'NOT SET'
fi
if [ -n "${TAVILY_API_KEY:-}" ]; then
  _setup_env_row TAVILY_API_KEY 'set'
else
  _setup_env_row TAVILY_API_KEY 'NOT SET'
fi
if [ -n "${PERPLEXITY_API_KEY:-}" ]; then
  _setup_env_row PERPLEXITY_API_KEY 'set'
else
  _setup_env_row PERPLEXITY_API_KEY 'NOT SET'
fi

printf '\n=== Repository State ===\n'
[ -n "$repo_top" ] && printf 'git_repo:           ok\n' || printf 'git_repo:           NOT A GIT REPOSITORY\n'
if [ -z "$repo_top" ]; then
  printf 'repo_root:          SKIPPED (not in git repo)\n'
elif [ -w "$repo_top" ]; then
  printf 'repo_root:          writable\n'
else
  printf 'repo_root:          NOT WRITABLE\n'
fi
graphite_repo_config=$(git rev-parse --git-path .graphite_repo_config 2>/dev/null || true)
[ -n "$graphite_repo_config" ] && [ -f "$graphite_repo_config" ] && printf 'graphite_repo:      present (%s)\n' "$graphite_repo_config" || printf 'graphite_repo:      missing\n'
auth_path=''
# `cfg`, not `path`: in zsh a loop over `path` rewrites $PATH.
for cfg in "$HOME/.graphite_user_config" "${XDG_CONFIG_HOME:-$HOME/.config}/graphite/user_config" "$HOME/.config/graphite/user_config"; do
  if [ -f "$cfg" ]; then
    auth_path="$cfg"
    break
  fi
done
[ -n "$auth_path" ] && printf 'graphite_auth:      present (%s)\n' "$auth_path" || printf 'graphite_auth:      missing\n'
if [ "$_stack_target" = github ]; then
  printf 'gt_trunk:           SKIPPED (stack provider is github)\n'
elif [ -n "$_gt" ] && git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  trunk=$("$_gt" trunk 2>/dev/null || true)
  [ -n "$trunk" ] && printf 'gt_trunk:           %s\n' "$trunk" || printf 'gt_trunk:           UNAVAILABLE\n'
else
  printf 'gt_trunk:           SKIPPED\n'
fi

printf '\n=== Config Files ===\n'
[ -n "$repo_top" ] && [ -d "$repo_top/.ruvector" ] && printf '.ruvector/:                         exists\n' || printf '.ruvector/:                         missing\n'
[ -n "$repo_top" ] && [ -f "$repo_top/.claude/yellow-ci.local.md" ] && printf '.claude/yellow-ci.local.md:         exists\n' || printf '.claude/yellow-ci.local.md:         missing\n'
[ -n "$repo_top" ] && [ -f "$repo_top/.claude/yellow-browser-test.local.md" ] && printf '.claude/yellow-browser-test.local.md: exists\n' || printf '.claude/yellow-browser-test.local.md: missing\n'
[ -n "$repo_top" ] && [ -f "$repo_top/.graphite.yml" ] && printf '.graphite.yml:                      exists\n' || printf '.graphite.yml:                      missing\n'
[ -n "$repo_top" ] && [ -f "$repo_top/.github/pull_request_template.md" ] && printf '.github/pull_request_template.md:   exists\n' || printf '.github/pull_request_template.md:   missing\n'
[ -n "$repo_top" ] && [ -f "$repo_top/.claude/composio-usage.json" ] && printf '.claude/composio-usage.json:        exists\n' || printf '.claude/composio-usage.json:        missing\n'
[ -f ~/.codex/auth.json ] && printf '~/.codex/auth.json:                 exists\n' || printf '~/.codex/auth.json:                 missing\n'
claude_config="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
# Use the same read-only installation test as the final statusline report.
_settings_helper="${_setup_root:-}/lib/statusline-settings.py"
if [ -z "${_setup_root:-}" ] || [ -L "$_settings_helper" ] ||
   [ ! -f "$_settings_helper" ] || [ ! -r "$_settings_helper" ] ||
   ! python3 -I -B -c '
import runpy, sys
probe = runpy.run_path(sys.argv[1])["installation_fields"]
state, _, sl, dh = probe(sys.argv[2])
print(f"<config>/yellow-statusline.py:      {state}")
print(f"statusLine_key:      {sl}")
print(f"disableAllHooks:     {dh}")
' "$_settings_helper" "$claude_config" 2>/dev/null; then
  printf '<config>/yellow-statusline.py:      unknown\n'
  printf 'statusLine_key:      parse_error\n'
  printf 'disableAllHooks:     unknown\n'
fi

printf '\n=== Optional Working Paths ===\n'
[ -n "$repo_top" ] && [ -d "$repo_top/.debt" ] && printf '.debt/:                             exists\n' || printf '.debt/:                             missing\n'
[ -n "$repo_top" ] && [ -d "$repo_top/docs/audits" ] && printf 'docs/audits/:                       exists\n' || printf 'docs/audits/:                       missing\n'
[ -n "$repo_top" ] && [ -d "$repo_top/todos/debt" ] && printf 'todos/debt/:                        exists\n' || printf 'todos/debt/:                        missing\n'

printf '\n=== Web App Signals (yellow-browser-test) ===\n'
# Probe for web-app signals so the classifier can decide whether to OMIT
# yellow-browser-test on non-web repos. Any single match flips
# web_signal_count > 0; the classifier uses the count, not individual flags.
# Mirrored in yellow-browser-test `commands/browser-test/setup.md` Step 2.5
# ("Check for Web Application") — update both when a signal changes.
web_signal_count=0
if [ -n "$repo_top" ] && [ -f "$repo_top/package.json" ] && \
   grep -qE '"(next|react|vue|svelte|astro|nuxt|remix|express|fastify|koa|hono|gatsby|vite|webpack-dev-server|@angular/core|lit|solid-js|preact|alpinejs)"' "$repo_top/package.json" 2>/dev/null; then
  printf 'web_signal_node:               present\n'
  web_signal_count=$((web_signal_count + 1))
else
  printf 'web_signal_node:               absent\n'
fi
if [ -n "$repo_top" ] && [ -f "$repo_top/Gemfile" ] && \
   grep -qE "^[[:space:]]*gem[[:space:]]+['\"]rails['\"]" "$repo_top/Gemfile" 2>/dev/null; then
  printf 'web_signal_rails:              present\n'
  web_signal_count=$((web_signal_count + 1))
else
  printf 'web_signal_rails:              absent\n'
fi
python_web_present=0
for f in "$repo_top/requirements.txt" "$repo_top/pyproject.toml"; do
  if [ -n "$repo_top" ] && [ -f "$f" ] && \
     grep -qiE "(django|flask|fastapi|starlette|sanic)" "$f" 2>/dev/null; then
    python_web_present=1
    break
  fi
done
if [ "$python_web_present" -eq 1 ]; then
  printf 'web_signal_python:             present\n'
  web_signal_count=$((web_signal_count + 1))
else
  printf 'web_signal_python:             absent\n'
fi
if [ -n "$repo_top" ] && [ -f "$repo_top/go.mod" ] && \
   grep -qE "(gin-gonic|labstack/echo|gofiber/fiber|go-chi/chi|gorilla/mux)" "$repo_top/go.mod" 2>/dev/null; then
  printf 'web_signal_go:                 present\n'
  web_signal_count=$((web_signal_count + 1))
else
  printf 'web_signal_go:                 absent\n'
fi
if [ -n "$repo_top" ] && [ -f "$repo_top/Cargo.toml" ] && \
   { grep -qE "^[[:space:]]*(\[[^]]*\.)?(axum|actix-web|rocket|warp)(\][[:space:]]*(#.*)?$|[[:space:]]*=)|^[^#]*package[[:space:]]*=[[:space:]]*\"(axum|actix-web|rocket|warp)\"" "$repo_top/Cargo.toml" 2>/dev/null || \
     awk '/^[ \t]*\[+[^]]*\]+[ \t]*(#.*)?$/ { t = $(0); sub(/^[ \t]*\[+[ \t]*/, "", t); sub(/[ \t]*\]+.*$/, "", t); dep = (t ~ /^(workspace\.|target\..*\.)?(dev-|build-)?dependencies$/); next }
          dep && /^[ \t]*(axum|actix-web|rocket|warp)\.[A-Za-z_-]+[ \t]*=/ { found = 1; exit }
          END { exit !found }' "$repo_top/Cargo.toml" 2>/dev/null; }; then
  printf 'web_signal_rust:               present\n'
  web_signal_count=$((web_signal_count + 1))
else
  printf 'web_signal_rust:               absent\n'
fi
paas_match=""
for f in fly.toml render.yaml vercel.json netlify.toml; do
  if [ -n "$repo_top" ] && [ -f "$repo_top/$f" ]; then
    paas_match="$f"
    break
  fi
done
if [ -n "$paas_match" ]; then
  printf 'web_signal_paas:               present (%s)\n' "$paas_match"
  web_signal_count=$((web_signal_count + 1))
else
  printf 'web_signal_paas:               absent\n'
fi
docker_http_present=0
for f in compose.yaml compose.yml docker-compose.yaml docker-compose.yml; do
  if [ -n "$repo_top" ] && [ -f "$repo_top/$f" ] && \
     grep -qE '^[[:space:]]*-[[:space:]]*"?[0-9]+:(80|443|3000|3001|4000|5000|5173|8000|8080|8888)"?' "$repo_top/$f" 2>/dev/null; then
    docker_http_present=1
    break
  fi
done
if [ "$docker_http_present" -eq 1 ]; then
  printf 'web_signal_docker_http:        present\n'
  web_signal_count=$((web_signal_count + 1))
else
  printf 'web_signal_docker_http:        absent\n'
fi
printf 'web_signal_count:              %s\n' "$web_signal_count"

printf '\n=== Installed Plugins ===\n'
# setup-all-installed-plugins:start
# Installed state comes from `claude plugin list --json` (scope rule as in
# _enabled_install_path): `installed` means enabled for this repository.
# A cached copy can remain after uninstall. Only the CLI list can establish
# installation and enablement for this repository.
plugin_cache="$HOME/.claude/plugins/cache"
cached_plugins=""
cache_ok=0
if [ -d "$plugin_cache" ]; then
  if command -v python3 >/dev/null 2>&1; then
    cache_ok=1
    cached_plugins=$(find "$plugin_cache" -type f -path '*/.claude-plugin/plugin.json' -print0 2>/dev/null \
      | xargs -0 python3 -c "
import json, sys
for p in sys.argv[1:]:
    try: print(json.load(open(p)).get('name',''))
    except Exception: pass
" 2>/dev/null | sed '/^$/d' | LC_ALL=C sort -u)
  elif command -v jq >/dev/null 2>&1; then
    cache_ok=1
    cached_plugins=$(find "$plugin_cache" -type f -path '*/.claude-plugin/plugin.json' -print0 2>/dev/null \
      | xargs -0 -I{} jq -r '.name // empty' {} 2>/dev/null \
      | sed '/^$/d' | LC_ALL=C sort -u)
  fi
fi
list_ok=0
plugin_states=""
if [ "$_plugin_list_ok" -eq 1 ] && command -v node >/dev/null 2>&1 &&
   plugin_states=$(printf '%s' "$_plugin_list_json" | PROJECT_PATH="$repo_top" node -e '
    let rows;
    try { rows = JSON.parse(require("fs").readFileSync(0, "utf8")); } catch { process.exit(1); }
    if (!Array.isArray(rows)) process.exit(1);
    const projectPath = process.env.PROJECT_PATH || "";
    const state = Object.create(null);
    const foreign = new Set();
    for (const r of rows) {
      if (!r || typeof r.id !== "string" || !r.id.endsWith("@yellow-plugins")) continue;
      const name = r.id.slice(0, -"@yellow-plugins".length);
      if (!/^[a-z0-9-]+$/.test(name)) continue;
      if ((r.scope === "project" || r.scope === "local") &&
          !(projectPath.length > 0 && r.projectPath === projectPath)) {
        foreign.add(name);
        continue;
      }
      state[name] = state[name] === "enabled" || r.enabled === true ? "enabled" : "disabled";
    }
    for (const name of foreign) if (!(name in state)) state[name] = "foreign";
    for (const [name, st] of Object.entries(state)) process.stdout.write(name + " " + st + "\n");
  ' 2>/dev/null); then
  list_ok=1
elif [ "$_plugin_list_ok" -eq 1 ] && command -v python3 >/dev/null 2>&1; then
  # Standalone Claude Code can supply a complete inventory without Node.
  # Resolve matching scope before combining duplicates, just as above.
  if plugin_states=$(printf '%s' "$_plugin_list_json" | python3 -I -B -c '
import json, re, sys
rows = json.load(sys.stdin)
if not isinstance(rows, list):
    sys.exit(1)
project = sys.argv[1]
states = {}
for row in rows:
    if not isinstance(row, dict) or not isinstance(row.get("id"), str):
        continue
    match = re.fullmatch(r"([a-z0-9-]+)@yellow-plugins", row["id"])
    if not match:
        continue
    name = match[1]
    if row.get("scope") in ("local", "project") and (not project or row.get("projectPath") != project):
        states.setdefault(name, "foreign")
    elif row.get("enabled") is True or states.get(name) == "enabled":
        states[name] = "enabled"
    else:
        states[name] = "disabled"
for name, state in states.items():
    print(name, state)
' "$repo_top" 2>/dev/null); then
    list_ok=1
  fi
elif [ "$_plugin_list_ok" -eq 1 ] && ! command -v node >/dev/null 2>&1; then
  printf 'plugin_list_parser: need node or python3\n'
fi
if [ "$list_ok" -eq 1 ] || [ "$cache_ok" -eq 1 ]; then
  if [ "$list_ok" -eq 1 ]; then
    printf 'plugin_source: claude plugin list --json\n'
  else
    printf 'plugin_source: plugin cache (claude plugin list --json unavailable)\n'
  fi
  # setup-all-dashboard-plugin-loop:start
  for p in gt-workflow github-workflow yellow-ruvector yellow-morph yellow-cursor yellow-devin yellow-jules yellow-agy yellow-semgrep yellow-research yellow-linear yellow-debt yellow-ci yellow-review yellow-browser-test yellow-docs yellow-composio yellow-codex yellow-council yellow-goal yellow-claudemod yellow-core; do
    in_cache=0
    printf '%s\n' "$cached_plugins" | grep -Fxq "$p" && in_cache=1
    if [ "$list_ok" -eq 1 ]; then
      st=$(printf '%s\n' "$plugin_states" | awk -v p="$p" '$(1) == p { print $(2); exit }')
    else
      if [ "$in_cache" -eq 1 ]; then
        printf '%-22s UNKNOWN (cached copy only)\n' "$p:"
      else
        printf '%-22s UNKNOWN (no cached copy)\n' "$p:"
      fi
      continue
    fi
    if [ "$st" = enabled ]; then
      printf '%-22s installed\n' "$p:"
    elif [ "$st" = disabled ]; then
      printf '%-22s NOT ENABLED (installed, disabled for this repository)\n' "$p:"
    elif [ "$st" = foreign ]; then
      printf '%-22s NOT INSTALLED (installed for another project)\n' "$p:"
    elif [ "$in_cache" -eq 1 ]; then
      printf '%-22s NOT INSTALLED (stale copy in plugin cache only)\n' "$p:"
    else
      printf '%-22s NOT INSTALLED\n' "$p:"
    fi
  done
  # setup-all-dashboard-plugin-loop:end
  unset in_cache st
elif [ -d "$plugin_cache" ]; then
  printf 'plugin_cache_warning: unable to inspect plugin cache (need python3 or jq)\n'
else
  printf 'plugin_cache: NOT FOUND (cannot detect installed plugins)\n'
fi
unset list_ok cache_ok plugin_states cached_plugins
# setup-all-installed-plugins:end

printf '\n=== GitHub CLI Auth ===\n'
if [ -n "$_gh" ]; then
  "$_gh" auth status >/dev/null 2>&1 && printf 'gh_auth: OK\n' || printf 'gh_auth: NOT AUTHENTICATED\n'
else
  printf 'gh_auth: SKIPPED (gh not found)\n'
fi

printf '\n=== Stacked-PR Provider Tooling ===\n'
# setup-all-stack-tooling:start
# Owner-scoped, not name-scoped: `gh extension search stack` returns three
# third-party extensions that also expose a `gh stack` command, and only
# github/gh-stack is first-party. Matching the bare name would report a
# lookalike as READY. A stack-named extension from any other owner is
# WRONG_OWNER (same rule as lib/stack-tooling-probe.js parseExtensionIdentity).
# `_stack_target` comes from the setup-all-stack-provider block; unset
# (as in tests/setup-all-stack-tooling.bats) means probe.
if [ "${_stack_target:-both}" = graphite ]; then
  printf 'gh_stack_ext: SKIPPED (stack provider is graphite)\n'
  printf 'gh_stack_git: SKIPPED (stack provider is graphite)\n'
else
  if [ -n "$_gh" ]; then
    # Capture the probe's own exit status rather than losing it to the pipe:
    # a failed `gh extension list` (network, or auth-required) must not be
    # reported as MISSING, which would tell the user to install an extension
    # whose state was never read.
    if _ext_list=$("$_gh" extension list 2>/dev/null); then
      if printf '%s\n' "$_ext_list" | grep -qE '(^|[[:space:]])github/gh-stack([[:space:]]|$)'; then
        # Minimum is TESTED_GH_STACK_VERSION in lib/stack-tooling-probe.js;
        # change both together.
        _ext_ver=$(printf '%s\n' "$_ext_list" | awk '{ own = 0; for (i = 1; i <= NF; i++) if ($i == "github/gh-stack") own = 1; if (own) for (i = 1; i <= NF; i++) if ($i ~ /^v?[0-9]+\.[0-9]+\.[0-9]+/) { sub(/^v/, "", $i); print $i; exit } }')
        if [ -z "$_ext_ver" ]; then
          printf 'gh_stack_ext: UNAVAILABLE (github/gh-stack version not reported)\n'
        # A prerelease of the minimum (0.3.0-rc1) is older than 0.3.0 itself;
        # build metadata (+...) is dropped first and never counts.
        elif printf '%s\n' "${_ext_ver%%+*}" | awk -F. '{ v = ($(1) + 0) * 1000000 + ($(2) + 0) * 1000 + ($(3) + 0); exit !(v < 3000 || (v == 3000 && $(3) ~ /-/)) }'; then
          printf 'gh_stack_ext: OUTDATED (github/gh-stack %s, needs 0.3.0+)\n' "$_ext_ver"
        else
          printf 'gh_stack_ext: OK (github/gh-stack %s)\n' "$_ext_ver"
        fi
      elif printf '%s\n' "$_ext_list" | awk '{ for (i = 1; i <= NF; i++) if (tolower($i) ~ /(^|\/)(gh-)?stack$/) f = 1 } END { exit !f }'; then
        printf 'gh_stack_ext: WRONG_OWNER (a stack-named extension that is not github/gh-stack)\n'
      else
        printf 'gh_stack_ext: MISSING\n'
      fi
    else
      printf 'gh_stack_ext: UNAVAILABLE (could not query extensions)\n'
    fi
  else
    printf 'gh_stack_ext: SKIPPED (gh not found)\n'
  fi
  # gh-stack needs Git 2.36+ (MIN_GIT_VERSION in lib/stack-tooling-probe.js;
  # change both together). A git that cannot be run or read is UNAVAILABLE,
  # never OK.
  _stack_git=$(git --version 2>/dev/null | awk '{ for (i = 1; i <= NF; i++) if ($i ~ /^[0-9]+\.[0-9]+/) { split($i, p, "."); printf "%d.%d.%d", p[1], p[2], p[3]; exit } }')
  if [ -z "$_stack_git" ]; then
    printf 'gh_stack_git: UNAVAILABLE (git --version could not be run or read)\n'
  elif printf '%s\n' "$_stack_git" | awk -F. '{ exit !(($(1) + 0) * 1000000 + ($(2) + 0) * 1000 + ($(3) + 0) < 2036000) }'; then
    printf 'gh_stack_git: OUTDATED (git %s, gh-stack needs 2.36+)\n' "$_stack_git"
  else
    printf 'gh_stack_git: OK (git %s)\n' "$_stack_git"
  fi
fi
# setup-all-stack-tooling:end

printf '\n=== Remote-Agent Provider Tooling ===\n'
# setup-all-remote-agent-tooling:start
# Coarse "is the plugin CLI resolvable" proxy for yellow-cursor, yellow-jules
# and yellow-agy (the local agent): checks that `dist/cli.js` exists at the
# plugin's installPath (from `claude plugin list --json`, NEVER a
# `${CLAUDE_PLUGIN_ROOT}/../<plugin>` relative guess — the real plugin cache
# is version-suffixed). This is a
# coarse signal — file presence, not a live SDK resolution or auth check —
# the authoritative live checks are `/cursor:setup`, `/jules:setup` and
# `/agy:setup`.
# yellow-devin ships no CLI to resolve: its tooling is the DEVIN_* credential
# rows under "Environment Variables" above.
_cursor_root=""
_jules_root=""
_agy_root=""
_agy_state=unknown
if [ "$_plugin_list_ok" -eq 1 ]; then
  # enabled | disabled | not_listed; anything that fails to parse stays unknown.
  # Same scope rule as _enabled_install_path: project and local rows count
  # only when they belong to this repository.
  _agy_state=$(printf '%s' "$_plugin_list_json" | PROJECT_PATH="$repo_top" node -e '
    let rows;
    try { rows = JSON.parse(require("fs").readFileSync(0, "utf8")); } catch { process.exit(1); }
    if (!Array.isArray(rows)) process.exit(1);
    const projectPath = process.env.PROJECT_PATH || "";
    const mine = rows.filter((r) => r && r.id === "yellow-agy@yellow-plugins" &&
      ((r.scope !== "project" && r.scope !== "local") ||
        (projectPath.length > 0 && r.projectPath === projectPath)));
    process.stdout.write(mine.some((r) => r.enabled === true) ? "enabled" : mine.length ? "disabled" : "not_listed");
  ' 2>/dev/null) || _agy_state=unknown
  [ -n "$_agy_state" ] || _agy_state=unknown
  _cursor_root=$(_enabled_install_path 'yellow-cursor@yellow-plugins')
  _jules_root=$(_enabled_install_path 'yellow-jules@yellow-plugins')
  _agy_root=$(_enabled_install_path 'yellow-agy@yellow-plugins')
fi
if [ -n "$_cursor_root" ] && [ -f "$_cursor_root/dist/cli.js" ]; then
  printf 'cursor_cli_resolved: OK (%s)\n' "$_cursor_root"
else
  printf 'cursor_cli_resolved: NOT FOUND\n'
fi
# Every cursor command needs @cursor/sdk: the plugin's own node_modules first,
# then the data-dir runtime /cursor:setup installs (src/config.ts resolveDataDir).
if [ -n "${YELLOW_CURSOR_DATA_DIR:-}" ]; then _cursor_data=$YELLOW_CURSOR_DATA_DIR
elif [ -n "${XDG_DATA_HOME:-}" ]; then _cursor_data="$XDG_DATA_HOME/yellow-cursor"
else
  case "$(uname -s 2>/dev/null)" in
    Darwin) _cursor_data="$HOME/Library/Application Support/yellow-cursor" ;;
    MINGW*|MSYS*|CYGWIN*) _cursor_data="${APPDATA:-$HOME/AppData/Roaming}/yellow-cursor" ;;
    *) _cursor_data="$HOME/.local/share/yellow-cursor" ;;
  esac
fi
# Load the module like src/sdk-resolver.ts does; a leftover directory from a
# failed install does not count.
_cursor_sdk=no
if node -e 'for (const p of process.argv.slice(1)) { if (!p) continue; try { require(p); process.exit(0); } catch {} } process.exit(1);' \
    "${_cursor_root:+$_cursor_root/node_modules/@cursor/sdk}" "$_cursor_data/runtime/node_modules/@cursor/sdk" >/dev/null 2>&1; then
  _cursor_sdk=yes
  printf 'cursor_sdk_resolved: OK\n'
else
  printf 'cursor_sdk_resolved: MISSING\n'
fi
if [ -n "$_jules_root" ] && [ -f "$_jules_root/dist/cli.js" ]; then
  printf 'jules_cli_resolved: OK (%s)\n' "$_jules_root"
else
  printf 'jules_cli_resolved: NOT FOUND\n'
fi
if [ -n "$_agy_root" ] && [ -f "$_agy_root/dist/cli.js" ]; then
  printf 'agy_cli_resolved: OK (%s)\n' "$_agy_root"
else
  case "$_agy_state" in
    enabled) printf 'agy_cli_resolved: NOT FOUND (enabled, dist/cli.js missing)\n' ;;
    disabled|not_listed) printf 'agy_cli_resolved: NOT FOUND (not enabled here)\n' ;;
    *) printf 'agy_cli_resolved: NOT FOUND (plugin state unknown)\n' ;;
  esac
fi
# Remote-agent group state for Step 2.5, from the classifier /linear:delegate
# uses. Tooling flags come from the probes above; devin counts only when both
# credential env vars are exported, because its commands call curl directly.
_core_root=""
[ -n "${_plugin_list_json:-}" ] && _core_root=$(_enabled_install_path 'yellow-core@yellow-plugins')
if [ -n "$_core_root" ] && [ -f "$_core_root/lib/remote-agent-provider-state.js" ]; then
  _t_cursor=no; [ -n "$_cursor_root" ] && [ -f "$_cursor_root/dist/cli.js" ] && [ "$_cursor_sdk" = yes ] && _t_cursor=yes
  _t_devin=no; [ -n "${DEVIN_SERVICE_USER_TOKEN:-}" ] && [ -n "${DEVIN_ORG_ID:-}" ] && _t_devin=yes
  _t_jules=no; [ -n "$_jules_root" ] && [ -f "$_jules_root/dist/cli.js" ] && _t_jules=yes
  _t_agy=no; [ -n "$_agy_root" ] && [ -f "$_agy_root/dist/cli.js" ] && _t_agy=yes
  # Without a repo, project/local rows from other checkouts must not count, so
  # drop them here; the classifier only filters them when given a path.
  printf '%s' "$_plugin_list_json" | _RA_LIB="$_core_root/lib/remote-agent-provider-state.js" \
    _RA_PROJECT="${repo_top:-}" _RA_CURSOR="$_t_cursor" _RA_DEVIN="$_t_devin" _RA_JULES="$_t_jules" \
    _RA_AGY="$_t_agy" node -e '
let d = "";
process.stdin.on("data", (c) => { d += c; }).on("end", () => {
  const e = process.env;
  let state = "UNKNOWN", detail = "";
  try {
    let plugins = JSON.parse(d);
    if (!e._RA_PROJECT && Array.isArray(plugins)) plugins = plugins.filter((r) => !(r && (r.scope === "project" || r.scope === "local")));
    const r = require(e._RA_LIB).classifyRemoteAgentState({
      plugins,
      projectPath: e._RA_PROJECT || null,
      tooling: { cursor: e._RA_CURSOR === "yes", devin: e._RA_DEVIN === "yes", jules: e._RA_JULES === "yes", agy: e._RA_AGY === "yes" },
    });
    state = String(r.state || "UNKNOWN");
    detail = String(r.detail || "");
  } catch {}
  const clean = (v) => v.replace(/[\r\n]+/g, " ");
  process.stdout.write("remote_agent_state: " + clean(state) + "\n");
  if (detail) process.stdout.write("remote_agent_detail: " + clean(detail) + "\n");
});' 2>/dev/null || printf 'remote_agent_state: UNKNOWN\n'
  unset _t_cursor _t_devin _t_jules _t_agy
else
  printf 'remote_agent_state: UNKNOWN (yellow-core classifier not resolved)\n'
fi
unset _cursor_data _cursor_sdk _core_root _agy_root _agy_state
# setup-all-remote-agent-tooling:end
