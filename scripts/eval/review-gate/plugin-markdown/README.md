# Plugin Markdown reviewer selection

Four Step 4 reviewers share the same plugin path triggers. To isolate a prose
edit from unrelated code, project each file into a two-commit Git repository.
The plugin shipped to users stays unchanged. Only the staged candidate narrows
the automatic triggers for `cli-readiness-reviewer` and
`agent-cli-readiness-reviewer` on explanations of existing behavior. Keep both
on changes to instructions, arguments, tools, prompts, output, schemas,
frontmatter, trust boundaries, mixed edits and uncertain classifications.
Explicit includes and excludes still apply.

## Inputs and historical yield

| Projected change                                                                                        | Why it is in the corpus                                                                                          |
| ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| [#1778](https://github.com/KingInYellows/yellow-plugins/pull/1778), create-agent-skills                 | Reword model-generation guidance without changing the CLI interface.                                             |
| [#1176](https://github.com/KingInYellows/yellow-plugins/pull/1176), council reviewer and Codex executor | Explain model inheritance. Evaluate each file as a separate fixture.                                             |
| `1610-fork-policy-origin`, `1648-egress-after-legacy`, `1649-runs-checkout-validator`                   | Labeled incidents in executable or trust-sensitive instructions. Their complete PRs remain in the recall corpus. |

The [October rollup](../../../../docs/research/quality-scorecard.md) covers 119
distinct findings on PRs #1286, #1289, #1291, #1292 and #1293. On December 12
the five raw ledgers reproduced all five archives using `RL_FOLD_JQ` from
`plugins/yellow-review/lib/review-ledger.sh`. Filtering to finding IDs whose
observation is anchored on a Step 4 plugin Markdown path, retaining their
transitions and folding again leaves 37 findings. Each of the six reviewed
revision pairs also changed at least one non-Markdown file.

| Exact reviewer ID              | All files kept / raised | Plugin entry Markdown kept / raised | Markdown unresolved |
| ------------------------------ | ----------------------: | ----------------------------------: | ------------------: |
| `cli-readiness-reviewer`       |                  0 / 10 |                               0 / 9 |                   9 |
| `agent-cli-readiness-reviewer` |                  1 / 22 |                              1 / 11 |                  10 |
| `plugin-contract-reviewer`     |                   1 / 7 |                               1 / 6 |                   5 |
| `agent-native-reviewer`        |                  0 / 12 |                               0 / 9 |                   9 |

Kept means a last state of applied or fixed. All other attributions in this
table remain unresolved. Several reviewers can share a finding. Short aliases
keep their own rows in the archive. The November and December reporting clone
had no closures. Kept yield on prose-only reviews remains unknown.

## Reproduce the deterministic controls

Use a full clone with Bash, Git, jq, ripgrep and Python 3.10 or later. Fetch any
missing intermediate PR heads once before working offline. Use a new private
directory outside the checkout for all fixture material and traces.

```sh
git fetch --no-tags origin 6e10f6531c53ae53e590d218c808e51d2676b1c1 49e8749528a918b70c6c77b09f3e8f1bb50a3505 0ecf3439b0a837fea0d8af748b608d37a98fe885
dir=scripts/eval/review-gate/plugin-markdown
out=$(mktemp -d)
python3 "$dir/replay.py"
python3 "$dir/replay.py" --export-dir "$out/export"
python3 "$dir/dispatch.py" current-model-wording --out "$out/dry"
python3 "$dir/dispatch.py" current-model-wording --candidate --out "$out/dry"
python3 -m unittest discover -s scripts/eval/review-gate/tests -p 'test_plugin_markdown*.py'
```

`replay.py` runs `persona-shadow.sh exact`. All six rows selected all four at
`ac1c055be` on December 6. `--candidate` on **replay** only changes its expected
values and fails on the current shadow. `--export-dir` writes a standalone
repository per file and the SHA pairs in `fixtures.json`. All projections use
pinned blobs with replacement refs disabled.

`dispatch.py` defaults to free staging. It reads the literal path predicates
from the command itself as a separate deterministic check. On December 12 the
predicates matched all four reviewers on all six inputs in both arms. The paired
fixture commits and diff digests matched. Neither the predicates nor the shadow
determine which agents the model launches.

## Measure actual launches

`dispatch.py` stages the checkout's `review-pr.md` Steps 4 and 5 plus the
reviewer agents, excluding plugin hooks, servers and command tool grants. The
candidate inserts one editorial exception in Step 4. The lead selects the roster
from the pinned diff without receiving any expected names. The headless
workflow's required `include` list and advisory CI's `select_hunters` cannot
exercise this selector.

The shipped pattern specialist specifies a record for each finding but gives no
format for a clean review. Both arms append the same instruction to its staged
copy and include the amended bytes in the reviewer hash. Only a complete clean
review may return the line `Found 0 pattern deviations.` alone. The grader
checks the staged instruction before accepting that line. The earlier unmodified
runs remain historical. Start new baselines for this protocol.

The fixture supplies prior-step results with persona routing, medium depth,
cross-model review off and no overrides. Both arms use Sonnet medium and keep
the personas' individual model and effort settings. Claude Code 2.1.335
registers the nested command by filename. The runner uses
`/yellow-review:review:review-pr 12 --report-only`, waits for background
completions and stops before Step 6. It gives the lead and children read-only
tools in a directory containing just the checkout and its input. No GitHub PR or
external reviewer is needed. For an independent full-command check on a
disposable PR, use `/review:pr <PR> --report-only`. Verify the reviewed base and
head against `fixtures.json` before and after both runs. Discard the pair if
either commit differs or the PR moved.

Use the same neutral output directory for both arms. Keep case and arm labels
out of its absolute path. The runner creates a random child directory per run
and uses neutral commit messages. Never pair a new projection with one from the
earlier labeled runner.

Each `--run` spends subscription usage. Use a local first-party Max login and an
approved per-row API-equivalent budget. The runner rejects CI, alternate
providers and caps outside (0, 5] USD. Keep raw traces private. Run each
baseline twice on each of two identical builds before registering the candidate
bar in the PR. For one baseline attempt, save both the exit status and the
printed report path. Stop on a nonzero status or missing or failed evidence.

```sh
baseline_ready() {
  [ "${before_status:-1}" -eq 0 ] && [ -s "${before:-}" ] &&
    jq -e '.case == "current-model-wording" and .candidate == false and
      .returncode == 0 and .passed == true and .failed_checks == [] and
      .dispatch_passed == true and .cap_usd == 1.50 and
      (.cost_usd | type == "number") and .cost_usd > 0 and .cost_usd <= .cap_usd and
      .no_overage_verified == true and .usage_complete == true and
      .cost_complete == true and .yield_verified == true and
      .unresolved_reviewer_tools == []' "$before" >/dev/null
}
before_status=0
before=$(python3 "$dir/dispatch.py" current-model-wording --out "$out" --run --budget-usd 1.50) || before_status=$?
baseline_ready || printf 'Stop and investigate the baseline. Report path if available: %s\n' "$before" >&2
```

Inspect the private report and trace. Only after all baselines qualify, the bar
is registered and headroom is confirmed, run a separately authorized candidate.
Use the same shell and exact report paths. Recheck the selected baseline before
spending and compare only after the candidate succeeds.

```sh
if baseline_ready; then
  after=$(python3 "$dir/dispatch.py" current-model-wording --out "$out" --run --budget-usd 1.50 --candidate) &&
    python3 "$dir/dispatch.py" compare "$before" "$after"
fi
```

Retain each `report.json` with case, source and projected revisions, diff,
runner and reviewer hashes, profile, resolved models, expected and actual
reviewers, completion status and usage. The report separates `dispatch_passed`
from `yield_verified`. A raw finding has no disposition. This experiment does
not apply fixes or decide which findings to keep.

Before each model launch, the runner writes an incomplete `report.json` and
replaces it atomically after grading. Keep every attempt in the denominator,
including interrupted runs, unexpected reviewers and nonzero CLI exits. Exit 1
means a failed check. Exit 2 means a setup error or an incomplete attempt. Check
the private report and trace before retrying. A failed run may still consume
usage. Include its recorded cost. When `cost_complete` is false, the highest
observed cumulative cost is only a lower bound. A null cost is unknown. Withhold
cost comparisons until every attempt is accounted for.

- Check subscription headroom before a launch. A Max login alone cannot
  establish how a run was billed. Require at least one rate event and an
  explicit `isUsingOverage: false` on every event. Check each result's
  cumulative first-party model usage, including input, output, both cache
  counters, no paid web searches and per-model costs that sum to the reported
  total. Missing evidence blocks qualification. Keep the attempt and investigate
  the private trace before authorizing any further usage.
- Require the pinned diff read and unchanged HEAD, index, refs and working tree.
  Match each top-level Agent or Task call to one local worker start, launch
  result and completion in order, including the tool, worker and run IDs.
  Require one session, distinct event and tool IDs, one answer per tool call and
  a final sequence of results. An extra worker start, denied tool, missing
  result, mismatched model or duplicate invalidates the run. The outer 30-minute
  timeout bounds the background wait.
- Pin Claude Code 2.1.335 before launch. Require an init before the first tool
  call. Every init, including any later repeats, must register exactly one
  inline copy of yellow-core and yellow-review at their staged paths, each at
  version 0.0.0, plus all five [pinned built-ins](dispatch_evidence.py). Reject
  any other plugin inventory, even when no MCP servers load.
- Require the exact Step 5 fenced, escaped diff with all headers in both the
  requested and host-recorded reviewer prompt, or a successful full Read of the
  pinned input by that child. Both the Read call and its result must carry the
  worker's parent tool ID, agent ID and reviewer type between launch and
  completion. For lead and child Reads, match the verified host bytes to every
  numbered line the CLI showed the model. The lead requires the structured file
  record. When the CLI omits that record on a child, verify the pinned path,
  digest and full numbered rendering including the trailing empty line. A
  partial Read can complete a requested window but cannot prove delivery.
  Recover the raw diff from its outer fence and verify its digest before
  applying Step 5's eight literal substitutions and XML escaping.
- Treat a failed, missing or malformed reviewer tool response as unknown yield
  for that worker, even with a complete prompt and a valid zero report. Recovery
  requires a successful check by the same worker with identical arguments issued
  after the error. An outstanding call, a changed path or a shorter read cannot
  clear it. Keep every error in `reviewer_tool_errors` and inspect
  `unresolved_reviewer_tools` before comparing. A completed dispatch can still
  have unknown yield.
- Replay reviewer searches with ripgrep against a private copy of the pinned Git
  blob and input. Compare the complete Glob listing, Grep file list with count
  header or Grep content with exact line numbers. Check the empty message for
  the selected mode too. A diagnostic, partial page, missing path, unsupported
  option or failed replay leaves that worker's yield unknown.
- Require the whole task summary to be one compact JSON document (raw or fenced)
  or explicit legacy records. Apply the production Step 6 confidence values (0,
  25, 50, 75 or 100). A fix is optional. Default missing, empty or non-string
  `rule` and `scope` values to `unclassified` and `unscoped`. The pattern
  specialist gives each record a category. For the comment analyzer, test
  analyzer and silent failure hunter, require their documented category and
  check any footer against the records. The test analyzer's counts must also
  match each severity. Only the exact reviewer-specific zero line can establish
  an empty prose return. An incomplete input, mixed report, malformed return or
  missing summary means unknown (`null`).
- For both formats, require every location to name the tracked file at the
  projected head and a real one-based line in that Git blob. Check the head, its
  parent and the rendered diff against the pins even when all reviewers report
  zero findings. A missing or mismatched checkout leaves every return unknown.
  An anchor that exists only in the base or the working tree invalidates the
  entire return. Preserve file, line, rule, severity and hashed text for loss
  checks. Any unmatched baseline finding needs investigation, including
  differences in wording. Comparison cannot pass without verified yield in both
  runs.
- Every baseline and each candidate incident must launch and complete all four
  target reviewers. Every candidate editorial case must retain exactly
  `plugin-contract-reviewer` and `agent-native-reviewer` from that group. All
  other reviewers and their resolved models must match the paired baseline. For
  `current-model-wording` check the
  [frozen roster and models](dispatch_evidence.py) independently of the pair.
  Counts alone cannot pass.
- Repeat every case in each arm. Keep the separate
  [review-quality gate](../../../../CONTRIBUTING.md#eval-gate) over all 19
  incidents and 10 controls, including
  [CLAUDE-417](https://linear.app/kinginyellow/issue/CLAUDE-417). Isolate the
  workflow evaluation from this trigger change. Keep production unchanged until
  recall, control false positives and the matched launches all pass.

## Measured editorial dispatch on December 12, 2026

The
[registered trial](https://github.com/KingInYellows/yellow-plugins/pull/2010) at
`945b411a6` covers **one** projection, `current-model-wording`. The source
change is `feb62dc65^..feb62dc65`, with projected base `78a9bf5ba`, head
`a00b5b82e` and diff SHA-256 prefix `07d33332aeea`. Both arms used runner
`f762b458d603`, reviewer `3e4682631277`, Claude Code 2.1.335, Sonnet 5.5 medium
and a $1.50 API-equivalent cap per run. Private reports live under
`reports/eval/runs/2026-12-12-328-isolated-{aa,arm}`.

**Dispatch only.** Both unchanged builds met the dispatch check twice. The
spread was zero percentage points, so the registered 95% bar required both
candidate runs to meet that check. Both did. All eight baseline-to-candidate
comparisons kept the six unrelated reviewers, plugin-contract and agent-native
on the same models. Only the two CLI-readiness reviewers dropped out.

| Per-run mean        |        A1 |        A2 | Baseline mean | Candidate |  Change |
| ------------------- | --------: | --------: | ------------: | --------: | ------: |
| Completed reviewers |        10 |        10 |            10 |         8 | −20.00% |
| Target reviewers    |         4 |         4 |             4 |         2 | −50.00% |
| All-model tokens    |   364,400 |   349,199 |     356,799.5 | 335,786.5 |  −5.89% |
| Lead input tokens   | 210,152.5 | 207,036.5 |     208,594.5 |   200,876 |  −3.70% |
| API-equivalent USD  |  0.497413 |  0.447099 |      0.472256 |  0.433763 |  −8.15% |

All-model totals include input, output, cache reads and cache creation from the
final cumulative `modelUsage`. Lead input includes both cache categories and
matches the sum over distinct top-level assistant message IDs. The observed
$0.038493 decrease falls inside the $0.050314 baseline spread. These data
establish fewer launches only on this projection. They cannot establish cost
savings, full-review recall or the effects of a workflow default change.

All nine archived attempts, including the three excluded runs, had an explicit
negative overage flag on every rate event (10 total). All 18 cumulative result
records matched their per-model usage and costs. The traces contained 76 worker
completions and 155 distinct tool calls, each with a matching result. All 259
child events fell within their matching worker's lifetime. Eleven tool responses
across eight attempts reported errors. Seven were missing-file Reads by the
comment analyzer across all six trial runs. None had a successful retry with
identical arguments. These returns were already unknown, so the counts below are
unchanged. This evidence applies only to the recorded attempts.

**Yield remains unverified.** Regrading all nine traces against the pinned blobs
and host events gave the following coverage for the six trial runs.

| Arm (two runs) | Completed | Complete pinned inputs | Verified returns on those inputs | Verified target returns |
| -------------- | --------: | ---------------------: | -------------------------------: | ----------------------: |
| A1             |        20 |                     10 |                                6 |                   3 / 8 |
| A2             |        20 |                     20 |                               14 |                   7 / 8 |
| Candidate      |        16 |                     16 |                               10 |                   2 / 4 |

The second A1 run omitted the index and file headers from all ten reviewer
prompts. None of those children read the complete input. Of the 46 calls with
complete inputs, 30 produced verified returns. Six others mixed compact JSON
with prose outside the fence. The pattern-recognition specialist and comment
analyzer returned prose or records outside the validated format in every run.
Some raised concerns. The 12 verified target returns reported zero findings.
Eight target returns remain unknown, four due to incomplete inputs and four due
to mixed reports. **Zero of eight comparisons verified that all findings were
retained.** The trial also supplied no kept-rate data.

Two calibration runs used different launch settings. The first missed the
registered command. A subsequent baseline attempt recorded denied searches of
the checkout's parent. All three remain outside this comparison. After isolating
the fixture root, all six trial leads read the same input, completed without
denials and preserved the projected Git state. The fixture name was visible in
those runs' paths and commit subjects, which may have influenced selection. The
neutral projections need fresh baselines, registration and candidate checks. All
three editorial changes, three incident projections and the full review-quality
gate remain open.
