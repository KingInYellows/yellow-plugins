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

Scope tool-use IDs to a single workflow and agent launch. A transcript copy
can contain the result while another has the request. Keep the outcome until
all copies are available, even if the result arrives first. Use the host
decision before falling back to a legacy PreToolUse prefix. Leave missing or
contradictory results pending. Compare the counts with receiving-server logs
before claiming delivery, and use provider records for charges.

## How to test a budget hook

An independent host rule could block the same request. First prove the inert
tool can run. In a loopback-only namespace, issue three requests with the same
settings and a disposable one-slot broker. Confirm the first reaches the
receiver. The second must hit the exhausted allowance. Force the third hook
process to exit 1 without JSON to test `onFailure: block`. Check that neither of
these two reaches the receiver and that the successful final host result lists
exactly their tool name and IDs under `permission_denials`. A CLI crash after a
broker refusal leaves no host decision.

The host can run startup hooks before the first tool call. Disabling session
persistence still permits hook scripts to write files. Mount the real project
and profile read-only for the probe so it keeps their hook settings. Give it a
private temporary filesystem and leave the broker socket visible beside it.
Test a profile write on both the successful and the failed preflight paths.

Keep the test ledger separate and verify a fresh terminal answer before
increasing the real allowance. Flush queued input each time control returns from
the child. A test that writes a numeric answer before the prompt could otherwise
hide unintended budget extensions.

Treat damaged assistant messages in either the main or conductor transcript as
incomplete evidence. Keep valid neighboring tool blocks and their counts as
lower bounds even if a known conductor has a complete trace.

The regression cases are in `plugins/yellow-research/tests/research-budget.bats`
and `tests/integration/research-provider-usage.test.ts`. See the
[measurement results](../../research/research-provider-usage.md).
