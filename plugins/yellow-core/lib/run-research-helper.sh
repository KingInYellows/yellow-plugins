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
TARGET=""

# Returns:
#   0 = active in-scope install found (prints version)
#   2 = readable valid registry with jq available, no in-scope entry (fail closed)
#   1 = registry missing/unreadable or jq absent (allow semver scan fallback)
_active_research_version() {
  local cache="$1" file real mkt cwd tab ver rc
  file="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/plugins/installed_plugins.json"
  [ -f "$file" ] && command -v jq >/dev/null 2>&1 || return 1
  jq empty "$file" >/dev/null 2>&1 || return 1
  real=$(cd -P -- "$cache" 2>/dev/null && pwd -P) || return 1
  # Scope is matched against the session project Claude loaded, not the
  # current directory, which a Bash call may have moved elsewhere.
  cwd=$(cd -P -- "${CLAUDE_PROJECT_DIR:-.}" 2>/dev/null && pwd -P) || return 1
  mkt="${real%/*}"
  mkt="${mkt##*/}"
  tab=$(printf '\t')
  ver=$(jq -r --arg key "yellow-research@$mkt" '
      (.plugins[$key] // empty) | if type == "array" then .[] else . end
        | select(type == "object" and (.installPath | type) == "string")
        | [ (if .scope == "local" then 2 elif .scope == "project" then 1 else 0 end),
            ("p" + (.projectPath | if type == "string" then . else "" end)),
            .installPath ] | @tsv' "$file" 2>/dev/null |
    while IFS="$tab" read -r sc pp dir; do
      pp="${pp#p}"
      if [ -z "$pp" ]; then
        printf '0\t%s\t%s\n' "$sc" "$dir"
      elif pp=$(cd -P -- "$pp" 2>/dev/null && pwd -P); then
        case "$cwd/" in "$pp"/*) printf '%s\t%s\t%s\n' "$((1 + ${#pp}))" "$sc" "$dir" ;; esac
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

# Sets TARGET (helper path) and RESOLVED_MKT (marketplace) in this shell, so
# call it directly, never inside $(...).
_resolve_research_helper() {
  local sibling cache real mkt ver rc dir name
  sibling="$ROOT/../yellow-research/scripts/$HELPER"
  if [ -f "$sibling" ]; then
    TARGET="$sibling"
    return 0
  fi
  cache="$ROOT/../../yellow-research"
  [ -d "$cache" ] || return 1
  real=$(cd -P -- "$cache" 2>/dev/null && pwd -P) || return 1
  mkt="${real%/*}"
  RESOLVED_MKT="${mkt##*/}"
  ver=$(_active_research_version "$cache")
  rc=$?
  if [ "$rc" -eq 0 ]; then
    [ -f "$cache/$ver/scripts/$HELPER" ] || return 1
    TARGET="$cache/$ver/scripts/$HELPER"
    return 0
  fi
  [ "$rc" -eq 2 ] && return 1
  ver=$(for dir in "$cache"/*/; do
    [ -d "$dir" ] || continue
    name="${dir%/}"
    name="${name##*/}"
    [[ "$name" =~ ^[0-9]+(\.[0-9]+)*$ ]] && [ -f "$dir/scripts/$HELPER" ] && printf '%s\n' "$name"
  done | sort -t. -k1,1n -k2,2n -k3,3n | tail -n 1)
  if [ -n "$ver" ] && [ -f "$cache/$ver/scripts/$HELPER" ]; then
    TARGET="$cache/$ver/scripts/$HELPER"
    return 0
  fi
  return 1
}

_resolve_research_data_dir() {
  local cur="${CLAUDE_PLUGIN_DATA:-}" base data_root safe_mkt d
  if [ -n "$cur" ]; then
    base="${cur%/}"
    base="${base##*/}"
    case "$base" in
      yellow-research | yellow-research-*) printf '%s' "$cur"; return 0 ;;
    esac
  fi
  data_root="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/plugins/data"
  if [ -n "$RESOLVED_MKT" ]; then
    safe_mkt="${RESOLVED_MKT//[^A-Za-z0-9_-]/-}"
    if [ -d "$data_root/yellow-research-$safe_mkt" ]; then
      printf '%s' "$data_root/yellow-research-$safe_mkt"
    elif [ -d "$data_root/yellow-research" ]; then
      printf '%s' "$data_root/yellow-research"
    else
      printf '%s' "$data_root/yellow-research-$safe_mkt"
    fi
    return 0
  fi
  for d in "$data_root"/yellow-research*/; do
    [ -d "$d" ] && { printf '%s' "${d%/}"; return 0; }
  done
  printf '%s' "$data_root/yellow-research-yellow-plugins"
}

_resolve_research_helper || exit 0
target="$TARGET"
[ -f "$target" ] || exit 0
research_data=$(_resolve_research_data_dir)
if [ -n "$research_data" ]; then
  export CLAUDE_PLUGIN_DATA="$research_data"
fi
# No exec: the wrapper promises exit 0 even when the helper fails.
bash "$target" "$@" 2>/dev/null
exit 0
