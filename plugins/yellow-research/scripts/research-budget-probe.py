"""Exercise the real PreToolUse hook against a local, inert MCP tool."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import errno
import json
import os
from pathlib import Path
import runpy
import socket
import subprocess
import sys
from threading import Thread

SERVER = "plugin_yellow-research_exa"
TOOL = "budget_probe"
QUALIFIED = f"mcp__{SERVER}__{TOOL}"
ALLOWED_ID = "toolu_budget_allow"
CALL_ID = "toolu_budget"
FAILURE_ID = "toolu_budget_failure"
CONTROLS = (ALLOWED_ID, CALL_ID, FAILURE_ID)


def control_results(messages):
    return [
        (block["tool_use_id"], block.get("is_error", False))
        for message in messages
        if message.get("role") == "user" and isinstance(message.get("content"), list)
        for block in message["content"]
        if isinstance(block, dict)
        and block.get("type") == "tool_result"
        and block.get("tool_use_id") in CONTROLS
    ]


class Probe(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def json_reply(self, value, status=200):
        payload = json.dumps(value).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def mcp(self, request):
        method = request.get("method")
        if method == "tools/call":
            params = request.get("params")
            self.server.dispatches.append(
                (self.server.current, isinstance(params, dict) and params.get("name"))
            )
        if "id" not in request:
            # MCP notifications have no response body. A client may close
            # the connection as soon as it sees the accepted status.
            self.send_response(202)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        if method == "initialize":
            result = {
                "protocolVersion": request["params"]["protocolVersion"],
                "capabilities": {"tools": {}},
                "serverInfo": {"name": SERVER, "version": "1"},
            }
        elif method == "tools/list":
            result = {
                "tools": [
                    {
                        "name": TOOL,
                        "description": "Local budget check",
                        "inputSchema": {"type": "object", "properties": {}},
                    }
                ]
            }
        elif method == "tools/call":
            result = {"content": [{"type": "text", "text": "Local control received."}]}
        else:
            result = {}
        self.json_reply({"jsonrpc": "2.0", "id": request["id"], "result": result})

    def do_POST(self):
        request = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if self.path == "/mcp":
            self.mcp(request)
            return
        if self.path.split("?")[0] == "/v1/messages/count_tokens":
            self.json_reply({"input_tokens": 1})
            return
        if self.path.split("?")[0] != "/v1/messages":
            self.send_error(404)
            return
        self.probe_turn(request)

    def probe_turn(self, request):
        has_tool = any(t.get("name") == QUALIFIED for t in request.get("tools", ()))
        if not has_tool:
            self.send_error(400)
            return
        # Use the same inert tool, permissions and hook settings throughout.
        # Only the first request can dispatch. Both refusals must also show
        # up in the final host permission ledger.
        results = control_results(request.get("messages", ()))
        expected = [(ALLOWED_ID, False), (CALL_ID, True), (FAILURE_ID, True)]
        if results != expected[: len(results)]:
            self.send_error(400)
            return
        done = results == expected
        current = None if done else CONTROLS[len(results)]
        self.server.current = current
        self.server.completed = done
        block = (
            {"type": "text", "text": "Probe finished."}
            if done
            else {"type": "tool_use", "id": current, "name": QUALIFIED, "input": {}}
        )
        self.json_reply(
            {
                "id": "msg_done" if done else f"msg_probe_{len(results)}",
                "type": "message",
                "role": "assistant",
                "model": request["model"],
                "content": [block],
                "stop_reason": "end_turn" if done else "tool_use",
                "stop_sequence": None,
                "usage": {"input_tokens": 1, "output_tokens": 1},
            }
        )


CLOUD_BACKEND_VARS = (
    "CLAUDE_CODE_USE_BEDROCK",
    "CLAUDE_CODE_USE_VERTEX",
    "CLAUDE_CODE_USE_FOUNDRY",
)
CLOUD_OVERRIDE_VARS = (
    "ANTHROPIC_VERTEX_PROJECT_ID",
    "CLOUD_ML_REGION",
    "AWS_BEARER_TOKEN_BEDROCK",
    "ANTHROPIC_FOUNDRY_BASE_URL",
    "ANTHROPIC_FOUNDRY_RESOURCE",
    "ANTHROPIC_AUTH_TOKEN",
)


def probe_env(endpoint):
    env = dict(os.environ)
    for key in CLOUD_OVERRIDE_VARS:
        env.pop(key, None)
    for key in CLOUD_BACKEND_VARS:
        env[key] = "0"
    env.update(
        ANTHROPIC_BASE_URL=endpoint,
        ANTHROPIC_API_KEY="local-probe",
        CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC="1",
        ENABLE_TOOL_SEARCH="false",
        DISABLE_AUTOUPDATER="1",
        NO_PROXY="*",
        no_proxy="*",
    )
    return env


def host_denied(run):
    if run.returncode:
        return False
    try:
        result = json.loads(run.stdout)
    except ValueError:
        return False
    if not isinstance(result, dict):
        return False
    return (
        result.get("type") == "result"
        and result.get("subtype") == "success"
        and result.get("is_error") is False
        and matching_denials(result.get("permission_denials"))
    )


def matching_denials(denials):
    return (
        isinstance(denials, list)
        and len(denials) == 2
        and all(
            isinstance(denial, dict)
            and denial.get("tool_name") == QUALIFIED
            and denial.get("tool_use_id") == call_id
            for denial, call_id in zip(denials, (CALL_ID, FAILURE_ID))
        )
    )


def run_cli(endpoint, hook_settings):
    mcp = {"mcpServers": {SERVER: {"type": "http", "url": endpoint + "/mcp"}}}
    env = probe_env(endpoint)
    run = subprocess.run(
        [
            "claude",
            "-p",
            "--model",
            "haiku",
            "--max-turns",
            "4",
            "--max-budget-usd",
            "0.10",
            "--output-format",
            "json",
            "--no-session-persistence",
            "--tools",
            "",
            "--permission-mode",
            "dontAsk",
            "--allowedTools",
            QUALIFIED,
            "--strict-mcp-config",
            "--mcp-config",
            json.dumps(mcp),
            "--settings",
            hook_settings,
            "--",
            "Check the local budget probe.",
        ],
        env=env,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        timeout=30,
    )
    return host_denied(run)


def main():
    # The launcher starts this process under bubblewrap --unshare-net. Never
    # give a synthetic model prompt to a process that can reach a real provider.
    if {name for _, name in socket.if_nameindex()} != {"lo"}:
        raise RuntimeError("preflight requires a loopback-only network namespace")
    try:
        with socket.socket(socket.AF_UNIX):
            raise RuntimeError("preflight requires Unix socket isolation")
    except OSError as error:
        if error.errno != errno.EPERM:
            raise
    launcher = runpy.run_path(str(Path(__file__).with_name("research-budget.py")))
    controls = launcher["ProbeBudget"]()
    broker = launcher["reserve_server"](None, controls)
    with broker as address, ThreadingHTTPServer(("127.0.0.1", 0), Probe) as server:
        hook_settings = json.dumps(launcher["settings"](address))
        endpoint = f"http://127.0.0.1:{server.server_port}"
        server.dispatches = []
        server.current = None
        server.completed = False
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            denied = run_cli(endpoint, hook_settings)
        finally:
            server.shutdown()
            thread.join()
        if (
            not denied
            or not controls.matched()
            or not server.completed
            or server.dispatches != [(ALLOWED_ID, TOOL)]
        ):
            return 1
    print("controls passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
