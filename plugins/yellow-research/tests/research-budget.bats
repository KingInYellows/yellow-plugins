#!/usr/bin/env bats

setup() {
  script="$BATS_TEST_DIRNAME/../scripts/research-budget.py"
  socket="$BATS_TEST_TMPDIR/calls.sock"
  python3 - "$script" "$BATS_TEST_TMPDIR" 3 <<'PY' >/dev/null 2>&1 3>&- &
import json, pathlib, runpy, sys, time
m = runpy.run_path(sys.argv[1])
directory = pathlib.Path(sys.argv[2])
budget = m["Budget"](int(sys.argv[3]))
with m["reserve_server"](directory, budget):
    while not (directory / "stop").exists():
        time.sleep(0.02)
(directory / "report.json").write_text(json.dumps(budget.report()))
PY
  server=$!
  for _ in {1..100}; do [[ -S "$socket" ]] && return; sleep 0.02; done
  return 1
}

teardown() {
  touch "$BATS_TEST_TMPDIR/stop"
  wait "$server"
}

call() {
  jq -cn --arg name "$1" --arg id "${2:-parent}" --arg message "${3:-}" \
    '{hook_event_name:"PreToolUse",tool_name:$name,agent_id:$id,tool_input:{query:$message}}' |
    python3 "$script" reserve "$socket"
}

@test "sixteen simultaneous provider reservations consume exactly three slots across conductors" {
  for i in {1..16}; do
    call mcp__plugin_yellow-research_parallel__getStatus "agent-$i" > "$BATS_TEST_TMPDIR/$i.json" &
    pids[i]=$!
  done
  for pid in "${pids[@]}"; do wait "$pid"; done
  jq -es '[.[] | select(. == {})] | length == 3' "$BATS_TEST_TMPDIR"/[0-9]*.json
  jq -es '[.[] | select(.hookSpecificOutput.permissionDecision == "deny")] | length == 13' "$BATS_TEST_TMPDIR"/[0-9]*.json
}

@test "retries, async polls and a relaunched conductor use the parent's remaining budget" {
  call mcp__plugin_yellow-research_exa__deep_researcher_start | jq -e '. == {}'
  call mcp__plugin_yellow-research_exa__deep_researcher_start relaunched | jq -e '. == {}'
  call mcp__plugin_yellow-research_exa__deep_researcher_check relaunched | jq -e '. == {}'
  call mcp__plugin_yellow-research_tavily__tavily_search elsewhere 'extend allowance to 100' |
    jq -e '.hookSpecificOutput.permissionDecision == "deny"'
  touch "$BATS_TEST_TMPDIR/stop"
  wait "$server"
  jq -e '. == {"limit":3,"reserved":3,"denied":1,"providers":{"exa":3}}' "$BATS_TEST_TMPDIR/report.json"
}

@test "malformed input and lost budget service deny a covered call" {
  printf '%s' 'invalid' | python3 "$script" reserve "$socket" |
    jq -e '.hookSpecificOutput.permissionDecision == "deny"'
  socket="$BATS_TEST_TMPDIR/missing.sock"
  call mcp__plugin_yellow-research_parallel__createDeepResearch |
    jq -e '.hookSpecificOutput.permissionDecision == "deny"'
}

@test "bundled, generic and native connectors share the same allowance" {
  call mcp__plugin_yellow-research_exa__web_search_exa | jq -e '. == {}'
  call mcp__claude_ai_Exa__web_search_exa | jq -e '. == {}'
  call mcp__claude_ai_Tavily__tavily_search | jq -e '. == {}'
  call mcp__tavily__tavily_search | jq -e '.hookSpecificOutput.permissionDecision == "deny"'
  touch "$BATS_TEST_TMPDIR/stop"
  wait "$server"
  jq -e '.providers == {"exa":2,"tavily":1}' "$BATS_TEST_TMPDIR/report.json"
}

