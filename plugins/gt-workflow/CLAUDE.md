# gt-workflow Plugin

Graphite-native workflow skills for stacked PR development.

## MCP Server

- **Graphite** — Bundled stdio server via `gt mcp` (requires gt CLI v1.6.7+)
- Declared in `.mcp.json` at the plugin root (shared by both hosts) —
  `plugin.json`'s `mcpServers` field points at `"./.mcp.json"` rather than
  inlining the server def, so Claude and Codex read one declaration
- Authentication: Inherited from `gt` CLI auth — no separate token required
- Tool prefix: `mcp__plugin_gt-workflow_graphite__`
- Tool names must be discovered empirically via ToolSearch after installation
- If `gt` is not installed or is below v1.6.7, the server silently fails to
  start and graphite MCP tools are simply unavailable — run `/gt-setup` to
  diagnose

## Dependency on yellow-core

`dependencies: ["yellow-core"]` was added to `catalog/plugins/gt-workflow.json`
once the neutral `stacked-pr` operation surface (`/stack:status` /
`/stack:select`, `lib/stack-operation-registry.js`) became load-bearing for this
plugin — per `plans/complete/stacked-pr-provider-abstraction.md`'s "Documented
adjustments" section, this was deliberately deferred until that surface existed
and was validated, unlike `github-workflow`, which declared the dependency from
day one because it is new. Claude Code auto-enables a declared dependency
transitively at the same scope, and `claude plugin enable` fails when the
dependency is not installed — this IS a breaking change for any existing
standalone `gt-workflow` install that does not also have `yellow-core`
installed, tracked as a major version bump.

## Namespace exception

The eight user-invocable skills shipped by gt-workflow (`gt-amend`, `gt-sync`,
`gt-nav`, `gt-stack-plan`, `gt-cleanup`, `gt-setup`, `gt-merge`,
`smart-submit`) are **un-namespaced**: their names do not carry the
`namespace:verb` form that later marketplace conventions adopted for commands
(`/ci:diagnose`, `/review:plan`). This is intentional, not a bug:

1. **Historical:** these names predate the `namespace:verb` convention and
   shipped bare.
2. **Low collision risk:** seven of the eight are `gt-`-prefixed and no other
   marketplace plugin would plausibly register them. `smart-submit` is the
   only generic name; no observed competing plugin ships it.
3. **No re-flagging without a trigger:** future contributors and auditors
   should not propose renaming these skills without a concrete trigger —
   either an actual collision in the marketplace or an incoming plugin that
   would clash. Theoretical collision concerns alone are not sufficient
   justification for the rename churn across user habits, documentation,
   and external references.

If a real collision arises, rename the colliding skill (its directory and its
`name:`) and update the callers that dispatch it. Do not add a command file
that shares a skill's name to bridge the rename: RULE 24 rejects that pair,
and it is the shadowing this plugin removed. The qualified
`/gt-workflow:<name>` form already separates a skill from another plugin's
or a user's entry point of the same name.

## Conventions

- **ALWAYS** use `gt` (Graphite CLI) for branch management, commits, and PR
  submission
- **NEVER** use raw `git push` or `gh pr create` — Graphite manages the stack
- Use conventional commits: `feat:`, `fix:`, `refactor:`, `docs:`, `test:`,
  `chore:`
- Keep commits atomic and focused — one concern per PR in a stack
- **Shell libraries and zsh:** Command and skill blocks run under the user's
  shell, often zsh, and the plugin has no bash-only library, so every block
  must run in both: parse arguments with `set --`/`shift` or a `case` loop
  (no 0-based array indexing), compare versions with awk (not `read -a`),
  and write `>|` over files that may exist. See CONTRIBUTING.md "Bash and
  zsh".

## Key `gt` Commands

| Command                      | Purpose                                 |
| ---------------------------- | --------------------------------------- |
| `gt create <name> -m "msg"`  | Create a new branch (stacks on current) |
| `gt modify -m "msg"`         | Update the current branch's default commit (preferred) |
| `gt modify --commit -m "msg"` | Add an extra commit to the current branch when intentional |
| `gt commit create -m "msg"`  | Add a commit (deprecated, use `gt modify --commit`) |
| `gt commit amend -m "msg"`   | Amend the current branch commit         |
| `gt submit --no-interactive` | Push stack and create/update PRs        |
| `gt sync`                    | Fetch trunk, detect merged branches     |
| `gt stack restack`           | Rebase stack on latest trunk            |
| `gt log` / `gt log short`    | Visualize the stack                     |
| `gt up` / `gt down`          | Navigate up/down the stack              |
| `gt top` / `gt bottom`       | Jump to top/bottom of stack             |
| `gt trunk`                   | Show trunk branch name                  |
| `gt checkout <name>`         | Switch to a branch                      |
| `gt pr`                      | Show PR link for current branch         |
| `gt continue`                | Continue after resolving conflicts      |
| `gt delete <name>`           | Delete branch + Graphite metadata       |
| `gt get <branch>`            | Sync branches from remote to given branch |

