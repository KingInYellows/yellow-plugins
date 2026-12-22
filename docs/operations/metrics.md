# CI Metrics

`scripts/export-ci-metrics.sh` writes one Prometheus text file per CI job. These
are the only metrics this repository produces. Claude Code handles plugin
install, update and uninstall, so nothing here measures them.

## CI Validation Metrics

| Metric                                | Type    | Meaning                                |
| ------------------------------------- | ------- | -------------------------------------- |
| `yellow_plugins_ci_duration_seconds`  | gauge   | How long the stage took, in seconds    |
| `yellow_plugins_ci_validations_total` | counter | Always `1` per run; sum it across runs |
| `yellow_plugins_ci_timestamp_seconds` | gauge   | Unix time when the metric was written  |

All three carry the same labels:

- `stage`: `lint`, `unit_test`, `integration_test`, `schema_validation`,
  `contract_drift`, `security_audit` or `build`. Other names are accepted if
  they match `^[a-zA-Z][a-zA-Z0-9_]*$`.
- `status`: `success`, `failure` or `cancelled`.
- `target`: the `validate-schemas` matrix target. Only `schema_validation` sets
  it.

The budget is 60 seconds for each `schema_validation` target (CRIT-021).

## Where the files go

Jobs write to `.ci-metrics/*.prom`. The upload steps and the 60-second check in
`report-metrics` do nothing while `CI_UPLOAD_ARTIFACTS` is `'false'` in
`validate-schemas.yml`. See [ci.md](./ci.md) for artifact names and retention.

The script prints to standard output, so redirect it to a file. To emit a metric
for a new stage:

```bash
mkdir -p .ci-metrics
./scripts/export-ci-metrics.sh custom_stage success target=custom \
  >| .ci-metrics/custom_stage.prom
```
