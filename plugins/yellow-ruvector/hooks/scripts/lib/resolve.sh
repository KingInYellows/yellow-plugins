#!/usr/bin/env bash
# Shared resolution for yellow-ruvector hooks and scripts/start-ruvector.sh:
# project root, worktree store heal, the plugin-managed ruvector binary,
# the Node version floor, and a budgeted-call wrapper.
#
# Source this file. Do not execute it. Never sets -e or calls exit.

_RUVECTOR_RESOLVE_DIR="$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
# Plugin root: CLAUDE_PLUGIN_ROOT when the host sets it, else three levels up
# from hooks/scripts/lib (bats and manual runs).
RUVECTOR_PLUGIN_ROOT="${CLAUDE_PLUGIN_ROOT:-$(CDPATH= cd -- "${_RUVECTOR_RESOLVE_DIR}/../../.." && pwd)}"
unset _RUVECTOR_RESOLVE_DIR

# ruvector_resolve_root <start-dir>
# Print the project root: the git toplevel of <start-dir>, else
# CLAUDE_PROJECT_DIR, else <start-dir>, else PWD. Git comes first because
# ruvector's getIntelPath() only looks at process.cwd(); a session launched
# from a subdirectory must still use <root>/.ruvector.
ruvector_resolve_root() {
  local start="${1:-}" top
  [ -n "$start" ] || start="${CLAUDE_PROJECT_DIR:-$PWD}"
  if top=$(git -C "$start" rev-parse --show-toplevel 2>/dev/null) && [ -n "$top" ]; then
    printf '%s' "$top"
    return 0
  fi
  printf '%s' "${CLAUDE_PROJECT_DIR:-$start}"
}