## Plugin Skills

Each entry below is a user-invocable skill (`skills/<name>/SKILL.md`,
`user-invocable: true`, with its own `argument-hint` and `allowed-tools`).
There is no `commands/` directory. The plugin used to ship a same-named
wrapper command for each skill; Claude Code 2.1.321 resolved each pair to the
wrapper, for the typed slash form and for the `Skill` tool, so the skill body
was unreachable. RULE 24 in `scripts/validate-agent-authoring.js` now rejects
a same-name command and skill in one plugin. Claude and Codex run the same
skill body.

Type `/gt-workflow:<name>` to choose this plugin explicitly. With a clean
profile on Claude Code 2.1.335, typing either the bare or qualified forms
of `gt-nav` and `gt-setup` in the interactive prompt loaded the corresponding
skill. Typing `/gt-workflow:smart-submit --dry-run` supplied the trailing
`ARGUMENTS: --dry-run` with its body. A loopback model recorded the expanded
request with built-in tools disabled, so no audit or submit ran. A user-level
command can also occupy a bare name such as `smart-submit`. Other plugins pass the same qualified
name to the `Skill` tool. Arguments typed after the name reach the skill
as appended `ARGUMENTS:` text; the bodies read them as context and do not use
a `$ARGUMENTS` placeholder, which Codex would not substitute.

- `/gt-setup` — validate Graphite CLI, configure AI agent settings, generate `.graphite.yml` convention file
- `/smart-submit` — Audit + commit + submit in one flow
- `/gt-amend` — Audit + amend current branch commit + re-submit (quick fix path)
- `/gt-stack-plan` — Decompose a feature into stacked PRs (plan-only, no branch creation)
- `/gt-cleanup` — Scan branches for staleness and divergence, clean up or
  reconcile; optionally offers worktree cleanup via yellow-core
- `/gt-sync` — Sync repo, restack, clean up
- `/gt-nav` — Visualize and navigate the stack
- `/gt-merge` — Merge the current stack's pull requests (trunk-up) via
  `gt merge`, with a `--dry-run` preview and explicit confirmation before
  landing anything. This registers the stacked-pr operation registry's
  `merge` operation for Graphite — see
  `plugins/yellow-core/lib/stack-operation-registry.js`

Three additional skills are internal (`user-invocable: false`; Claude Code
reaches them through cross-references from the eight skills above or the
`Skill` tool directly; Codex reaches all eleven identically):

- `audit-review` — the `quick-code-review`/`quick-security-scan`/
  `quick-error-check` audit prompts, consolidated out of `smart-submit` and
  `gt-amend` so both invoke one shared implementation
- `stack-decomposition-format` / `stack-plan-style` — cross-host copies of
  the two `output-styles/*.md` files (Codex has no `outputStyles` manifest
  field), referenced by `gt-stack-plan`. The decomposition contract itself
  is canonical in yellow-core (see "Stack Decomposition Format" below)

## Submit Paths

- **`/smart-submit`** — Ad-hoc commit+submit for working changes. Runs 1-3
  audit agents (configurable via `audit.agents` in `.graphite.yml`, default 3),
  generates conventional commit, submits via Graphite. Use when committing
  standalone changes outside a plan.
- **`/flow:work`** (yellow-core) — Plan-driven implementation. Delegates to
  `/smart-submit` in its final phase. Use when executing a structured plan from
  `/flow:plan`.

Both paths use `gt submit --no-interactive` for submission. Both read
`.graphite.yml` for repo-level behavior overrides (draft mode, audit agent
count, skip-on-draft, branch prefix, merge-when-ready, restack-before).

## Convention File: `.graphite.yml`

A gt-workflow convention file committed to the repo root. **This is NOT a
Graphite CLI feature** — it is read only by gt-workflow skills.
Generated by `/gt-setup` Phase 3.

### Schema

```yaml
submit:
  draft: false              # Submit PRs as draft (default: false)
  merge_when_ready: false   # Auto-merge when CI passes (default: false)
  restack_before: true      # Restack before every submit (default: true)

audit:
  agents: 3                 # Parallel audit agents, 1-3 (default: 3)
  skip_on_draft: false      # Skip audit when submitting as draft (default: false)

branch:
  prefix: ""                # Prepended to branch names (default: "")
                            # Repo-level; overrides gt user branch-prefix when non-empty

pr_template:
  create: true              # Whether gt-setup creates PR template (default: true)
```

