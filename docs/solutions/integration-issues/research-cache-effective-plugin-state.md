---
title: 'A disabled Claude plugin can still have a cached helper'
date: 2026-12-12
category: integration-issues
track: knowledge
problem: 'Context7 reads and writes continued after a project disabled yellow-research'
tags: [claude-code, plugin-cache, workspace-scope, bash]
components:
  - plugins/yellow-core/lib/run-research-helper.sh
  - scripts/snippets/plugin-list-json.sh
---

# A disabled Claude plugin can still have a cached helper

## Symptom

In [#2015](https://github.com/KingInYellows/yellow-plugins/issues/2015), the
installation registry and version directories survived a workspace disable.
The helper still ran. Choosing the highest cached version when the registry
was unreadable had the same problem.

## Resolution

Use the generated `plugin_list_json` function from the session repository
root first. On Claude Code 2.1.335 in WSL, running the query from a
subdirectory could miss a root-level disable. The list can also include
other projects. Match the exact plugin ID and exclude local or project rows
outside the directory being queried. For an explicit nested session, check
the root and the session separately. A single scoped row cannot enable both.
Treat Git discovery errors as unknown unless Git explicitly reports no
repository. Git has two such messages: the usual one, and a two-line one that
ends with "Stopping at filesystem boundary" when the project is on its own
mount. Limit each plugin-list call to 10 seconds, so a stuck CLI is a miss.
Require a positive enabled state even on the
version fallback path. An empty result preserves the caller's cache miss
contract. The agent can still proceed to an external lookup.

The [plugin source](https://code.claude.com/docs/en/plugins/loading#find-where-a-plugin-came-from)
for a session install is `@inline`. Apply the
[plugin data path rules](https://code.claude.com/docs/en/plugins/manifest-reference#environment-variables)
to the full ID. An enabled source sibling uses `yellow-research-inline`
even if a different marketplace already has a cache. If the child CLI
cannot see the inline plugin, skip it.

When ranking registry entries, `jq @tsv` escapes a literal backslash and
`read -r` preserves both copies. Exclude control characters, then join the
fields with literal tabs so the path survives unchanged.

## Regression check

Run `bats plugins/yellow-core/tests/research-helper-lookup.bats`. The suite
stubs the host's plugin list and uses disposable helpers for miss cases.
Neither a live documentation query nor a model is needed.
