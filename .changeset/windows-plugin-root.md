---
'yellow-core': patch
---

Accept a Windows drive path for the plugin folder in `/setup:all` and
`/statusline:setup`. Both commands stopped without a message on native Windows.
A plugin path that isn't absolute now gets an error that names it.
