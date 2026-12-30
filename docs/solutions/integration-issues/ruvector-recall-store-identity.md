---
title: 'RuVector session recall needs a physical store identity'
date: 2026-12-29
category: integration-issues
track: bug
problem: 'A recall refresh could cache memories from a replacement store.'
tags: [yellow-ruvector, session-start, cache, stat, inode]
---

# RuVector session recall needs a physical store identity

## Symptoms

A new session has no cached memories. A first session for a new key is expected
to start cold. Repeated cold starts with `store identity unavailable` on stderr
mean the hook skipped both the cache read and its background refresh. An empty
cache cannot fix a missing birth timestamp.

## When the store changes during recall

A background worker chooses its cache name before starting recall. If the store
changes before the CLI reads it, the result can contain the replacement's
memories. Restoring the original store then exposes those memories on its next
cache hit.

The CLI finds `.ruvector` from its working directory. A worktree link that
points through an alias can reach the right store during both checks and a
different one during recall. The outer link and physical store may never change.
Before taking the shared stamp, require a real directory or a link whose text is
the physical store's absolute path. Check the link in the worker as well. A
relative or indirect link still allows a validated cache read. Check the path
before touching the shared stamp. Only the launcher holding the publication lock
may remove an invalid stamp. Use the main checkout or a worktree with a direct
link to refresh the cache.

When a refresh is due, the launcher replaces the `.refresh` stamp before
starting the worker. A failed worker check leaves the prior cache and the new
launch stamp in place. The normal 60-second retry interval starts at launch.

Before and after the CLI runs, the worker requires the original physical path
and complete cache key. It also compares device, inode, status change time and
modification time for the store directory, its parent and any worktree link. A
link change alone can indicate a temporary swap. Moving the physical store away
and back can change both the directory and its parent. Moving the whole checkout
instead can leave the store untouched while the absolute worktree link briefly
reaches another store. A linked worktree can also sit outside a moved ancestor
of the main checkout. Include every directory up the target path in the same
bounded `stat` call. Check each ancestor for a change of identity or a move
while allowing ordinary entry changes in shared directories such as `/tmp`.

A rename can change a directory's status change time without changing its
modification time. Discard that refresh. An atomic file replacement inside the
store or beside it normally updates both times on just one directory and can
still publish. A metadata change or writes in both directories may discard one
good refresh. These observations never enter the persistent key.

The checks sample the filesystem. They cannot detect a temporary swap that
leaves identical metadata, for example on a filesystem with coarse timestamps. A
concurrent write can also mask a move, and a change can occur between the final
check and the atomic cache rename.

## When a successful refresh leaves the next session cold

A CLI can return two valid JSON documents. Parsing them one at a time would
replace the cache with a stream that the next session rejects. Require one
object with a results array. Measure the serialized UTF-8 bytes after dropping
unused fields and adding the cache version. Include the final newline in the
65,536-byte limit. Check both sides of that limit with multibyte content and
verify the next session can still read the last good result.

Two refreshes can finish in reverse order. Keep the launch stamp open in the
worker. Compare that file with the current stamp while holding the same lock
used to replace the stamp. An atomic rename changes the file identity even if
both launches have identical timestamps. Open the stamp under the lock, then
release the lock before starting the worker. Otherwise a fast publisher can lose
its own result while the launcher records the install lease.

On platforms where `/dev/fd/8` identifies a device, comparing its path with the
stamp can reject every refresh. The detached worker uses Node to compare the
open descriptor's device and inode with those of the current regular stamp. Use
integer precision and refuse symlinks. If the descriptor path resolves to the
open regular file, Bash can compare the paths directly with `-ef`.

A second launcher can find a fresh stamp under the lock and skip the refresh.
The launcher never waits for a busy lock. A detached publisher that finds it
busy retries once after 0.2 seconds, then checks its pinned stamp under the lock
before publishing. If the lock remains busy, keep the prior cache.

This ordering applies only to workers using the shared lock and stamp check.
During a live upgrade a worker from an older version can still write the same v2
cache without either check. Let earlier refreshes finish before upgrading if
publication order matters.

A publisher can pause between the stamp check and the rename. Age cannot prove
it has stopped. Use a nonblocking `flock` on a persistent regular file. Open it
for reading and writing without truncation because an exclusive lock on NFS
requires write access. Keep the descriptor open through the rename. Keep the
portable watcher’s sleep from inheriting the lock descriptor. Without `flock`,
create an exclusive directory at the same path and never reclaim it by age.
Record the host, process id and a nonce in it, and reclaim it only when that
process on this host has exited. Take a marker directory named after that owner
first and read the owner again, so a late reclaimer cannot remove a successor's
lock. A directory with no readable owner, or a file on a system that has lost
`flock`, still prevents further refreshes. Stop all users of the cache before
moving such a lock aside.

