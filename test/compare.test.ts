import { test } from "node:test";
import assert from "node:assert/strict";
import { compareModels } from "../src/compare.js";
import { PricingRegistry } from "../src/pricing.js";

const registry = new PricingRegistry([
  {
    model: "large",
    provider: "example",
    inputPerMillion: 3,
    outputPerMillion: 15,
    cacheReadPerMillion: 0.3,
    cacheWritePerMillion: 3.75,
  },
  {
    model: "small",
    provider: "example",
    inputPerMillion: 0.5,
    outputPerMillion: 1.5,
    cacheReadPerMillion: 0.05,
  },
]);

const usage = { inputTokens: 2000, cacheReadTokens: 8000, outputTokens: 500 };

test("compareModels ranks cheapest first with deltas and savings", () => {
  const rows = compareModels(registry, usage);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].model, "small");
  assert.equal(rows[0].deltaVsCheapestUsd, 0);
  assert.ok(rows[1].deltaVsCheapestUsd > 0);
  assert.ok(rows[0].savingsVsMostExpensivePercent > 80);
  assert.equal(rows[1].savingsVsMostExpensivePercent, 0);
});

test("compareModels can price a subset and applies the batch discount", () => {
  const [only] = compareModels(registry, usage, {
    models: ["large"],
    batchDiscountPercent: 50,
  });
  assert.equal(only.model, "large");
  assert.equal(only.breakdown.batchDiscountPercent, 50);
  // 2000*3 + 8000*0.3 + 500*15 = 15900 micro-dollars, halved for batch.
  assert.ok(Math.abs(only.totalUsd - 0.00795) < 1e-9);
});

test("compareModels flags fallback prices and rejects an empty model list", () => {
  const [small] = compareModels(registry, { ...usage, cacheWriteTokens: 100 }, {
    models: ["small"],
  });
  assert.equal(small.usedFallbackPrice, true);
  assert.throws(() => compareModels(registry, usage, { models: [] }), /at least one/);
  assert.throws(() => compareModels(registry, usage, { models: ["nope"] }), /No pricing/);
});
