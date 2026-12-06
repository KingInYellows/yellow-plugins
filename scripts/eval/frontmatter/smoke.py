#!/usr/bin/env python3
"""Probe installed Claude plugin frontmatter using only a loopback Messages server."""

import hashlib
import hmac
import json
import os
import re
import secrets
import shutil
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


def install_fixture(base, cli):
    marketplace = base / "market"
    plugin = marketplace / "plugin"
    metadata = {
        "name": "probe",
        "version": "1.0.0",
        "description": "Local runtime probe.",
    }
    write(plugin / ".claude-plugin/plugin.json", metadata)
    for name, field in [
        ("control", ""),
        ("cap", "maxTurns: 1\n"),
        ("omit", "omitClaudeMd: true\n"),
    ]:
        write(
            plugin / f"agents/{name}.md",
            (
                f"---\nname: {name}\ndescription: Read the fixture.\ntools: Read\n"
                f"model: haiku\n{field}---\n{CHILD}\nRead the supplied fixture.\n"
            ),
        )
    command_rows = []
    repo = Path(__file__).resolve().parents[3]
    commands = [
        ("ci", "diagnose"),
        ("ci", "setup-runner-targets"),
        ("ci", "setup-self-hosted"),
        ("ci", "status"),
        ("debt", "status"),
        ("semgrep", "status"),
    ]
    for namespace, name in commands:
        relative = Path(namespace, name + ".md")
        path = repo / "plugins" / ("yellow-" + namespace) / "commands" / relative
        source = path.read_text(encoding="utf-8")
        command = f"{namespace}:{name}"
        baseline, body = command_definition(source, command)
        heading = next(line for line in body.splitlines() if line.startswith("# "))
        command_rows.append((command, baseline["model"], heading))
        for profile in ("direct", "forked"):
            metadata_for_profile = dict(baseline)
            if profile == "forked":
                metadata_for_profile.update(context="fork", background=False)
            header = yaml.safe_dump(metadata_for_profile, sort_keys=False, width=4096)
            write(
                marketplace / profile / "commands" / relative,
                f"---\n{header}---\n{body}",
            )

    entries = [dict(metadata, source="./plugin")]
    for profile in ("direct", "forked"):
        meta = dict(metadata, name=profile)
        write(marketplace / profile / ".claude-plugin/plugin.json", meta)
        entries.append(dict(meta, source=f"./{profile}"))
    write(
        marketplace / ".claude-plugin/marketplace.json",
        {
            "name": "local-probes",
            "owner": {"name": "Fixture"},
            "plugins": entries,
        },
    )
    cli(["plugin", "marketplace", "add", str(marketplace)])
    for entry in entries:
        cli(["plugin", "install", entry["name"] + "@local-probes", "--scope", "user"])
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
        self.reset_turn()
        super().__init__(("127.0.0.1", 0), Messages)

    def reset_turn(self):
        self.rows = []
        self.delegated = False
        self.replies = {}

    def get_request(self):
        connection, address = super().get_request()
        connection.settimeout(5)
        return connection, address


