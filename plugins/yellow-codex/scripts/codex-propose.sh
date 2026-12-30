#!/bin/bash
# codex-propose.sh — run Codex so that it can only answer or propose a change.
# Every yellow-codex surface that starts a model run goes through `run`.
#
# Usage:
#   codex-propose.sh run [--ephemeral] [--schema <file>] [--timeout <seconds>]
#                        [--dry-run] <output-file> <events-file> <prompt>
#   codex-propose.sh state
#   codex-propose.sh files <list-file>
#   codex-propose.sh file <list-file> <number> <id>
#
# `run` starts `codex exec` read-only, with no user or project config, MCP
# servers, apps, plugins, hooks or command rules. Codex's final message goes to
# <output-file>, both of its streams to <events-file>. Exits with Codex's
# status, or 78 (reason on stdout) when isolation cannot be shown, in which
# case <output-file> is empty. CODEX_MODEL picks the model. The time limit is
# 300 seconds unless --timeout sets it, and covers the isolation check and the
# model run together. --ephemeral saves no session, and --schema makes the
# answer JSON of that shape. --dry-run stops after the isolation check, before
# any model run.
#
# `state` prints one token for the checked-out commit plus every tracked and
# untracked, non-ignored file, with the bytes as they are on disk. A changed
# token means the target moved. On failure it prints a reason on stderr and exits 1.
#
# `files` prints `<number> <id>` for each line of <list-file>, which holds one
# path per line, relative to the top of the working tree. `file` prints `file
# unchanged` when line <number> still has that ID, else `file changed`. The
# paths come from Codex, so they stay in the file and out of shell commands, and
# a path that leads out of the working tree or into `.git` fails the whole list.
#
# Why these flags (observed on codex-cli 0.140.0 and 0.179.0):
#   -c 'mcp_servers={}'   merges into the configured table and removes nothing,
#                         so configured servers still start.
#   --ignore-user-config  drops config.toml, and with it the project trust that
#                         loads <repo>/.codex/config.toml.
#   --ignore-rules        an `allow` rule runs its command OUTSIDE the sandbox,
#                         even with -s read-only.
#   features.*=false      apps and plugins come from the account, and hooks
#                         from hooks.json, so ignoring config.toml is not enough.
#   shell_environment_policy  replaces the user's own policy, which goes with
#                         config.toml: commands get only basics such as PATH.
#                         0.140.0 skips the policy while shell_snapshot is on.
#   --skip-git-repo-check  the ignored config also held the trust that lets
#                         Codex start outside a Git repository.
# <repo>/.codex/config.toml needs no routing check: Codex itself ignores
# model_provider, the base URLs and profile there.
set -uo pipefail

readonly EXIT_NOT_ISOLATED=78

usage() {
  printf 'usage: codex-propose.sh run [--ephemeral] [--schema <file>] [--timeout <seconds>] [--dry-run] <output-file> <events-file> <prompt> | state | files <list-file> | file <list-file> <number> <id>\n' >&2
  exit 64
}

not_isolated() {
  printf '[yellow-codex] Codex was not used: %s\n' "$1"
  exit "$EXIT_NOT_ISOLATED"
}

