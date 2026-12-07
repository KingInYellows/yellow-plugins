#!/usr/bin/env bash
# Execute a yellow-research context7 cache helper without failing when
# yellow-research is absent or installed in a versioned plugin cache directory
# (<marketplace>/yellow-research/<version>/scripts/...). Always exits 0.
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

_active_research_version() {
  local cache="$1" file real mkt cwd tab ver
  file="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/plugins/installed_plugins.json"
  [ -f "$file" ] && command -v jq >/dev/null 2>&1 || return 1
  real=$(cd -P -- "$cache" 2>/dev/null && pwd -P) || return 1
  cwd=$(pwd -P) || return 1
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
      [ "${dir%/*}" = "$real" ] && {
        printf '%s' "${dir##*/}"
        break
      }
    done)
  [ -n "$ver" ] || return 1
  printf '%s' "$ver"
}

_resolve_research_helper() {
  local sibling cache ver dir name
  sibling="$ROOT/../yellow-research/scripts/$HELPER"
  if [ -f "$sibling" ]; then
    printf '%s' "$sibling"
    return 0
  fi
  cache="$ROOT/../../yellow-research"
  if [ -d "$cache" ]; then
    if ver=$(_active_research_version "$cache") && [ -f "$cache/$ver/scripts/$HELPER" ]; then
      printf '%s' "$cache/$ver/scripts/$HELPER"
      return 0
    fi
    ver=$(for dir in "$cache"/*/; do
      [ -d "$dir" ] || continue
      name="${dir%/}"
      name="${name##*/}"
      [[ "$name" =~ ^[0-9]+(\.[0-9]+)*$ ]] && [ -f "$dir/scripts/$HELPER" ] && printf '%s\n' "$name"
    done | sort -t. -k1,1n -k2,2n -k3,3n | tail -n 1)
    if [ -n "$ver" ] && [ -f "$cache/$ver/scripts/$HELPER" ]; then
      printf '%s' "$cache/$ver/scripts/$HELPER"
      return 0
    fi
  fi
  return 1
}

target=$(_resolve_research_helper) || exit 0
[ -f "$target" ] || exit 0
exec bash "$target" "$@" 2>/dev/null || exit 0