class Messages(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        if self.path.partition("?")[0] != "/v1/messages":
            self.send_error(404)
            return
        if not hmac.compare_digest(
            self.headers.get("x-api-key", "").encode(), self.server.key.encode()
        ):
            self.send_error(403)
            return
        length = self.headers.get("Content-Length") or ""
        if not re.fullmatch(r"[0-9]{1,10}", length) or not 0 < int(length) <= MAX_BODY:
            self.send_error(413)
            return
        try:
            request = json.loads(self.rfile.read(int(length)))
        except (ValueError, TimeoutError):
            self.send_error(400)
            return
        if (
            not isinstance(request, dict)
            or not isinstance(request.get("model"), str)
            or not isinstance(request.get("messages"), list)
        ):
            self.send_error(400)
            return
        # Ignore transport metadata on retries. The conversation and tool set
        # uniquely identify each logical model turn in a fixture.
        key = hashlib.sha256(
            json.dumps(
                [
                    request.get(field)
                    for field in ("model", "system", "messages", "tools")
                ],
                sort_keys=True,
            ).encode()
        ).digest()
        if key not in self.server.replies:
            self.server.replies[key] = self.reply(request)
        payload = self.server.replies[key]
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def reply(self, request):
        system = json.dumps(request.get("system"))
        messages = json.dumps(request["messages"])
        child = CHILD in system
        rows = self.server.rows
        child_turn = 1 + sum(row["child"] for row in rows)
        tools = {t.get("name") for t in request.get("tools", [])}
        block = {"type": "text", "text": "fixture complete"}
        if child and child_turn <= 2:
            block = {
                "type": "tool_use",
                "id": f"toolu_read_{child_turn}",
                "name": "Read",
                "input": {"file_path": str(self.server.fixture)},
            }
        elif (
            self.server.agent
            and "Agent" in tools
            and "Launch the test agent" in messages
            and not self.server.delegated
        ):
            self.server.delegated = True
            block = {
                "type": "tool_use",
                "id": "toolu_delegate",
                "name": "Agent",
                "input": {
                    "subagent_type": f"probe:{self.server.agent}",
                    "description": "Read fixture",
                    "prompt": "Read fixture.txt.",
                },
            }
        rows.append(
            {
                "model": request["model"],
                "child": child,
                "command": bool(
                    self.server.command and self.server.command in messages
                ),
                "argument": ARGUMENT in messages,
                "rule": RULE in messages or RULE in system,
            }
        )
        return message_events(request["model"], block, len(rows)).encode()


def check(condition, message):
    if not condition:
        raise RuntimeError(message)


def run(base, server):
    work = base / "workspace"
    write(work / "CLAUDE.md", RULE)
    write(work / "fixture.txt", "Read-only fixture\n")
    write(base / "config/settings.json", {"model": "opus"})
    server.fixture = work / "fixture.txt"
    subprocess.run(["git", "init", "-q", work], check=True)
    env = {
        "PATH": os.environ["PATH"],
        "HOME": str(base / "home"),
        "LANG": "C.UTF-8",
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
    (base / "home").mkdir()

    def cli(args):
        # Fixed executable and argv, with shell parsing disabled. The resume ID
        # comes from the local CLI as one argument.
        process = subprocess.run(
            ["claude", *args],
            cwd=work,
            env=env,
            capture_output=True,
            text=True,
            timeout=60,
        )
        if process.returncode:
            details = (process.stderr + "\n" + process.stdout).replace(
                server.key, "[redacted]"
            )
            raise RuntimeError(
                f"claude exited {process.returncode}: {details[-4096:].strip()}"
            )
        return process.stdout

    def turn(prompt, session=None):
        server.reset_turn()
        args = [
            "-p",
            "--max-turns",
            "7",
            "--max-budget-usd",
            "1",
            "--effort",
            "low",
            "--strict-mcp-config",
            "--tools",
            "Read,Agent,Skill",
            "--allowedTools",
            "Read,Agent,Skill",
            "--output-format",
            "json",
        ]
        if session:
            args.extend(["--resume", session])
        else:
            args.extend(["--model", "opus"])
        result = json.loads(cli([*args, "--", prompt]))
        check(not result.get("is_error"), "Claude returned an error")
        return result, server.rows.copy()

    print(cli(["--version"]).strip(), flush=True)
    command_rows = install_fixture(base, cli)
    server.command = None
    for agent, count, include in [
        ("control", 3, True),
        ("cap", 1, True),
        ("omit", 3, False),
    ]:
        server.agent = agent
        _, rows = turn("Launch the test agent.")
        children = [r for r in rows if r["child"]]
        check(
            len(children) == count and all(r["rule"] == include for r in children),
            f"{agent}: expected {count} child turns, project rules present={include}, saw {children}",
        )
        check(
            all("haiku" in r["model"] for r in children), f"{agent}: wrong child model"
        )
        check(
            any(r["rule"] and not r["child"] for r in rows),
            f"{agent}: missing lead control",
        )
        print(
            f"{agent}: {count} child turns, project marker present={include}",
            flush=True,
        )

    server.agent = None
    for command, model, heading in command_rows:
        server.command = heading
        for kind in ("direct", "forked"):
            opener, initial = turn("Warm up the fixture conversation.")
            check(
                any("opus" in r["model"] for r in initial),
                "Main model missing on warm-up",
            )
            result, rows = turn(f"/{kind}:{command} {ARGUMENT}", opener["session_id"])
            calls = [r for r in rows if r["command"] and r["argument"]]
            check(
                len(calls) == 1 and model in calls[0]["model"],
                f"{command} {kind}: {rows}",
            )
            expected = 1 if kind == "direct" else 0
            check(
                result.get("num_turns") == expected,
                f"{command} {kind}: wrong main turn count",
            )
            _, followup = turn("Continue the fixture.", result["session_id"])
            if kind == "forked":
                check(
                    any("opus" in r["model"] for r in followup),
                    "Fork changed the follow-up model",
                )
            print(
                f"{command} {kind}: main turns={expected}, command={calls[0]['model']}, "
                f"follow-up={followup[-1]['model']}",
                flush=True,
            )


if __name__ == "__main__":
    if not shutil.which("claude"):
        sys.exit("Install Claude Code to run the frontmatter smoke.")
    with tempfile.TemporaryDirectory(prefix="yellow-frontmatter-") as tmp:
        with LocalServer() as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            try:
                run(Path(tmp), server)
            finally:
                server.shutdown()
