# Changelog

## v0.1.0 - 2027-01-01

First release.

- `calculateCost`: per-call pricing with disjoint input, output, cache-read,
  cache-write and reasoning token buckets, flagged fallback prices, and
  batch discount support.
- `PricingRegistry` and `parsePricingJson`: bring your own pricing as JSON,
  no stale built-in price table.
- `summarizeUsage`: roll up logged calls by model and day, with cache hit
  rate per model.
- `checkBudget`: ok / warning / exceeded against a USD limit.
- CLI: `calc`, `summarize` and `models`, with `--json` output and env-var
  defaults for scheduled jobs.
- Dockerfile, CI on Node 20 and 22, example pricing and usage files.
