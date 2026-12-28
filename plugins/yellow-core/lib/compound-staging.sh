#!/usr/bin/env bash
# yellow-core: compound-staging helper library.
#
# Source from yellow-core's Stop and SessionStart hooks (and their drained
# subshells) to manage the per-project compound-staging ledger described in
# plans/background-compounding-triggers.md.
#
# Usage:
#   . "${SCRIPT_DIR}/../../lib/compound-staging.sh"        # from hooks/scripts/
#   slug=$(cs_derive_project_slug "$cwd")
#   staging_dir=$(cs_staging_dir_for_slug "$slug")
#   cs_atomic_jsonl_write "$staging_dir/pending/$session_id.jsonl" "$json_line"
#
# Contract:
#   - Sourced library only — never invoked as a script.
#   - Functions exit non-zero on failure but do not abort the caller via set -e.
#   - Never echoes secrets; cs_redact_secrets is the gate before any disk write.
#   - Publish complete files by rename on the same filesystem.
#
# Note: this file MUST NOT set top-level shell options (no `set -e`, `set -u`,
# `set -o pipefail`) — doing so changes the caller's hook semantics and can
# block the required `{"continue": true}` emission.

# Idempotent source guard.
if [ -n "${_COMPOUND_STAGING_LOADED:-}" ]; then
  return 0 2>/dev/null || exit 0
fi
_COMPOUND_STAGING_LOADED=1

# cs_lock_take <dir> [capture] — take a directory lock exclusively. uutils mkdir
# (ubuntu-26.04) can tell several racing callers they created <dir>, so the
# lock belongs to the one caller whose create of <dir>/.owner succeeds. The
# create runs in `sh -C`, an O_EXCL open in every shell; zsh's own noclobber
# would let CLOBBER_EMPTY overwrite the empty file. A caller whose mkdir
# succeeded but whose owner create failed with no owner present (full disk)
# removes the ownerless directory, so it never waits out a stale reclaim.
# On success CS_LOCK_ID holds the cs_lock_id of the new lock. It is read from
# inside the directory, which still works while a reaper has the lock aside.
# Stop gets a private work directory before we measure mtime. Moving the
# lock away also invalidates this process's source path for the final rename.
cs_lock_take() {
  CS_LOCK_ID=""
  mkdir "$1" 2>/dev/null || return 1
  # shellcheck disable=SC2016,SC2034 # The child expands its arguments; callers read the id.
  CS_LOCK_ID=$(command sh -C -c '
    case "$1" in /*) d="$1" ;; *) d="$PWD/$1" ;; esac
    cd -- "$d" || { rmdir "$d"; exit 1; }
    # A reaper may have moved the directory since cd. Never create or
    # remove an owner file through a name that can now point elsewhere.
    cleanup() { [ -e .owner ] || { [ . -ef "$d" ] && rmdir "$d"; }; }
    trap cleanup 0
    exec 3> .owner || exit 1
    if [ "$2" = capture ]; then
      mkdir -m 700 ".publish.$3" || { rm -f .owner; exit 1; }
    fi
    # A BSD restore race resets directory mtime from .owner. Record
    # the final mtime after mkdir without recreating a removed owner.
    if [ -e .owner ] && [ . -ef "$d" ] &&
       { [ "$2" != capture ] || touch -c -r . .owner; } &&
       id=$(stat -c "%i-%Y" . 2>/dev/null || stat -f "%i-%m" . 2>/dev/null) &&
       [ -n "$id" ]; then
      printf "%s" "$id"
      exit 0
    fi
    [ "$2" != capture ] || rmdir ".publish.$3"
    [ .owner -ef /dev/fd/3 ] && rm -f -- .owner
    exit 1
  ' sh "$1" "${2:-}" "$$" 2>/dev/null) || return 1
}

# cs_lock_id <dir> — print "<inode>-<mtime epoch>", which names one holding of
# the lock: nothing writes into a held lock directory, and an inode number that
# is reused comes with a later mtime. Prints nothing when there is no lock.
cs_lock_id() {
  stat -c '%i-%Y' -- "$1" 2>/dev/null || stat -f '%i-%m' -- "$1" 2>/dev/null
}

# _cs_lock_restore <aside-dir> <lock-dir> — put a wrongly moved lock back.
# Returns 1 when it is not put back: another caller has the name by now, or
# nobody holds the moved lock. A plain mv would then move
# the directory inside that caller's lock, so GNU `mv -T` is tried first, and
# without it a nested copy is removed again.
_cs_lock_restore() {
  # With no .owner, its maker was still taking it, fails to now, and would leave
  # a restored lock that nobody holds.
  [ -e "$1/.owner" ] || return 1
  [ ! -e "$2" ] && [ ! -L "$2" ] || return 1
  mv -T -- "$1" "$2" 2>/dev/null && return 0
  [ ! -e "$2" ] || return 1
  mv -- "$1" "$2" 2>/dev/null || return 1
  [ -e "$2/${1##*/}" ] || return 0
  rm -rf -- "$2/${1##*/}" 2>/dev/null
  # Moving the copy in and out changed the mtime that is part of that caller's
  # cs_lock_id. Its .owner still has the time the lock was taken.
  touch -r "$2/.owner" -- "$2" 2>/dev/null
  return 1
}

