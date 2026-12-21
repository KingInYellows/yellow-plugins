# Incident Postmortem Template

Copy this file for each P0 or P1 incident and fill in the brackets. See the
[Operational Runbook](./runbook.md) for response steps.

## Metadata

| Field             | Value                                                |
| ----------------- | ---------------------------------------------------- |
| **Incident ID**   | [INC-YYYY-NNN]                                       |
| **Date**          | [YYYY-MM-DD HH:MM UTC]                               |
| **Severity**      | [P0 / P1 / P2 / P3]                                  |
| **Affected**      | [CI validation, release workflow, marketplace, etc.] |
| **Duration**      | [Detection to resolution]                            |
| **Author**        | [Name]                                               |
| **Issue and fix** | [Links to the tracking issue and the fix PR]         |

| Level  | Impact                      | Example                                           |
| ------ | --------------------------- | ------------------------------------------------- |
| **P0** | Everyone is blocked         | Claude Code rejects the marketplace on install    |
| **P1** | Serious, but has workaround | CI is blocked, or one plugin fails to install     |
| **P2** | Limited or degraded         | A validation target runs over its 60-second limit |
| **P3** | Minor                       | Documentation is out of date                      |

## Summary

[Two or three sentences: what happened, who it affected, and how it was fixed.]

## Timeline

| Time (UTC) | Event                 | Notes                  |
| ---------- | --------------------- | ---------------------- |
| [HH:MM]    | Detected              | [How it was noticed]   |
| [HH:MM]    | Root cause identified | [What showed it]       |
| [HH:MM]    | Fix applied           | [What changed]         |
| [HH:MM]    | Fix verified          | [How it was confirmed] |

## Impact

- **Users affected:** [Number, or which plugins and versions]
- **What failed:** [Commands, workflows or releases]
- **Workaround:** [Yes or no, and what it was]
- **Evidence:** [CI run links, log excerpts]

## Root cause

[The technical or process failure behind the incident. Keep asking why until the
answer is something you can change.]

**Contributing factors:**

- [Anything that made it more likely, or slower to find]

## What went well

- [Item]

## What went poorly

- [Item]

## Action items

| Action   | Owner  | Issue  | Due          |
| -------- | ------ | ------ | ------------ |
| [Action] | [Name] | [Link] | [YYYY-MM-DD] |
