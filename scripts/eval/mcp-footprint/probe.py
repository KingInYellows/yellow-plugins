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
import queue
import re
import signal
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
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
        "descriptor_bytes": nbytes(tools),
        "tools": len(tools),
        "tool_names": [t.get("name") for t in tools],
        "instructions_prefix": instructions[:PREFIX_CHARS],
    }


def _match(messages, want_id):
    """Return the result for want_id from decoded messages (batches unpacked), or None."""
    for parsed in messages:
        for msg in parsed if isinstance(parsed, list) else [parsed]:
            # A server request (a ping, say) can reuse the id; only responses count.
            if isinstance(msg, dict) and "method" not in msg and msg.get("id") == want_id:
                if "error" in msg:
                    # Untruncated: HttpSession masks the credential, then cuts the text.
                    raise RuntimeError("server error: %s" % compact(msg["error"]))
                result = msg.get("result")
                if not isinstance(result, dict):
                    raise RuntimeError("result for id %r is not an object" % want_id)
                return result
    return None


def parse_response(body, want_id):
    """Return the matching JSON-RPC result from a non-streaming JSON body."""
    result = _match([json.loads(body)], want_id)
    if result is None:
        raise RuntimeError("no response with id %r" % want_id)
    return result


def _read_sse(resp, want_id, deadline=None, on_request=None):
    """Read SSE events until the response for want_id arrives or the deadline passes.

    Reads with read1() so a server that dribbles bytes without a newline
    still meets the deadline check after every chunk.
    """
    data = []
    buf = b""
    skip_lf = False

    def feed(raw):
        line = raw.decode("utf-8").rstrip("\r")
        if line.startswith("data:"):
            data.append(line[5:].lstrip())
        elif not line and data:
            text = "\n".join(data)
            data.clear()
            if text.strip():
                parsed = json.loads(text)
                if on_request:
                    for msg in parsed if isinstance(parsed, list) else [parsed]:
                        if isinstance(msg, dict) and "method" in msg and "id" in msg:
                            on_request(msg)
                return _match([parsed], want_id)
        return None

    while True:
        if deadline is not None and time.monotonic() > deadline:
            raise RuntimeError("no response with id %r before the deadline" % want_id)
        chunk = resp.read1(65536)
        if not chunk:
            break
        # SSE allows CR, LF or CRLF. A CR ends its line at once; when it ends a
        # chunk, an LF opening the next chunk belongs to it and is dropped.
        if skip_lf and chunk.startswith(b"\n"):
            chunk = chunk[1:]
        skip_lf = chunk.endswith(b"\r")
        *lines, buf = re.split(rb"\r\n|\r|\n", buf + chunk)
        for raw in lines:
            result = feed(raw)
            if result is not None:
                return result
    if buf:
        result = feed(buf)
        if result is not None:
            return result
    if data:
        result = _match([json.loads("\n".join(data))], want_id)
        if result is not None:
            return result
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
        host = urllib.parse.urlsplit(url).hostname or ""
        if self.auth and not url.lower().startswith("https://") and host not in ("127.0.0.1", "localhost", "::1"):
            raise RuntimeError("refusing to send a credential to non-HTTPS %s" % url)
        self.timeout = timeout
        self.session_id = None
        self.next_id = 0

    def _redact(self, text):
        """Mask the credential in server-supplied text before it can be printed."""
        if self.auth:
            value = auth_header(self.auth)[1]
            # The whole value first, then the token after an auth scheme ("Bearer x").
            raw = {self.auth, value, value.split()[-1]}
            # Server error text is JSON-encoded, so also mask the escaped spellings.
            escaped = {json.dumps(s, ensure_ascii=a)[1:-1] for s in raw for a in (True, False)}
            for secret in sorted(raw | escaped, key=len, reverse=True):
                if len(secret) >= 4:
                    text = text.replace(secret, "[redacted]")
        return text

    def _post(self, payload, want_id=None):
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
                ctype = resp.headers.get("Content-Type", "")
                if want_id is None:
                    resp.read()
                    return None
                if "text/event-stream" in ctype:
                    return _read_sse(resp, want_id, time.monotonic() + self.timeout, self._answer)
                return parse_response(resp.read().decode("utf-8"), want_id)
        except urllib.error.HTTPError as err:
            raise RuntimeError("HTTP %d from %s" % (err.code, self.url)) from None
        except RuntimeError as err:
            raise RuntimeError(self._redact(str(err))[:400]) from None
        except ValueError:
            raise RuntimeError("malformed JSON from %s" % self.url) from None
        except Exception as err:  # noqa: BLE001 - messages can echo header values
            # A transport error (for example a header value with a newline)
            # can quote the credential, so only its type is reported.
            raise RuntimeError("%s talking to %s" % (type(err).__name__, self.url)) from None

    def _answer(self, msg):
        """Reply to a server request (a ping, say) on a separate POST while the stream stays open."""
        self._post({"jsonrpc": "2.0", "id": msg["id"], "result": {}})

    def _bounded_post(self, payload, want_id=None):
        """Run _post on a daemon thread so no read inside urllib can outlast the deadline."""
        box = {}

        def run():
            try:
                box["value"] = self._post(payload, want_id)
            except BaseException as err:  # noqa: BLE001 - re-raised below
                box["error"] = err

        worker = threading.Thread(target=run, daemon=True)
        worker.start()
        worker.join(self.timeout + 1)
        if worker.is_alive():
            raise RuntimeError("%s did not answer within %ss" % (self.url, self.timeout))
        if "error" in box:
            raise box["error"]
        return box.get("value")

    def request(self, method, params):
        self.next_id += 1
        return self._bounded_post(
            {"jsonrpc": "2.0", "id": self.next_id, "method": method, "params": params},
            want_id=self.next_id,
        )

    def notify(self, method):
        self._bounded_post({"jsonrpc": "2.0", "method": method})


