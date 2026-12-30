---
title: 'Checking a submit message against the intended branch and commit'
date: 2026-12-29
category: logic-errors
track: bug
problem:
  'A matching issue line can be committed to a different branch. A check for
  missing lines also misses a link after an explicit omission.'
tags: [yellow-core, git, linear, submit, branch]
---

## Reproduction

Two feature branches can initially share a tip. A switch between audit and
commit leaves the commit ID unchanged. Conversely a branch can advance while its
name stays the same. In both cases a later search for the right issue ID can
pass on the wrong work. An older provider can also write a line inferred from
the branch even when the caller chose `none`.

## Read the approved object

The
[manual validator](../../../plugins/yellow-core/README.md#checking-a-submit-message-by-hand)
compares a literal local branch and a full 40- or 64-digit commit ID before and
after checking the message. The lookup uses the full local branch ref. An unborn
branch can still resolve `HEAD^{commit}` through a tag named `HEAD`. The checker
follows symbolic refs to the branch Git would update. It checks aliases in both
directions. A local trunk that points to the approved feature branch would
advance with it, so the check stops even if the tip still matches. A name
differing from trunk only in case stops on every platform, since those names may
identify the same loose ref on a case-insensitive filesystem. Git applies its
[directory ownership settings](https://git-scm.com/docs/git-config#Documentation/git-config.txt-safedirectory).
The operator supplies the intended trunk and repository context. The checker
refuses the trunk, a detached checkout, an unreadable revision and Git
environment overrides that redirect the checkout or its object stores. For
instance, if `GIT_OBJECT_DIRECTORY` points to an empty directory, the caller's
Git can lose access to the tip even though a subprocess that drops the override
still reads it. Both modes refuse this variable and
`GIT_ALTERNATE_OBJECT_DIRECTORIES`. The checker also refuses inherited runtime
configuration via `GIT_CONFIG_COUNT` or `GIT_CONFIG_PARAMETERS`. A launcher can
pass settings this way that an isolated Git process would miss. Return to the
intended checkout in a regular shell and verify it again.

It reads a committed message from the approved object with replacements
disabled. Refuse commits that declare another encoding, since Git may recode
even ASCII bytes before showing the message. A provider using ordinary Git reads
can see a different message for that same ID. Both modes therefore stop on a
replacement ref for the approved tip, even when the last component of a nested
ref starts with an uppercase object ID followed by a suffix. They also refuse a
custom replacement namespace. Draft mode reads standard input through EOF and
refuses a detected TTY. The limit is 1 MiB for the draft or raw commit object
including headers. Messages must be UTF-8 with LF or CRLF endings.

Only the exact provider line can satisfy a requested link. The subject and body
need a blank separator. The link may immediately follow another body line. The
checker refuses other
[Linear linking words](https://linear.app/docs/github#magic-words) followed by
an issue key or a Linear issue URL, even across line breaks. This includes
relation and suppression instructions such as `Related to ENG-123` or
`Ignore ENG-123`. The same check applies to ambiguous text such as
`fix: ENG-123`, examples and attribution trailers. The rejection check looks
through common inline tags, formatting and line breaks. It checks Markdown link
labels and destinations, including references inside parentheses such as
`Closes ([ticket])` when `ticket` names a Linear issue. In
`Closes [the [login] bug][ticket]`, the definition of `ticket` determines the
destination even with brackets in the link text. A label can also contain
escaped brackets. For example, `Closes [login \[ticket\]]` can resolve to a
Linear issue using a definition in a separate paragraph. In
`Closes [ticket](see notes)` the space breaks the inline destination. The
shortcut `[ticket]` can still link to an issue defined elsewhere. A list item
such as `- title` on the next line can interrupt a link title or explicit
reference label, leaving the same shortcut active. The checker looks for
paragraph breaks before removing formatting. A complete link can span lines
within one paragraph and takes precedence over a shortcut.

Use a single destination for each reference label. GitHub displays the first
definition. The check stops if any definition for a referenced label names a
Linear issue, even a second definition hidden in the rendered text. Remove the
duplicate and check the stored message again. A Linear issue URL anywhere after
a linking word in the same paragraph can trigger a stop, even if it was meant as
context. Put unrelated links in a separate paragraph and check the stored
message.

A closing fence can have trailing spaces or tabs. A nonbreaking space can leave
the line inside the example. Only the literal approved line can pass. Open
fences, HTML comments, raw text, declarations, processing instructions and CDATA
can hide that line. In ordinary prose, `<!--` within a closed inline code span
does not start a comment. An example tag after prose, such as `Example: <code>`
or `Example: <pre>`, can hide the next line. An inline `<code>` element keeps
the directive inside the example even though Markdown continues in the same
paragraph. The scanner follows quoted attributes and code spans across lines. A
closing tag inside either one leaves the example open. Link titles, image
descriptions and reference definitions can also contain literal tags. For
example, `[docs](/guide "</code>")` cannot close an example. The same tag in the
visible text of a link can close it. An inner link can prevent an outer link
from rendering, which exposes the outer title as ordinary text. Resolve
reference definitions on either side of the use before skipping a title. For a
wrapped label or destination in a blockquote, remove the repeated quote markers
before interpreting the link. Brackets inside an angle-bracketed URL are part of
the URL. A deeper quote starts a new block. Within lists, count indentation from
the current item's content column. A definition four spaces from the margin can
belong to a nested item. Four spaces beyond that item's content column still
mark literal code. Count each marker even when consecutive items begin on the
same line. An ordered list interrupting prose starts at one. Later list items
can use other numbers. For quoted code, count the four spaces after the quote
marker and its optional space. Expand tabs to four-column stops before measuring
indentation. Measure each line before deciding whether it continues a paragraph.
Walk list and quote markers in order, keeping list indentation local to each
quote. Measure each list margin at its own quote depth. A fence or raw HTML
block can open immediately after a list marker. An unindented directive leaves a
list or quote but stays inside a top-level open fence. A closing fence uses the
same list indentation as its opener. A generic HTML block ends when its quote or
list item ends. An outdented blockquote starts a separate paragraph even if the
quote depth is unchanged. Only a valid inline tag can hide brackets inside an
attribute. In `<foo [ref]>`, the reference can still resolve to a link. Complete
processing instructions and uppercase declarations can contain brackets without
creating a link. In an inline CDATA example, GitHub still resolves the
reference. Use a code span for literal XML.

Inside a list or quote, remove the container markers before reading a raw
`<pre>` block. Backticks there remain literal, even around a closing tag. In a
standalone `<pre>` block, Markdown can resume at the first literal `</pre>` in
an attribute. The rendered HTML still treats that text as part of the attribute.
A wrapped attribute can even lose its closing quote when Markdown escapes the
next line. Check the rendered tag separately and stop if the quote is unfinished
at that boundary. Use a fenced example to remove the ambiguity.

A fence or a raw block such as `<pre>` can interrupt prose with an unfinished
inline comment. A comment starting a block instead keeps fence markers literal
until that comment closes. In a block of raw HTML, backticks are literal. A
fence marker inside a block such as `<div>` stays literal through the next blank
line. Read tags across those lines as a unit. For example, in this fragment the
apparent closer on the fourth line belongs to the title attribute. The last line
is still part of the example.

```text
<div>
<pre>
<em title="first
</pre>">example</em>
Closes ENG-123
```

Close the example with a real `</pre>` before the directive. A blank line inside
an unfinished attribute can return control to Markdown and hide the directive.
Stop when the block ends before the quote closes.

A complete tag such as `<span>` on its own line can start a block after a
heading or closing fence even without a blank line. Inside an open paragraph,
the same tag leaves the following fence active. A nested `<pre>` can stay open
across a blank line. A closing tag shown as code leaves it open. Put the actual
closing tag on its own line before the approved line. Close comments on the same
line in raw blocks, or move examples into a fenced block. An ID alone in
ordinary prose can remain. The checker can stop on ambiguous markup, including
an unclosed fence before an issue definition. It cannot predict every way an
external service might link an issue.

## Check the message Git actually saved

A successful draft check covers only the input. With
[`commit.cleanup=strip`](https://git-scm.com/docs/git-commit#Documentation/git-commit.txt---cleanupmode)
and `core.commentChar=C`, a commit from a file can lose the `Closes` line but
retain a following `Flow-Work-Step` trailer. Inspect the saved message and run
the committed check on the reviewed new tip with the original decision before
submitting. Stop if the saved directive differs.

## Preserve trailer placement

Git can ignore trailers after its
[scissors line](https://git-scm.com/docs/git-commit#Documentation/git-commit.txt-scissors).
The check refuses the full scissors marker, even in a quoted example, since the
comment prefix is configurable.

Git reads the last trailer paragraph. A `Flow-Work-Step` line before the Linear
decision can disappear from the parser even if another valid one follows it. The
checker accepts canonical colon trailers together at the end, separated from the
body by one or more blank lines containing only spaces or tabs. A step can share
that paragraph with `Co-authored-by` and `Signed-off-by` trailers. This checks
layout only. Local `trailer.separators` can change what Git recognizes, and a
missing trailer leaves nothing to inspect.

`tests/integration/flow-work-submit-message.test.ts` checks the option syntax
and message rules without setting up a Git repository.
`tests/integration/flow-work-submit-markdown.test.ts` covers shortcut links,
paragraph boundaries and multiline examples.
`tests/integration/flow-work-submit-check.test.ts` compares the layout with
Git's parser, exercises changed checkouts and runs the commit blocks from both
providers using real local Git and a stand-in for `gt`. The fixture supplies the
decisions and draft text. A passing check is a snapshot. It gives no assurance
about a later write, the target of a remote submission or the skill loaded in a
running session.