# Print the settings worth keeping from the ignored config.toml as
# `keep<TAB>key="value"`, or `stop<TAB>key` for one that cannot be carried over.
# Only top-level keys count, so stop at the first table header. Print `unclear`
# when a string or bracket is still open at the end of the file.
inherited_settings() {
  # gawk skips a directory and reports success; mawk fails.
  [ ! -d "$1" ] || return 1
  LC_ALL=C awk '
    # Follow strings, comments and brackets, so that a value spread over several
    # lines is not read as settings. `quote` is the open delimiter, if any.
    function scan(line,    i, c) {
      for (i = 1; i <= length(line); i++) {
        c = substr(line, i, 1)
        if (quote != "") {
          if (c == "\\" && quote ~ /"/) i++
          else if (substr(line, i, length(quote)) == quote) {
            i += length(quote) - 1
            # A multi-line string may end in one or two quotes of its own.
            if (length(quote) == 3)
              while (substr(line, i + 1, 1) == c) i++
            quote = ""
          }
        } else if (c == "#") return
        else if (c == "\"" || c == "\047") {
          quote = (substr(line, i, 3) == c c c) ? c c c : c
          i += length(quote) - 1
        }
        else if (c == "[" || c == "{") depth++
        else if (c == "]" || c == "}") depth--
      }
      if (length(quote) == 1) quote = ""
    }
    {
      if (NR == 1) sub(/^\357\273\277/, "")
      sub(/\r$/, "")
      continued = (quote != "" || depth > 0)
      if (!continued && /^[ \t]*\[/) exit
      scan($0)
      if (continued) next
    }
    # A quoted key can spell any name with escapes.
    /^[ \t]*"[^"]*\\/ { print "unclear"; exit }
    match($0, /^[ \t]*["\047]?[A-Za-z_]+["\047]?[ \t]*=/) {
      key = substr($0, RSTART, RLENGTH)
      value = substr($0, RSTART + RLENGTH)
      gsub(/[ \t"\047=]/, "", key)
      sub(/^[ \t]+/, "", value)
      if (key ~ /^(profile|openai_base_url|chatgpt_base_url|oss_provider)$/) {
        print "stop\t" key
      } else if (key == "model_provider") {
        if (value !~ /^["\047]openai["\047][ \t]*(#.*)?$/) print "stop\t" key
      } else if (key ~ /^(model|model_reasoning_effort|cli_auth_credentials_store|forced_login_method|forced_chatgpt_workspace_id)$/) {
        if (match(value, /^("[A-Za-z0-9._:\/-]+"|\047[A-Za-z0-9._:\/-]+\047)/) &&
            substr(value, RLENGTH + 1) ~ /^[ \t]*(#.*)?$/)
          print "keep\t" key "=\"" substr(value, 2, RLENGTH - 2) "\""
        else
          print "stop\t" key
      } else if (key == "web_search") {
        # Only the off switch. A value this cannot read counts as off.
        if (value !~ /^["\047](live|indexed|cached)["\047][ \t]*(#.*)?$/) print "keep\tweb_search=\"disabled\""
      }
    }
    END { if (quote != "" || depth != 0) print "unclear" }
  ' "$1"
}

run() {
  local limit=300 started=$SECONDS left dry_run=''
  local -a options=()
  while [ "$#" -gt 3 ]; do
    case $1 in
      --ephemeral) options+=(--ephemeral) && shift ;;
      --schema) options+=(--output-schema "$2") && shift 2 ;;
      --timeout) limit=$2 && shift 2 ;;
      --dry-run) dry_run=1 && shift ;;
      *) usage ;;
    esac
  done
  # A limit of 0 would switch `timeout` off.
  [[ $# -eq 3 && $limit =~ ^[1-9][0-9]*$ ]] || usage
  local output_file=$1 events_file=$2 prompt=$3
  local config="${CODEX_HOME:-$HOME/.codex}/config.toml"
  local empty_home servers settings='' action setting status=0
  local system_config=/etc/codex/config.toml system_settings web_search=cached
  local -a args=(-c features.apps=false -c features.plugins=false
    -c features.remote_plugin=false -c features.hooks=false
    -c features.shell_snapshot=false -c 'shell_environment_policy={inherit="core"}')

  : >|"$output_file"
  : >|"$events_file"

  command -v timeout >/dev/null 2>&1 ||
    not_isolated 'the timeout command is missing (GNU coreutils).'

  # What is left once the user's config is out of the way: system or managed
  # config can still add MCP servers. An empty CODEX_HOME shows only those.
  empty_home=$(mktemp -d "${TMPDIR:-/tmp}/codex-propose-XXXXXX") ||
    not_isolated 'could not create a temporary directory.'
  servers=$(CODEX_HOME="$empty_home" timeout --signal=TERM --kill-after=5 "$((limit < 20 ? limit : 20))" \
    codex mcp list --json "${args[@]}" 2>/dev/null </dev/null) || status=$?
  rm -rf -- "$empty_home"
  [ "$status" -eq 0 ] ||
    not_isolated 'its MCP server list could not be read. Check that codex is up to date.'
  [ "$(printf '%s' "$servers" | tr -d '[:space:]')" = '[]' ] ||
    not_isolated 'system or managed config adds MCP servers that an isolated run cannot turn off.'

  if [ -e "$config" ]; then
    settings=$(inherited_settings "$config") ||
      not_isolated "$config could not be read."
  fi
  while IFS=$'\t' read -r action setting; do
    case $action in
      unclear) not_isolated "$config could not be understood." ;;
      keep)
        if [ "$setting" = 'web_search="disabled"' ]; then
          web_search=disabled
        else
          args+=(-c "$setting")
        fi
        ;;
      # CODEX_MODEL replaces this key below.
      stop) [ "$setting" = model ] && [ -n "${CODEX_MODEL:-}" ] ||
        not_isolated "an isolated run ignores config.toml and cannot carry over its \"$setting\" setting." ;;
    esac
  done <<<"$settings"
  # Always name the mode, since system config still applies: "live" there would
  # let text in untrusted code ask Codex to send data out. Naming it must not
  # undo an opt-out in that file.
  if [ -e "$system_config" ]; then
    system_settings=$(inherited_settings "$system_config" 2>/dev/null) || system_settings=unclear
    case $system_settings in
      *'web_search="disabled"'* | *unclear*) web_search=disabled ;;
    esac
  fi
  args+=(-c "web_search=\"$web_search\"")
  [ -z "${CODEX_MODEL:-}" ] || args+=(-m "$CODEX_MODEL")

  [ -z "$dry_run" ] || return 0

  left=$((limit - (SECONDS - started)))
  timeout --signal=TERM --kill-after=10 "$((left > 0 ? left : 1))" codex exec \
    --ignore-user-config \
    --ignore-rules \
    -c 'approval_policy="never"' \
    -s read-only \
    --skip-git-repo-check \
    "${args[@]}" \
    ${options[@]+"${options[@]}"} \
    --json \
    -o "$output_file" \
    "$prompt" >|"$events_file" 2>&1 </dev/null || status=$?

  # Quotes inside JSON strings are escaped, so only a real event can match.
  if grep -qE '"type":[[:space:]]*"mcp_tool_call"' "$events_file"; then
    : >|"$output_file"
    not_isolated 'it called an MCP tool during an isolated run. Its answer was dropped.'
  fi
  return "$status"
}

# Hashing files makes Git run the user's configured filters, fsmonitor and hooks,
# which can be scripts from the checkout. The state check runs before approval,
# so switch them off for every Git command after this.
no_repo_programs() {
  local keys key name count="${GIT_CONFIG_COUNT:-0}"
  keys=$(mktemp "$scratch/keys-XXXXXX") || return 1
  git config --null --name-only --get-regexp '^filter\..*\.(clean|process)$' >|"$keys" ||
    [ "$?" -eq 1 ] || return 1
  override() {
    export "GIT_CONFIG_KEY_$count=$1" "GIT_CONFIG_VALUE_$count=$2"
    count=$((count + 1))
  }
  override core.fsmonitor false
  override core.hooksPath /dev/null
  # A split index would write a shared file into the repository.
  override core.splitIndex false
  while IFS= read -r -d '' key; do
    name=${key%.*}
    override "$name.clean" ''
    override "$name.process" ''
    override "$name.required" false
  done <"$keys"
  export GIT_CONFIG_COUNT="$count"
  # Git before 2.31 ignores these variables.
  [ "$(git config core.hooksPath)" = /dev/null ]
}

# Git skips edits to files marked assume-unchanged or skip-worktree. Clear the
# marks in the index that GIT_INDEX_FILE names. Touch only marked files, since
# update-index rejects a path with an unresolved merge conflict.
unhide_edits() {
  local entry listed="$scratch/listed" marked="$scratch/marked"
  git ls-files -v -z >"$listed" || return 1
  while IFS= read -r -d '' entry; do
    case "$entry" in
      [Ss]' '* | [[:lower:]]' '*) printf '%s\0' "${entry#? }" ;;
    esac
  done <"$listed" >"$marked"
  [ -s "$marked" ] || return 0
  git update-index -z --no-assume-unchanged --stdin <"$marked" &&
    git -c core.sparseCheckout=false update-index -z --no-skip-worktree --stdin <"$marked"
}

# Print one ID per regular file in the index that GIT_INDEX_FILE names, from the
# bytes on disk. A tree holds what Git would store, which hides a save that
# changes only line endings when Git normalizes them.
raw_ids() {
  local entry listed="$scratch/entries" files="$scratch/files"
  git ls-files -s -z >"$listed" || return 1
  while IFS= read -r -d '' entry; do
    # Files outside a sparse checkout are not on disk. Links are in the tree.
    [[ $entry == 100* && -f ${entry#*$'\t'} && ! -L ${entry#*$'\t'} ]] || continue
    printf './%s\0' "${entry#*$'\t'}"
  done <"$listed" >"$files"
  [ ! -s "$files" ] || xargs -0 git hash-object --no-filters <"$files"
}

no_state() {
  printf '[yellow-codex] The state of the files could not be read: %s\n' "$1" >&2
  [ -z "${scratch:-}" ] || rm -rf -- "$scratch"
  exit 1
}

# Hash the working tree through a throwaway index and object store, so the
# repository itself is not touched.
state() {
  local scratch='' index objects head files script submodules
  script="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/${BASH_SOURCE[0]##*/}"
  { head=$(git rev-parse --show-toplevel 2>/dev/null) && cd "$head"; } ||
    no_state 'this is not a Git working tree.'
  {
    index=$(git rev-parse --git-path index) &&
      objects=$(git rev-parse --git-path objects) && objects=$(cd "$objects" && pwd)
  } || no_state 'Git has no object store here.'
  head=$(git rev-parse --verify --quiet HEAD) || head=unborn
  { scratch=$(mktemp -d "${TMPDIR:-/tmp}/codex-propose-XXXXXX") && mkdir "$scratch/objects"; } ||
    no_state 'could not create a temporary directory.'
  no_repo_programs ||
    no_state 'Git filters and hooks could not be switched off (needs Git 2.31).'
  # Git compares file times with the index's own, so keep that time.
  [ ! -f "$index" ] || cp -p -- "$index" "$scratch/index" ||
    no_state 'the Git index could not be copied.'
  # Quoted, so that a ":" in the path does not split the list.
  objects=${objects//\\/\\\\}
  objects=\"${objects//\"/\\\"}\"
  files=$(
    export GIT_INDEX_FILE="$scratch/index" GIT_OBJECT_DIRECTORY="$scratch/objects" \
      GIT_ALTERNATE_OBJECT_DIRECTORIES="$objects${GIT_ALTERNATE_OBJECT_DIRECTORIES:+:$GIT_ALTERNATE_OBJECT_DIRECTORIES}"
    { unhide_edits && git -c core.sparseCheckout=false add -A; } >/dev/null 2>"$scratch/errors" &&
      { git write-tree && raw_ids; } >"$scratch/state" 2>>"$scratch/errors" &&
      git hash-object --stdin <"$scratch/state"
  ) || {
    files=$(grep -m1 -E '^(error|fatal):' "$scratch/errors") ||
      no_state 'a file command failed.'
    no_state "$files. If this names a path, fix, ignore or remove it, then try again."
  }
  rm -rf -- "$scratch"
  # The files hold only a submodule's commit, so add each one's own state.
  submodules=''
  if [ -f .gitmodules ]; then
    # The child shell expands the variable.
    # shellcheck disable=SC2016
    submodules=$(CODEX_PROPOSE="$script" git submodule --quiet foreach \
      'bash "$CODEX_PROPOSE" state' 2>/dev/null) ||
      no_state 'a submodule could not be read.'
    submodules=:$(printf '%s' "$submodules" | git hash-object --stdin) ||
      no_state 'git hash-object failed.'
  fi
  printf '%s:%s%s\n' "$head" "$files" "$submodules"
}

# file_id <path> — the bytes on disk, and for a symlink also where it points.
file_id() {
  local id link=''
  if [ -L "$1" ]; then
    link=$(readlink -- "$1" | git hash-object --stdin) || return 1
    link="link-$link-"
  fi
  if [ -f "$1" ]; then
    id=$(git hash-object --no-filters --stdin <"$1") || return 1
  elif [ -e "$1" ]; then
    id=other
  else
    id=absent
  fi
  printf '%s%s\n' "$link" "$id"
}

# inside <top> <path> — is <path>, with every link on its way resolved, in the
# working tree at <top> and not in a `.git`? The current directory is <top>.
inside() {
  local top=$1 path=$2 dir link hops=0
  case "$path" in
    '' | /* | -* | *[[:cntrl:]]*) return 1 ;;
  esac
  case "/$path/" in
    */../* | */.[Gg][Ii][Tt]/*) return 1 ;;
  esac
  path=./$path
  while :; do
    dir=$path
    [ -d "$path" ] || dir=$(dirname -- "$path")
    while [ ! -d "$dir" ]; do
      # Only a listed path may name directories that are still to be made.
      if [ "$hops" -gt 0 ] || [ -L "$dir" ] || [ -e "$dir" ]; then return 1; fi
      dir=$(dirname -- "$dir")
    done
    dir=$(cd -P -- "$dir" 2>/dev/null && pwd -P) || return 1
    case "$dir/" in
      "$top"/*) ;;
      *) return 1 ;;
    esac
    case "${dir#"$top"}/${path##*/}/" in
      */.[Gg][Ii][Tt]/*) return 1 ;;
    esac
    if [ -d "$path" ] || [ ! -L "$path" ]; then return 0; fi
    hops=$((hops + 1))
    [ "$hops" -le 40 ] && link=$(readlink -- "$path") || return 1
    case "$link" in
      /*) path=$link ;;
      *) path=$dir/$link ;;
    esac
  done
}

# files <list-file> [<number>] — the IDs of all lines, or of one.
files() {
  local list top prefix path stripped alternate id number=0
  list=$(cd "$(dirname "$1")" 2>/dev/null && pwd)/${1##*/}
  { [ -s "$list" ] && top=$(git rev-parse --show-toplevel 2>/dev/null) &&
    prefix=$(git rev-parse --show-prefix 2>/dev/null) &&
    cd -P -- "$top" && top=$(pwd -P); } || {
    printf '[yellow-codex] The list of files could not be read.\n' >&2
    return 1
  }
  while IFS= read -r path || [ -n "$path" ]; do
    number=$((number + 1))
    [ "$number" = "${2:-$number}" ] || continue
    if ! inside "$top" "$path"; then
      printf '[yellow-codex] Line %s of the list of files is not a path inside the working tree.\n' "$number" >&2
      return 1
    fi
    if ! id=$(file_id "./$path"); then
      printf '[yellow-codex] Line %s of the list of files could not be read.\n' "$number" >&2
      return 1
    fi
    if [ "$id" = absent ]; then
      # A missing name may be an intended creation, or a file named from
      # the caller's subdirectory or a diff header. Never guess which to edit.
      # Ignore leading ./ only when testing a possible a/ or b/ prefix.
      stripped=$path
      if [[ $path =~ ^(\./+)*[ab]/+(.+)$ ]]; then
        stripped=${BASH_REMATCH[2]}
      fi
      for alternate in "$prefix$path" "$stripped" "$prefix$stripped"; do
        [ "$alternate" != "$path" ] || continue
        if [ -L "./$alternate" ] || [ -f "./$alternate" ]; then
          printf '[yellow-codex] Line %s is ambiguous. Check the path from the working tree root without diff prefixes.\n' "$number" >&2
          return 1
        fi
      done
    fi
    printf '%s %s\n' "$number" "$id"
  done <"$list"
}

case "${1:-}:$#" in
  run:*) shift && run "$@" ;;
  state:1) state ;;
  files:2) files "$2" ;;
  file:4)
    if [ "$(files "$2" "$3")" = "$3 $4" ]; then
      printf 'file unchanged\n'
    else
      printf 'file changed\n'
    fi
    ;;
  *) usage ;;
esac