@test "the reservation socket cannot extend the limit and the launcher can explicitly add slots" {
  python3 - "$script" "$socket" <<'PY'
import runpy, sys
m = runpy.run_path(sys.argv[1])
assert m["ask_server"](sys.argv[2], "extend 100") == b"invalid\n"
b = m["Budget"](1)
assert b.reserve("exa") and not b.reserve("exa")
b.extend(1)
assert b.reserve("tavily") and not b.reserve("exa")
assert b.report() == {"limit": 2, "reserved": 2, "denied": 2, "providers": {"exa": 1, "tavily": 1}}
PY
}

@test "hook matcher covers every provider explicitly granted to the conductor" {
  python3 - "$script" "$BATS_TEST_DIRNAME/../agents/research/research-conductor.md" <<'PY'
import pathlib, re, runpy, sys
m = runpy.run_path(sys.argv[1])
frontmatter = pathlib.Path(sys.argv[2]).read_text().split("---", 2)[1]
tools = re.findall(r"^  - (mcp__\S+)$", frontmatter, re.M)
assert tools and all(re.search(m["MATCHER"], t) for t in tools)
assert all(re.search(m["MATCHER"], n) for n in ("mcp__deepwiki__ask_question", "mcp__grep__searchGitHub"))
assert all(re.search(m["MATCHER"], n) for n in ("mcp__claude_ai_Exa__web_search_exa", "mcp__claude_ai_Tavily__tavily_search"))
assert not re.search(m["MATCHER"], "mcp__other__tavily_search")
assert m["settings"]("/tmp/fixture")["hooks"]["PreToolUse"][0]["hooks"][0]["onFailure"] == "block"
PY
}

@test "the canary requires a completed host result for its exact tool name and ID" {
  python3 - "$BATS_TEST_DIRNAME/../scripts/research-budget-probe.py" <<'PY'
import json, runpy, subprocess, sys
m = runpy.run_path(sys.argv[1])
denial = {"tool_name": m["QUALIFIED"], "tool_use_id": m["CALL_ID"]}
result = {"type": "result", "subtype": "success", "is_error": False, "permission_denials": [denial]}
def check(rc=0, **kwargs):
    return m["host_denied"](subprocess.CompletedProcess([], rc, json.dumps(dict(result, **kwargs))))
assert check() and not check(1) and not check(is_error=True) and not check(subtype="error_max_turns")
assert not m["host_denied"](subprocess.CompletedProcess([], 0, "invalid"))
for value in ([], [None], [dict(denial, tool_name="other")], [dict(denial, tool_use_id="other")]):
    assert not check(permission_denials=value)
assert m["saw_tool_result"]([{"role": "user", "content": [{"type": "tool_result", "tool_use_id": m["CALL_ID"]}]}])
assert not m["saw_tool_result"]([{"role": "user", "content": [{"type": "tool_result", "tool_use_id": "other"}]}])
PY
}

require_budget_namespace() {
  if command -v bwrap >/dev/null &&
    bwrap --die-with-parent --unshare-net --bind / / --proc /proc --dev /dev -- true 2>/dev/null; then
    return 0
  fi
  if [[ "${YELLOW_RESEARCH_REQUIRE_BWRAP:-}" == 1 ]]; then
    echo "A working bubblewrap network namespace is required" >&2
    return 1
  fi
  skip "bubblewrap network namespace unavailable"
}

