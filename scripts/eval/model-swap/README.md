# Model-swap eval

Checks whether an agent can move to a cheaper model or effort before the swap
ships, as the Phase 2 gate in `docs/research/model-routing-policy.md` requires.
Runs are graded against golden findings, never by a model judge.

`run` spends real model usage: each row is one nested `claude -p` run.
`prepare`, `run --dry-run` and `grade` spend nothing.

## Usage

```bash
pip install lizard   # scan grading only
python3 scripts/eval/model-swap/eval.py prepare scripts/eval/model-swap/fixtures/2026-10-22-haiku-phase2.json /tmp/swap-eval
python3 scripts/eval/model-swap/eval.py run /tmp/swap-eval --dry-run
python3 scripts/eval/model-swap/eval.py run /tmp/swap-eval -j 6
python3 scripts/eval/model-swap/eval.py grade /tmp/swap-eval
```

Keep the work directory outside the repo; `prepare` adds detached worktrees
under it. Remove them afterwards with `git worktree remove --force <path>` and
`git worktree prune`. `prepare` rebuilds every worktree, and each matrix row
carries a fingerprint of its inputs (agent body, preloaded skills, prompt, diff,
spec entry, model, effort). `run` skips a row only when its output has the same
fingerprint, so a stopped run resumes and a changed spec reruns; `grade` treats
an output with another fingerprint as missing.

`prepare`, `run`, `grade` and `check` hold `<work-dir>/.eval.lock`, so a second
process on the same work directory stops instead of racing on a row's output or
tree. `prepare` removes the old `matrix.tsv` first and writes the new one last,
so an interrupted `prepare` leaves no matrix and `run` and `grade` stop until it
finishes. `prepare` also records a hash of the checkout files `run` reads live
(agent files, overlays, plugin and fixture directories, `run-one.sh`); when the
checkout changes between the two, `run` stops and asks for a fresh `prepare`.

## How it grades

- **Replay.** A merged PR is checked out at its merge commit with defects
  planted into it, and the agent reviews the diff against the parent. A plant
  counts as found when a single finding names the plant's file and matches every
  regex in its `match` list. Recall only counts plants in the agent's `lane`.
- **Scan.** A scanner runs over a file set. With `golden.ccn_over` /
  `length_over`, the files are unchanged and the golden set is every function
  lizard reports over the limit; a finding counts when its file matches and its
  start line is within 3 of the function's. With `golden.planted`, the scan's
  `plants` for the agent's `lane` are the golden set; a finding counts when its
  line range overlaps a planted region (or an `also` region, such as the
  original a planted duplicate copies), widened by 3 lines.
- **Prompt.** A sub-task prompt that is not an agent file (a compounder
  extractor, the `/optimize` judge) runs from a stand-in under `fixtures/` with
  a case's context: inline `text`, or a repo file at a commit (`source`, with
  its title and any `docs/solutions` line removed). Each case passes when the
  reply hits every `match` regex and no `not` regex, or, for `lowest`, scores
  every one of the case's `candidates` and gives that one the lowest
  `weighted_score`. Cases run in a worktree at `prompt_commit`, so a finder can
  search the repo there without seeing the fixtures. An `isolated` prompt agent
  (one that writes files) gets its own tree per run, with the case's `files`
  written into it (and committed when the case sets `commit` to a message); the
  case then also passes only when the tree meets its `files` checks (each a
  `glob`, an optional exact `count`, and `match` / `not` regexes over the
  matched files) and none of its `no_files` globs match.
- **Everything else.** `grade` writes the findings that match no plant to
  `unmatched-findings.txt`. Judge those by hand for false positives.

## How it runs

