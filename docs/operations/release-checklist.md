# Release Checklist

<!-- anchor: release-checklist -->

**Document Version**: 1.1.1 **Last Updated**: 2026-12-23 **Part of**: Task
I4.T5 - Release Packaging & Checklist

---

<!-- START doctoc generated TOC please keep comment here to allow auto update -->
<!-- DON'T EDIT THIS SECTION, INSTEAD RE-RUN doctoc TO UPDATE -->

- [Overview](#overview)
- [Release Workflow Summary](#release-workflow-summary)
- [Section 1: Preflight Checks](#section-1-preflight-checks)
  - [1.1 Repository Status](#11-repository-status)
  - [1.2 Environment Requirements](#12-environment-requirements)
  - [1.3 Credentials & Secrets](#13-credentials--secrets)
  - [1.4 Version Consistency](#14-version-consistency)
  - [Preflight Sign-Off](#preflight-sign-off)
- [Section 2: Automated Validation](#section-2-automated-validation)
  - [2.1 Run Release Check Pipeline](#21-run-release-check-pipeline)
  - [2.2 CI Workflow Validation](#22-ci-workflow-validation)
  - [2.3 Capture Validation Artifacts](#23-capture-validation-artifacts)
  - [Automated Validation Sign-Off](#automated-validation-sign-off)
- [Section 3: Manual Smoke Tests](#section-3-manual-smoke-tests)
  - [3.1 Test Matrix Definition](#31-test-matrix-definition)
  - [3.2 Install Test](#32-install-test)
  - [Smoke Test Sign-Off](#smoke-test-sign-off)
- [Section 4: Documentation Updates](#section-4-documentation-updates)
  - [4.1 CHANGELOG.md](#41-changelogmd)
  - [4.2 README.md](#42-readmemd)
  - [4.3 Traceability Matrix](#43-traceability-matrix)
  - [4.4 API Documentation](#44-api-documentation)
  - [Documentation Updates Sign-Off](#documentation-updates-sign-off)
- [Section 5: Release Preparation](#section-5-release-preparation)
  - [5.1 Verify Release Readiness](#51-verify-release-readiness)
  - [5.2 Manual Tag Creation (Emergency Recovery Only)](#52-manual-tag-creation-emergency-recovery-only)
  - [5.3 Monitor Workflow Execution](#53-monitor-workflow-execution)
  - [5.4 Verify Release Artifacts](#54-verify-release-artifacts)
  - [Release Preparation Sign-Off](#release-preparation-sign-off)
- [Section 6: Post-Release Validation](#section-6-post-release-validation)
  - [6.1 Verify GitHub Release](#61-verify-github-release)
  - [6.2 Test Release Artifacts](#62-test-release-artifacts)
  - [6.3 Package Registry Publication](#63-package-registry-publication)
  - [6.4 Announcement & Communication](#64-announcement--communication)
  - [Post-Release Validation Sign-Off](#post-release-validation-sign-off)
- [Section 7: Final Sign-Off](#section-7-final-sign-off)
  - [Release Metadata](#release-metadata)
  - [Approvals](#approvals)
  - [Known Issues & Open Items](#known-issues--open-items)
- [Appendix A: Section 4 Directives Reference](#appendix-a-section-4-directives-reference)
- [Appendix B: Troubleshooting Guide](#appendix-b-troubleshooting-guide)
  - [Validation Failures](#validation-failures)
  - [Workflow Failures](#workflow-failures)
  - [Artifact Issues](#artifact-issues)
- [Appendix C: Rollback Procedure](#appendix-c-rollback-procedure)

<!-- END doctoc generated TOC please keep comment here to allow auto update -->

---

## Overview

This checklist ensures all Yellow Plugins releases meet quality, security, and
documentation standards defined in Section 4 directives and Iteration 4 exit
criteria.

**Purpose**: Gate releases with structured validation steps, capturing evidence
and sign-offs at each stage.

**Scope**: Covers all release types (stable, pre-release, patch) and includes
mandatory smoke tests across macOS, Linux, and WSL platforms.

**Authority**: No release may proceed without completing all sections and
obtaining final sign-off.

---

## Release Workflow Summary

```mermaid
graph TD
    P[Version Packages PR opened] --> A[Preflight Checks]
    A --> B[Automated Validation]
    B --> C[Manual Smoke Tests]
    C --> D[Documentation Updates]
    D --> M[Merge PR to main]
    M --> E[Release Preparation]
    E --> F[Post-Release Validation]
    F --> G[Final Sign-Off]

    B -->|Failure| H[Fix Issues]
    C -->|Failure| H
    H --> B

    G --> I[Release Complete]
```

**Phase 0 — Version Packages PR** (standard automated path):

```sh
# 1. Merge feature PRs to main with their .changeset/*.md files committed.
# 2. version-packages.yml opens or updates the "chore: version packages" PR.
# 3. Review bump types, CHANGELOG entries, and three-way version sync.
# 4. Run Sections 1-4 (Preflight, Automated Validation, Smoke Tests,
#    Documentation Updates) against this PR's branch. Do not merge until
#    all four gates pass — a failed smoke test cannot stop the release
#    once the PR is merged.
# 5. Merge that PR to main. With no pending changesets left, the same
#    workflow's publish phase creates tags and the GitHub Release on this
#    push. Manual tagging is emergency-only — see Section 5.2. Do not push
#    a tag to trigger the workflow.
```

**Emergency manual release** (only when the bot cannot open the Version Packages
PR): see `CONTRIBUTING.md` "Emergency manual release" — the canonical procedure,
including the stale-tag, stale-branch, and `force_publish` overwrite-risk
cautions (not repeated here). Short version: that path runs
`pnpm version-packages` on a hand-made branch, submits it through the enabled
stacked-PR provider, and merges that PR to `main` — it never pushes to `main`
directly. The merge publishes the same way as Phase 0 step 5.

See `docs/operations/versioning.md` for the complete developer workflow and
semver bump rules.

**Estimated Duration**: 2-4 hours (excluding fix cycles)

---

## Section 1: Preflight Checks

> Sections 1-4 run against the release PR branch before it merges: the open
> "chore: version packages" PR on the automated path (Phase 0 above), or your
> hand-made release branch on the emergency path.

### 1.1 Repository Status

**Objective**: Ensure clean working state and correct branch.

- [ ] Working directory is clean (no uncommitted changes)

  ```bash
  git status
  # Expected: "nothing to commit, working tree clean"
  ```

- [ ] Current branch is the Version Packages PR branch (automated path) or
      your emergency release branch

  ```bash
  # Automated path: the bot's PR is titled "chore: version packages"
  gh pr checkout "$(gh pr list --search 'chore: version packages' --json number -q '.[0].number')"
  # Emergency path: check out your own release branch instead
  #   gt checkout <branch>   (Graphite)  |  git switch <branch>   (GitHub)
  git branch --show-current
  ```

- [ ] Local branch is up-to-date with its remote branch

  ```bash
  git fetch origin
  git status
  # Expected: "Your branch is up to date with 'origin/<that branch>'"
  ```

- [ ] Record the branch head SHA now — the bot force-pushes the same "chore:
      version packages" PR whenever a new changeset lands on `main`, and this
      checklist runs 2-4 hours. A gate passed against one SHA does not attest to
      a later one.

  ```bash
  CANDIDATE_SHA=$(git rev-parse HEAD)
  echo "$CANDIDATE_SHA"
  # Record this value; Section 2.1 checks it. Immediately before merging (end
  # of Phase 0 step 5), `git fetch origin && git rev-parse origin/<branch>` and
  # compare — if it moved, the PR changed underneath you: re-run Sections 1-4
  # against the new head before merging.
  ```

- [ ] `main` CI is green, and the branch passes the Section 2 local run
  ```bash
  gh run list --limit 1 --branch main --workflow validate-schemas.yml
  # Expected: "completed" status with "success" conclusion
  ```

  Without `RELEASE_PR_TOKEN`, the Version Packages PR is opened by
  `github-actions[bot]` and every `pull_request` run on it waits at
  "action_required" for maintainer approval (see `CONTRIBUTING.md` "Reviewing
  the Version Packages PR"). Section 2's `pnpm release:check` is the branch gate
  either way.

**Reference**: Section 4 directive - Repository state must be clean before
tagging.

---

### 1.2 Environment Requirements

**Objective**: Verify tooling versions match project requirements.

- [ ] Node.js version: 22.22.0-24.x

  ```bash
  node --version
  # Expected: >= v22.22.0 and < v25.0.0
  ```

- [ ] pnpm version: 8.15.0 or higher

  ```bash
  pnpm --version
  # Expected: 8.15.0 or higher
  ```

- [ ] Git version: 2.30 or higher

  ```bash
  git --version
  # Expected: git version 2.30+
  ```

- [ ] GitHub CLI (gh) is installed and authenticated
  ```bash
  gh auth status
  # Expected: "Logged in to github.com as <username>"
  ```

**Reference**: `package.json` engines field,
`.github/workflows/version-packages.yml` env vars.

---

### 1.3 Credentials & Secrets

**Objective**: Confirm required secrets are configured for automated workflows.

- [ ] GitHub Personal Access Token has `contents: write` permission
  - Check repository settings → Actions → General → Workflow permissions

- [ ] SSH keys or HTTPS credentials are configured for git operations
  ```bash
  ssh -T git@github.com
  # Expected: "Hi <username>! You've successfully authenticated..."
  ```

**Reference**: `.github/workflows/version-packages.yml` permissions block,
Section 4 security directives.

---

### 1.4 Version Consistency

**Objective**: Ensure version numbers are consistent across all artifacts.

- [ ] On the automated path, the open Version Packages PR already applied
      pending changesets and bumped the catalog version — verify, do not
      re-run `apply:changesets` or `catalog-version.js` against it

  ```bash
  pnpm validate:versions
  # Expected: "[validate-versions] OK: <N> plugins — all versions in sync"
  node -p "require('./package.json').version"
  # Expected: X.Y.Z matching intended release
  ```

- [ ] Emergency manual path only (no automated PR exists): your release
      branch already ran `pnpm version-packages` once, per `CONTRIBUTING.md`
      "Emergency manual release" — verify the result with the checks above;
      do not run it again. `catalog-version.js patch` bumps on every run, so a
      second run skips a catalog version

- [ ] Root `CHANGELOG.md` contains a catalog entry for this version with today's
      date — **nothing automates this**: `catalog-version.js` only bumps
      `package.json`, and `generate-release-notes.js` reads whatever is already
      there (it falls back to a minimal header if the entry is missing, so the
      Release still publishes with a thin body). If the entry is missing at this
      point in the checklist, write it by hand now — do not defer to Section
      4.1, which only re-checks it after the PR merges

  ```bash
  grep -A 1 "## \[$(node -p 'require("./package.json").version')\]" CHANGELOG.md
  # Expected: ## [X.Y.Z] - YYYY-MM-DD
  # If absent: add a heading above the previous entry summarizing the plugin
  # changes in this release batch (mirror the bumped plugins/CHANGELOG.md
  # entries), commit it as part of this branch.
  ```

  A commit made here changes the candidate. Push it to the release PR, then
  repeat the last two steps of Section 1.1 to record the new `CANDIDATE_SHA`.

- [ ] No version conflicts in workspace packages

  ```bash
  pnpm validate:versions:dry
  # Verify all plugin versions are in sync
  ```

**Reference**: `docs/operations/versioning.md`,
`.github/workflows/version-packages.yml` version validation step,
`scripts/validate-versions.js`.

---

### Preflight Sign-Off

**Reviewer**: **\*\*\*\***\_\_\_**\*\*\*\*** **Date**:
**\*\*\*\***\_\_\_**\*\*\*\*** **Notes**: **\*\*\*\***\_\_\_**\*\*\*\***

---

## Section 2: Automated Validation

### 2.1 Run Release Check Pipeline

**Objective**: Execute comprehensive validation via `pnpm release:check`.

- [ ] After the final candidate commit, confirm the clean HEAD matches the SHA
      recorded in Section 1.1. Run the release check once and archive its output
      and exit code with that SHA and the state of the version's tag on
      `origin`. The catalog check compares against the local tag, so a clone
      that lacks a tag `origin` has would pass without comparing anything.

  ```bash
  (
    set -e
    clean_head() {
      changes=$(git status --porcelain --untracked-files=normal) || return 1
      [ -z "$changes" ] && git rev-parse --verify HEAD
    }
    sha=$(clean_head) || { echo 'A clean candidate is required.' >&2; exit 1; }
    [ "$sha" = "${CANDIDATE_SHA:?Record it in Section 1.1 first}" ] ||
      { echo "HEAD $sha is not the recorded candidate." >&2; exit 1; }
    version=$(node -p "require('./package.json').version")
    # Prints the tag object on origin, or "absent". Only exit 2 means absent.
    remote_tag() {
      tag_rc=0
      tag_line=$(git ls-remote --exit-code --tags origin "refs/tags/v$version") || tag_rc=$?
      case "$tag_rc" in
        0) printf '%s\n' "${tag_line%%[[:space:]]*}" ;;
        2) echo absent ;;
        *) return 1 ;;
      esac
    }
    tag=$(remote_tag) || { echo 'Tag lookup on origin failed. Stop.' >&2; exit 1; }
    local_tag=$(git rev-parse -q --verify "refs/tags/v$version") || local_tag=absent
    [ "$local_tag" = "$tag" ] || {
      echo "v$version is $local_tag here but $tag on origin. Reconcile them first." >&2
      exit 1
    }
    archive=".ci-artifacts/releases/v$version"
    mkdir -p "$archive"
    run=$(mktemp -d "$archive/$sha.XXXXXX")
    log="$run/release-validation.log"
    printf 'Validation log %s\n' "$log"
    printf 'HEAD=%s\nTAG=v%s %s\n' "$sha" "$version" "$tag" > "$log"
    rc=0
    pnpm release:check >> "$log" 2>&1 || rc=$?
    printf '\nrelease:check exit=%s\n' "$rc" >> "$log"
    [ "$rc" -eq 0 ] || { echo "release:check failed ($rc). Read the log." >&2; exit "$rc"; }
    [ "$(clean_head)" = "$sha" ] || { echo 'Candidate changed.' >&2; exit 1; }
    now=$(remote_tag) || { echo 'Tag lookup on origin failed. Discard this log.' >&2; exit 1; }
    [ "$now" = "$tag" ] || { echo "v$version changed on origin. Discard this log." >&2; exit 1; }
    echo 'Candidate unchanged.' >> "$log"
    echo 'release:check passed. Candidate unchanged.'
  )
  ```

  Stop on any failure. Reuse the log only while HEAD and the version's tag are
  unchanged and the working tree and index remain clean. Any new commit,
  uncommitted change or tag change invalidates the evidence. Repeat validation
  on the final clean candidate.

- [ ] **Linting**: No errors
  - Command: `pnpm lint`
  - Expected: ✅ ESLint exits 0

- [ ] **Type Checking**: No type errors
  - Verify `pnpm typecheck` in the release log above.
  - Expected: ✅ TypeScript compilation succeeds across all packages

- [ ] **Unit Tests**: All tests pass
  - Command: `pnpm test:unit`
  - Expected: ✅ 100% pass rate

- [ ] **Integration Tests**: All tests pass
  - Command: `pnpm test:integration`
  - Expected: ✅ 100% pass rate

- [ ] **Schema Validation**: Schemas valid and examples pass
  - Verify `pnpm validate:schemas` (including doc counts) in the same log.
  - Expected: ✅ every validator in the chain exits 0

- [ ] **Documentation Linting**: Markdown in changed docs is valid
  - There is no `docs:lint` script and CI does not lint Markdown. Run the
    `markdownlint-cli` devDependency directly on the docs this release
    changed:
    `pnpm exec markdownlint --config .markdownlint.json <changed .md files>`
  - Expected: ✅ no new findings compared with `main`

**Reference**: Section 4 directive - Validation job must complete in < 60
seconds median.

---

### 2.2 CI Workflow Validation

**Objective**: Verify the release workflow runs successfully.

> **Warning**: `force_publish=true` is a **recovery mechanism**, not a dry-run.
> It will create real tags and a real GitHub Release. Use it only after a failed
> release where tags were already created but the release was not published.

- [ ] Verify the Version Packages PR exists

  ```bash
  gh pr list --search "chore: version packages"
  ```

  Without `RELEASE_PR_TOKEN`, this PR's `on: pull_request` runs (including the
  required `CI Status Summary`) wait at "action_required" until a maintainer
  approves them (see Section 1.1); with it, they start on their own.
  `pnpm release:check`, run locally against this branch in Section 2.1, is the
  actual gate before merging. `version-packages.yml`'s `build-and-release` job
  (validation, build, artifact generation) only runs after this PR merges — see
  Section 5.3 for reviewing that run.

**Reference**: `.github/workflows/version-packages.yml`, Iteration 4 validation
focus.

---

### 2.3 Capture Validation Artifacts

**Objective**: Archive validation outputs for audit trail.

- [ ] Record the exact log path printed in Section 2.1 under
      `.ci-artifacts/releases/vX.Y.Z/`. Verify the log shows exit code 0 and
      ends with `Candidate unchanged.`

- [ ] Right before signing off, confirm that the log still describes this
      candidate. If this stops, discard the log and repeat Section 2.1. A failed
      lookup does not mean that the tag is absent.

  ```bash
  VALIDATION_LOG=<log path from Section 2.1>
  (
    stop() { echo "$1 Stop." >&2; exit 1; }
    log=${VALIDATION_LOG:?Set it to the log path first}
    changes=$(git status --porcelain --untracked-files=normal) || stop 'git status failed.'
    [ -z "$changes" ] || stop 'The working tree is not clean.'
    sha=$(git rev-parse --verify HEAD) || stop 'HEAD is unreadable.'
    grep -Fqx "HEAD=$sha" "$log" || stop 'The log is for another commit.'
    name=$(sed -n 's/^TAG=\(v[^ ]*\) .*/\1/p' "$log")
    [ -n "$name" ] || stop 'The log names no tag.'
    rc=0
    line=$(git ls-remote --exit-code --tags origin "refs/tags/$name") || rc=$?
    case "$rc" in
      0) now=${line%%[[:space:]]*} ;;
      2) now=absent ;;
      *) stop 'Tag lookup on origin failed.' ;;
    esac
    here=$(git rev-parse -q --verify "refs/tags/$name") || here=absent
    grep -Fqx "TAG=$name $now" "$log" || stop "$name changed on origin."
    [ "$here" = "$now" ] || stop "$name differs between this clone and origin."
    echo 'The log still matches the candidate.'
  )
  ```

**Reference**: Section 4 directive - CI artifacts must be archived, Section 6
metrics/observability.

---

### Automated Validation Sign-Off

**Reviewer**: **\*\*\*\***\_\_\_**\*\*\*\*** **Date**:
**\*\*\*\***\_\_\_**\*\*\*\*** **Artifact Path**:
`.ci-artifacts/releases/vX.Y.Z/` **Notes**: **\*\*\*\***\_\_\_**\*\*\*\***

---

## Section 3: Manual Smoke Tests

Claude Code handles plugin install, update and uninstall, so these tests exercise
Claude Code against this marketplace. The only CLI command in this repository is
`pnpm validate:plugins`.

### 3.1 Test Matrix Definition

**Objective**: Define platforms and configurations for smoke testing.

Test on **all** of the following platforms (macOS + Linux + WSL) to comply with
Iteration 4 acceptance criteria and FR-011/NFR-PERF guardrails:

- [ ] **macOS** (Darwin arm64 or x64)
  - Node.js version: **\*\*\*\***\_\_\_**\*\*\*\***
  - Shell: zsh/bash

- [ ] **Linux** (Ubuntu 20.04+ or Debian-based)
  - Node.js version: **\*\*\*\***\_\_\_**\*\*\*\***
  - Shell: bash

- [ ] **WSL** (Windows Subsystem for Linux)
  - Node.js version: **\*\*\*\***\_\_\_**\*\*\*\***
  - Distribution: **\*\*\*\***\_\_\_**\*\*\*\***

**Smoke Test Report Template**

| Platform | Install     | Evidence Path                  | Notes                          |
| -------- | ----------- | ------------------------------ | ------------------------------ |
| macOS    | PASS / FAIL | **\*\*\*\***\_\_\_**\*\*\*\*** | **\*\*\*\***\_\_\_**\*\*\*\*** |
| Linux    | PASS / FAIL | **\*\*\*\***\_\_\_**\*\*\*\*** | **\*\*\*\***\_\_\_**\*\*\*\*** |
| WSL      | PASS / FAIL | **\*\*\*\***\_\_\_**\*\*\*\*** | **\*\*\*\***\_\_\_**\*\*\*\*** |

**Reference**: Iteration 4 acceptance criteria - Smoke tests per matrix
(macOS/Linux/WSL).

---

### 3.2 Install Test

**Objective**: Confirm that Claude Code can install the plugins from the exact
commit being released.

- [ ] Check out the head commit of the release PR with a clean working tree, and
      record its SHA in the smoke test evidence
- [ ] Run `pnpm smoke:install`. It installs every plugin into a temporary,
      isolated Claude Code config. An exit code of 0 with "claude CLI not found"
      is a skip, not a pass
- [ ] If the release changes a manifest or a schema, also test an install from
      GitHub. A local install uses only the validator bundled with the CLI, so it
      can pass when the remote one fails. On a clean machine:
  - [ ] Run `/plugin marketplace add KingInYellows/yellow-plugins#<release-branch>`
  - [ ] Install each plugin that the change affects with
        `/plugin install <id>@yellow-plugins`. If no plugin files changed, install
        at least one plugin, and one that uses the changed field if there is one
  - [ ] Run `claude doctor` and confirm that it reports no plugin errors
  - [ ] Confirm that the release PR's head is still the SHA you recorded. The bot
        rebuilds that branch whenever `main` changes. If it moved, repeat this
        section

**Reference**: `docs/runtime-install-smoke.md`, CONTRIBUTING.md "Local vs Remote
Validator Divergence".

---

### Smoke Test Sign-Off

**Reviewer**: **\*\*\*\***\_\_\_**\*\*\*\*** **Date**:
**\*\*\*\***\_\_\_**\*\*\*\*** **Platforms Tested**: ☐ macOS ☐ Linux ☐ WSL
**Test Evidence Path**: `.ci-artifacts/releases/vX.Y.Z/smoke-tests/` **Notes**:
**\*\*\*\***\_\_\_**\*\*\*\***

---

## Section 4: Documentation Updates

### 4.1 CHANGELOG.md

**Objective**: Ensure changelog entry is complete and traceable. This is a
re-check, not first authorship — Section 1.4 required the entry to already exist
by hand (nothing writes it automatically) before Sections 2-3 ran.

- [ ] Version heading follows format: `## [X.Y.Z] - YYYY-MM-DD`
- [ ] All functional changes cited with FR/NFR/CRIT identifiers
- [ ] Performance metrics included with actual vs. target values
- [ ] Known limitations transparently disclosed
- [ ] Related ADR references included (if applicable)
- [ ] Entry extractable by GitHub Actions workflow
  ```bash
  VERSION=$(node -p "require('./package.json').version")
  awk -v v="$VERSION" '/^## /{p=index($0,"["v"]")>0} p' CHANGELOG.md
  # Expected: Clean extraction of release notes
  ```

**Reference**: `.github/workflows/version-packages.yml` changelog extraction,
Section 4 traceability enforcement.

---

### 4.2 README.md

**Objective**: Update README with release information.

- [ ] Version badge updated (if present)
- [ ] Release section added/updated with:
  - Prerequisites (Node.js, pnpm, git)
  - `pnpm release:check` command documentation
  - Link to release checklist
  - Link to `.github/releases.md` runbook
- [ ] Quick navigation links updated for new docs

**Reference**: Task I4.T5 deliverables.

---

### 4.3 Traceability Matrix

**Objective**: Update traceability matrix with new documentation artifacts.

- [ ] Add entries for release documentation:
  - `CHANGELOG.md` → FR-011 (release automation), all FRs/NFRs implemented
  - `docs/operations/release-checklist.md` → FR-011, Section 4 directives
  - `.github/releases.md` → FR-011, operational processes
  - README.md updates → FR-001..FR-013 (user-facing feature summary)
- [ ] Verify 100% traceability maintained
- [ ] Run doctoc to update tables of contents in docs that have one (there is
      no `docs:lint:toc` script; `doctoc` is a devDependency)
  ```bash
  pnpm exec doctoc <changed .md files with a doctoc TOC>
  ```

---

### 4.4 API Documentation

**Objective**: Confirm no API-doc step is expected. Nothing in the release
generates API docs.

- [ ] Do not run `pnpm docs:build`

  Root `package.json` has no `docs:build` script. `typedoc` is a devDependency
  and is not wired to a script, so a missing `docs:build` is not a failed
  release step.

**Reference**: Section 4 documentation synchronization directive.

---

### Documentation Updates Sign-Off

**Reviewer**: **\*\*\*\***\_\_\_**\*\*\*\*** **Date**:
**\*\*\*\***\_\_\_**\*\*\*\*** **Doctoc Run**: ☐ Yes ☐ No (not needed)
**Notes**: **\*\*\*\***\_\_\_**\*\*\*\***

---

## Section 5: Release Preparation

### 5.1 Verify Release Readiness

**Objective**: Confirm the unified workflow will handle tag creation automatically.

> **Note**: In the standard release flow, git tags are created **automatically**  
> when the "chore: version packages" PR merges. The `release-tags.sh` script  
> creates per-plugin tags (e.g., `yellow-core@1.2.0`) and the root catalog tag  
> (e.g., `v1.2.1`). Every emergency dispatch in Section 5.2 requires a verified
> catalog tag. Create it manually only if it is missing.

- [ ] Verify the release PR you are shipping has been merged to `main` (name it
      by number; a title search can match a different Version Packages PR)

  ```bash
  gh pr view <release-pr-number> --json state,mergedAt,mergeCommit \
    -q '"\(.state) \(.mergedAt) \(.mergeCommit.oid)"'
  ```

- [ ] Confirm the workflow started for that merge commit (`--limit 1` alone can
      show an older or unrelated run)

  ```bash
  MERGE_SHA=$(gh pr view <release-pr-number> --json mergeCommit -q .mergeCommit.oid)
  gh run list --workflow=version-packages.yml --commit "$MERGE_SHA"
  ```

- [ ] Verify the expected catalog version

  ```bash
  VERSION=$(node -p "require('./package.json').version")
  echo "Expected catalog tag: v$VERSION"
  ```

**Reference**: `.github/workflows/version-packages.yml` (triggers on push to
`main`), `scripts/ci/release-tags.sh` (automatic tag creation), Section 4 git
tagging conventions.

---

### 5.2 Manual Tag Creation (Emergency Recovery Only)

**Objective**: Recover a stuck release without hand-tagging the wrong commit.

- [ ] Before any retry, deletion or tag change, check **Actions → Version
      Packages**. Wait for queued, pending and running jobs to finish, then
      recheck the tag and Release. Pushes and dispatches share the
      `version-packages` concurrency group, so a new run can replace a queued one.

If a later push tagged this version after the release PR run was cancelled,
use the run that actually pushed the tag for any failed build rerun. If the
tag points to a different commit than the PR merge, stop before manual
recovery and reconcile the two commits with the maintainer. Never move the
tag to the earlier merge or substitute a different SHA for `MERGE_SHA`.

Use this section only when the failure can be fixed without changing the release
commit, such as a runner outage or a wrong setting or secret. If
`version-or-publish` passed and only `build-and-release` failed, first try
`gh run rerun <run-id> --failed`, which rebuilds the same commit without a new
dispatch. Do not rerun a `version-or-publish` job that failed after it pushed the
catalog tag: the rerun finds the tag, passes, and releases nothing. Use the steps
below for that, or when the run cannot be rerun. The steps below stop when a
Release exists. If it has no files, delete it first with
`gh release delete vX.Y.Z`, which keeps the tag. If it has only some of its
files, follow "The Release has only some of its files" in `.github/releases.md`
first. The steps rebuild the tagged commit. If its code or workflow file is at
fault, merge a fix with a changeset and release a new catalog version instead.

> **Warning**: This section is for emergency recovery only. In normal releases,  
> tags are created automatically by the workflow.

Tag the release PR's merge commit, then dispatch the workflow from that tag. Do
not dispatch without `--ref`: that builds whatever `main` points at when the run
starts. Do not tag local `main` or `HEAD` either, because another PR may have
merged since. The dispatched run creates any missing per-plugin tags itself.

This still needs GitHub Actions. During an Actions outage, or with the workflow
disabled, nothing can publish, so wait instead of tagging by hand.

- [ ] Before tag recovery, open **Settings → Environments → production**.
      Confirm that deployment branches and tags allow the intended `v*` tag.
      Unrestricted refs allow it. A `main`-only policy blocks the tagged
      `build-and-release` job. Stop if permission is unclear or denied.

- [ ] Confirm the tagged `scripts/ci/release-tags.sh` accepts the version
      before creating or pushing tags. The current helper allows `1.2.3-rc.1`
      but rejects `1.2.3-rc-test.1` after processing plugin tags.

- [ ] Resolve the release PR's actual merge commit SHA

  ```bash
  # Use the number of the release PR being recovered.
  # A title search can pick a newer "chore: version packages" PR instead.
  MERGE_SHA=$(gh pr view <release-pr-number> --json mergeCommit -q '.mergeCommit.oid')
  echo "Merge commit: $MERGE_SHA"
  ```

- [ ] Confirm that Git and `gh` use the same repository on the same host. In a
      fork checkout, `origin` can be the fork while `gh` works on the upstream
      repository. `origin` must also have exactly one push URL, because a push
      goes to all of them. An SSH host alias from `~/.ssh/config` does not
      match, so use the real host name. Keep `$REPO` for the steps below.

  ```bash
  REPO=$(gh repo view --json nameWithOwner -q .nameWithOwner)
  # host/owner/repo, without the scheme, credentials, default port or .git.
  repo_id() {
    printf '%s\n' "$1" | sed -E \
      -e 's#^[a-z+]+://([^/@]*@)?([^/:]+)(:(22|443))?/+#\2/#' \
      -e 's#^([^/@:]*@)?([^/:]+):/*#\2/#' \
      -e 's#/+$##' -e 's#\.git$##' -e 's#^ssh\.github\.com/#github.com/#'
  }
  target=$(repo_id "$(gh repo view --json url -q .url)")
  fetch_url=$(git remote get-url origin)
  push_urls=$(git remote get-url --push --all origin)
  if [ "$(printf '%s\n' "$push_urls" | grep -c .)" != 1 ]; then
    echo 'origin must have exactly one push URL. Stop.' >&2
    REPO=""
  fi
  for url in "$fetch_url" "$push_urls"; do
    # GitHub ignores case in owner and repository names.
    if [ -z "$REPO" ] || [ -z "$target" ] ||
      ! repo_id "$url" | grep -Fqix -- "$target"; then
      echo "origin does not match the gh repository ${target:-(none)}. Stop." >&2
      REPO=""
      break
    fi
  done
  echo "Repository: ${REPO:-not verified}"
  ```

- [ ] Create annotated tag on that exact commit (not local `HEAD`), or reuse one
      a partial run already pushed

  Read `package.json` from `$MERGE_SHA`, not the working tree — the current
  checkout may not be at the merge commit, and a version read from `HEAD` can
  tag `$MERGE_SHA` with the wrong version string. A partial run may already have
  pushed `v$VERSION` before `build-and-release` failed: reuse it when it points
  at `$MERGE_SHA`, stop if it points anywhere else, and create it only when it
  is absent:

  ```bash
  TAG_OK=""
  VERSION=$(git show "$MERGE_SHA:package.json" | node -p "JSON.parse(require('fs').readFileSync(0, 'utf8')).version")
  # Ask the remote, not a possibly stale local tag. `^{}` peels an annotated
  # tag to its commit; fall back to the plain ref for a lightweight tag.
  lookup_rc=0
  refs=$(git ls-remote --exit-code --tags origin "refs/tags/v$VERSION" \
    "refs/tags/v$VERSION^{}") || lookup_rc=$?
  remote=$(printf '%s\n' "$refs" |
    awk '/\^\{\}$/ { peeled=$1 } { ref=$1 } END { print peeled ? peeled : ref }')
  local_tag=$(git rev-parse -q --verify "refs/tags/v$VERSION^{commit}" 2>/dev/null) || local_tag=""
  if [ -z "$MERGE_SHA" ] || ! printf '%s\n' "$VERSION" | grep -Eqx '[0-9]+\.[0-9]+\.[0-9]+(-[a-zA-Z0-9.]+)?'; then
    echo 'Verify the merge commit and catalog version. Stop.' >&2
  elif [ "$lookup_rc" -eq 0 ] && [ "$remote" != "$MERGE_SHA" ]; then
    echo "Remote v$VERSION points at $remote, not $MERGE_SHA; stop." >&2
    echo "Do not continue to the push or dispatch steps." >&2
  elif [ "$lookup_rc" -eq 0 ] && [ -n "$remote" ]; then
    TAG_OK=1  # the remote tag is already right; nothing to create or push
  elif [ "$lookup_rc" -ne 2 ]; then
    echo 'Tag lookup failed. Only exit 2 confirms a missing tag. Stop.' >&2
  elif [ -n "$local_tag" ] && [ "$local_tag" != "$MERGE_SHA" ]; then
    echo "Local v$VERSION points at $local_tag. Stop and reconcile the tag." >&2
  elif [ -n "$local_tag" ]; then
    TAG_OK=1  # correct local tag, not yet pushed
  else
    CO_AUTHOR="Claude Fable 5.1"  # set to the model that authored the release
    git tag -a "v$VERSION" "$MERGE_SHA" -m "Release v$VERSION (emergency manual release)

  Co-Authored-By: $CO_AUTHOR <noreply@anthropic.com>
  " && TAG_OK=1
  fi
  ```

- [ ] Push only a verified tag that is still missing remotely, and only when no
      Release exists for it. A Release without its tag means that something
      else published it, so reconcile the two first. Reuse `$VERSION` from the
      merge commit. Pin the local tag object so a change to the ref between
      checks cannot publish a different commit.

  ```bash
  # Refuses to run unless the previous step verified or created the tag.
  (
    [ "$TAG_OK" = 1 ] || { echo 'Tag not verified. Stop.' >&2; exit 1; }
    : "${REPO:?Confirm the repository first}"
    if git ls-remote --exit-code --tags origin "refs/tags/v$VERSION" >/dev/null; then
      echo "Remote v$VERSION already exists."
    elif [ "$?" -eq 2 ]; then
      object=$(git rev-parse --verify "refs/tags/v$VERSION") || exit 1
      target=$(git rev-parse --verify "$object^{commit}") || exit 1
      [ "$target" = "${MERGE_SHA:?Resolve the merge commit first}" ] || {
        echo 'Local tag changed. Stop.' >&2
        exit 1
      }
      # Confirm access before accepting a 404 for this specific Release.
      gh api --silent "repos/$REPO/releases?per_page=1" || exit 1
      if reason=$(gh api "repos/$REPO/releases/tags/v$VERSION" 2>&1 >/dev/null); then
        echo "Release v$VERSION exists without its tag. Stop." >&2
        exit 1
      fi
      case "$reason" in
        *'(HTTP 404)') ;;
        *) echo 'Release lookup failed. Stop.' >&2; exit 1 ;;
      esac
      # push.followTags would also publish other local tags.
      git push --no-follow-tags origin "${object}:refs/tags/v$VERSION"
    else
      echo 'Tag lookup failed. Stop.' >&2
      exit 1
    fi
  )
  ```

- [ ] Keep this block together. It checks the exact Release and the workflow
      queue before dispatching from the tag. Recovery creates any missing
      per-plugin tags and publishes the GitHub Release. Coordinate with other
      maintainers because the queue check cannot reserve a slot.

  ```bash
  (
    set -eo pipefail
    [ "${TAG_OK:-}" = 1 ] || { echo 'Verify the tag first.' >&2; exit 1; }
    tag="v${VERSION:?Read the version from the merge commit first}"
    : "${REPO:?Confirm the repository first}"
    workflow=version-packages.yml
    me=$(gh api user -q .login)
    [ -n "$me" ] || exit 1
    remote=$(git ls-remote origin "refs/tags/$tag^{}" | cut -f1)
    [ -n "$remote" ] || remote=$(git ls-remote origin "refs/tags/$tag" | cut -f1)
    if [ "$remote" != "${MERGE_SHA:?Resolve the merge commit first}" ]; then
      echo "Stop. Remote $tag must point at $MERGE_SHA." >&2
      exit 1
    fi
    # Confirm access before accepting a 404 for this specific tag.
    gh api --silent "repos/$REPO/releases?per_page=1"
    if reason=$(gh api "repos/$REPO/releases/tags/$tag" 2>&1 >/dev/null); then
      echo "Stop. Release $tag already exists." >&2
      exit 1
    fi
    case "$reason" in
      *'(HTTP 404)') ;;
      *) echo 'Release lookup failed. Stop.' >&2; exit 1 ;;
    esac
    for state in requested waiting pending queued in_progress; do
      count=$(gh run list --repo "$REPO" --workflow "$workflow" --status "$state" --limit 1 \
        --json databaseId -q 'length')
      [ "$count" = 0 ] || { echo 'Check active runs before retrying.' >&2; exit 1; }
    done
    url=$(gh workflow run "$workflow" --repo "$REPO" --ref "$tag" -f force_publish=true)
    printf '%s\n' "$url"
    case "$url" in https://*/actions/runs/*) ;; *) exit 1 ;; esac
    id=${url##*/}
    case "$id" in ''|*[!0-9]*) exit 1 ;; esac
    actual=$(gh api "repos/$REPO/actions/runs/$id" \
      -q '[.html_url, .path, .event, .actor.login, .head_branch, .head_sha] | join(" ")')
    if [ "$actual" != "$url .github/workflows/$workflow workflow_dispatch $me $tag $MERGE_SHA" ]; then
      echo 'Unexpected recovery run. Check Actions.' >&2
      exit 1
    fi
    gh run watch "$id" --repo "$REPO" --exit-status
  )
  ```

  If dispatch or watch fails, or your `gh` returns no run URL, check Actions
  before retrying. Verify the dispatch event, actor, tag and commit on the
  Version Packages run. Never dispatch again just to obtain a run ID.

**Reference**: `.github/workflows/version-packages.yml` (workflow_dispatch with
`force_publish`), `CONTRIBUTING.md` emergency release section.

---

### 5.3 Monitor Workflow Execution

**Objective**: Watch automated workflow and intervene if failures occur.

- [ ] Monitor the run for the release merge commit in real time (a bare
      `gh run watch` may pick another recent run)

  ```bash
  MERGE_SHA=$(gh pr view <release-pr-number> --json mergeCommit -q .mergeCommit.oid)
  run_id=""
  for _ in $(seq 1 15); do
    run_id=$(gh run list --workflow=version-packages.yml --commit "$MERGE_SHA" \
      --json databaseId -q '.[0].databaseId')
    [ -n "$run_id" ] && break
    sleep 10
  done
  [ -n "$run_id" ] && gh run watch "$run_id" --exit-status
  ```

- [ ] Verify all jobs complete successfully:
  - [ ] `version-or-publish` — Phase detection and tag creation
  - [ ] `build-and-release` — Artifact creation and GitHub Release
  - [ ] `notify` — Success/failure notification

- [ ] Check workflow summary for warnings or notices
  ```bash
  gh run view --log
  ```

**Reference**: `.github/workflows/version-packages.yml` job dependencies and
outputs.

---

### 5.4 Verify Release Artifacts

**Objective**: Confirm all expected artifacts were generated and uploaded.

- [ ] Set `VERSION` to the released catalog version. Use a fresh directory on
      every attempt so a previous download cannot supply a missing file.
      Stop if directory creation or download fails.

  ```bash
  VERSION=X.Y.Z
  assets=$(mktemp -d "${TMPDIR:-/tmp}/release-assets-v$VERSION.XXXXXX") &&
    gh release download "v$VERSION" --dir "$assets" &&
    printf 'Downloaded to %s\n' "$assets"
  ```

- [ ] Verify that the directory has all four files:
  - [ ] `yellow-plugins-vX.Y.Z.tar.gz` (source tarball)
  - [ ] `sbom.json` (dependency tree)
  - [ ] `dependencies.txt` (human-readable deps)
  - [ ] `SHA256SUMS.txt` (checksums)

- [ ] Validate checksums

  ```bash
  (
    cd "${assets:?Download the assets first}" || exit 1
    for file in "yellow-plugins-v$VERSION.tar.gz" sbom.json dependencies.txt SHA256SUMS.txt; do
      [ -f "$file" ] || { echo "Missing $file" >&2; exit 1; }
    done
    # A checksum file that omits a payload would still pass sha256sum -c.
    # So would a row without a checksum, so mark any row of another shape.
    listed=$(sed -E -e 's#^[0-9a-f]{64} [ *](\./)?##' -e t -e 's#^#invalid: #' SHA256SUMS.txt | LC_ALL=C sort)
    expected=$(printf '%s\n' "yellow-plugins-v$VERSION.tar.gz" sbom.json dependencies.txt | LC_ALL=C sort)
    [ "$listed" = "$expected" ] || {
      echo 'SHA256SUMS.txt does not list exactly the three expected files.' >&2
      exit 1
    }
    sha256sum --strict -c SHA256SUMS.txt
  )
  # Expected: OK for all three files
  ```

**Reference**: `.github/workflows/version-packages.yml` build-and-release job,
Section 4 audit requirements.

---

### Release Preparation Sign-Off

**Reviewer**: **\*\*\*\***\_\_\_**\*\*\*\*** **Date**:
**\*\*\*\***\_\_\_**\*\*\*\*** **Tag**: v**\*\*\*\***\_\_\_**\*\*\*\***
**Workflow Run ID**: **\*\*\*\***\_\_\_**\*\*\*\*** **Notes**:
**\*\*\*\***\_\_\_**\*\*\*\***

---

## Section 6: Post-Release Validation

### 6.1 Verify GitHub Release

**Objective**: Confirm GitHub Release was created with correct metadata.

- [ ] Navigate to GitHub Releases page

  ```bash
  VERSION=$(node -p "require('./package.json').version")
  gh release view "v$VERSION"
  ```

- [ ] Verify release details:
  - [ ] Title: "Release vX.Y.Z"
  - [ ] Tag: vX.Y.Z
  - [ ] Release notes extracted from CHANGELOG.md
  - [ ] Pre-release flag set correctly (if applicable)
  - [ ] Release assets attached (tarball, SBOM, checksums)

- [ ] Check release URL
  ```bash
  gh release view "v$VERSION" --json url -q '.url'
  ```

**Reference**: `.github/workflows/version-packages.yml` build-and-release job,
softprops/action-gh-release.

---

### 6.2 Test Release Artifacts

**Objective**: Download and verify release artifacts work as expected.

- [ ] Download tarball from GitHub Release

  ```bash
  VERSION=$(node -p "require('./package.json').version")
  gh release download "v$VERSION" --pattern "yellow-plugins-v$VERSION.tar.gz"
  ```

- [ ] Extract and verify contents

  ```bash
  tar -tzf "yellow-plugins-v$VERSION.tar.gz" | head -20
  # Expected: Project files excluding node_modules, .git, etc.
  ```

- [ ] Verify SBOM integrity
  ```bash
  gh release download "v$VERSION" --pattern "sbom.json"
  jq '[.[] | (.dependencies // {}) + (.devDependencies // {}) | keys[]] | length' sbom.json
  # Expected: Non-zero dependency count
  ```

**Reference**: `.github/workflows/version-packages.yml` build-and-release job (tarball creation step).

---

### 6.3 Package Registry Publication

Not applicable. Every workspace package is `"private": true`, so the workflow's
npm publish step publishes nothing, even when `NPM_TOKEN` is set. Mark "NPM
Published" as N/A.

---

### 6.4 Announcement & Communication

**Objective**: Notify stakeholders and update project status.

- [ ] Announce release in project communication channels:
  - [ ] GitHub Discussions (if enabled)
  - [ ] Project blog/changelog feed (if applicable)
  - [ ] Social media/forums (if applicable)
- [ ] Update external documentation sites (if any)
- [ ] Notify collaborators/maintainers

**Reference**: Iteration 4 knowledge transfer, operational readiness reviews.

---

### Post-Release Validation Sign-Off

**Reviewer**: **\*\*\*\***\_\_\_**\*\*\*\*** **Date**:
**\*\*\*\***\_\_\_**\*\*\*\*** **Release URL**: **\*\*\*\***\_\_\_**\*\*\*\***
**NPM Published**: ☐ Yes ☐ No ☐ N/A **Notes**: **\*\*\*\***\_\_\_**\*\*\*\***

---

## Section 7: Final Sign-Off

### Release Metadata

| Field                  | Value                           |
| ---------------------- | ------------------------------- |
| **Release Version**    | v**\*\*\*\***\_\_\_**\*\*\*\*** |
| **Release Date**       | **\*\*\*\***\_\_\_**\*\*\*\***  |
| **Git Commit SHA**     | **\*\*\*\***\_\_\_**\*\*\*\***  |
| **Git Tag**            | v**\*\*\*\***\_\_\_**\*\*\*\*** |
| **GitHub Release URL** | **\*\*\*\***\_\_\_**\*\*\*\***  |
| **Workflow Run ID**    | **\*\*\*\***\_\_\_**\*\*\*\***  |
| **NPM Published**      | ☐ Yes ☐ No ☐ N/A                |

---

### Approvals

All sections completed and signed off:

- [ ] **Section 1: Preflight Checks** - Signed by:
      **\*\*\*\***\_\_\_**\*\*\*\*** on **\*\*\*\***\_\_\_**\*\*\*\***
- [ ] **Section 2: Automated Validation** - Signed by:
      **\*\*\*\***\_\_\_**\*\*\*\*** on **\*\*\*\***\_\_\_**\*\*\*\***
- [ ] **Section 3: Manual Smoke Tests** - Signed by:
      **\*\*\*\***\_\_\_**\*\*\*\*** on **\*\*\*\***\_\_\_**\*\*\*\***
- [ ] **Section 4: Documentation Updates** - Signed by:
      **\*\*\*\***\_\_\_**\*\*\*\*** on **\*\*\*\***\_\_\_**\*\*\*\***
- [ ] **Section 5: Release Preparation** - Signed by:
      **\*\*\*\***\_\_\_**\*\*\*\*** on **\*\*\*\***\_\_\_**\*\*\*\***
- [ ] **Section 6: Post-Release Validation** - Signed by:
      **\*\*\*\***\_\_\_**\*\*\*\*** on **\*\*\*\***\_\_\_**\*\*\*\***

---

### Known Issues & Open Items

Document any issues discovered during release or deferred to next version:

| Issue ID | Description | Severity | Workaround | Planned Fix Version |
| -------- | ----------- | -------- | ---------- | ------------------- |
| \_\_\_   | \_\_\_      | \_\_\_   | \_\_\_     | \_\_\_              |

---

**Final Release Approval**:

**Release Manager**: **\*\*\*\***\_\_\_**\*\*\*\*** **Date**:
**\*\*\*\***\_\_\_**\*\*\*\*** **Signature**: **\*\*\*\***\_\_\_**\*\*\*\***

**Status**: ☐ APPROVED ☐ REJECTED

**Notes**:

---

---

---

---

## Appendix A: Section 4 Directives Reference

This checklist enforces the following Section 4 directives:

1. **Traceability Enforcement**: All changes reference FR/NFR/CRIT IDs (Section
   4.3)
2. **Performance Budgets**: Each schema validation target finishes in under 60s

---

## Appendix B: Troubleshooting Guide

### Validation Failures

**Problem**: `pnpm release:check` fails

**Solutions**:

1. Review specific failing step (lint/typecheck/test/docs)
2. Run individual commands to isolate issue
3. Check `.eslintrc.cjs`, `tsconfig.json`, test configs for misconfigurations
4. Review recent commits for breaking changes

**Problem**: Schema validation fails

**Solutions**:

1. Validate example files against schemas manually
   ```bash
   node scripts/validate-marketplace.js
   node scripts/validate-plugin.js
   ```
2. Check for schema syntax errors using JSON Schema validators
3. Ensure all required fields present in example files

---

### Workflow Failures

**Problem**: GitHub Actions workflow fails on the build-and-release job

**Solutions**:

1. Check workflow logs for specific error
   ```bash
   gh run view --log
   ```
2. Verify version consistency (package.json vs. tag vs. CHANGELOG)
3. Ensure dependencies installed with frozen lockfile
4. Reproduce locally with same Node/pnpm versions

**Problem**: Tarball creation fails

**Solutions**:

1. Check disk space on runner
2. Verify exclude patterns in tar command
3. Ensure no circular symlinks in project

---

### Artifact Issues

**Problem**: Release artifacts not uploaded

**Solutions**:

1. Verify workflow permissions (contents: write)
2. Review the logs of the step that creates the GitHub Release

**Problem**: Checksum verification fails

**Solutions**:

1. Re-download artifacts
2. Check for network corruption during download
3. Regenerate checksums and compare manually

---

## Appendix C: Rollback Procedure

**If a release must be rolled back post-publication:**

1. **Mark release as draft**

   This hides the GitHub Release only. Marketplace installs and updates read
   `main`, so users keep getting the bad version until step 3 lands.

   ```bash
   gh release edit vX.Y.Z --draft
   ```

2. **Document incident**
   - Create postmortem using `docs/operations/postmortem-template.md`
   - Update CHANGELOG.md with "## [X.Y.Z] - YANKED" entry
   - Open GitHub issue explaining rollback reason

3. **Issue patch release**
   - Revert or fix the bad code on `main`, with a changeset. Do not revert the
     "chore: version packages" commit
   - Merge the new Version Packages PR, which releases X.Y.Z+1
   - Run full checklist again, including a fresh install from GitHub

4. **Delete the old tag** (optional, and only after step 3)

   > **Danger**: keep the tag until the root `package.json` on `main` has the new
   > catalog version. When there are no pending changesets and the tag for the
   > version on `main` is missing, the next push to `main` publishes that version
   > again. A planned or pending version bump does not prevent this.

   Set `OLD` to the version you rolled back:

   ```bash
   OLD=X.Y.Z
   MAIN_VERSION=$(git fetch -q origin main && git show FETCH_HEAD:package.json | node -p "JSON.parse(require('fs').readFileSync(0, 'utf8')).version")
   if ! printf '%s\n' "$OLD" | grep -Eqx '[0-9]+\.[0-9]+\.[0-9]+(-[a-zA-Z0-9.]+)?'; then
     echo "OLD must be a version such as 1.2.3, not '$OLD'." >&2
   elif [ -z "$MAIN_VERSION" ] || [ "$MAIN_VERSION" = "$OLD" ]; then
     echo "main is still at v$OLD (or unreadable); keep the tag." >&2
   else
     git push origin ":refs/tags/v$OLD" && git tag -d "v$OLD"
   fi
   ```

**Reference**: `docs/operations/postmortem-template.md`, Section 4 incident
response.

---

**End of Release Checklist**

**Document Maintenance**: This checklist should be updated whenever release
procedures change. Increment document version and update Last Updated date.

**Feedback**: Submit improvements via GitHub Issues or pull requests.

**Related Documents**:

- `.github/releases.md` - Release workflow runbook
- `CHANGELOG.md` - Historical release notes
- `docs/operations/runbook.md` - Operational procedures
- `docs/operations/ci.md` - CI/CD architecture

---

**Last Updated**: 2026-12-23 **Document Version**: 1.1.1 **Maintained By**:
KingInYellows
