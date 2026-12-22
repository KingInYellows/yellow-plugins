# Third-party notices

## Compound Engineering

These files include text adapted from
[EveryInc/compound-engineering-plugin](https://github.com/EveryInc/compound-engineering-plugin)
at `e5b397c9d1883354f03e338dd00f98be3da39f9f` (`compound-engineering-v3.3.2`).
Source paths are relative to `plugins/compound-engineering/`.

| File in this plugin                            | Upstream source                                |
| ---------------------------------------------- | ---------------------------------------------- |
| `agents/research/best-practices-researcher.md` | `agents/ce-best-practices-researcher.agent.md` |
| `agents/research/learnings-researcher.md`      | `agents/ce-learnings-researcher.agent.md`      |
| `agents/research/repo-research-analyst.md`     | `agents/ce-repo-research-analyst.agent.md`     |
| `agents/review/performance-reviewer.md`        | `agents/ce-performance-reviewer.agent.md`      |
| `agents/review/security-lens.md`               | `agents/ce-security-lens-reviewer.agent.md`    |
| `agents/review/security-reviewer.md`           | `agents/ce-security-reviewer.agent.md`         |
| `agents/workflow/session-historian.md`         | `agents/ce-session-historian.agent.md`         |
| `agents/workflow/spec-flow-analyzer.md`        | `agents/ce-spec-flow-analyzer.agent.md`        |
| `skills/agent-native-architecture/SKILL.md`    | `agents/ce-agent-native-reviewer.agent.md`     |
| `skills/agent-native-audit/SKILL.md`           | `agents/ce-agent-native-reviewer.agent.md`     |
| `skills/compound-lifecycle/SKILL.md`           | `skills/ce-compound-refresh/SKILL.md`          |
| `skills/debugging/SKILL.md`                    | `skills/ce-debug/SKILL.md`                     |
| `skills/ideation/SKILL.md`                     | `skills/ce-ideate/SKILL.md`                    |
| `skills/optimize/SKILL.md`                     | `skills/ce-optimize/SKILL.md`                  |

The generated copies of the two `agent-native-*` skills under `codex/skills/`
come from the same source.

The passage between the `durable-bar` markers in
`agents/workflow/knowledge-compounder.md` and
`agents/workflow/staging-scorer.md` is copied from `skills/ce-compound/SKILL.md`
at `b405537`, under the same license.

These files say in their own text that they are adapted from other upstream
versions. The license is the same at `b405537`; it was not checked for the
2026-11-09 copy of `main`. Where no commit is given, the file doesn't record
one:

| File in this plugin                                       | Upstream source                                                        |
| --------------------------------------------------------- | ---------------------------------------------------------------------- |
| `lib/repo-profile.sh`                                     | `skills/ce-plan/references/repo-profile-cache.md`                      |
| `references/flow-plan/settled-decisions.md`               | `skills/ce-plan/references/settled-decisions.md` (`main`, 2026-11-09)  |
| `references/flow-work/simplify-pass.md`                   | `ce-simplify-code` skill (`b405537`)                                   |
| `references/knowledge-compounder/concepts-vocabulary.md`  | `skills/ce-compound/references/concepts-vocabulary.md`                 |
| `skills/compound-lifecycle/references/discoverability.md` | `skills/ce-compound-refresh/references/discoverability.md` (`b405537`) |

`skills/git-worktree/SKILL.md` and
`skills/git-worktree/scripts/worktree-manager.sh` follow the structure, script
name and subcommands of an older upstream `git-worktree` skill, which was public
before they were added here on 2026-02-10. Their history records no source, and
they share no longer passage with the later `ce-worktree` skill at `e5b397c9`.

```text
MIT License

Copyright (c) 2025 Every

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
