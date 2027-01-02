import { test } from "node:test";
import assert from "node:assert/strict";
import { isPricingValid, validatePricing } from "../src/validate.js";
import type { ModelPricing } from "../src/types.js";

const good: ModelPricing = {
  model: "example-large",
  provider: "example",
  inputPerMillion: 3,
  outputPerMillion: 15,
  cacheReadPerMillion: 0.3,
  cacheWritePerMillion: 3.75,
  source: "provider pricing page",
  updatedAt: "2027-01-01",
};

const now = new Date("2027-01-15T00:00:00Z");

test("a clean, fresh entry produces no issues", () => {
  assert.deepEqual(validatePricing([good], { now }), []);
});

test("duplicates and bad prices are errors", () => {
  const issues = validatePricing(
    [good, { ...good }, { ...good, model: "bad", inputPerMillion: -1 }],
    { now },
  );
  assert.equal(isPricingValid(issues), false);
  assert.ok(issues.some((i) => i.level === "error" && /duplicate/.test(i.message)));
  assert.ok(issues.some((i) => i.level === "error" && /inputPerMillion/.test(i.message)));
});

test("cache reads priced above input and missing cache prices warn", () => {
  const issues = validatePricing(
    [
      { ...good, model: "a", cacheReadPerMillion: 9 },
      { model: "b", inputPerMillion: 1, outputPerMillion: 2, source: "x", updatedAt: "2027-01-01" },
    ],
    { now },
  );
  assert.equal(isPricingValid(issues), true);
  assert.ok(issues.some((i) => /cacheReadPerMillion is higher/.test(i.message)));
  assert.ok(issues.some((i) => /no explicit cache price/.test(i.message)));
});

test("stale, missing and invalid updatedAt dates are flagged", () => {
  const stale = validatePricing([{ ...good, updatedAt: "2026-01-01" }], { now });
  assert.ok(stale.some((i) => /days old/.test(i.message)));

  const missing = validatePricing([{ ...good, updatedAt: undefined }], { now });
  assert.ok(missing.some((i) => /no updatedAt/.test(i.message)));

  const invalid = validatePricing([{ ...good, updatedAt: "not-a-date" }], { now });
  assert.equal(isPricingValid(invalid), false);

  const disabled = validatePricing([{ ...good, updatedAt: "2020-01-01" }], {
    now,
    maxAgeDays: 0,
  });
  assert.deepEqual(disabled, []);
});

test("an empty table is an error and a missing source warns", () => {
  assert.equal(isPricingValid(validatePricing([], { now })), false);
  const issues = validatePricing([{ ...good, source: undefined }], { now });
  assert.ok(issues.some((i) => i.level === "warning" && /no source/.test(i.message)));
});
