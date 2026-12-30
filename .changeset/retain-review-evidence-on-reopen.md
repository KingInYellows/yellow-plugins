---
'yellow-review': patch
---

Keep pending findings and applicable dismissals when a PR reopens after
`export-yield`. Count only the current review period in the next archive. Block
a clean merge verdict after a failed record write or damaged review marker.
Record the request before appending so an interruption cannot expose a partial
batch as complete. Preserve any `.blocked` file until recovery verifies the
store. Retry an interrupted write with its original inputs. The ledger verifies
and saves any partial batch before retrying, so a completed row is counted once.
Committed observations can retry after Ctags recovers when the original
findings, their grouping and their ledger matches agree. An unverifiable
dismissal keeps the batch incomplete until the ledger can recheck it.

The merge checker recognizes a storage failure even if only the guard remains.
An empty review must save evidence of zero rows before it can complete.

Preserve older archives and require the matching receipts before advancing a
reopened ledger. Plain prune repairs a torn final record but refuses unreadable
records. Only explicit `prune --discard-yield` waives their counts. Missing
history, archive or tool failures still block deletion. Upgrade all writers
sharing a clone together, since older versions can erase retained findings on
reopen.

When an older archive requires counting a repaired copy, use its retained length
so retry and reopen can finish repairing the original log. Reject stale export
receipts before they can hide a later review or let prune delete it without
archiving its counts.
