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
The adapter can select `remote.pushDefault` independently of the repository
selected by `GH_REPO` or the GitHub CLI default. A fork may be writable while
the approved PRs are in the upstream repository. Pin the API repository and pass
the verified remote to `submit`. Inspect all effective push URLs, since a single
remote can have more than one. The URLs do not establish which server an SSH
client will reach. Confirm the effective connection, including Git SSH command
overrides and SSH host mappings. Repeat these checks before local registration
and submission.

Verify GraphQL access to the expected repository from the same shell. A
[cloud session with blocked GraphQL](../../stacked-prs-native-migration.md)
pushed branches without opening PRs. A successful read still cannot guarantee
that a later write will succeed.

Only `NOT_IN_STACK` calls for checking whether registration is needed. A
Graphite-owned branch cannot be registered this way. Check the existing PR's
head repository, state and base before running `init`. Local registration
survives a later refusal, so a successful `view` on retry still requires the
full comparison. An error from `init` ends the attempt before `submit`. An
`INCOMPLETE` submit needs inspection because it may already have created some
PRs.

Check the whole stack before submitting. The
[verified output of `view`](../../research/2026-08-18-github-stack-provider-operations-revalidation.md)
includes the name and head SHA of each branch. Even a draft can show
`state: "OPEN"`, so check `isDraft` on GitHub separately. Using `--open` can
make existing drafts ready on other layers. While you confirm draft states,
another worktree can advance a different branch without changing the current
tip. A PR can also change base or close without a new commit. Record the head
and base repositories, base branch, PR number, remote head SHA, lifecycle state
and draft flag.

A branch can exist without a PR, especially after an interrupted submit. Record
the remote ref's exact ID or confirmed absence for every layer. Stop on
unexpected divergence. Rewriting an existing branch requires approval against
its observed tip. Immediately before submitting, rerun `view`, check every
remote ref again and compare all PR fields. Stop on a changed or incomplete
result. The guide uses `${remote:?}` to stop the shell if the remote variable is
unset or empty. These reads narrow the race. The adapter does not lock branches
between the last read and submit.

## Updating the message

Both copies of `gt-amend` use `gt commit amend --no-edit` by default. When the
user requests a new message, the skill offers `gt commit amend -m`. Its
instructions preserve a Linear line but do not copy the resume trailers. Include
those trailers in the new text. The `--no-submit` flag has no effect on the
message input. Keep the original message in the skill. On a clean tracked
branch, a separately approved `gt modify --edit` lets you enter replacement text
literally in the editor. It can also restack descendants, so verify the rewrite
scope first.

The local tests in `tests/integration/smart-submit-resume-trailers.test.ts`
exercise each command with a stand-in for Graphite. They require successful
exits for create, modify and amend, including commands that could fail after
changing Git. They also verify that the staged change reached the amended commit
and which steps the resume reader can still recover from its message.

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

## Local rewrites and remote updates

In a three-branch stack, advance the bottom branch and check out the middle one.
A default `gt restack` can move both the middle and top branches. A later
`gt submit --no-stack --dry-run` previews a submission that excludes the top PR.
By then its local branch may already have moved. When approval covers only the
current branch and its ancestors, verify that the installed CLI supports
`gt restack --downstack` before restacking. Stop if the approved scope cannot be
expressed. Recheck the resulting tips before submission.
