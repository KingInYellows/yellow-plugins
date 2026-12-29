---
title: 'Updating PR review notes without claiming a human footer'
date: 2026-12-29
category: logic-errors
track: bug
problem: 'Unmarked review notes can be duplicated or left stale on a rerun.'
tags: [yellow-core, review-notes, markdown, github]
---

## Why the heading is insufficient

Earlier versions of `/flow:work` appended a heading and free-form text. A person
could add more text immediately below. No delimiter distinguishes that footer
from the old review. Replacing through the next heading risks deleting it.
Appending another section leaves two competing reports. A clean run can also
mistakenly report that the body needs no change.

## Keep the existing preview boundary

`plugins/yellow-core/lib/flow-work-review-notes.js` scans outside Markdown code
fences, multiline HTML comments, CDATA, processing instructions and raw `pre`,
`script`, `style` and `textarea` blocks. A heading can start on the next line
after any of those blocks closes. For a block such as `<details>` or `<div>`,
the scanner skips heading and fence text until the next blank line or the end of
the list item or quote. Leave a blank line before either marker after this kind
of HTML. Preview stops at an ambiguous marker to protect human text. The helper
adds that blank line when it writes notes ending in a block such as
`</details>`. List items can open a fence on the marker line or on a later
indented line. Leaving the item also leaves that fence. The scanner recognizes
the two Markdown forms of a level-two Review notes heading, with leading hashes
or a dashed underline. The warning ignores capitalization and accepts extra
spaces and tabs between the words. A dashed heading can wrap between the two
words. The scanner does not render arbitrary HTML, so keep examples in fenced
code.

For headings in lists, scan the content after the list marker and measure any
dashed underline from that item's content column. A dedented line of dashes can
be a separate rule. Keep testing the original lines for ownership markers so an
indented or list-prefixed comment cannot authorize an edit.

Only paired markers establish what can change. The preview warns about any
separate unmarked section that will survive. After a clear, a remaining heading
will stop later previews. Without a pair, a review heading stops the preview,
even on a clear. The PR owner can rename their heading or mark the exact old
block as shown in the
[plugin guide](../../../plugins/yellow-core/README.md#earlier-review-notes).

The installed helper runs without the repository's Markdown dependencies. It
looks for exact marker lines at column one. It tracks list indentation because a
less-indented line can continue a paragraph, while a heading or a
[block tag](https://github.github.com/gfm/#html-blocks) can leave the list. On
GitHub, `2. prose` immediately after `[docs]: /link` is still paragraph text.
Only a list starting at one can interrupt that paragraph. A following fence
indented three spaces opens at the top level. This also holds for multiline
definitions and malformed links. A dashed Review notes heading after a possible
definition triggers a conservative warning.

A standalone tag such as `<span>` dedented out of a list ends that item on
GitHub. A code fence after the next blank line can then start at the top level.
A line indented four spaces cannot close that fence. Keeping the old list margin
would let it close and expose a literal marker pair.

A line beginning with `<!` can still be prose. In GitHub's renderer, `<! note`
and `<!doctype html>` continue the paragraph. An uppercase `<!DOCTYPE html>`, a
comment or a CDATA section interrupts it. Use the same test for both the
paragraph boundary and the HTML block. Otherwise a later `2. prose` can appear
to open a list and expose a marker pair inside a fenced example to edits.

After a blank line, a table or a blockquote with a lazy continuation, an ordered
list can start at two. A fence inside that list ends when the text returns to
column one. A second fence there can protect a literal marker example. A table
header can directly follow prose, so compare the delimiter row with the line
immediately above it. Even a four-space continuation replaces the preceding line
as the possible header. Missing the table can make the scanner treat the list's
closing fence as an opener and expose that second example to edits. A table row
followed by dashes is distinct from a heading after the table.

Use only ASCII spaces and tabs as padding in the delimiter row. A nonbreaking
space beside a pipe keeps the row in the paragraph. That changes whether
`2. ~~~sh` can open a list and whether the next indented fence opens or closes
an example. Renderers can disagree about an indented header, a one-column header
without a pipe or padding at either outer pipe. Even a vertical tab or form feed
before the first dash can make GitHub render a table where another renderer
shows prose. If the following list depends on that distinction, preview stops.
Inserting a blank line before the list makes the boundary explicit.

If a different raw closing tag appears on an earlier line than the expected
closer, preview stops. For example, after `<pre>` followed by `</script>`,
GitHub can resume parsing Markdown before `</pre>`. Ignoring an end marker there
can remove text through a later marker. Match the tags or put the example inside
a code fence.

An unfinished fence or comment can hide a marker. If either remains open or a
marker would close an earlier comment, preview stops even on a clear. Correct
the example before retrying.

If a marked section is open when an example hides an end marker, preview stops.
Pairing the start with a later end could delete a human footer. A complete
example outside a managed section stays literal. The scanner recognizes LF, CRLF
and bare CR and uses the original line lengths to locate each edit, even in a
body with mixed line endings. Unicode separators U+2028 and U+2029 in the
opening line of a code fence belong to its info string. Treating either as a
line break could expose literal markers when a second fence followed.

The preview gives `diff` two copies with LF line endings so a bare CR cannot
hide the start or end of a deletion. If these copies match but the proposed body
differs, the preview calls out the line ending change. The original body and the
proposal keep their exact bytes for the publish check.

After argument validation, a preview clears any previous proposal before reading
the notes or PR. A usage error leaves the scratch directory alone. A successful
preview records the PR's node ID, URL, fork status and branch name along with
its body and head commit. A branch can share the same tip with another branch.
An exact branch lookup also rules out a tag with the name of a deleted ref.

PR numbers are local to a repository. Publishing rechecks the preview and passes
the verified HTTPS PR URL to `gh pr edit`. If the default repository changes
after the last read, a number alone could target another PR. The last read and
edit remain separate operations. A concurrent change to the same PR can still
race the edit.

## Regression checks

`tests/integration/flow-work-review-notes.test.ts` runs the helper against a
local Git repository and a simulated GitHub CLI. It exercises replacement,
clear, a human footer, fenced examples after tables, failed previews, changed
targets at the same commit and a switch of the default repository after the last
read. Each refusal must leave the PR untouched.
