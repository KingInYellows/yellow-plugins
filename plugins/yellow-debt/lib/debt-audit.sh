#!/usr/bin/env bash
# What /debt:audit may replace: the pending todos the user was asked about, and
# only in categories whose scanner finished.
#
#   debt-audit.sh pending <category>...
#       print the digest, count and names of the pending todos of the categories
#   debt-audit.sh finish <approved-digest|none> [<scanner>...]
#       after the scan: sort the scanners of this run (.debt/scanners-to-run.txt),
#       given the ones that the host reported as completed, and narrow the
#       approval to the categories that have new results
#
# Reads only. Run as a program, never sourced.
set -uo pipefail

die() {
  printf '[debt-audit] ERROR: %s\n' "$1" >&2
  exit 1
}

# The host fills in ${CLAUDE_PLUGIN_ROOT} in a command's text but may not export it.
CLAUDE_PLUGIN_ROOT=$(cd "$(dirname "$0")/.." && pwd) || die 'cannot find the plugin directory'
export CLAUDE_PLUGIN_ROOT
# shellcheck source=./validate.sh
. "$CLAUDE_PLUGIN_ROOT/lib/validate.sh" || die 'cannot load lib/validate.sh'
root=$(git rev-parse --show-toplevel 2>/dev/null) || die 'not in a git repository'
cd "$root" || die 'cannot enter the repository root'

# One listing serves the digest, the count and the names, so the user is asked
# about exactly the todos that the digest covers.
pending() {
  local list digest name
  for name in "$@"; do
    [ "$name" = none ] || validate_category "$name" || die 'invalid category'
  done
  list=$(debt_pending_todos "$@") || exit 1
  digest=$(_debt_todo_list_digest "$list") || die 'cannot read the pending todos'
  printf 'pending: %s\n' "${digest:-none}"
  [ -n "$list" ] || return 0
  printf 'count: %s\n%s\n' "$(grep -c . <<<"$list")" "$list"
}

# Print success or partial when the file is a finished v2.0 scan, or the reason
# why it is not.
output_status() {
  local file=".debt/scanner-output/$1-scanner.json"
  [ -f "$file" ] && [ ! -L "$file" ] || { printf 'no output file'; return; }
  jq -rs '
    def text: type == "string" and . != "";
    def oneof($values): type == "string" and (ascii_downcase | IN($values[]));
    def range: type == "string" and test("^[1-9][0-9]{0,8}(-[1-9][0-9]{0,8})?$")
      and (split("-") | map(tonumber) | .[0] <= .[-1]);
    # The first field that breaks the contract, or nothing. The synthesizer drops a
    # finding without a valid confidence, so accepting one here would lose it.
    # An absent failure_scenario reads as null, which is valid.
    def misfit:
      if type != "object" then "not an object"
      elif .finding | text | not then "finding"
      elif .category | IN("ai-pattern", "complexity", "duplication", "architecture", "security-debt") | not then "category"
      elif .severity | oneof(["critical", "high", "medium", "low"]) | not then "severity"
      elif .effort | oneof(["quick", "small", "medium", "large"]) | not then "effort"
      elif .confidence | type == "number" and . >= 0 and . <= 1 | not then "confidence"
      elif (.file | type) != "object" or (.file.path | text | not) then "file.path"
      elif .file.lines | range | not then "file.lines"
      elif .fix | text | not then "fix"
      elif .failure_scenario | . == null or type == "string" | not then "failure_scenario"
      else empty end;
    if length != 1 or (.[0] | type) != "object" then "the output is not one JSON object"
    else .[0]
      | if .schema_version != "2.0" then "the output is not schema_version 2.0"
        elif .status == "error" then "the scanner reported an error"
        elif .status != "success" and .status != "partial" then "the output has no valid status"
        elif (.findings | type) != "array" then "the output has no findings list"
        else .status as $status
          | [.findings[] | misfit][0]
          | if . then "a finding does not fit the v2.0 schema: \(.)" else $status end
        end
    end' "$file" 2>/dev/null || printf 'the output is not valid JSON'
}

finish() {
  local approved="$1" name state total=0 failed=0 now narrowed result=complete
  local -a run=() replace=()
  shift
  [[ "$approved" =~ ^([0-9a-f]{16}|none)$ ]] || die 'invalid digest'
  debt_refuse_symlinks .debt .debt/scanner-output .debt/scanners-to-run.txt || exit 1
  while IFS= read -r name; do
    validate_category "$name" || die '.debt/scanners-to-run.txt names an unknown scanner'
    run+=("$name")
  done <.debt/scanners-to-run.txt || die 'cannot read .debt/scanners-to-run.txt'
  total=${#run[@]}
  [ "$total" -gt 0 ] || die 'no scanner was started'
  for name in "$@"; do
    case " ${run[*]} " in *" $name "*) ;; *) die 'a scanner that is not part of this run was named' ;; esac
  done

  for name in "${run[@]}"; do
    case " $* " in
      *" $name "*) state=$(output_status "$name") ;;
      *) state='it did not complete' ;;
    esac
    case "$state" in
      success) replace+=("$name") ;;
      partial) result=partial ;;
      *)
        result=partial
        failed=$((failed + 1))
        printf 'failed: %s (%s)\n' "$name" "$state"
        continue
        ;;
    esac
    printf '%s: .debt/scanner-output/%s-scanner.json\n' "$state" "$name"
  done
  if [ $((failed * 2)) -gt "$total" ]; then
    printf 'result: abort\n'
    return
  fi
  [ "${#replace[@]}" -gt 0 ] || replace=(none)
  printf 'result: %s\nreplace-categories: %s\n' "$result" "${replace[*]}"
  # The user approved the whole set. A part of it is approved only while the whole
  # is still the same, so hash the part first and check the whole after it.
  narrowed=$(debt_pending_digest "${replace[@]}") || exit 1
  now=$(debt_pending_digest "${run[@]}" 2>/dev/null) || exit 1
  if [ "${now:-none}" = "$approved" ]; then
    printf 'approved-pending: %s\n' "${narrowed:-none}"
  else
    printf 'approval: changed\n'
  fi
}

case "${1:-}" in
  pending) [ $# -ge 2 ] || die 'usage: debt-audit.sh pending <category>...'; shift && pending "$@" ;;
  finish) [ $# -ge 2 ] || die 'usage: debt-audit.sh finish <digest|none> [<scanner>...]'; shift && finish "$@" ;;
  *) die 'usage: debt-audit.sh pending <category>... | finish <digest|none> [<scanner>...]' ;;
esac