# _cs_lock_aside <dir> <id> — print where another caller's cs_lock_drop has moved
# the holding that <id> names, if it has. Always succeeds, for a caller under
# `set -e`.
_cs_lock_aside() {
  local d
  find "$(dirname -- "$1")" -maxdepth 1 -name "${1##*/}.drop.*" -type d 2>/dev/null \
    | while IFS= read -r d; do
        [ "$(cs_lock_id "$d")" = "$2" ] && printf '%s' "$d" && break
      done || :
}

# _cs_lock_clean <aside-dir> — delete a lock that was renamed aside.
_cs_lock_clean() {
  # An interrupted capture can leave one private temp file here.
  find "$1" -mindepth 1 -maxdepth 1 -type d -name '.publish.[0-9]*' \
    -exec rm -f -- '{}/entry.tmp' \; -exec rmdir -- '{}' \; 2>/dev/null
  rm -f -- "$1/.owner" 2>/dev/null
  rmdir -- "$1" 2>/dev/null
}

# cs_lock_drop <dir> <id> — release a lock this caller holds, or reap a stale
# one. Pass the cs_lock_id read when the lock was taken or judged stale: only
# that holding is removed, and 1 returned when another caller holds the lock.
# The lock is renamed aside first, so its name is free at once even if the
# caller dies before the cleanup; a leftover <dir>.drop.* is inert.
cs_lock_drop() {
  # A failed lookup must never turn into an unconditional release.
  [ "$#" -eq 2 ] && [ -n "$2" ] || return 1
  local gone="$1.drop.$$" held
  # A symlink is never a lock taken here. Remove the link itself, so that
  # nothing below reaches through it.
  if [ -L "$1" ]; then
    [ "$(cs_lock_id "$1")" = "$2" ] || return 1
    rm -f -- "$1" 2>/dev/null
    return 0
  fi
  # A reaper that judged an earlier holding stale can have this one aside for a
  # moment and then put it back. Look in both places, and again, so that a
  # released lock does not reappear.
  for _ in 1 2 3; do
    held="$1"
    [ "$(cs_lock_id "$1")" = "$2" ] || held=$(_cs_lock_aside "$1" "$2")
    [ -n "$held" ] || continue
    if [ "$held" != "$gone" ]; then
      rm -rf -- "$gone" 2>/dev/null
      mv -- "$held" "$gone" 2>/dev/null || continue
    fi
    if [ "$(cs_lock_id "$gone")" = "$2" ]; then
      _cs_lock_clean "$gone"
      return
    fi
    # The lock changed hands between the check above and the rename. Put the
    # new holder's lock back, unless a third caller has taken the name.
    _cs_lock_restore "$gone" "$1" || _cs_lock_clean "$gone"
  done
  [ ! -d "$1" ]
}

# Derive the per-project slug used as the staging-dir basename.
# Matches knowledge-compounder.md line 44 derivation exactly:
# git toplevel if inside a repo, otherwise $PWD. Slashes become hyphens so
# the result is a single filesystem component under ~/.claude/projects/.
#
# Args:
#   $1 — cwd (optional; defaults to $PWD). Caller should pass the hook's
#        parsed `.cwd` field so the slug matches Claude Code's project dir.
cs_derive_project_slug() {
  local cwd="${1:-$PWD}"
  local toplevel
  toplevel=$(cd -- "$cwd" 2>/dev/null && git rev-parse --show-toplevel 2>/dev/null)
  if [ -z "$toplevel" ]; then
    toplevel="$cwd"
  fi
  printf '%s' "$toplevel" | tr '/' '-'
}

# Resolve the staging directory path for a given project slug.
#
# Args:
#   $1 — project slug (from cs_derive_project_slug)
cs_staging_dir_for_slug() {
  local slug="$1"
  if [ -z "$slug" ]; then
    return 1
  fi
  printf '%s/.claude/projects/%s/compound-staging' "$HOME" "$slug"
}

# Convert an ISO-8601 timestamp (e.g., 2026-05-19T12:34:56Z) to a Unix
# epoch on stdout. GNU `date -d` works on Linux; macOS/BSD needs the
# explicit `-jf` format spec. Returns "0" if both attempts fail so
# callers can numerically compare without a parse-error branch.
#
# Args:
#   $1 — ISO-8601 timestamp string
cs_iso_to_epoch() {
  local ts="$1"
  date -u -d "$ts" +%s 2>/dev/null \
    || date -ujf '%Y-%m-%dT%H:%M:%SZ' "$ts" +%s 2>/dev/null \
    || printf '0'
}

