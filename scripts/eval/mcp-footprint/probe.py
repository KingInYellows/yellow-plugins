#!/usr/bin/env python3
"""Measure the MCP footprint of the marketplace's shipped servers.

Implements the method in docs/research/mcp-server-footprint.md: initialize,
list every page of tools, then count UTF-8 bytes of the server instructions,
the input schemas and the compact tool descriptors. Listing only; no tool is
ever called.

  probe.py list                          # servers the catalog declares
  probe.py http <url> [--auth-env VAR]   # one Streamable HTTP endpoint
  probe.py catalog [--only NAME ...]     # every HTTP server in catalog/
  probe.py stdio -- <command> [args...]  # one stdio server

Hosted servers that need a session read an Authorization header value from an
environment variable (default MCP_FOOTPRINT_AUTH_<SERVER>, for example
MCP_FOOTPRINT_AUTH_LINEAR="Bearer lin_api_..."); a value of the form
"Name: value" sends that header instead. The value is sent only to
that server's URL and never printed. Output is one JSON object per server on
stdout; --markdown prints table rows instead.
"""

import argparse
import glob
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request

PROTOCOL = "2025-03-26"
PREFIX_CHARS = 4096
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def nbytes(value):
    return len(compact(value).encode("utf-8"))


def measure(name, init_result, tools, enabled=None):
    """Turn an initialize result and the full tool list into one row."""
    if enabled:
        tools = [t for t in tools if t.get("name") in enabled]
    instructions = init_result.get("instructions") or ""
    info = init_result.get("serverInfo") or {}
    return {
        "server": name,
        "server_version": info.get("version"),
        "instructions_bytes": len(instructions.encode("utf-8")),
        "input_schema_bytes": sum(nbytes(t.get("inputSchema", {})) for t in tools),
        "descriptor_bytes": nbytes(tools) if tools else 0,
        "tools": len(tools),
        "tool_names": [t.get("name") for t in tools],
        "instructions_prefix": instructions[:PREFIX_CHARS],
    }


def _sse_messages(text):
    data = []
    for line in text.splitlines():
        if line.startswith("data:"):
            data.append(line[5:].lstrip())
        elif not line.strip() and data:
            yield "\n".join(data)
            data = []
    if data:
        yield "\n".join(data)


