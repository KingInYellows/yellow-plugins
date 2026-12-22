<!-- /council reference, read at Steps 1, 2 and 2b by commands/council/council.md. Moved verbatim from the former single-file command; blocks run under the spine's run context. -->

### Step 1: Pre-flight prerequisites

```bash
# Required system tools
# `find` drives the Step 4 stale-/tmp sweep. Without it that sweep silently
# yields no candidates (its stderr is suppressed), so a cancelled or hung
# claude-reviewer leaves raw output in /tmp indefinitely while the docs promise
# next-run reclamation. Declare it rather than depend on it undeclared.
# `od` and `sort` randomize the Step 5 reviewer labels, which fail closed
# without them rather than fall back to a fixed order. `cp`, `ln`, `chmod` and
# `cmp` save the report in Step 9; check them before reviewer runs are spent.
for tool in bash git timeout jq mktemp awk sed grep find od sort cp ln chmod cmp; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    printf '[council] Error: required tool "%s" not found\n' "$tool" >&2
    exit 1
  fi
done
# Probe the entropy source now, before the fan-out spends reviewer runs:
# Step 5b refuses to label reviewers without it.
case "$(od -An -N4 -tu4 /dev/urandom 2>/dev/null | tr -d ' \n')" in
  '' | *[!0-9]*)
    printf '[council] Error: cannot read /dev/urandom — reviewer labels cannot be randomized\n' >&2
    exit 1 ;;
esac

# Shell check — the blocks below need bash 4.3+ or zsh (the Bash tool uses
# the user's login shell). Under bash, enforce 4.3+; zsh has associative
# arrays natively; any other shell (dash, ksh) lacks the syntax, so reject it.
if [ -n "${BASH_VERSION:-}" ]; then
  case "$BASH_VERSION" in
    [0-3].*|4.[0-2].*)
      printf '[council] Error: bash 4.3+ required, found %s\n' "$BASH_VERSION" >&2
      exit 1 ;;
  esac
elif [ -z "${ZSH_VERSION:-}" ]; then
  printf '[council] Error: bash 4.3+ or zsh required (running under an unsupported shell)\n' >&2
  exit 1
fi

# Verify we're in a git repo (most modes need git context)
GIT_ROOT=$(git rev-parse --show-toplevel 2>/dev/null) || {
  printf '[council] Error: not in a git repository\n' >&2
  exit 1
}
cd "$GIT_ROOT"

```

If any of the above exits non-zero, stop. Do not proceed.

### Step 2: Argument parsing — mode dispatch

The user invokes `/council <mode> [args]`. Parse `$ARGUMENTS`:

```bash
MODE=$(printf '%s' "$ARGUMENTS" | awk '{print $(1)}')
RAW_REST=$(printf '%s' "$ARGUMENTS" | sed -E 's|^[^[:space:]]+[[:space:]]*||')
# `--single-pass` is a synthesis flag, accepted in every mode. Strip every
# whitespace-delimited token equal to it here (plus one adjacent separator;
# every other byte, including runs of spaces and tabs, is preserved), before
# any per-mode parsing,
# so plan/question free text and the --base and --paths parsers never see it
# (the token is reserved: inside free text it is consumed as the flag).
# Steps 3 and 6 re-derive REST with this same sed — they run in fresh
# subprocesses; tests/synthesis.bats checks the three copies stay identical.
REST=$(printf '%s' "$RAW_REST" \
  | sed -E -e ':a' -e 's/(^|[[:space:]])--single-pass$//' -e 's/(^|[[:space:]])--single-pass[[:space:]]/\1/' -e 'ta')

case "$MODE" in
  plan|review|debug|question)
    # main logic continues below
    ;;
  fleet)
    printf '[council] fleet management not available in V1 — coming in V2\n'
    exit 0
    ;;
  "")
    # Bare /council — print help
    printf '[council] Usage: /council <mode> [args]\n\n'
    printf 'Modes:\n'
    printf '  plan <path-or-text>             Council on a planning doc or design proposal\n'
    printf '  review [--base <ref>] [--single-pass]\n'
    printf '                                  Council on the current diff (the only mode Codex joins)\n'
    printf '  debug "<symptom>" [--paths]     Council on a debug investigation\n'
    printf '  question "<text>" [--paths]    Open-ended council consultation\n\n'
    printf '  --single-pass (any mode) skips the order-swapped second synthesis pass\n\n'
    printf 'Configuration env vars (see plugin CLAUDE.md):\n'
    printf '  COUNCIL_TIMEOUT (default 600),\n'
    printf '  COUNCIL_OPENCODE_MODEL (openrouter/deepseek/deepseek-v4-pro; "" = no --model),\n'
    printf '  COUNCIL_OPENCODE_VARIANT (high),\n'
    printf '  COUNCIL_PATH_CHAR_CAP (8000), COUNCIL_PATH_MAX_FILES (3),\n'
    printf '  COUNCIL_DOUBLE_PASS_SYNTHESIS (1)\n'
    exit 0
    ;;
  *)
    printf '[council] Error: unknown mode "%s"\n' "$MODE" >&2
    printf '[council] Valid modes: plan, review, debug, question\n' >&2
    exit 1
    ;;
esac

# Synthesis pass count (Step 5). 1 = default 2-pass; 0 = single pass; any
# other value warns and keeps 2-pass. Either disable path wins.
SYNTH_PASSES=2
DOUBLE_PASS="${COUNCIL_DOUBLE_PASS_SYNTHESIS:-1}"
case "$DOUBLE_PASS" in
  1) ;;
  0) SYNTH_PASSES=1 ;;
  *)
    printf '[council] Warning: COUNCIL_DOUBLE_PASS_SYNTHESIS=%s is not 0 or 1; keeping 2-pass synthesis\n' "$DOUBLE_PASS" >&2
    ;;
esac
[ "$REST" = "$RAW_REST" ] || SYNTH_PASSES=1
printf 'COUNCIL_SYNTHESIS_PASSES=%s\n' "$SYNTH_PASSES"
```

