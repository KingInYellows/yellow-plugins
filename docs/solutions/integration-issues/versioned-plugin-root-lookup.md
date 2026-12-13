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

For a manual check, unset the plugin root and give the CLI fixture an
absolute, versioned install path. Include a separate checkout with the
same library names. Run Step 1 of `/stack:status` in the fixture and check
that the installed libraries produce a classification. Remove one required
library with no other qualifying install and repeat Step 1. Assert that stdout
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
