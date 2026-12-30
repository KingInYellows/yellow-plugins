import http.server
import io
import json
import os
import sys
import textwrap
import threading
import time
import unittest
from contextlib import redirect_stderr, redirect_stdout
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import probe  # noqa: E402

FAKE_SERVER = textwrap.dedent(
    """
    import json, sys
    pages = {None: (["a", "b"], "c1"), "c1": (["ü"], None)}
    for line in sys.stdin:
        msg = json.loads(line)
        if "id" not in msg:
            continue
        if msg["method"] == "initialize":
            result = {"instructions": "Use ü tools.", "serverInfo": {"version": "9"}}
        else:
            names, nxt = pages[msg.get("params", {}).get("cursor")]
            result = {"tools": [{"name": n, "inputSchema": {"type": "object"}} for n in names]}
            if nxt:
                result["nextCursor"] = nxt
        print("log line, not json")
        print("[INFO] bracketed log line, not json")
        print(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "result": result}), flush=True)
    """
)


class MeasureTest(unittest.TestCase):
    def test_counts_utf8_bytes_and_compact_json(self):
        tools = [{"name": "é", "inputSchema": {"type": "object"}}]
        row = probe.measure("s", {"instructions": "é"}, tools)
        self.assertEqual(row["instructions_bytes"], 2)
        self.assertEqual(row["input_schema_bytes"], len('{"type":"object"}'))
        self.assertEqual(row["descriptor_bytes"], len(json.dumps(tools, ensure_ascii=False, separators=(",", ":")).encode()))
        self.assertEqual(row["tools"], 1)

    def test_missing_instructions_count_as_zero(self):
        row = probe.measure("s", {}, [])
        self.assertEqual((row["instructions_bytes"], row["descriptor_bytes"]), (0, 2))

    def test_enabled_tools_filter(self):
        tools = [{"name": "keep"}, {"name": "drop"}]
        self.assertEqual(probe.measure("s", {}, tools, ["keep"])["tool_names"], ["keep"])

    def test_prefix_is_4096_code_points(self):
        row = probe.measure("s", {"instructions": "ü" * 5000}, [])
        self.assertEqual(len(row["instructions_prefix"]), 4096)