Capture the printed `COUNCIL_SYNTHESIS_PASSES=` value and substitute it as a
literal in Step 5 — this fence's variables do not survive into later blocks.

### Step 2b: Model and lineage pre-flight

Runs only for `plan`, `review`, `debug` and `question`: bare `/council`,
`/council fleet` and an unknown mode have already exited in Step 2, so they
never start opencode. Best-effort and advisory.

```bash
# Lineage pre-flight (R21): best-effort and NEVER blocking — nothing below may
# exit non-zero. It resolves each slot's model and lineage, prints one
# COUNCIL_MODELS line for the report header (Step 7), and warns when two slots
# share a lineage or the OpenCode default route has no credential.
#
# >>> council-lineage-lib — tests/quota-lineage.bats extracts the lines between
# this marker and its closing twin and runs them under bash and zsh. Keep the
# block free of bash-only syntax (no [[ =~ ]] captures, no arrays).
#
# council_resolve_lineage <model> — print the model lineage: anthropic, openai,
# google, deepseek, another known family, the provider segment itself, or
# "unknown". The route prefix (openrouter/) is not the lineage, and OpenCode
# Zen slugs (opencode/<model>) carry the lineage in the model name.
council_resolve_lineage() {
  local m prov rest
  m=$(printf '%s' "${1:-}" | LC_ALL=C tr 'A-Z' 'a-z')
  case "$m" in openrouter/*) m="${m#openrouter/}" ;; esac
  case "$m" in "~"*) m="${m#?}" ;; esac
  case "$m" in
    */*) prov="${m%%/*}"; rest="${m#*/}" ;;
    *) prov=""; rest="$m" ;;
  esac
  case "$prov" in
    anthropic) printf 'anthropic\n'; return 0 ;;
    openai) printf 'openai\n'; return 0 ;;
    google|google-vertex|vertex|gemini) printf 'google\n'; return 0 ;;
    deepseek) printf 'deepseek\n'; return 0 ;;
    x-ai|xai) printf 'xai\n'; return 0 ;;
    meta-llama|meta) printf 'meta\n'; return 0 ;;
    mistralai|mistral) printf 'mistral\n'; return 0 ;;
    qwen|alibaba) printf 'alibaba\n'; return 0 ;;
    moonshotai|moonshot) printf 'moonshot\n'; return 0 ;;
    z-ai|zhipu) printf 'zhipu\n'; return 0 ;;
    opencode|"") ;;
    *)
      prov=$(printf '%s' "$prov" | LC_ALL=C tr -cd 'a-z0-9._-')
      printf '%s\n' "${prov:-unknown}"
      return 0 ;;
  esac
  case "$rest" in
    claude*) printf 'anthropic\n' ;;
    gpt*|o[0-9]*|codex*) printf 'openai\n' ;;
    gemini*|gemma*) printf 'google\n' ;;
    deepseek*) printf 'deepseek\n' ;;
    grok*) printf 'xai\n' ;;
    llama*) printf 'meta\n' ;;
    mistral*|mixtral*|codestral*) printf 'mistral\n' ;;
    qwen*) printf 'alibaba\n' ;;
    kimi*) printf 'moonshot\n' ;;
    glm*) printf 'zhipu\n' ;;
    *) printf 'unknown\n' ;;
  esac
}

# council_lineage_collisions <name=lineage>... — print "<a> <b> <lineage>" for
# every pair of slots that share a known lineage.
council_lineage_collisions() {
  local first other a b la lb
  while [ "$#" -gt 1 ]; do
    first="${1}"; shift
    a="${first%%=*}"; la="${first#*=}"
    for other in "$@"; do
      b="${other%%=*}"; lb="${other#*=}"
      if [ -n "$la" ] && [ "$la" != "unknown" ] && [ "$la" = "$lb" ]; then
        printf '%s %s %s\n' "$a" "$b" "$la"
      fi
    done
  done
}
# <<< council-lineage-lib

# Resolve each slot from configuration; no model is observed here. claude is
# `model: inherit` (the session model), and codex is the OpenAI CLI unless its
# config routes it to another model_provider. gemini runs `agy` without a pinned
# model and agy picks one, possibly not a Google one, so its lineage is unknown
# and takes no part in the collision check. The OpenCode model uses the same
# three-state presence logic and default slug literal as opencode-reviewer.md
# and setup.md (tests/quota-lineage.bats fails on drift).
if [ -z "${COUNCIL_OPENCODE_MODEL+x}" ]; then
  OC_MODEL="openrouter/deepseek/deepseek-v4-pro"
else
  OC_MODEL="$COUNCIL_OPENCODE_MODEL"
fi
# Top-level key of codex's config (CODEX_HOME relocates it), in double or single
# quotes; a key inside a [table] is not the default and is ignored.
council_codex_key() {
  [ -r "${CODEX_HOME:-$HOME/.codex}/config.toml" ] || return 0
  K="${1}" awk 'BEGIN { k = ENVIRON["K"] } /^\[/ { exit } $(0) ~ "^" k "[ \t]*=" { v = $(0); sub(/^[^=]*=[ \t]*/, "", v); sub(/[ \t]*#.*$/, "", v); gsub(/^["\047]|["\047]$/, "", v); print v; exit }' "${CODEX_HOME:-$HOME/.codex}/config.toml" 2>/dev/null
}
CODEX_RESOLVED="${CODEX_MODEL:-$(council_codex_key model)}"
CODEX_RESOLVED=$(printf '%s' "${CODEX_RESOLVED:-account-default}" | LC_ALL=C tr -cd 'A-Za-z0-9._~:/@-' | head -c 80)
CODEX_PROVIDER=$(council_codex_key model_provider | LC_ALL=C tr -cd 'A-Za-z0-9._-' | head -c 40)
CODEX_LINEAGE="openai"
case "$CODEX_PROVIDER" in
  "" | openai) ;;
  *)
    # A routing provider (openrouter, opencode) carries the real lineage in the
    # model slug ("openrouter" + "deepseek/deepseek-v4-pro" -> deepseek), so resolve
    # provider/model together; with no model, the provider alone decides.
    CODEX_ROUTED="$CODEX_RESOLVED"
    [ "$CODEX_ROUTED" != "account-default" ] || CODEX_ROUTED="x"
    CODEX_LINEAGE=$(council_resolve_lineage "${CODEX_PROVIDER}/${CODEX_ROUTED}") ;;
esac
OC_SHOWN=$(printf '%s' "$OC_MODEL" | LC_ALL=C tr -cd 'A-Za-z0-9._~:/@-' | head -c 80)
if [ -n "$OC_MODEL" ]; then
  OC_LINEAGE=$(council_resolve_lineage "$OC_MODEL")
else
  OC_SHOWN="opencode-default"
  OC_LINEAGE="unknown"
fi
printf 'COUNCIL_MODELS: claude=inherit(anthropic) codex=%s(%s) gemini=agy-default(unknown) opencode=%s(%s)\n' \
  "$CODEX_RESOLVED" "$CODEX_LINEAGE" "$OC_SHOWN" "$OC_LINEAGE"
council_lineage_collisions claude=anthropic "codex=$CODEX_LINEAGE" gemini=unknown "opencode=$OC_LINEAGE" \
  | while read -r la lb lineage; do
      printf '[council] Warning: %s and %s both resolve to %s lineage — reviews will be less independent\n' "$la" "$lb" "$lineage" >&2
    done

# The default OpenCode route needs an OpenRouter credential; without one the
# slot returns UNAVAILABLE. Same check as /council:setup — `opencode auth list`
# names the provider and prints no key. It runs from /tmp so a project-local
# opencode config is not loaded, and under a kill timer. Only an exit 0 that
# names no OpenRouter row means "no credential": a timeout, a crash or an older
# opencode that rejects --pure means the check did not run.
if command -v opencode >/dev/null 2>&1; then
  case "$OC_MODEL" in
    openrouter/*)
      ESC=$(printf '\033')
      OC_AUTH=$(cd /tmp && timeout --signal=TERM --kill-after=2 6 opencode auth list --pure </dev/null 2>&1); OC_AUTH_RC=$?
      if [ "$OC_AUTH_RC" -ne 0 ]; then
        printf '[council] Note: OpenRouter credential check skipped (opencode auth list exited %s)\n' "$OC_AUTH_RC" >&2
      elif ! printf '%s\n' "$OC_AUTH" | sed "s/${ESC}\[[0-9;?]*[A-Za-z]//g" \
             | grep -qE '^[^A-Za-z0-9]*OpenRouter([[:space:]]|$)'; then
        printf '[council] Warning: no OpenRouter credential found — the OpenCode slot (%s) will return UNAVAILABLE. Fix: opencode auth login --provider openrouter (or export OPENROUTER_API_KEY), or set COUNCIL_OPENCODE_MODEL="" (V1) or opencode/deepseek-v4-pro (Zen). /council:setup repeats this check.\n' "$OC_SHOWN" >&2
      fi ;;
  esac
fi

# Cross-model egress switch (cross_model_review: auto | off). `off` in the
# repo's or the user-level yellow-plugins.local.md wins (restricting is the
# safe direction); an unrecognized or empty value, or a file that exists but
# cannot be read, counts as off. Same rule as yellow-review's cross-model-mode
# script. Only top-level frontmatter keys count.
council_cmr_read() {
  { [ -e "${1}" ] || [ -L "${1}" ]; } || return 0
  if [ ! -f "${1}" ] || [ ! -r "${1}" ]; then printf '(unreadable)\n'; return 0; fi
  CMR_OUT=$(awk 'NR == 1 { if ($(0) !~ /^---[ \t\r]*$/) exit; next }
       /^---[ \t\r]*$/ { exit }
       /^(cross_model_review|"cross_model_review"|\047cross_model_review\047)[ \t]*:/ { v = $(0); sub(/^[^:]*:[ \t]*/, "", v); sub(/[ \t]+#.*$/, "", v); sub(/[ \t\r]+$/, "", v)
         if (v ~ /^".*"$/ || v ~ /^\047.*\047$/) v = substr(v, 2, length(v) - 2); if (v == "") v = "(empty)"; print tolower(v); exit }' "${1}" 2>/dev/null) || CMR_OUT='(unreadable)'
  printf '%s\n' "$CMR_OUT"
}
CMR=auto
CMR_ROOT=$(git rev-parse --show-toplevel 2>/dev/null) || CMR_ROOT=
for CMR_FILE in ${CMR_ROOT:+"$CMR_ROOT/yellow-plugins.local.md"} "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/yellow-plugins.local.md"; do
  CMR_V=$(council_cmr_read "$CMR_FILE")
  case "$CMR_V" in
    '' | auto) ;;
    off | false | no) CMR=off ;;
    '(unreadable)')
      printf '[council] Warning: %s exists but cannot be read; treating cross_model_review as off\n' "$CMR_FILE" >&2
      CMR=off ;;
    *)
      printf '[council] Warning: cross_model_review in %s is not auto or off; treating it as off\n' "$CMR_FILE" >&2
      CMR=off ;;
  esac
done
printf 'COUNCIL_CROSS_MODEL=%s\n' "$CMR"
```

Copy the `COUNCIL_MODELS:` line this block printed — Step 7 puts it in the
report header, and Step 7's subprocess cannot recover it. Keep
`COUNCIL_CROSS_MODEL=` for Step 4.
