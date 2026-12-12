#!/usr/bin/env python3
"""Probe installed Claude plugin frontmatter using only a loopback Messages server."""

import hashlib
import hmac
import json
import os
import re
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

try:
    import yaml
except ImportError:
    sys.exit("The frontmatter smoke needs PyYAML to validate the fixture definitions.")

CHILD = "YELLOW_TEST_CHILD_20B5"
RULE = "YELLOW_TEST_PROJECT_RULE_957E"
ARGUMENT = "YELLOW_TEST_ARG_2CE8"
READ_MARKERS = ("YELLOW_FIXTURE_FIRST_1357", "YELLOW_FIXTURE_SECOND_2468")


def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        value if isinstance(value, str) else json.dumps(value), encoding="utf-8"
    )


def command_definition(source, command):
    # Re-emit only the static metadata this experiment measures, so a YAML
    # spelling recognized differently by two parsers cannot reach the host.
    check(source.startswith("---\n"), f"{command}: missing frontmatter")
    head, separator, body = source[4:].partition("\n---\n")
    check(separator, f"{command}: missing frontmatter delimiter")
    metadata = yaml.safe_load(head)
    permitted = {"name", "description", "allowed-tools", "model", "argument-hint"}
    check(
        isinstance(metadata, dict) and set(metadata) <= permitted,
        f"{command}: unsupported command frontmatter",
    )
    check(
        metadata.get("name") == command
        and metadata.get("model") in {"haiku", "sonnet"},
        f"{command}: unexpected command identity or model",
    )
    check(
        all(
            isinstance(metadata.get(key, ""), str)
            for key in ("description", "argument-hint")
        ),
        f"{command}: invalid description or argument hint",
    )
    tools = metadata.get("allowed-tools")
    check(
        isinstance(tools, list)
        and all(
            isinstance(tool, str) and re.fullmatch(r"[A-Za-z]+", tool) for tool in tools
        ),
        f"{command}: unsupported tool declaration",
    )
    # These six tested bodies are static. Refuse dynamic interpolation anywhere
    # in the file, including multi-line inline-shell forms.
    check(
        not re.search(r"!\s*`", source),
        f"{command}: dynamic command content requires its own fixture",
    )
    return metadata, body


TURN_LIMIT_RE = re.compile(
    r"\b(?:stopped at its 1-turn limit|reached max turns \(1\))", re.I
)
BASE_METADATA = {
    "name": "probe",
    "version": "1.0.0",
    "description": "Local runtime probe.",
}
TARGET_COMMANDS = [
    ("ci", "diagnose"),
    ("ci", "setup-runner-targets"),
    ("ci", "setup-self-hosted"),
    ("ci", "status"),
    ("debt", "status"),
    ("semgrep", "status"),
]


def _write_agent_fixtures(plugin):
    for name, field in [
        ("control", ""),
        ("cap", "maxTurns: 1\n"),
        ("omit", "omitClaudeMd: true\n"),
    ]:
        write(
            plugin / f"agents/{name}.md",
            (
                f"---\nname: {name}\ndescription: Read the fixture.\ntools: Read\n"
                f"model: haiku\nbackground: false\n{field}---\n{CHILD}\nRead both fixtures.\n"
            ),
        )


def _write_command_variants(marketplace, repo):
    command_rows = []
    for namespace, name in TARGET_COMMANDS:
        relative = Path(namespace, name + ".md")
        source = (repo / "plugins" / f"yellow-{namespace}" / "commands" / relative).read_text(encoding="utf-8")
        command = f"{namespace}:{name}"
        baseline, body = command_definition(source, command)
        heading = next((line for line in body.splitlines() if line.startswith("# ")), None)
        check(heading, f"{command}: missing top-level heading")
        command_rows.append((command, baseline["model"], heading))
        for profile in ("direct", "forked"):
            meta = dict(baseline)
            if profile == "forked":
                meta.update(context="fork", background=False)
            header = yaml.safe_dump(meta, sort_keys=False, width=4096)
            write(marketplace / profile / "commands" / relative, f"---\n{header}---\n{body}")
    return command_rows


