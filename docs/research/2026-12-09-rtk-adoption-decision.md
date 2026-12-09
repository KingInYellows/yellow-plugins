# Decision: do not ship a yellow-rtk plugin

- **Date:** 2026-12-09
- **Status:** Accepted
- **Ticket:** CLAUDE-325 (roadmap item R8.3)
- **Supersedes:** the build plan in
  [`plans/yellow-rtk-plugin.md`](../../plans/yellow-rtk-plugin.md)

## Decision

The marketplace will not ship a plugin that wraps
[RTK](https://github.com/rtk-ai/rtk), and the docs will not recommend it as an
opt-in recipe. The local pilot in PR #2000 runs to the end of its window on
2026-12-13 and retires itself. Its readback is recorded against CLAUDE-325 for
completeness. No paid same-task replay follows it.

## Context

RTK is a Rust CLI with a Claude Code `PreToolUse` hook (`rtk hook claude`). The
hook rewrites Bash calls such as `git status` into `rtk git status`, and RTK
prints a compressed version of the output. It advertises 60 to 90% less command
output and reports its own savings through `rtk gain`.

The plan proposed a thin plugin with setup, gain and discover commands. R8.3
required a one-week pilot against the
[R0.1 workflow cost baseline](workflow-cost-baseline.md) before shipping. PR
#2000 ran the preflight on RTK 1.3.0 and started that pilot.

## Evidence

**The unrestricted hook fails the parser gate.** RTK 1.3.0 removes the final
newline from `git status --porcelain`, so a `while IFS= read -r line` loop
misses the last file. This is the same class of failure as upstream issues
[#1282](https://github.com/rtk-ai/rtk/issues/1282) (no isatty passthrough) and
[#2861](https://github.com/rtk-ai/rtk/issues/2861) (a rewritten `ls` in a
pipeline led `xargs rm` to delete a file the filter was meant to keep). The
pilot had to narrow RTK to five human-readable commands to run at all.

**Independent paired measurements find no reliable billed saving.** The best
result is a small pooled saving that a frozen holdout does not confirm; other
studies find no change or a cost increase.

| Study                                                                                        | Setup                                                                      | Result                                                                                              |
| -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| [JetBrains, July 2026](https://blog.jetbrains.com/ai/2026/07/rtk-claude-code-token-savings/) | Claude Code 2.1.201, Sonnet 5, 86 SkillsBench tasks, RTK 0.43.0 as shipped | +7.6% cost at low effort (p=0.004), ±0% at high effort, quality unchanged                           |
| [arXiv 2607.12161](https://arxiv.org/html/2607.12161), main campaign                         | 2,848 analyzed provider-billed Claude Code runs, 103 tasks, RTK 0.44.1     | −2.7% (95% CI −5.6 to −0.1) pooled; frozen holdout alone −2.3% (95% CI −7.4 to +2.1), crossing zero |
| arXiv 2607.12161, post-hoc replication                                                       | RTK 0.44.1 on Opus 4.8 and Opus 5 at medium effort, 52 tasks               | Pooled −0.1% (95% CI −9.3 to +7.8); cache traffic is about 80% of the bill                          |
| [Dasein code-compression bench](https://github.com/daseinlabs/code-compression-bench)        | 100 SWE-bench Verified tasks, headless Claude Code, Sonnet 4.6             | 54 solved against 57 at baseline; +19% cost per solved task                                         |
| [TokenEconomizer, arXiv 2610.22732](https://arxiv.org/html/2610.22732v1)                     | 277 SWE-bench tasks, 6 repositories, five agent and model settings         | −8.9% to +4.5% by setting; RTK alone raised cost in 12 of 30 repository and setting cells           |

The studies agree on why. The hook sees only Bash, and Read, Grep and Glob
bypass it. Claude Code already moves results over about 30,000 characters to a
file with a preview, so the largest "savings" `rtk gain` reports never happen.
Most input cost is cached re-reads of earlier context, which the R0.1 baseline
also shows. Compressed output can add turns: agents re-run commands raw or
distrust output that does not match the command they issued
([#2445](https://github.com/rtk-ai/rtk/issues/2445)).

**The risk would land on every user.** The hook returns `updatedInput` for
nearly every Bash call and runs beside the gt-workflow and github-workflow push
guards. RTK has a filter-trust CVE
([CVE-2026-45792](https://github.com/rtk-ai/rtk/security/advisories/GHSA-fvvm-949w-qj4w),
fixed in 0.32), and a daily release-candidate cadence that has already made this
plan stale once. The default binary links a BUSL-1.1 engine; only the `rtk-oss`
edition is Apache-2.0.

## Alternatives that stay open

These are not part of this decision:

- Tool descriptors. [arXiv 2609.22114](https://arxiv.org/abs/2609.22114) found
  tool-schema filtering to be the one reliably positive lever. The
  [MCP server footprint](mcp-server-footprint.md) and the
  [Semgrep parity study](semgrep-mcp-cli-parity.md) (CLAUDE-387) already cover
  the largest shipped surface: Semgrep keeps all seven tools, and a deployment
  can drop the 40 KB supply-chain descriptor with an environment switch.
- Claude Code's built-in
  [`bashOutputMaxChars`](https://code.claude.com/docs/en/settings-reference)
  cap. A trial in one checkout, measured with the control and treatment split
  the RTK pilot built, is tracked as CLAUDE-435.

## What would reopen this

- An independent paired study on current Claude models showing a
  success-adjusted billed saving with a confidence interval below zero.
- An RTK release that passes the porcelain fixture and leaves piped or
  machine-read output untouched.
- A pilot readback that clears its own gate (five sessions per arm, control
  median above the RTK median by more than the control's p10-p90 spread).
