#!/usr/bin/env bash
# Execute a yellow-research context7 cache helper without failing when
# yellow-research is absent, inactive for the current workspace, or installed
# in a versioned plugin cache directory. Always exits 0.
set -uo pipefail

[ "$#" -ge 1 ] || exit 0
HELPER="$1"
shift

case "$HELPER" in
  lc-cache-lookup | lc-cache-lookup-docs | lc-cache-write) ;;
  *) exit 0 ;;
esac

ROOT="${CLAUDE_PLUGIN_ROOT:-}"
if [ -z "$ROOT" ]; then
  ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)" || exit 0
fi
ROOT="${ROOT%/}"

RESOLVED_MKT=""
ENABLED_INSTALL=""
TARGET=""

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

# Bound each `claude plugin list` call above: a stuck CLI must be a cache miss,
# not a stuck agent. A CLI shim's child, even one that ignores SIGTERM, would
# hold the captured output open, so perl sends SIGKILL to the whole process
# group. timeout(1) is only the fallback without perl: stock macOS lacks it, and
# the uutils one (Ubuntu 26.04) kills only its direct child.
# RESEARCH_HELPER_LIST_TIMEOUT overrides the 10 s limit with 1 to 9999 whole
# seconds. Zero, a fraction or an overflow would turn the limit off, so
# any other value keeps the default.
_LIST_LIMIT="${RESEARCH_HELPER_LIST_TIMEOUT:-}"
[[ "$_LIST_LIMIT" =~ ^[1-9][0-9]{0,3}$ ]] || _LIST_LIMIT=10
_TIMEOUT=$(command -v timeout || command -v gtimeout || true)
claude() {
  if command -v perl >/dev/null 2>&1; then
    perl -e '
      my $limit = shift;
      my $pid = fork;
      exit 125 unless defined $pid;
      if (!$pid) { setpgrp; exec { $ARGV[0] } @ARGV; exit 127 }
      $SIG{ALRM} = sub { kill "KILL", -$pid; exit 124 };
      alarm $limit;
      waitpid $pid, 0;
      exit($? & 127 ? 1 : $? >> 8);
    ' "$_LIST_LIMIT" claude "$@"
  elif [ -n "$_TIMEOUT" ]; then
    "$_TIMEOUT" -s KILL "$_LIST_LIMIT" claude "$@"
  else
    return 127
  fi
}

# Installation records outlive workspace disables. Require a positive answer
# for this exact plugin ID before consulting the registry or scanning versions.
# An explicit session directory can have its own settings and install scope.
# Without one, a Bash call's current subdirectory is not a session boundary.
PROJECT=$(cd -P -- "${CLAUDE_PROJECT_DIR:-.}" 2>/dev/null && pwd -P) || exit 0
# Only Git's explicit no-repository result permits a standalone session. Git
# words it differently when the search ends at a mount point.
# Other errors (including unsafe ownership) leave root settings unknown.
unset GIT_DIR GIT_WORK_TREE GIT_COMMON_DIR GIT_INDEX_FILE GIT_PREFIX GIT_CEILING_DIRECTORIES
if ! REPO_ROOT=$(LC_ALL=C git -C "$PROJECT" rev-parse --show-toplevel 2>&1); then
  case "$REPO_ROOT" in
    'fatal: not a git repository (or any of the parent directories): .git') ;;
    'fatal: not a git repository (or any parent up to mount point '*$'\nStopping at filesystem boundary (GIT_DISCOVERY_ACROSS_FILESYSTEM not set).') ;;
    *) exit 0 ;;
  esac
  REPO_ROOT="$PROJECT"
fi
[ -n "$REPO_ROOT" ] && [ -d "$REPO_ROOT" ] || exit 0
[ -n "${CLAUDE_PROJECT_DIR:-}" ] || PROJECT="$REPO_ROOT"