# ruvector_main_worktree <dir> — print the main worktree of <dir>'s repo:
# the first entry of `git worktree list --porcelain`, unless it is bare or is
# not a real checkout. For a --separate-git-dir repo git reports the parent
# of the separate git dir, which lacks the tracked files; that is refused
# rather than mistaken for the main checkout. With nothing tracked the two
# layouts look identical to git, so a repo with no tracked files has no
# main worktree here (fail closed: no shared store).
ruvector_main_worktree() {
  local out block first main tracked=""
  out=$(git -C "${1:-.}" worktree list --porcelain 2>/dev/null) || return 1
  block=$(printf '%s\n' "$out" | sed '/^$/q')
  case "$block" in
    *$'\n'bare|*$'\n'bare$'\n'*) return 1 ;;
  esac
  first="${block%%$'\n'*}"
  case "$first" in
    "worktree "?*) main="${first#worktree }" ;;
    *) return 1 ;;
  esac
  # A gitfile in the reported checkout that resolves to the common git dir
  # proves it (a --separate-git-dir parent holds the git dir itself, never a
  # gitfile to it). A .git directory proves nothing on its own: that parent
  # has one too.
  local common gd
  common=$(git -C "${1:-.}" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) \
    && common=$(CDPATH= cd -- "$common" 2>/dev/null && pwd -P) || common=""
  if [ -n "$common" ] && [ -f "${main}/.git" ] && [ ! -L "${main}/.git" ]; then
    gd=$(sed -n '1s/^gitdir: //p' "${main}/.git" 2>/dev/null)
    case "$gd" in /*) ;; ?*) gd="${main}/${gd}" ;; esac
    gd=$(CDPATH= cd -- "$gd" 2>/dev/null && pwd -P) || gd=""
    [ -n "$gd" ] && [ "$gd" = "$common" ] && { printf '%s' "$main"; return 0; }
  fi
  # Otherwise: a real checkout has its tracked files, matching the index; the separate
  # git dir's parent does not. Walk the checked-out ("H") entries (sparse
  # "S" entries are not expected on disk and are skipped), collecting the
  # files present on disk in batches of 50, and ask git which of each batch
  # differ from the index. One present, unmodified file is enough, so
  # locally deleted or edited files do not matter, while a file that merely
  # shares a tracked name in the git dir's parent (its stat and content will
  # not match) is not. Bounded: at most 2000 entries and 10 batches.
  # Assume-unchanged ("h") entries are checked out too, but diff-files never
  # stats them (it would call any same-named file clean): up to 20 of them
  # are compared by content against the index blob instead, only if no "H"
  # entry proved the checkout.
  local n=0 batches=0 present=() assumed=() probe=()
  while [ "$n" -lt 2000 ] && IFS= read -r -d '' tracked; do
    case "$tracked" in
      "h "?*)
        n=$((n + 1))
        [ "${#assumed[@]}" -lt 20 ] && [ -f "${main}/${tracked#h }" ] && assumed+=("${tracked#h }") ;;
      "H "?*)
        n=$((n + 1))
        [ -e "${main}/${tracked#H }" ] || continue
        [ "${#probe[@]}" -lt 20 ] && [ -f "${main}/${tracked#H }" ] && probe+=("${tracked#H }")
        present+=(":(literal)${tracked#H }")
        [ "${#present[@]}" -ge 50 ] || continue
        _ruvector_any_clean "$main" "${present[@]}" && { printf '%s' "$main"; return 0; }
        present=()
        batches=$((batches + 1))
        [ "$batches" -lt 10 ] || return 1 ;;
    esac
  done < <(git -C "$main" ls-files -v -z 2>/dev/null)
  [ "${#present[@]}" -gt 0 ] && _ruvector_any_clean "$main" "${present[@]}" \
    && { printf '%s' "$main"; return 0; }
  # Every present file differs from the index (a checkout with all its files
  # edited): the index still records each file's inode, and only the real
  # checkout's file can carry it (a same-named file in the git dir's parent
  # never does). Editors that save by rename change the inode, so up to 20
  # files are tried. The index keeps the low 32 bits.
  local rel dbg ino dev disk ddev
  for rel in ${probe[@]+"${probe[@]}"}; do
    dbg=$(git -C "$main" ls-files --debug -- ":(literal)${rel}" 2>/dev/null | sed -n 's/.*dev: \([0-9][0-9]*\).*ino: \([0-9][0-9]*\).*/\1 \2/p' | head -n 1)
    dev=${dbg%% *}; ino=${dbg#* }
    disk=$(stat -c %i -- "${main}/${rel}" 2>/dev/null || stat -f %i -- "${main}/${rel}" 2>/dev/null)
    ddev=$(stat -c %d -- "${main}/${rel}" 2>/dev/null || stat -f %d -- "${main}/${rel}" 2>/dev/null)
    case "$dev" in ''|*[!0-9]*) continue ;; esac
    case "$ino" in ''|0|*[!0-9]*) continue ;; esac
    case "$disk" in ''|*[!0-9]*) continue ;; esac
    [ "$ino" = "$(( disk % 4294967296 ))" ] || continue
    # The device too (when the index recorded one): inode numbers repeat
    # across filesystems.
    if [ "$dev" != 0 ]; then
      case "$ddev" in ''|*[!0-9]*) continue ;; esac
      [ "$dev" = "$(( ddev % 4294967296 ))" ] || continue
    fi
    printf '%s' "$main"; return 0
  done
  local blob
  for rel in ${assumed[@]+"${assumed[@]}"}; do
    blob=$(git -C "$main" ls-files -s -z -- ":(literal)${rel}" 2>/dev/null | tr '\0' '\n' | awk 'NR == 1 {print $2}')
    [ -n "$blob" ] || continue
    [ "$(git -C "$main" hash-object --path="$rel" -- "${main}/${rel}" 2>/dev/null)" = "$blob" ] \
      && { printf '%s' "$main"; return 0; }
  done
  return 1
}