### Consumer Skills

| Key | Read by |
| --- | ------- |
| `submit.draft` | `/smart-submit`, `/gt-amend` |
| `submit.merge_when_ready` | `/smart-submit` |
| `submit.restack_before` | `/smart-submit` |
| `audit.agents` | `/smart-submit`, `/gt-amend` |
| `audit.skip_on_draft` | `/smart-submit`, `/gt-amend` |
| `branch.prefix` | `/smart-submit`, `/gt-stack-plan` |
| `pr_template.create` | `/gt-setup` (Phase 3 only) |

### Parsing

Consumer skills parse `.graphite.yml` using `yq` (kislyuk variant). When `yq`
is absent or the file does not exist, skills fall back to hardcoded defaults.
When `.graphite.yml` exists but `yq` is missing, skills warn to stderr.

Required `yq` variant check:

```bash
yq --help 2>&1 | grep -qi 'jq wrapper\|kislyuk'
```

Always use `yq -r` for raw string output (kislyuk/yq returns quoted strings
without `-r`).

## Hooks

Both hooks run through a shared cross-host Node runtime under
`hooks/scripts/` rather than standalone bash scripts (the original
`check-git-push.sh` / `check-commit-message.sh` were deleted once
`tests/hook-parity.bats` proved byte/semantic-equivalent behavior; the
git-push field path was then corrected on 2026-09-16 — see below):

- `hooks/scripts/lib/policy-check-git-push.js` /
  `lib/policy-check-commit-message.js` — pure decision functions
  (`camelCaseEnvelope -> {decision, message}`), host-agnostic
- `hooks/scripts/lib/git-push-detector.js` — `commandInvokesGitPush(cmd)`,
  the tokenising detector behind check-git-push (shell-word lexer with
  `$(…)`/expansion placeholders, `<(…)` process substitution, redirection
  dropping, heredoc/here-string/pipe binding incl. pipes into `{ }`/`if`
  groups, reserved-word and wrapper peeling, git global-option arity
  table, `-c core.pager=`/`PAGER=` value re-scan, `rebase --exec`/
  `submodule foreach`/`bisect run`/`subtree push`, expanding-heredoc
  `$(…)` bodies, `sh -c`/`eval`/`su -c`/`sudo -s`/heredoc/pipe recursion
  capped at depth 3 and 16 wrapper layers with stdin inherited through
  every level, `case` pattern lists and `$((…))` arithmetic read as data,
  a `/dev/fd/N` script operand matched to that descriptor's heredoc on the
  same command, denies what it cannot read, fails closed on parser error).
  Kept byte-identical to github-workflow's copy by
  `tests/integration/git-push-detector-parity.test.ts`; edit both or that
  suite fails. `${IFS}`, `$GIT push` indirection, shell aliases/`hash -p`,
  `export`ed command variables, `exec <<<` stdin re-plumbing, nested
  backticks, script files written in the same command and interpreter
  one-liners are documented out of scope — see
  `docs/solutions/security-issues/substring-regex-command-denylist-evasion.md`
