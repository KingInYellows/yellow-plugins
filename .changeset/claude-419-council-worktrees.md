---
'yellow-council': patch
---

Fix `/council` in git worktrees: Step 4 and the synthesis, report and save steps
now keep `council-state.tsv` and `council-synth.state` in the checkout's own git
dir (`git rev-parse --absolute-git-dir`) instead of `$GIT_ROOT/.git/`, which is
a file in a linked worktree and failed with "Not a directory".
