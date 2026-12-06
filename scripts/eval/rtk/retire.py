"""Remove only the expired project's exact trial entry, before collecting metrics."""

import json
import os
from pathlib import Path
import stat
import sys
import tempfile
import time


def retire(root):
    window = json.loads((root / "window.json").read_bytes())
    if time.time() < window["end"]:
        raise ValueError("observation still open")
    f = Path(window["checkout"]) / ".claude/settings.local.json"
    if not f.is_file() or f.is_symlink() or f.parent.is_symlink():
        return
    raw = f.read_bytes()
    cfg = json.loads(raw)
    hooks = cfg.get("hooks", {})
    entries = hooks.get("PreToolUse", [])
    mine = {
        "matcher": "Bash",
        "hooks": [{"type": "command", "command": str(root / "pre-tool"), "timeout": 2}],
    }
    if mine not in entries:
        return
    entries.remove(mine)
    if not entries:
        del hooks["PreToolUse"]
    if not hooks:
        del cfg["hooks"]
    if f.read_bytes() != raw:
        raise ValueError("settings changed during retirement")
    if not cfg and window.get("created_settings_file") is True:
        f.unlink()
        return
    mode = stat.S_IMODE(f.stat().st_mode)
    with tempfile.NamedTemporaryFile(mode="w", dir=f.parent, delete=False) as tmp:
        json.dump(cfg, tmp, indent=2)
        tmp.write("\n")
    try:
        os.chmod(tmp.name, mode)
        if f.read_bytes() != raw:
            raise ValueError("settings changed during retirement")
        os.replace(tmp.name, f)
    finally:
        Path(tmp.name).unlink(missing_ok=True)


if __name__ == "__main__":
    retire(Path(sys.argv[1]).resolve())