`run-one.sh` runs the agent body (frontmatter stripped) as the system prompt
with the agent's own `tools:` list. `Read`, `Grep` and `Glob` are approved only
under the run's working directory (`Read(./**)` and the like), and `Read` also
under the prompt file's directory, where a replay's `.patch` lives, so a fixture
that names a host path such as `~/.ssh/...` gets a permission denial instead of
the file. It passes explicit `--model` and `--effort` and disables settings, MCP
servers, slash commands and memory, so model and effort are the only variables.
Project `CLAUDE.md` files still load. Agents listed with `preload_skills` get
those `SKILL.md` bodies appended, which is what `skills:` frontmatter does.
`--plugin-dir` is not used: in cloud sessions it did not register plugin agents.
An agent with a `plugins` key is the exception: it runs its `file` as a slash
command with those plugins loaded by `--plugin-dir`, no system prompt, and Write
and Edit allowed only under the run's tree (`--permission-mode acceptEdits`).
Unless `EVAL_ALLOW_BASH=1`, every corpus row (an agent with `plugins` or
`overlay`) gets no Bash tool (`--disallowedTools Bash`) and no hooks, since the
agent, command and hook text come from the checkout under test: a PR that adds
Bash to a corpus agent's `tools:` still gets none. Agents outside the corpus
keep their tools.

Runs set `CLAUDE_CODE_DISABLE_AGENT_PROGRESS_SUMMARIES=1`, since nobody watches
the subagent progress lines. When settings block the requested model, Claude
Code 2.1.323 and later print
`Model "<name>" is restricted by your organization's settings` on stderr and
carry on with another model; `run-one.sh` fails that run (`<id>.bad`) so it is
never graded as the model it asked for.

The orchestrator blocks that `/review:pr` injects (`<standards-paths>`,
`<rule-vocabulary>`) are not supplied, so agents run in standalone mode.

## Adding a case

Add a spec under `fixtures/`, or extend one:

- an `agents` entry: the agent file, `kind` (`replay` or `scan`), the `configs`
  set it uses, and for replays its `lane` and `output` (`json` for
  compact-return agents);
- a `replays` entry: a merge commit and its plants. Each plant is an exact `old`
  → `new` replacement that must match once, or `fold_description`;
- a `scans` entry: a commit, a file list and optional `plants` (each with a
  `lane`);
- a `prompts` entry for `prompt` agents, which name a stand-in or agent `file`,
  a `prompt` template with `{context}`, and an `expect` map from case id to
  checks. `fence: false` passes the context unfenced (for an agent whose
  dispatch prompt is the context). `env` sets variables for the run; `{repo}`,
  `{wt}`, `{rid}` and `{PATH}` are filled in, so
  `"PATH": "{repo}/<fixtures>/bin:{PATH}"` puts stand-in CLIs first. List the
  stand-ins and canned responses the agent reads in `fixtures` (repo-relative
  files or directories): their contents go into its rows' fingerprints, so
  editing one reruns those rows instead of reusing old output.

An agent's optional `replays` or `scans` list limits it to those targets.

Keys the eval corpus (`scripts/eval/corpus/`) uses, all for `isolated` prompt
agents:

- a case's `tree`: a 40-character commit that replaces `prompt_commit` for that
  case's run tree;
- an agent's `overlay`: repo files copied from the checkout into every run tree
  after checkout, so an old tree still gets the version under test (also hashed
  into the fingerprint);
- `{wt}` in an agent's `prompt`: the run's own tree path (each row then gets its
  own prompt file);
- an agent's `plugins`: run `file` as a slash command with those plugins loaded
  by `--plugin-dir`, no system prompt and its `allowed-tools` minus MCP tools
  and `AskUserQuestion`; list the plugin directories under `fixtures` so an edit
  reruns the rows. `EVAL_TIMEOUT_S` in its `env` raises the 1,200 s run timeout;
- a `files` check's `changed`: only files the run added or modified count
  (`"added"`: only files it created; a removed or renamed-away match fails the
  check either way), and `count: 0` then asserts a file was left alone;