# _ruvector_any_clean <main> <:(literal)path>... — true when git reports at
# least one of the (present) paths as unmodified against the index. Without
# -z git quotes only names holding a quote, backslash or control character;
# those are skipped as evidence rather than mis-compared.
_ruvector_any_clean() {
  local main="$1" dirty rel
  shift
  dirty=$(git -c core.quotePath=false -C "$main" diff-files --name-only -- "$@" 2>/dev/null) || return 1
  for rel in "$@"; do
    rel="${rel#:(literal)}"
    case "$rel" in *'"'*|*'\'*|*[[:cntrl:]]*) continue ;; esac
    case $'\n'"$dirty"$'\n' in *$'\n'"$rel"$'\n'*) continue ;; esac
    return 0
  done
  return 1
}

# Run only the metadata test under SessionStart's portable watcher.
# A timeout following a link must never look like a dangling link.
ruvector_store_test() {
  local budget="$1"
  shift
  if [ -n "$budget" ]; then
    # Bash 3.2 can report a cancelled watcher on the next command.
    # Isolate the job and return only its status to the hook.
    TIMEOUT_CMD='' ruvector_read_probe "$budget" test "$@"
  else
    test "$@"
  fi
}

# Keep discovery read-only. A slow or abandoned lookup must never heal
# a link after the hook has allowed the session.
_ruvector_heal_main() {
  local root="$1" common gitdir
  common=$(git -C "$root" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || return 1
  gitdir=$(git -C "$root" rev-parse --path-format=absolute --git-dir 2>/dev/null) || return 1
  [ -n "$common" ] && [ -n "$gitdir" ] && [ "$common" != "$gitdir" ] || return 1
  ruvector_main_worktree "$root"
}

# ruvector_heal_store <project-root> [probe-seconds]
# In a linked git worktree whose .ruvector is missing (or a dangling
# symlink), link it to the main checkout's store — the shared-store contract
# yellow-core's worktree-manager sets up at creation. Never replaces a real
# directory or file (it may hold per-worktree data); warns instead. No-op for
# ordinary checkouts, non-git dirs, and git < 2.31 (no --path-format).
# A failed probe returns 124 to SessionStart. The launcher sets no budget.
ruvector_heal_store() {
  local root="${1:-}" budget="${2:-}" target main
  [ -n "$root" ] || return 0
  target="${root}/.ruvector"
  # A linked worktree's .git is a FILE; ordinary checkouts skip here with
  # zero subprocesses.
  [ -f "${root}/.git" ] || return 0
  if [ -L "$target" ]; then
    ruvector_store_test "$budget" -e "$target" && return 0
    [ "$?" -eq 1 ] || return 124
  fi
  if [ -n "$budget" ]; then
    main=$(TIMEOUT_CMD='' ruvector_read_probe "$budget" _ruvector_heal_main "$root") || {
      [ "$?" -eq 1 ] && return 0
      return 124
    }
  else
    main=$(_ruvector_heal_main "$root") || return 0
  fi
  [ "$main" != "$root" ] || return 0
  ruvector_store_test "$budget" -d "${main}/.ruvector" || {
    [ "$?" -eq 1 ] && return 0
    return 124
  }
  if ruvector_store_test "$budget" -e "$target"; then
    [ -L "$target" ] && return 0
    printf '[ruvector] Warning: %s is a non-symlink path diverged from the shared store %s/.ruvector — merge or relink manually\n' "$target" "$main" >&2
    return 0
  elif [ "$?" -ne 1 ]; then
    return 124
  fi
  # -sfn also heals a dangling symlink (plain ln -s fails with EEXIST).
  ln -sfn "${main}/.ruvector" "$target" 2>/dev/null \
    || printf '[ruvector] Warning: worktree store-heal could not link %s\n' "$target" >&2
  return 0
}

# ruvector_hash_selected — true when the env explicitly selects the hash
# embedder, with upstream resolveEmbedderSelection precedence:
# RUVECTOR_EMBEDDER=hash selects hash; =auto|minilm selects ONNX regardless
# of RUVECTOR_ONNX; only when RUVECTOR_EMBEDDER is unset or unrecognized does
# RUVECTOR_ONNX=0 select hash.
# Both values are trimmed at the ends only, as upstream's .trim() does: "h ash"
# stays unrecognized rather than becoming "hash".
ruvector_hash_selected() {
  local sel onnx
  sel="${RUVECTOR_EMBEDDER:-}"
  sel="${sel#"${sel%%[![:space:]]*}"}"; sel="${sel%"${sel##*[![:space:]]}"}"
  sel=$(printf '%s' "$sel" | tr '[:upper:]' '[:lower:]')
  onnx="${RUVECTOR_ONNX:-}"
  onnx="${onnx#"${onnx%%[![:space:]]*}"}"; onnx="${onnx%"${onnx##*[![:space:]]}"}"
  case "$sel" in
    hash) return 0 ;;
    auto|minilm) return 1 ;;
    *) [ "$onnx" = "0" ] ;;
  esac
}

