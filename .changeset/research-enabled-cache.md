---
'yellow-core': patch
---

Skip Context7 cache reads and writes when yellow-research is disabled or
its status is unknown. Preserve literal backslashes in registry paths and
use the inline plugin's own cache for source installs.