_research_enabled_at() {
  local plugins install rows
  plugins=$(plugin_list_json "$2" 2>/dev/null) || return 1
  # Ignore other workspaces. Unknown scopes or ambiguous paths cannot
  # establish which install is active. Fall back only if installPath is absent.
  rows=$(printf '%s' "$plugins" | jq -esr --arg id "yellow-research@$1" \
    --arg queried "$2" '
    select(length == 1) | .[0] | select(type == "array")
    | map(select(.id == $id))
    | select(all(.scope == "user" or .scope == "managed" or .scope == "session"
                 or .scope == "project" or .scope == "local"))
    | select(all((.scope != "project" and .scope != "local") or
                 (.projectPath | type == "string" and startswith("/") and
                   (test("[[:cntrl:]]|//|/\\.\\.?(/|$)|^/.+/$") | not))))
    | map(select((.scope != "project" and .scope != "local") or
                 .projectPath == $queried))
    | select(length > 0 and all(.enabled == true))
    | select(all((has("installPath") | not) or (.installPath | type == "string" and startswith("/"))))
    | select(all(has("installPath")) or all(has("installPath") | not))
    | @json
  ' 2>/dev/null) || return 1
  ENABLED_ROWS="$rows"
  install=$(printf '%s' "$rows" | jq -er '
    map(select(has("installPath")) | .installPath) | unique
    | select(length <= 1 and all(type == "string" and startswith("/")
                                 and (test("[[:cntrl:]]") | not)))
    | .[0] // ""
  ' 2>/dev/null) || return 1
  [ -n "$install" ] || { [ "$1" != inline ]; return; }
  install=$(cd -P -- "$install" 2>/dev/null && pwd -P) || return 1
  ENABLED_INSTALL="$install"
}

_research_enabled() {
  # Each CLI call folds in only the settings under its own working directory.
  _research_enabled_at "$1" "$REPO_ROOT" || return 1
  [ "$PROJECT" != "$REPO_ROOT" ] || return 0
  # Never borrow a path from one query to fill a pathless result in the other.
  local root_install="$ENABLED_INSTALL"
  ENABLED_INSTALL=""
  _research_enabled_at "$1" "$PROJECT" || return 1
  [ "$root_install" = "$ENABLED_INSTALL" ]
}

# Returns:
#   0 = active in-scope install found (prints version)
#   2 = readable valid registry with jq available, no in-scope entry (fail closed)
#   1 = registry missing/unreadable (allow semver scan fallback)
_active_research_version() {
  local cache="$1" file real mkt tab ver rc
  file="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/plugins/installed_plugins.json"
  [ -f "$file" ] && command -v jq >/dev/null 2>&1 || return 1
  jq empty "$file" >/dev/null 2>&1 || return 1
  real=$(cd -P -- "$cache" 2>/dev/null && pwd -P) || return 1
  mkt="${real%/*}"
  mkt="${mkt##*/}"
  tab=$(printf '\t')
  # @tsv escapes literal backslashes. Filter control characters before
  # joining so read -r and the tab-delimited ranking pass keep paths intact.
  ver=$(jq -r --argjson enabled "$ENABLED_ROWS" --arg key "yellow-research@$mkt" '
      (.plugins[$key] // empty) | if type == "array" then .[] else . end
        | select(type == "object" and (.installPath | type) == "string")
        | . as $row
        | select(any($enabled[]; .scope == $row.scope and
            (if .scope == "project" or .scope == "local" then .projectPath == $row.projectPath
             else $row.projectPath == null end)))
        | [ (if .scope == "local" then 2 elif .scope == "project" then 1 else 0 end),
            ("p" + (.projectPath | if type == "string" then . else "" end)),
            .installPath ] | map(tostring)
        | select(all(test("[[:cntrl:]]") | not)) | join("\t")' "$file" 2>/dev/null |
    while IFS="$tab" read -r sc pp dir; do
      pp="${pp#p}"
      if [ -z "$pp" ]; then
        printf '0\t%s\t%s\n' "$sc" "$dir"
      elif pp=$(cd -P -- "$pp" 2>/dev/null && pwd -P); then
        case "$PROJECT/" in "$pp"/*) printf '%s\t%s\t%s\n' "$((1 + ${#pp}))" "$sc" "$dir" ;; esac
      fi
    done | sort -s -t "$tab" -k1,1nr -k2,2nr |
    while IFS="$tab" read -r _rank _scope dir; do
      dir=$(cd -P -- "$dir" 2>/dev/null && pwd -P) || continue
      if [ "${dir%/*}" = "$real" ]; then
        printf '%s' "${dir##*/}"
        break
      fi
    done)
  rc=$?
  [ "$rc" -eq 0 ] || return 1
  [ -n "$ver" ] || return 2
  printf '%s' "$ver"
}

# Prints the helper's path inside one yellow-research install. Versions before
# the bin/ -> scripts/ move keep the helpers in bin/, and the two plugins
# update independently.
_helper_in() {
  local sub
  for sub in scripts bin; do
    if [ -f "$1/$sub/$HELPER" ]; then
      printf '%s' "$1/$sub/$HELPER"
      return 0
    fi
  done
  return 1
}

# Sets TARGET (helper path) and RESOLVED_MKT (marketplace) in this shell, so
# call it directly, never inside $(...).
_resolve_research_helper() {
  local sibling cache real mkt ver rc dir name
  if sibling=$(_helper_in "$ROOT/../yellow-research"); then
    RESOLVED_MKT=inline
    _research_enabled "$RESOLVED_MKT" || return 1
    [ "$ENABLED_INSTALL" -ef "$ROOT/../yellow-research" ] || return 1
    TARGET="$sibling"
    return 0
  fi
  cache="$ROOT/../../yellow-research"
  [ -d "$cache" ] || return 1
  real=$(cd -P -- "$cache" 2>/dev/null && pwd -P) || return 1
  mkt="${real%/*}"
  RESOLVED_MKT="${mkt##*/}"
  _research_enabled "$RESOLVED_MKT" || return 1
  if [ -n "$ENABLED_INSTALL" ]; then
    [ "${ENABLED_INSTALL%/*}" = "$real" ] || return 1
    TARGET=$(_helper_in "$ENABLED_INSTALL")
    return
  fi
  ver=$(_active_research_version "$cache")
  rc=$?
  if [ "$rc" -eq 0 ]; then
    TARGET=$(_helper_in "$cache/$ver")
    return
  fi
  [ "$rc" -eq 2 ] && return 1
  ver=$(for dir in "$cache"/*/; do
    [ -d "$dir" ] || continue
    name="${dir%/}"
    name="${name##*/}"
    [[ "$name" =~ ^[0-9]+(\.[0-9]+)*$ ]] && _helper_in "$dir" >/dev/null && printf '%s\n' "$name"
  done | sort -t. -k1,1n -k2,2n -k3,3n | tail -n 1)
  [ -n "$ver" ] || return 1
  TARGET=$(_helper_in "$cache/$ver")
}

_resolve_research_helper || exit 0
# Claude derives the data directory from the full plugin ID, including
# @inline for --plugin-dir. It may not exist before the first cache write.
safe_mkt="${RESOLVED_MKT//[^A-Za-z0-9_-]/-}"
export CLAUDE_PLUGIN_DATA="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/plugins/data/yellow-research-$safe_mkt"
# No exec: the wrapper promises exit 0 even when the helper fails.
bash "$TARGET" "$@" 2>/dev/null
exit 0
