---
title: 'Test plugin root lookup with a versioned installation'
date: 2026-12-13
category: integration-issues
track: knowledge
problem: 'An unversioned fixture hid a mismatch between plugin source directories and installed cache paths.'
tags: [stack-provider, plugin-cache, fixtures]
components: [yellow-core]
---

# Test the installed directory layout

A fixture with adjacent plugin directories can pass while an installed
command fails to find its libraries. The marketplace cache adds a version
directory between the plugin name and its library directory. A relative
walk from another installed plugin lands at a different depth.

The stack commands use the lookup in `scripts/snippets/yellow-core-root.sh`.
It checks the supplied plugin root first, then considers enabled
yellow-core installations reported by the CLI. A project or local row
must match this checkout. A missing library in a higher-ranked candidate
lets the lookup continue to the next matching installation.

For both runs, start Step 1 of `/stack:status` inside the same temporary Git
checkout with `CLAUDE_PLUGIN_ROOT` unset. Keep `stack-provider-state.js` and
`stack-tooling-probe.js` in the checkout's `plugins/yellow-core/lib` throughout.
Have the CLI stub report a single enabled user installation at an absolute,
versioned path outside the checkout. Put both libraries in its `lib` directory.

Leave `.yellow-stack.yml` absent and report no other plugins. On the first
run, parse the JSON after `=== classification ===` and require `state` to
equal `UNSELECTED`. Reject any `stack_provider_error:` line. The heading
alone appears even when the classifier fails. Remove only the installed
copy of `stack-provider-state.js` and repeat Step 1. Assert that stdout
contains `stack_provider_error: state library not found`. Both runs can exit
successfully, so the exit code alone cannot distinguish these outcomes.
The checkout must never supply the missing library.

## Automated coverage

Run `bats plugins/yellow-core/tests/stack-provider-root.bats` for resolver
behavior. Its install fixture uses an unversioned directory. The missing
library test expects an empty resolver result, and a separate test searches
for the error message in the command source. Neither executes the command
against a versioned installation. Keep the manual check above until a test
covers that layout and observes `stack_provider_error` at runtime.

Run `pnpm validate:snippets` to detect drift in the generated copies.
