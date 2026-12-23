---
'yellow-core': patch
---

`/flow:review` no longer gives up on a branch when a read of GitHub, the remote
or the provider fails right before a commit: nothing is recorded, and the check
runs once more. A stop that is recorded while Git can't be read now says what
could not be read, and the tree counts as unfinished until the new files can be
listed. A remote that uses an SSH alias of another host is no longer taken for
the repository of the pull requests. New files of a fix that was never committed
or stopped now keep the tree unfinished at the end.
