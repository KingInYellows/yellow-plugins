---
title: 'Invalid UTF-8 in a log line can stall the MCP footprint probe'
date: '2026-12-28'
category: 'integration-issues'
track: bug
problem: 'The stdio probe times out even when the server replies immediately'
tags: [mcp, stdio, python]
components:
  - scripts/eval/mcp-footprint/probe.py
---

# Invalid UTF-8 in a log line can stall the MCP footprint probe

If a local server replies promptly but the probe reports a timeout, check
stderr for a `UnicodeDecodeError` in `StdioSession._pump`. Python decodes
stdout before the probe can skip log lines. A single invalid byte used to
terminate the reader thread, leaving the request waiting on an empty queue.
Increasing the deadline only delayed the same error.

The probe now decodes with `errors="replace"` so the reader can reach the next
JSON-RPC reply. It still requires an object for `result` and an explicit
`tools` array on each list page. An empty array remains valid.

Run `python3 -m unittest discover -s scripts/eval/mcp-footprint/tests` to
check the local fixture that writes a bad log line followed by a valid reply.
