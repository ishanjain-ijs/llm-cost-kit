export type BudgetStatus = "ok" | "warning" | "exceeded";

export interface BudgetCheck {
  status: BudgetStatus;
  spentUsd: number;
  limitUsd: number;
  remainingUsd: number;
  /** 0-100+, can exceed 100 once the budget is blown. */
  percentUsed: number;
  warnAtPercent: number;
}

/**
 * Check spend against a budget limit.
 *
 * Returns `warning` once usage crosses `warnAtPercent` (default 80) so a
 * job or alert can fire before the hard limit, and `exceeded` at or past
 * 100. A limit of 0 means "no spend allowed", not "unlimited".
 */
export function checkBudget(
  spentUsd: number,
  limitUsd: number,
  warnAtPercent = 80,
): BudgetCheck {
  if (!Number.isFinite(spentUsd) || spentUsd < 0) {
    throw new Error(`spentUsd must be a non-negative finite number, got ${spentUsd}`);
  }
  if (!Number.isFinite(limitUsd) || limitUsd < 0) {
    throw new Error(`limitUsd must be a non-negative finite number, got ${limitUsd}`);
  }
  if (!Number.isFinite(warnAtPercent) || warnAtPercent < 0 || warnAtPercent > 100) {
    throw new Error(`warnAtPercent must be between 0 and 100, got ${warnAtPercent}`);
  }

  const percentUsed = limitUsd === 0 ? (spentUsd > 0 ? Infinity : 0) : (spentUsd / limitUsd) * 100;
  const status: BudgetStatus =
    percentUsed >= 100 ? "exceeded" : percentUsed >= warnAtPercent ? "warning" : "ok";

  return {
    status,
    spentUsd,
    limitUsd,
    remainingUsd: Math.max(0, limitUsd - spentUsd),
    percentUsed,
    warnAtPercent,
  };
}
