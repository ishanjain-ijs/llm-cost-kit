import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseArgs, run } from "../src/cli.js";

const here = dirname(fileURLToPath(import.meta.url));
const pricing = join(here, "..", "examples", "pricing.example.json");
const usage = join(here, "..", "examples", "usage.example.jsonl");

test("parseArgs splits command, value flags and boolean flags", () => {
  const parsed = parseArgs(["calc", "--model", "m", "--input", "10", "--batch"]);
  assert.equal(parsed.command, "calc");
  assert.equal(parsed.flags.model, "m");
  assert.equal(parsed.flags.batch, true);
});

test("calc prices a call from the example pricing file", () => {
  const out = run([
    "calc",
    "--pricing", pricing,
    "--model", "example-large",
    "--input", "2000",
    "--cache-read", "8000",
    "--output", "500",
  ]);
  assert.match(out, /example-large/);
  assert.match(out, /total/);
});

test("summarize rolls up the example usage file and checks a budget", () => {
  const out = run(["summarize", "--pricing", pricing, "--file", usage, "--budget", "10"]);
  assert.match(out, /3 calls/);
  assert.match(out, /budget:/);
});

test("models lists registered models", () => {
  const out = run(["models", "--pricing", pricing]);
  assert.match(out, /example-large/);
  assert.match(out, /example-small/);
});

test("unknown commands and missing pricing fail with a clear error", () => {
  assert.throws(() => run(["bogus", "--pricing", pricing]), /Unknown command/);
  const saved = process.env.LLM_COST_KIT_PRICING_FILE;
  delete process.env.LLM_COST_KIT_PRICING_FILE;
  try {
    assert.throws(() => run(["models"]), /--pricing/);
  } finally {
    if (saved !== undefined) process.env.LLM_COST_KIT_PRICING_FILE = saved;
  }
});

test("compare ranks the example models cheapest first", () => {
  const out = run([
    "compare", "--pricing", pricing,
    "--input", "2000", "--cache-read", "8000", "--output", "500",
  ]);
  assert.ok(out.indexOf("example-small") < out.indexOf("example-large"));
  assert.match(out, /cheapest/);
});

test("summarize and compare can emit markdown for PR comments", () => {
  const summary = run([
    "summarize", "--pricing", pricing, "--file", usage,
    "--budget", "10", "--format", "markdown",
  ]);
  assert.match(summary, /### LLM cost summary/);
  assert.match(summary, /\| Model \|/);
  assert.match(summary, /Budget:/);

  const comparison = run([
    "compare", "--pricing", pricing, "--input", "1000", "--output", "100",
    "--format", "markdown",
  ]);
  assert.match(comparison, /### Model cost comparison/);
});

test("validate reports warnings for the example pricing file", () => {
  const out = run(["validate", "--pricing", pricing, "--max-age-days", "0"]);
  assert.match(out, /warnings|OK/);
});
