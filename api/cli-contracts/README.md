# CLI Contracts

JSON Schemas for a marketplace CLI (`install`, `update`, `rollback`,
`uninstall`, `browse`, `search` and `info`) that was designed but never built.
Claude Code handles these operations, and no code in this repository reads the
schemas.

CI still checks that each file is valid JSON (the `contracts` target of
`validate-schemas` and the `contract-drift` job).
