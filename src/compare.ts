import { calculateCost } from "./calculate.js";
import type { PricingRegistry } from "./pricing.js";
import type { CostBreakdown, CostOptions, TokenUsage } from "./types.js";

export interface ModelComparison {
  model: string;
  provider?: string;
  totalUsd: number;
  /** How much more this model costs than the cheapest one, in USD. */
  deltaVsCheapestUsd: number;
  /** Percent saved by picking this model over the most expensive one, 0-100. */
  savingsVsMostExpensivePercent: number;
  /** True when any priced bucket used a fallback price. */
  usedFallbackPrice: boolean;
  breakdown: CostBreakdown;
}

/**
 * Price the same token usage on every model in the registry and rank the
 * results cheapest first.
 *
 * This is the "what if we moved this workload to the smaller model" question,
 * answered with the cache and reasoning buckets intact instead of a rough
 * input/output-only estimate. Pass `models` to compare a subset.
 */
export function compareModels(
  registry: PricingRegistry,
  usage: TokenUsage,
  options: CostOptions & { models?: string[] } = {},
): ModelComparison[] {
  const names = options.models ?? registry.list();
  if (names.length === 0) {
    throw new Error("compareModels needs at least one model to compare");
  }

  const priced = names.map((name) => {
    const pricing = registry.get(name);
    const breakdown = calculateCost(pricing, usage, options);
    return { pricing, breakdown };
  });

  const totals = priced.map((p) => p.breakdown.totalUsd);
  const cheapest = Math.min(...totals);
  const mostExpensive = Math.max(...totals);

  return priced
    .map(({ pricing, breakdown }) => ({
      model: pricing.model,
      provider: pricing.provider,
      totalUsd: breakdown.totalUsd,
      deltaVsCheapestUsd: breakdown.totalUsd - cheapest,
      savingsVsMostExpensivePercent:
        mostExpensive > 0
          ? ((mostExpensive - breakdown.totalUsd) / mostExpensive) * 100
          : 0,
      usedFallbackPrice: breakdown.lines.some(
        (line) => line.tokens > 0 && line.usedFallbackPrice,
      ),
      breakdown,
    }))
    .sort((a, b) => a.totalUsd - b.totalUsd);
}