class StdioSession:
    def __init__(self, argv, timeout=60):
        self.proc = subprocess.Popen(
            argv, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL, start_new_session=True,
        )
        self.timeout = timeout
        self.next_id = 0
        self.lines = queue.Queue()
        self._reader = threading.Thread(target=self._pump, daemon=True)
        self._reader.start()
        # Writes go through a thread: a server that never reads its stdin must
        # not block the deadline checks in request().
        self._outbox = queue.Queue()
        self._writer = threading.Thread(target=self._drain, daemon=True)
        self._writer.start()

    def _pump(self):
        for raw in self.proc.stdout:
            # A progress line can end in a bare CR, with the reply right after it.
            for line in raw.split(b"\r"):
                try:
                    self.lines.put(line.decode("utf-8"))
                except UnicodeDecodeError:
                    continue  # Replacing bytes here would measure altered text.
        self.lines.put(None)

    def _drain(self):
        while True:
            text = self._outbox.get()
            if text is None:
                return
            try:
                self.proc.stdin.write(text.encode("utf-8"))
                self.proc.stdin.flush()
            except (OSError, ValueError):
                return

    def _send(self, payload):
        self._outbox.put(compact(payload) + "\n")

    def request(self, method, params):
        self.next_id += 1
        self._send({"jsonrpc": "2.0", "id": self.next_id, "method": method, "params": params})
        deadline = time.monotonic() + self.timeout
        while True:
            remaining = deadline - time.monotonic()
            try:
                if remaining <= 0:
                    raise queue.Empty
                line = self.lines.get(timeout=remaining)
            except queue.Empty:
                raise RuntimeError("stdio server did not answer %s within %ss" % (method, self.timeout)) from None
            if line is None:
                raise RuntimeError("stdio server exited before answering %s" % method)
            line = line.strip()
            if not line.startswith(("{", "[")):
                continue
            try:
                parsed = json.loads(line)
            except ValueError:
                continue  # a log line such as "[INFO] started"
            for msg in parsed if isinstance(parsed, list) else [parsed]:
                if isinstance(msg, dict) and "method" in msg and "id" in msg:
                    # A server request (a ping, say): answer it so the server goes on.
                    self._send({"jsonrpc": "2.0", "id": msg["id"], "result": {}})
            result = _match([parsed], self.next_id)
            if result is not None:
                return result

    def notify(self, method):
        self._send({"jsonrpc": "2.0", "method": method})

    def close(self):
        # Kill the whole group: a wrapper (npx, a shell) can leave a child holding stdout.
        try:
            os.killpg(self.proc.pid, signal.SIGKILL)
        except (ProcessLookupError, PermissionError):
            self.proc.kill()
        self.proc.wait()
        self._outbox.put(None)
        self._writer.join(timeout=5)
        self._reader.join(timeout=5)
        for pipe in (self.proc.stdin, self.proc.stdout):
            try:
                pipe.close()
            except (OSError, ValueError):
                pass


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
    tools, cursor, seen = [], None, set()
    while True:
        result = session.request("tools/list", {"cursor": cursor} if cursor else {})
        page = result.get("tools")
        if not isinstance(page, list) or not all(isinstance(t, dict) for t in page):
            raise RuntimeError("tools/list returned a malformed tools array")
        if not all(isinstance(t.get("name"), str) and isinstance(t.get("inputSchema"), dict) for t in page):
            raise RuntimeError("tools/list returned a tool without a name or inputSchema")
        tools.extend(page)
        cursor = result.get("nextCursor")
        if cursor is not None and not isinstance(cursor, str):
            raise RuntimeError("tools/list returned a nextCursor that is not a string")
        if not cursor:
            break
        if cursor in seen:
            # The cursor is opaque server data, so its value is not printed.
            raise RuntimeError("tools/list repeated a cursor")
        seen.add(cursor)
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
    c.add_argument("--only", nargs="+", action="extend", help="HTTP server names to probe")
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
        auth = (os.environ.get(args.auth_env) or "").strip() if args.auth_env else None
        if args.auth_env and not auth:
            ap.error("--auth-env %s is not set" % args.auth_env)
        try:
            emit("-", probe(HttpSession(args.url, auth), name), args.markdown)
        except (RuntimeError, OSError, ValueError) as err:
            emit("-", {"server": name, "error": str(err)}, args.markdown)
            return 1
        return 0

    if args.cmd == "catalog":
        servers = [row for row in catalog_servers() if "url" in row[2]]
        unknown = set(args.only or ()) - {server for _, server, _ in servers}
        if unknown:
            ap.error("unknown HTTP server(s) for --only: " + ", ".join(sorted(unknown)))
        status = 0
        for plugin, server, cfg in servers:
            if args.only and server not in args.only:
                continue
            auth = (os.environ.get(auth_env_name(server)) or "").strip() or None
            try:
                row = probe(HttpSession(cfg["url"], auth), server, cfg.get("enabled_tools"))
                row["authenticated"] = bool(auth)
            except (RuntimeError, OSError, ValueError) as err:
                hint = "" if auth else " (set %s)" % auth_env_name(server)
                row = {"server": server, "error": "%s%s" % (err, hint)}
                status = 1
            emit(plugin, row, args.markdown)
        return status

    argv_ = args.argv[1:] if args.argv[:1] == ["--"] else args.argv
    if not argv_:
        ap.error("stdio needs a command")
    session = None
    try:
        session = StdioSession(argv_)
        emit("-", probe(session, args.name), args.markdown)
    except (RuntimeError, OSError, ValueError) as err:
        emit("-", {"server": args.name, "error": str(err)}, args.markdown)
        return 1
    finally:
        if session:
            session.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
