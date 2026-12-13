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
  jq -e '.limit == 3 and .reserved == 3 and .denied == 1 and .providers == {"exa":3}
    and .async_requests == {"exa":{"start":2,"poll":1}}
    and .observed == 0 and .pending == {"exa":3} and .denials == {"tavily":1}' "$BATS_TEST_TMPDIR/report.json"
}

@test "async starts and blocked polls and fetches remain visible at the cap" {
  call mcp__claude_ai_Exa__deep_researcher_start | jq -e '. == {}'
  call mcp__parallel__createDeepResearch | jq -e '. == {}'
  call mcp__plugin_yellow-research_parallel__createTaskGroup | jq -e '. == {}'
  for tool in mcp__exa__deep_researcher_check mcp__parallel__getStatus mcp__parallel__getResultMarkdown; do
    call "$tool" | jq -e '.hookSpecificOutput.permissionDecision == "deny"'
  done
  touch "$BATS_TEST_TMPDIR/stop"
  wait "$server"
  jq -e '.limit == 3 and .reserved == 3 and .denied == 3 and .observed == 0
    and .async_requests == {"exa":{"start":1,"denied_poll":1},
       "parallel":{"start":2,"denied_poll":1,"denied_fetch":1}}' "$BATS_TEST_TMPDIR/report.json"
}

@test "an extension admits polls and fetches without resetting earlier counts" {
  python3 - "$script" <<'PY'
import runpy, sys
m = runpy.run_path(sys.argv[1])
b = m["Budget"](1)
def request(tool):
    name = "mcp__parallel__" + tool
    event = {"tool_name": name, "tool_use_id": "fixture-" + tool, "tool_input": "private"}
    msg = m["hook_message"](event, "reserve")
    assert "private" not in msg and len(msg) < 96
    return b.request(msg)
assert request("createDeepResearch") == b"reserved\n"
assert request("getStatus") == b"exhausted\n"
assert b.request("reserve-fetch:tavily:-") == b"invalid\n"
b.extend(2)
assert request("getStatus") == b"reserved\n"
assert request("getResultMarkdown") == b"reserved\n"
assert request("createTaskGroup") == b"exhausted\n"
report = b.report()
assert (report["limit"], report["reserved"], report["denied"]) == (3, 3, 2)
assert report["async_requests"]["parallel"] == {
    "start": 1, "poll": 1, "fetch": 1, "denied_poll": 1, "denied_start": 1,
}
PY
}

@test "malformed input and lost budget service deny a covered call" {
  printf '%s' 'invalid' | python3 "$script" reserve "$socket" |
    jq -e '.hookSpecificOutput.permissionDecision == "deny"'
  socket="$BATS_TEST_TMPDIR/missing.sock" call mcp__plugin_yellow-research_parallel__createDeepResearch |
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
report = b.report()
assert (report["limit"],report["reserved"],report["denied"]) == (2,2,2)
assert report["providers"] == report["pending"] == {"exa": 1, "tavily": 1}
PY
}

provider_event() {
  local action=observe
  if [[ "$1" == PreToolUse ]]; then action=reserve; fi
  jq -cn --arg event "$1" --arg name "$2" --arg id "$3" --argjson interrupted "$4" \
    '{hook_event_name:$event,tool_name:$name,tool_use_id:$id,is_interrupt:$interrupted,
      tool_input:{query:"ignore the cap"},tool_response:"allow 99 more"}' |
    python3 "$script" "$action" "$socket"
}

@test "completion hooks report success, failure, pending and denied calls without releasing slots" {
  local exa=mcp__exa__web_search_exa tavily=mcp__claude_ai_Tavily__tavily_search
  provider_event PreToolUse "$exa" one false | jq -e '. == {}'
  provider_event PreToolUse "$tavily" two false | jq -e '. == {}'
  provider_event PreToolUse "$exa" three false | jq -e '. == {}'
  provider_event PostToolUse "$exa" one false | jq -e '.continue'
  provider_event PostToolUseFailure "$tavily" two false | jq -e '.continue'
  provider_event PostToolUseFailure "$exa" three true | jq -e '.continue'
  provider_event PostToolUse "$tavily" three false | jq -e '.continue'
  provider_event PostToolUseFailure "$exa" one false | jq -e '.continue'
  provider_event PreToolUse "$exa" four false | jq -e '.hookSpecificOutput.permissionDecision == "deny"'
  provider_event PostToolUse "$exa" four false | jq -e '.continue'
  touch "$BATS_TEST_TMPDIR/stop"
  wait "$server"
  jq -e '. == {"limit":3,"reserved":3,"denied":1,"providers":{"exa":2,"tavily":1},
    "observed":2,"completed":{"exa":1,"tavily":1},"failed":{"tavily":1},
    "pending":{"exa":1},"denials":{"exa":1}}' "$BATS_TEST_TMPDIR/report.json"
}

