---
'yellow-cursor': patch
---

Keep an unresolved launch's record until its own run settles it, so a follow-up,
an archive or the cancel of another run can no longer free its key for a second
launch. A follow-up now gets its own record beside an unresolved launch, and one
that reuses that launch's key is refused before it is sent. A launch keeps only
an agent ID that the other commands accept, and wrongly typed optional fields
from Cursor are dropped.
