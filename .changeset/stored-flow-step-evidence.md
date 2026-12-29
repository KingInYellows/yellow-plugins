---
'yellow-core': patch
---

Read completed `/flow:work` steps from the original commits. Local Git
replacement refs and trailer aliases can no longer hide a recorded step or add a
false one. Keep Git's comment marker when reading trailers in isolation.
