#!/usr/bin/env python3
"""Loopback fixture server logging per-run navigation and Refresh events as JSONL."""

import argparse
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import threading
import time
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parent
PAGES = {
    "/": ("index.html", "start"),
    "/index.html": ("index.html", "start"),
    "/quiet.html": ("quiet.html", "start"),
    "/availability.html": ("availability.html", "availability"),
    "/reset.html": ("reset.html", "reset"),
}


class EventLog:
    def __init__(self, path, work):
        # The prepared matrix includes arm-specific worktree paths and row
        # fingerprints. It stays unchanged across retries of this arm.
        self.arm = hashlib.sha256((Path(work) / "matrix.tsv").read_bytes()).hexdigest()
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        header = json.dumps({"arm": self.arm}) + "\n"
        try:
            with self.path.open("x", encoding="utf-8") as handle:
                handle.write(header)
        except FileExistsError:
            with self.path.open(encoding="utf-8") as handle:
                if handle.readline() != header:
                    raise SystemExit("server: event log does not match the prepared arm")
        self.lock = threading.Lock()

    def write(self, event, route, query):
        runs = parse_qs(query).get("run") or []
        entry = {
            "arm": self.arm,
            "ts": round(time.time(), 3),
            "event": event,
            "path": route,
            "run": runs[0] if runs else None,
        }
        line = json.dumps(entry, sort_keys=True) + "\n"
        with self.lock, self.path.open("a", encoding="utf-8") as handle:
            handle.write(line)


class ExplorationHandler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def _send(self, status, content_type, body):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urlsplit(self.path)
        if parsed.path == "/ready":
            self._send(200, "text/plain", (self.server.events.arm + "\n").encode())
            return
        if parsed.path == "/trace.js":
            self._send(200, "text/javascript", (ROOT / "trace.js").read_bytes())
            return
        if parsed.path in ("/events/refresh", "/events/refresh/"):
            self.server.events.write("refresh", parsed.path, parsed.query)
            payload = json.dumps(
                {
                    "code": "ROOM-728",
                    "message": "Shelf index unavailable (ROOM-728)",
                }
            ).encode("utf-8")
            self._send(200, "application/json", payload)
            return
        target = PAGES.get(parsed.path)
        if not target:
            self._send(404, "text/plain; charset=utf-8", b"Not found\n")
            return
        filename, event = target
        self.server.events.write(event, parsed.path, parsed.query)
        self._send(200, "text/html; charset=utf-8", (ROOT / filename).read_bytes())


def create_server(port, log_path, work):
    events = EventLog(log_path, work)
    server = ThreadingHTTPServer(("127.0.0.1", port), ExplorationHandler)
    server.events = events
    return server


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--port", type=int, default=8766)
    ap.add_argument("--work", required=True, help="prepared eval work directory for this arm")
    ap.add_argument("--log", required=True, help="JSONL event log path outside the worktree")
    args = ap.parse_args()
    with create_server(args.port, args.log, args.work) as server:
        server.serve_forever()


if __name__ == "__main__":
    main()