# ruvector_node_ok — Node.js >= 20 on PATH (ruvector 0.3.3 engines).
ruvector_node_ok() {
  local v major
  v=$(node --version 2>/dev/null) || return 1
  v="${v#v}"
  major="${v%%.*}"
  case "$major" in ''|*[!0-9]*) return 1 ;; esac
  [ "$major" -ge 20 ]
}

# ruvector_resolve_bin — set RUVECTOR_CMD to the plugin-managed CLI.
# Order: RUVECTOR_BIN (test seam; must be executable) -> node + the entry
# under <data>/current. Returns 1 (caller exits silently) when Node is too
# old, no install exists yet, or an install is in progress. A global
# `ruvector` on PATH is deliberately never used: it can skew from the pin.
ruvector_resolve_bin() {
  RUVECTOR_CMD=()
  if [ -n "${RUVECTOR_BIN:-}" ]; then
    [ -x "$RUVECTOR_BIN" ] || return 1
    RUVECTOR_CMD=("$RUVECTOR_BIN")
    return 0
  fi
  ruvector_node_ok || return 1
  # shellcheck source=../../../lib/install-ruvector.sh
  . "${RUVECTOR_PLUGIN_ROOT}/lib/install-ruvector.sh" 2>/dev/null || return 1
  # The same path checks as the MCP launcher (allowed prefixes, canonical,
  # no escaping symlink), so a hook never runs a CLI planted under a data
  # dir the launcher would refuse.
  : "${CLAUDE_PLUGIN_ROOT:=$RUVECTOR_PLUGIN_ROOT}"
  yellow_ruvector_validate_paths --data-only >/dev/null 2>&1 || return 1
  yellow_ruvector_install_in_progress && return 1
  local entry hash
  # Lease this plugin version's install before resolving its entry (as the
  # MCP launcher does): a prune that already moved it aside restores a
  # leased install, and skips it until this hook exits; the lease file goes
  # when the hook's shell does.
  hash=$(CLAUDE_PLUGIN_ROOT="${CLAUDE_PLUGIN_ROOT:-$RUVECTOR_PLUGIN_ROOT}" yellow_ruvector_lock_hash) || return 1
  yellow_ruvector_take_lease "install-${hash}"
  _RUVECTOR_LEASE="${RUVECTOR_DATA}/.lease.install-${hash}.$$"
  trap 'rm -f -- "$_RUVECTOR_LEASE" 2>/dev/null' EXIT
  # Pin to this plugin version's install, never whatever `current` says now.
  entry=$(CLAUDE_PLUGIN_ROOT="${CLAUDE_PLUGIN_ROOT:-$RUVECTOR_PLUGIN_ROOT}" yellow_ruvector_pinned_entry) || return 1
  [ -f "$entry" ] || return 1
  RUVECTOR_CMD=(node "$entry")
  return 0
}