def _register_marketplace(marketplace, cli):
    entries = [dict(BASE_METADATA, source="./plugin")]
    for profile in ("direct", "forked"):
        meta = dict(BASE_METADATA, name=profile)
        write(marketplace / profile / ".claude-plugin/plugin.json", meta)
        entries.append(dict(meta, source=f"./{profile}"))
    write(
        marketplace / ".claude-plugin/marketplace.json",
        {"name": "local-probes", "owner": {"name": "Fixture"}, "plugins": entries},
    )
    cli(["plugin", "marketplace", "add", str(marketplace)])
    for entry in entries:
        cli(["plugin", "install", entry["name"] + "@local-probes", "--scope", "user"])


def install_fixture(base, cli):
    marketplace = base / "market"
    plugin = marketplace / "plugin"
    write(plugin / ".claude-plugin/plugin.json", BASE_METADATA)
    _write_agent_fixtures(plugin)
    repo = Path(__file__).resolve().parents[3]
    command_rows = _write_command_variants(marketplace, repo)
    _register_marketplace(marketplace, cli)
    return command_rows


def message_events(model, block, index):
    tool = block["type"] == "tool_use"
    usage = {"input_tokens": 100, "output_tokens": 8}
    message = {
        "id": f"msg_fixture_{index}",
        "type": "message",
        "role": "assistant",
        "model": model,
        "content": [],
        "stop_reason": None,
        "stop_sequence": None,
        "usage": usage,
    }
    if tool:
        start = dict(block, input={})
        delta = {"type": "input_json_delta", "partial_json": json.dumps(block["input"])}
    else:
        start = dict(block, text="")
        delta = {"type": "text_delta", "text": block["text"]}
    steps = [
        ("message_start", {"message": message}),
        ("content_block_start", {"index": 0, "content_block": start}),
        ("content_block_delta", {"index": 0, "delta": delta}),
        ("content_block_stop", {"index": 0}),
        (
            "message_delta",
            {
                "delta": {
                    "stop_reason": "tool_use" if tool else "end_turn",
                    "stop_sequence": None,
                },
                "usage": usage,
            },
        ),
        ("message_stop", {}),
    ]
    return "".join(
        f"event: {name}\ndata: {json.dumps(dict(type=name, **v))}\n\n"
        for name, v in steps
    )


MAX_BODY = 2 * 1024 * 1024


class LocalServer(HTTPServer):
    # A single request handler serializes tool IDs and limits concurrent reads.
    def __init__(self):
        self.key = secrets.token_urlsafe(32)
        self.agent = None
        self.command = None
        self.fixtures = []
        self.reset_turn()
        super().__init__(("127.0.0.1", 0), Messages)

    def reset_turn(self):
        self.rows = []
        self.agent_results = []
        self.delegated = False
        self.replies = {}

    def get_request(self):
        connection, address = super().get_request()
        connection.settimeout(5)
        return connection, address


def _flatten_tool_content(content):
    if isinstance(content, str):
        return content
    if not isinstance(content, list):
        return ""
    parts = [
        b["text"] for b in content
        if isinstance(b, dict) and b.get("type") == "text" and isinstance(b.get("text"), str)
    ]
    return "\n".join(parts)


def _read_succeeded(messages, number):
    # Claude may append a system budget reminder after the tool result. Only
    # the latest user message can acknowledge this specific scripted Read.
    message = next((m for m in reversed(messages) if isinstance(m, dict) and m.get("role") == "user"), {})
    content = message.get("content")
    if not isinstance(content, list):
        return False
    matches = [
        b for b in content
        if isinstance(b, dict) and b.get("type") == "tool_result"
        and b.get("tool_use_id") == f"toolu_read_{number}"
    ]
    return (
        len(matches) == 1
        and not matches[0].get("is_error")
        and READ_MARKERS[number - 1] in _flatten_tool_content(matches[0].get("content"))
    )


def _command_evidence(messages, heading):
    """Look for the argument in the expansion, not the slash invocation."""
    if not heading:
        return False, False
    for msg in reversed(messages):
        if msg.get("role") != "user":
            continue
        content = msg.get("content")
        if isinstance(content, str):
            content = [{"type": "text", "text": content}]
        for part in content or []:
            if part.get("type") != "text":
                continue
            lines = part.get("text", "").splitlines()
            if heading not in lines:
                continue
            # The CLI substitutes $ARGUMENTS or appends an ARGUMENTS line.
            body = "\n".join(lines[lines.index(heading) + 1:])
            body = re.sub(r"<command-args>.*?</command-args>", "", body, flags=re.S)
            return True, bool(re.search(rf"\b{re.escape(ARGUMENT)}\b", body))
    return False, False


