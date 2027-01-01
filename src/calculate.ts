import type {
  CostBreakdown,
  CostLine,
  CostOptions,
  ModelPricing,
  TokenUsage,
} from "./types.js";

function assertValidAmount(name: string, value: number): void {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error(`${name} must be a non-negative finite number, got ${value}`);
  }
}

function validatePricing(pricing: ModelPricing): void {
  if (!pricing.model) {
    throw new Error("pricing.model is required");
  }
  assertValidAmount("inputPerMillion", pricing.inputPerMillion);
  assertValidAmount("outputPerMillion", pricing.outputPerMillion);
  if (pricing.cacheReadPerMillion !== undefined) {
    assertValidAmount("cacheReadPerMillion", pricing.cacheReadPerMillion);
  }
  if (pricing.cacheWritePerMillion !== undefined) {
    assertValidAmount("cacheWritePerMillion", pricing.cacheWritePerMillion);
  }
  if (pricing.reasoningPerMillion !== undefined) {
    assertValidAmount("reasoningPerMillion", pricing.reasoningPerMillion);
  }
}

function validateUsage(usage: TokenUsage): void {
  assertValidAmount("inputTokens", usage.inputTokens);
  assertValidAmount("outputTokens", usage.outputTokens);
  assertValidAmount("cacheReadTokens", usage.cacheReadTokens ?? 0);
  assertValidAmount("cacheWriteTokens", usage.cacheWriteTokens ?? 0);
  assertValidAmount("reasoningTokens", usage.reasoningTokens ?? 0);
}

function line(
  bucket: CostLine["bucket"],
  tokens: number,
  pricePerMillion: number,
  usedFallbackPrice: boolean,
): CostLine {
  return {
    bucket,
    tokens,
    pricePerMillion,
    costUsd: (tokens / 1_000_000) * pricePerMillion,
    usedFallbackPrice,
  };
}

/**
 * Price one LLM call.
 *
 * Cache reads/writes fall back to the input price and reasoning tokens to
 * the output price when no explicit price is configured; the fallback is
 * flagged on each line so callers can warn instead of silently mispricing.
 */
export function calculateCost(
  pricing: ModelPricing,
  usage: TokenUsage,
  options: CostOptions = {},
): CostBreakdown {
  validatePricing(pricing);
  validateUsage(usage);

  const batchDiscountPercent = options.batchDiscountPercent ?? 0;
  if (
    !Number.isFinite(batchDiscountPercent) ||
    batchDiscountPercent < 0 ||
    batchDiscountPercent > 100
  ) {
    throw new Error(
      `batchDiscountPercent must be between 0 and 100, got ${batchDiscountPercent}`,
    );
  }

  const lines: CostLine[] = [
    line("input", usage.inputTokens, pricing.inputPerMillion, false),
    line("output", usage.outputTokens, pricing.outputPerMillion, false),
    line(
      "cacheRead",
      usage.cacheReadTokens ?? 0,
      pricing.cacheReadPerMillion ?? pricing.inputPerMillion,
      pricing.cacheReadPerMillion === undefined,
    ),
    line(
      "cacheWrite",
      usage.cacheWriteTokens ?? 0,
      pricing.cacheWritePerMillion ?? pricing.inputPerMillion,
      pricing.cacheWritePerMillion === undefined,
    ),
    line(
      "reasoning",
      usage.reasoningTokens ?? 0,
      pricing.reasoningPerMillion ?? pricing.outputPerMillion,
      pricing.reasoningPerMillion === undefined,
    ),
  ];

  const subtotalUsd = lines.reduce((sum, l) => sum + l.costUsd, 0);
  const totalUsd = subtotalUsd * (1 - batchDiscountPercent / 100);
  const totalTokens = lines.reduce((sum, l) => sum + l.tokens, 0);

  return {
    model: pricing.model,
    provider: pricing.provider,
    lines,
    subtotalUsd,
    batchDiscountPercent,
    totalUsd,
    totalTokens,
  };
}

/** Round a USD amount to 6 decimal places (micro-dollars) for display/storage. */
export function roundUsd(amount: number): number {
  return Math.round(amount * 1_000_000) / 1_000_000;
}

/** Format a USD amount with enough precision for per-call costs. */
export function formatUsd(amount: number): string {
  if (amount !== 0 && Math.abs(amount) < 0.01) {
    return `$${amount.toFixed(6)}`;
  }
  return `$${amount.toFixed(4)}`;
}
