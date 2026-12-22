---
'yellow-ci': patch
---

`/ci:setup-self-hosted` now asks for approval itself. The `runner-assignment`
agent could not reach the user, so it returns recommendations and no longer has
`Edit`. The command previews the exact `runs-on` changes, asks, and applies only
the approved rows, skipping any job that changed since the preview.
