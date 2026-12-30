#!/usr/bin/env bats
# Run the shipped plugin-path guards from /setup:all and /statusline:setup.
# Native Windows gives commands a drive path. The Windows cases set OSTYPE as
# Git Bash does, and "C:" is an ordinary directory, so the path resolves from $WORK.
bats_require_minimum_version 1.5.0

setup() {
  SHELLS=(bash)
  GUARDS=(0 1 2 3 4 5)
  if command -v zsh >/dev/null 2>&1; then
    SHELLS+=(zsh)
  else
    case "${CI:-}" in
      ''|false|0) ;;
      *) echo "zsh required in CI" >&2; return 1 ;;
    esac
  fi
  COMMANDS="$BATS_TEST_DIRNAME/../commands"
  WORK="$BATS_TEST_TMPDIR/work"
  ROOT="$WORK/C:/Users/a b/yellow-core"
  mkdir -p "$ROOT/lib"
  printf 'printf "loaded %%s\\n" "$_setup_root"\n' > "$ROOT/lib/setup-all-dashboard.sh"
  : > "$ROOT/lib/statusline-settings.py"
  cd "$WORK" || return 1
}

# Print guard number $1 with $2 as the substituted plugin path. Guard 0 is
# the /setup:all block; 1 to 5 are the /statusline:setup preambles.
guard() {
  python3 - "$COMMANDS" "$1" "$2" <<'PY'
import re, sys
from pathlib import Path
base, index, root = Path(sys.argv[1]), int(sys.argv[2]), sys.argv[3]
if index == 0:
    text = (base / "setup/all.md").read_text()
    blocks = [b for b in re.findall(r"```bash\n(.*?)```", text, re.S) if "_setup_root" in b]
    assert len(blocks) == 1
else:
    text = (base / "statusline/setup.md").read_text()
    blocks = re.findall(r"^\{ IFS= read -r _sl_root.*?^\[ -f [^\n]*\n", text, re.S | re.M)
    assert len(blocks) == 5
    blocks = [""] + [b + "printf 'loaded %s\\n' \"$_sl_root\"\n" for b in blocks]
print(blocks[index].replace("${CLAUDE_PLUGIN_ROOT}", root))
PY
}

each_guard() { # $1 = path, $2 = expected status, $3 = expected output
  local shell index script
  for index in "${GUARDS[@]}"; do
    script=$(guard "$index" "$1")
    for shell in "${SHELLS[@]}"; do
      run "$shell" -c "${SHELL_OS:+OSTYPE=$SHELL_OS; }$script"
      echo "$shell guard $index: $status $output"
      [ "$status" -eq "$2" ]
      if [ "$2" -eq 0 ]; then
        [ "$output" = "$3" ]
      else
        [[ "$output" == *"$3"* && "$output" != *loaded* ]]
      fi
    done
  done
}

@test "a Windows drive path loads with either slash" {
  SHELL_OS=msys
  each_guard 'C:\Users\a b\yellow-core' 0 'loaded C:/Users/a b/yellow-core'
  each_guard 'C:/Users/a b/yellow-core' 0 'loaded C:/Users/a b/yellow-core'
}

@test "setup trims trailing separators and rejects a bare drive" {
  SHELL_OS=msys
  # The five statusline guards still reject a final separator (CLAUDE-485).
  GUARDS=(0)
  each_guard 'C:\Users\a b\yellow-core\' 0 'loaded C:/Users/a b/yellow-core'
  each_guard 'C:/Users/a b/yellow-core/' 0 'loaded C:/Users/a b/yellow-core'
  each_guard "$ROOT/" 0 "loaded $ROOT"
  each_guard 'C:' 1 'Unsupported plugin path: C:'
}

@test "every guard refuses a linked plugin root" {
  SHELL_OS=msys
  mv "$ROOT" "$ROOT-real"
  each_guard "$ROOT-real" 0 "loaded $ROOT-real"
  ln -s yellow-core-real "$ROOT"
  each_guard 'C:\Users\a b\yellow-core' 1 ''
  each_guard 'C:/Users/a b/yellow-core' 1 ''
  each_guard "$ROOT" 1 ''
}

@test "a final slash or backslash cannot conceal a linked plugin root" {
  SHELL_OS=msys
  # The statusline guards refuse a final separator before they check for links.
  GUARDS=(0)
  mv "$ROOT" "$ROOT-real"
  ln -s yellow-core-real "$ROOT"
  each_guard 'C:\Users\a b\yellow-core\' 1 ''
  each_guard 'C:/Users/a b/yellow-core/' 1 ''
  each_guard "$ROOT/" 1 ''
}

@test "a POSIX path still loads" {
  each_guard "$ROOT" 0 "loaded $ROOT"
}

@test "relative and drive-relative paths are refused with a message" {
  SHELL_OS=msys
  each_guard 'plugins/yellow-core' 1 'Unsupported plugin path: plugins/yellow-core'
  each_guard 'C:yellow-core' 1 'Unsupported plugin path: C:yellow-core'
}

@test "dot components and links in a drive path are still refused" {
  SHELL_OS=msys
  each_guard 'C:\Users\a b\..\a b\yellow-core' 1 ''
  each_guard 'C:/Users/./a b/yellow-core' 1 ''
  mv "$ROOT/lib" "$ROOT/real"
  ln -s real "$ROOT/lib"
  each_guard 'C:\Users\a b\yellow-core' 1 ''
}

@test "a drive path outside Windows is refused, not resolved from the current directory" {
  SHELL_OS=linux-gnu
  each_guard 'C:/Users/a b/yellow-core' 1 'Unsupported plugin path: C:/Users/a b/yellow-core'
  each_guard 'C:\Users\a b\yellow-core' 1 'Unsupported plugin path: C:\Users'
}
