---
title: 'SHC-011 must check the complete mktemp argument'
date: 2026-12-28
category: code-quality
track: bug
problem:
  'A trailing comment can trigger a false alarm while a continued suffix escapes
  the check'
tags: [shell, mktemp, validator, macos]
components: [scripts/validate-shell-compat.js]
---

## Problem

In `mktemp /tmp/a-XXXXXX # rename to a-XXXXXX.txt`, the suffix belongs to the
comment. In the example below the shell passes the suffix as part of the same
argument. BSD mktemp only replaces trailing X characters, so this template can
reuse a literal filename.

```sh
mktemp /tmp/a-XXXXXX\
.txt
```

## Solution

Read each argument at the current position. Stop at an unquoted hash that begins
a word. Preserve hashes in quotes and within names. Join backslash continuations
within an argument before checking its suffix. Keep the original source offsets
so the diagnostic names the line where the command starts, including for
examples in Markdown prose.

Run
`pnpm exec vitest run tests/integration/validate-shell-compat.test.ts -t SHC-011`
to check comments, quoting, continuations and source lines.