def parse_response(body, content_type, want_id):
    """Return the JSON-RPC message with id want_id from a JSON or SSE body."""
    if "text/event-stream" in (content_type or ""):
        candidates = [json.loads(m) for m in _sse_messages(body) if m.strip()]
    else:
        parsed = json.loads(body)
        candidates = parsed if isinstance(parsed, list) else [parsed]
    for msg in candidates:
        if isinstance(msg, dict) and msg.get("id") == want_id:
            if "error" in msg:
                raise RuntimeError("server error: %s" % compact(msg["error"])[:300])
            return msg.get("result", {})
    raise RuntimeError("no response with id %r" % want_id)


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """Refuse redirects, so a credential header never reaches another URL."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise RuntimeError("HTTP %d redirect to %s refused" % (code, newurl))


_OPENER = urllib.request.build_opener(_NoRedirect)


class HttpSession:
    def __init__(self, url, auth=None, timeout=30):
        self.url = url
        self.auth = auth.strip() if auth else None
        self.timeout = timeout
        self.session_id = None
        self.next_id = 0

    def _post(self, payload):
        headers = {
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
            "MCP-Protocol-Version": PROTOCOL,
        }
        if self.auth:
            name, value = auth_header(self.auth)
            headers[name] = value
        if self.session_id:
            headers["Mcp-Session-Id"] = self.session_id
        req = urllib.request.Request(
            self.url, data=compact(payload).encode("utf-8"), headers=headers, method="POST"
        )
        try:
            with _OPENER.open(req, timeout=self.timeout) as resp:
                sid = resp.headers.get("Mcp-Session-Id")
                if sid:
                    self.session_id = sid
                return resp.read().decode("utf-8"), resp.headers.get("Content-Type", "")
        except urllib.error.HTTPError as err:
            raise RuntimeError("HTTP %d from %s" % (err.code, self.url)) from None
        except RuntimeError:
            raise
        except Exception as err:  # noqa: BLE001 - messages can echo header values
            # A transport error (for example a header value with a newline)
            # can quote the credential, so only its type is reported.
            raise RuntimeError("%s talking to %s" % (type(err).__name__, self.url)) from None

    def request(self, method, params):
        self.next_id += 1
        body, ctype = self._post(
            {"jsonrpc": "2.0", "id": self.next_id, "method": method, "params": params}
        )
        return parse_response(body, ctype, self.next_id)

    def notify(self, method):
        self._post({"jsonrpc": "2.0", "method": method})


class StdioSession:
    def __init__(self, argv, timeout=60):
        self.proc = subprocess.Popen(
            argv, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL, text=True, encoding="utf-8",
        )
        self.next_id = 0

    def _send(self, payload):
        self.proc.stdin.write(compact(payload) + "\n")
        self.proc.stdin.flush()

    def request(self, method, params):
        self.next_id += 1
        self._send({"jsonrpc": "2.0", "id": self.next_id, "method": method, "params": params})
        for line in self.proc.stdout:
            line = line.strip()
            if not line.startswith("{"):
                continue
            msg = json.loads(line)
            if msg.get("id") == self.next_id:
                if "error" in msg:
                    raise RuntimeError("server error: %s" % compact(msg["error"])[:300])
                return msg.get("result", {})
        raise RuntimeError("stdio server exited before answering %s" % method)

    def notify(self, method):
        self._send({"jsonrpc": "2.0", "method": method})

    def close(self):
        self.proc.kill()
        self.proc.wait()


def probe(session, name, enabled=None):
    init = session.request(
        "initialize",
        {
            "protocolVersion": PROTOCOL,
            "capabilities": {},
            "clientInfo": {"name": "mcp-footprint-probe", "version": "1"},
        },
    )
    session.notify("notifications/initialized")
    tools, cursor = [], None
    while True:
        result = session.request("tools/list", {"cursor": cursor} if cursor else {})
        tools.extend(result.get("tools", []))
        cursor = result.get("nextCursor")
        if not cursor:
            break
    return measure(name, init, tools, enabled)


def catalog_servers(repo=REPO):
    """Yield (plugin, server, config) for every server declared in catalog/."""
    for path in sorted(glob.glob(os.path.join(repo, "catalog", "plugins", "*.json"))):
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
        plugin = data.get("name") or os.path.basename(path)[:-5]

        def walk(node):
            if isinstance(node, dict):
                for key, value in node.items():
                    if key == "mcpServers" and isinstance(value, str):
                        ref = os.path.join(repo, "plugins", plugin, value)
                        with open(ref, encoding="utf-8") as ref_fh:
                            loaded = json.load(ref_fh)
                        yield from walk({"mcpServers": loaded.get("mcpServers", loaded)})
                    elif key == "mcpServers" and isinstance(value, dict):
                        for server, cfg in value.items():
                            if isinstance(cfg, dict):
                                yield server, cfg
                    else:
                        yield from walk(value)
            elif isinstance(node, list):
                for item in node:
                    yield from walk(item)

        seen = set()
        for server, cfg in walk(data):
            if server not in seen:
                seen.add(server)
                yield plugin, server, cfg


def auth_header(raw):
    """'Name: value' sets that header; anything else is the Authorization value."""
    match = re.match(r"^([A-Za-z][A-Za-z0-9-]*):\s*(.+)$", raw)
    if match:
        return match.group(1), match.group(2)
    return "Authorization", raw


def auth_env_name(server):
    return "MCP_FOOTPRINT_AUTH_" + re.sub(r"[^A-Z0-9]", "_", server.upper())


def markdown_row(plugin, row):
    if "error" in row:
        return "| %s | %s | — | — | — | — | %s |" % (plugin, row["server"], row["error"])
    return "| %s | %s | %s | %s | %s | %s | %s |" % (
        plugin, row["server"], format(row["instructions_bytes"], ","),
        format(row["input_schema_bytes"], ","), format(row["descriptor_bytes"], ","),
        row["tools"], "Review the first 4,096 characters." if row["instructions_bytes"] else "None supplied.",
    )


def emit(plugin, row, markdown):
    if markdown:
        print(markdown_row(plugin, row))
    else:
        print(compact(dict(row, plugin=plugin)))


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--markdown", action="store_true", help="print table rows")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("list")
    h = sub.add_parser("http", parents=[common])
    h.add_argument("url")
    h.add_argument("--name", default=None)
    h.add_argument("--auth-env", default=None, help="env var holding the Authorization value")
    c = sub.add_parser("catalog", parents=[common])
    c.add_argument("--only", nargs="*", default=None, help="server names to probe")
    s = sub.add_parser("stdio", parents=[common])
    s.add_argument("--name", default="stdio")
    s.add_argument("argv", nargs=argparse.REMAINDER)
    args = ap.parse_args(argv)

    if args.cmd == "list":
        for plugin, server, cfg in catalog_servers():
            kind = "http" if "url" in cfg else "stdio"
            print("%s\t%s\t%s\t%s" % (plugin, server, kind, cfg.get("url") or cfg.get("command", "")))
        return 0

    if args.cmd == "http":
        name = args.name or args.url
        auth = os.environ.get(args.auth_env) if args.auth_env else None
        try:
            emit("-", probe(HttpSession(args.url, auth), name), args.markdown)
        except (RuntimeError, OSError, ValueError) as err:
            emit("-", {"server": name, "error": str(err)}, args.markdown)
            return 1
        return 0

    if args.cmd == "catalog":
        status = 0
        for plugin, server, cfg in catalog_servers():
            if "url" not in cfg or (args.only and server not in args.only):
                continue
            auth = os.environ.get(auth_env_name(server)) or None
            try:
                row = probe(HttpSession(cfg["url"], auth), server, cfg.get("enabled_tools"))
                row["authenticated"] = bool(auth)
            except (RuntimeError, OSError, ValueError) as err:
                row = {"server": server, "error": "%s (set %s)" % (err, auth_env_name(server))}
                status = 1
            emit(plugin, row, args.markdown)
        return status

    argv_ = args.argv[1:] if args.argv[:1] == ["--"] else args.argv
    if not argv_:
        ap.error("stdio needs a command")
    session = StdioSession(argv_)
    try:
        emit("-", probe(session, args.name), args.markdown)
    finally:
        session.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
