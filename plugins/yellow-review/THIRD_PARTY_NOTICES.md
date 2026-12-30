# Third-party notices

## Compound Engineering

These files include text adapted from
[EveryInc/compound-engineering-plugin](https://github.com/EveryInc/compound-engineering-plugin)
at `e5b397c9d1883354f03e338dd00f98be3da39f9f` (`compound-engineering-v3.3.2`).
Source paths are relative to `plugins/compound-engineering/`.

| File in this plugin                                             | Upstream source                                                                                |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `agents/review/adversarial-reviewer.md`                         | `agents/ce-adversarial-reviewer.agent.md`                                                      |
| `agents/review/agent-cli-readiness-reviewer.md`                 | `agents/ce-cli-agent-readiness-reviewer.agent.md`, `agents/ce-cli-readiness-reviewer.agent.md` |
| `agents/review/agent-native-reviewer.md`                        | `agents/ce-agent-native-reviewer.agent.md`                                                     |
| `agents/review/cli-readiness-reviewer.md`                       | `agents/ce-cli-readiness-reviewer.agent.md`                                                    |
| `agents/review/correctness-reviewer.md`                         | `agents/ce-correctness-reviewer.agent.md`                                                      |
| `agents/review/maintainability-reviewer.md`                     | `agents/ce-maintainability-reviewer.agent.md`                                                  |
| `agents/review/plugin-contract-reviewer.md`                     | `agents/ce-api-contract-reviewer.agent.md`                                                     |
| `agents/review/project-compliance-reviewer.md`                  | `agents/ce-project-standards-reviewer.agent.md`, `agents/ce-maintainability-reviewer.agent.md` |
| `agents/review/project-standards-reviewer.md`                   | `agents/ce-project-standards-reviewer.agent.md`                                                |
| `agents/review/reliability-reviewer.md`                         | `agents/ce-reliability-reviewer.agent.md`                                                      |
| `agents/review/thermonuclear-reviewer.md`                       | `agents/ce-adversarial-reviewer.agent.md`                                                      |
| `commands/review/review-all.md`                                 | `skills/ce-code-review/SKILL.md`                                                               |
| `commands/review/review-pr.md`                                  | `skills/ce-code-review/SKILL.md`                                                               |
| `skills/pr-review-workflow/SKILL.md`                            | `skills/ce-code-review/SKILL.md`                                                               |
| `skills/pr-review-workflow/references/compact-return-schema.md` | `skills/ce-code-review/SKILL.md`                                                               |

These files say in their own text that they are adapted from upstream at the
later commit `b405537`, under the same license:

| File in this plugin                           | Upstream source, or the name the file gives         |
| --------------------------------------------- | --------------------------------------------------- |
| `agents/review/comment-reviewer.md`           | `comment-reviewer`                                  |
| `agents/review/previous-comments-reviewer.md` | `previous-comments-reviewer`                        |
| `agents/review/test-value-reviewer.md`        | `test-value-reviewer`                               |
| `references/review-pr/themes.md`              | `skills/ce-code-review/references/finish-review.md` |

Three more files name upstream as their source. `references/resolve/clusters.md`
(pull request #480) and `references/resolve/dispositions.md` (pull request #461)
are adapted from it as of `e5b397c9`.
`references/review-pr/settled-decisions.md` refers to `ce-code-review` and
records no commit.

Both `agents/review/thermonuclear-reviewer.md` and
`skills/yellow-thermonuclear-review/SKILL.md` include a variant of the
compact-return schema credited above. The skill also adapts material from Cursor
and carries its separate MIT notice in `SKILL.md`.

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