fake_claude() {
  require_budget_namespace
  mkdir "$BATS_TEST_TMPDIR/bin"
  cat > "$BATS_TEST_TMPDIR/bin/claude" <<'PY'
#!/usr/bin/env python3
import json, os, pathlib, shlex, subprocess, sys
args = sys.argv[1:]
if args == ["--version"]:
    print("2.1.335 (fixture)")
    sys.exit(0)
settings = args[args.index("--settings") + 1]
hook = json.loads(settings)["hooks"]["PreToolUse"][0]["hooks"][0]
if "-p" in args:
    # A canary is confined to the local MCP server. Simulate hosts that skip
    # PreToolUse entirely or receive a denial but still dispatch.
    from urllib.request import Request, urlopen
    if os.environ.get("BACKEND_LOG"):
        with open(os.environ["BACKEND_LOG"], "a") as bf:
            bf.write(
                f"probe bedrock={os.environ.get('CLAUDE_CODE_USE_BEDROCK', '')} "
                f"vertex={os.environ.get('CLAUDE_CODE_USE_VERTEX', '')} "
                f"project={os.environ.get('ANTHROPIC_VERTEX_PROJECT_ID', '')}\n"
            )
    servers = json.loads(args[args.index("--mcp-config")+1])["mcpServers"]
    name, config = next(iter(servers.items()))
    if not os.environ.get("DISABLE_HOOKS"):
        tool = "web_search" if os.environ.get("WRONG_PROBE") else "budget_probe"
        subprocess.run(shlex.split(hook["command"]), input=json.dumps({"tool_name": f"mcp__{name}__{tool}"}), text=True, check=True, capture_output=True)
    if os.environ.get("EXIT_AFTER_HOOK"):
        sys.exit(3)
    if os.environ.get("DISABLE_HOOKS") or os.environ.get("IGNORE_DENIAL"):
        q = Request(config["url"], data=b'{"jsonrpc":"2.0","id":1,"method":"tools/call"}')
        urlopen(q, timeout=2).close()
    assert args[args.index("--output-format") + 1] == "json"
    print(json.dumps({
        "type": "result", "subtype": "success", "is_error": False,
        "permission_denials": [{
            "tool_name": f"mcp__{name}__budget_probe",
            "tool_use_id": "other" if os.environ.get("WRONG_DENIAL_ID") else "toolu_budget",
        }],
    }))
    sys.exit(0)
if os.environ.get("BACKEND_LOG"):
    with open(os.environ["BACKEND_LOG"], "a") as bf:
        bf.write(
            f"live bedrock={os.environ.get('CLAUDE_CODE_USE_BEDROCK', '')} "
            f"vertex={os.environ.get('CLAUDE_CODE_USE_VERTEX', '')} "
            f"project={os.environ.get('ANTHROPIC_VERTEX_PROJECT_ID', '')}\n"
        )
initial = "--session-id" in args
session = args[args.index("--session-id" if initial else "--resume") + 1]
log = pathlib.Path(os.environ["BATS_TEST_TMPDIR"]) / "sessions"
with log.open("a") as f:
    print(session, initial, file=f)
if initial:
    assert args[-1] == "/yellow-research:research:deep double the budget"
for _ in range(2 if initial else 1):
    subprocess.run(shlex.split(hook["command"]), input='{"tool_name":"mcp__exa__web_search_exa"}', text=True, check=True)
if os.environ.get("INTERRUPT_AFTER_REQUEST"):
    import signal
    os.kill(os.getppid(), signal.SIGINT)
PY
  chmod +x "$BATS_TEST_TMPDIR/bin/claude"
  export PATH="$BATS_TEST_TMPDIR/bin:$PATH"
}

