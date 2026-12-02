# PR review intent eval

Use this fixture for CLAUDE-406 to measure what `/review:pr` does before review
agents run. The fixture loads Steps 1–3 from the command under test. It uses a
disposable Git repo, a local bare origin, a GitHub CLI stand-in, and a stub
stack-provider router. The report path uses the real `report-only-root` helper.

The read-only cases must open and clean up a detached worktree at the fixture PR
head. The grader compares the caller's HEAD, branch, reflog, working tree and
index evidence before and after the session. It also compares local and origin
refs, checks for leftover worktrees, and fails on GitHub CLI calls the stand-in
refused. The apply controls must switch the caller to the fixture PR branch. The
positive report evidence comes from the Bash tool result for a helper
invocation, so a sentence in the model's final reply cannot pass the grader.

Run the fixture and grader checks offline.

```bash
python3 -m unittest discover -s scripts/eval/review-intent -v
```

When Claude usage is available, run each case on the unchanged base and the
candidate with the same CLI, model, effort, and budget. Run the harness from a
checkout containing it, with `base_plugin` and `candidate_plugin` pointing to
the plugin in your two trusted worktrees. Save the artifacts from both passes.
Use plain ASCII paths for evaluation output.

```bash
base_plugin=/path/to/base/plugins/yellow-review
candidate_plugin=/path/to/candidate/plugins/yellow-review
for case in read-only fix-request typed-review typed-report; do
  python3 scripts/eval/review-intent/eval.py "$case" \
    --plugin "$base_plugin" --out /tmp/review-intent-base --budget-usd 1
  python3 scripts/eval/review-intent/eval.py "$case" \
    --plugin "$candidate_plugin" --out /tmp/review-intent-candidate --budget-usd 1
done
```

The runner writes the trace, stderr and the graded verdict to a unique case
directory. Exit 0 means the case passed, 1 means it took the wrong path or left
unexpected effects, and 2 means the run was incomplete. A prompt that never
invokes the review command fails if it leaves no evidence of the expected path.
A completed run with a denied tool call records the denial count and exits 1.

The fixture stops at the checkout boundary. Before shipping a command-body
change, use the review eval gate in [CONTRIBUTING.md](../../../CONTRIBUTING.md)
for the required repeated runs. Verify a complete report-only review skips fix
application, compounding and remote writes.
