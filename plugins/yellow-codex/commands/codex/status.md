---
name: codex:status
description: "Check running Codex processes and recent session history. Use to monitor long-running Codex tasks or debug hung processes."
argument-hint: ''
allowed-tools:
  - Bash
---

# Codex Status

Check the state of any running or recent Codex processes and sessions.

## Workflow

### Step 1: Check Codex CLI

```bash
if command -v codex >/dev/null 2>&1; then
  codex_version=$(codex --version 2>/dev/null || echo "unknown")
  printf '[yellow-codex] CLI: codex v%s\n' "$codex_version"
else
  printf '[yellow-codex] CLI: not installed\n'
  printf '  Run /codex:setup to install.\n'
fi
```

### Step 2: Check Running Processes

```bash
codex_procs=$(pgrep -af codex 2>/dev/null || true)
if [ -n "$codex_procs" ]; then
  proc_count=$(printf '%s\n' "$codex_procs" | wc -l)
  printf '[yellow-codex] Running processes: %d\n' "$proc_count"
  printf '%s\n' "$codex_procs" | head -5 | awk '{
    line = NR
    if (in_pem) {
      print "--- redacted credential at line " line " ---"
      if ($(0) ~ /-----END [A-Z ]*PRIVATE KEY-----/) in_pem=0
      next
    }
    # OpenAI / generic sk- API keys
    gsub(/sk-[a-zA-Z0-9_-]{20,}/, "--- redacted credential at line " line " ---")
    # Bearer tokens in output
    gsub(/[Bb]earer [A-Za-z0-9_\.\-]{20,}/, "--- redacted credential at line " line " ---")
    # Authorization headers with token values
    gsub(/[Aa]uthorization:[[:space:]]*[^ ]{20,}/, "--- redacted credential at line " line " ---")
    # AWS secret keys
    gsub(/AKIA[0-9A-Z]{16}/, "--- redacted credential at line " line " ---")
    # GitHub tokens (ghp_, gho_, ghs_, ghu_, github_pat_)
    gsub(/gh[pous]_[A-Za-z0-9_]{36,}/, "--- redacted credential at line " line " ---")
    gsub(/github_pat_[A-Za-z0-9_]{22,}/, "--- redacted credential at line " line " ---")
    # PEM private key blocks (multi-line: BEGIN header, base64 body, END marker)
    if ($(0) ~ /-----BEGIN [A-Z ]*PRIVATE KEY-----/) {
      print "--- redacted credential at line " line " ---"
      in_pem=1
      next
    }
    print
  }'
else
  printf '[yellow-codex] Running processes: none\n'
fi
```

### Step 3: Check Session Files

```bash
CODEX_SESSIONS="${HOME}/.codex/sessions"
if [ -d "$CODEX_SESSIONS" ]; then
  session_count=$(find "$CODEX_SESSIONS" -mindepth 1 -maxdepth 1 -type d 2>/dev/null | wc -l)
  printf '[yellow-codex] Saved sessions: %d\n' "$session_count"
  if [ "$session_count" -gt 0 ]; then
    printf '  Recent:\n'
    command ls -lt "$CODEX_SESSIONS" 2>/dev/null | head -5
  fi
else
  printf '[yellow-codex] Saved sessions: none (no ~/.codex/sessions/)\n'
fi
```

### Step 4: Check Authentication

```bash
if [ -n "${OPENAI_API_KEY:-}" ]; then
  printf '[yellow-codex] Auth: OPENAI_API_KEY set\n'
elif command -v codex >/dev/null 2>&1; then
  # Note: codex CLI writes login status to stderr (eprintln!), not stdout — capture both via 2>&1.
  # Capture exit code separately so probe failures (keyring locked, config corruption) are
  # distinguishable from the "Not logged in" unauthenticated case (both leave the grep unmatched).
  if login_status=$(codex login status 2>&1); then login_exit=0; else login_exit=$?; fi
  if [ "$login_exit" -eq 0 ] && printf '%s' "$login_status" | grep -qi '^logged in'; then
    # Do NOT echo $login_status — codex CLI may include API key fragments (e.g. "Logged in using an API key - sk-proj-***...")
    printf '[yellow-codex] Auth: codex login\n'
  elif [ -f "${HOME}/.codex/auth.json" ]; then
    # Check legacy file before reporting probe error — pre-v0.118 CLIs may lack the `login status` subcommand entirely (non-zero exit) yet still be authenticated via auth.json.
    printf '[yellow-codex] Auth: legacy auth.json found (pre-v0.118 format)\n'
  elif [ "$login_exit" -ne 0 ]; then
    printf '[yellow-codex] Auth: probe error (codex login status exited %d)\n' "$login_exit" >&2
  else
    printf '[yellow-codex] Auth: not configured\n'
  fi
else
  printf '[yellow-codex] Auth: not configured (codex CLI not installed)\n'
fi
```

### Step 5: Check Configuration

```bash
CODEX_CONFIG="${HOME}/.codex/config.toml"
if [ -f "$CODEX_CONFIG" ]; then
  codex_model=$(grep -E '^model\s*=' "$CODEX_CONFIG" 2>/dev/null | sed 's/.*=\s*"\?\([^"]*\)"\?/\1/' || true)
  printf '[yellow-codex] Config: %s\n' "$CODEX_CONFIG"
  if [ -n "$codex_model" ]; then
    printf '[yellow-codex] Default model: %s\n' "$codex_model"
  fi
else
  printf '[yellow-codex] Config: defaults (no config.toml)\n'
fi
# The env override wins over config.toml at every codex exec site; after a
# model rejection this is the value to check first.
printf '[yellow-codex] CODEX_MODEL override: %s\n' "${CODEX_MODEL:-<unset: config.toml model, else the account default>}"
```

### Step 6: Report Summary

```text
yellow-codex Status
─────────────────────────────
CLI:        {installed vX.X.X | not installed}
Auth:       {API key | OAuth | not configured}
Config:     {custom | defaults}
Model:      {default model from config}
Processes:  {N running | none}
Sessions:   {N saved | none}
─────────────────────────────
```