class ParseTest(unittest.TestCase):
    def test_sse_picks_matching_id(self):
        body = 'event: message\ndata: {"jsonrpc":"2.0","method":"x"}\n\ndata: {"jsonrpc":"2.0","id":2,"result":{"ok":1}}\n\n'
        self.assertEqual(probe._read_sse(io.BytesIO(body.encode()), 2), {"ok": 1})

    def test_sse_batch_is_unpacked(self):
        body = 'data: [{"jsonrpc":"2.0","id":1,"result":{}},{"jsonrpc":"2.0","id":2,"result":{"ok":1}}]\n\n'
        self.assertEqual(probe._read_sse(io.BytesIO(body.encode()), 2), {"ok": 1})

    def test_sse_stream_stops_at_the_answer(self):
        chunks = [b'data: {"jsonrpc":"2.0","id":3,"result":{"ok":1}}\n', b"\n"]

        class Endless:
            def read1(self, n):
                if chunks:
                    return chunks.pop(0)
                raise AssertionError("read past the answer")

        self.assertEqual(probe._read_sse(Endless(), 3), {"ok": 1})

    def test_sse_keepalives_do_not_outlast_the_deadline(self):
        class Keepalive:
            def read1(self, n):
                return b": keepalive\n"

        with self.assertRaises(RuntimeError):
            probe._read_sse(Keepalive(), 1, probe.time.monotonic() + 0.05)

    def test_sse_partial_line_does_not_outlast_the_deadline(self):
        class Dribble:
            def read1(self, n):
                return b"d"

        with self.assertRaises(RuntimeError):
            probe._read_sse(Dribble(), 1, probe.time.monotonic() + 0.05)

    def test_sse_accepts_cr_and_split_crlf(self):
        for chunks in ([b'data: {"id":4,"result":{"ok":1}}\r\r'],
                       [b'data: {"id":4,"result":{"ok":1}}\r', b"\n\r", b"\n"]):
            class Stream:
                def __init__(self):
                    self.chunks = list(chunks)

                def read1(self, n):
                    return self.chunks.pop(0) if self.chunks else b""

            self.assertEqual(probe._read_sse(Stream(), 4), {"ok": 1})

    def test_sse_cr_event_returns_while_the_stream_stays_open(self):
        class OpenStream:
            def __init__(self):
                self.chunks = [b'data: {"id":4,"result":{"ok":1}}\r\r']

            def read1(self, n):
                if self.chunks:
                    return self.chunks.pop(0)
                raise AssertionError("read past the complete event")

        self.assertEqual(probe._read_sse(OpenStream(), 4, time.monotonic() + 5), {"ok": 1})

    def test_server_request_with_same_id_is_skipped(self):
        body = 'data: {"jsonrpc":"2.0","id":1,"method":"ping"}\n\ndata: {"jsonrpc":"2.0","id":1,"result":{"ok":1}}\n\n'
        self.assertEqual(probe._read_sse(io.BytesIO(body.encode()), 1), {"ok": 1})

    def test_credential_never_goes_over_plain_http(self):
        with self.assertRaises(RuntimeError):
            probe.HttpSession("http://example.com/mcp", "Bearer k")

    def test_missing_or_non_object_result_raises(self):
        for fields in ({}, {"result": None}, {"result": []}):
            with self.subTest(fields=fields), self.assertRaisesRegex(RuntimeError, "result"):
                probe.parse_response(json.dumps({"id": 1, **fields}), 1)

    def test_only_an_explicit_tools_array_can_report_zero_tools(self):
        session = mock.Mock()
        for page in ({}, {"tools": None}, {"tools": {}}, {"tools": [None]},
                     {"tools": [{"inputSchema": {}}]}, {"tools": [{"name": "a"}]},
                     {"tools": [], "nextCursor": 0}, {"tools": [], "nextCursor": []},
                     {"tools": [], "nextCursor": ["x"]}):
            session.request.side_effect = [{}, page]
            with self.subTest(page=page), self.assertRaisesRegex(RuntimeError, "tools/list"):
                probe.probe(session, "fake")
        session.request.side_effect = [{}, {"tools": []}]
        self.assertEqual(probe.probe(session, "fake")["tools"], 0)

    def test_json_error_raises(self):
        with self.assertRaises(RuntimeError):
            probe.parse_response('{"id":1,"error":{"code":-1}}', 1)


class StdioTest(unittest.TestCase):
    def test_invalid_utf8_log_does_not_hide_the_next_reply(self):
        child = textwrap.dedent(r"""
            import sys
            sys.stdin.readline()
            sys.stdout.buffer.write(b'bad log \xff\n{"id":1,"result":{}}\n')
            sys.stdout.flush()
            sys.stdin.readline()
        """)
        session = probe.StdioSession([sys.executable, "-c", child], timeout=2)
        self.addCleanup(session.close)
        self.assertEqual(session.request("initialize", {}), {})

    def test_cr_terminated_progress_does_not_hide_the_reply(self):
        child = textwrap.dedent(r"""
            import sys
            sys.stdin.readline()
            sys.stdout.buffer.write(b'fetching 100%\r{"id":1,"result":{}}\r\n')
            sys.stdout.flush()
            sys.stdin.readline()
        """)
        session = probe.StdioSession([sys.executable, "-c", child], timeout=2)
        self.addCleanup(session.close)
        self.assertEqual(session.request("initialize", {}), {})

    def test_invalid_utf8_reply_is_never_measured(self):
        child = textwrap.dedent(r"""
            import sys
            sys.stdin.readline()
            sys.stdout.buffer.write(b'{"id":1,"result":{"instructions":"bad \xff"}}\n')
            sys.stdout.flush()
            sys.stdin.readline()
        """)
        session = probe.StdioSession([sys.executable, "-c", child], timeout=1)
        self.addCleanup(session.close)
        with self.assertRaisesRegex(RuntimeError, "did not answer"):
            session.request("initialize", {})

    def test_paginates_and_skips_non_json(self):
        session = probe.StdioSession([sys.executable, "-c", FAKE_SERVER])
        try:
            row = probe.probe(session, "fake")
        finally:
            session.close()
        self.assertEqual(row["tool_names"], ["a", "b", "ü"])
        self.assertEqual(row["server_version"], "9")
        self.assertEqual(row["instructions_bytes"], len("Use ü tools.".encode()))


