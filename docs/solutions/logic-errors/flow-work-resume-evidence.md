---
title: 'Checking Git trailers and pull request identity on resume'
date: 2026-12-29
category: logic-errors
track: bug
problem: 'Hidden Git trailers or changed PRs can repeat or skip plan steps.'
tags: [yellow-core, git, trailers, resume, pull-requests]
---

## Reproduction

Commit a task with an empty checkbox and a final paragraph containing
`Flow-Work-Step: plans/example.md#1`. With `trailer.separators=%`, Git can
return success and no trailer. A reader interpreting that as an empty plan would
repeat work. Conversely, a delimiter byte in another trailer's value could cause
the old reader to report an extra step.

Replacing an ancestor with `git replace` can change its message and parents
while both branch tips stay fixed. A different local setting,
`trailer.fws.key=Flow-Work-Step`, can make Git report an unrelated `fws:`
trailer as step evidence. An output key with a trailing colon and space can even
hide the original step.

Stack mode has another ambiguity. Reading a local tip before the PR lookup and
comparing the response with just that tip can mark an old version done after the
branch advances. A partial PR row can also look like no match.

## Verification

`plugins/yellow-core/lib/flow-work-resume.js` passes `--no-replace-objects` to
Git for every read, including ancestry checks, merge-base selection and the
trailer scan. This keeps the original commit range and messages together. Git
still honors replacement refs outside the helper.

Git applies configured trailer keys before filtering by name. The reader checks
for these mappings using the same configuration as `git log`. `GIT_CONFIG`
redirects only `git config`, so the helper omits that variable when reading
separators, aliases and comment markers. If any output keys are configured, the
reader selects messages containing the literal key and parses them with
`git interpret-trailers` in isolation. This prevents an alias in a shared Git
directory or an inherited command-line setting from rewriting a step. A failed
configuration read stops the scan.

Git also uses configured names to decide whether a final paragraph containing
prose qualifies as a trailer block. Removing `trailer.refs.key=Refs` can hide a
literal step beside `Refs:` and a line of prose. Register each name and
effective output token with the inert `where=end` setting in the isolated
parser. Git can recognize the paragraph without rewriting stored names or
running a configured trailer command.

The isolated parser needs the configured comment marker as well as the
separators. With `core.commentChar` set to `;`, a retained `;` comment after a
step can make that step disappear if the parser defaults to `#`. Replay only
`core.commentChar` and `core.commentString` in their original order. Git before
2.45 ignores `core.commentString`, while newer Git treats the two names as
aliases. Strict UTF-8 decoding accepts a literal U+FFFD marker and stops the
scan if the configuration contains malformed bytes. Request UTF-8 explicitly on
both Git log reads. Otherwise `i18n.logOutputEncoding` can change a retained
comment marker before isolated parsing, or add zero bytes to the trailer values
that the direct scan reads.

The reader asks Git to parse the trailer block, giving it a colon alongside the
configured separators for that process. A separator in any capitalization of the
key can split the name before Git compares it. For example, `W` splits the
standard key but can terminate `flow-work-stepW plans/example.md#1`. Reading
each spelling separately can lose both steps when one paragraph mixes them with
an attribution.