# ruvector_lease_pid <pid> — lease the resolved install for a background
# worker ("${RUVECTOR_CMD[@]}" … &; the forked pid execs node and keeps it),
# written while this shell's own lease still stands, so the hook can exit
# without leaving the worker unleased. Prune sweeps it once the pid is gone.
# No-op when RUVECTOR_BIN overrode resolution.
ruvector_lease_pid() {
  [ -n "${_RUVECTOR_LEASE:-}" ] && [ -n "${1:-}" ] || return 0
  yellow_ruvector_write_lease "${_RUVECTOR_LEASE%.*}.${1}" "$1"
  return 0
}

# ruvector_probe_timeout — set TIMEOUT_CMD to the first timeout/gtimeout
# that supports GNU --kill-after (BusyBox's applet does not and would fail
# every call), or empty. Never use --foreground: it stops timeout from
# killing forked descendants.
ruvector_probe_timeout() {
  local name cmd
  TIMEOUT_CMD=""
  _RUVECTOR_TIMEOUT_PROBED=1
  for name in timeout gtimeout; do
    cmd="$(command -v "$name" || true)"
    [ -n "$cmd" ] || continue
    # The probe itself is bounded by the portable watcher (a working one
    # returns at once: `true` exits immediately). A candidate that stalls (a
    # broken wrapper, a hung mount) ends the probing, so at most one ~0.3s
    # stall comes out of the calling hook's budget.
    # stdin is /dev/null: a candidate that reads stdin must never consume
    # the hook's event payload before the hook parses it.
    # A blocked executable may outlive the watcher's signals. Stop waiting
    # for its status in that case and keep using the portable watcher.
    ( exec </dev/null >/dev/null 2>&1
      TIMEOUT_CMD='' ruvector_read_probe 0.1 "$cmd" --kill-after=0.05 0.05 true )
    case $? in
      0) TIMEOUT_CMD="$cmd"; return 0 ;;
      124|137|143) return 1 ;;
    esac
  done
  return 1
}
# Set only by the probe in this process: a TIMEOUT_CMD inherited from the
# environment (a stale path, BusyBox timeout) is never trusted unprobed.
_RUVECTOR_TIMEOUT_PROBED=""

# ruvector_proc_tree <pid> — print <pid> and all its descendants (pgrep -P
# walk; just <pid> where pgrep is missing).
ruvector_proc_tree() {
  local c
  printf '%s\n' "$1"
  for c in $(pgrep -P "$1" 2>/dev/null); do ruvector_proc_tree "$c"; done
}

# A detached reader can keep the watcher's temporary files out of the
# directory it is observing without changing TMPDIR for child commands.
_RUVECTOR_WATCH_DIR=''

