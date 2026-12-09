"""Remove only the expired project's exact trial entry, before collecting metrics."""

import json
import os
from pathlib import Path
import stat
import sys
import tempfile
import time


def _strip_trial_entry(cfg, mine):
    hooks = cfg.get("hooks", {})
    entries = hooks.get("PreToolUse", [])
    if mine not in entries:
        return False
    entries.remove(mine)
    if not entries:
        del hooks["PreToolUse"]
    if not hooks:
        del cfg["hooks"]
    return True


def _write_settings_atomic(f, raw, cfg):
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


def _trial_entry(root):
    return {
        "matcher": "Bash",
        "hooks": [{"type": "command", "command": str(root / "pre-tool"), "timeout": 2}],
    }


def _is_safe_settings_file(f):
    return f.is_file() and not f.is_symlink() and not f.parent.is_symlink()


def _should_unlink_empty(cfg, window):
    return not cfg and window.get("created_settings_file") is True


def retire(root):
    window = json.loads((root / "window.json").read_bytes())
    if time.time() < window["end"]:
        raise ValueError("observation still open")
    f = Path(window["checkout"]) / ".claude/settings.local.json"
    if not _is_safe_settings_file(f):
        return
    raw = f.read_bytes()
    cfg = json.loads(raw)
    if not _strip_trial_entry(cfg, _trial_entry(root)):
        return
    if f.read_bytes() != raw:
        raise ValueError("settings changed during retirement")
    if _should_unlink_empty(cfg, window):
        f.unlink()
        return
    _write_settings_atomic(f, raw, cfg)


if __name__ == "__main__":
    retire(Path(sys.argv[1]).resolve())
