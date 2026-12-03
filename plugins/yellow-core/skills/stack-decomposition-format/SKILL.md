---
name: stack-decomposition-format
# prettier-ignore
description: "Format contract for a plan's ## Stack Decomposition and ## Stack Progress sections, shared by stack-decompose, gt-stack-plan and /flow:work. Use when writing or parsing either section."
user-invocable: false
---

## What It Does

Defines the machine-readable format of the `## Stack Decomposition` section in a
plan document. Two skills write it: yellow-core's `stack-decompose` (any
provider) and gt-workflow's `gt-stack-plan` (Graphite). yellow-core's
`flow:work` reads it to build the stack bottom-up through the enabled stacked-PR
provider. Producers and the consumer must agree on this format exactly; it is a
contract, not free-form prose.

yellow-core's copy of this skill is canonical. gt-workflow ships a copy with the
same body for Codex, which cannot reach yellow-core's skills;
`tests/integration/stack-decomposition-contract.test.ts` fails when the copies
drift.

## When to Use

- Writing a `## Stack Decomposition` section (`stack-decompose` Step 3,
  `gt-stack-plan` Phase 3).
- Parsing a `## Stack Decomposition` section (`flow:work` Phase 1 step 2a).
- Reading or writing the companion `## Stack Progress` section that tracks
  execution.

## Usage

### Section Structure

The producer appends the section to the plan document. It uses structured
markdown with one numbered `###` subsection per stack item.

```markdown
## Stack Decomposition

<!-- stack-topology: linear -->
<!-- stack-trunk: main -->

### 1. feat/branch-slug-one

- **Type:** feat
- **Description:** Short description of what this PR does
- **Scope:** path/to/file1.ts, path/to/file2.ts
- **Tasks:** 1.1, 1.2, 1.3
- **Depends on:** (none)
- **Linear:** ENG-123

### 2. fix/branch-slug-two

- **Type:** fix
- **Description:** Short description of what this PR does
- **Scope:** path/to/file3.ts
- **Tasks:** 2.1, 2.2
- **Depends on:** #1
- **Linear:** ENG-124
```

### Fields

Each stack item heading uses the format `### N. type/branch-name`, where N is
the stack position (1-indexed, 1 at the base) and `type/branch-name` is the
branch name. A Graphite producer may prepend the `.graphite.yml` branch prefix.

| Field           | Required | Format                     | Description                                                    |
| --------------- | -------- | -------------------------- | -------------------------------------------------------------- |
| **Type**        | Yes      | Conventional commit prefix | `feat`, `fix`, `refactor`, `docs`, `test`, `chore`, etc.       |
| **Description** | Yes      | Single line                | One-line summary used as PR title                              |
| **Scope**       | Yes      | Comma-separated paths      | Files or directories this item touches                         |
| **Tasks**       | Yes      | Comma-separated IDs        | Plan task IDs from `## Implementation Plan` (e.g., `1.1, 1.2`) |
| **Depends on**  | Yes      | `(none)` or `#N` refs      | Prerequisite items by number                                   |
| **Linear**      | No       | Issue ID                   | Linear issue identifier (e.g., `ENG-123`)                      |

### HTML Comment Metadata

Placed immediately after the `## Stack Decomposition` heading, before the first
item.

| Comment          | Required | Values                        | Description                                |
| ---------------- | -------- | ----------------------------- | ------------------------------------------ |
| `stack-topology` | Yes      | `linear`, `parallel`, `mixed` | How items relate to each other             |
| `stack-trunk`    | Yes      | Branch name                   | Base branch for the stack (usually `main`) |

### Topologies

The examples show dependency relationships in shorthand. Real output uses the
full field format from Section Structure above.

#### Linear

Each item depends on the previous one. `flow:work` creates each branch on top of
the last.

```markdown
<!-- stack-topology: linear -->
<!-- stack-trunk: main -->

### 1. feat/auth-types → Depends on: (none)

### 2. feat/auth-middleware → Depends on: #1

### 3. feat/auth-routes → Depends on: #2
```

#### Parallel

Items are independent and all branch off trunk. `flow:work` starts each branch
from trunk.

```markdown
<!-- stack-topology: parallel -->
<!-- stack-trunk: main -->

### 1. docs/update-readme → Depends on: (none)

### 2. fix/lint-warnings → Depends on: (none)

### 3. test/add-coverage → Depends on: (none)
```

#### Mixed

Some items are stacked and others are parallel; `Depends on` gives the graph.
`mixed` is defined for forward compatibility only: `flow:work` runs `linear` and
`parallel`, so a producer offers to reorder a mixed graph into one of those
before writing it.

```markdown
<!-- stack-topology: mixed -->
<!-- stack-trunk: main -->

### 1. feat/core-types → Depends on: (none)

### 2. feat/core-logic → Depends on: #1

### 3. feat/api-routes → Depends on: #2

### 4. docs/migration-guide → Depends on: (none)
```

### Standalone Invocation

When `gt-stack-plan` runs without a plan file path, it writes the whole
`## Stack Decomposition` section to `.gt-stack-plan.md` in the repository root.
That file uses the same format and `flow:work` can read it.

### Idempotency

If the plan already has a `## Stack Decomposition` section, the producer
replaces it entirely rather than appending a second one. Everything before and
after the section is kept.

### Progress Tracking

When `flow:work` executes a stack, it writes a `## Stack Progress` section after
`## Stack Decomposition`:

```markdown
## Stack Progress

<!-- Updated by flow:work. Do not edit manually. -->

- [x] 1. feat/branch-slug-one (completed 2026-03-10)
- [ ] 2. feat/branch-slug-two
- [ ] 3. fix/branch-slug-three
```

On resume, `flow:work` reconciles this section against `git` and `gh` evidence
(Phase 1 step 4a) before it builds anything, for either provider.