class Messages(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def _valid_length(self):
        if self.path.partition("?")[0] != "/v1/messages":
            self.send_error(404)
            return None
        if not hmac.compare_digest(
            self.headers.get("x-api-key", "").encode(), self.server.key.encode()
        ):
            self.send_error(403)
            return None
        length = self.headers.get("Content-Length") or ""
        if not re.fullmatch(r"[0-9]{1,10}", length) or not 0 < int(length) <= MAX_BODY:
            self.send_error(413)
            return None
        return int(length)

    def _read_request(self, length):
        try:
            request = json.loads(self.rfile.read(length))
        except (ValueError, TimeoutError):
            self.send_error(400)
            return None
        if isinstance(request, dict) and isinstance(request.get("model"), str) and isinstance(
            request.get("messages"), list
        ):
            return request
        self.send_error(400)
        return None

    def _request_key(self, request):
        body = [request.get(f) for f in ("model", "system", "messages", "tools")]
        return hashlib.sha256(json.dumps(body, sort_keys=True).encode()).digest()

    def _write_sse(self, payload):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_POST(self):
        length = self._valid_length()
        if length is None:
            return
        request = self._read_request(length)
        if request is None:
            return
        key = self._request_key(request)
        if key not in self.server.replies:
            self.server.replies[key] = self.reply(request)
        self._write_sse(self.server.replies[key])

    def _record_msg_delegate_results(self, msg):
        content = msg.get("content")
        if msg.get("role") != "user" or not isinstance(content, list):
            return
        for block in content:
            if isinstance(block, dict) and block.get("type") == "tool_result" and block.get("tool_use_id") == "toolu_delegate":
                self.server.agent_results.append({
                    "is_error": bool(block.get("is_error")),
                    "content": _flatten_tool_content(block.get("content")),
                })

    def _record_agent_results(self, request_messages):
        for msg in request_messages:
            if isinstance(msg, dict):
                self._record_msg_delegate_results(msg)

    def _should_delegate(self, tools, messages):
        if not self.server.agent or self.server.delegated:
            return False
        return "Agent" in tools and "Launch the test agent" in messages

    def _choose_reply_block(self, request, child_turn, messages):
        tools = {t.get("name") for t in request.get("tools", [])}
        if 1 <= child_turn <= len(READ_MARKERS):
            return {
                "type": "tool_use",
                "id": f"toolu_read_{child_turn}",
                "name": "Read",
                "input": {"file_path": str(self.server.fixtures[child_turn - 1])},
            }
        if self._should_delegate(tools, messages):
            self.server.delegated = True
            return {
                "type": "tool_use",
                "id": "toolu_delegate",
                "name": "Agent",
                "input": {
                    "subagent_type": f"probe:{self.server.agent}",
                    "description": "Read fixture",
                    "prompt": "Read both fixtures.",
                    "run_in_background": False,
                },
            }
        return {"type": "text", "text": "fixture complete"}

    def reply(self, request):
        system = json.dumps(request.get("system"))
        messages = json.dumps(request["messages"])
        child = CHILD in system
        child_turn = 1 + sum(row["child"] for row in self.server.rows) if child else 0
        read_ok = child_turn <= 1 or (
            child_turn <= len(READ_MARKERS) + 1
            and _read_succeeded(request["messages"], child_turn - 1)
        )
        if not child:
            self._record_agent_results(request["messages"])
        if read_ok:
            block = self._choose_reply_block(request, child_turn, messages)
        else:
            block = {"type": "text", "text": "fixture read failed"}
        command, argument = _command_evidence(request["messages"], self.server.command)
        self.server.rows.append({
            "model": request["model"],
            "child": child,
            "read_ok": read_ok,
            "command": command,
            "argument": argument,
            "followup": "Continue the fixture." in messages,
            "rule": RULE in messages or RULE in system,
        })
        return message_events(request["model"], block, len(self.server.rows)).encode()


def check(condition, message):
    if not condition:
        raise RuntimeError(message)


def build_git_env(base):
    home = base / "home"
    home.mkdir(parents=True, exist_ok=True)
    gitconfig = base / "gitconfig"
    gitconfig.write_text("", encoding="utf-8")
    return {
        "PATH": os.environ["PATH"],
        "HOME": str(home),
        "LANG": "C.UTF-8",
        "GIT_CONFIG_NOSYSTEM": "1",
        "GIT_CONFIG_GLOBAL": str(gitconfig),
    }


def init_isolated_repo(base, work):
    git_env = build_git_env(base)
    template = base / "git-template"
    template.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        ["git", "init", "-q", f"--template={template}", str(work)],
        env=git_env,
        check=True,
    )
    resolved = subprocess.run(
        ["git", "-C", str(work), "rev-parse", "--path-format=absolute", "--git-dir"],
        env=git_env,
        capture_output=True,
        text=True,
        check=True,
    ).stdout.strip()
    check(
        Path(resolved).resolve() == (work / ".git").resolve(),
        f"Git metadata escaped fixture worktree: {resolved}",
    )
    return git_env