## What distinguishes stores

Replacing a directory can reuse its device and inode within the same second.
Moving the old directory aside hides this case because its inode remains
allocated. Ordinary writes can change a directory's modification time while its
birth time stays fixed.

`plugins/yellow-ruvector/hooks/scripts/lib/resolve.sh` keeps the physical path
checksum, device, inode and full birth timestamp in the v2 key. It checks the
physical directory because a trailing slash can make a symlink pass a directory
test. Check the ranges of the GNU month, day and time fields even when `stat`
exits successfully. Verify the 32-bit CRC range and the exact input byte count
from `cksum`. Bash needs the C locale to count bytes in a UTF-8 path.

SessionStart limits each store existence check that follows a link and each
physical directory lookup to 0.2 seconds. Give Git's root lookup and the
combined Git discovery for link repair a 0.2-second budget each. Only the hook
can create a link after discovery succeeds. On timeout, keep both missing and
dangling links unchanged. The MCP launcher still uses its ordinary checks.

The launcher checks an expired stamp before taking the launch lock and again
under it. Check the stamp type and modification time together within each
0.2-second probe. A missing or invalid stamp permits replacement under lock. A
timeout keeps the stamp and returns warm context. Skip busy locks without
looking up their inode or timestamp.

A process blocked in the filesystem can outlive both TERM and KILL. SessionStart
reads probe results through a private pipe. The sender closes the hook's stderr
and reports a complete result only after the budgeted call returns. The receiver
gives up after one second even if the process is still blocked. Only read-only
checks can use this fallback. Include the compatibility check for the timeout
utility itself. If that check hangs, continue with the portable watcher.

Silence diagnostics inside the worker. A temporary redirection around a shell
function can leave a saved copy of stdout or stderr in its subshells. The hook
process can then exit on time while the caller still waits for the pipe to
close. Capture both streams through pipes in the deadline test. Exercise the GNU
identity lookup, the BSD fallback and the physical store lookup separately.

The detached sweep checks its own session directory. An absent or rejected store
stays quiet. A timed-out probe, including Git's lookup of a linked store's main
worktree, skips both jobs, warns once and allows the session immediately.
Changing into the project or testing the provenance file could hit the same
stalled mount again. A project-local `TMPDIR` can also stall before the timer
starts. Foreground watchers use private directories in `/tmp` and leave the
CLI's `TMPDIR` unchanged. The deadline covers the lookup. Creating the watcher
directory still needs a responsive `/tmp`. After a successful lookup the later
key check revalidates the path. Use builtins for each bounded lookup. The
separate link check replaces its process with `readlink` when needed. Apply
timeouts to `stat` and `cksum` directly. Without `pgrep`, the portable watchdog
can stop a shell function while a child utility keeps running.

During refresh, place the watchdog's private directories under the validated
recall cache. The concurrent cleanup job keeps its own temporary directories
inside the session directory after confirming its physical path. If either job
used a checkout-root `TMPDIR`, cleanup could change the store parent's
timestamps between snapshots. A simultaneous ordinary store write would then
look like a swap. The CLI keeps the caller's `TMPDIR`. The separate refresh
stamp mtime check keeps its existing behavior.

GNU `stat` emits UTC text with nine fractional digits. BSD `stat` emits
fractional epoch seconds. The persistent key requires a positive birth time on
BSD. Directory observations accept zero and negative modification or change
times, including a checkout restored with its mtime set to the epoch. Converting
both to whole seconds would alias replacements. A changed device ID could be a
different store at the same path. Keep the keys distinct in both cases. Each
unseen key costs one cold start and can trigger another refresh. Earlier files
may still belong to an active session and are left in place.

## How to verify

Use the `recall keys` cases in `plugins/yellow-ruvector/tests/resolve.bats` and
the cache cases in `plugins/yellow-ruvector/tests/session-start.bats`. The
fixtures hold device and inode fixed and change the birth time by one
nanosecond. They also switch timestamp formats and change only the device. For
each new identity, the first read should be empty even with a warm prior cache.
The next read should see the new data. This second check catches accidental
reuse of the prior refresh stamp.

For the detached worker, swap the store while a fake recall is running. Try
leaving it swapped and restoring it before the CLI returns. Repeat with a linked
worktree and replace only the link, then move and restore the main checkout with
the link unchanged. When a change is detected, compare the prior cache byte for
byte. A failed key lookup after a successful CLI read should also keep the old
cache and the stamp seen at launch.

When the initial key lookup fails for a validated store,
`plugins/yellow-ruvector/hooks/scripts/session-start.sh` returns allow JSON,
retains any provenance warning and emits one fixed diagnostic on stderr. The
hook neither reads cached memories nor launches a refresh for an uncertain key.
