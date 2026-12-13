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
. ./step.sh >| dashboard || exit 1
[ "$_gt" = preserved ] && [ "$(cat "$HOME/reads")" = list ] || exit 1
if [ -n "${ZSH_VERSION:-}" ]; then expected=zsh; else expected=bash; fi
grep -Eq "^shell_check: +ok \\($expected " dashboard || exit 1
grep -Fx 'plugin_source: claude plugin list --json' dashboard || exit 1
grep -E '^yellow-debt: +installed$' dashboard || exit 1
grep -E '^yellow-core: +NOT INSTALLED$' dashboard || exit 1
for root in "" relative "$TMPD/absent"; do
  if ( CLAUDE_PLUGIN_ROOT="$root"; . ./step.sh ) >/dev/null 2>&1; then
    exit 1
  fi
done
