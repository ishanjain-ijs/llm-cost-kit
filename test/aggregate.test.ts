import { test } from "node:test";
import assert from "node:assert/strict";
import { summarizeUsage } from "../src/aggregate.js";
import { checkBudget } from "../src/budget.js";
import { PricingRegistry } from "../src/pricing.js";

const registry = new PricingRegistry([
  {
    model: "big-model",
    provider: "example",
    inputPerMillion: 3,
    outputPerMillion: 15,
    cacheReadPerMillion: 0.3,
  },
  { model: "small-model", provider: "example", inputPerMillion: 0.5, outputPerMillion: 1.5 },
]);

test("summarizeUsage rolls up by model, sorted by spend", () => {
  const summary = summarizeUsage(registry, [
    { model: "small-model", usage: { inputTokens: 1_000_000, outputTokens: 0 } },
    {
      model: "big-model",
      usage: { inputTokens: 200_000, outputTokens: 100_000, cacheReadTokens: 800_000 },
      timestamp: "2027-01-01T10:00:00Z",
    },
    {
      model: "big-model",
      usage: { inputTokens: 0, outputTokens: 100_000 },
      timestamp: "2027-01-01T11:00:00Z",
    },
  ]);

  assert.equal(summary.calls, 3);
  assert.equal(summary.byModel[0].model, "big-model");
  assert.equal(summary.byModel[0].calls, 2);
  // 0.2M*3 + 0.1M*15 + 0.8M*0.3 + 0.1M*15 = 0.6 + 1.5 + 0.24 + 1.5
  assert.ok(Math.abs(summary.byModel[0].totalUsd - 3.84) < 1e-9);
  assert.ok(Math.abs(summary.byModel[0].cacheHitRate - 0.8) < 1e-9);
  assert.equal(summary.byDay?.["2027-01-01"].calls, 2);
});

test("batch records get the batch discount in summaries", () => {
  const summary = summarizeUsage(registry, [
    { model: "small-model", usage: { inputTokens: 1_000_000, outputTokens: 0 }, batch: true },
  ]);
  assert.equal(summary.totalUsd, 0.25);
});

test("summarizeUsage fails loudly on an unpriced model", () => {
  assert.throws(() =>
    summarizeUsage(registry, [{ model: "mystery", usage: { inputTokens: 1, outputTokens: 0 } }]),
  );
});

test("checkBudget reports ok, warning and exceeded", () => {
  assert.equal(checkBudget(10, 100).status, "ok");
  assert.equal(checkBudget(85, 100).status, "warning");
  const over = checkBudget(120, 100);
  assert.equal(over.status, "exceeded");
  assert.equal(over.remainingUsd, 0);
  assert.equal(over.percentUsed, 120);
});

test("checkBudget treats a zero limit as no spend allowed", () => {
  assert.equal(checkBudget(0, 0).status, "ok");
  assert.equal(checkBudget(0.01, 0).status, "exceeded");
  assert.throws(() => checkBudget(-1, 100));
});
