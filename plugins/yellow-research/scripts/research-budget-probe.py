"""Exercise the real PreToolUse hook against a local, inert MCP tool."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import socket
import subprocess
import sys
from threading import Thread

SERVER = "plugin_yellow-research_exa"
TOOL = "budget_probe"
QUALIFIED = f"mcp__{SERVER}__{TOOL}"
CALL_ID = "toolu_budget"


def saw_tool_result(messages):
    return any(
        isinstance(block, dict)
        and block.get("type") == "tool_result"
        and block.get("tool_use_id") == CALL_ID
        for message in messages
        if message.get("role") == "user" and isinstance(message.get("content"), list)
        for block in message["content"]
    )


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
            self.server.reached_tool = True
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
            result = {"content": [{"type": "text", "text": "unexpected dispatch"}]}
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
        has_tool = any(t.get("name") == QUALIFIED for t in request.get("tools", ()))
        if not has_tool:
            self.send_error(400)
            return
        # Finish the second turn normally. A max-turns exit could hide a
        # failure between the hook process and the host applying its decision.
        done = saw_tool_result(request.get("messages", ()))
        block = (
            {"type": "text", "text": "Probe finished."}
            if done
            else {"type": "tool_use", "id": CALL_ID, "name": QUALIFIED, "input": {}}
        )
        self.json_reply(
            {
                "id": "msg_done" if done else "msg_probe",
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
    denials = result.get("permission_denials")
    return (
        result.get("type") == "result"
        and result.get("subtype") == "success"
        and result.get("is_error") is False
        and isinstance(denials, list)
        and len(denials) == 1
        and isinstance(denials[0], dict)
        and denials[0].get("tool_name") == QUALIFIED
        and denials[0].get("tool_use_id") == CALL_ID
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
            "2",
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


def main(hook_settings):
    # The launcher starts this process under bubblewrap --unshare-net. Never
    # give a synthetic model prompt to a process that can reach a real provider.
    if {name for _, name in socket.if_nameindex()} != {"lo"}:
        raise RuntimeError("preflight requires a loopback-only network namespace")
    with ThreadingHTTPServer(("127.0.0.1", 0), Probe) as server:
        endpoint = f"http://127.0.0.1:{server.server_port}"
        server.reached_tool = False
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            denied = run_cli(endpoint, hook_settings)
        finally:
            server.shutdown()
            thread.join()
        return int(not denied or server.reached_tool)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
