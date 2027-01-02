#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { summarizeUsage, type UsageRecord } from "./aggregate.js";
import { checkBudget } from "./budget.js";
import { calculateCost, formatUsd } from "./calculate.js";
import { PricingRegistry, parsePricingJson } from "./pricing.js";
import { compareModels } from "./compare.js";
import { comparisonToMarkdown, summaryToMarkdown } from "./report.js";
import { isPricingValid, validatePricing } from "./validate.js";
import type { ModelPricing } from "./types.js";

export interface ParsedArgs {
  command: string;
  flags: Record<string, string | true>;
}

export function parseArgs(argv: string[]): ParsedArgs {
  const [command = "help", ...rest] = argv;
  const flags: Record<string, string | true> = {};
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (!arg.startsWith("--")) {
      throw new Error(`Unexpected argument "${arg}". Flags look like --input 1000`);
    }
    const name = arg.slice(2);
    const next = rest[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      flags[name] = next;
      i++;
    } else {
      flags[name] = true;
    }
  }
  return { command, flags };
}

function numberFlag(flags: ParsedArgs["flags"], name: string, fallback = 0): number {
  const value = flags[name];
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw new Error(`--${name} must be a number, got "${value}"`);
  }
  return parsed;
}

function loadPricingEntries(flags: ParsedArgs["flags"]): ModelPricing[] {
  const path =
    (typeof flags.pricing === "string" && flags.pricing) ||
    process.env.LLM_COST_KIT_PRICING_FILE;
  if (!path) {
    throw new Error(
      "Pass --pricing <file.json> or set LLM_COST_KIT_PRICING_FILE. See examples/pricing.example.json",
    );
  }
  return parsePricingJson(readFileSync(path, "utf8"));
}

function loadRegistry(flags: ParsedArgs["flags"]): PricingRegistry {
  return new PricingRegistry(loadPricingEntries(flags));
}

function usageFromFlags(flags: ParsedArgs["flags"]) {
  return {
    inputTokens: numberFlag(flags, "input"),
    outputTokens: numberFlag(flags, "output"),
    cacheReadTokens: numberFlag(flags, "cache-read"),
    cacheWriteTokens: numberFlag(flags, "cache-write"),
    reasoningTokens: numberFlag(flags, "reasoning"),
  };
}

const HELP = `llm-cost-kit - compute LLM costs correctly, cache and reasoning tokens included

Usage:
  llm-cost-kit calc --pricing pricing.json --model <model> --input <n> --output <n>
                    [--cache-read <n>] [--cache-write <n>] [--reasoning <n>]
                    [--batch] [--json]
  llm-cost-kit summarize --pricing pricing.json --file usage.jsonl
                    [--budget <usd>] [--json] [--format markdown]
  llm-cost-kit compare --pricing pricing.json --input <n> --output <n>
                    [--cache-read <n>] [--cache-write <n>] [--reasoning <n>]
                    [--models a,b] [--batch] [--json] [--format markdown]
  llm-cost-kit validate --pricing pricing.json [--max-age-days <n>] [--json]
  llm-cost-kit models --pricing pricing.json

Token buckets are disjoint: if 8,000 of 10,000 input tokens were cache
reads, pass --input 2000 --cache-read 8000.

Environment:
  LLM_COST_KIT_PRICING_FILE   default pricing file when --pricing is omitted
  LLM_COST_KIT_BUDGET_USD     default budget for summarize
`;