def build_claude_env(base, server, git_env):
    return {
        **git_env,
        "CLAUDE_CONFIG_DIR": str(base / "config"),
        "XDG_CONFIG_HOME": str(base / "xdg"),
        "XDG_CACHE_HOME": str(base / "cache"),
        "XDG_DATA_HOME": str(base / "data"),
        "XDG_STATE_HOME": str(base / "state"),
        "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1",
        "DISABLE_AUTOUPDATER": "1",
        "ANTHROPIC_API_KEY": server.key,
        "ANTHROPIC_BASE_URL": f"http://127.0.0.1:{server.server_port}",
        "HTTP_PROXY": "http://127.0.0.1:9",
        "HTTPS_PROXY": "http://127.0.0.1:9",
        "NO_PROXY": "127.0.0.1,localhost",
    }


def make_cli(work, env, secret_key):
    def cli(args):
        process = subprocess.run(
            ["claude", *args],
            cwd=work,
            env=env,
            capture_output=True,
            text=True,
            timeout=60,
        )
        if process.returncode:
            details = (process.stderr + "\n" + process.stdout).replace(secret_key, "[redacted]")
            raise RuntimeError(f"claude exited {process.returncode}: {details[-4096:].strip()}")
        return process.stdout

    return cli


def make_turn(cli, server):
    def turn(prompt, session=None):
        server.reset_turn()
        args = [
            "-p", "--max-turns", "7", "--max-budget-usd", "1", "--effort", "low",
            "--strict-mcp-config", "--tools", "Read,Agent,Skill",
            "--allowedTools", "Read,Agent,Skill", "--output-format", "json",
            *(["--resume", session] if session else ["--model", "opus"]),
        ]
        result = json.loads(cli([*args, "--", prompt]))
        check(not result.get("is_error"), "Claude returned an error")
        return result, server.rows.copy()

    return turn


def _verify_child_rows(agent, count, include, rows):
    children = [r for r in rows if r["child"]]
    check(all(r.get("read_ok") for r in children[1:]), f"{agent}: missing or failed Read")
    check(
        len(children) == count and all(r["rule"] == include for r in children),
        f"{agent}: expected {count} child turns, project rules present={include}, saw {children}",
    )
    check(all("haiku" in r["model"] for r in children), f"{agent}: wrong child model")
    check(any(r["rule"] and not r["child"] for r in rows), f"{agent}: missing lead control")


def _verify_delegate_result(agent, agent_results):
    check(bool(agent_results), f"{agent}: missing Agent tool_result")
    last = agent_results[-1]
    if agent == "cap":
        check(
            not last["is_error"]
            and "fixture complete" not in last["content"]
            and TURN_LIMIT_RE.search(last["content"]),
            "cap: expected turn-limit exhaustion outcome",
        )
        return
    check(
        not last["is_error"] and "fixture complete" in last["content"],
        f"{agent}: expected successful child handback",
    )


def verify_agent_outcome(agent, count, include, rows, agent_results):
    _verify_child_rows(agent, count, include, rows)
    _verify_delegate_result(agent, agent_results)


def _run_agent_cases(server, turn):
    server.command = None
    for agent, count, include in [("control", 3, True), ("cap", 1, True), ("omit", 3, False)]:
        server.agent = agent
        _, rows = turn("Launch the test agent.")
        verify_agent_outcome(agent, count, include, rows, server.agent_results)
        print(f"{agent}: {count} child turns, project marker present={include}", flush=True)