- `hooks/scripts/lib/envelope.js` — `snakeToCamelEnvelope` (both hosts'
  stdin is snake_case, only output differs — see
  `docs/solutions/integration-issues/codex-plugin-manifest-and-hook-contract.md`),
  plus `formatClaudeOutput`/`formatCodexOutput` (Claude's PreToolUse deny is
  exit-2 + stderr; Codex's is a `hookSpecificOutput` JSON envelope — see the
  same doc's "different mechanism per host" note)
- `hooks/scripts/lib/run-hook.js` — shared `runHook(argv, formatOutput)`:
  reads stdin, transforms the envelope, dispatches to the matching policy,
  formats output; preserves each hook's original fail-open/fail-closed
  behavior on parse failure
- `hooks/scripts/entrypoint-claude.js` / `entrypoint-codex.js` — thin
  per-host wrappers (~13 lines) calling `runHook` with the matching
  formatter

Behavior (tokenised detector since 2026-09-17; PostToolUse unchanged):

- **PreToolUse (Bash)** — Backstop that blocks raw `git push` (path-
  qualified, with global options, via `bash -c`, or behind a wrapper) and
  points the workflow back to `gt submit --no-interactive`. Reads
  `tool_input.command` (the shape both hosts send); the deleted bash script
  read a root-level `command` no host sends, so it never fired on a real
  payload. A present-but-non-string `tool_input.command` fails closed. Hook
  `timeout` is 5 s (was 1 s): a cold Node start on a slow disk could exceed
  1 s. The detector itself is bounded by the parity suite's 64 KB
  adversarial inputs (each < 500 ms; < 256 MB RSS over the whole set); a
  warm run on a real command is tens of milliseconds. Shell nesting past the
  depth cap, opaque pipes, and other unreadable forms fail closed with a
  distinct unverifiable message rather than the raw-`git push` wording.
  Documented out-of-scope evasions (`${IFS}`, git aliases, interpreter
  one-liners, `find -exec`, …) remain possible — this hook is a backstop,
  not the sole control.
- **PostToolUse (Bash)** — Warns when a `gt commit`, `gt modify`, or
  `gt create` command uses a non-conventional commit message (warn-only, never
  blocks execution)

Hooks are carried into the generated Codex manifest
(`hooks/codex-hooks.json`, `targets.codex.includeHooks` left at its default
of `true` — unlike yellow-core, which opts out). On Codex 0.157.0, the
disposable lifecycle test verifies PreToolUse denial before a push stub runs
and PostToolUse warning after a modify stub runs. Untrusted controls execute
both stubs and no hooks. The earlier 0.144.x inert behavior is historical;
review/trust of the current installed definition is required. These are host
events under mocked model responses, not semantic workflow or authenticated
Graphite proof. See the [canonical doc](../../docs/codex-distribution.md).

## Testing

Bats shell tests live in `tests/` — run `bats tests/` from inside this
plugin directory (see root `CLAUDE.md`'s bats list).

- `tests/hook-parity.bats` — parity gate proving the Node hook runtime
  (`hooks/scripts/entrypoint-claude.js`) reproduces the deleted bash hooks'
  decisions for check-commit-message, and the real-host envelope contract
  for check-git-push (whose goldens are Node-contract fixtures, not bash
  captures — see the file header; the 2026-09-17 tokeniser deny/allow
  corpus lives there too), against golden fixtures in
  `tests/fixtures/hooks/`.
- `tests/gt-cleanup.bats` — the deterministic bash embedded in the
  gt-cleanup skill: flag parsing and branch classification live in
  `skills/gt-cleanup/SKILL.md`; the batch-cap-15 review queue, the
  `gt get` conflict-stop path, and the `gt delete` not-tracked fallback
  live in `skills/gt-cleanup/references/actionable-categories.md`.
  Fixture: `tests/fixtures/gt-cleanup/branches-mixed.txt`.
- `tests/smart-submit.bats` / `tests/gt-amend.bats` — the deterministic
  bash embedded in the matching `SKILL.md` (Phase 0's `.graphite.yml`
  clamping, Phase 4's submit-flag construction) plus the `--dry-run` /
  `--no-submit` guarantee that `gt submit` is never invoked on those paths.

`tests/mocks/git` and `tests/mocks/gt` are pattern-match-on-`"$*"` fake
executables (mirrors `plugins/yellow-review/tests/mocks/gh`), logging every
invocation to `$MOCK_GIT_LOG` / `$MOCK_GT_LOG` so tests can assert a
state-changing command was (or was never) invoked.

**Scope limitation** (matches `plugins/yellow-core/tests/plan-commands.bats`'s
own documented limitation): these suites cover only the deterministic bash a
skill's body embeds. The agent-orchestrated control flow around it — audit
dispatch via the `audit-review` skill, `AskUserQuestion` confirmation gates,
PR-status `gh` lookups — is interpreted by an LLM reading the markdown, not
executed as a script, and cannot be exercised in bats.

## Codex Distribution

The generated Codex manifest sets `commands: []`, which stops Codex
discovering any `commands/` directory as extra skills (this plugin no longer
has one). Codex exposes
only the skills selected by the catalog allowlist.

`targets.codex.enabled: true` in `catalog/plugins/gt-workflow.json` — the
second plugin in this repo (after yellow-core) to enable Codex. Unlike
yellow-core's narrow read-only allowlist, gt-workflow exposes its **entire**
skill surface: all eleven skills are allowlisted —
`gt-setup`, `gt-nav`, `gt-stack-plan`, `gt-sync`, `smart-submit`, `gt-amend`,
`gt-cleanup`, `gt-merge`, `audit-review`, `stack-decomposition-format`,
`stack-plan-style` — since gt-workflow's skills carry no Claude-only logic
of their own (contrast yellow-core, which excludes 21 of
its 25 skills along with all 22 agents and its hooks). `includeHooks` is
left at its default (`true`, not `false` like yellow-core) — see "Hooks"
above for the verified 0.157.0 lifecycle and trust boundary.

Generated artifacts (`pnpm generate:manifests`, never hand-edited):
`.codex-plugin/plugin.json`, `hooks/codex-hooks.json`,
`codex/skills/<name>/SKILL.md` (eleven directories, frontmatter normalized to
`name` + single-line `description` only), and
`codex/skills/<name>/references/*.md` (flat reference sidecars copied
verbatim alongside an allowlisted SKILL.md — currently gt-cleanup's three).

Live `codex plugin add` round-trips (codex-cli 0.144.6, isolated
`CODEX_HOME`) verified the install: generated artifacts are byte-identical at
the install path, reference stubs resolve, and the Codex manifest's
`mcpServers` pointer makes Codex discover the shared `.mcp.json`. Still
unverified: the `worker`/`explorer` built-in-agent delegation syntax in
`audit-review`'s Codex dispatch section — treat it as untested until an
authenticated Codex session exercises it.

## Stack Decomposition Format

`gt-stack-plan` produces a `## Stack Decomposition` section in plan documents.
`flow:work` (yellow-core) consumes it for bottom-up stacked PR execution.

Format contract:
- `## Stack Decomposition` heading with `<!-- stack-topology: linear|parallel|mixed -->`
  and `<!-- stack-trunk: main -->` HTML comment metadata
- Numbered `### N. type/branch-name` subsections, each with required fields:
  **Type**, **Description**, **Scope**, **Tasks**, **Depends on**; optional: **Linear**
- `flow:work` writes a `## Stack Progress` section to track completion

The canonical contract is yellow-core's `stack-decomposition-format` skill,
which yellow-core's `stack-decompose` also writes to; on Claude Code,
`gt-stack-plan` loads it as `yellow-core:stack-decomposition-format`.
`output-styles/stack-decomposition.md` and this plugin's own
`stack-decomposition-format` skill (the Codex-reachable copy) carry the same
body. Edit yellow-core's copy first, paste the body into both, then run
`pnpm generate:manifests` to refresh `codex/skills/stack-decomposition-format/`;
`tests/integration/stack-decomposition-contract.test.ts` fails when any body
drifts, the generated Codex copy included.

### Input Integrations

- **Linear issues** — `/gt-stack-plan` reads a `## Linear Issues` section from
  plan files (written by `/flow:plan` when Linear context is detected).
  When present, defaults to 1:1 issue-to-branch mapping with
  `feat/<ISSUE-ID>-<slug>` naming and includes issue IDs as `Linear:` fields in
  the `## Stack Decomposition` output. Reading plan metadata is input-only and
  creates no runtime dependency on yellow-linear. In the other direction,
  `smart-submit` writes (and `gt-amend` keeps) a text-only Linear closing line
  (`Part of` or `Closes <ISSUE-ID>`) taken from the branch name, unless the
  caller settles it with `--linear-line`; the rule lives in yellow-linear's
  `linear-workflows` skill and needs no yellow-linear install.
  Since 2.3.0, `--linear-line <branch> part-of|closes <ISSUE-ID>` selects
  the line and `--linear-line <branch> none` suppresses it. `none` takes no
  ID. Validation runs before the audit on the named feature branch.
- **`/flow:work` resume lines** — `smart-submit` copies the `Flow-Work-Step`
  trailers of the commit it rewrites to the end of the new message.
  `tests/integration/smart-submit-resume-trailers.test.ts` runs the copy step
  and reads the result with yellow-core's resume helper.
  By default, `gt-amend` keeps the message with `gt commit amend --no-edit`.
  When the user requests a replacement, the skill uses `gt commit amend -m`
  and asks to preserve the Linear line. It does not copy the resume trailers.
  Include each one in the replacement. Use `--no-submit` to inspect the
  resulting commit before submission.
  The [README](README.md) covers empty branches, custom separators and
  manual submission of existing commits with `.graphite.yml` settings.

### MCP Tool Integration

- **ruvector** — gt-workflow skills call the Graphite CLI. Calling workflows
  such as `/flow:work` handle memory operations when yellow-ruvector is installed.
- **morph** — Not applicable. gt-workflow operates on git/Graphite CLI, not
  file editing.

## Setup Skill References

gt-setup loads three flat, skill-local references by phase: prerequisites,
agent-settings, and convention-files. A prerequisite-only request stops before
settings and file generation. The prompts and overwrite/skip decisions remain in
their phase references. Resolve them relative to the active SKILL.md, including
inside an installed plugin; do not preload all phases.

The pilot progressive-disclosure integration suite runs the prerequisite block
with fake local tools under bash and zsh and verifies that it performs no
settings, auth, or repository-initialization mutation.
