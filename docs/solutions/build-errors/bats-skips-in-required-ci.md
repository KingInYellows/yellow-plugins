---
title: 'A required Bats job can pass while its tool-dependent cases skip'
date: 2026-12-13
category: build-errors
track: knowledge
problem:
  'A missing Universal Ctags binary can silently remove coverage from the review
  ledger suite.'
tags: [bats, ctags, ci]
components: [yellow-review]
---

# Keep tool-dependent Bats cases active in CI

A green job can hide a missing prerequisite. In the review ledger suite, a
machine may have a command named `ctags` that lacks the Universal Ctags features
the tests use. Checking only whether the command exists misses that case.

The yellow-review matrix in `.github/workflows/validate-schemas.yml` installs
Universal Ctags and checks the version banner on the same runner that executes
the tests. In `plugins/yellow-review/tests/review-ledger.bats`,
`require_universal_ctags` fails in CI when the tool is unavailable or unusable.
Local runs may skip those cases.

When moving tests between jobs, move the prerequisite check with them. Run the
dependent cases with the tool present, then run the CLAUDE-49 regression case to
exercise the missing-tool behavior. Check the TAP output for skips before
treating a local pass as coverage.

## When a working tool sometimes appears unavailable

An early match from `grep -q` can close a pipe while `ctags --list-fields` is
still writing. Under `pipefail` the producer's SIGPIPE (status 141) then makes
the ledger cache a negative result for the whole invocation. A class and a
method cited on the same line can collapse into one finding.

The probe records each match in `awk` and decides in the `END` block after
reading to EOF. The field name must be exactly `end`. Bash's `PIPESTATUS`
reports both results, including a producer that prints a match and then
fails. The caller's shell options stay unchanged.

Use `--options=NONE` for both capability checks and tag extraction. A local
`.ctags.d` file can otherwise break a probe even when extraction works.
Use the same timeout and one-second kill grace period on all three calls.
Try `gtimeout` if `timeout` lacks `-k`. If neither works, leave scopes
unverified. A producer error or timeout emits a diagnostic on stderr and
the probe caches the failure. Exercise these cases with
`plugins/yellow-review/tests/review-ledger-ctags.bats`. The fixture puts a match
before more than a pipe buffer of text and checks both finding IDs over two
reviews.

Keep a partial tag file out of the successful cache. An empty result after
a successful extraction can rule out the original scope. A timeout, failed
producer or unreadable tag stream leaves the scope unknown. The test first
records a verified method, then rechecks the same anchor under each outcome.
A failed extraction must report `unverifiable` with exit status 6.