In this case the reader selects messages containing the key and normalizes
legacy delimiters in memory. This includes an attribution such as
`Reviewed-byW A <a@example.invalid>`. Converting only the step would leave an
unrecognized line beside it and Git could reject the whole paragraph. The reader
leaves indented continuations and literal step keys alone. With `Refs`
configured, `RefsWissue:42` uses the legacy delimiter and the colon belongs to
the value. Use the configured name or output key for that check. Even an empty
`[trailer ""]` subsection can supply an output key. When a comment marker is
configured, `git stripspace --comment-lines` on one blank line gives the active
marker, including any carriage return. Leave matching lines intact. Turning
`NoteW retained` into `Note: retained` can otherwise give a paragraph of prose
enough trailers to count a step. Conversely, replacing a legacy delimiter with a
colon can turn a real step into a comment. In that case, insert a space before
the colon or use the space alone if it is already a separator. The reader passes
each message to
[`git interpret-trailers --parse --no-divider`](https://git-scm.com/docs/git-interpret-trailers)
so Git evaluates the whole block, including attribution and continuation lines.
A failed read or parse stops recovery without returning partial results. A
malformed line can still prevent Git from recognizing a whole paragraph. The
reader uses pinned commits for the scan and checks the checkout, head, base and
default branch selection afterwards. It reads the symbolic `HEAD` on both sides
of the tip lookup, including on the final check. Switching to another branch at
the same commit leaves the first branch's tip unchanged. After the last read,
another process can still change the checkout. A nonstandard delimiter still
needs to be configured in the reading checkout. A submit that copies trailers
using Git's local separators can drop a colon trailer when that setting excludes
`:`. The reader cannot recover lines removed by a rewrite.

Git can resolve `HEAD` on an unborn branch or even `refs/heads/feat/x` after
deletion through a tag of the same name. Read the exact branch and its object ID
together with `git show-ref --verify --hash`. Resolve that ID to a commit. A
separate existence check could pass for a new tip while returning an old commit.
Only a failed lookup needs a separate check for a missing branch.

Try `origin/main`, `origin/master`, `main` and `master` in order only when
`origin/HEAD` itself is absent. A branch rename can leave that symbolic ref
pointing to a deleted branch while an older `main` still exists. The range from
`main` could count steps already on the renamed trunk. A dangling or
non-symbolic default stops the scan. Verify the new trunk, then refresh
`origin/HEAD` or supply its exact ref with `--base`. A failed read also stops
the check. An ambiguous `--base` needs a qualified name such as
`refs/heads/develop`. For a full ref, use the object ID from
[`git show-ref --verify --hash`](https://git-scm.com/docs/git-show-ref) before
peeling to a commit. Otherwise a tag named `refs/heads/develop` can make even
the qualified lookup ambiguous.

For stack items, resolve the repository URL with
[`gh repo view`](https://cli.github.com/manual/gh_repo_view) even for an
explicit `--repo owner/name`. That form leaves host selection to the CLI. When a
mirror has the same slug, give `--repo HOST/OWNER/REPO` and require the resolved
URL to match the host as well as the slug. Pass the resulting `HOST/OWNER/REPO`
to [`gh pr list`](https://cli.github.com/manual/gh_pr_list) so a mirror on
another host cannot supply an empty list or matching PR. Check each PR URL
against the host, owner, repository and number. Validate the requested branch
and the fork indicator, and re-read the local ref after checking the reflog if
the branch was deleted. In that case, require the PR to have merged into the
supplied `--trunk`. A planned parent named by `--base` can still be unmerged.
Asking for one row beyond the limit of 20 detects a truncated list. Duplicate
numbers or an unreadable or partial response stop the operation before it can
tick or rebuild the item. If the checkout changes, retry from the intended
branch. If a reused branch name has more than 20 matching PRs, review the
history manually.

`tests/integration/flow-work-resume.test.ts` exercises these checks with real
local Git history and a stand-in GitHub CLI. A separate test uses an empty child
branch above a parent containing a completed step. The selected base determines
whether that step appears. With no explicit base, the validator checks
`.graphite_repo_config` in the common Git directory when present, including in a
linked worktree. It requires a single matching trunk. For a remote base, the
local trunk must point to the same commit or an ancestor. Fetching new commits
is safe when the remote still includes all local trunk commits. The reader
checks again after scanning the trailers. A failed ancestry check or conflicting
metadata yields an error and no steps.

This guard cannot establish which provider is active or detect an alternative
trunk when the metadata is absent. It never runs Graphite. Supply the verified
base explicitly when the intended branch differs. The normal command still
relies on automatic discovery for the first check.