# run_budgeted <seconds> <cmd...> — run for at most <seconds>: under
# TIMEOUT_CMD when available, otherwise (stock macOS) with a background
# watcher that sends TERM to the command's whole process tree (a function or
# $(...) runs its programs as grandchildren), then KILL 0.2s later to every
# process it found. The watcher's stdio goes to /dev/null so the caller's
# $(...) is not held open by it.
run_budgeted() {
  local cap="$1" pid watcher rc=0
  shift
  # A TIMEOUT_CMD this process never probed came from the environment (a
  # stale path, BusyBox timeout): probe it first, or every call would fail.
  if [ -n "${TIMEOUT_CMD:-}" ] && [ -z "${_RUVECTOR_TIMEOUT_PROBED:-}" ]; then
    ruvector_probe_timeout || true
  fi
  if [ -n "${TIMEOUT_CMD:-}" ]; then
    "$TIMEOUT_CMD" --kill-after=0.1 "$cap" "$@"
    return
  fi
  # <&0: a background job would otherwise read /dev/null, not the
  # caller's stdin.
  "$@" <&0 &
  pid=$!
  # The watcher marks when it fires (in a private mktemp dir), so the caller
  # knows to let it finish escalating even when the timed command exited 0
  # after handling TERM while a descendant ignored it.
  local flag
  flag=$(mktemp -d "${_RUVECTOR_WATCH_DIR:-${TMPDIR:-/tmp}}/rvwatch.XXXXXX" 2>/dev/null) || flag=""
  ( # The sleep can outlive this watcher. Drop SessionStart's lock first
    # so a fast recall can publish as soon as the launcher releases it.
    exec 7<&-
    sleep "$cap"; [ -n "$flag" ] && : > "$flag/fired"; tree=$(ruvector_proc_tree "$pid")
    # shellcheck disable=SC2086
    kill -TERM $tree 2>/dev/null
    # The grace ends as soon as the whole tree is gone (zombies count as
    # gone), so a command that exits on TERM costs no extra hook time;
    # only a TERM-ignoring process waits out the 0.2s before KILL.
    for _ in 1 2 3 4; do
      alive=""
      for p in $tree; do
        kill -0 "$p" 2>/dev/null || continue
        case "$(ps -o stat= -p "$p" 2>/dev/null | tr -d ' ')" in Z*|'') ;; *) alive=1; break ;; esac
      done
      [ -n "$alive" ] || exit 0
      sleep 0.05
    done
    # shellcheck disable=SC2086
    kill -KILL $tree $(ruvector_proc_tree "$pid") 2>/dev/null ) \
    </dev/null >/dev/null 2>&1 &
  watcher=$!
  wait "$pid" 2>/dev/null || rc=$?
  # Killed by the watcher (a signal status): let it finish escalating to
  # KILL on the tree it captured (at most 0.2s, and only while some of it
  # ignores TERM), so no TERM-ignoring child outlives this call.
  if { [ "$rc" -gt 128 ] || { [ -n "$flag" ] && [ -e "$flag/fired" ]; }; } \
     && kill -0 "$watcher" 2>/dev/null; then
    wait "$watcher" 2>/dev/null
  else
    kill "$watcher" 2>/dev/null
  fi
  # Timed out even if the command then exited 0 (it handled TERM): report
  # it as GNU timeout does, so a caller never takes cut-off output as a
  # success.
  [ -n "$flag" ] && [ -e "$flag/fired" ] && rc=124
  [ -n "$flag" ] && rm -rf -- "$flag" 2>/dev/null
  return "$rc"
}

RUVECTOR_RECALL_KEY_BUDGET=0.2

# Read-only hook probes. A process in a stalled filesystem call
# can outlive TERM and KILL. Bound the wait for its exit independently,
# keeping partial output and the hook's response on separate descriptors.
# Bash 3.2 accepts whole seconds for read -t. The normal probe budget and
# tree cleanup still run inside this one-second fallback. Silence errors
# here, not by redirecting the caller. Bash saves temporary redirections
# on other descriptors that a stuck subshell can keep open.
ruvector_read_probe() {
  local reply data rc
  # Send one complete response (status line and NUL-terminated text).
  # A sentinel preserves trailing newlines in a link name.
  IFS= read -r -d '' -t 1 reply < <(
    exec 2>/dev/null
    if data=$(run_budgeted "$@" && printf .); then
      printf '0\n%s\0' "${data%.}"
    else
      printf '%s\n\0' "$?"
    fi
  ) || return 124
  rc=${reply%%$'\n'*}
  [ "$rc" = 0 ] || return "$rc"
  printf '%s' "${reply#*$'\n'}"
}

