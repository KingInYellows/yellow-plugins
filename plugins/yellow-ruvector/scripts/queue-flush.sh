#!/usr/bin/env bash
# queue-flush.sh — the file side of flushing .ruvector/pending-updates.jsonl.
#
#   queue-flush.sh check                     print the digest and the counts; change nothing
#   queue-flush.sh start <digest>            take the flush lock and print the entries file
#   queue-flush.sh finish <digest> [--done <lines>] [<line>...]
#                                            clear what was flushed; keep the entries on these
#                                            lines of the entries file, which failed
#   queue-flush.sh cancel <digest>           drop the lock, leave the queue alone
#
# With --done, finish clears only the entries it names (1-40,42 or none). It keeps every
# entry named neither there nor as failed, and does not count that as a failed attempt.
# Without --done, an entry not named as failed counts as flushed, also when it was never tried.
#
# The counts, the digest and the entries come from one copy of the queue. No hook of
# this plugin writes the queue any more, but an older version may append to it without
# taking the lock. So finish moves the queue aside first, and puts back every line that
# was added after the copy was made. An append that is still being written while finish
# deletes the moved file can be lost, because such a writer knows no lock.
# Run as a program, never sourced.
set -uo pipefail

LOCK=.ruvector/pending-updates.lock
QUEUE=.ruvector/pending-updates.jsonl
MAX_ATTEMPTS=3

die() {
  printf '[queue-flush] ERROR: %s\n' "$1" >&2
  exit "${2:-1}"
}

# Before the cd: $0 can be relative.
lib=$(CDPATH= cd -- "$(dirname -- "$0")/../hooks/scripts/lib" && pwd) || die 'cannot find the plugin directory'
cd "$(git rev-parse --show-toplevel 2>/dev/null || pwd)" || die 'cannot enter the project'
command -v jq >/dev/null 2>&1 || die 'jq is required'
# In a linked worktree, .ruvector is a link to the store of the main checkout. Work
# there, so that all worktrees share one lock.
if [ -L .ruvector ]; then
  # shellcheck source=../hooks/scripts/lib/resolve.sh
  . "$lib/resolve.sh"
  main=$(ruvector_main_worktree "$PWD") && [ -n "$main" ] && [ "$main" != "$PWD" ] && [ .ruvector -ef "$main/.ruvector" ] \
    || die '.ruvector is a symbolic link, and not to the store of the main checkout'
  cd "$main" || die 'cannot enter the main checkout'
fi
# A cloned repository can ship these names as symlinks.
for p in .ruvector "$QUEUE" "$LOCK"; do
  [ ! -L "$p" ] || die "$p is a symbolic link"
done

# A finish that stopped halfway left the queue in the lock folder. That copy may be the
# only one, so nothing may replace or delete it.
no_saved_queue() {
  [ ! -e "$LOCK/moved.jsonl" ] || die "an earlier finish stopped halfway. The queue as it was is in $LOCK/moved.jsonl. The user has to restore it by hand before that folder is deleted."
}

digest_of() {
  local out
  if command -v sha256sum >/dev/null 2>&1; then out=$(sha256sum <"$1"); else out=$(shasum -a 256 <"$1"); fi || return 1
  printf '%s\n' "${out%% *}"
}

# Sort the lines of a copy of the queue: malformed ones, ones with an unusable path,
# and the entries to process, with only the latest one of each file.
sort_entries() {
  jq -Rn '
    def usable: type == "string" and . != "" and (test("[\\n\\r~]|^/|\\.\\.") | not);
    [inputs | select(test("[^[:space:]]")) | try fromjson catch null] as $all
    | [$all[] | select(type == "object")] as $objects
    | [$objects[] | select((.type != "file_change" and .file_path == null) or (.file_path | usable))] as $valid
    | ($valid | to_entries | map(select(.value.file_path != null)) | group_by(.value.file_path) | map(last.key)) as $latest
    | { skipped: (($all | length) - ($objects | length)), invalid: (($objects | length) - ($valid | length)),
        valid: ($valid | length), files: ($latest | length),
        entries: [$valid | to_entries[] | select(.value.file_path == null or (.key | IN($latest[]))) | .value] }' "$1"
}

counts() {
  jq -r '"entries: \(.valid) valid (\(.files) files), \(.skipped) skipped, \(.invalid) invalid"' <<<"$1"
}

check() {
  local copy sorted digest
  no_saved_queue
  [ -s "$QUEUE" ] || { printf 'queue: empty\n'; return; }
  copy=$(mktemp "${TMPDIR:-/tmp}/queue-flush.XXXXXX") || die 'cannot create a temporary file'
  # shellcheck disable=SC2064
  trap "rm -f -- '$copy'" EXIT
  cat -- "$QUEUE" >|"$copy" && digest=$(digest_of "$copy") && sorted=$(sort_entries "$copy") || die 'cannot read the queue'
  printf 'digest: %s\n' "$digest"
  counts "$sorted"
}

start() {
  local sorted
  no_saved_queue
  [ -s "$QUEUE" ] || { printf 'queue: empty\n'; return; }
  mkdir -- "$LOCK" 2>/dev/null \
    || die "another flush is running, or one stopped halfway ($LOCK exists). The queue is unchanged. If no flush is running, the user can delete that folder." 4
  # From here on, leave no lock behind on a failure.
  if ! { cat -- "$QUEUE" >"$LOCK/copy.jsonl" && [ "$(digest_of "$LOCK/copy.jsonl")" = "$1" ]; }; then
    rm -rf -- "$LOCK"
    die 'the queue changed since the user was asked. It is unchanged by this flush.' 3
  fi
  if ! { sorted=$(sort_entries "$LOCK/copy.jsonl") && jq -c '.entries[]' <<<"$sorted" >"$LOCK/entries.jsonl" \
    && printf '%s\n' "$1" >"$LOCK/digest"; }; then
    rm -rf -- "$LOCK"
    die 'cannot read the queue'
  fi
  counts "$sorted"
  printf 'to-process: %s\nfile: %s\n' "$(jq -r '.entries | length' <<<"$sorted")" "$PWD/$LOCK/entries.jsonl"
}

