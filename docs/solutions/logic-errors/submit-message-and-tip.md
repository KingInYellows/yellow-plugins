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
branch can still resolve `HEAD^{commit}` through a tag named `HEAD`. The
operator supplies the intended trunk and repository context. The checker refuses
the trunk, a detached checkout, an unreadable revision and Git environment
overrides that redirect the checkout. It reads a committed message from the
approved object without replacement refs. Draft mode reads standard input. The
limit is 1 MiB for the draft or raw commit object including headers. Messages
must be UTF-8 with LF or CRLF endings.

The check covers the two provider directives. An uppercase ID in ordinary prose
cannot satisfy a required link. A line starting with a link-like directive and
issue key, even inside an example, can cause refusal. Differences in case,
spacing or punctuation are never accepted as the requested line. A second
directive also fails. The checker does not try to interpret every form of
automatic issue linking on external services.

## Preserve trailer placement

Git reads the last trailer paragraph. A `Flow-Work-Step` line before the Linear
decision can disappear from the parser even if another valid one follows it. The
checker accepts canonical colon trailers together at the end, separated from the
body by one or more blank lines containing only spaces or tabs. A step can share
that paragraph with `Co-authored-by` and `Signed-off-by` trailers. This checks
layout only. Local `trailer.separators` can change what Git recognizes, and a
missing trailer leaves nothing to inspect.

`tests/integration/flow-work-submit-check.test.ts` compares the layout with
Git's parser, exercises changed checkouts and runs the commit blocks from both
providers using real local Git and a stand-in for `gt`. The fixture supplies the
decisions and draft text. A passing check is a snapshot. It gives no assurance
about a later write, the target of a remote submission or the skill loaded in a
running session.
