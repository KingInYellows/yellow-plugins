# Contributing to Yellow Plugins

Thank you for your interest in contributing to the Yellow Plugins marketplace!
This document provides guidelines and processes for contributing to the project.

## Table of Contents

- [Code of Conduct](#code-of-conduct)
- [Getting Started](#getting-started)
- [Development Workflow](#development-workflow)
- [Plugin Structure](#plugin-structure)
- [Testing Requirements](#testing-requirements)
- [Eval Gate](#eval-gate)
- [Pull Request Process](#pull-request-process)
- [Solution Docs](#solution-docs)
- [Coding Standards](#coding-standards)

## Code of Conduct

This project adheres to professional standards of collaboration. Please be
respectful, constructive, and focused on technical merit in all interactions.

## Getting Started

### Prerequisites

- Node.js 22.22.0-24.x
- pnpm 8.0.0 or higher
- Git

### Initial Setup

```bash
# Clone the repository
git clone https://github.com/KingInYellows/yellow-plugins.git
cd yellow-plugins

# Install dependencies
pnpm install

# Verify setup
pnpm validate:schemas
pnpm test:unit
```

## Development Workflow

### Branch Strategy

- `main` — Production-ready code
- Feature branches: `feat/<description>`
- Bug fixes: `fix/<description>`

### Making Changes

1. Create a feature branch from `main`
2. Make your changes following coding standards
3. Add tests for new functionality
4. Update documentation
5. Run validation: `pnpm validate:schemas && pnpm test:unit`
6. Submit a pull request

## Plugin Structure

Each plugin lives in `plugins/<name>/` and must contain:

```
plugins/<name>/
  .claude-plugin/
    plugin.json          # Generated from catalog/ + package.json; do not hand-edit
  package.json           # name + version (version source of truth)
  CLAUDE.md              # Plugin context and conventions
  README.md              # User-facing documentation
  commands/              # Slash commands (*.md)
  agents/                # Agent definitions (*.md)
  skills/                # Skill definitions (SKILL.md)
```

### Adding a Plugin

This is the canonical step list — `README.md` "Create a New Plugin" and
`docs/CLAUDE.md` "Adding a Plugin" both point back here;
`docs/plugin-template.md` Step 5 has the full worked example (concrete JSON,
directory scaffold).

1. Create the directory structure above, plus `plugins/<name>/package.json` with
   `"name": "<name>"`, `"private": true` (it is never published to npm
   individually — only the catalog root optionally is), and a semver `version`
   (version source of truth; the generator fails if `name` differs from the
   catalog name).
2. Add `catalog/plugins/<name>.json` with every required key (`$schema`,
   `description`, `author`, `homepage`, `repository`, `license`, `keywords`,
   `marketplace`, and `targets` of
   `{"claude": true, "codex": {"enabled": false}}` — without
   `targets.claude: true` no manifest is emitted), and append `<name>` to
   `pluginOrder` in `catalog/catalog.json`. Do not hand-edit
   `.claude-plugin/plugin.json` or `.claude-plugin/marketplace.json`.
3. Run `pnpm install` from the workspace root. `plugins/*` is a pnpm workspace
   glob (`pnpm-workspace.yaml`); a new `plugins/<name>/package.json` changes
   `pnpm-lock.yaml`, and CI's `pnpm install --frozen-lockfile` fails if the
   lockfile was not updated and committed.
4. Run `pnpm generate:manifests`. It emits
   `plugins/<name>/.claude-plugin/plugin.json` and the marketplace entry
   (`source` `./plugins/<name>`). See `catalog/README.md`. Once the plugin has
   commands, agents or skills, run `pnpm update:description-baseline` and
   commit `scripts/description-budget-baseline.json`: a plugin with no entry
   is allowed 0 characters (RULE 23).
5. Create the plugin's own setup command if it does not have one yet (for
   example `plugins/<name>/commands/<name>/setup.md` with frontmatter
   `name: <name>:setup`) — `validate-setup-all.js` requires every marketplace
   plugin to be delegated to a command whose name ends in `:setup`/`-setup` and
   that actually lives under that plugin's `commands/`. Then add the plugin to
   three files under `plugins/yellow-core/`. Update the dashboard loop in
   `lib/setup-all-dashboard.sh`, classification and example in
   `references/setup-all/classification.md`, and delegation list and command
   map in `commands/setup/all.md`. Review the [setup fixture
   fingerprints](scripts/eval/setup-all/README.md#updating-the-setup-fixture)
   after changing these files. Add a Step 1.5 probe entry only if the
   plugin's classification references an `mcp__plugin_*` tool name; a Step 1.6
   credential-status entry only if the plugin's hooks emit credential status
   (listed between the `# setup-all-credential-status-plugins:start/end` markers
   in
   `plugins/yellow-core/references/setup-all/credential-status-and-version-drift.md`,
   not in `all.md`). Update the "N plugins" counts in `CLAUDE.md`, `README.md`,
   `CONTRIBUTING.md`, and `AGENTS.md` — `validate-setup-all.js` and
   `validate-doc-counts.js` fail otherwise.
6. Add a README with install command, prerequisites, and component tables, and
   add the plugin's row to the root `README.md` "Plugins" table (and its MCP
   table, if it ships an MCP server). `validate-doc-counts.js` only checks the
   counts, not that the plugin is listed.
7. Run `pnpm changeset` and commit the `.changeset/*.md` file — CI blocks any PR
   touching `plugins/*/` without one (see [Versioning](#versioning)).
8. Validate: `pnpm validate:schemas` and `pnpm validate:versions` (the generated
   manifests and marketplace entry must pass the version-consistency gate too),
   then refresh and commit the manifest snapshot, which `validate:schemas` does
   not run but the blocking `integration-tests` CI job does. The test snapshots
   the plugin inventory and every generated manifest's raw bytes, so a new
   plugin always changes it:
   `pnpm vitest run tests/integration/generate-manifests-characterization.test.ts -u`.
   Commit the updated snapshot alongside the new plugin.

See `docs/plugin-validation-guide.md` for detailed validation rules.

### Plugin Conventions

- Every skill, agent and command `description:` must be single-line (no YAML
  folded scalars; RULE 15d warns)
- Adding description text raises a plugin's character budget: run
  `pnpm update:description-baseline` and commit
  `scripts/description-budget-baseline.json` (RULE 23)
- SKILL.md frontmatter uses `user-invocable` (with c — the older `user-invokable`
  spelling is ignored by Claude Code and rejected by RULE 20)
- Agent `.md` files should focus on project-specific rules, not generic LLM
  knowledge
- Commands must list all tools used in `allowed-tools`
- Commands use `$ARGUMENTS` placeholder, never hardcoded values, and only in
  prose: Claude Code pastes it unescaped, so `validate:arg-substitution` refuses
  it in every fenced block that is not tagged as data, such as `text`
- All files must use LF line endings

## Testing Requirements

### Running Tests

```bash
# Run unit tests
pnpm test:unit

# Run integration tests
pnpm test:integration

# Run schema validation
pnpm validate:schemas

# Run full release gate
pnpm release:check
```

### Test Standards

- Write tests before or alongside implementation
- Test both happy paths and error cases
- Use descriptive test names that explain intent
- Shell scripts: use [Bats](https://github.com/bats-core/bats-core) for testing

## Eval Gate

A change to how Claude behaves ships only when the eval set shows no quality
loss. The corpus and its commands are in
[`scripts/eval/corpus/README.md`](scripts/eval/corpus/README.md).

**Gated:** edits to command, agent or skill prompts; the review pipeline
(reviewer agents, `review-gate` workflow, `REVIEW.md`, risk policy); model or
effort pins; orchestration (fan-out, workflows, background agents). **Exempt:**
validators, CI, description-budget trims, headless budget caps, docs, tests.
Description rewrites are gated by the triggering suite (CLAUDE-315), not this
corpus. Run every area the change can reach: review, resolve, plan, or the
`model-swap` fixture for a model swap. The plan area is reached only by edits to
`/flow:plan`, its references, or the research agents it starts; other changes
skip it.

**Method** (from CLAUDE-216). Before editing:

1. Run the area twice on the unchanged base (two identical builds), `R`
   repetitions per case each. `R` is 3, and 2 for the review area, whose rows
   each run a full multi-agent review. The noise floor is the gap between the
   two pass rates, in percentage points. Over 10 points, double `R` and measure
   again before going on. Earlier runs count as baselines when the corpus and
   every file the area loads are unchanged since (for review, the weekly runs).
2. Register the bar in the PR description, before the diff: the area, `R`, both
   baseline pass rates and the noise floor.

**Saturated areas.** When the area's latest archived baseline passed at least
95% of its rows, skip the new baselines and the full repetitions: reuse that
baseline, run the candidate once (`reps` 1), then rerun only the cases that
failed, twice more each. A case that fails 2 of its 3 runs is a regression, and
the change passes with none. The plan area is saturated today (18/18), so a
gated planning run costs one pass plus reruns instead of nine passes. The
candidate must use the archived baseline's `EVAL_ALLOW_BASH` setting; a change
that cannot (an outside contributor's PR runs without Bash) takes fresh
baselines.

The change passes when its own run (same `R`) has a pass rate no lower than the
baseline mean minus the larger of the noise floor and **5 points**, and no case
that passed in every baseline repetition fails in every candidate repetition.
The review area also keeps its own rule (`grade --baseline`): control false
positives must not rise. A change that claims a cost saving must show the cost
drop outside the baseline-to-baseline spread.

No primary source defines a non-inferiority margin for agent evals, so 5 points
is ours. At 18 cases and 3 repetitions, one case failing every repetition costs
5.6 points, so the margin forgives scattered flakes but not a whole case. The
every-repetition rule above catches that case even when gains elsewhere hide it
in the rate.

**Where it runs.** CI runs only the free part, the `eval-offline` job: the
graders' unit tests, replay of recorded outputs, and `eval.py check`, which
proves each case's regexes fail on the incident and pass on its real fix. Paid
runs are manual and local, never from CI, with each run capped by
`EVAL_MAX_BUDGET_USD` (5 USD, 15 for planning; API-equivalent, counted on a
subscription too). One full pass per area costs the amounts recorded in the
corpus README; check them against your plan's usage before starting.

**Results.** The PR description carries the registered bar and the before/after
table. Raw outputs (`<work>/out/`, `matrix.tsv`, the `grade` output) stay
outside the repository, archived by date and area (`eval/runs/<date>-<area>/`).
Baselines and weekly runs add a row to the corpus README or a
`results-<date>.md` beside their harness.

## Pull Request Process

### Before Submitting

- [ ] All tests pass: `pnpm test:unit`
- [ ] Code lints successfully: `pnpm lint`
- [ ] Types check: `pnpm typecheck`
- [ ] Plugin validation passes: `pnpm validate:plugins`
- [ ] Documentation updated (README + CLAUDE.md)
- [ ] Commit messages use conventional format (`feat:`, `fix:`, `docs:`, etc.)
- [ ] Changeset file created if plugin files changed: `pnpm changeset` (see
      [Versioning](#versioning))
- [ ] Solution doc written, updated, or skip criteria documented in PR
      description (see [Solution Docs](#solution-docs))

### PR Review Process

1. Automated checks must pass (CI/CD)
2. At least one maintainer review required
3. All review comments addressed
4. Documentation reviewed for completeness

## Versioning

Yellow-plugins uses [Changesets](https://github.com/changesets/changesets) to
manage plugin versions. **CI will block any PR that modifies plugin files
without a `.changeset/*.md` file.** This ensures every change surfaces to users
via the auto-update mechanism.

### When to create a changeset

Required when your PR modifies **any** file under `plugins/` — including
commands, agents, skills, hooks, CLAUDE.md, README.md, and configuration files.
Documentation changes inside a plugin directory are user-visible and should be
versioned.

Not required for:

- Changes only to `packages/` (internal TypeScript tooling)
- Changes only to `scripts/`, `.github/`, or root-level `docs/`

### How to create a changeset

```bash
pnpm changeset
```

The CLI will prompt you to:

1. Select which plugin packages changed (e.g. `yellow-core`, `yellow-review`)
2. Choose the bump type:
   - `patch` — bug fix, behavior correction, documentation update inside a
     plugin
   - `minor` — new command, new skill, new agent, or any additive change
   - `major` — breaking change to a command's interface, or removal of a command

This writes a `.changeset/<auto-slug>.md` file. Commit it alongside your
changes.

Also update the PR checklist item:

- [ ] Changeset file created: `pnpm changeset`

### What happens on merge

1. The `version-packages.yml` workflow runs on push to `main`.
2. If changeset files are pending: a **"chore: version packages" PR** is opened
   (or updated) that bumps `package.json`, `plugin.json`, and `marketplace.json`
   for each changed plugin, and writes `CHANGELOG.md` entries.
3. When that PR merges, git tags are created (e.g. `yellow-core@1.1.1` and a
   root catalog tag `v1.1.2`) and a GitHub Release is published.

### Reviewing the "Version Packages" PR

The PR is created by the Changesets bot. Before merging, verify:

- Bump types are correct (patch/minor/major) for each plugin.
- `CHANGELOG.md` entries are coherent.
- `plugin.json` and `marketplace.json` versions match `package.json`.

The PR can be held open to batch multiple features before releasing.

**Note on CI coverage:** Without the `RELEASE_PR_TOKEN` secret, the Version
Packages PR is opened by `github-actions[bot]` with `GITHUB_TOKEN`. The repo's
Actions policy requires approval for all external contributors, and the bot
counts as one, so every `pull_request` run on the PR — including the required
`CI Status Summary` — waits at "action_required" until a maintainer clicks
**Approve and run workflows** (or runs
`gh api -X POST repos/<owner>/<repo>/actions/runs/<id>/approve`). The PR stays
blocked, and cannot be merged, until then.

To remove that step, add a `RELEASE_PR_TOKEN` repo secret: a fine-grained PAT
owned by a **member of the KingInYellows organization with write access to this
repository** (an outside collaborator is still subject to the approval policy,
and a PAT cannot exceed its owner's role), with resource owner KingInYellows,
this repository only, and **Contents**, **Pull requests** and **Workflows** set
to read/write (Workflows because the release branch is rebuilt from `main`,
which can carry `.github/workflows/` edits such as Dependabot pin bumps). See
`docs/security.md` for rotation and revocation. `version-packages.yml` then
opens the PR under that identity and CI starts on its own. The token applies
only to newly opened Version PRs: Changesets updates an already-open
`changeset-release/main` PR in place, so a bot-authored one stays subject to
approval — approve it once, or close it and delete its branch so the next push
to `main` reopens it under the token. Either way, the PR content is
machine-generated (version bumps and CHANGELOG entries only), so manual review
of the three bullet points above is still the primary gate before merging.

### Emergency manual release

Use this only when the bot cannot open the Version Packages PR. It produces the
same commit by hand, and still releases through a reviewed PR — nothing is
pushed straight to `main`. This procedure always mirrors the bot's own
`catalog-version.js patch` bump; a deliberate out-of-band `minor`/`major`
catalog bump is a separate, standalone decision documented in
`docs/operations/versioning.md` "Catalog Version Rules", not part of this
recovery path.

> **Note**: Tags do **not** trigger the workflow. `version-packages.yml`
> triggers on push to `main` or manual `workflow_dispatch`. Do not create or
> push tags by hand: when the merge lands, the workflow sees no pending
> changesets and checks whether `v<catalog-version>` exists. If it already
> exists, the run logs "nothing to do" and publishes no GitHub Release.
>
> **Before merging**: this branch is a point-in-time snapshot, not a
> self-updating PR like the bot's. If `main` gains another PR's changeset while
> this branch is out for review, a rebase is not enough: the new `.changeset`
> file comes along unconsumed, `pnpm validate:versions` does not catch it, and
> the merge makes `version-packages.yml` open another Version Packages PR
> instead of publishing. Discard this branch and redo the one-time
> `pnpm version-packages` cut on a fresh branch from the updated `main` (do not
> re-run it on this branch — that bumps the catalog twice).

```bash
# Run /stack:status first; continue only on READY_GRAPHITE or READY_GITHUB —
# every other state stops here (AGENTS.md "Workflow Conventions"). Do not
# pick a provider-specific submit command without resolving this first.
# On a new branch created with the enabled stacked-PR provider:
pnpm version-packages         # same command the bot runs: apply changesets,
                              # sync manifests, catalog-version.js patch,
                              # refresh the manifest snapshot
pnpm install                  # pick up lockfile changes, if any
# Run pnpm version-packages exactly once: catalog-version.js patch bumps on
# every run. Then submit through the enabled provider:
#   READY_GRAPHITE: commit, then gt submit --no-interactive.
#   READY_GITHUB: leave the changes uncommitted and run /github-stack:submit;
#   it stages and commits them itself, and exits if the tree is already clean.
# Before merging, run Sections 1-4 of docs/operations/release-checklist.md
# against this branch (they verify this bump; they do not re-run it).
# Get the PR reviewed and merge it to main.

# The merge's push to main runs version-packages.yml. With no pending
# changesets and no v<catalog-version> tag, it runs scripts/ci/release-tags.sh
# (per-plugin tags + catalog tag) and build-and-release (GitHub Release).
# --limit 1 right after merging can return the previous run or a still-
# queued one, so gh release view can fail before publication finishes.
# Capture the run for the merge commit and wait for it instead. GitHub can
# take a few seconds to create the run, so poll until one exists rather than
# handing gh run watch an empty run_id.
# Take the SHA from the PR itself, not origin/main: another PR may already
# have landed on main after the release merge.
merge_sha=$(gh pr view <emergency-pr-number> --json mergeCommit -q .mergeCommit.oid)
run_id=""
for _ in $(seq 1 15); do
  run_id=$(gh run list --workflow=version-packages.yml --commit "$merge_sha" \
    --json databaseId -q '.[0].databaseId')
  [ -n "$run_id" ] && break
  sleep 10
done
if [ -z "$run_id" ]; then
  echo "No version-packages.yml run found for $merge_sha; check the Actions tab." >&2
elif gh run watch "$run_id" --exit-status &&
  gh release view "v$(git show "$merge_sha:package.json" |
    node -p "JSON.parse(require('fs').readFileSync(0, 'utf8')).version")" >/dev/null; then
  echo "Release published. Nothing to recover."
else
  echo "Run failed or published no Release: recover with the guarded" >&2
  echo "procedure in docs/operations/release-checklist.md 5.2." >&2
fi
```

Do not dispatch `force_publish=true` after a successful run, and do not copy it
bare: release-checklist 5.2 pins the dispatch to the release merge and verifies
the run it started.

`force_publish=true` skips phase detection and runs `release-tags.sh` in
recovery mode: it tolerates a catalog tag that already exists, and
`changeset git-tag` skips per-plugin tags that exist, so it is safe after a
_partial_ run (tags created, Release missing or failed).

> **Danger**: `force_publish=true` unconditionally sets `should_publish=true` —
> it does **not** check whether a Release already exists for the current
> `v<catalog-version>` before running `build-and-release`. If a Release for that
> version already published successfully and `main` has since moved (e.g. an
> unrelated docs PR merged, with no version bump), re-running
> `force_publish=true` still builds from the _current_ `main` HEAD and
> re-publishes the GitHub Release under the _same, already-existing_ tag —
> overwriting a working release with artifacts from a commit the tag was never
> meant to point to. Before running it, confirm with
> `gh release view "v$(node -p "require('./package.json').version")"` that no
> release exists yet (404/not-found) or that you specifically intend to replace
> it, and confirm `package.json`'s catalog version is the one you mean to
> (re)publish, not a stale value left over from an unrelated merge.

### Note on auto-updates

Third-party marketplaces auto-update only when auto-update is on for the
marketplace; the check runs after a session's first message and can take up to
ten minutes. The old bug where they never did (GitHub issue #26744) was reported
fixed in Claude Code 2.1.72 and the issue is closed. Users who don't see a new
version can refresh the catalog with `/plugin marketplace update
yellow-plugins`, update the plugin with `claude plugin update
<name>@yellow-plugins`, then run `/reload-plugins`; a running session keeps its
loaded version until then.

### Manual cache refresh for non-interactive sessions

`/plugin marketplace update` requires the Claude Code TUI and is not
available over Remote Control / non-interactive sessions. If you need to
refresh the locally-cached plugin content without a TUI (e.g., a
background agent verifying a freshly-merged `chore: version packages`
release), rsync the marketplace clone over the cache:

```bash
set -euo pipefail

command -v rsync >/dev/null 2>&1 || {
  printf '[cache-refresh] Error: rsync required\n' >&2
  exit 1
}
command -v jq >/dev/null 2>&1 || {
  printf '[cache-refresh] Error: jq required\n' >&2
  exit 1
}

MARKETPLACE=~/.claude/plugins/marketplaces/yellow-plugins/plugins
CACHE=~/.claude/plugins/cache/yellow-plugins
[ -d "$MARKETPLACE" ] || {
  printf '[cache-refresh] Error: MARKETPLACE not found: %s\n' "$MARKETPLACE" >&2
  exit 1
}

for plugin_dir in "$MARKETPLACE"/*/; do
  # Skip non-plugin dirs (e.g., `.DS_Store`, partial clones) before any
  # jq invocation — `set -euo pipefail` would otherwise abort the loop on
  # the first non-plugin directory.
  [ -f "$plugin_dir/.claude-plugin/plugin.json" ] || continue
  plugin=$(basename "$plugin_dir")
  # Allowlist plugin name (kebab-case [a-z0-9-]) so a directory named
  # `..` or `foo$(rm)` cannot reach path construction below.
  case "$plugin" in
    *[!a-z0-9-]* | '' | -* | *-)
      printf '[cache-refresh] Skipping unsafe plugin name: %s\n' "$plugin" >&2
      continue
      ;;
  esac
  mp_ver=$(jq -r '.version // ""' "$plugin_dir/.claude-plugin/plugin.json")
  # Allowlist version: reject empty, traversal sequences, hidden-file
  # leading dot, or hyphen-prefixed values that rsync/cp could read as flags.
  case "$mp_ver" in
    '' | */* | *..* | .* | -*)
      printf '[cache-refresh] Skipping invalid version %s for %s\n' "$mp_ver" "$plugin" >&2
      continue
      ;;
  esac
  target="$CACHE/$plugin/$mp_ver"
  if [ ! -d "$target" ]; then
    # No version dir yet for this plugin (brand-new install or post
    # `chore: version packages` bump). Seed from the highest existing
    # semver dir's structure — `sort -V` handles 1.10 > 1.9 correctly,
    # which `ls | tail -1` would not. The trailing `|| true` is required
    # under `set -euo pipefail`: when no version dirs exist yet, `ls`
    # exits non-zero, `pipefail` propagates that through the pipeline,
    # and `set -e` would abort the entire script. With `|| true`,
    # `existing` becomes empty and the `[ -n "$existing" ]` guard below
    # skips the seed-copy as intended.
    existing=$(ls -d "$CACHE/$plugin"/*/ 2>/dev/null | sort -V | tail -1) || true
    if [ -n "$existing" ]; then
      cp -r -- "$existing" "$target" || {
        printf '[cache-refresh] Error: failed to seed %s from %s\n' "$target" "$existing" >&2
        continue
      }
    fi
  fi
  [ -d "$target" ] && rsync -a --delete -- "$plugin_dir/" "$target/"
done
```

After the rsync, run `/reload-plugins` in your session so the runtime
re-reads the registry.

The rsync uses `--delete`, which removes any cache-only files not present
in the marketplace clone. The seed-copy fallback only fires when no prior
version directory exists under `$CACHE/$plugin/` (brand-new install or
wiped cache); when no prior version is available to seed from, the loop
skips that plugin and an interactive `/plugin marketplace update` is
still required to initialize the versioned directory. The shortcut
covers the common case where a prior version directory already exists
(from a previous install or seed copy) but its contents are stale after
a version bump.

## Solution Docs

`docs/solutions/` captures recurring engineering learnings — bugs that took
investigation, integration gotchas, workflow patterns — so the next time the
same problem appears, the fix is already documented. `MEMORY.md` indexes
those docs from a project-local auto-memory at
`~/.claude/projects/<slug>/memory/MEMORY.md`.

### Default pattern: in-PR co-shipped

When a PR resolves a learning worth keeping, write the solution doc **in the
same PR as the fix**. Both land atomically, the doc preserves a causal link
to the code change, and MEMORY.md never points at a doc that does not exist
on `main`. Run while on the feature branch with an open draft PR:

```bash
/flow:compound --in-pr
```

The `knowledge-compounder` agent reads your PR body and commit subjects
(via `gh pr view`), drafts both the solution doc and the one-line MEMORY.md
index entry, runs Related Docs Finder against the existing corpus to detect
updates to existing topics, and gates on AskUserQuestion before writing.
Commit the resulting files to the same PR through the enabled stacked-PR
provider.

### When a doc is required

Write a solution doc when the PR resolves something that would waste future
time if forgotten:

- A non-obvious bug fix where the root cause was hard to find or the
  diagnosis path was indirect.
- A workflow gotcha that bit you and is likely to bite the next person
  (CRLF + WSL2, merge-queue + force-push, etc.).
- An integration failure mode for a third-party tool or MCP server where
  the surface error did not match the actual cause.
- A reusable pattern extracted from a one-off fix that should become
  policy.

### Skip criteria

Skip the doc when none of the above apply:

- Trivial fixes (typos, whitespace, formatting).
- Behavior already covered by an existing doc in `docs/solutions/`.
- Subjective preference changes (rename, style adjustment) with no
  underlying failure mode.
- Version bumps, dependency updates, dependency lock-file refreshes.

When you skip, note the reason in the PR description under a `## Notes`
section so reviewers can sanity-check the call (e.g.,
`No solution doc — typo fix in error message`).

### Exception path: post-PR dedicated doc PR

When a learning is too large to amend into the feature PR (e.g., a multi-
file post-mortem that would dwarf the original fix), file a follow-up
`docs(solutions): <topic>` PR within the same week. Link it back to the
original PR in the description so the causal chain is preserved. Mark the
feature PR's `## Notes` section: `Solution doc tracked separately in
<follow-up PR URL>`.

### CI behavior

Two checks run on every PR that touches `docs/solutions/`:

- **`validate-solutions` (blocking).** Runs inside `validate:schemas`. Fails on
  exact-slug collisions (`ERROR-SOL-001`) when a NEW doc reuses an existing slug
  from any category, and on missing or invalid required frontmatter
  (`ERROR-SOL-002`). The optional `retire_when` field must be a non-empty
  single-line string when present (`ERROR-SOL-002` otherwise). The body's
  citations must be grounded (`ERROR-SOL-003`): a backticked repo path, a commit
  SHA presented as a commit ("fixed in commit `<sha>`", "landed in `<sha>`"), or
  a relative link that exists nowhere fails, and so does a leftover `{{...}}`
  placeholder. Deleted or renamed paths, links to archived docs, and hex that is
  not presented as a commit only warn. On a modified doc, citations already in
  the base version only warn. When the fix being documented removed what a line
  cites, add `(historical)` to that line. Run one doc with
  `node scripts/validate-solutions.js --doc <path>`. Diff-scoped — only
  new/modified files in the current PR's diff are checked. Pre-existing
  non-conforming docs are not retroactively gated; they only trip the validator
  when modified.
- **`validate-solutions-advisory` (non-blocking).** Emits a
  `::warning::` annotation when a PR closes a P0/P1-labeled issue but
  contains no `docs/solutions/` change. This is a nudge, never a block —
  reviewers can override at their judgment.

The advisory job has known blind spots: it uses GitHub's
`closingIssuesReferences` GraphQL field, which only surfaces issues linked
via PR-body keywords (`closes`, `fixes`, `resolves`) in the same repo.
Cross-repo closures (`closes other-repo#123`) and commit-message-only
closing keywords do not trigger the warning. Author judgment fills the gap.

### How `--in-pr` mode differs from the standard flow

Without `--in-pr`, `/flow:compound` extracts the solution from the
**live conversation context** (the in-session transcript). That mode runs
the full 6-subagent extraction pipeline and is best when the learning was
just figured out and the PR body has not yet been written.


With `--in-pr`, the agent skips the 6-subagent pipeline and uses the PR

body + commit subjects directly as the canonical source. Use `--in-pr`
once the PR description is in good shape; use the bare command earlier,
while the analysis is still in your head.

Both modes route to the same M3 AskUserQuestion gate, which shows the
solution doc draft and the MEMORY.md entry side-by-side before any write.

## Coding Standards

### TypeScript

- Follow the strict TypeScript configuration in `tsconfig.json` (extends
  `tsconfig.base.json` where the strict compiler options are defined)
- Use explicit types (avoid `any`)
- Prefer interfaces over type aliases for objects

### Shell Scripts

- Use `set -euo pipefail` at the top
- Always quote variables: `"$VAR"` not `$VAR`
- Validate user input before use in paths
- Reject path traversal: `..`, `/`, `~` in names
- Use `jq` for JSON construction, never string interpolation

#### Bash and zsh

Claude Code's Bash tool runs fenced shell blocks in command, skill and agent
markdown under the user's login shell — often zsh — and replays the user's
shell options and aliases (commonly `noclobber`, `extendedglob`, `rcquotes`).
`.sh` files with a bash shebang still run under bash. The contract, enforced by
`pnpm validate:shell-compat` and `pnpm check:shell-parse`:

| Tier | Code | Rule |
|---|---|---|
| 1 | Inline fenced blocks | Run as written in bash and zsh (the list below). |
| 2 | Blocks that need bash-only code | Run in a bash child that reads the script from fd 3 (see below). |
| 3 | Bash-only libraries (`tier3Libraries`) | Sourced from markdown only inside a Tier 2 wrapper. |
| 4 | Dual-shell libraries (`tier4Libraries`) | Sourced directly; linted like inline blocks and tested under both shells by `pnpm test:shell-compat` (add a driver in `tests/shell-compat/drivers/`). |

Inline blocks:

- Write `>|` wherever a redirect overwrites a file that may exist (anything
  from `mktemp`, `touch`, or an earlier run). zsh's `noclobber` refuses `>`
  and skips the command; `: > file` truncation fails the same way.
- End every `mktemp` template in its X's (`/tmp/name-XXXXXX`, no `.txt`). BSD
  `mktemp` fills only trailing X's, so on macOS a suffixed template creates that
  literal name and the next run fails. For a fixed file name, use `mktemp -d`
  and name the file inside it. Lint rule SHC-011 checks this in all plugin
  markdown, prose included, and `.sh` files.
- Never name a variable `status`, `path`, `argv`, `pipestatus`, `fpath`,
  `cdpath` or `manpath`: in zsh `status` is read-only and `path` is tied to
  `$PATH`, so `path=x` or `for path in …` breaks every later command.
- No `mapfile`/`readarray`, `read -a`/`-p`, `${!var}`/`${!arr[@]}`,
  `${v,,}`/`${v^}`, `local -n`, `BASH_REMATCH`, `BASH_SOURCE`,
  `BASH_VERSINFO`, `PIPESTATUS`, `trap … RETURN`, or multi-digit fds
  (`exec 200>f`). Use `while IFS= read -r -d '' f; do a+=("$f"); done`,
  `case`, awk, or a Tier 2 wrapper.
- Iterate arrays with `"${arr[@]}"`; never index them (`${arr[0]}` is the
  first element in bash and empty in zsh).
- `printf`, not `echo -e` or `echo` with backslashes; `[ "$a" = "$b" ]`, not
  `==` inside single brackets; no `'a''b'` adjacent quoting.
- Quote every expansion: zsh does not word-split unquoted `$var`.
- Users' aliases (`ls=eza`, `ps=procs`, `du=dust`, `df=duf`) apply to these
  blocks, so never run a bare `ls`, `ps`, `du`, `df` or `top`. Lint rule
  SHC-010 flags those commands in command position, including a display-only
  call, one behind environment assignments or redirects (`LC_ALL=C ls`,
  `2>/dev/null ls`), a quoted or escaped word (`\ls`, `'ls'`: a snapshotted
  shell function still runs), one right after `sudo` (`alias sudo='sudo '`
  alias-expands it; write `sudo -- ls`), and a `$(…)` in an unquoted heredoc
  body. Wrappers that exec the binary (`timeout`, `env`, `nice`, `xargs`,
  `find -exec`) pass: no alias or function applies after them. Fix the rest
  one of three ways:
  - List files by mtime through `find`, which hands the matches to the real
    `ls` and also avoids zsh's `nomatch` error on an unmatched glob:
    `command find -H plans -maxdepth 1 \( -type f -o -type l \) -name '*.md' ! -name '.*' -exec ls -t {} + 2>/dev/null | head -5`
  - Test whether a glob matches with the same `find`:
    `[ -z "$(command find -H plans -maxdepth 1 \( -type f -o -type l \) -name '*.md' ! -name '.*' 2>/dev/null | head -1)" ]`
  - Prefix any other parsed call with `command` (`command ps -p "$PID" -o comm=`).
    Not `\ls`: only `command` also bypasses shell functions, and it works the
    same in bash and zsh and is POSIX on remote runners.
  Where flags matter for `cat`, `grep` or `find`, write `command` too; SHC-010
  covers only the commands in `aliasGuardedCommands`
  (`scripts/shell-compat-config.json`).

Tier 2 wrapper — use a distinctive tag, never `EOF`:

```bash
bash /dev/fd/3 3<<'__YELLOW_EXAMPLE_BASH__'
. "${CLAUDE_PLUGIN_ROOT}/lib/bash-only.sh"
bash_only_function "/literal/value"
__YELLOW_EXAMPLE_BASH__
```

bash reads the script from file descriptor 3, so the caller's stdin stays
free and the exit status passes through. Lint rule SHC-009 rejects the two
look-alikes: `bash <<'TAG'` feeds the script on stdin, so any command in the
body that reads stdin (`gt`, `gh`, a `node` CLI, `claude -p`, a bare `cat`)
silently swallows the rest of it; and `bash -c "$(cat <<'TAG' …)"` is refused
as unverifiable by the stacked-PR providers' git-push PreToolUse hook. `bash`
must be the command itself (no `sudo`/`ssh`/`env` prefix); only `--norc`,
`--noprofile`, `-e`/`-u`/`-x` and `-o pipefail` may precede `/dev/fd/N`, and
only quoted operands (`'value'`, `"$var"`) may follow it — pass untrusted
values that way, never inside the body. The tag must be quoted
(`3<<'TAG'`): an unquoted tag expands the body in the caller's shell, and
SHC-009 rejects it. Redirects after the heredoc operator
run in the caller's shell and are linted like inline code. To call one
function from prose, pass values as single-quoted arguments (reject values
that contain a single quote): `bash -c '. "$1" && fn "$2"' _ "$lib" '<value>'`.

Tier 4 libraries may start functions with
`if [ -n "${ZSH_VERSION:-}" ]; then emulate -L sh; fi` (never the `&&` form,
which trips `set -e` under bash), but never use `emulate` in inline blocks:
it turns `noclobber` off and hides the failure.

Without zsh installed, `pnpm check:shell-parse` and `pnpm test:shell-compat`
print SKIP and exit 0 locally. A SKIP verifies nothing: set
`SHELL_COMPAT_REQUIRE_ZSH=1` to make a missing zsh fail, as it does in CI
(any `CI` value other than empty, `false` or `0`). The parse check also runs
`bash -n` on every Tier 2 wrapper body, which zsh sees only as heredoc data.

### Naming Conventions

- Files: `kebab-case.ts` / `kebab-case.md`
- Classes: `PascalCase`
- Functions/methods: `camelCase`
- Constants: `UPPER_SNAKE_CASE`
- Plugin names: `kebab-case`

## Split Validation Architecture

The repo deliberately runs **two parallel validation stacks** that do not
share code:

1. **`scripts/*.js`** — hand-rolled Node validators (`validate-plugin.js`,
   `validate-marketplace.js`, `validate-agent-authoring.js`,
   `validate-setup-all.js`). These enforce rules that JSON Schema cannot
   express: filesystem path existence, directory layout, `.md` presence,
   hook-script sanity, the `hooks/hooks.json` presence check, the
   userConfig shape allowlist.
   `validate-plugin.js` does **not** AJV-load `schemas/plugin.schema.json`.
   Since PR-A it is a thin orchestrator: per-rule checks live in
   `scripts/lib/plugin-rules.js`, path/hook helpers in
   `scripts/lib/plugin-paths.js`, console output in `scripts/lib/logging.js`,
   and the shared `marketplace.json` reader in
   `scripts/lib/marketplace-reader.js`.
2. **`packages/`** — the AJV-based TypeScript validator library
   (`packages/domain`, `packages/infrastructure`, `packages/cli`). It owns
   the JSON Schema validation path and the canonical error-code registry,
   `packages/domain/src/validation/errorCatalog.ts`.

The two stacks are intentionally separate — `scripts/` exists because the
filesystem/authoring rules predate (and outgrew) the schema. But the
**error-code registry must not be re-implemented.** `pnpm
validate:error-codes` (also run inside `pnpm validate:schemas`) fails CI if
any `scripts/` file contains a literal `ERROR-<CATEGORY>-<NNN>` string that the
catalog already defines. `packages/domain` is ESM-only, so the CommonJS
scripts cannot `require()` its TypeScript catalog; codes kept as plain JSON
(`packages/domain/src/validation/error-codes.json`) can be read directly.

There is intentionally **no migration of `scripts/` into `packages/`** —
the two have different jobs, no shared consumer, and no concrete trigger
for unification (YAGNI).

## Local vs Remote Validator Divergence

Yellow-plugins checks manifests in two passes: locally, `pnpm validate:plugins`
checks plugin-specific rules in `scripts/validate-plugin.js` (path existence,
hook script sanity, userConfig allowlist, `hooks/hooks.json` presence
check), and
the CI `validate-schemas (plugins)` job also runs AJV against
`schemas/plugin.schema.json` (`pnpm validate:schemas` does not run that AJV
step). **Neither passing guarantees the plugin will install successfully
via `claude doctor`.** Claude Code's remote validator can reject keys our
local schemas permit — recent examples:

| Field | Status | Symptom on `claude doctor` |
|---|---|---|
| `userConfig.<key>.pattern` | rejected | `Unrecognized key: "pattern"` (PR #409 → reverted 2026-05-08) |
| `plugin.changelog` | rejected | unknown root key |
| `repository: {type, url}` (npm-style) | rejected | invalid type, expects string |
| `userConfig.<key>` missing `type` or `title` | rejected | required fields per official schema |

**Always test schema-affecting changes on a fresh install before merging:**

1. Run `claude plugin validate` (official local CLI) — catches more than AJV.
2. Optional: bundle plugin to a zip + serve via HTTPS, then test load in a
   disposable session via `claude --plugin-url <https-artifact-url>`. This
   exercises the client-side load path (still not the marketplace remote
   validator, but closest available).
3. Most reliable: check out the PR branch on a clean machine, install the
   marketplace, and run `claude doctor` to confirm zero plugin errors.

The canonical official schema reference is
`https://json.schemastore.org/claude-code-plugin-manifest.json`. All plugins
in this marketplace declare it via `"$schema": "..."` in `plugin.json` for
editor autocomplete and inline validation.

## Skill Description Budget

Plugin skill descriptions are subject to Claude Code's session-level
[skill listing budget](https://code.claude.com/docs/en/skills) (default 1%
of context, 8,000-char fallback). Each individual skill's combined
`description` + `when_to_use` is officially capped at **1,536 characters**;
yellow-plugins skill descriptions are all well under that limit. None of
the yellow-plugins SKILL.md files currently use `when_to_use:`; the
guidance below covers `description:` only.

Separately, RULE 23 keeps a per-plugin character total for command, agent and
skill descriptions (`description` plus `when_to_use`) in
`scripts/description-budget-baseline.json`. It is a growth ratchet, not a
trimming target: a plugin over its number fails until the baseline is raised
in the same PR. AGENTS.md "Command, Agent, And Skill Authoring" has the
procedure and the counted set.

**Trim for selection clarity, not for budget.** Two principles, both
load-bearing:

- **Do not cut content that aids selection accuracy.** The WHAT clause, the
  "Use when…" trigger, the clause that distinguishes a skill from its
  closest neighbor, and any scope boundary that prevents misfire all earn
  their characters. Removing them to fit a budget target will hurt
  auto-invocation.
- **Do cut content that does not contribute to selection.** Enumerated
  trigger phrase lists ("phrases like 'X', 'Y', 'Z'"), body-content
  repetition (methodology names, algorithm steps, scoring rubrics that
  belong in the skill body), and capability listings the model can
  extrapolate from a precise WHAT clause are all dead weight at listing
  time. They consume budget without contributing to selection.

The two are compatible: you can have short descriptions AND accurate
selection by keeping the differentiating clause and cutting the noise.
The only hard per-skill limit is the official cap of **1,536 characters**,
and all yellow-plugins descriptions sit well under it; RULE 23 above limits
growth per plugin, not length per skill. The community
threshold cited in
[anthropics/claude-code#44780](https://github.com/anthropics/claude-code/issues/44780)
(observed 2026-05-09; behavior reported by users, not documented in the
official schema) is that
trailing content past ~250 chars may be deprioritized at auto-invocation
time. The implication is positional, not a budget to cut toward: keep
the differentiating clause and "Use when..." trigger inside the first
~200 chars regardless of total description length.

The positional ~250-char threshold above matters less for
`user-invocable: false` skills, which are hidden from the `/` menu and mostly
reached by agents that preload them via `skills:` frontmatter. Their
descriptions still count toward RULE 23: only
`disable-model-invocation: true` removes a description from the model's
listing, and it also stops Claude from running the entry point by name
(RULE 25 in `AGENTS.md` says what to check before setting it). Trim them only when the
description has obvious documentation-style bloat (capability
enumerations, methodology names, body-content repetition that the
reader can recover from the skill body) — as the audit did for
`agent-native-audit` and `council-patterns` in PR #507. Do not trim
for budget pressure alone.

For downstream installs hitting the budget, see [`claude doctor` says
"descriptions dropped"](README.md#claude-doctor-says-descriptions-dropped)
for the user-side workarounds (`skillListingBudgetFraction`,
`SLASH_COMMAND_TOOL_CHAR_BUDGET`).

When trims need to be rolled back, note that yellow-plugins uses a single
combined changeset per audit PR. Reverting one skill's description
requires a cherry-pick of just that file's diff plus a fresh patch
changeset — not a simple `git revert` of the whole PR.

## Questions?

- Browse each plugin's README for usage
- Check `docs/plugin-validation-guide.md` for validation rules
- Open a discussion or issue on GitHub

---

Thank you for contributing to Yellow Plugins!
