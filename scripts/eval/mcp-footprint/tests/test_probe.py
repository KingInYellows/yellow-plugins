import json
import os
import sys
import textwrap
import unittest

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
        self.assertEqual((row["instructions_bytes"], row["descriptor_bytes"]), (0, 0))

    def test_enabled_tools_filter(self):
        tools = [{"name": "keep"}, {"name": "drop"}]
        self.assertEqual(probe.measure("s", {}, tools, ["keep"])["tool_names"], ["keep"])

    def test_prefix_is_4096_code_points(self):
        row = probe.measure("s", {"instructions": "ü" * 5000}, [])
        self.assertEqual(len(row["instructions_prefix"]), 4096)


class ParseTest(unittest.TestCase):
    def test_sse_picks_matching_id(self):
        body = 'event: message\ndata: {"jsonrpc":"2.0","method":"x"}\n\ndata: {"jsonrpc":"2.0","id":2,"result":{"ok":1}}\n\n'
        self.assertEqual(probe.parse_response(body, "text/event-stream", 2), {"ok": 1})

    def test_json_error_raises(self):
        with self.assertRaises(RuntimeError):
            probe.parse_response('{"id":1,"error":{"code":-1}}', "application/json", 1)


class StdioTest(unittest.TestCase):
    def test_paginates_and_skips_non_json(self):
        session = probe.StdioSession([sys.executable, "-c", FAKE_SERVER])
        try:
            row = probe.probe(session, "fake")
        finally:
            session.close()
        self.assertEqual(row["tool_names"], ["a", "b", "ü"])
        self.assertEqual(row["server_version"], "9")
        self.assertEqual(row["instructions_bytes"], len("Use ü tools.".encode()))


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
        self.assertEqual(hits, [("/mcp", "Bearer k")])


class SecretTest(unittest.TestCase):
    def test_transport_error_never_quotes_the_header(self):
        session = probe.HttpSession("http://127.0.0.1:9/mcp", "Bearer sec\nret-value")
        session.auth = "Bearer sec\nret-value"  # bypass strip(): an inner newline
        with self.assertRaises(RuntimeError) as cm:
            session.request("initialize", {})
        self.assertNotIn("ret-value", str(cm.exception))

    def test_auth_is_stripped(self):
        self.assertEqual(probe.HttpSession("http://x", "Bearer k\n").auth, "Bearer k")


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


class CatalogTest(unittest.TestCase):
    def test_every_catalog_server_resolves(self):
        rows = list(probe.catalog_servers())
        self.assertTrue(rows)
        for plugin, server, cfg in rows:
            self.assertTrue("url" in cfg or "command" in cfg, (plugin, server))

    def test_auth_header_forms(self):
        self.assertEqual(probe.auth_header("Bearer k"), ("Authorization", "Bearer k"))
        self.assertEqual(probe.auth_header("x-api-key: k"), ("x-api-key", "k"))

    def test_auth_env_name(self):
        self.assertEqual(probe.auth_env_name("composio-server"), "MCP_FOOTPRINT_AUTH_COMPOSIO_SERVER")


if __name__ == "__main__":
    unittest.main()
