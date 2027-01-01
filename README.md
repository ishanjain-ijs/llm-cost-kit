# llm-cost-kit

Compute LLM costs correctly across providers, including the token buckets
that quietly break cost dashboards: cache reads, cache writes, reasoning
tokens and batch discounts.

Born from a real bug class: when cached input tokens get priced at the full
input rate, a dashboard can overstate spend by an order of magnitude on
cache-heavy traffic. This kit makes the buckets explicit so that cannot
happen silently.

## Why no built-in price table?

Prices change often and differ by contract, region and tier. A stale
built-in table is worse than none, so you supply pricing as JSON and keep it
next to your deployment config. See `examples/pricing.example.json`
(illustrative numbers, replace them with your provider's).

## The one rule: buckets are disjoint

If a provider reports 10,000 input tokens of which 8,000 were cache reads,
pass `inputTokens: 2000` and `cacheReadTokens: 8000`. Never count the same
token in two buckets.

## Library

```ts
import { PricingRegistry, calculateCost, summarizeUsage, checkBudget } from "llm-cost-kit";

const registry = new PricingRegistry([
  {
    model: "my-model",
    provider: "my-provider",
    inputPerMillion: 3,
    outputPerMillion: 15,
    cacheReadPerMillion: 0.3,
    cacheWritePerMillion: 3.75,
    reasoningPerMillion: 15,
  },
]);

const cost = calculateCost(registry.get("my-model"), {
  inputTokens: 2000,
  cacheReadTokens: 8000,
  outputTokens: 500,
});
console.log(cost.totalUsd); // 0.0159

const summary = summarizeUsage(registry, [
  { model: "my-model", timestamp: "2027-01-01T10:00:00Z", usage: { inputTokens: 2000, outputTokens: 500 } },
]);
console.log(checkBudget(summary.totalUsd, 10).status); // "ok"
```

Missing cache or reasoning prices fall back to the input or output price,
and the fallback is flagged on each cost line (`usedFallbackPrice`) so you
can warn instead of silently mispricing. Batch calls take a
`batchDiscountPercent` (50 for the usual half-price batch tier).

## CLI

```bash
npm install
npm run build

node dist/cli.js calc --pricing examples/pricing.example.json \
  --model example-large --input 2000 --cache-read 8000 --output 500

node dist/cli.js summarize --pricing examples/pricing.example.json \
  --file examples/usage.example.jsonl --budget 10

node dist/cli.js models --pricing examples/pricing.example.json
```

Add `--json` to `calc` or `summarize` for machine-readable output.
`LLM_COST_KIT_PRICING_FILE` and `LLM_COST_KIT_BUDGET_USD` set defaults so
scheduled jobs do not need flags. See `.env.example`.

Usage files are JSONL, one call per line:
`{"model": "...", "timestamp": "...", "batch": false, "usage": {...}}`

## Develop

```bash
npm install
npm test          # node:test via tsx, 18 tests
npm run typecheck
npm run build
```

## Deploy

This is a library and CLI, not a server, so "deploying" means running it as
a scheduled job or one-off task wherever your usage logs live.

Docker:

```bash
docker build -t llm-cost-kit .
docker run --rm -v "$PWD/examples:/data:ro" llm-cost-kit \
  summarize --pricing /data/pricing.example.json --file /data/usage.example.jsonl --budget 10
```

Railway / Fly.io: point the service at this repo, it builds from the
Dockerfile. Set `LLM_COST_KIT_PRICING_FILE` and `LLM_COST_KIT_BUDGET_USD`,
mount or bake in your pricing and usage files, and run it as a cron /
scheduled machine. Exit code 0 means the report ran; parse `--json` output
if you want to alert on `budget.status`.

No secrets are needed: the tool never calls a provider API. It only reads
the pricing and usage files you give it.

## Roadmap

- Provider pricing presets with source and date, refreshed deliberately
- GitHub Action that comments estimated cost on prompt-change PRs
- npm publish

## License

MIT
