# CI/CD Operations Guide

**Status:** Active **Last Updated:** 2026-12-23 **Maintainer:** Platform Team

---

## Overview

This document provides operational guidance for the Yellow Plugins CI/CD
infrastructure. It covers GitHub Actions workflows, Docker-based build
environments, performance budgets, artifact management, and failure triage
procedures.

**Repo Sources of Truth:**

- `.github/workflows/validate-schemas.yml`
- `.github/workflows/validate-schemas-fork.yml`
- `.github/workflows/version-packages.yml`
- `package.json`

---

## Table of Contents

1. [Workflow Overview](#workflow-overview)
2. [Validation Workflow](#validation-workflow)
3. [Release Workflow](#release-workflow)
4. [Docker Build Environment](#docker-build-environment)
5. [Caching Strategy](#caching-strategy)
6. [Artifact Management](#artifact-management)
7. [Performance Budgets](#performance-budgets)
8. [Failure Triage](#failure-triage)
9. [Metrics and Monitoring](#metrics-and-monitoring)
10. [Manual Operations](#manual-operations)

---

## Workflow Overview

The Yellow Plugins CI/CD system consists of two primary workflows, plus a
fork-PR variant of the validation workflow. Other files in
`.github/workflows/` (`lint-plugins.yml`, `claude.yml`,
`claude-code-review.yml`, `review-gate.yml`, `linear-link.yml`,
`upstream-pins-advisory.yml`) are outside this guide.

### 1. Validation Workflow (`.github/workflows/validate-schemas.yml`)

**Purpose:** Continuous validation of schemas, code quality, tests, and security
**Triggers:**

- Pull requests to `main` (on schema/plugin/code changes)
- Pushes to `main` branch
- Manual workflow dispatch

Every job runs only on non-PR events and same-repo pull requests (the
job-level `if:`). On a fork pull request every job here is skipped, and
`validate-schemas-fork.yml` runs instead (see
[Fork pull requests](#fork-pull-requests-validate-schemas-forkyml)).

**Jobs:**

- `validate-schemas` (matrix: marketplace, plugins, examples, solutions, authoring, plans, codex, cursor, generated, shell-compat)
- `validate-versions`
- `changeset-check`
- `lint-and-typecheck`
- `unit-tests`
- `integration-tests`
- `security-audit`
- `build`
- `plugin-shell-tests` (needs `validate-schemas`; required by `ci-status`)
- `plugin-shell-tests-advisory` and `ruvector-shell-tests` (need
  `validate-schemas`; advisory; not in `ci-status` `needs`)
- `yellow-review-shell-tests` (needs `validate-schemas`; required by `ci-status`; installs `universal-ctags`; a four-shard matrix, and `ci-status` sees one combined result)
- `shell-compat-tests` (needs `validate-schemas`; required by `ci-status`)
- `goal-engine-compat` (needs `build`; required by `ci-status`)
- `eval-offline` and `claude-plugin-validate` (required by `ci-status`)
- `codex-install-verification` (advisory; not in `ci-status` `needs`)
- `validate-solutions-advisory` (pull requests only; advisory; not in `ci-status` `needs`)
- `report-metrics`
- `ci-status`

**Performance Target:** Complete in <5 minutes total, with validation jobs <60
seconds

### 2. Release Workflow (`.github/workflows/version-packages.yml`)

**Purpose:** Unified versioning and release publishing. **Triggers:**

- Push to `main` (automatic — detects pending changesets vs publish phase)
- Manual `workflow_dispatch` with optional `force_publish` input for recovery

**Jobs:**

- `version-or-publish` (changeset detection, Version PR creation or tag push)
- `build-and-release` (validate versions, build artifacts, GitHub Release, optional NPM publish)
- `notify` (failure notification)

### Fork pull requests (`validate-schemas-fork.yml`)

A lighter workflow for pull requests from forks, on GitHub-hosted runners so
untrusted code runs with the fork workflow's restricted token. It runs
`validate-schemas`, `lint-and-typecheck`, `unit-tests`, `validate-versions`,
`changeset-check`, and its own `ci-status`, and only when the PR head is a
fork. Fork PRs skip the main workflow's `shell-compat-tests` job, so the fork
`validate-schemas` job's `shell-compat` target installs zsh, bats and kislyuk
yq itself and runs the shell-compat lint, the zsh parse check, and the
`tests/shell-compat` bats suite.

---

## Validation Workflow

### Job Dependency Graph

```text
Parallel start: validate-schemas, lint-and-typecheck, validate-versions, changeset-check, security-audit, eval-offline, claude-plugin-validate
lint-and-typecheck -> unit-tests -> integration-tests
validate-schemas + lint-and-typecheck + unit-tests
  -> build
validate-schemas -> plugin-shell-tests
validate-schemas -> yellow-review-shell-tests
validate-schemas -> shell-compat-tests
build -> goal-engine-compat
validate-schemas -> plugin-shell-tests-advisory, ruvector-shell-tests
ci-status needs the blocking jobs above, including plugin-shell-tests, yellow-review-shell-tests, shell-compat-tests, goal-engine-compat, eval-offline and claude-plugin-validate
codex-install-verification, validate-solutions-advisory, plugin-shell-tests-advisory and ruvector-shell-tests do not feed ci-status
report-metrics needs validate-schemas, validate-versions, lint-and-typecheck, unit-tests, integration-tests, security-audit, build, changeset-check, and plugin-shell-tests
report-metrics does not need the remaining jobs
```

### Matrix Strategy: validate-schemas

The `validate-schemas` job uses a matrix to parallelize validation across ten
targets:

#### Target: `marketplace`

- Validates `.claude-plugin/marketplace.json` against
  `schemas/official-marketplace.schema.json`
- Runs business rules validation (`scripts/validate-marketplace.js`)
- Checks: required official marketplace fields, semver formatting where
  applicable, unique plugin names, and source path existence

#### Target: `plugins`

- Discovers all `plugins/**/.claude-plugin/plugin.json` files
- Validates each against `schemas/plugin.schema.json`
- Runs plugin-specific validation (`scripts/validate-plugin.js`)
- Checks: required manifest fields, directory-name consistency, semver
  formatting, and keyword structure

#### Target: `examples`

- Validates `examples/marketplace.example.json`
- Validates all `examples/plugin*.json` files
- Ensures example files stay synchronized with schemas

#### Target: `solutions`

- Runs `scripts/validate-solutions.js`
- Diff-scoped slug-collision and frontmatter checks for `docs/solutions/`

#### Target: `authoring`

- Runs `scripts/validate-agent-authoring.js`, `scripts/validate-setup-all.js`,
  `scripts/lint-error-codes.js`, and `scripts/sync-shell-snippets.js --check`
- Also runs `scripts/validate-flow-namespace.js`,
  `scripts/validate-provider-neutral-commands.js`,
  `scripts/validate-council-roster.js`, and `scripts/validate-doc-counts.js`

#### Target: `plans`

- Runs `scripts/validate-plans.js`
- Diff-scoped check for unchecked task boxes under `plans/complete/`

#### Target: `codex`

- Runs `scripts/validate-codex.js`
- Codex artifact schema validation and exposure lint
- Live Codex CLI install checks are the separate `codex-install-verification`
  job, not this target

#### Target: `cursor`

- Runs `scripts/validate-cursor.js`
- Cursor artifact schema validation, exposure lint, and lifecycle
  non-emission scan

#### Target: `generated`

- AJV-validates `catalog/catalog.json` and `catalog/plugins/*.json`
- Runs `scripts/generate-manifests.js --check` for generated-artifact drift
- Runs `scripts/validate-provider-groups.js` after that drift check

#### Target: `shell-compat`

- Runs `scripts/validate-shell-compat.js`, the static bash/zsh lint over
  fenced shell blocks in plugin markdown and the tier 4 (dual-shell)
  libraries
- Needs only Node built-ins, so it skips pnpm, the store cache and AJV
- The matrix runner has no zsh, so the zsh parse check and the
  `tests/shell-compat` bats suite run in `shell-compat-tests` instead

### Shell Compatibility Job: `shell-compat-tests`

The zsh runtime layer of the bash/zsh contract
(`plans/bash-zsh-shell-compatibility.md`). It needs `validate-schemas`, runs
only on non-PR events and same-repo pull requests, and is required by
`ci-status`. It installs zsh, `bats@1.11.0` and kislyuk `yq==3.4.3` (pipx,
put first on `PATH` because the runner image ships mikefarah yq), then runs:

- `node scripts/check-shell-parse.js`: every fenced shell block through
  `bash -n` and `zsh -n`, plus the body of each `bash /dev/fd/3` wrapper through
  `bash -n`. A block accepted by only one shell fails. If both shells reject a
  block, both must accept it after its `<placeholder>` tokens are replaced.
- `bats tests/shell-compat/ scripts/eval/prompt-hooks/` checks tier 4 libraries
  under bash, zsh and zsh with snapshot options, tier 3 libraries through the
  bash wrapper from a zsh `noclobber` parent, and the fenced-shell hook and
  parser controls. Missing zsh or jq fails the affected checks in CI.
- `bats plugins/yellow-debt/tests/` (required): the todo state machine,
  fingerprint matching and status-parity tests. They need kislyuk `yq`, so they
  live here; `require_kislyuk_yq` skips locally and fails when `CI` is set. The
  `plugin-shell-tests` advisory loop skips the yellow-debt directory

Locally: `pnpm validate:shell-compat`, `pnpm check:shell-parse` (skips
without zsh) and `pnpm test:shell-compat`. Fork pull requests skip this job;
the fork workflow's `shell-compat` target runs all three instead.

### Environment Variables

```yaml
NODE_VERSION: '22.22.0' # Minimum supported Node.js runtime
PNPM_VERSION: '8.15.0' # Locked pnpm version (matches packageManager)
```

### Concurrency Control

```yaml
concurrency:
  group: validate-schemas-${{ github.event_name }}-${{ github.event.pull_request.number || (github.event_name == 'push' && 'main') || github.run_id }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}
```

A newer run for the same pull request cancels the older one. Pushes to `main`
share one group: the running validation always finishes, and a newer merge
replaces the one still waiting, so a burst of merges validates the first and the
last commit rather than each one. Replaced runs show as cancelled on their
commits. Manually dispatched runs are never automatically cancelled.
`lint-plugins.yml` follows the same policy; release runs are never cancelled
mid-run.

---

## Release Workflow

### Version Extraction

`version-packages.yml` does not read a version from a tag push, and
`workflow_dispatch` has no version or prerelease input. Triggers stay as in
the overview above: push to `main`, or `workflow_dispatch` with
`force_publish`. When the publish phase runs, the catalog version is read
from root `package.json`. A version string that contains `-` sets
`is_prerelease`; otherwise it does not.

### Validation Requirements

Before publishing, the `build-and-release` job runs:

- Version consistency (`pnpm validate:versions`)
- Package build (`pnpm build`)

It does not run `pnpm validate:schemas`, `pnpm lint`, `pnpm typecheck`,
`pnpm test:unit`, or `pnpm test:integration`. Release notes are written by
`node scripts/generate-release-notes.js` to `release-notes.md` (the catalog
section of root `CHANGELOG.md`, plus a plugin version table).

### Artifact Generation

**Tarball Archive:**

```bash
yellow-plugins-v{VERSION}.tar.gz
```

Excludes: `node_modules`, `.git`, `dist-release`, `.ci-metrics`

**SBOM (Software Bill of Materials):**

- `sbom.json`: Full dependency tree (JSON format)
- `dependencies.txt`: Human-readable list (depth=0)

**Checksums:**

- `SHA256SUMS.txt`: Checksums for all release artifacts

### GitHub Release

Created via `softprops/action-gh-release@v1`:

- Tag: `v{VERSION}`
- Name: `Release v{VERSION}`
- Body: `release-notes.md` via `body_path` (not a raw `CHANGELOG.md` slice, and not `generate_release_notes`)
- Files: All artifacts in `dist-release/`

### NPM Publishing (Optional)

Requires configuration:

1. Add `NPM_TOKEN` secret to repository
2. Only runs for non-prerelease versions
3. Only runs on main repository (`KingInYellows/yellow-plugins`)
4. Every workspace package is `"private": true`, so the step currently
   publishes nothing

---

## Docker Build Environment

### Dockerfile Location

`Dockerfile` (repository root)

### Base Image

```dockerfile
FROM node:22.22.0-slim@sha256:7cc56ef285a8568121537d17b05e72128f01b89c54607b51acf084a50ef483f3
```

**Digest Pinning Rationale:**

- Ensures immutable, reproducible builds
- Prevents supply chain attacks via floating tags
- Aligns with security best practices (CRIT-021 compliance)

### Installed Tools

- **Node.js:** 22.22.0 (from the `node:22.22.0-slim` base image)
- **pnpm:** 8.15.0 (via corepack, matches `packageManager` field)
- **git:** 1:2.39.\* (for repository operations)
- **ajv-cli:** 5.0.0 (global, for schema validation)
- **TypeScript:** 5.3.3 (global, for type checking)

### Build Commands

**Build image:**

```bash
docker build -t yellow-plugins-ci:latest .
```

**Run validation in container:**

```bash
docker run --rm yellow-plugins-ci:latest pnpm validate:schemas
```

**Interactive shell:**

```bash
docker run --rm -it yellow-plugins-ci:latest /bin/bash
```

### Layer Caching Optimization

The Dockerfile is structured for optimal layer caching:

1. Install system packages (rarely changes)
2. Install global tools (rarely changes)
3. Copy `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`
4. Run `pnpm install --frozen-lockfile` (cached until lockfile changes)
5. Copy rest of workspace (invalidates only on source code changes)

---

## Caching Strategy

### pnpm Store Cache

**Action:** `pnpm/action-setup` + `actions/setup-node` (pinned by commit SHA)

```yaml
- name: Setup pnpm
  uses: pnpm/action-setup@<commit-sha> # v4
  with:
    version: ${{ env.PNPM_VERSION }}

- name: Setup Node.js with cache
  uses: actions/setup-node@<commit-sha> # v7
  with:
    node-version: ${{ env.NODE_VERSION }}
    cache: 'pnpm'
```

**Cache Key:** Hash of `pnpm-lock.yaml` **Cache Location:** `~/.pnpm-store`
**Benefit:** Shared dependencies across all jobs (avoids redundant
`node_modules` installs)

### Install Command

```bash
pnpm install --frozen-lockfile --prefer-offline
```

- `--frozen-lockfile`: Fails if lockfile is out of sync (prevents drift)
- `--prefer-offline`: Uses cache when available (faster installs)

### Cache Hit Rate

Monitor cache effectiveness:

- Check workflow logs for "Cache restored from key" messages
- Expected hit rate: >90% for PR/push workflows
- Cache misses expected after dependency updates

---

## Artifact Management

> `CI_UPLOAD_ARTIFACTS` is `'false'` in `validate-schemas.yml`, so the
> validation workflow currently uploads no metrics or log artifacts. The
> validation artifacts described below exist only when it is set to `'true'`;
> until then read the job logs with `gh run view <run-id> --log`. Release
> artifacts come from `version-packages.yml` and are unaffected.

### Artifact Types

#### 1. Metrics Artifacts

**Pattern:** `metrics-{job-name}` **Content:** Prometheus text format metrics
(`.ci-metrics/*.prom`) plus the corresponding `.ci-logs/*.log` **Retention:** 7
days (individual jobs), 30 days (aggregated) **Purpose:** Performance tracking,
SLO compliance validation, root-cause analysis

**Jobs producing metrics:**

- `metrics-validate-{target}` (marketplace, plugins, examples) —
  metrics only (logs use dedicated `logs-validate-*`)
- `metrics-lint` (includes lint + typecheck logs)
- `metrics-unit-tests`
- `metrics-integration-tests`
- `metrics-security-audit`
- `metrics-build`

> Each artifact now packages the `.prom` metrics file together with the matching
> `.log`, so downloading one artifact yields both telemetry and textual logs for
> the job.

**Aggregated artifact:** `ci-metrics-aggregated` →
`aggregated-metrics/ci-metrics.prom`

#### 2. Log Artifacts

**Pattern:** `logs-validate-{target}` **Content:** Streaming logs produced by
schema validation scripts (captured via `.ci-logs/validate-{target}.log`)
**Retention:** 7 days **Purpose:** Post-CI troubleshooting for schema failures,
archive of ajv/node output

#### 3. Release Artifacts

**Pattern:** `release-artifacts-v{VERSION}` **Content:** Tarball, SBOM,
checksums, release notes **Retention:** 90 days **Purpose:** Release publishing,
distribution

### Artifact Naming Convention

```
{artifact-type}-{job-name}[-{variant}]
```

Examples:

- `metrics-validate-marketplace`
- `logs-validate-plugins`
- `release-artifacts-v1.2.3`

### Downloading Artifacts Locally

```bash
# Install GitHub CLI
gh auth login

# List artifacts for a workflow run
gh run view <run-id> --log

# Download all artifacts
gh run download <run-id>

# Download specific artifact
gh run download <run-id> --name metrics-validate-marketplace
```

### Artifact Retention Policies

| Artifact Type        | Retention | Rationale                       |
| -------------------- | --------- | ------------------------------- |
| Metrics (individual) | 7 days    | Short-term performance analysis |
| Metrics (aggregated) | 30 days   | SLO trend tracking              |
| Logs                 | 7 days    | Debugging recent failures       |
| Release artifacts    | 90 days   | Long-term release history       |

---

## Performance Budgets

### SLO Targets

#### NFR-MAINT-002: Total CI Runtime

**Target:** <5 minutes for complete validation workflow **Critical Path:**
schema validation → lint/typecheck → tests **Measurement:** Sum of job durations
(excluding parallelized matrix jobs)

#### CRIT-021: Validation Job Runtime

**Target:** <60 seconds per validation matrix job **Jobs:** `validate-schemas`
(marketplace, plugins, examples) **Measurement:**
`yellow_plugins_ci_duration_seconds{stage="schema_validation"}`

### Current Performance Baseline

Indicative figures for single jobs:

| Job                            | Target | Typical | Status |
| ------------------------------ | ------ | ------- | ------ |
| validate-schemas (marketplace) | <60s   | ~30s    | ✅     |
| validate-schemas (plugins)     | <60s   | ~25s    | ✅     |
| validate-schemas (examples)    | <60s   | ~15s    | ✅     |
| lint-and-typecheck             | <180s  | ~45s    | ✅     |
| unit-tests                     | <300s  | ~90s    | ✅     |
| integration-tests              | <480s  | ~120s   | ✅     |

### Performance Optimization Techniques

#### 1. Matrix Parallelization

- Validation targets run concurrently
- Reduces wall-clock time (4 jobs in ~60s vs. ~80s sequential)

#### 2. pnpm Caching

- Shared store across jobs
- Typical savings: 20-30 seconds per job

#### 3. Conditional Job Execution

- The `build` job waits for schema validation, lint and unit tests
- Security audit runs in parallel (not on critical path)

#### 4. Concurrency Limits

- Cancel stale runs to free runner capacity
- Prevents queue bottlenecks

### Monitoring Performance Budgets

**Download aggregated metrics:**

```bash
gh run download <run-id> --name ci-metrics-aggregated
cat aggregated-metrics/ci-metrics.prom | grep schema_validation
```

**Check SLO compliance:**

```bash
# Extract duration for each validation target
grep 'yellow_plugins_ci_duration_seconds.*schema_validation' ci-metrics.prom

# Verify all durations < 60 seconds
```

> The `report-metrics` job is written to fail the workflow when a schema
> validation sample exceeds 60 seconds, but the check is currently dormant:
> `CI_UPLOAD_ARTIFACTS` is `'false'` in `validate-schemas.yml`, so no metrics
> artifacts are uploaded or downloaded and the job passes on an empty file. Set
> it to `'true'` to enforce the budget.

---

## Failure Triage

### Common Failure Scenarios

#### 1. Schema Validation Failure

**Symptoms:**

- `validate-schemas` job fails (red X)
- Error message: "Schema validation failed"

**Diagnosis:**

```bash
# Check validation logs
gh run view <run-id> --log | grep -A 20 "Schema validation"

# Download logs artifact
gh run download <run-id> --name logs-validate-marketplace
```

**Common Causes:**

- Invalid JSON syntax (missing commas, trailing commas)
- Schema constraint violations (missing required fields, invalid enum values)
- Business rule violations (duplicate plugin IDs, invalid semver)

**Remediation:**

1. Run local validation: `pnpm validate:schemas`
2. Fix schema errors identified
3. Commit and push fixes
4. CI will re-run automatically

#### 2. Lint Failures

**Symptoms:**

- `lint-and-typecheck` job fails
- Error message: ESLint errors or TypeScript compiler errors

**Diagnosis:**

```bash
# Run linter locally
pnpm lint

# Run type checker
pnpm typecheck
```

**Common Causes:**

- Code style violations (missing semicolons, incorrect indentation)
- Type errors (mismatched types, missing type annotations)
- Import errors (circular dependencies, missing modules)

**Remediation:**

1. Auto-fix linting: `pnpm lint --fix`
2. Fix remaining errors manually
3. Verify locally: `pnpm lint && pnpm typecheck`

#### 3. Test Failures

**Symptoms:**

- `unit-tests` or `integration-tests` job fails
- Test output shows failed assertions

**Diagnosis:**

```bash
# Run tests locally with verbose output
pnpm test:unit --reporter=verbose

# Run specific test file
pnpm test:unit path/to/test.spec.ts
```

**Common Causes:**

- Regression bugs (code changes broke existing functionality)
- Flaky tests (timing issues, environment-dependent)
- Missing test data (fixtures not committed)

**Remediation:**

1. Fix failing tests
2. Add regression tests if new bug found
3. For flaky tests: increase timeouts, add retries, or fix race conditions

#### 4. Security Audit Failures

**Symptoms:**

- `security-audit` job fails
- Message: "Vulnerabilities detected" or "Sensitive data found"

**Diagnosis:**

```bash
# Run audit locally
pnpm audit

# Check for secrets
grep -rE '(api[_-]?key|password|token|secret)' .claude-plugin/ plugins/ --include="*.json"
```

**Common Causes:**

- Known CVEs in dependencies
- Accidentally committed secrets
- Invalid permission scopes

**Remediation:**

1. Update vulnerable dependencies: `pnpm update <package>`
2. Remove committed secrets (use `.gitignore`, environment variables)
3. Rotate compromised credentials immediately

#### 5. Build Failures

**Symptoms:**

- `build` job fails
- Error message: TypeScript compilation errors

**Diagnosis:**

```bash
# Run build locally
pnpm build

# Check specific package
pnpm --filter @yellow-plugins/cli run build
```

**Common Causes:**

- Merge conflicts introduced type errors
- Missing build dependencies

**Remediation:**

1. Fix build errors locally
2. Test full workspace: `pnpm clean && pnpm install && pnpm build`
3. Push the fix through a pull request

### Escalation Path

1. **Immediate:** Check workflow logs, download artifacts
2. **<1 hour:** Run local reproduction, fix obvious errors
3. **<4 hours:** Investigate root cause, consult team
4. **>4 hours:** Create GitHub issue, escalate to maintainers

---

## Metrics and Monitoring

### Metrics Catalog

All metrics use the `yellow_plugins_ci_*` prefix.

#### `yellow_plugins_ci_duration_seconds` (histogram)

**Description:** Duration of CI validation stages in seconds **Labels:**

- `stage`: lint | unit_test | integration_test | schema_validation | build |
  security_audit
- `status`: success | failure | cancelled
- `target`: marketplace | plugins | examples (schema_validation
  only)

**SLO Target:** ≤60 seconds for `stage="schema_validation"` **Mitigation:**
CRIT-021 (CI runtime budget enforcement)

#### `yellow_plugins_ci_validations_total` (counter)

**Description:** Total number of CI validation runs **Labels:** Same as
`duration_seconds` **Use Case:** Track CI reliability, identify flaky stages

#### `yellow_plugins_ci_timestamp_seconds` (gauge)

**Description:** Unix timestamp of metric collection **Labels:** Same as
`duration_seconds` **Use Case:** Correlate CI runs with external events

### Prometheus Queries

**Check validation SLO compliance:**

```promql
histogram_quantile(0.95,
  sum(rate(yellow_plugins_ci_duration_seconds_bucket{stage="schema_validation"}[7d])) by (le)
) < 60
```

**Calculate failure rate:**

```promql
sum(rate(yellow_plugins_ci_validations_total{status="failure"}[7d])) by (stage)
/
sum(rate(yellow_plugins_ci_validations_total[7d])) by (stage)
```

**Identify slowest stages:**

```promql
topk(5,
  avg(yellow_plugins_ci_duration_seconds{status="success"}) by (stage)
)
```

### Exporting Metrics from CI

Metrics are automatically exported by each job using inline shell scripts. The
`scripts/export-ci-metrics.sh` helper can be used for custom metrics:

```bash
# Export metrics for custom stage
./scripts/export-ci-metrics.sh custom_stage success target=custom
```

> Pro tip: in GitHub Actions, capture the stage start time with
> `echo "CI_JOB_START=$(date +%s)" >> $GITHUB_ENV` before the workload runs,
> then emit `CI_STAGE_DURATION=$(( $(date +%s) - CI_JOB_START ))` afterwards so
> the helper script reports accurate durations.

---

## Manual Operations

### Running CI Workflows Locally

#### Using `act` (nektos/act)

Install `act`:

```bash
# macOS
brew install act

# Linux
curl https://raw.githubusercontent.com/nektos/act/master/install.sh | sudo bash
```

Run validation workflow:

```bash
# Full workflow
act pull_request -W .github/workflows/validate-schemas.yml

# Specific job
act -j validate-schemas -W .github/workflows/validate-schemas.yml

# With secrets
act pull_request -s GITHUB_TOKEN=<token>
```

#### Using Docker

```bash
# Build CI container
docker build -t yellow-plugins-ci:latest .

# Run validation
docker run --rm -v $(pwd):/workspace yellow-plugins-ci:latest pnpm validate:schemas

# Run unit tests
docker run --rm -v $(pwd):/workspace yellow-plugins-ci:latest pnpm test:unit
```

### Triggering Workflows Manually

#### Via GitHub CLI

```bash
# Trigger validation workflow
gh workflow run validate-schemas.yml

# Trigger release workflow (recovery mode): do not run this bare. Without
# --ref it builds the current main; use the guarded procedure in
# release-checklist.md 5.2, which dispatches with --ref "v<version>".

# List workflow runs
gh run list --workflow=validate-schemas.yml

# Watch run
gh run watch <run-id>
```

#### Via GitHub UI

1. Navigate to: `https://github.com/KingInYellows/yellow-plugins/actions`
2. Select workflow from left sidebar
3. Click "Run workflow" button
4. Fill in inputs (if any)
5. Click "Run workflow"

### Unblocking a superseded PR validation

A cancelled validation can still hold the PR's concurrency group while
**CI Status Summary** waits for a runner. Its two-minute timeout does not
limit time in the queue. Keep `always()` on this required job. Skipping it
on cancellation can satisfy a required check without any validation result.
The optional metrics job can use `!cancelled()`.

If normal cancellation has stalled, a maintainer can force-cancel just the
obsolete run. This is an operator action. Do not add Actions write access
to PR jobs. Use the two **run IDs** from Actions, oldest first, and the PR
number. In the repository checkout, set `OLD`, `NEW` and `PR` to those
numbers. The following read-only check prints a command for inspection
only when a newer validation of the current head is waiting and the only
unfinished job on the old head is the queued summary.

```bash
(
  set -eo pipefail
  for id in "${OLD:?}" "${NEW:?}" "${PR:?}"; do
    case "$id" in *[!0-9]*|0*) exit 1 ;; esac
  done
  repo=$(gh repo view --json nameWithOwner -q .nameWithOwner)
  [ "$repo" = KingInYellows/yellow-plugins ] || exit 1
  runs="repos/$repo/actions/runs"
  jobs=$(gh api "$runs/$OLD/jobs?filter=latest&per_page=100")
  old=$(gh api "$runs/$OLD")
  new=$(gh api "$runs/$NEW")
  pr=$(gh api "repos/$repo/pulls/$PR")
  printf '%s\n' "$old" "$new" "$pr" "$jobs" |
    jq -es --arg repo "$repo" --argjson n "$PR" --argjson a "$OLD" --argjson b "$NEW" '
    . as [$old, $new, $pr, $jobs] | length == 4 and
    $pr.number == $n and $pr.state == "open" and $pr.head.repo.full_name == $repo and
    $old.id == $a and $new.id == $b and $a != $b and $old.run_number < $new.run_number and
    $old.status == "in_progress" and ($new.status == "pending" or $new.status == "queued") and
    $new.head_sha == $pr.head.sha and $old.head_sha != $new.head_sha and
    all(($old, $new); (.run_number | type == "number") and
      .event == "pull_request" and .run_attempt == 1 and
      .path == ".github/workflows/validate-schemas.yml" and
      .head_repository.full_name == $repo and (.head_sha | test("^[0-9a-f]{40}$")) and
      [.pull_requests[].number] == [$n]) and
    $jobs.total_count == ($jobs.jobs | length) and
    ([$jobs.jobs[] | select(.status != "completed") | [.name, .status]] ==
      [["CI Status Summary", "queued"]])' >/dev/null || exit 1
  printf 'gh api --method POST %s/%s/force-cancel\n' "$runs" "$OLD"
)
```

If the check fails or prints nothing, wait and investigate. Never cancel
the current head. Recheck immediately before using the printed command.
If the head, run attempt or queue changed, stop. After cancellation, verify
that the new run starts and that **CI Status Summary** succeeds on the
latest head before merging.

### Re-running Failed Jobs

Before rerunning a push to `main`, check the workflow queue. Rerunning an
older push can displace the newest waiting validation even with
`cancel-in-progress` disabled. Let the latest main run finish first and
confirm its commit. If a newer push replaced a waiting run, inspect every
merge since the last passing push when diagnosing the next failure.

```bash
# Re-run failed jobs only
gh run rerun <run-id> --failed

# Re-run entire workflow
gh run rerun <run-id>
```

### Debugging CI Issues

#### Enable debug logging

Add these secrets to repository:

- `ACTIONS_STEP_DEBUG=true`
- `ACTIONS_RUNNER_DEBUG=true`

#### SSH into runner (via tmate)

Add to workflow (temporary debugging only):

```yaml
- name: Setup tmate session
  uses: mxschmitt/action-tmate@v3
```

---

## Maintenance Checklist

### Weekly

- [ ] Review aggregated metrics artifacts
- [ ] Check SLO compliance (validation jobs <60s)
- [ ] Monitor cache hit rates

### Monthly

- [ ] Update Docker base image digest (security patches)
- [ ] Review and update Node/pnpm versions
- [ ] Audit artifact retention policies
- [ ] Review failure rates by stage

### Quarterly

- [ ] Update GitHub Actions versions (dependabot PRs)
- [ ] Review and optimize performance budgets
- [ ] Audit security audit rules
- [ ] Document new failure scenarios

---

## References

### Internal Documentation

- [CI Validation Pipeline Spec](./ci-pipeline.md)
- [Operational Runbook](./runbook.md)
- [CI Metrics](./metrics.md)

### External Resources

- [GitHub Actions Documentation](https://docs.github.com/en/actions)
- [pnpm CI Setup](https://pnpm.io/continuous-integration)
- [Docker Best Practices](https://docs.docker.com/develop/dev-best-practices/)
- [Prometheus Exposition Formats](https://prometheus.io/docs/instrumenting/exposition_formats/)

---

## Changelog

| Date       | Version | Changes                                |
| ---------- | ------- | -------------------------------------- |
| 2026-01-12 | 1.0.0   | Initial CI/CD operations guide (I4.T2) |

---

## Contact

For questions or issues related to CI/CD infrastructure:

- **GitHub Issues:** https://github.com/KingInYellows/yellow-plugins/issues
- **Maintainer:** Platform Team
- **Escalation:** Create issue with `ci-cd` label