# Atomic write via rename on the same filesystem. Stop uses the holding's
# private directory under capture-marks/. All other callers use a sibling
# of the destination. SessionStart reaps abandoned temp files in both.
# Pattern matches _lc_atomic_write
# (plugins/yellow-research/hooks/lib/context7-cache.sh:166-172).
#
# Permissions: writes are wrapped in `umask 077` so pending JSONL files
# (which contain post-redaction transcript fragments — potentially
# sensitive) and drain-budget state default to owner-only (0600) on
# multi-user systems (CI, shared dev boxes, WSL2 with non-default umask).
# The directory is also chmod'd to 0700 to keep listings private.
#
# Args:
#   $1 — destination path
#   $2 — content (passed via printf %s; no trailing newline added)
#   $3 — optional per-session capture lock, acquired by this process
cs_atomic_jsonl_write() {
  # `dest`, not `path`: this file is sourced into zsh too, where `path`
  # is tied to $PATH.
  local dest="$1" content="$2"
  if [ -z "$dest" ]; then
    return 1
  fi
  local dir
  dir=$(dirname -- "$dest")
  mkdir -p -- "$dir" 2>/dev/null || return 1
  chmod 700 -- "$dir" 2>/dev/null || true
  local tmp="${dest}.tmp.$$"
  # Never recreate the work directory. If this capture lost its lock even
  # immediately before rename, its source file is no longer at this path.
  [ -z "${3:-}" ] || tmp="$3/.publish.$$/entry.tmp"
  # Subshell scopes umask to the write only; sibling shell state untouched.
  ( umask 077; printf '%s' "$content" >| "$tmp" ) 2>/dev/null \
    || { rm -f -- "$tmp" 2>/dev/null; return 1; }
  if [ -n "${3:-}" ]; then
    # pending/ may be mounted separately. Never let mv fall back to
    # copying a partial entry into a path the drain can already claim.
    node -e 'require("node:fs").renameSync(process.argv[1], process.argv[2])' \
      -- "$tmp" "$dest" 2>/dev/null && return 0
  else
    mv -- "$tmp" "$dest" 2>/dev/null && return 0
  fi
  rm -f -- "$tmp" 2>/dev/null
  return 1
}

