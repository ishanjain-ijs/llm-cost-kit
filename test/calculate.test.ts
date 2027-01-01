import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateCost, formatUsd, roundUsd } from "../src/calculate.js";
import { PricingRegistry, parsePricingJson } from "../src/pricing.js";
import type { ModelPricing } from "../src/types.js";

const pricing: ModelPricing = {
  model: "example-model",
  provider: "example",
  inputPerMillion: 3,
  outputPerMillion: 15,
  cacheReadPerMillion: 0.3,
  cacheWritePerMillion: 3.75,
  reasoningPerMillion: 15,
};

test("prices input and output tokens per million", () => {
  const result = calculateCost(pricing, { inputTokens: 1_000_000, outputTokens: 100_000 });
  assert.equal(result.totalUsd, 3 + 1.5);
  assert.equal(result.totalTokens, 1_100_000);
});

test("cache reads are not charged at the full input price", () => {
  const result = calculateCost(pricing, {
    inputTokens: 2_000,
    outputTokens: 0,
    cacheReadTokens: 8_000,
  });
  const cacheLine = result.lines.find((l) => l.bucket === "cacheRead");
  assert.equal(cacheLine?.pricePerMillion, 0.3);
  assert.equal(cacheLine?.usedFallbackPrice, false);
  assert.equal(roundUsd(result.totalUsd), roundUsd(0.006 + 0.0024));
});

test("missing cache and reasoning prices fall back and are flagged", () => {
  const bare: ModelPricing = { model: "bare", inputPerMillion: 2, outputPerMillion: 8 };
  const result = calculateCost(bare, {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 1_000_000,
    reasoningTokens: 1_000_000,
  });
  assert.equal(result.totalUsd, 2 + 8);
  assert.ok(result.lines.every((l) => l.bucket === "input" || l.bucket === "output" || l.usedFallbackPrice));
});

test("batch discount applies to the whole call", () => {
  const result = calculateCost(
    pricing,
    { inputTokens: 1_000_000, outputTokens: 0 },
    { batchDiscountPercent: 50 },
  );
  assert.equal(result.subtotalUsd, 3);
  assert.equal(result.totalUsd, 1.5);
});

test("rejects negative tokens and out-of-range discounts", () => {
  assert.throws(() => calculateCost(pricing, { inputTokens: -1, outputTokens: 0 }));
  assert.throws(() =>
    calculateCost(pricing, { inputTokens: 1, outputTokens: 0 }, { batchDiscountPercent: 101 }),
  );
});

test("registry looks up models and names the known ones on a miss", () => {
  const registry = new PricingRegistry([pricing]);
  assert.equal(registry.get("example-model").provider, "example");
  assert.throws(() => registry.get("nope"), /example-model/);
});

test("parsePricingJson accepts array and wrapped forms", () => {
  assert.equal(parsePricingJson(JSON.stringify([pricing])).length, 1);
  assert.equal(parsePricingJson(JSON.stringify({ models: [pricing] })).length, 1);
  assert.throws(() => parsePricingJson("{}"));
  assert.throws(() => parsePricingJson("not json"));
});

test("formatUsd keeps precision for tiny per-call costs", () => {
  assert.equal(formatUsd(0.000123), "$0.000123");
  assert.equal(formatUsd(1.5), "$1.5000");
});
