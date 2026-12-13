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

For a regression test, unset the plugin root and give the CLI fixture an
absolute, versioned install path. Include a separate checkout with the
same library names. Verify that a complete install wins and that removing
a required library produces a lookup error when no other install qualifies.
The checkout must never supply the missing library.

Run `bats plugins/yellow-core/tests/stack-provider-root.bats` and
`pnpm validate:snippets` to cover lookup behavior and both generated copies.