# Redact secrets from stdin, write to stdout.
# A portable (BSD + GNU sed) pattern list kept in parity with yellow-ci's
# GNU-only hooks/scripts/lib/redact.sh: password=, token=, api_key=, secret=,
# Bearer, basic auth, the high-value vendor token prefixes and PEM key blocks.
# tests/integration/redaction-parity.test.ts fails when either list gains a
# labelled pattern the other lacks, so add a new credential shape to both.
# A bare Basic payload the sed shapes miss is ambiguous with prose, so
# _cs_redact_bare_basic decodes it and redacts only a control-free user:pass.
# yellow-ci runs a smaller awk stage with the same decode check; following a
# payload folded onto the next line is yellow-core only.
# Redact a bare `Basic <base64>` payload that base64-decodes to a control-free
# `user:pass` (non-empty user), and a Basic payload folded onto the line after
# its scheme (see carried). Shape heuristics cannot tell a short
# credential from prose, and decoding can: "Basic Authentication" and
# "BASIC SETTINGS" decode to binary, "Basic Only" to ":yr". The boundary
# before the keyword matches the sed rule. POSIX awk only (mawk, gawk, BSD
# awk): no gensub, IGNORECASE or bit functions. A line equal to $1 marks a
# sed failure upstream: nothing more is printed and awk exits 3 after the
# input drains. By default every line is held in memory and printed only after
# the input ends cleanly, so a failure leaves no partial result and nothing is
# written to disk; callers pass bounded text (a 96 KiB transcript tail, an
# 8 KiB narrative, quote lines). With CS_REDACT_STREAM=1 each line is printed
# as soon as it is redacted, so memory does not grow with the input; a failure
# then leaves the lines sed had already redacted, and the caller must treat a
# nonzero status as an incomplete result. Use it only for an unbounded stream
# whose caller caps and re-scans the output (yellow-review's verify log).
_cs_redact_bare_basic() {
  local _cs_stream=0
  [ "${CS_REDACT_STREAM:-0}" != 1 ] || _cs_stream=1
  local _cs_prog='
    BEGIN {
      b64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
      kw = "[Bb][Aa][Ss][Ii][Cc][ \t\r\v\f]+[A-Za-z0-9+/]+=*"
      failed = 0; nh = 0; bc = 0
    }
    function is_cred(tok,    n, i, acc, bits, p, byte, nb, fc, lead, bv, k, j, need) {
      n = length(tok)
      if (n < 4 || n % 4 == 1) return 0
      acc = 0; bits = 0; nb = 0; fc = 0; lead = 0
      for (i = 1; i <= n; i++) {
        acc = acc * 64 + index(b64, substr(tok, i, 1)) - 1
        bits += 6
        if (bits >= 8) {
          bits -= 8
          p = (bits == 4) ? 16 : (bits == 2) ? 4 : 1
          bv[++nb] = int(acc / p)
          acc = acc % p
        }
      }
      # Controls only: C0, DEL and C1 (0x80-0x9F). RFC 7617 allows a legacy
      # charset, so 0xA0-0xFF is credential text, and a complete UTF-8
      # sequence is text though its continuation bytes can fall in 0x80-0x9F
      # (U+0100 is C4 80), as in resolve-text.sh in yellow-review.
      need = 0
      for (k = 1; k <= nb; k++) {
        byte = bv[k]
        if (need > 0) { need--; continue }
        if (byte >= 194 && byte <= 244) {
          need = (byte < 224) ? 1 : (byte < 240) ? 2 : 3
          for (j = 1; j <= need; j++) if (k + j > nb || bv[k + j] < 128 || bv[k + j] >= 192) need = 0
          continue
        }
        if (byte < 32 || (byte >= 127 && byte < 160)) return 0
        if (byte == 58 && k == 1) lead = 1
        if (byte == 58 && k > 1 && fc == 0) fc = k
      }
      # Some colon must sit between two other bytes (an empty user with a
      # colon in the password counts; a trailing colon alone does not), as in
      # resolve-text.sh. An empty user with a token password (":<PAT>", as
      # Azure DevOps sends) counts once the password is 16 bytes or longer;
      # a shorter leading-colon payload stays prose ("Only" decodes to ":yr").
      return (fc > 1 && fc < nb) || (lead && nb >= 17)
    }
    # bareshape(r, pads): 1 when the bare-Basic sed rule in cs_redact_secrets
    # would redact the run r followed by pads `=`: padding after 2+
    # characters, a digit, `+` or `/` with 6+ characters after the first one
    # or anywhere past the 7th, or a camelCase hump with 6+ letters before
    # its lowercase or after its capital. The sed alternatives, spelled out
    # without {n,} intervals (mawk lacks them).
    function bareshape(r, pads,    n, p, lp, k) {
      n = length(r)
      if (pads > 0 && n >= 2) return 1
      p = match(r, /[0-9+\/]/)
      if (p && n - p >= 6) return 1
      if (substr(r, 8) ~ /[0-9+\/]/) return 1
      if (match(r, /^[A-Za-z]+/)) {
        lp = substr(r, 1, RLENGTH)
        if (substr(lp, 7) ~ /[a-z][A-Z]/) return 1
        for (k = 1; k < length(lp); k++)
          if (substr(lp, k, 2) ~ /^[a-z][A-Z]$/ && length(lp) - k - 1 >= 6) return 1
      }
      return 0
    }
    # carried(line): the line after one that ended in a Basic scheme with no
    # payload (a folded or log-wrapped header). The token that starts it,
    # after any whitespace, is judged as if it followed the scheme on the
    # same line: after an Authorization header the sed rule redacts 4+
    # characters (3 with one `=`, 2 with `==`); after a bare Basic the
    # sed shapes or is_cred decide. A judged payload is replaced whole.
    function carried(line,    ws, t, r, pads, keep) {
      if (!match(line, /^[ \t\r\v\f]*[A-Za-z0-9+\/]/)) return line
      ws = substr(line, 1, RLENGTH - 1)
      t = substr(line, RLENGTH)
      match(t, /^[A-Za-z0-9+\/]+/)
      r = substr(t, 1, RLENGTH)
      t = substr(t, RLENGTH + 1)
      match(t, /^=*/)
      pads = RLENGTH
      if (bc == 2) {
        keep = (length(r) >= 4) ? 2 : (length(r) == 3) ? 1 : (pads >= 2) ? 2 : -1
        if (keep < 0) return line
        if (pads > keep) pads = keep
        return ws "[REDACTED]" substr(t, pads + 1)
      }
      if (bareshape(r, pads) || is_cred(r)) return ws "[REDACTED]" substr(t, pads + 1)
      return line
    }
    {
      if ($0 == fail_mark) { failed = 1; bc = 0; next }
      rest = bc ? carried($0) : $0
      out = ""; prev = ""
      while (match(rest, kw)) {
        pre = substr(rest, 1, RSTART - 1)
        m = substr(rest, RSTART, RLENGTH)
        before = (RSTART > 1) ? substr(rest, RSTART - 1, 1) : prev
        tok = m
        sub(/^[A-Za-z]+[ \t\r\v\f]+/, "", tok)
        sub(/=+$/, "", tok)
        if (before !~ /[A-Za-z0-9_]/ && is_cred(tok)) {
          out = out pre substr(m, 1, 5) " [REDACTED]"
          prev = "]"
          rest = substr(rest, RSTART + RLENGTH)
        } else {
          out = out pre substr(m, 1, 5)
          prev = substr(m, 5, 1)
          rest = substr(rest, RSTART + 5)
        }
      }
      # A line that ends in a Basic scheme with no payload carries it to the
      # next line: bc is 2 after an Authorization header, 1 after a bare
      # Basic (the same keyword boundary as the sed rule).
      cur = out rest
      lc = tolower(cur)
      bc = 0
      if (lc ~ /(^|[^a-z0-9_])basic[ \t\r\v\f]*$/)
        bc = (lc ~ /authorization[ \t\r\v\f]*[=:][ \t\r\v\f]*basic[ \t\r\v\f]*$/) ? 2 : 1
      if (stream) print cur
      else held[++nh] = cur
    }
    END {
      if (failed) exit 3
      for (i = 1; i <= nh; i++) print held[i]
    }
  '
  awk -v fail_mark="$1" -v stream="$_cs_stream" "$_cs_prog"
}