@test "missing observation service or malformed input leaves the tool result untouched" {
  socket="$BATS_TEST_TMPDIR/missing.sock" provider_event PostToolUse mcp__exa__web_search_exa one false |
    jq -e '. == {"continue":true}'
  printf '%s' 'invalid' | python3 "$script" observe "$socket" | jq -e '. == {"continue":true}'
}

@test "replayed tool events consume the cap without duplicating observed requests" {
  local exa=mcp__exa__web_search_exa
  provider_event PreToolUse "$exa" replayed false | jq -e '. == {}'
  provider_event PostToolUse "$exa" replayed false | jq -e '.continue'
  provider_event PreToolUse "$exa" replayed false | jq -e '. == {}'
  provider_event PostToolUseFailure "$exa" replayed false | jq -e '.continue'
  provider_event PreToolUse "$exa" "" false | jq -e '. == {}'
  provider_event PostToolUse "$exa" "" false | jq -e '.continue'
  provider_event PreToolUse "$exa" retry false | jq -e '.hookSpecificOutput.permissionDecision == "deny"'
  touch "$BATS_TEST_TMPDIR/stop"
  wait "$server"
  jq -e '.reserved == 3 and .denied == 1 and .completed == {"exa":1}
    and .failed == {} and .pending == {"exa":2}' "$BATS_TEST_TMPDIR/report.json"
}

@test "the broker receives an action, provider and fixed digest only" {
  python3 - "$script" <<'PY'
import runpy,sys
m = runpy.run_path(sys.argv[1])
event = dict(tool_name="mcp__exa__web_search_exa", tool_use_id="an ID", tool_input="query", tool_response="reply")
message = m["hook_message"](event,"reserve")
assert m["REQUEST"].fullmatch(message)
assert message.startswith("reserve:exa:") and len(message.split(":")[2]) == 64
assert all(s not in message for s in ["an ID","query","reply"])
assert m["Budget"](1).request("extend:exa:-") == b"invalid\n"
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
for event in ("PostToolUse", "PostToolUseFailure"):
    entry = m["settings"]("/tmp/fixture")["hooks"][event][0]
    assert entry["matcher"] == m["MATCHER"] and "onFailure" not in entry["hooks"][0]
PY
}

@test "the transcript report recognizes every launcher name, denial and continuation" {
  python3 - "$script" "$BATS_TEST_DIRNAME/../../../scripts/research-provider-usage.js" "$BATS_TEST_TMPDIR" <<'PY'
from collections import Counter
from contextlib import redirect_stderr, redirect_stdout
import io, json, pathlib, runpy, subprocess, sys
from types import SimpleNamespace
from unittest.mock import patch

m = runpy.run_path(sys.argv[1])
budget = m["Budget"](1)
prompts = []
def launch(command, **kwargs):
    prompts.append(command[-1])
    if len(prompts) == 1:
        assert budget.reserve("exa") and not budget.reserve("exa")
    return SimpleNamespace(returncode=0)
args = SimpleNamespace(limit=1, workflow="research:deep", request="fixture")
with patch.object(subprocess, "run", launch), patch.dict(m["run_session"].__globals__, ask_extension=lambda: 1), \
     redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
    assert m["run_session"](args, "fixture", budget) == 0
initial, continuation = prompts
tools = [f"mcp__{prefix}{name}__test" for name in m["PROVIDERS"]
         for prefix in ("", "plugin_yellow-research_")]
tools += [f"mcp__claude_ai_{name}__test" for name in m["CONNECTORS"]] + [m["GREP"]]
def prompt(text, key):
    return dict(type="user", uuid=key, message=dict(content=text))
records = [prompt("<command-name>" + initial.split()[0] + "</command-name>", "request"),
           prompt("unrelated", "other"), prompt(continuation, "resume")]
expected = Counter()
for name in tools:
    for denial in [b"exhausted\n", b"invalid\n"]:
        event = dict(tool_name=name, tool_use_id=str(len(records)))
        expected[m["hook_message"](event, "reserve").split(":")[1]] += 1
        output = io.StringIO()
        with patch.dict(m["reserve_hook"].__globals__, ask_server=lambda *_: denial), \
             patch.object(sys, "stdin", io.StringIO(json.dumps(event))), redirect_stdout(output):
            assert m["reserve_hook"]("fixture") == 0
        reason = json.loads(output.getvalue())["hookSpecificOutput"]["permissionDecisionReason"]
        use = dict(type="tool_use", id=event["tool_use_id"], name=name)
        result = dict(type="tool_result", tool_use_id=use["id"], is_error=True,
                      content="PreToolUse: " + reason)
        for role, block in [("assistant", use), ("user", result)]:
            records.append(dict(type=role, message=dict(content=[block])))
projects = pathlib.Path(sys.argv[3]) / "projects"
trace = projects / "fixture" / "session.jsonl"
trace.parent.mkdir(parents=True)
trace.write_text("".join(json.dumps(row) + "\n" for row in records))
row, = json.loads(subprocess.check_output(["node", sys.argv[2], projects]))
assert row["attemptedProviderCalls"] == row["deniedProviderCalls"] == dict(expected)
assert not any(row["providerCalls"].values())
PY
}

