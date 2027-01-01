import { calculateCost } from "./calculate.js";
import type { PricingRegistry } from "./pricing.js";
import type { CostOptions, TokenUsage } from "./types.js";

/** One logged LLM call, as exported from your tracing or gateway logs. */
export interface UsageRecord {
  model: string;
  usage: TokenUsage;
  /** ISO timestamp, optional. Used only for per-day grouping. */
  timestamp?: string;
  /** Set true for batch / async calls priced with a discount. */
  batch?: boolean;
}

export interface ModelSummary {
  model: string;
  provider?: string;
  calls: number;
  totalTokens: number;
  totalUsd: number;
  cacheReadTokens: number;
  /** Share of input-side tokens served from cache, 0-1. */
  cacheHitRate: number;
}

export interface UsageSummary {
  calls: number;
  totalTokens: number;
  totalUsd: number;
  byModel: ModelSummary[];
  /** Present only when at least one record carries a timestamp. Keyed by YYYY-MM-DD (UTC). */
  byDay?: Record<string, { calls: number; totalUsd: number }>;
}

export interface SummarizeOptions extends CostOptions {
  /** Discount applied to records flagged `batch: true`. Defaults to 50. */
  batchDiscountPercent?: number;
}

/**
 * Price a list of logged calls and roll them up by model (and by day when
 * timestamps are present). Models are sorted by spend, highest first, so
 * the expensive one is always at the top of a report.
 */
export function summarizeUsage(
  registry: PricingRegistry,
  records: UsageRecord[],
  options: SummarizeOptions = {},
): UsageSummary {
  const batchDiscountPercent = options.batchDiscountPercent ?? 50;
  const byModel = new Map<string, ModelSummary & { inputSideTokens: number }>();
  const byDay: Record<string, { calls: number; totalUsd: number }> = {};
  let totalUsd = 0;
  let totalTokens = 0;
  let sawTimestamp = false;

  for (const record of records) {
    const pricing = registry.get(record.model);
    const cost = calculateCost(pricing, record.usage, {
      batchDiscountPercent: record.batch ? batchDiscountPercent : 0,
    });

    totalUsd += cost.totalUsd;
    totalTokens += cost.totalTokens;

    let entry = byModel.get(record.model);
    if (!entry) {
      entry = {
        model: record.model,
        provider: pricing.provider,
        calls: 0,
        totalTokens: 0,
        totalUsd: 0,
        cacheReadTokens: 0,
        cacheHitRate: 0,
        inputSideTokens: 0,
      };
      byModel.set(record.model, entry);
    }
    entry.calls += 1;
    entry.totalTokens += cost.totalTokens;
    entry.totalUsd += cost.totalUsd;
    entry.cacheReadTokens += record.usage.cacheReadTokens ?? 0;
    entry.inputSideTokens +=
      record.usage.inputTokens +
      (record.usage.cacheReadTokens ?? 0) +
      (record.usage.cacheWriteTokens ?? 0);

    if (record.timestamp) {
      const day = record.timestamp.slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(day)) {
        sawTimestamp = true;
        byDay[day] ??= { calls: 0, totalUsd: 0 };
        byDay[day].calls += 1;
        byDay[day].totalUsd += cost.totalUsd;
      }
    }
  }

  const models = [...byModel.values()]
    .map(({ inputSideTokens, ...summary }) => ({
      ...summary,
      cacheHitRate:
        inputSideTokens > 0 ? summary.cacheReadTokens / inputSideTokens : 0,
    }))
    .sort((a, b) => b.totalUsd - a.totalUsd);

  return {
    calls: records.length,
    totalTokens,
    totalUsd,
    byModel: models,
    ...(sawTimestamp ? { byDay } : {}),
  };
}