cs_redact_secrets() {
  # Use sed -E (ERE) for portable alternation `(a|b|c)` across GNU + BSD sed.
  # POSIX BRE `\|` is a GNU extension; BSD/macOS sed silently misses it.
  # Case-insensitive matching is achieved by enumerating both cases
  # explicitly in the keyword groups — the GNU `I` flag is non-portable.
  # The left side of the pipe is a subshell, so a sed failure reaches the
  # awk stage as a marker line rather than as an exit status; the leading
  # newline keeps it off a partial last line sed wrote before failing. The
  # awk stage holds every line until the input ends, so a failed run prints
  # only the fallback line, never a partial result (unless CS_REDACT_STREAM=1;
  # see _cs_redact_bare_basic).
  # A per-call nonce keeps input text from forging the marker line.
  local _cs_fail_mark="@@cs-redact-sed-failed-$$-${RANDOM:-0}${RANDOM:-0}@@"
  { sed -E \
    -e 's/ghp_[A-Za-z0-9_]{36,255}/[REDACTED:github-token]/g' \
    -e 's/ghs_[A-Za-z0-9_]{36,255}/[REDACTED:github-token]/g' \
    -e 's/gho_[A-Za-z0-9_]{36,255}/[REDACTED:github-token]/g' \
    -e 's/ghr_[A-Za-z0-9_]{36,255}/[REDACTED:github-token]/g' \
    -e 's/ghu_[A-Za-z0-9_]{36,255}/[REDACTED:github-token]/g' \
    -e 's/github_pat_[A-Za-z0-9_]{22,255}/[REDACTED:github-pat]/g' \
    -e 's/(AKIA|ASIA|ABIA|ACCA)[0-9A-Z]{16}/[REDACTED:aws-access-key]/g' \
    -e 's/(aws_secret_access_key|AWS_SECRET_ACCESS_KEY)[[:space:]]*[=:][[:space:]]*[A-Za-z0-9/+=]{40}/\1=[REDACTED:aws-secret]/g' \
    -e 's/sk-ant-api[A-Za-z0-9_-]{20,}/[REDACTED:anthropic-key]/g' \
    -e 's/sk-(admin|proj|svcacct)-[A-Za-z0-9_-]{20,}/[REDACTED:openai-key]/g' \
    -e 's/sk-[A-Za-z0-9]{48}/[REDACTED:openai-key]/g' \
    -e 's/xox[baprsu]-[A-Za-z0-9-]{10,}/[REDACTED:slack-token]/g' \
    -e 's/sk_live_[A-Za-z0-9]{24,}/[REDACTED:stripe-key]/g' \
    -e 's/rk_live_[A-Za-z0-9]{24,}/[REDACTED:stripe-key]/g' \
    -e 's/hf_[A-Za-z0-9]{20,}/[REDACTED:huggingface-token]/g' \
    -e 's/Bearer[[:space:]]+[A-Za-z0-9._-]{20,}/Bearer [REDACTED]/g' \
    -e 's/(([Aa][Uu][Tt][Hh][Oo][Rr][Ii][Zz][Aa][Tt][Ii][Oo][Nn])[[:space:]]*[=:][[:space:]]*([Bb][Aa][Ss][Ii][Cc]))[[:space:]]+([A-Za-z0-9+\/]{4,}={0,2}|[A-Za-z0-9+\/]{3}=?|[A-Za-z0-9+\/]{2}==)/\1 [REDACTED]/g' \
    -e 's/(^|[^[:alnum:]_])([Bb][Aa][Ss][Ii][Cc])[[:space:]]+([A-Za-z0-9+\/]{2,}={1,2}|[A-Za-z]*[0-9+\/][A-Za-z0-9+\/]{6,}|[A-Za-z0-9+\/]{7,}[0-9+\/][A-Za-z0-9+\/]*|[A-Za-z]{6,}[a-z][A-Z][A-Za-z]*|[A-Za-z]*[a-z][A-Z][A-Za-z]{6,})/\1\2 [REDACTED]/g' \
    -e 's/eyJ[A-Za-z0-9_-]{10,500}\.eyJ[A-Za-z0-9_-]{10,500}\.[A-Za-z0-9_-]{10,500}/[REDACTED:jwt]/g' \
    -e 's/dckr_pat_[A-Za-z0-9_-]{32,}/[REDACTED:docker-token]/g' \
    -e 's/npm_[A-Za-z0-9]{36}/[REDACTED:npm-token]/g' \
    -e 's/pypi-[A-Za-z0-9_-]{32,}/[REDACTED:pypi-token]/g' \
    -e 's/tvly-[A-Za-z0-9_-]{20,}/[REDACTED:tavily-key]/g' \
    -e 's/pplx-[A-Za-z0-9_-]{40,}/[REDACTED:perplexity-key]/g' \
    -e 's/sgp_[A-Za-z0-9]{20,}/[REDACTED:semgrep-token]/g' \
    -e 's,(https?)://[^:[:space:]]+:[^@[:space:]]+@,\1://[REDACTED:basic-auth]@,g' \
    -e 's/([?&])(token|api_key|secret|key|password|Token|API_KEY|Secret|Key|Password|TOKEN|SECRET|KEY|PASSWORD)=[^&[:space:]]*/\1\2=[REDACTED:url-param]/g' \
    -e '/-----BEGIN.*PRIVATE KEY-----/,/-----END.*PRIVATE KEY-----/c\
[REDACTED:ssh-key]' \
    -e 's/("(password|secret|token|api_key|credential|Password|Secret|Token|API_KEY|Credential|PASSWORD|SECRET|TOKEN|CREDENTIAL)"[[:space:]]*:[[:space:]]*")[^"]*"/\1[REDACTED]"/g' \
    -e "s/('(password|secret|token|api_key|credential|Password|Secret|Token|API_KEY|Credential|PASSWORD|SECRET|TOKEN|CREDENTIAL)'[[:space:]]*:[[:space:]]*')[^']*'/\\1[REDACTED]'/g" \
    -e 's/(password|secret|token|api_key|credential|Password|Secret|Token|API_KEY|Credential|PASSWORD|SECRET|TOKEN|CREDENTIAL)[[:space:]]*[=:][[:space:]]*[^[:space:]"'"'"']{4,}/\1=[REDACTED]/g' \
  || printf '\n%s\n' "$_cs_fail_mark"; } | _cs_redact_bare_basic "$_cs_fail_mark" \
  || {
    printf '[yellow-core] compound-staging: redaction pipeline failed; suppressing output\n' >&2
    printf '[REDACTED: sanitization failed]\n'
    return 1
  }
}

