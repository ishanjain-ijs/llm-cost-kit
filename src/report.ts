import type { UsageSummary } from "./aggregate.js";
import type { BudgetCheck } from "./budget.js";
import { formatUsd } from "./calculate.js";
import type { ModelComparison } from "./compare.js";

/**
 * Render a usage summary as markdown, ready to paste into a pull request
 * comment or a GitHub Actions step summary. Plain tables only, so it renders
 * the same everywhere markdown does.
 */
export function summaryToMarkdown(summary: UsageSummary, budget?: BudgetCheck): string {
  const lines = [
    "### LLM cost summary",
    "",
    `${summary.calls} calls, ${summary.totalTokens.toLocaleString("en-US")} tokens, **${formatUsd(summary.totalUsd)}** total.`,
    "",
    "| Model | Calls | Tokens | Cost | Cache hit rate |",
    "| --- | ---: | ---: | ---: | ---: |",
    ...summary.byModel.map(
      (m) =>
        `| ${m.model} | ${m.calls} | ${m.totalTokens.toLocaleString("en-US")} | ${formatUsd(m.totalUsd)} | ${(m.cacheHitRate * 100).toFixed(1)}% |`,
    ),
  ];
  if (budget) {
    lines.push(
      "",
      `Budget: ${formatUsd(budget.spentUsd)} of ${formatUsd(budget.limitUsd)} (${budget.percentUsed.toFixed(1)}%, ${budget.status}).`,
    );
  }
  return lines.join("\n") + "\n";
}

/** Render a model comparison as a markdown table, cheapest first. */
export function comparisonToMarkdown(rows: ModelComparison[]): string {
  const lines = [
    "### Model cost comparison",
    "",
    "| Model | Cost | vs cheapest | Savings vs priciest |",
    "| --- | ---: | ---: | ---: |",
    ...rows.map(
      (row) =>
        `| ${row.model}${row.usedFallbackPrice ? " (fallback price)" : ""} | ${formatUsd(row.totalUsd)} | ${row.deltaVsCheapestUsd === 0 ? "-" : `+${formatUsd(row.deltaVsCheapestUsd)}`} | ${row.savingsVsMostExpensivePercent.toFixed(1)}% |`,
    ),
  ];
  return lines.join("\n") + "\n";
}