# ruvector_recall_stat birth <store> | change <store> <parent> [worktree-link ancestor...]
# Birth records retain the v2 key format. For a single refresh, compare
# device-inode:ctime,mtime instead. Without -L the link describes itself.
ruvector_recall_stat() {
  local gnu bsd records stamp pattern line count=0 kind=${1:-}
  case "${1:-}:$#" in
    birth:2) gnu=%d-%i-%w bsd=%d-%i-%.9FB ;;
    change:*) [ "$#" -ge 3 ] || return 1
      gnu=%d-%i:%z,%y bsd=%d-%i:%.9Fc,%.9Fm ;;
    *) return 1 ;;
  esac
  shift
  # GNU and uutils stat both retain nanoseconds in %w. On Ubuntu 26.04
  # uutils rounds %.9W to seconds. An unavailable birth time prints "-".
  # Give the watcher the utility's PID directly. Without pgrep, timing a
  # shell function around these calls would leave a stalled child running.
  if records=$(LC_ALL=C TZ=UTC ruvector_read_probe "$RUVECTOR_RECALL_KEY_BUDGET" stat -c "$gnu" -- "$@"); then
    stamp='[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])'
    stamp+=' ([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]\.[0-9]{9} \+0000'
  else
    case $? in 124|137|143) return 1 ;; esac
    records=$(LC_ALL=C ruvector_read_probe "$RUVECTOR_RECALL_KEY_BUDGET" stat -f "$bsd" "$@") || return 1
    # A zero birth time cannot identify the store. Change and modification
    # times can legitimately be at or before the Unix epoch.
    stamp='-?[0-9]+\.[0-9]{9}'
    if [ "$kind" = birth ]; then stamp='[1-9][0-9]*\.[0-9]{9}'; fi
  fi
  if [ "$kind" = birth ]; then
    pattern="^[0-9]+-[0-9]+-${stamp}$"
  else
    pattern="^[0-9]+-[0-9]+:${stamp},${stamp}$"
  fi
  while IFS= read -r line; do
    [[ "$line" =~ $pattern ]] || return 1
    count=$((count + 1))
  done <<< "$records"
  [ "$count" -eq "$#" ] || return 1
  printf '%s' "$records"
}

# A second alias can change without touching the outer link or the
# physical store. For a refresh, require the link itself to point directly
# at the store. A validated cache read only needs the physical destination.
_ruvector_recall_path() {
  [ ! -L "$1" ] || return 1
  if [ "$3" = direct ] && [ -L "$2" ]; then exec readlink -- "$2"; fi
  CDPATH='' cd -P -- "$2" && pwd -P
}

# ruvector_recall_path_matches <physical-store-dir> <entry> physical|direct
# Use the portable watcher for a shell function. The job uses only builtins
# or replaces itself with readlink, so it works without pgrep. Preserve
# trailing newlines in a link name across command substitution.
ruvector_recall_path_matches() {
  local path
  path=$(TIMEOUT_CMD='' ruvector_read_probe "$RUVECTOR_RECALL_KEY_BUDGET" _ruvector_recall_path "$@" && printf .) || return 1
  [ "$path" = "$1"$'\n.' ]
}

# ruvector_recall_key <physical-store-dir> [project-store-entry]
# Recreating a directory can reuse its inode. Its birth time survives
# ordinary store writes, so use it for the persistent key.
ruvector_recall_key() {
  local identity path_sum
  ruvector_recall_path_matches "$1" "${2:-$1}" physical || return 1
  identity=$(ruvector_recall_stat birth "$1") || return 1
  identity=${identity//[ :+]/-}
  # cksum reports a 32-bit CRC and the input byte count. Use the C locale
  # so Bash counts bytes even when the physical path contains UTF-8.
  local LC_ALL=C
  path_sum=$(printf '%s' "$1" | ruvector_read_probe "$RUVECTOR_RECALL_KEY_BUDGET" cksum) || return 1
  [[ "$path_sum" =~ ^(0|[1-9][0-9]{0,9})[[:blank:]]+${#1}$ ]] || return 1
  [ "${BASH_REMATCH[1]}" -le 4294967295 ] || return 1
  printf 'v2-%s-%s' "$identity" "${BASH_REMATCH[1]}"
}
