---
title: 'Verify which reviewers a headless Claude Code command launched'
date: '2026-12-12'
category: integration-issues
track: knowledge
problem:
  'A successful CLI result can hide a missed command or an earlier tool denial.'
tags:
  - claude-code
  - review-dispatch
  - evaluation
components:
  - scripts/eval/review-gate/plugin-markdown/dispatch.py
  - plugins/yellow-review/commands/review/review-pr.md
---

# Verify which reviewers a headless Claude Code command launched

## Symptoms

The first CLAUDE-328 calibration read the fixture, finished successfully and
started zero reviewers. Another run completed all ten reviewers but recorded two
denied tools. Reading only its final result would have counted a clean pass.

## What happened

Claude Code 2.1.335 listed `yellow-review:review:review-pr` for
`commands/review/review-pr.md` in the stream's `system.init.slash_commands`. The
prompt used `/yellow-review:review:pr`, derived from the frontmatter name. That
spelling was absent from the registry.

With the registered spelling, a child searched the parent of the one-file
checkout for related files. Access was restricted to the checkout and a sibling
input directory. The first result event contained the two permission denials,
the second none. Both reported the same cumulative cost.

## How to verify a run

1. Check the exact slash command and available agents in the host's init event.
   Require exactly one matching inline plugin registration at each staged path.
   Keep case labels out of working directories and commit subjects. Keep the
   input in a private directory beside the checkout. Put only those two
   directories under a dedicated fixture root. Keep all traces, stderr, plugin
   files and unrelated repositories outside it.
2. Match the lead's successful Read result to the input commit pair and diff
   digest. Correlate each top-level Agent or Task call with its host
   `task_started` event, launch result and `task_notification` by tool ID and
   task ID. Verify the subagent type, resolved model and completed status.
3. Verify each child received the entire fenced diff or read the pinned input.
   In one baseline run the lead read the full diff and omitted three headers
   from every reviewer prompt. Match a parseable report to each completed task.
   Count an absent or malformed return as unknown, even on a successful launch.
4. Check every result for errors or denials and use the final cumulative model
   usage once. A planned roster or a lead's textual report cannot prove a
   reviewer ran. Keep emitted findings separate from ledger outcomes.

The
[dispatch controls](../../../scripts/eval/review-gate/plugin-markdown/README.md)
exercise these cases offline, including a failed earlier result followed by a
successful one. Recheck the host event format when changing CLI versions.
