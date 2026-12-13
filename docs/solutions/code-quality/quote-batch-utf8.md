---
title: 'Validate quote batch identifiers before JSON decoding'
date: 2026-12-13
category: code-quality
track: knowledge
problem: 'Invalid UTF-8 in distinct quote identifiers can decode to the same replacement character.'
tags: [quote-grounding, utf-8, jq]
components: [yellow-core]
---

# Preserve identifier identity in quote batches

Two different byte sequences can become the same text when a JSON reader
replaces malformed UTF-8. Once that happens, checking the decoded identifiers
cannot recover which input row a quote belonged to.

The batch path in `plugins/yellow-core/lib/quote-ground.sh` checks the byte
stream with `iconv` before decoding rows. A conversion failure marks the
stream invalid so the reader can distinguish it from an ordinary end of
input. This matters when valid rows precede the malformed one. The helper
also suppresses parser diagnostics that could repeat submitted text.

Run `bats plugins/yellow-core/tests/quote-ground.bats` after changing the
reader. Keep the malformed identifier and diagnostic checks together.
A rejected batch should return status 2 without echoing the offending row.

Test truncation separately. First verify that a valid row for the sample
file produces a result on its own. In a second batch invocation, send that
row followed by its terminating newline and immediately append byte 0xff
before any bytes of the next row. Assert exit status 2 and no results,
including for the valid first row. With the bad byte at the row boundary,
the converted prefix is complete JSON. A partial second row could cause a
JSON parse error and hide a missing conversion failure marker.
