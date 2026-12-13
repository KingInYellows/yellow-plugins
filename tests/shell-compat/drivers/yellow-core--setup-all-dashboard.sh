# shellcheck shell=bash
# Exercise the text the CLI sends to the shell, with a literal variable name.
TMPD="$TMPD/setup-all"
export HOME="$TMPD/home" YP_SET_ROOT=elsewhere
installed_root="$TMPD/selected \$YP_SET_ROOT (copy) \"v1\" 'quoted'"
unset CLAUDE_PLUGIN_ROOT
export XDG_DATA_HOME="$HOME/data" CLAUDE_CONFIG_DIR="$HOME/.claude"
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null
unset YELLOW_CURSOR_DATA_DIR CLAUDE_PLUGIN_DATA
mkdir -p "$TMPD" && cd "$TMPD" || exit 1
mkdir -p "$HOME" "$installed_root/lib" bin || exit 1
core="$REPO_ROOT/plugins/yellow-core"
cp "$core/lib/setup-all-dashboard.sh" "$core/lib/statusline-settings.py" "$installed_root/lib/" || exit 1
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
ln -s "$(command -v python3)" bin/python3 || exit 1
export PATH="$TMPD/bin:/usr/bin:/bin"
git init -q || exit 1
_gt=preserved
# The CLI inserts the literal install path before the login shell runs.
_setup_expand_path() {
  YP_SELECTED="$1" node -e '
    const fs = require("fs");
    const text = fs.readFileSync("step.sh", "utf8");
    process.stdout.write(text.replaceAll("${CLAUDE_PLUGIN_ROOT}", () => process.env.YP_SELECTED));
  ' >| expanded.sh
}
_setup_expand_path "$installed_root" || exit 1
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
# A leftover generated file is not evidence that the configured command runs it.
mkdir -p "$CLAUDE_CONFIG_DIR" || exit 1
printf '# fixture\n' >| "$CLAUDE_CONFIG_DIR/yellow-statusline.py"
printf '%s\n' '{"statusLine":{"type":"command","command":"custom --theme fixture-marker"}}' >| "$CLAUDE_CONFIG_DIR/settings.json"
. ./expanded.sh >| stale || exit 1
grep -Eq '^statusLine_key: +other$' stale || exit 1
grep -Eq '^<config>/yellow-statusline.py: +invalid$' stale || exit 1
if grep -Fq fixture-marker stale; then exit 1; fi
printf '%s\n' 'STATUSLINE_VERSION = "1.0.1"' >| "$CLAUDE_CONFIG_DIR/yellow-statusline.py"
python3 "$installed_root/lib/statusline-settings.py" statusline >/dev/null || exit 1
python3 "$installed_root/lib/statusline-settings.py" install --observer-src "$core/lib/context-observer.py" >/dev/null || exit 1
. ./expanded.sh >| refreshed || exit 1
grep -Eq '^statusLine_key: +yellow$' refreshed || exit 1
grep -Eq '^<config>/yellow-statusline.py: +exists$' refreshed || exit 1
ln "$CLAUDE_CONFIG_DIR/yellow-statusline.py" hardlink || exit 1
. ./expanded.sh >| aliased || exit 1
grep -Eq '^<config>/yellow-statusline.py: +invalid$' aliased || exit 1
rm hardlink || exit 1
mv "$installed_root/lib/statusline-settings.py" external-probe.py || exit 1
ln -s "$TMPD/external-probe.py" "$installed_root/lib/statusline-settings.py" || exit 1
. ./expanded.sh >| linked || exit 1
grep -Eq '^statusLine_key: +unavailable$' linked || exit 1
# A linked root, library or dashboard must not run a replacement script.
mkdir -p external/lib root-link-parent lib-link file-link/lib pipe/lib || exit 1
printf '%s\n' 'touch "$HOME/untrusted-ran"' >| external/lib/setup-all-dashboard.sh || exit 1
ln -s "$TMPD/external" root-link-parent/core || exit 1
ln -s "$TMPD/external/lib" lib-link/lib || exit 1
ln -s "$TMPD/external/lib/setup-all-dashboard.sh" file-link/lib/setup-all-dashboard.sh || exit 1
mkdir pipe/lib/setup-all-dashboard.sh || exit 1
for root in "" relative "$TMPD/absent" "$installed_root"$'\n'suffix "$installed_root"$'\n' \
  "$TMPD/root-link-parent/core" \
  "$TMPD/root-link-parent/core///" "$TMPD/root-link-parent/core/." \
  "$TMPD/lib-link" "$TMPD/file-link" "$TMPD/pipe"; do
  _setup_expand_path "$root" || exit 1
  if ( . ./expanded.sh ) >/dev/null 2>&1; then
    exit 1
  fi
done
[ ! -e "$HOME/untrusted-ran" ] || exit 1
