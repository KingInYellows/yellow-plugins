# shells.bash — shell profiles for the bash/zsh compatibility suite.
#
# Claude Code's Bash tool runs markdown shell blocks under the user's login
# shell and replays a snapshot of their options. The suite runs code under:
#   bash          bash with no rc files
#   zsh           zsh -f (default options; -f skips ~/.zshrc so a
#                 contributor's config cannot change the result)
#   zsh-snapshot  zsh -f plus options common in interactive snapshots:
#                 noclobber, extendedglob, rcquotes, nocaseglob
# bats itself needs bash, so these tests launch the shells as children.

# This helper is loaded by suites at different depths in the repository.
REPO_ROOT="$(cd "${BASH_SOURCE[0]%/*}/../../.." && pwd)"
PROFILES=(bash zsh zsh-snapshot)

# Locally a missing tool skips the test — a skip verifies nothing. It fails
# instead when SHELL_COMPAT_REQUIRE_ZSH=1 or CI is set (to anything but '',
# false or 0), so a required job cannot pass by skipping everything.
skip_or_fail() {
  case "${CI:-}" in
    '' | false | 0) ;;
    *)
      printf '%s (required in CI)\n' "$1" >&2
      return 1
      ;;
  esac
  if [ "${SHELL_COMPAT_REQUIRE_ZSH:-}" = 1 ]; then
    printf '%s (required by SHELL_COMPAT_REQUIRE_ZSH=1)\n' "$1" >&2
    return 1
  fi
  skip "$1"
}

require_zsh() {
  command -v zsh >/dev/null 2>&1 || skip_or_fail "zsh not installed"
}

require_jq() {
  command -v jq >/dev/null 2>&1 || skip_or_fail "jq not installed"
}

# Sets PROFILE_CMD to the argv that runs a script file under profile $1.
profile_cmd() {
  case "$1" in
    bash) PROFILE_CMD=(bash --norc --noprofile) ;;
    zsh) PROFILE_CMD=(zsh -f) ;;
    zsh-snapshot) PROFILE_CMD=(zsh -f -o noclobber -o extendedglob -o rcquotes -o nocaseglob) ;;
    *) printf 'unknown profile: %s\n' "$1" >&2; return 1 ;;
  esac
}
