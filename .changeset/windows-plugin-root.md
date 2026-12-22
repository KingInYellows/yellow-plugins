---
'yellow-core': patch
---

Accept a Windows drive path for the plugin folder in `/setup:all` and
`/statusline:setup`. Both commands stopped without a message on native Windows.
A path they can't use now gets an error that names the problem.
