# Release Workflow Runbook

<!-- anchor: release-runbook -->

How `.github/workflows/version-packages.yml` releases the marketplace. For the
steps to follow during a release, use
[`docs/operations/release-checklist.md`](../docs/operations/release-checklist.md).

## Quick Reference

| Task                     | How                                                 |
| ------------------------ | --------------------------------------------------- |
| Release                  | Merge the "chore: version packages" PR              |
| Watch the release run    | Release checklist, Section 5.3                      |
| View a release           | `gh release view v1.2.3`                            |
| Download the artifacts   | `gh release download v1.2.3`                        |
| Recover a failed release | Release checklist, Section 5.2                      |
| Roll back a release      | Release checklist, Appendix C                       |
| Choose a version bump    | [`versioning.md`](../docs/operations/versioning.md) |

## What starts a release

The workflow runs on every push to `main` and on manual dispatch. **Pushing a
tag does not start it.** The workflow creates the tags itself, so do not create,
move or force-push a `v*` tag by hand. The one exception is the guarded recovery
path in Section 5.2 of the release checklist.

On each push to `main`, the workflow picks one of three paths:

1. **Changesets are pending:** it opens or updates the "chore: version packages"
   PR.
2. **No changesets, and the tag for the current catalog version is missing:** it
   publishes. This is what happens when the version PR merges.
3. **No changesets, and the tag exists:** it checks that the catalog version
   kept up with the plugin versions, then stops.

Deleting a `v*` tag therefore makes the next push to `main` publish that version
again. Read Appendix C of the release checklist before you delete one.

## Jobs

| Job                  | What it does                                                                                                                |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `version-or-publish` | Picks the path above. To publish, runs `scripts/ci/release-tags.sh`, which creates the per-plugin tags and the catalog tag  |
| `build-and-release`  | When publishing: validates versions, builds the packages, generates the notes and artifacts, and creates the GitHub Release |
| `notify`             | When publishing: reports the result and fails if `build-and-release` failed                                                 |

A catalog version with a suffix, such as `1.2.3-beta.1`, is marked as a
pre-release.

`build-and-release` ends with an npm publish step. It does nothing when
`NPM_TOKEN` is not set, and every workspace package is `"private": true`, so
nothing is published to npm.

## Artifacts

The catalog release, `vX.Y.Z`, has the files below. The workflow also creates a
GitHub Release for each plugin that changed, such as `yellow-core@1.2.0`. Those
releases have notes but no files.

| File                           | Contents                                                                        |
| ------------------------------ | ------------------------------------------------------------------------------- |
| `yellow-plugins-vX.Y.Z.tar.gz` | The repository without `node_modules`, `.git`, `dist-release` and `.ci-metrics` |
| `sbom.json`                    | Dependency tree from `pnpm list --json --recursive`                             |
| `dependencies.txt`             | Dependency list from `pnpm list --recursive --depth=0`                          |
| `SHA256SUMS.txt`               | Checksums of the other files. Check them with `sha256sum -c SHA256SUMS.txt`     |

The release body comes from `scripts/generate-release-notes.js`, which copies
the entry for that version from the root `CHANGELOG.md`. Nothing writes that
entry for you. If it is missing, the release still publishes, with only a short
header.

## Troubleshooting

**The version PR has no CI results.** Without `RELEASE_PR_TOKEN`, its runs wait
for a maintainer to approve them. See Section 2.2 of the release checklist.

**`version-or-publish` fails at the preflight step.** The release token cannot
read pull requests. The log says whether to rotate `RELEASE_PR_TOKEN` or to
allow Actions to create pull requests in the repository settings.

**`build-and-release` fails.** Read the log with
`gh run view <run-id> --log-failed`. What to do next depends on the cause:

- **Outside the repository**, such as a runner outage or a wrong setting or
  secret: correct it, then follow Section 5.2 of the release checklist. Do not
  dispatch `force_publish=true` on its own: it builds the current `main`, which
  may no longer match the tag.
- **In the code or the workflow file:** Section 5.2 cannot help, because it
  rebuilds the tagged commit with the same fault. Merge a fix with a changeset,
  then merge the new "chore: version packages" PR. This releases a new catalog
  version.

**The release notes are thin.** Check that the root `CHANGELOG.md` has a
`## [X.Y.Z] - YYYY-MM-DD` heading for the version. Correct a published release
with `gh release edit vX.Y.Z --notes-file <file>`.

## Tokens

| Secret             | Used for                                                                       |
| ------------------ | ------------------------------------------------------------------------------ |
| `RELEASE_PR_TOKEN` | Optional. Opens the version PR so that its CI runs without approval            |
| `GITHUB_TOKEN`     | Provided by Actions. Used for the release, and when the token above is not set |
| `NPM_TOKEN`        | Optional and not needed, because no package is public                          |

[`docs/security.md`](../docs/security.md) covers the scope, expiry and rotation
of `RELEASE_PR_TOKEN`.