# Stop unless this lock belongs to the flush with this digest.
own_lock() {
  [ -f "$LOCK/digest" ] && [ "$(cat -- "$LOCK/digest")" = "$1" ] || die 'no flush with this digest is running. Nothing was changed.'
  no_saved_queue
}

# Put the queue that was moved aside back, and keep any line that was added since.
put_back() {
  if ! ln -- "$LOCK/moved.jsonl" "$QUEUE" 2>/dev/null; then
    cat -- "$LOCK/moved.jsonl" >>"$QUEUE" || die "the queue could not be put back. Its content is in $LOCK/moved.jsonl."
  fi
  rm -rf -- "$LOCK"
}

finish() {
  local digest="$1" lines='' line total size
  shift
  own_lock "$digest"
  total=$(($(wc -l <"$LOCK/entries.jsonl")))
  if [ "${1:-}" = --done ]; then
    lines="${2:-}"
    [[ "$lines" =~ ^(none|[1-9][0-9]{0,6}(-[1-9][0-9]{0,6})?(,[1-9][0-9]{0,6}(-[1-9][0-9]{0,6})?)*)$ ]] \
      || die '--done needs line numbers such as 1-40,42, or none. Nothing was changed. Run finish again.'
    shift 2
  fi
  for line in "$@"; do
    [[ "$line" =~ ^[1-9][0-9]{0,6}$ ]] && [ "$line" -le "$total" ] || die "there is no entry on line $line. Nothing was changed. Run finish again."
  done
  # Ranges are [first, last] pairs. They are checked, not expanded.
  jq -en --arg lines "$lines" --argjson total "$total" '
    [$lines | select(. != "" and . != "none") | split(",")[] | split("-") | map(tonumber) | [first, last]] as $done
    | ($done | all(.[0] <= .[1] and .[1] <= $total))
      and ($ARGS.positional | map(tonumber) | all(. as $n | $done | all($n < .[0] or $n > .[1])))' --args "$@" >/dev/null \
    || die '--done names a line that does not exist or that is also named as failed. Nothing was changed. Run finish again.'
  # A failed entry is kept through its first failures and dropped on the one after. An
  # untried one is kept as it is.
  if ! { jq -cs --argjson max "$MAX_ATTEMPTS" --arg lines "$lines" '
    ($ARGS.positional | map(tonumber)) as $failed
    | [$lines | select(. != "" and . != "none") | split(",")[] | split("-") | map(tonumber) | [first, last]] as $done
    | [to_entries[] | (.key + 1) as $n
       | if $n | IN($failed[]) then
           .value.flush_attempts = ((.value.flush_attempts | if type == "number" then . else 0 end) + 1)
           | {line: $n, entry: .value, state: (if .value.flush_attempts <= $max then "failed" else "dropped" end)}
         elif $lines == "" or ($done | any($n >= .[0] and $n <= .[1])) then {line: $n, state: "flushed"}
         else {line: $n, entry: .value, state: "untried"} end]' \
    "$LOCK/entries.jsonl" --args "$@" >|"$LOCK/result.json" \
    && jq -c '.[] | select(.state == "failed" or .state == "untried").entry' "$LOCK/result.json" >|"$LOCK/keep.jsonl"; }; then
    die 'cannot sort the entries. The queue is unchanged.'
  fi

  mv -- "$QUEUE" "$LOCK/moved.jsonl" 2>/dev/null || die "the queue file is gone. Nothing was changed. Use cancel to drop the lock."
  size=$(($(wc -c <"$LOCK/copy.jsonl")))
  if ! head -c "$size" "$LOCK/moved.jsonl" | cmp -s - "$LOCK/copy.jsonl"; then
    put_back
    die 'the queue was rewritten during the flush, so it was left alone. The flushed entries may still be in it.' 3
  fi
  tail -c "+$((size + 1))" "$LOCK/moved.jsonl" >|"$LOCK/added.jsonl" \
    && cat -- "$LOCK/keep.jsonl" "$LOCK/added.jsonl" >>"$QUEUE" \
    || die "the queue could not be written completely. Its content is in $LOCK/moved.jsonl."
  jq -r --arg lines "$lines" '
    def count($state): map(select(.state == $state)) | length;
    (map(select(.state == "dropped").line | tostring) | join(" ")) as $dropped
    | "flushed: \(count("flushed"))", "retained: \(count("failed"))",
      (if $lines == "" then empty else "untried: \(count("untried"))" end),
      "dropped: \(if $dropped == "" then "none" else "lines \($dropped)" end)"' "$LOCK/result.json"
  printf 'added-meanwhile: %s\n' "$(grep -c . "$LOCK/added.jsonl")"
  rm -rf -- "$LOCK"
}

[ $# -lt 2 ] || [[ "$2" =~ ^[0-9a-f]{64}$ ]] || die 'invalid digest'
case "${1:-}:$#" in
  check:1) check ;;
  start:2) start "$2" ;;
  finish:1 | finish:0) die 'finish needs the digest' ;;
  finish:*) shift && finish "$@" ;;
  cancel:2) own_lock "$2" && rm -rf -- "$LOCK" && printf 'cancelled: the queue is unchanged\n' ;;
  *) die 'usage: queue-flush.sh check | start <digest> | finish <digest> [--done <lines>] [<line>...] | cancel <digest>' ;;
esac
