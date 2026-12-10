# Usage attribution snapshot, 2026-12-10

Snapshot for roadmap item R0.2 (CLAUDE-303): what `/usage` and `/context` report
on the maintainer's main workstation, and which parts take the largest share.

`/usage` attribution covers one machine only. It is an approximate, client-side
estimate, not a bill, and its shares overlap, so they do not add up to 100%.

## What it shows

- MCP servers are the largest named share on the Windows install: 56% of
  seven-day usage, at 88k tokens per request.
- No yellow plugin appears in the Windows top lists. In WSL on the same PC,
  yellow-core leads with 76%, but of only 10 requests.
- This was not an evenly spread week. Requests fall on four UTC dates, and
  `/usage` puts 1,965 of the 2,493 (79%) in its own rolling last-24-hours
  window. Treat it as a first reading, not as a normal week.

## Usage, last seven days

Read on 2026-12-10 at about 15:30 UTC with `claude -p "/usage"`.

| Environment    | Claude Code | Requests | Sessions | Largest shares                                                                                  |
| -------------- | ----------- | -------: | -------: | ----------------------------------------------------------------------------------------------- |
| Native Windows | 2.1.341     |    2,493 |       34 | MCP servers 56%; sessions active in 8 or more separate hours 27%; parallel sessions 12%         |
| WSL, same PC   | 2.1.335     |       10 |        1 | yellow-core 76%, of which the `staging-reviewer` subagent 74%; MCP servers 23%, 58k per request |

Windows breakdown by the four attribution types:

| Type        | Reported                                                                                              |
| ----------- | ----------------------------------------------------------------------------------------------------- |
| MCP servers | claude-in-chrome 16%, two servers the Claude app adds for project threads 12% and 6%, computer-use 2% |
| Plugins     | One personal plugin 1%                                                                                |
| Skills      | One personal skill 1%                                                                                 |
| Subagents   | None listed                                                                                           |

Requests per UTC date, counted from the Windows transcripts: 408 on December 3,
120 on December 4, 1,136 on December 9 and 836 on December 10 up to 15:27 UTC.

Both environments reported 39% of the weekly limit used for all models and 3%
for Fable, about one day into a week that resets on December 16. That figure is
for the account, not the machine, and covers a partial week.

## Prompt cache

The non-interactive `/usage` output has no `Prompt cache (main)` line. This
figure is calculated from the Windows transcripts instead, so it may differ from
the one `/usage` shows in a terminal.

| Requests | Uncached input | Cache write | Cache read | Cache read share of input |
| -------: | -------------: | ----------: | ---------: | ------------------------: |
|    2,500 |          5,620 |      24.98M |    661.26M |                     96.4% |

The table and the per-date counts cover 2026-12-03T15:27:00Z (included) to
2026-12-10T15:27:00Z (excluded). Each request is counted once. `/usage` reported
2,493 requests at its own reading; why the two differ was not established.

## Context of a fresh session

Native Windows, `claude -p "/context"`, total 109.3k tokens. All yellow plugins
were enabled except gt-workflow, because only one stacked-PR provider may be
enabled at a time.

| Category                | Tokens |
| ----------------------- | -----: |
| System tools            |  28.4k |
| Messages                |  20.8k |
| MCP server instructions |  16.2k |
| MCP tools               |  15.8k |
| Custom agents           |  13.5k |
| Skills                  |   9.9k |
| System prompt           |   2.9k |
| Memory files            |   2.0k |

Deferred tools are listed separately and are not part of that total: 648.4k for
MCP tools and 22.9k for system tools.

| Listing       | Yellow plugins          | All other sources       |
| ------------- | ----------------------- | ----------------------- |
| Custom agents | 80 agents, about 9.5k   | 18 agents, about 4.0k   |
| Skills        | 183 entries, about 4.4k | 273 entries, about 8.8k |

The skill rows are per-entry estimates. They add up to about 13.2k, more than
the 9.9k the category table reports for skills, so use them for proportion only.

## Not captured

- The `/doctor` skill-listing estimate. Run without a terminal, `/doctor`
  returned a partial checkup with no figure. It needs an interactive session.
- Other machines and cloud sessions. The attribution above leaves them out.
- A normal week. Repeat the reading after one.

## Repeat it

Run `claude -p "/usage"` and `claude -p "/context"` from PowerShell or a Linux
shell. Git Bash on Windows rewrites the leading slash into a path, so set
`MSYS_NO_PATHCONV=1` there. Run `/doctor` in an interactive session.

The cache table and the per-date counts cover main sessions only. Read every
`*.jsonl` file under `~/.claude/projects/`, including subdirectories but not any
directory named `subagents`. To replay this snapshot, use the window given under
"Prompt cache" on the same machine, while those transcripts still exist. For a
new one, pick an exact seven-day window and record it.

1. Keep `assistant` entries whose `timestamp` is in the window, start included
   and end excluded. Skip entries with `isSidechain: true`, which belong to
   subagents, entries whose `message.model` is `<synthetic>`, entries without
   `message.usage`, and entries with neither a `requestId` nor a `message.id`.
2. Keep one entry per `requestId`, or per `message.id` where that is missing:
   the one with the latest `timestamp`. On equal timestamps, take the one whose
   file path sorts last, then the highest line number.
3. Sum `input_tokens`, `cache_creation_input_tokens` and
   `cache_read_input_tokens` from `message.usage`. The cache read share is the
   third divided by the sum of all three.
4. Count the kept entries by the UTC date of their `timestamp`.

This window had no subagent requests, and no request appeared in two files.