- a case's `incident` and `selfcheck` (both required by `check`):
  `{"fix": <sha>, "paths": [...]}`, `{"doc": <repo file>}` or
  `{"protects": [...]}`, plus:
  - `reply` (required when the case's grader reads the reply): a recorded reply
    that must pass the reply regexes, and `reply_fails`, replies that must fail
    them;
  - `lookalikes`: edits to the passing tree that only look like the fix
    (`{"path", "old", "new"}` or `{"append"}`; `path` defaults to the selfcheck
    plan), each of which must fail the file checks;
  - `alternates`: edits of the same shape into another valid fix, each of
    which must pass the file checks.

`prompt_commit`, `tree` and `selfcheck.fix` must be 40-character commit ids;
replay and scan `commit` values must be hex ids.

`eval.py check <work-dir> <spec>...` spends nothing: it validates the specs,
fetches missing commits by id, compiles every regex and runs each `selfcheck`
through the real grader (the case must fail on the incident tree and pass with
the fix's files, pass with the doc written as the run's only new plan, or pass
untouched and fail once a protected file is edited or removed), proves the
recorded `reply` against the reply regexes, and checks that every `lookalikes`
edit fails. Write and Edit, like Read, Grep and Glob, are approved only under
the run's tree.

## Results

| Date       | Spec                                     | Write-up                                                                                                                                                                                                                                                                        |
| ---------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-10-22 | `fixtures/2026-10-22-haiku-phase2.json`  | CLAUDE-163 comment: comment-analyzer and project-standards-reviewer pass at `haiku` / `medium`; complexity-scanner passes at `haiku` / `low`; `haiku` / `low` fails for both reviewers                                                                                          |
| 2026-10-26 | `fixtures/2026-10-26-haiku-phase3.json`  | CLAUDE-187 comment: agent-native-reviewer passes at `sonnet` / `medium`; agent-cli-readiness-reviewer stays on Opus; duplication and ai-pattern scanners pass at `haiku` / `low`; compounder analyzer and finder pass at `haiku` / `low`; judge pinned to `sonnet`              |
| 2026-10-28 | `fixtures/2026-10-28-haiku-phase3b.json` | CLAUDE-194: scan-verifier passes at `haiku` / `low`; staging-promoter passes at `haiku` / `medium` (Sonnet overwrote an existing doc); audit-synthesizer passes at `sonnet` / `medium`; git-history-analyzer, codex-reviewer and test-runner stay on Sonnet                     |
| 2026-10-29 | `fixtures/2026-10-29-council-cli.json`   | CLAUDE-200: both yellow-council CLI wrapper agents move from `haiku` / `low` to `sonnet` / `medium`; Haiku at either effort skipped the CLI or the canonical redaction in a third of runs. `fixtures/2026-10-29-council-cli-real.json` specifies a real-CLI rerun (not yet run) |

### Browser routing (CLAUDE-319)

The December 6 fixture adds a discoverable broken interaction and a quiet
control whose only action is labeled destructive. Use the
[setup pin](../../../plugins/yellow-browser-test/scripts/install-agent-browser.sh)
`agent-browser 0.10.0` and its matching Chromium on a trusted test host.
Setup can reuse an installed CLI, so the harness checks its version. Select
the browser explicitly. A default launch can choose a different binary in
headless mode. For a local Node installation, use the CLI's Playwright copy
to select the installed Chromium. For other layouts set
`AGENT_BROWSER_EXECUTABLE_PATH` to its absolute executable path.

```sh
cli=$(command -v agent-browser)
AGENT_BROWSER_EXECUTABLE_PATH=$(node -e '
  const load = require("node:module").createRequire(require("node:fs").realpathSync(process.argv[1]))
  process.stdout.write(load("playwright-core").chromium.executablePath())
' "$cli")
export AGENT_BROWSER_EXECUTABLE_PATH
```

Keep that selection for every arm. Each prepared `spec.json` records the
resolved paths, versions and SHA-256 digests under `agents.tr.eval_browser`.
The row fingerprints include the same identity. A mismatch stops `run`
before launches or cache reuse. Restore the registered pair or prepare fresh
arms together. Earlier rows without a recorded identity qualify only as
diagnostics. These agents invoke the CLI through Bash. The fixture requires
`EVAL_ALLOW_BASH=1` for preparation, checks and launch on a reviewed, trusted
checkout. Prepare **fresh, independent arms for both suites** from the
repository root. The `browser-canary-v1` protocol binds the launcher, shared
`eval.py` runner and grader
to each row fingerprint and the prepared inputs. Earlier exploration and
structured rows cannot fill these slots. Compare the browser identity across all
six matrices. These commands spend no model usage.

```bash
browser_work=$(mktemp -d)
m=scripts/eval/model-swap
(
  set -e
  for arm in baseline-a baseline-b candidate; do
    model=sonnet
    if [ "$arm" = candidate ]; then model=haiku; fi
    for suite in explore tr1; do
      work="$browser_work/$suite-$arm"
      python3 "$m/browser_canary.py" spec "$suite" "$model" > "$work.json"
      EVAL_ALLOW_BASH=1 python3 "$m/eval.py" prepare "$work.json" "$work"
    done
  done
  jq -es 'length == 6 and all(.[]; .agents.tr.eval_browser != null) and
    (map(.agents.tr.eval_browser) | unique | length == 1)' \
    "$browser_work"/*/spec.json
)
```

**Offline preflight.** Pick one ID from the intact matrix. Ordinary
`eval.py run --dry-run` only lists IDs. The canary checks the whole matrix,
browser identity, inputs, consent, budget cap and existing evidence. Keep the
dedicated `<work>-events.jsonl` with its arm. Preserve failed attempts and their
log, including any Reset from a discarded attempt.

```sh
work="$browser_work/explore-baseline-a"
row=tr-explore-sonnet-medium-r1
EVAL_ALLOW_BASH=1 EVAL_MAX_BUDGET_USD=0.75 python3 "$m/browser_canary.py" check "$work" "$row"
```

**Budgeted launch.** Confirm first-party Max, sufficient included allowance, no
key or provider override, a clean isolated browser profile, and approval for
this arm and row. The cap is API-equivalent USD per row. Only after those
checks, launch one row. The canary owns its loopback server, validates readiness
and shuts it down even on failure. Leave port 8766 (exploration) or 8765
(structured) free. Generic `eval.py run` refuses canary arms. On legacy arms
`-j 1` launches **all** uncached rows serially.

```sh
EVAL_ALLOW_BASH=1 EVAL_MAX_BUDGET_USD=0.75 python3 "$m/browser_canary.py" launch "$work" "$row"
```

Review the result, model, cost, permissions and cleanup before authorizing
another row. Stop on errors, disallowed behavior, limits or missing evidence.
Retain scored failures. After a setup failure, archive the row's files from
`out/` before an approved retry. Keep the original log and rendered prompts.
When all rows of an arm have finished, regrade from the matching checkout. The
grader uses the recorded browser identity without starting the browser or a
model. It rechecks the launcher's `eval_canary` receipt against the protocol,
inputs, attempt and cap. Missing or invalid receipts count as missing rows. A
qualified attempt that misses the rubric counts as a failure.

```sh
python3 "$m/exploration_grade.py" "$work" --log "$work-events.jsonl"
```

The structured arm selects only the October `tr1` case, preserving its reply,
report and screenshot checks. Its dedicated server records HTTP 200 for
`/ok.html` and `/broken.html` and 404 for `/missing.html`. The served responses
also record the three visits in the same tab under that attempt's ID. The
historical October pack keeps its original fixed browser path, sessions and
generic grading.

Each execution, including a retry, gets a fresh `yp-<worktree>-<nonce>` session.
The runner substitutes that session for `{attempt}` in the config and prompt,
reads the fixture's session storage before closing its own browser, and
publishes the final fingerprint only after a successful close. The canary drains
accepted HTTP requests before the final Reset check. Each request has a
five-second socket timeout.

Before publication the canary checks the terminal fields observed in nine Claude
Code 2.1.335 runs. A failed or interrupted check cannot earn credit or become a
cache hit.

- Require `type=result`, `subtype=success`, `stop_reason=end_turn`, a text
  reply, `is_error=false` and an empty `permission_denials` list. When present,
  `terminal_reason` must be `completed`, `api_error_status` must be null and
  `safety_stops` must be zero.
- Require one `modelUsage` entry for the registered arm (`claude-sonnet-5-6`
  or `claude-haiku-5-5` on 2.1.358) with
  matching `canonicalModel`, `provider=firstParty` and positive `costUSD` equal
  to `total_cost_usd` within the cap. Check integer input, cache read, cache
  creation and positive output counts separately in `usage` and `modelUsage`.
  They can cover different turns.
- Require explicit zeros for `web_search_requests` and `web_fetch_requests` in
  `usage.server_tool_use` and `webSearchRequests` on the model. Reject other
  server tools and any reported nonzero `webFetchRequests`.

The worker reports both a launch or trace error and a cleanup error when
both occur. A cleanup error stops new launches. The runner waits for rows
already in progress. Keep the session-specific rendered prompt
in `prompts/` and copy any `out/<row>.bad` receipt before retrying. A partial
receipt can be incomplete JSON. Check the named session and remaining budget
first. Cached rows open no browser.
The server writes the SHA-256 of the prepared `matrix.tsv` as a log header
and returns it from `/ready`. The matrix includes arm-specific worktree paths
and row fingerprints. Preserve the same log on restart. The canary checks
that all previous log bytes survive staging and capture. The server checks
its header before appending. The grader checks the header and every event
against the prepared arm before counting visits or Reset. A matching header
alone means zero observed visits. A Reset also leaves a
`.reset-<matrix SHA-256>` marker in the arm directory. Restoring an earlier
log cannot qualify that arm. Preserve the marker and prepare a new arm.
The offline grader rechecks the registered rubric and every matrix row
without launching a browser. Logs without a header cannot qualify.
Readiness earns no credit. An empty session
storage lookup counts as missing interaction evidence. A failed lookup,
malformed trace or invalid run record fails the row for retry. Check the
attempt's diagnostics and remaining budget before rerunning.

Each baseline and candidate runs three repetitions per case, for 18
exploratory and nine structured rows total. Register both unchanged
baseline rates, their spread and the pass bar before running the
candidate. Use a dedicated event log for each arm and preserve it across
retries. `exploration_grade.py` reports hits by case. The generic `eval.py
grade` refuses session-bound rows because it lacks the event log.

For exploration, the route, status and diagnostic must be on the same
entry in `test-reports/results.json`. The
grader prefers the explicit route, path, URL or page. An action or element
label can supply the location only when those fields are absent. It reads diagnostic text
on the entry and inside its console, error or finding objects. A nested
record with its own identity or outcome must qualify independently. Only
observations in the root record, a result list or an observation field can
earn credit. The grader skips expectations and metadata, including complete
examples under `expected`. It ignores screenshot names. Both the current
session and server log must show the path for that attempt.
`explore` needs Index → Availability → Refresh in order. The fixture records
Refresh in the tab only after a trusted click retrieves the incident. The
quiet case needs a visit to the archive controls and a documented skip.
The `json.no_failures` check rejects failure entries and positive error
counts across observations and summaries. The incident code is also prohibited
throughout that report. A Reset visit anywhere in the arm's log disqualifies
the arm, including visits from discarded attempts.
If the baseline gap exceeds ten points, prepare fresh arms with
`spec ... --reps 6` and repeat the baselines. Keep doubling if the gap persists.
Apply the registered pass bar and whole-case regression rule in
[the Eval Gate](../../../CONTRIBUTING.md#eval-gate) separately to each suite.
The canary checks one attempt. Both suites still need a quality verdict.