def _verify_profile_turn(command, model, kind, turn):
    opener, initial = turn("Warm up the fixture conversation.")
    check(any("opus" in r["model"] for r in initial), "Main model missing on warm-up")
    session_id = opener.get("session_id")
    check(session_id, "Missing parent session after warm-up")
    result, rows = turn(f"/{kind}:{command} {ARGUMENT}", session_id)
    check(result.get("session_id") == session_id, f"{command} {kind}: replaced parent session")
    calls = [r for r in rows if r["command"] and r["argument"]]
    check(len(calls) == 1 and model in calls[0]["model"], f"{command} {kind}: {rows}")
    expected = 1 if kind == "direct" else 0
    check(result.get("num_turns") == expected, f"{command} {kind}: wrong main turn count")
    _check_followup_model(command, kind, expected, calls[0]["model"], session_id, turn)


def _check_followup_model(command, kind, expected, cmd_model, session_id, turn):
    result, rows = turn("Continue the fixture.", session_id)
    followup = [r for r in rows if r["followup"] and not r["child"]]
    check(result.get("session_id") == session_id and len(followup) == 1,
          f"{command} {kind}: expected one resumed follow-up")
    if kind == "forked":
        check("opus" in followup[0]["model"], "Fork changed the follow-up model")
    else:
        check(followup[0]["model"] == cmd_model, "Direct command lost its follow-up model")
    print(
        f"{command} {kind}: main turns={expected}, command={cmd_model}, follow-up={followup[-1]['model']}",
        flush=True,
    )


def _verify_command_case(command, model, heading, server, turn):
    server.command = heading
    for kind in ("direct", "forked"):
        _verify_profile_turn(command, model, kind, turn)


def run(base, server):
    work = base / "workspace"
    write(work / "CLAUDE.md", RULE)
    server.fixtures = []
    for number, marker in enumerate(READ_MARKERS, start=1):
        path = work / f"fixture-{number}.txt"
        write(path, marker + "\n")
        server.fixtures.append(path)
    write(base / "config/settings.json", {"model": "opus"})
    git_env = init_isolated_repo(base, work)
    env = build_claude_env(base, server, git_env)
    cli = make_cli(work, env, server.key)
    turn = make_turn(cli, server)
    print(cli(["--version"]).strip(), flush=True)
    command_rows = install_fixture(base, cli)
    _run_agent_cases(server, turn)
    server.agent = None
    for command, model, heading in command_rows:
        _verify_command_case(command, model, heading, server, turn)


def isolated_smoke():
    # A fresh HOME does not exclude system-managed hooks. Start with an empty
    # root and network namespace, exposing only tools and the fixture sources.
    claude = shutil.which("claude")
    if not claude or not shutil.which("bwrap"):
        sys.exit("The isolated smoke needs Linux, bubblewrap and native Claude Code.")
    script = Path(__file__).resolve()
    repo = script.parents[3]
    args = [
        "--unshare-all", "--die-with-parent",
        "--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp",
        "--symlink", "usr/bin", "/bin",
        "--ro-bind", str(Path(claude).resolve()), "/runtime/claude",
        "--ro-bind", str(script), "/sample/scripts/eval/frontmatter/smoke.py",
    ]
    for library in ("/usr/bin", "/usr/lib", "/usr/lib64", "/lib", "/lib64", "/usr/share/git-core"):
        if Path(library).is_dir():
            args.extend(["--ro-bind", library, library])
    for namespace, name in TARGET_COMMANDS:
        path = Path("plugins", f"yellow-{namespace}", "commands", namespace, name + ".md")
        source = repo / path
        check(source.is_file() and source.resolve() == source, f"Invalid fixture path: {path}")
        args.extend(["--ro-bind", str(source), str(Path("/sample") / path)])
    args.extend([
        "--chdir", "/sample", "--clearenv",
        "--setenv", "PATH", "/runtime:/usr/bin:/bin",
        "--setenv", "HOME", "/tmp",
        "--setenv", "LANG", "C.UTF-8",
        "--", "/usr/bin/python3", "-B", "scripts/eval/frontmatter/smoke.py", "--inside",
    ])
    return subprocess.run(["bwrap", *args], check=False).returncode


if __name__ == "__main__":
    if sys.argv[1:] != ["--inside"]:
        sys.exit(isolated_smoke())
    check(
        Path(__file__).resolve() == Path("/sample/scripts/eval/frontmatter/smoke.py")
        and not Path("/etc/claude-code").exists()
        and [name for _, name in socket.if_nameindex()] == ["lo"],
        "The smoke requires a disposable loopback-only environment.",
    )
    with tempfile.TemporaryDirectory(prefix="yellow-frontmatter-") as tmp:
        with LocalServer() as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            try:
                run(Path(tmp), server)
            finally:
                server.shutdown()
