# shellcheck shell=bash
# Run the shipped Step 1 wrapper with an install path containing spaces.
TMPD="$TMPD/setup-all"
export HOME="$TMPD/home" CLAUDE_PLUGIN_ROOT="$TMPD/selected plugin"
export XDG_DATA_HOME="$HOME/data" CLAUDE_CONFIG_DIR="$HOME/.claude"
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null
unset YELLOW_CURSOR_DATA_DIR CLAUDE_PLUGIN_DATA
mkdir -p "$TMPD" && cd "$TMPD" || exit 1
mkdir -p "$HOME" "$CLAUDE_PLUGIN_ROOT/lib" bin || exit 1
core="$REPO_ROOT/plugins/yellow-core"
cp "$core/lib/setup-all-dashboard.sh" "$CLAUDE_PLUGIN_ROOT/lib/" || exit 1
awk '/^```bash$/ { active=1; next } active && /^```$/ { exit } active' \
  "$core/commands/setup/all.md" >| step.sh || exit 1
ln -s "$(command -v node)" bin/node || exit 1
cat >| bin/claude <<'STUB'
#!/bin/sh
case "$*" in
  'plugin list --json')
    printf '%s\n' '[{"id":"yellow-debt@yellow-plugins","scope":"user","enabled":true}]'
    echo list >> "$HOME/reads"
    ;;
  --version) echo 'fixture CLI' ;;
  *) exit 1 ;;
esac
STUB
chmod +x bin/claude || exit 1
for tool in gh gt curl ssh npm npx agy codex opencode; do
  ln -s /bin/false "bin/$tool" || exit 1
done
export PATH="$TMPD/bin:/usr/bin:/bin"
git init -q || exit 1
_gt=preserved
# The CLI inserts the literal install path before the login shell runs.
node -e '
  const fs = require("fs");
  const text = fs.readFileSync("step.sh", "utf8");
  process.stdout.write(text.replaceAll("${CLAUDE_PLUGIN_ROOT}", () => process.env.CLAUDE_PLUGIN_ROOT));
' >| expanded.sh || exit 1
unset CLAUDE_PLUGIN_ROOT
unset MORPH_API_KEY CURSOR_API_KEY DEVIN_SERVICE_USER_TOKEN DEVIN_ORG_ID JULES_API_KEY
unset SEMGREP_APP_TOKEN OPENAI_API_KEY EXA_API_KEY TAVILY_API_KEY PERPLEXITY_API_KEY
. ./expanded.sh >| dashboard || exit 1
[ "$_gt" = preserved ] && [ "$(cat "$HOME/reads")" = list ] || exit 1
if [ -n "${ZSH_VERSION:-}" ]; then expected=zsh; else expected=bash; fi
grep -Eq "^shell_check: +ok \\($expected " dashboard || exit 1
grep -Fx 'plugin_source: claude plugin list --json' dashboard || exit 1
grep -E '^yellow-debt: +installed$' dashboard || exit 1
grep -E '^yellow-core: +NOT INSTALLED$' dashboard || exit 1
for name in MORPH_API_KEY CURSOR_API_KEY DEVIN_SERVICE_USER_TOKEN DEVIN_ORG_ID JULES_API_KEY \
  SEMGREP_APP_TOKEN OPENAI_API_KEY EXA_API_KEY TAVILY_API_KEY PERPLEXITY_API_KEY; do
  grep -Eq "^${name}: +NOT SET( |$)" dashboard || exit 1
  export "$name=fixture-marker-$$"
done
. ./expanded.sh >| configured || exit 1
if grep -Fq "fixture-marker-$$" configured; then exit 1; fi
for name in MORPH_API_KEY CURSOR_API_KEY DEVIN_SERVICE_USER_TOKEN DEVIN_ORG_ID JULES_API_KEY; do
  grep -Fxq "$(printf '%-27s%s' "$name:" 'set (shell env)')" configured || exit 1
done
for name in SEMGREP_APP_TOKEN OPENAI_API_KEY EXA_API_KEY TAVILY_API_KEY PERPLEXITY_API_KEY; do
  grep -Fxq "$(printf '%-27s%s' "$name:" set)" configured || exit 1
done
# A linked root, library or dashboard must not run a replacement script.
mkdir -p external/lib root-link-parent lib-link file-link/lib pipe/lib || exit 1
printf '%s\n' 'touch "$HOME/untrusted-ran"' >| external/lib/setup-all-dashboard.sh || exit 1
ln -s "$TMPD/external" root-link-parent/core || exit 1
ln -s "$TMPD/external/lib" lib-link/lib || exit 1
ln -s "$TMPD/external/lib/setup-all-dashboard.sh" file-link/lib/setup-all-dashboard.sh || exit 1
mkdir pipe/lib/setup-all-dashboard.sh || exit 1
for root in "" relative "$TMPD/absent" "$TMPD/root-link-parent/core" \
  "$TMPD/root-link-parent/core///" "$TMPD/root-link-parent/core/." \
  "$TMPD/lib-link" "$TMPD/file-link" "$TMPD/pipe"; do
  if ( CLAUDE_PLUGIN_ROOT="$root"; . ./step.sh ) >/dev/null 2>&1; then
    exit 1
  fi
done
[ ! -e "$HOME/untrusted-ran" ] || exit 1
