/**
 * Token counts for one LLM call.
 *
 * The buckets are disjoint: do not double count. For example, if a provider
 * reports 10,000 input tokens of which 8,000 were cache reads, pass
 * `inputTokens: 2000` and `cacheReadTokens: 8000`. Mixing the two up is the
 * most common reason cost dashboards overcharge cached traffic.
 */
export interface TokenUsage {
  /** Uncached input (prompt) tokens. */
  inputTokens: number;
  /** Output (completion) tokens, excluding reasoning tokens. */
  outputTokens: number;
  /** Input tokens served from the provider prompt cache. */
  cacheReadTokens?: number;
  /** Input tokens written into the provider prompt cache. */
  cacheWriteTokens?: number;
  /** Reasoning / thinking tokens, when billed separately from output. */
  reasoningTokens?: number;
}

/**
 * Prices for one model, in USD per 1,000,000 tokens.
 *
 * Prices change often and differ by contract, region and tier, so this
 * library ships no built-in price table. Supply your own, for example from
 * a JSON file you keep next to your deployment config.
 */
export interface ModelPricing {
  model: string;
  provider?: string;
  inputPerMillion: number;
  outputPerMillion: number;
  /** Defaults to `inputPerMillion` when omitted. */
  cacheReadPerMillion?: number;
  /** Defaults to `inputPerMillion` when omitted. */
  cacheWritePerMillion?: number;
  /** Defaults to `outputPerMillion` when omitted. */
  reasoningPerMillion?: number;
  /** Optional note on where the numbers came from, e.g. "provider pricing page, Jan 2027". */
  source?: string;
  /** ISO date these prices were last checked, e.g. "2027-01-01". Used by validatePricing. */
  updatedAt?: string;
}

export interface CostOptions {
  /**
   * Discount for batch / async processing, as a percentage (0-100).
   * Several providers charge half price for batch jobs; pass 50 for those.
   */
  batchDiscountPercent?: number;
}

export interface CostLine {
  bucket: "input" | "output" | "cacheRead" | "cacheWrite" | "reasoning";
  tokens: number;
  pricePerMillion: number;
  costUsd: number;
  /** True when a fallback price was used because no explicit price was set. */
  usedFallbackPrice: boolean;
}

export interface CostBreakdown {
  model: string;
  provider?: string;
  lines: CostLine[];
  /** Total before any batch discount. */
  subtotalUsd: number;
  batchDiscountPercent: number;
  totalUsd: number;
  totalTokens: number;
}