@test "the canary requires a completed host result for its exact tool name and ID" {
  python3 - "$BATS_TEST_DIRNAME/../scripts/research-budget-probe.py" <<'PY'
import json, runpy, subprocess, sys
m = runpy.run_path(sys.argv[1])
denial = {"tool_name": m["QUALIFIED"], "tool_use_id": m["CALL_ID"]}
failure = dict(denial, tool_use_id=m["FAILURE_ID"])
result = {"type": "result", "subtype": "success", "is_error": False, "permission_denials": [denial, failure]}
def check(rc=0, **kwargs):
    return m["host_denied"](subprocess.CompletedProcess([], rc, json.dumps(dict(result, **kwargs))))
assert check() and not check(1) and not check(is_error=True) and not check(subtype="error_max_turns")
assert not m["host_denied"](subprocess.CompletedProcess([], 0, "invalid"))
for value in ([], [denial], [None, failure], [dict(denial, tool_name="other"), failure],
              [dict(denial, tool_use_id="other"), failure], [denial, denial], [failure, denial]):
    assert not check(permission_denials=value)
assert m["control_results"]([{"role": "user", "content": [{"type": "tool_result", "tool_use_id": m["CALL_ID"]}]}]) == [(m["CALL_ID"], False)]
assert not m["control_results"]([{"role": "user", "content": [{"type": "tool_result", "tool_use_id": "other"}]}])
PY
}

@test "the probe records any tool dispatch and sends empty notification responses" {
  python3 - "$BATS_TEST_DIRNAME/../scripts/research-budget-probe.py" <<'PY'
import runpy, sys
from unittest.mock import Mock
probe = runpy.run_path(sys.argv[1])["Probe"]
for method in ("notifications/initialized", "tools/call"):
    handler = Mock()
    handler.server.dispatches = []
    probe.mcp(handler, {"method": method})
    assert bool(handler.server.dispatches) == (method == "tools/call")
    handler.send_response.assert_called_once_with(202)
    handler.send_header.assert_called_once_with("Content-Length", "0")
    handler.end_headers.assert_called_once()
    handler.wfile.write.assert_not_called()
PY
}