class StdioFailureTest(unittest.TestCase):
    def test_silent_server_times_out(self):
        session = probe.StdioSession([sys.executable, "-c", "import time; time.sleep(30)"], timeout=0.5)
        try:
            with self.assertRaises(RuntimeError):
                session.request("initialize", {})
        finally:
            session.close()

    def test_server_ping_is_answered(self):
        pinger = textwrap.dedent(
            """
            import json, sys
            first = json.loads(sys.stdin.readline())
            print(json.dumps({"jsonrpc": "2.0", "id": first["id"], "method": "ping"}), flush=True)
            pong = json.loads(sys.stdin.readline())
            assert pong.get("result") == {} and "method" not in pong
            print(json.dumps({"jsonrpc": "2.0", "id": first["id"], "result": {"instructions": "ok"}}), flush=True)
            sys.stdin.readline()
            """
        )
        session = probe.StdioSession([sys.executable, "-c", pinger], timeout=5)
        try:
            self.assertEqual(session.request("initialize", {}), {"instructions": "ok"})
        finally:
            session.close()

    def test_server_that_never_reads_still_times_out(self):
        flood = "import json, time\nwhile True:\n    print(json.dumps({'jsonrpc': '2.0', 'id': 'p', 'method': 'ping'}), flush=True)"
        session = probe.StdioSession([sys.executable, "-c", flood], timeout=0.5)
        import time
        start = time.monotonic()
        try:
            with self.assertRaises(RuntimeError):
                session.request("initialize", {})
        finally:
            session.close()
        self.assertLess(time.monotonic() - start, 5)

    def test_close_reaps_a_wrapped_child(self):
        wrapper = "import subprocess, sys, time; subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(30)']); time.sleep(30)"
        session = probe.StdioSession([sys.executable, "-c", wrapper], timeout=0.3)
        import time
        start = time.monotonic()
        try:
            with self.assertRaises(RuntimeError):
                session.request("initialize", {})
        finally:
            session.close()
        self.assertLess(time.monotonic() - start, 5)

    def test_chatty_server_still_times_out(self):
        chatty = "import time\nwhile True:\n    print('log', flush=True)\n    time.sleep(0.01)"
        session = probe.StdioSession([sys.executable, "-c", chatty], timeout=0.5)
        try:
            with self.assertRaises(RuntimeError):
                session.request("initialize", {})
        finally:
            session.close()

    def test_repeated_cursor_raises(self):
        loop = FAKE_SERVER.replace('"c1": (["ü"], None)', '"c1": (["ü"], "c1")')
        session = probe.StdioSession([sys.executable, "-c", loop])
        try:
            with self.assertRaises(RuntimeError):
                probe.probe(session, "loop")
        finally:
            session.close()

    def test_missing_command_prints_an_error_row(self):
        import contextlib
        import io
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            status = probe.main(["stdio", "--", "/nonexistent/mcp-server"])
        self.assertEqual(status, 1)
        self.assertIn('"error"', out.getvalue())


class RedirectTest(unittest.TestCase):
    def test_redirect_is_refused_before_following(self):
        import http.server
        import threading

        hits = []

        class Handler(http.server.BaseHTTPRequestHandler):
            def do_POST(self):
                hits.append((self.path, self.headers.get("Authorization")))
                self.send_response(302)
                self.send_header("Location", "/elsewhere")
                self.end_headers()

            def log_message(self, *args):
                pass

        from unittest import mock
        self.enterContext(mock.patch.dict(os.environ, {"no_proxy": "127.0.0.1", "NO_PROXY": "127.0.0.1"}))
        server = http.server.HTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            session = probe.HttpSession("http://127.0.0.1:%d/mcp" % server.server_port, "Bearer k")
            with self.assertRaises(RuntimeError):
                session.request("initialize", {})
        finally:
            server.shutdown()
            server.server_close()
        self.assertEqual(hits, [("/mcp", "Bearer k")])


