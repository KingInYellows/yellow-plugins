---
title: Preserving a correction limit across concurrent and resumed hook calls
date: 2026-12-13
category: security-issues
track: knowledge
problem:
  Concurrent PostToolUse processes can emit duplicate corrections if each relies
  on local state or an evicted session marker.
tags: [posttooluse, session-budget, concurrency, filesystem, privacy]
components:
  - scripts/hooks/fenced-shell.js
---

# Preserving a correction limit across concurrent and resumed hook calls

The candidate in `scripts/hooks/fenced-shell.js` may return one correction of up
to 512 UTF-8 bytes per session. A process-local flag disappears after each edit.
Checking for a marker and writing it in separate steps lets two edits claim the
same correction. Deleting old entries automatically can grant a second
correction when a session resumes.

## Claim only a necessary correction

Check the event, file snapshot and actual violation first. A stable file can
already contain a later edit when the hook starts. Replay the edit against the
host's original text and require an exact match to disk. Map retained lines
through the edit before matching repeated findings. Otherwise a duplicate
inserted above an existing example can spend the correction on the old one.
Leave the correction available when the target occurrence is ambiguous.

Derive the private cache path from the OS account's home directory. Reject
linked directories, paths overlapping the project, unowned directories, shared
write access on parents and any access by others on the cache directory.
Environment overrides and project data cannot choose the storage path.

Hash the validated host session ID with SHA-256. Use the hex digest as the name
of an empty mode-0600 marker. Exclusive creation in the mode-0700 directory
decides which process may emit the hint. This stores no source text, file paths
or raw session IDs. A crash after claiming can suppress a hint. The correction
is advisory and the full shell validator still runs.

The account, local filesystem and checkout must be trusted and stable. Node's
path checks cannot prevent a concurrent directory swap by another process with
the same account. A missing or unsafe cache suppresses the suggestion and leaves
the edit in place.

## Bound capacity without evicting a live session

Check capacity before claiming and again after creating the marker. Different
sessions can race for the final slot. A losing process rolls back only its own
unspent claim. No shared lock survives a crash. The 1,024-entry limit governs
new claims. Two processes can both see 1,023 entries and create markers. If both
stop before rollback, 1,025 entries remain. The handler cannot tell a
provisional marker from a spent claim. At or above capacity, new sessions
receive a diagnostic on stderr and existing entries stay intact. Retire enough
known sessions to leave fewer than 1,024 entries before retrying.

Only retire a marker when the corresponding session can no longer resume. Verify
the digest against the exact session ID without a trailing newline. Check that
the marker is an empty, user-owned regular file. Keep every entry whose purpose
or ownership is uncertain. See the
[recovery instructions](../../../scripts/eval/prompt-hooks/README.md#session-budget-and-recovery)
and the concurrency, capacity and path checks in
`scripts/eval/prompt-hooks/fenced-shell.bats`.
