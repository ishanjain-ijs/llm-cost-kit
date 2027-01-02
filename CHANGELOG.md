# Changelog

## v0.2.0 - 2027-01-02

- `validatePricing`: catch duplicate models, negative or non-finite prices,
  cache reads priced above input, missing sources and stale `updatedAt`
  dates before they corrupt a cost report. New `updatedAt` field on pricing
  entries.
- `compareModels`: price the same token usage on every registered model,
  ranked cheapest first with deltas and savings.
- CLI: `validate` and `compare` commands, `--format markdown` on `summarize`
  and `compare` for pull request comments and job summaries.
- GitHub Action (`action.yml`): validate pricing and write a markdown cost
  summary to the job summary in CI.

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