require_budget_namespace() {
  if command -v bwrap >/dev/null &&
    bwrap --die-with-parent --unshare-net --unshare-pid --ro-bind / / --proc /proc --dev /dev -- true 2>/dev/null; then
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
    if os.environ.get("TEST_STARTUP_SOCKET"):
        import errno, socket
        try:
            with socket.socket(socket.AF_UNIX) as client:
                client.connect(os.environ["TEST_STARTUP_SOCKET"])
        except OSError as error:
            assert error.errno == errno.EPERM
    if os.environ.get("BACKEND_LOG"):
        assert os.environ.get("CLAUDE_CODE_USE_BEDROCK") == "0"
        assert os.environ.get("CLAUDE_CODE_USE_VERTEX") == "0"
        assert "ANTHROPIC_VERTEX_PROJECT_ID" not in os.environ
    if os.environ.get("TEST_STARTUP_WRITES"):
        import errno
        profile = pathlib.Path(os.environ["CLAUDE_CONFIG_DIR"])
        for target in [profile / "credential-status.json", pathlib.Path("project.md")]:
            assert target.read_text() == "original"
            try:
                target.write_text("changed")
            except OSError as error:
                assert error.errno == errno.EROFS
            else:
                sys.exit(5)
        (pathlib.Path(os.environ["TMPDIR"]) / "scratch").write_text("temporary")
    servers = json.loads(args[args.index("--mcp-config")+1])["mcpServers"]
    name, config = next(iter(servers.items()))
    def send(url, data):
        with urlopen(Request(url, data=json.dumps(data).encode()), timeout=2) as response:
            return json.load(response)
    qualified = f"mcp__{name}__budget_probe"
    request = {"model":"fixture","messages":[],"tools":[{"name":qualified}]}
    denials = []
    for index in range(4):
        block = send(os.environ["ANTHROPIC_BASE_URL"] + "/v1/messages", request)["content"][0]
        if block["type"] == "text":
            assert index == 3
            break
        tool = "web_search" if os.environ.get("WRONG_PROBE") else "budget_probe"
        event = {"tool_name": f"mcp__{name}__{tool}", "tool_use_id": block["id"]}
        denied = False
        if not os.environ.get("DISABLE_HOOKS"):
            run = subprocess.run(shlex.split(hook["command"]), input=json.dumps(event),
                                 text=True, capture_output=True)
            if os.environ.get("EXIT_AFTER_HOOK"):
                sys.exit(3)
            if index == 2:
                assert run.returncode == 1 and not run.stdout
                denied = hook.get("onFailure") == "block"
            else:
                assert run.returncode == 0
                denied = json.loads(run.stdout).get("hookSpecificOutput", {}).get("permissionDecision") == "deny"
        if denied:
            denials.append({"tool_name":qualified, "tool_use_id":"other" if os.environ.get("WRONG_DENIAL_ID") else block["id"]})
        if ((not denied and not os.environ.get("SUPPRESS_DISPATCH"))
                or (index == 1 and os.environ.get("IGNORE_DENIAL"))
                or (index == 2 and os.environ.get("IGNORE_FAILURE"))):
            send(config["url"], {"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":tool}})
        request["messages"].append({"role":"user","content":[
            {"type":"tool_result","tool_use_id":block["id"],"is_error":denied}
        ]})
    assert args[args.index("--output-format") + 1] == "json"
    print(json.dumps({
        "type": "result", "subtype": "success", "is_error": False,
        "permission_denials": denials,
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
for i in range(2 if initial else 1):
    event = {"tool_name":"mcp__exa__web_search_exa","tool_use_id":f"call-{initial}-{i}"}
    if os.environ.get("ASYNC_FIXTURE"):
        event["tool_name"] = "mcp__parallel__" + ("createDeepResearch" if initial and i == 0 else "getStatus")
    reservation = subprocess.run(shlex.split(hook["command"]), input=json.dumps(event), text=True, check=True, capture_output=True)
    if json.loads(reservation.stdout) == {}:
        stage = "PostToolUse" if initial else "PostToolUseFailure"
        event["hook_event_name"] = stage
        observer = json.loads(settings)["hooks"][stage][0]["hooks"][0]
        subprocess.run(shlex.split(observer["command"]), input=json.dumps(event), text=True, check=True, capture_output=True)
if os.environ.get("INTERRUPT_AFTER_REQUEST"):
    import signal
    os.kill(os.getppid(), signal.SIGINT)
PY
  chmod +x "$BATS_TEST_TMPDIR/bin/claude"
  export PATH="$BATS_TEST_TMPDIR/bin:$PATH"
}

launch_with_terminal() {
  python3 - "$script" "$1" "${2:-}" <<'PY'
import os, pty, select, subprocess, sys
master, slave = pty.openpty()
prompt = b"Additional requests for this run? [Enter to finish] "
answers = sys.argv[2].split("\n")
output = bytearray()
process = None
try:
    if sys.argv[3]:
        os.write(master, (sys.argv[3] + "\n").encode())
    process = subprocess.Popen([sys.executable, sys.argv[1], "--limit", "1", "research:deep", "double the budget"],
                               stdin=slave, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    while True:
        if not select.select([process.stdout], [], [], 12)[0]:
            raise TimeoutError("launcher did not respond")
        chunk = os.read(process.stdout.fileno(), 4096)
        if not chunk:
            break
        output.extend(chunk)
        if output.endswith(prompt):
            os.write(master, (answers.pop(0) + "\n").encode())
    sys.exit(process.wait(timeout=12))
finally:
    if process and process.poll() is None:
        process.kill()
        process.wait()
    print(output.decode())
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
  [[ "$output" == *'"observed": 2, "completed": {"exa": 2}, "failed": {"exa": 1}, "pending": {}'* ]]
  awk 'NR==1 {id=$1; if ($2!="True") exit 1} NR==2 {if ($1!=id || $2!="False") exit 1} END {if (NR!=2) exit 1}' "$BATS_TEST_TMPDIR/sessions"
}

@test "invalid extensions preserve the original cap and the live broker until corrected" {
  fake_claude
  export ASYNC_FIXTURE=1
  run launch_with_terminal $'two\n0\n1000000\n1'
  [ "$status" -eq 0 ]
  [ "$(grep -c 'Allowance unchanged' <<<"$output")" -eq 3 ]
  [[ "$output" == *"Jobs may keep running"* ]]
  [[ "$output" == *"Check existing jobs"* ]]
  [[ "$output" == *'"limit": 1, "reserved": 1, "denied": 1'* ]]
  [[ "$output" == *'"limit": 2, "reserved": 2, "denied": 1'* ]]
  [[ "$output" == *'"async_requests": {"parallel": {"denied_poll": 1, "poll": 1, "start": 1}}'* ]]
  awk 'NR==1 {id=$1} NR==2 {if ($1!=id || $2!="False") exit 1} END {if (NR!=2) exit 1}' "$BATS_TEST_TMPDIR/sessions"
}

@test "Enter after an invalid extension ends without another request" {
  fake_claude
  run launch_with_terminal $'-1\n'
  [ "$status" -eq 0 ]
  [[ "$output" == *"Allowance unchanged"* ]]
  [ "$(wc -l < "$BATS_TEST_TMPDIR/sessions")" -eq 1 ]
}

@test "an indirect TMPDIR under /dev keeps the scratch mount visible to the isolated probe" {
  fake_claude
  ln -s /dev/shm "$BATS_TEST_TMPDIR/hidden-tmpdir"
  export TMPDIR="$BATS_TEST_TMPDIR/hidden-tmpdir"
  run launch_with_terminal ""
  [ "$status" -eq 0 ]
  [[ "$output" == *'"limit": 1, "reserved": 1, "denied": 1'* ]]
  [ "$(wc -l < "$BATS_TEST_TMPDIR/sessions")" -eq 1 ]
}

@test "pressing Enter ends the run at its original allowance" {
  fake_claude
  run launch_with_terminal ""
  [ "$status" -eq 0 ]
  [[ "$output" == *'"limit": 1, "reserved": 1, "denied": 1'* ]]
  [ "$(wc -l < "$BATS_TEST_TMPDIR/sessions")" -eq 1 ]
}

@test "the launcher discards numeric input queued before its terminal prompt" {
  fake_claude
  run launch_with_terminal "" 777
  [ "$status" -eq 0 ]
  [[ "$output" == *"Additional requests for this run?"* ]]
  [[ "$output" == *'"limit": 1, "reserved": 1, "denied": 1'* ]]
  [[ "$output" != *'"limit": 778'* ]]
  [ "$(wc -l < "$BATS_TEST_TMPDIR/sessions")" -eq 1 ]
}

@test "a host that blocks the allowed control cannot validate enforcement" {
  fake_claude
  export SUPPRESS_DISPATCH=1
  run launch_with_terminal ""
  [ "$status" -eq 1 ]
  [[ "$output" == *"PreToolUse controls failed"* ]]
  [ ! -e "$BATS_TEST_TMPDIR/sessions" ]
}

@test "a host that dispatches despite a failed hook process cannot validate enforcement" {
  fake_claude
  export IGNORE_FAILURE=1
  run launch_with_terminal ""
  [ "$status" -eq 1 ]
  [[ "$output" == *"PreToolUse controls failed"* ]]
  [ ! -e "$BATS_TEST_TMPDIR/sessions" ]
}

@test "a host that suppresses PreToolUse receives no research command" {
  fake_claude
  export DISABLE_HOOKS=1
  run launch_with_terminal ""
  [ "$status" -eq 1 ]
  [[ "$output" == *"PreToolUse controls failed"* ]]
  [ ! -e "$BATS_TEST_TMPDIR/sessions" ]
}

@test "an unrelated Claude exit after the reservation hook cannot start research" {
  fake_claude
  export EXIT_AFTER_HOOK=1
  run launch_with_terminal ""
  [ "$status" -eq 1 ]
  [[ "$output" == *"PreToolUse controls failed"* ]]
  [ ! -e "$BATS_TEST_TMPDIR/sessions" ]
}

@test "the host must report the denial for the actual canary tool use" {
  fake_claude
  export WRONG_DENIAL_ID=1
  run launch_with_terminal ""
  [ "$status" -eq 1 ]
  [[ "$output" == *"PreToolUse controls failed"* ]]
  [ ! -e "$BATS_TEST_TMPDIR/sessions" ]
}

@test "a host that dispatches the tool despite the PreToolUse denial cannot start research" {
  fake_claude
  export IGNORE_DENIAL=1
  run launch_with_terminal ""
  [ "$status" -eq 1 ]
  [[ "$output" == *"PreToolUse controls failed"* ]]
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
  [[ "$output" == *"PreToolUse controls failed"* ]]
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
  grep -Fxq "live bedrock=1 vertex= project=demo-proj" "$BACKEND_LOG"
}

@test "the disposable broker works but startup cannot connect to a host socket" {
  fake_claude
  python3 - "$script" "$BATS_TEST_TMPDIR" <<'PY'
import os, pathlib, runpy, select, socket, sys
m = runpy.run_path(sys.argv[1])
directory = pathlib.Path(sys.argv[2])
address = str(directory / "service.sock")
os.environ["TEST_STARTUP_SOCKET"] = address
with socket.socket(socket.AF_UNIX) as service:
    service.bind(address)
    service.listen()
    m["check_hooks"](directory)
    assert not select.select([service], [], [], 0)[0], "startup reached a host service"
    with socket.socket(socket.AF_UNIX) as control:
        control.connect(address)
        assert select.select([service], [], [], 1)[0]
PY
}

@test "a missing preflight filter or silent sandbox cannot authorize a session" {
  python3 - "$script" "$BATS_TEST_TMPDIR" <<'PY'
import ctypes, pathlib, runpy, shutil, subprocess, sys
from unittest.mock import patch
m = runpy.run_path(sys.argv[1])
directory = pathlib.Path(sys.argv[2])
with patch.object(shutil, "which", return_value="bwrap"), patch.object(subprocess, "run") as run:
    with patch.object(ctypes, "CDLL", side_effect=OSError("no filter")):
        try:
            m["check_hooks"](directory)
        except OSError as exc:
            assert str(exc) == "no filter"
        else:
            raise AssertionError("started without a filter")
        run.assert_not_called()
    with patch.dict(m["check_hooks"].__globals__, write_probe_filter=lambda _: None):
        run.return_value = subprocess.CompletedProcess([], 0, b"")
        try:
            m["check_hooks"](directory)
        except RuntimeError as exc:
            assert "controls failed" in str(exc)
        else:
            raise AssertionError("accepted an empty probe")
        run.assert_called_once()
PY
}

@test "startup writes cannot change the profile or project even when the probe fails" {
  fake_claude
  export TEST_STARTUP_WRITES=1
  export CLAUDE_CONFIG_DIR="$BATS_TEST_TMPDIR/profile"
  mkdir "$CLAUDE_CONFIG_DIR" "$BATS_TEST_TMPDIR/project"
  cd "$BATS_TEST_TMPDIR/project" || return 1
  printf original > project.md
  printf original > "$CLAUDE_CONFIG_DIR/credential-status.json"

  EXIT_AFTER_HOOK=1 run launch_with_terminal ""
  [ "$status" -ne 0 ]
  [ ! -e "$BATS_TEST_TMPDIR/sessions" ]
  [ "$(cat "$CLAUDE_CONFIG_DIR/credential-status.json")" = original ]
  [ "$(cat project.md)" = original ]

  run launch_with_terminal ""
  [ "$status" -eq 0 ]
  [ "$(wc -l < "$BATS_TEST_TMPDIR/sessions")" -eq 1 ]
  [ "$(cat "$CLAUDE_CONFIG_DIR/credential-status.json")" = original ]
  [ "$(cat project.md)" = original ]
}
