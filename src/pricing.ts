import type { ModelPricing } from "./types.js";

/**
 * A small in-memory registry of model pricing.
 *
 * Model names are matched exactly. Provider-prefixed aliases such as
 * "openai/gpt-x" can be registered as their own entries if your logs use
 * them, which keeps matching predictable instead of guessing.
 */
export class PricingRegistry {
  private readonly byModel = new Map<string, ModelPricing>();

  constructor(entries: ModelPricing[] = []) {
    for (const entry of entries) {
      this.register(entry);
    }
  }

  register(pricing: ModelPricing): this {
    if (!pricing.model) {
      throw new Error("pricing.model is required");
    }
    this.byModel.set(pricing.model, { ...pricing });
    return this;
  }

  get(model: string): ModelPricing {
    const pricing = this.byModel.get(model);
    if (!pricing) {
      const known = this.list().join(", ") || "none";
      throw new Error(`No pricing registered for model "${model}". Known models: ${known}`);
    }
    return pricing;
  }

  has(model: string): boolean {
    return this.byModel.has(model);
  }

  list(): string[] {
    return [...this.byModel.keys()].sort();
  }
}

/**
 * Parse pricing from JSON text. Accepts either an array of ModelPricing
 * objects or an object with a `models` array, so the same file can carry
 * comments-as-fields like `source` or `updatedAt` at the top level.
 */
export function parsePricingJson(text: string): ModelPricing[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (err) {
    throw new Error(`Pricing file is not valid JSON: ${(err as Error).message}`);
  }

  const entries = Array.isArray(data)
    ? data
    : (data as { models?: unknown })?.models;

  if (!Array.isArray(entries)) {
    throw new Error("Pricing JSON must be an array or an object with a `models` array");
  }

  return entries.map((entry, index) => {
    const e = entry as Partial<ModelPricing>;
    if (
      typeof e?.model !== "string" ||
      typeof e?.inputPerMillion !== "number" ||
      typeof e?.outputPerMillion !== "number"
    ) {
      throw new Error(
        `Pricing entry ${index} must have model, inputPerMillion and outputPerMillion`,
      );
    }
    return e as ModelPricing;
  });
}