# Stage one entry that is not a session transcript (an unattended review's
# outcome narrative, say) in the pending ledger. The entry has the Stop
# hook's shape, so the drain treats both producers alike.
#
# The narrative is untrusted text that the drain later embeds in a fenced
# scorer prompt, so it is sanitised in a fixed order:
#   1. cap at 8 KiB, cut at a line boundary (a mid-line cut could split a
#      secret past the redaction patterns);
#   2. strip control, zero-width, bidi and Unicode-tag characters — before
#      redaction, because an invisible character inside a token defeats the
#      patterns and stripping it afterwards would reassemble the secret;
#   3. redact;
#   4. neutralise lines that could forge a fence or a role turn (`---`,
#      backtick/tilde fences, `system:`-style prefixes) by prefixing `> `.
#      This runs after redaction because PEM markers begin with `-----` and
#      the redaction range needs them intact.
#
# Args:
#   $1 — cwd whose project slug selects the staging dir
#   $2 — session id; non-promotable IDs are hashed, and a repeat overwrites
#   $3 — file holding the narrative (read, never echoed)
# Returns: 0 staged, 1 bad args, 2 jq missing, 3 sanitisation failed,
#          4 write failed.
cs_stage_entry() {
  local cwd="${1:-}" sid="${2:-}" src="${3:-}"
  local size capped stripped redacted text invisible hash ts slug staging entry
  if [ -z "$cwd" ] || [ -z "$src" ] || [ ! -f "$src" ] || [ ! -r "$src" ]; then
    return 1
  fi
  case "$sid" in
    '' | . | ..) return 1 ;;
  esac
  # Match staging-promoter's [A-Za-z0-9_-]{1,64} contract. Hash the raw
  # identifier when it is not already valid, retaining stable overwrite
  # semantics without collisions between dotted and underscored repo names.
  case "$sid" in
    *[!A-Za-z0-9_-]*) hash=1 ;;
    *) hash=0 ;;
  esac
  if [ "$hash" -eq 1 ] || [ "${#sid}" -gt 64 ]; then
    if command -v sha256sum >/dev/null 2>&1; then
      sid=$(printf '%s' "$sid" | sha256sum | cut -d' ' -f1) || return 1
    elif command -v shasum >/dev/null 2>&1; then
      sid=$(printf '%s' "$sid" | shasum -a 256 | cut -d' ' -f1) || return 1
    else
      return 1
    fi
    case "$sid" in '' | *[!a-f0-9]*) return 1 ;; esac
    [ "${#sid}" -eq 64 ] || return 1
  fi
  command -v jq >/dev/null 2>&1 || return 2

  # The whole sanitise pipeline runs byte-wise (LC_ALL=C): in a UTF-8 locale
  # an invalid byte stops `.` from matching, so a PEM header carrying one
  # would escape the redaction range.
  size=$(wc -c <"$src" | tr -d ' ')
  if [ "${size:-0}" -gt 8192 ] 2>/dev/null; then
    # The last kept line is whole when byte 8192 or 8193 is a newline;
    # otherwise the cap cut it mid-way and it is dropped.
    # tail reads the file, never a pipe: uutils tail (Ubuntu 26.04) can
    # return more than N bytes when `tail -c N` reads a pipe.
    case "$(tail -c +8192 "$src" | head -c 2 | od -An -c)" in
      *'\n'*) capped=$(head -c 8192 "$src" | tr -d '\000') ;;
      *) capped=$(head -c 8192 "$src" | LC_ALL=C sed '$d' | tr -d '\000') ;;
    esac
  else
    capped=$(tr -d '\000' <"$src")
  fi

  # Invisible or line-breaking characters, as UTF-8 bytes: U+00AD, C1
  # controls (incl. NEL), U+034F, U+061C, U+180E, U+200B-200F, U+2028-202E,
  # U+2060-2064, U+2066-2069, U+FE00-FE0F, U+FEFF, tags U+E0000-E007F.
  # CR becomes a newline so a CR-hidden `---` line is neutralised below.
  invisible=$(printf '\302[\200-\237\255]|\315\217|\330\234|\341\240\216|\342\200[\213-\217\250-\256]|\342\201[\240-\244\246-\251]|\357\270[\200-\217]|\357\273\277|\363\240[\200\201][\200-\277]')
  stripped=$(printf '%s\n' "$capped" \
    | tr '\015' '\012' \
    | tr -d '\001-\010\013\014\016-\037\177' \
    | LC_ALL=C sed -E -e "s/${invisible}//g") || return 3
  redacted=$(printf '%s\n' "$stripped" \
    | (LC_ALL=C; export LC_ALL; cs_redact_secrets) 2>/dev/null) || return 3
  text=$(printf '%s\n' "$redacted" | LC_ALL=C sed -E \
    -e '/^[[:space:]]*(---|```|~~~)/s/^/> /' \
    -e '/^[[:space:]]*([Ss][Yy][Ss][Tt][Ee][Mm]|[Aa][Ss][Ss][Ii][Ss][Tt][Aa][Nn][Tt]|[Hh][Uu][Mm][Aa][Nn]|[Uu][Ss][Ee][Rr])[[:space:]]*:/s/^/> /') \
    || return 3
  [ -n "$text" ] || return 1

  hash=""
  if command -v sha256sum >/dev/null 2>&1; then
    hash=$(printf '%s' "$text" | sha256sum 2>/dev/null | cut -d' ' -f1)
  elif command -v shasum >/dev/null 2>&1; then
    hash=$(printf '%s' "$text" | shasum -a 256 2>/dev/null | cut -d' ' -f1)
  fi
  ts=$(date -u +%Y-%m-%dT%H:%M:%SZ)

  # cs_staging_dir_for_slug does not check HOME; an unset HOME would stage
  # under /.claude.
  [ -n "${HOME:-}" ] || return 4
  slug=$(cs_derive_project_slug "$cwd")
  staging=$(cs_staging_dir_for_slug "$slug") || return 4
  entry=$(jq -nc \
    --arg ts "$ts" \
    --arg sid "$sid" \
    --arg hash "$hash" \
    --arg cwd "$cwd" \
    --arg tail "$text" \
    '{
       schema: "1",
       schema_min_reader: "1",
       timestamp: $ts,
       session_id: $sid,
       content_hash: $hash,
       cwd: $cwd,
       transcript_tail: $tail
     }') || return 4
  cs_atomic_jsonl_write "${staging}/pending/${sid}.jsonl" "${entry}
