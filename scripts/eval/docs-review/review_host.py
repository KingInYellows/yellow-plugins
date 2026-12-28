"""Command preflight and CLI driver for the docs review fixture."""

import hashlib
import json
import os
import re
import subprocess
from threading import Timer

REPORT = "# Document Review: plan.md\n"
REPEAT = "The report is already out."
# Review lead_step against the timer and Step 5 before accepting a new digest.
WAIT_GATE = "3fff7d91519ea0e81e69b957e1c4661c8331dc9f0ea1a9c33c7de747e6781fc6"


def check_command(text):
    """Return True for the legacy TaskOutput comparison, False for a verified candidate."""
    header = text.partition("\n---\n")[0]
    declared = re.search(r"^allowed-tools:\n((?:  - [^\n]+(?:\n|$))+)", header, re.M)
    tools = set(re.findall(r"^  - (\w+)$", declared[1], re.M)) if declared else set()
    if "TaskOutput" in tools and "complete via TaskOutput" in text:
        return True
    missing = {"Read", "Bash", "Agent", "TaskStop"} - tools
    if missing:
        raise ValueError(f"Missing wait gate tools: {sorted(missing)}")
    gate = re.search(r"^In the same response, start the deadline timer\..*?(?=^### Step 6:)",
                     text, re.M | re.S)
    if not gate or hashlib.sha256(gate[0].encode()).hexdigest() != WAIT_GATE:
        raise ValueError("Wait gate changed. Review lead_step against the command before replay.")
    return False


def drive(root, plugin, case, port, legacy):
    home = root / "home"
    env = {k: os.environ[k] for k in ("PATH", "LANG") if k in os.environ}
    env.update(HOME=str(home), CLAUDE_CONFIG_DIR=str(home / ".claude"),
               TMPDIR=str(root / "tmp"),
               ANTHROPIC_BASE_URL=f"http://127.0.0.1:{port}", ANTHROPIC_API_KEY="local-test",
               CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC="1", DISABLE_AUTOUPDATER="1",
               NO_PROXY="127.0.0.1,localhost")
    # Only two synthetic scenarios need a tool outside the command's own list.
    extra = ["--allowedTools", "SendMessage"] if case in ("duplicate", "late-notice") else []
    proc = subprocess.Popen(
        ["claude", "-p", "--input-format", "stream-json", "--output-format", "stream-json",
         "--verbose", "--model", "sonnet", "--no-session-persistence", "--setting-sources", "",
         "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}',
         "--plugin-dir", str(plugin), "--max-budget-usd", "0.05",
         *extra],
        cwd=root / "caller", env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
        text=True)
    timer = Timer(45, proc.kill)
    timer.start()
    events = []
    try:
        proc.stdin.write(json.dumps({
            "type": "user", "parent_tool_use_id": None, "session_id": "",
            "message": {"role": "user", "content": "/yellow-docs:docs:review plan.md"}}) + "\n")
        proc.stdin.flush()
        for line in proc.stdout:
            event = json.loads(line)
            events.append(event)
            if event.get("type") == "result":
                if case == "launch-only":
                    proc.kill()  # Judge the turn that only saw receipts.
                elif case == "late-notice" and (
                        event.get("result") or "").startswith(REPORT):
                    continue  # Wait for the turn that the late notice starts.
                elif legacy or (event.get("result") or "").startswith((REPORT, REPEAT)):
                    proc.stdin.close()
                    if legacy:
                        proc.kill()
        code = proc.wait(timeout=15)
    finally:
        timer.cancel()
        proc.kill()
        proc.wait()
    return code, events
