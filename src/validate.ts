import type { ModelPricing } from "./types.js";

export type PricingIssueLevel = "error" | "warning";

export interface PricingIssue {
  level: PricingIssueLevel;
  /** Model the issue belongs to, when it is about one entry. */
  model?: string;
  message: string;
}

export interface ValidatePricingOptions {
  /**
   * Warn when an entry's `updatedAt` is older than this many days.
   * Defaults to 90. Set to 0 to disable the staleness check.
   */
  maxAgeDays?: number;
  /** Reference date for the staleness check. Defaults to now. */
  now?: Date;
}

const PRICE_FIELDS = [
  "inputPerMillion",
  "outputPerMillion",
  "cacheReadPerMillion",
  "cacheWritePerMillion",
  "reasoningPerMillion",
] as const;

/**
 * Check a pricing table for the mistakes that quietly corrupt cost reports:
 * duplicate models, negative or non-finite prices, cache reads priced above
 * plain input, and entries with no source or a stale `updatedAt` date.
 *
 * Errors mean the numbers cannot be trusted at all. Warnings mean the table
 * works but a human should look at it, which is exactly the state a pricing
 * file drifts into when nobody owns refreshing it.
 */
export function validatePricing(
  entries: ModelPricing[],
  options: ValidatePricingOptions = {},
): PricingIssue[] {
  const issues: PricingIssue[] = [];
  const maxAgeDays = options.maxAgeDays ?? 90;
  const now = options.now ?? new Date();

  if (entries.length === 0) {
    issues.push({ level: "error", message: "pricing table is empty" });
    return issues;
  }

  const seen = new Set<string>();
  for (const entry of entries) {
    const model = entry.model;
    if (!model) {
      issues.push({ level: "error", message: "an entry is missing its model name" });
      continue;
    }
    if (seen.has(model)) {
      issues.push({
        level: "error",
        model,
        message: `duplicate entry for "${model}", the later one silently wins in the registry`,
      });
    }
    seen.add(model);

    for (const field of PRICE_FIELDS) {
      const value = entry[field];
      if (value === undefined) continue;
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
        issues.push({
          level: "error",
          model,
          message: `${field} must be a non-negative finite number, got ${value}`,
        });
      }
    }

    if (entry.inputPerMillion === 0 && entry.outputPerMillion === 0) {
      issues.push({
        level: "warning",
        model,
        message: "input and output are both priced at 0, is this model really free?",
      });
    }
    if (
      entry.cacheReadPerMillion !== undefined &&
      entry.cacheReadPerMillion > entry.inputPerMillion
    ) {
      issues.push({
        level: "warning",
        model,
        message:
          "cacheReadPerMillion is higher than inputPerMillion, cached tokens should not cost more than fresh ones",
      });
    }
    if (entry.cacheReadPerMillion === undefined || entry.cacheWritePerMillion === undefined) {
      issues.push({
        level: "warning",
        model,
        message:
          "no explicit cache price, cache tokens will fall back to the input price",
      });
    }
    if (!entry.source) {
      issues.push({
        level: "warning",
        model,
        message: "no source recorded, add where these numbers came from",
      });
    }

    if (maxAgeDays > 0) {
      if (!entry.updatedAt) {
        issues.push({
          level: "warning",
          model,
          message: "no updatedAt date, staleness cannot be checked",
        });
      } else {
        const updated = new Date(entry.updatedAt);
        if (Number.isNaN(updated.getTime())) {
          issues.push({
            level: "error",
            model,
            message: `updatedAt "${entry.updatedAt}" is not a valid date`,
          });
        } else {
          const ageDays = Math.floor((now.getTime() - updated.getTime()) / 86_400_000);
          if (ageDays < 0) {
            issues.push({
              level: "warning",
              model,
              message: `updatedAt "${entry.updatedAt}" is in the future`,
            });
          } else if (ageDays > maxAgeDays) {
            issues.push({
              level: "warning",
              model,
              message: `prices are ${ageDays} days old (updatedAt ${entry.updatedAt}), refresh them against the provider page`,
            });
          }
        }
      }
    }
  }

  return issues;
}

/** True when validation found no errors. Warnings do not fail the check. */
export function isPricingValid(issues: PricingIssue[]): boolean {
  return !issues.some((issue) => issue.level === "error");
}