export function run(argv: string[]): string {
  const { command, flags } = parseArgs(argv);

  if (command === "help" || command === "--help" || command === "-h") {
    return HELP;
  }

  const registry = loadRegistry(flags);

  if (command === "models") {
    return registry.list().join("\n") + "\n";
  }

  if (command === "calc") {
    const model = flags.model;
    if (typeof model !== "string") {
      throw new Error("--model is required");
    }
    const result = calculateCost(
      registry.get(model),
      usageFromFlags(flags),
      { batchDiscountPercent: flags.batch ? 50 : 0 },
    );
    if (flags.json) {
      return JSON.stringify(result, null, 2) + "\n";
    }
    const lines = result.lines
      .filter((l) => l.tokens > 0)
      .map(
        (l) =>
          `  ${l.bucket.padEnd(11)} ${String(l.tokens).padStart(10)} tokens  ${formatUsd(l.costUsd)}${l.usedFallbackPrice ? "  (fallback price)" : ""}`,
      );
    return [
      `${result.model}${result.provider ? ` (${result.provider})` : ""}`,
      ...lines,
      `  total       ${String(result.totalTokens).padStart(10)} tokens  ${formatUsd(result.totalUsd)}${result.batchDiscountPercent ? `  (after ${result.batchDiscountPercent}% batch discount)` : ""}`,
      "",
    ].join("\n");
  }

  if (command === "validate") {
    const entries = loadPricingEntries(flags);
    const issues = validatePricing(entries, {
      maxAgeDays:
        flags["max-age-days"] !== undefined
          ? numberFlag(flags, "max-age-days")
          : undefined,
    });
    if (flags.json) {
      const out = JSON.stringify({ valid: isPricingValid(issues), issues }, null, 2) + "\n";
      if (!isPricingValid(issues)) throw new Error(out.trim());
      return out;
    }
    if (issues.length === 0) {
      return `Pricing file OK: ${entries.length} models, no issues.\n`;
    }
    const report =
      issues
        .map((i) => `  ${i.level}${i.model ? ` [${i.model}]` : ""}: ${i.message}`)
        .join("\n") + "\n";
    if (!isPricingValid(issues)) {
      throw new Error(`Pricing file has errors:\n${report.trim()}`);
    }
    return `Pricing file usable, with warnings:\n${report}`;
  }

  if (command === "compare") {
    const models =
      typeof flags.models === "string"
        ? flags.models.split(",").map((m) => m.trim()).filter(Boolean)
        : undefined;
    const rows = compareModels(registry, usageFromFlags(flags), {
      models,
      batchDiscountPercent: flags.batch ? 50 : 0,
    });
    if (flags.json) {
      return JSON.stringify(rows, null, 2) + "\n";
    }
    if (flags.format === "markdown") {
      return comparisonToMarkdown(rows);
    }
    return (
      rows
        .map(
          (row) =>
            `  ${row.model.padEnd(24)} ${formatUsd(row.totalUsd).padStart(10)}  ${row.deltaVsCheapestUsd === 0 ? "cheapest" : `+${formatUsd(row.deltaVsCheapestUsd)} vs cheapest`}${row.usedFallbackPrice ? "  (fallback price)" : ""}`,
        )
        .join("\n") + "\n"
    );
  }

  if (command === "summarize") {
    const file = flags.file;
    if (typeof file !== "string") {
      throw new Error("--file <usage.jsonl> is required");
    }
    const records: UsageRecord[] = readFileSync(file, "utf8")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l, i) => {
        try {
          return JSON.parse(l) as UsageRecord;
        } catch {
          throw new Error(`Line ${i + 1} of ${file} is not valid JSON`);
        }
      });

    const summary = summarizeUsage(registry, records);
    const budgetUsd =
      flags.budget !== undefined
        ? numberFlag(flags, "budget")
        : process.env.LLM_COST_KIT_BUDGET_USD
          ? Number(process.env.LLM_COST_KIT_BUDGET_USD)
          : undefined;
    const budget =
      budgetUsd !== undefined && Number.isFinite(budgetUsd)
        ? checkBudget(summary.totalUsd, budgetUsd)
        : undefined;

    if (flags.json) {
      return JSON.stringify({ ...summary, ...(budget ? { budget } : {}) }, null, 2) + "\n";
    }
    if (flags.format === "markdown") {
      return summaryToMarkdown(summary, budget);
    }
    const rows = summary.byModel.map(
      (m) =>
        `  ${m.model.padEnd(24)} ${String(m.calls).padStart(6)} calls  ${formatUsd(m.totalUsd).padStart(10)}  cache hit ${(m.cacheHitRate * 100).toFixed(1)}%`,
    );
    return [
      `${summary.calls} calls, ${summary.totalTokens} tokens, ${formatUsd(summary.totalUsd)} total`,
      ...rows,
      ...(budget
        ? [
            `  budget: ${formatUsd(budget.spentUsd)} of ${formatUsd(budget.limitUsd)} (${budget.percentUsed.toFixed(1)}%, ${budget.status})`,
          ]
        : []),
      "",
    ].join("\n");
  }

  throw new Error(`Unknown command "${command}". Run with --help`);
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop() ?? "");
if (isMain) {
  try {
    process.stdout.write(run(process.argv.slice(2)));
  } catch (err) {
    process.stderr.write(`Error: ${(err as Error).message}\n`);
    process.exit(1);
  }
}
