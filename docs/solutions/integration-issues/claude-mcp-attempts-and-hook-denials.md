---
title: Distinguishing an MCP dispatch from a Claude hook denial
date: 2026-12-12
category: integration-issues
track: bug
problem:
  A tool-use block can lack a result, and a provider can report the same
  permission error as a host that blocked execution.
tags: [claude-code, mcp, pretooluse, usage]
---

# Distinguishing an MCP dispatch from a Claude hook denial

The yellow-research request budget exposed two ways a transcript can misstate
usage. An interrupted turn can stop after the assistant proposes a call. A
server that received a call can reply with “permission denied”. Counting every
proposal overstates usage. Subtracting every permission error hides real
requests, including retries.

## What the host records

On Claude Code 2.1.335 a zero-allowance hook rejection produced a JSONL
`toolDenialKind` of `permission-rule` and a `permissionDecision.decision` of
`reject`. A local MCP fixture returning a 403 instead produced `accept` and an
error result. Both had `is_error: true`. Stream events attach the per-tool
decision in `tool_result_meta`.

Join the result to the request by tool-use ID. Use the host decision before
falling back to a legacy PreToolUse prefix. Leave missing or contradictory
results pending. Compare the counts with receiving-server logs before claiming
delivery, and use provider records for charges.

## How to test a budget hook

Run the real hook against an inert tool at zero allowance in a loopback-only
namespace. Let the model fixture finish a second turn so Claude can return a
successful JSON result with the expected `permission_denials` entry. Check its
tool name and ID, the broker's one denial, and the server's zero calls. A CLI
crash after the broker denied a request can produce the same two counter values
while leaving no host decision.

The regression cases are in `plugins/yellow-research/tests/research-budget.bats`
and `tests/integration/workflow-cost-baseline.test.ts`. See the
[measurement results](../../research/research-provider-usage.md).