class HttpPingTest(unittest.TestCase):
    def test_http_ping_is_answered_on_a_separate_post(self):
        import http.server
        import json as _json
        import threading

        pong = threading.Event()

        class Handler(http.server.BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def do_POST(self):
                msg = _json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                if "method" not in msg:  # the client's pong
                    if msg.get("result") == {} and msg.get("id") == "p1":
                        pong.set()
                    self.send_response(202)
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.send_header("Connection", "close")
                self.end_headers()
                self.wfile.write(b'data: {"jsonrpc":"2.0","id":"p1","method":"ping"}\n\n')
                self.wfile.flush()
                if pong.wait(5):
                    body = {"jsonrpc": "2.0", "id": msg["id"], "result": {"instructions": "ok"}}
                    self.wfile.write(b"data: " + _json.dumps(body).encode() + b"\n\n")
                    self.wfile.flush()

            def log_message(self, *args):
                pass

        from unittest import mock
        self.enterContext(mock.patch.dict(os.environ, {"no_proxy": "127.0.0.1", "NO_PROXY": "127.0.0.1"}))
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        server.daemon_threads = True
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            session = probe.HttpSession("http://127.0.0.1:%d/mcp" % server.server_port, timeout=5)
            self.assertEqual(session.request("initialize", {}), {"instructions": "ok"})
        finally:
            server.shutdown()
            server.server_close()


class SlowChunkTest(unittest.TestCase):
    def test_slow_chunk_size_line_meets_the_deadline(self):
        import http.server
        import threading
        import time

        class Handler(http.server.BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def do_POST(self):
                self.rfile.read(int(self.headers["Content-Length"]))
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.send_header("Transfer-Encoding", "chunked")
                self.end_headers()
                try:
                    while True:  # a chunk-size line that never ends
                        self.wfile.write(b"0")
                        self.wfile.flush()
                        time.sleep(0.02)
                except OSError:
                    pass

            def log_message(self, *args):
                pass

        from unittest import mock
        self.enterContext(mock.patch.dict(os.environ, {"no_proxy": "127.0.0.1", "NO_PROXY": "127.0.0.1"}))
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        server.daemon_threads = True
        threading.Thread(target=server.serve_forever, daemon=True).start()
        start = time.monotonic()
        try:
            session = probe.HttpSession("http://127.0.0.1:%d/mcp" % server.server_port, timeout=0.3)
            with self.assertRaises(RuntimeError):
                session.request("initialize", {})
        finally:
            server.shutdown()
            server.server_close()
        self.assertLess(time.monotonic() - start, 3)


class SecretTest(unittest.TestCase):
    def test_transport_error_never_quotes_the_header(self):
        session = probe.HttpSession("http://127.0.0.1:9/mcp", "Bearer sec\nret-value")
        session.auth = "Bearer sec\nret-value"  # bypass strip(): an inner newline
        with self.assertRaises(RuntimeError) as cm:
            session.request("initialize", {})
        self.assertNotIn("ret-value", str(cm.exception))

    def test_server_error_is_redacted(self):
        session = probe.HttpSession("https://x", "Bearer sekrit")
        err = session._redact("server error: bad token Bearer sekrit / sekrit")
        self.assertNotIn("sekrit", err)

    def test_long_echoed_credential_is_masked_before_truncation(self):
        token = "x" * 500
        session = probe.HttpSession("https://x", "Bearer " + token)
        with self.assertRaises(RuntimeError) as cm:
            probe._match([{"id": 1, "error": {"message": "bad " + token}}], 1)
        self.assertNotIn("xxxx", session._redact(str(cm.exception))[:400])

    def test_json_escaped_credential_is_redacted(self):
        secret = 'x-api-key: ab"c\\def'
        session = probe.HttpSession("https://x", secret)
        with self.assertRaises(RuntimeError) as cm:
            probe._match([{"id": 1, "error": {"message": 'bad ab"c\\def'}}], 1)
        masked = session._redact(str(cm.exception))
        self.assertNotIn("def", masked)

    def test_echoed_credential_is_masked_through_request(self):
        import io
        from unittest import mock

        for secret in ("x" * 500, 'ab"c\\def'):
            body = json.dumps({"jsonrpc": "2.0", "id": 1, "error": {"message": "bad " + secret}})

            class Resp(io.BytesIO):
                headers = {"Content-Type": "application/json"}

            session = probe.HttpSession("https://x", "x-api-key: " + secret)
            with mock.patch.object(probe._OPENER, "open", return_value=Resp(body.encode())):
                with self.assertRaises(RuntimeError) as cm:
                    session.request("initialize", {})
            self.assertNotIn("xxxx", str(cm.exception))
            self.assertNotIn("def", str(cm.exception))

    def test_repeated_cursor_error_omits_the_cursor(self):
        class Fake:
            def request(self, method, params):
                return {"tools": [], "nextCursor": "secret-cursor"} if method == "tools/list" else {}

            def notify(self, method):
                pass

        with self.assertRaises(RuntimeError) as cm:
            probe.probe(Fake(), "s")
        self.assertNotIn("secret-cursor", str(cm.exception))

    def test_auth_is_stripped(self):
        self.assertEqual(probe.HttpSession("https://x", "Bearer k\n").auth, "Bearer k")


class CliTest(unittest.TestCase):
    def test_markdown_after_subcommand(self):
        import io
        from contextlib import redirect_stdout
        with redirect_stdout(io.StringIO()):
            self.assertEqual(probe.main(["list"]), 0)
        with self.assertRaises(SystemExit) as cm, redirect_stdout(io.StringIO()):
            probe.main(["stdio", "--markdown"])
        self.assertEqual(cm.exception.code, 2)


class StdioArgvTest(unittest.TestCase):
    def test_only_the_leading_separator_is_dropped(self):
        import io
        from contextlib import redirect_stdout
        seen = []
        with mock_stdio(seen), redirect_stdout(io.StringIO()):
            probe.main(["stdio", "--name", "x", "--", "srv", "--", "--stdio"])
        self.assertEqual(seen, [["srv", "--", "--stdio"]])


def mock_stdio(seen):
    from unittest import mock

    class Fake:
        def __init__(self, argv):
            seen.append(argv)

        def close(self):
            pass

    return mock.patch.multiple(probe, StdioSession=Fake,
                               probe=lambda session, name: {"server": name, "tools": 0})


class CatalogHttpTest(unittest.TestCase):
    def setUp(self):
        self.posts = posts = []

        class Handler(http.server.BaseHTTPRequestHandler):
            def do_POST(self):
                msg = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                auth = self.headers.get("Authorization")
                posts.append((self.path, auth, self.headers.get("Mcp-Session-Id"), msg))
                if self.path == "/denied":
                    self.send_error(401)
                    return
                if msg["method"] == "notifications/initialized":
                    self.send_response(202)
                    self.end_headers()
                    return
                reply = {"jsonrpc": "2.0", "id": msg["id"]}
                if self.path == "/echo":
                    reply["error"] = {"code": -1, "message": "rejected " + auth}
                elif msg["method"] == "initialize":
                    reply["result"] = {}
                elif msg["params"] == {}:
                    reply["result"] = {"tools": [{"name": "a", "inputSchema": {}}], "nextCursor": "page2"}
                else:
                    reply["result"] = {"tools": [{"name": "b", "inputSchema": {}}]}
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                if msg["method"] == "initialize":
                    self.send_header("Mcp-Session-Id", "session1")
                self.end_headers()
                self.wfile.write(json.dumps(reply).encode())

            def log_message(self, *args):
                pass

        server = http.server.HTTPServer(("127.0.0.1", 0), Handler)
        self.addCleanup(server.server_close)
        threading.Thread(target=server.serve_forever, args=(0.02,), daemon=True).start()
        self.addCleanup(server.shutdown)
        base = "http://127.0.0.1:%d" % server.server_port
        catalog = [
            ("p", "one-key", {"url": base + "/first", "enabled_tools": ["b"]}),
            ("p", "public", {"url": base + "/second"}),
            ("q", "echo", {"url": base + "/echo"}),
            ("q", "denied", {"url": base + "/denied"}),
            ("q", "local", {"command": "unused"}),
        ]
        self.enterContext(mock.patch.object(probe, "catalog_servers", return_value=catalog))
        self.enterContext(mock.patch.dict(os.environ, {
            "no_proxy": "127.0.0.1",
            "MCP_FOOTPRINT_AUTH_ONE_KEY": "Bearer synthetic-one",
            "MCP_FOOTPRINT_AUTH_ECHO": "Bearer synthetic-echo",
        }, clear=True))

    def test_filter_auth_allowlist_and_session_across_json_pages(self):
        out = io.StringIO()
        with redirect_stdout(out):
            status = probe.main(["catalog", "--only", "one-key", "public"])
        self.assertEqual(status, 0)
        rows = [json.loads(line) for line in out.getvalue().splitlines()]
        self.assertEqual([(r["server"], r["authenticated"], r["tool_names"]) for r in rows],
                         [("one-key", True, ["b"]), ("public", False, ["a", "b"])])
        for i, (path, auth) in enumerate([("/first", "Bearer synthetic-one"), ("/second", None)]):
            posts = self.posts[i * 4:(i + 1) * 4]
            self.assertEqual([p[:3] for p in posts],
                             [(path, auth, None)] + [(path, auth, "session1")] * 3)
            init, notify, first, second = [p[3] for p in posts]
            self.assertEqual(init["method"], "initialize")
            self.assertEqual(notify, {"jsonrpc": "2.0", "method": "notifications/initialized"})
            self.assertEqual([m["method"] for m in (first, second)], ["tools/list"] * 2)
            self.assertEqual([first["params"], second["params"]], [{}, {"cursor": "page2"}])

    def test_redacted_server_error_and_unauthenticated_http_error_hint(self):
        out, err = io.StringIO(), io.StringIO()
        with redirect_stdout(out), redirect_stderr(err):
            status = probe.main(["catalog"])
        self.assertEqual(status, 1)
        self.assertNotIn("synthetic-echo", out.getvalue() + err.getvalue())
        rows = [json.loads(line) for line in out.getvalue().splitlines()]
        self.assertEqual([r["server"] for r in rows], ["one-key", "public", "echo", "denied"])
        echo, denied = rows[-2:]
        self.assertIn("rejected [redacted]", echo["error"])
        self.assertNotIn("set MCP_FOOTPRINT_AUTH", echo["error"])
        self.assertIn("HTTP 401", denied["error"])
        self.assertIn("set MCP_FOOTPRINT_AUTH_DENIED", denied["error"])

    def test_unknown_filter_is_rejected_before_any_requests(self):
        for names, invalid in [
            ([], "--only"),
            (["typo"], "typo"),
            (["public", "typo"], "typo"),
            (["typo", "--only", "public"], "typo"),
            (["local"], "local"),
        ]:
            err = io.StringIO()
            with self.subTest(names=names), redirect_stderr(err), redirect_stdout(io.StringIO()):
                with self.assertRaises(SystemExit) as cm:
                    probe.main(["catalog", "--only", *names])
                self.assertEqual(cm.exception.code, 2)
                self.assertIn(invalid, err.getvalue())
                self.assertEqual(self.posts, [])


class CatalogTest(unittest.TestCase):
    def test_every_catalog_server_resolves(self):
        rows = list(probe.catalog_servers())
        self.assertEqual(len(rows), 13)
        for plugin, server, cfg in rows:
            self.assertTrue("url" in cfg or "command" in cfg, (plugin, server))

    def test_auth_header_forms(self):
        self.assertEqual(probe.auth_header("Bearer k"), ("Authorization", "Bearer k"))
        self.assertEqual(probe.auth_header("x-api-key: k"), ("x-api-key", "k"))

    def test_auth_env_name(self):
        self.assertEqual(probe.auth_env_name("composio-server"), "MCP_FOOTPRINT_AUTH_COMPOSIO_SERVER")


if __name__ == "__main__":
    unittest.main()
