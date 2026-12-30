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

If you delete the tag for the version that is on `main`, the next push without
pending changesets publishes that version again. Keep the tag until `main` has a
later catalog version. Appendix C of the release checklist has the full rollback
order.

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

The catalog release, `vX.Y.Z`, has the files below. A normal run also creates a
GitHub Release for each plugin that changed, such as `yellow-core@1.2.0`. Those
releases have notes but no files. A `force_publish` recovery run creates the
plugin tags but not the plugin releases.

| File                           | Contents                                                                        |
| ------------------------------ | ------------------------------------------------------------------------------- |
| `yellow-plugins-vX.Y.Z.tar.gz` | The repository without `node_modules`, `.git`, `dist-release` and `.ci-metrics` |
| `sbom.json`                    | Dependency tree from `pnpm list --json --recursive`                             |
| `dependencies.txt`             | Dependency list from `pnpm list --recursive --depth=0`                          |
| `SHA256SUMS.txt`               | Checksums of the other files. Check them with `sha256sum -c SHA256SUMS.txt`     |

The release body comes from `scripts/generate-release-notes.js`, which copies
the entry for that version from the root `CHANGELOG.md`. Nothing writes that
entry for you. If it is missing, the release still publishes, with placeholder
text in its place. The script always adds a table of plugin versions.

## Troubleshooting

**The version PR has no CI results.** Without `RELEASE_PR_TOKEN`, its runs wait
for a maintainer to approve them. See Section 2.2 of the release checklist.

**`version-or-publish` fails at the preflight step.** The release token cannot
read pull requests. The log says whether to rotate `RELEASE_PR_TOKEN` or to
allow Actions to create pull requests in the repository settings. Then:

- **If the run is for a merged version PR**, rerun it with
  `gh run rerun <run-id> --failed`, unless a later catalog version is already
  released. This is safe after newer runs too: the old commit has no changesets,
  so the rerun publishes its version, or stops if the tag exists. If a newer
  push added a changeset, only this rerun releases that version.
- **For any other run**, rerun it only if no newer run has passed. After a newer
  run, a rerun would rebuild the version PR from an old commit.

**The run for a merged version PR is cancelled and has no jobs.** A newer push
can replace the queued run. If that push had no pending changesets, it may have
published the same version from a later commit. Read the catalog version from
`git show <merge-sha>:package.json`. Check both the remote tag with
`git ls-remote --exit-code --tags origin refs/tags/vX.Y.Z` and the exact Release
with `gh api 'repos/{owner}/{repo}/releases/tags/vX.Y.Z'`. Only exit 2 from
`ls-remote` and HTTP 404 with confirmed release access indicate absence. Stop on
other lookup errors or a Release without a tag.

- **Tag and Release exist.** Verify the assets in Section 5.4. A complete
  release needs no rerun. For a partial upload, see "The Release has only some
  of its files" below.
- **Tag exists without a Release.** Find the run that pushed the tag, even if
  that was a later push. If only its build failed for an external reason,
  correct that cause and use `gh run rerun <publishing-run-id> --failed`.
  Otherwise follow Section 5.2. If the tag points to a later commit, stop and
  reconcile the publishing run and tagged commit with the maintainer. Never
  move the tag or dispatch against the earlier merge.
- **Both missing.** Only if no later catalog version has shipped and the
  workflow is idle, rerun the cancelled run with `gh run rerun <run-id>`.

Before any rerun in this section, check that no other release run is queued or
in progress, and start one rerun at a time. The shared concurrency group lets
a new run replace a pending one.

**`version-or-publish` fails after pushing the catalog tag.** Do not rerun it:
the rerun finds the tag, passes, and releases nothing. Follow Section 5.2 of the
release checklist.

**`build-and-release` fails.** Read the log with
`gh run view <run-id> --log-failed`. What to do next depends on the cause:

- **Outside the repository**, such as a runner outage or a wrong setting or
  secret: correct it, then run `gh run rerun <run-id> --failed`. It rebuilds the
  same commit, and it also works when the release exists but has no files. If
  the run can no longer be rerun, follow Section 5.2 of the release checklist.
  Do not dispatch `force_publish=true` on its own: it builds the current `main`,
  which may no longer match the tag.
- **In the code or the workflow file:** Section 5.2 cannot help, because it
  rebuilds the tagged commit with the same fault. Merge a fix with a changeset,
  then merge the new "chore: version packages" PR. This releases a new catalog
  version.

**The Release has only some of its files.** An upload that fails partway leaves
a published Release with files missing.

1. Find the run that published it, and confirm that the remote tag points at
   that run's commit. `git ls-remote origin 'refs/tags/vX.Y.Z*'` shows the
   commit of an annotated tag on the `^{}` line. If the two differ, stop and
   reconcile them with the maintainer. Never move the tag.
2. If the run can still be rerun, use `gh run rerun <run-id> --failed`. It
   rebuilds the tagged commit and uploads the files again. Then go to step 4.
3. Otherwise a maintainer must replace the whole Release. Do not upload only the
   missing files: they come from another build, so the published checksums would
   not cover them. Deleting a Release cannot be undone, so first make sure that
   the recovery can run:
   - Do the steps of Section 5.2 of the release checklist up to and including
     the one that verifies the tag. They check for active runs, the
     `production` environment, the repository and the tag. If any of them
     stops, keep the Release and settle that first.
   - In the same shell, save the details with
     `gh release view vX.Y.Z --repo "$REPO" --json name,body,isPrerelease,assets > release-vX.Y.Z.json`
     and check that the file has them.

   Then run `gh release delete vX.Y.Z --repo "$REPO"` without `--cleanup-tag`,
   which keeps the tag, and do the rest of Section 5.2. It reuses the tag,
   rebuilds that commit and publishes a new Release with all four files. If the
   notes had been edited by hand, put them back with
   `gh release edit vX.Y.Z --repo "$REPO" --notes-file <file>`.
4. Verify all four files and their checksums with Section 5.4 of the checklist.
   Until that passes, treat the Release as incomplete.

**The release notes are thin.** Check that the root `CHANGELOG.md` has a
`## [X.Y.Z] - YYYY-MM-DD` heading for the version. Correct a published release
with `gh release edit vX.Y.Z --notes-file <file>`.

## Tokens

| Secret             | Used for                                                                                                                                      |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `RELEASE_PR_TOKEN` | Optional. In a normal run, opens the version PR, so that its CI runs without approval, and pushes the tags                                    |
| `GITHUB_TOKEN`     | Provided by Actions. Creates the catalog release, pushes the tags in a `force_publish` run, and replaces the token above when that is not set |
| `NPM_TOKEN`        | Optional and not needed, because no package is public                                                                                         |

[`docs/security.md`](../docs/security.md) covers the scope, expiry and rotation
of `RELEASE_PR_TOKEN`.
