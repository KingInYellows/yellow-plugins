---
title: 'Keeping provider settings when the branch is already committed'
date: 2026-12-29
category: workflow
track: bug
problem: 'Submit skills stop on clean trees with commits still to publish.'
tags: [github-workflow, gt-workflow, graphite, yq, submit]
---

## A clean checkout still has provider state

Both submit skills start with uncommitted changes. Running one again on a clean
checkout does not establish that the existing commits are published. An empty
extra commit or a message rewrite can also change the tip used for review. Check
the repository, provider, branch, commit and intended Linear line before using
the manual procedure in the provider README.

## GitHub registration

The
[GitHub guide](../../../plugins/github-workflow/README.md#when-all-changes-are-already-committed)
uses the runtime adapter. Its shell exit status can be zero even on a refusal.
Only `NOT_IN_STACK` calls for checking whether registration is needed. A
Graphite-owned branch cannot be registered this way. An error from `init` ends
the attempt before `submit`. An `INCOMPLETE` submit needs inspection because it
may already have created some PRs.

Check the whole stack before submitting. The
[verified output of `view`](../../research/2026-08-18-github-stack-provider-operations-revalidation.md)
includes the name and head SHA of each branch. Even a draft can show
`state: "OPEN"`, so check `isDraft` on GitHub separately. Using `--open` can
make existing drafts ready on other layers.

## Graphite settings

The
[Graphite guide](../../../plugins/gt-workflow/README.md#when-all-changes-are-already-committed)
describes the settings that the CLI does not read. An explicit false for
`submit.restack_before` is easy to lose. With the kislyuk `yq` wrapper, the
skill's expression prints a blank line for both inputs.

```sh
printf 'submit:\n  restack_before: false\n' | yq -r '.submit.restack_before // ""'
printf '{}\n' | yq -r '.submit.restack_before // ""'
```

The `jq` alternative operator treats both false and null as missing. The
documented default for an empty value is true. Confirm the original boolean in
`.graphite.yml` before a manual submission. A false value skips the separate
restack. Draft and merge-when-ready default to false, so a test restricted to
those two flags would miss this difference.