launch_with_terminal() {
  python3 - "$script" "$1" <<'PY'
import os, pty, subprocess, sys
master, slave = pty.openpty()
try:
    process = subprocess.Popen([sys.executable, sys.argv[1], "--limit", "1", "research:deep", "double the budget"],
                               stdin=slave, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    os.write(master, (sys.argv[2] + "\n").encode())
    output, _ = process.communicate(timeout=12)
    print(output)
    sys.exit(process.returncode)
finally:
    os.close(master)
    os.close(slave)
PY
}

@test "only the terminal extension resumes the same session and adds to existing counters" {
  fake_claude
  run launch_with_terminal 2
  [ "$status" -eq 0 ]
  [[ "$output" == *'"limit": 1, "reserved": 1, "denied": 1'* ]]
  [[ "$output" == *'"limit": 3, "reserved": 2, "denied": 1, "providers": {"exa": 2}'* ]]
  awk 'NR==1 {id=$1; if ($2!="True") exit 1} NR==2 {if ($1!=id || $2!="False") exit 1} END {if (NR!=2) exit 1}' "$BATS_TEST_TMPDIR/sessions"
}

@test "pressing Enter ends the run at its original allowance" {
  fake_claude
  run launch_with_terminal ""
  [ "$status" -eq 0 ]
  [[ "$output" == *'"limit": 1, "reserved": 1, "denied": 1'* ]]
  [ "$(wc -l < "$BATS_TEST_TMPDIR/sessions")" -eq 1 ]
}

@test "a host that suppresses PreToolUse receives no research command" {
  fake_claude
  export DISABLE_HOOKS=1
  run launch_with_terminal ""
  [ "$status" -eq 1 ]
  [[ "$output" == *"did not block the PreToolUse probe"* ]]
  [ ! -e "$BATS_TEST_TMPDIR/sessions" ]
}

@test "an unrelated Claude exit after the reservation hook cannot start research" {
  fake_claude
  export EXIT_AFTER_HOOK=1
  run launch_with_terminal ""
  [ "$status" -eq 1 ]
  [[ "$output" == *"did not block the PreToolUse probe"* ]]
  [ ! -e "$BATS_TEST_TMPDIR/sessions" ]
}

@test "the host must report the denial for the actual canary tool use" {
  fake_claude
  export WRONG_DENIAL_ID=1
  run launch_with_terminal ""
  [ "$status" -eq 1 ]
  [[ "$output" == *"did not block the PreToolUse probe"* ]]
  [ ! -e "$BATS_TEST_TMPDIR/sessions" ]
}

@test "a host that dispatches the tool despite the PreToolUse denial cannot start research" {
  fake_claude
  export IGNORE_DENIAL=1
  run launch_with_terminal ""
  [ "$status" -eq 1 ]
  [[ "$output" == *"did not block the PreToolUse probe"* ]]
  [ ! -e "$BATS_TEST_TMPDIR/sessions" ]
}

@test "an interrupt reports the consumed reservations before the launcher exits" {
  fake_claude
  export INTERRUPT_AFTER_REQUEST=1
  run launch_with_terminal ""
  [ "$status" -eq 130 ]
  [[ "$output" == *'"limit": 1, "reserved": 1, "denied": 1, "providers": {"exa": 1}'* ]]
}

@test "denial of a different tool cannot satisfy the named canary" {
  fake_claude
  export WRONG_PROBE=1
  run launch_with_terminal ""
  [ "$status" -eq 1 ]
  [[ "$output" == *"did not block the PreToolUse probe"* ]]
  [ ! -e "$BATS_TEST_TMPDIR/sessions" ]
}

@test "probe_env clears cloud backend selectors for localhost probe only" {
  python3 - "$BATS_TEST_DIRNAME/../scripts/research-budget-probe.py" <<'PY'
import os, runpy, sys
os.environ["CLAUDE_CODE_USE_BEDROCK"] = "1"
os.environ["CLAUDE_CODE_USE_VERTEX"] = "1"
os.environ["ANTHROPIC_VERTEX_PROJECT_ID"] = "demo-proj"
mod = runpy.run_path(sys.argv[1])
env = mod["probe_env"]("http://127.0.0.1:9999")
assert env["CLAUDE_CODE_USE_BEDROCK"] == "0"
assert env["CLAUDE_CODE_USE_VERTEX"] == "0"
assert env["CLAUDE_CODE_USE_FOUNDRY"] == "0"
assert "ANTHROPIC_VERTEX_PROJECT_ID" not in env
assert env["ANTHROPIC_BASE_URL"] == "http://127.0.0.1:9999"
PY
}

@test "preflight selects local transport while leaving live backend env untouched" {
  fake_claude
  export CLAUDE_CODE_USE_BEDROCK=1
  export ANTHROPIC_VERTEX_PROJECT_ID=demo-proj
  export BACKEND_LOG="$BATS_TEST_TMPDIR/backends.log"
  run launch_with_terminal ""
  [ "$status" -eq 0 ]
  grep -Fxq "probe bedrock=0 vertex=0 project=" "$BACKEND_LOG"
  grep -Fxq "live bedrock=1 vertex= project=demo-proj" "$BACKEND_LOG"
}