" || return 4
}

# Read the drain-budget JSON file. Emits a single-line JSON object on stdout.
# Fail-open: missing or corrupted file returns the empty/zeroed object so the
# caller never blocks on a budget-state read.
#
# Args:
#   $1 — staging dir
cs_read_drain_budget() {
  local staging="$1"
  local budget_file="${staging}/drain-budget.json"
  local empty='{"window_start_iso":"","drains_in_window":0,"last_drain_iso":"","auth_route":"unknown"}'
  if [ ! -f "$budget_file" ]; then
    printf '%s' "$empty"
    return 0
  fi
  if ! command -v jq >/dev/null 2>&1; then
    printf '%s' "$empty"
    return 0
  fi
  local parsed
  parsed=$(jq -c '.' < "$budget_file" 2>/dev/null) || {
    printf '%s' "$empty"
    return 0
  }
  printf '%s' "$parsed"
}

# Update the drain-budget JSON with a new drain event. 5h rolling window:
# if `now - window_start_iso > 5h`, reset window_start and drains_in_window=1;
# otherwise increment drains_in_window. Always update last_drain_iso to now.
# Atomic write via cs_atomic_jsonl_write.
#
# Args:
#   $1 — staging dir
#   $2 — auth route hint ("subscription" or "api")
cs_update_drain_budget() {
  local staging="$1" auth_route="${2:-unknown}"
  if [ -z "$staging" ]; then
    return 1
  fi
  if ! command -v jq >/dev/null 2>&1; then
    return 1
  fi
  local now
  now=$(date -u +%Y-%m-%dT%H:%M:%SZ) || return 1
  local now_epoch
  now_epoch=$(date -u +%s) || return 1
  local current
  current=$(cs_read_drain_budget "$staging")
  local window_start
  window_start=$(printf '%s' "$current" | jq -r '.window_start_iso // ""')
  local drains
  drains=$(printf '%s' "$current" | jq -r '.drains_in_window // 0')
  local reset=1
  if [ -n "$window_start" ]; then
    local window_epoch
    window_epoch=$(cs_iso_to_epoch "$window_start")
    if [ "$window_epoch" -gt 0 ] && [ $((now_epoch - window_epoch)) -lt 18000 ]; then
      reset=0
    fi
  fi
  local next
  if [ "$reset" -eq 1 ]; then
    next=$(jq -nc --arg ws "$now" --arg lt "$now" --arg ar "$auth_route" \
      '{window_start_iso: $ws, drains_in_window: 1, last_drain_iso: $lt, auth_route: $ar}')
  else
    next=$(jq -nc --argjson d "$drains" --arg lt "$now" --arg ar "$auth_route" --arg ws "$window_start" \
      '{window_start_iso: $ws, drains_in_window: ($d + 1), last_drain_iso: $lt, auth_route: $ar}')
  fi
  cs_atomic_jsonl_write "${staging}/drain-budget.json" "$next"
}

# Decide whether to surface a drain-budget warning. Under subscription auth,
# always returns 1 (false) — there is no hard ceiling. Under API-key route,
# returns 0 (true) when drains_in_window exceeds the soft threshold (default 8
# per 5h window, configurable via COMPOUND_DRAIN_API_THRESHOLD).
#
# Args:
#   $1 — staging dir
#   $2 — live auth route ("api"|"subscription"|"unknown"); preferred over the
#        persisted value so route switches take effect immediately. Falls back
#        to the persisted drain-budget.json auth_route when omitted.
cs_drain_budget_warn() {
  local staging="$1"
  local live_route="${2:-}"
  local current
  current=$(cs_read_drain_budget "$staging")
  local auth_route="$live_route"
  if [ -z "$auth_route" ]; then
    auth_route=$(printf '%s' "$current" | jq -r '.auth_route // "unknown"' 2>/dev/null)
  fi
  if [ "$auth_route" != "api" ]; then
    return 1
  fi
  local window_start
  window_start=$(printf '%s' "$current" | jq -r '.window_start_iso // ""' 2>/dev/null)
  if [ -n "$window_start" ]; then
    local now_epoch window_epoch
    now_epoch=$(date -u +%s 2>/dev/null) || now_epoch=0
    window_epoch=$(cs_iso_to_epoch "$window_start")
    # Window has rolled — persisted counter belongs to a past window; treat as fresh.
    if [ "$window_epoch" -gt 0 ] && [ $((now_epoch - window_epoch)) -ge 18000 ]; then
      return 1
    fi
  fi
  local drains
  drains=$(printf '%s' "$current" | jq -r '.drains_in_window // 0' 2>/dev/null)
  local threshold="${COMPOUND_DRAIN_API_THRESHOLD:-8}"
  if [ "$drains" -ge "$threshold" ] 2>/dev/null; then
    return 0
  fi
  return 1
}

# Detect the auth route this drain will use. ANTHROPIC_API_KEY in env means
# `claude -p` will route to API billing; otherwise it uses the existing
# subscription OAuth token. Printed as a short string for logging.
cs_detect_auth_route() {
  if [ -n "${ANTHROPIC_API_KEY:-}" ]; then
    printf '%s' "api"
  else
    printf '%s' "subscription"
  fi
}

# Print the model for a drain's `claude -p --model`. Unpinned, the drain runs
# on the user's default model (often Opus or Fable) and draws on the same
# subscription limit window as the user's own session. The drain lead only
# moves files and dispatches staging-reviewer, whose sub-agents pin their own
# models, so Haiku is enough. COMPOUND_DRAIN_MODEL overrides it (e.g.
# `sonnet` if dispatch proves unreliable). Only haiku|sonnet|opus or a
# well-formed claude-<id> is printed: the negated class rejects anything
# outside [a-z0-9-] first (so `claude-x; rm` never matches the claude-* arm),
# and the second arm rejects malformed IDs (`claude-`, `--`, trailing `-`) in
# the shape of MODEL_VALUE_PATTERN in scripts/validate-agent-authoring.js.
# Unset means haiku; set-but-empty or invalid prints haiku and returns 1 so
# the caller can log the rejection.
cs_drain_model() {
  local model="${COMPOUND_DRAIN_MODEL-haiku}"
  case "$model" in
    '' | *[!a-z0-9-]*) ;;
    claude- | *--* | *-) ;;
    haiku | sonnet | opus | claude-*) printf '%s' "$model"; return 0 ;;
  esac
  printf 'haiku'
  return 1
}

# Print the dollar cap for one drain's `claude -p --max-budget-usd`. The cap
# is a runaway stop beside --max-turns and the wall-clock timeout, not a
# tuned number: the CLI counts API-equivalent cost, so it also bounds the
# usage a drain can draw on a subscription. COMPOUND_DRAIN_MAX_BUDGET_USD
# overrides the default; only a positive plain decimal (`3`, `0.50`) reaches
# argv. Returns 1 after printing the default when the override is rejected,
# so the caller can log it without echoing the untrusted value.
CS_DRAIN_MAX_BUDGET_USD_DEFAULT=3.00
cs_drain_max_budget_usd() {
  local value="${COMPOUND_DRAIN_MAX_BUDGET_USD-$CS_DRAIN_MAX_BUDGET_USD_DEFAULT}"
  case "$value" in
    '' | *[!0-9.]* | *.*.* | .* | *.) value='' ;;
  esac
  case "$value" in
    *[1-9]*) printf '%s' "$value"; return 0 ;;
  esac
  printf '%s' "$CS_DRAIN_MAX_BUDGET_USD_DEFAULT"
  return 1
}

# Print one log line with the cost of the drain whose `--output-format json`
# result is in the tail of <drain-log>. Prints nothing when the tail holds no
# result object (a timeout, a crash before the first turn, a missing jq).
cs_drain_cost_line() {
  local log="$1" line
  line=$(tail -n 20 -- "$log" 2>/dev/null \
    | jq -Rr 'fromjson? | select(type == "object" and has("total_cost_usd"))
        | "cost_usd=\(.total_cost_usd) turns=\(.num_turns // "?") subtype=\(.subtype // "?")"' 2>/dev/null \
    | tail -n 1)
  [ -n "$line" ] || return 0
  printf '[yellow-core] compound-staging: drain %s\n' "$line"
}

# --- Review-run lock (read side) ---
# /review:resolve, /review:sweep, /review:sweep-all and /review:resolve-stack
# (yellow-review) hold <staging-dir>/.review-run-lock/ while they run: one
# regular file named run.* per running review, written by yellow-review's
# review-run-lock script. A drain must not write into a checkout a review is
# resolving, because the review's ignored-file guard stops on any new
# gitignored file (a .promote-done sentinel included). A holder file older
# than CS_REVIEW_LOCK_TTL_MIN minutes is a crashed run and does not count.
# yellow-review's skills/pr-review-workflow/scripts/review-run-lock writes the
# same layout; change both together.
CS_REVIEW_LOCK_TTL_MIN=120

# Print the review-run lock directory for a staging dir.
cs_review_lock_dir() {
  printf '%s/.review-run-lock' "$1"
}

# Return 0 when a review run holds the checkout of staging dir $1, 1 otherwise.
# A symlinked lock directory is ignored (not created by review-run-lock).
cs_review_lock_live() {
  local d
  d=$(cs_review_lock_dir "$1")
  [ -d "$d" ] && [ ! -L "$d" ] || return 1
  find "$d" -mindepth 1 -maxdepth 1 -type f -name 'run.*' \
    -mmin "-$CS_REVIEW_LOCK_TTL_MIN" 2>/dev/null | grep -q .
}
