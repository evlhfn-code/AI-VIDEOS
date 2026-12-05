import type { AdminSupabaseClient } from "@/server/supabase/admin";
import type { Database } from "@/shared/database.types";
import type { UsageReport } from "./types";

/**
 * Cost estimation and the single write path into the api_usage ledger.
 *
 * Cost precedence:
 *   1. the provider reported a cost for the call         → cost_source = provider_reported
 *   2. every consumed unit has a configured unit price   → cost_source = price_table_estimate
 *   3. otherwise                                          → cost_source = unknown, cost = null
 * Mock calls are recorded with cost 0 and cost_source = mock. No figure is ever invented.
 */

export type PricingRow = Pick<
  Database["public"]["Tables"]["provider_pricing"]["Row"],
  "provider" | "model" | "operation" | "unit" | "usd_micros_per_unit" | "is_estimate" | "effective_from"
>;

export type CostSource = Database["public"]["Enums"]["cost_source"];

export interface CostEstimate {
  costUsdMicros: number | null;
  source: CostSource;
}

/** Pick the most recent price effective on `at` for each unit. */
function priceFor(pricing: PricingRow[], usage: UsageReport, unit: string, at: Date): PricingRow | undefined {
  const day = at.toISOString().slice(0, 10);
  return pricing
    .filter(
      (p) =>
        p.provider === usage.provider &&
        p.model === usage.model &&
        p.operation === usage.operation &&
        p.unit === unit &&
        p.effective_from <= day,
    )
    .sort((a, b) => (a.effective_from < b.effective_from ? 1 : -1))[0];
}

export function estimateCost(usage: UsageReport, pricing: PricingRow[], at: Date = new Date()): CostEstimate {
  if (usage.isMock) return { costUsdMicros: 0, source: "mock" };
  if (usage.reportedCostUsdMicros !== undefined) {
    return { costUsdMicros: Math.round(usage.reportedCostUsdMicros), source: "provider_reported" };
  }
  const units = Object.entries(usage.units).filter(([, amount]) => amount > 0);
  if (units.length === 0) return { costUsdMicros: null, source: "unknown" };

  let total = 0;
  for (const [unit, amount] of units) {
    const price = priceFor(pricing, usage, unit, at);
    if (!price) return { costUsdMicros: null, source: "unknown" };
    total += amount * Number(price.usd_micros_per_unit);
  }
  return { costUsdMicros: Math.round(total), source: "price_table_estimate" };
}

export interface UsageContext {
  ownerId: string;
  projectId?: string | null;
  episodeId?: string | null;
  jobId?: string | null;
}

/**
 * Record one external API call. Call this for failed calls too (with `error`) when the provider
 * may still have charged for them.
 */
export async function recordUsage(
  admin: AdminSupabaseClient,
  ctx: UsageContext,
  usage: UsageReport,
  opts: { error?: string; requestCount?: number } = {},
): Promise<CostEstimate> {
  const { data: pricing, error: pricingError } = await admin
    .from("provider_pricing")
    .select("provider, model, operation, unit, usd_micros_per_unit, is_estimate, effective_from")
    .eq("provider", usage.provider)
    .eq("model", usage.model);
  if (pricingError) throw new Error(`Could not load pricing: ${pricingError.message}`);

  const estimate = estimateCost(usage, pricing ?? []);
  const { error } = await admin.from("api_usage").insert({
    owner_id: ctx.ownerId,
    project_id: ctx.projectId ?? null,
    episode_id: ctx.episodeId ?? null,
    job_id: ctx.jobId ?? null,
    provider: usage.provider,
    model: usage.model,
    operation: usage.operation,
    request_count: opts.requestCount ?? 1,
    units: usage.units,
    credits: usage.credits ?? null,
    cost_usd_micros: estimate.costUsdMicros,
    cost_source: estimate.source,
    succeeded: !opts.error,
    is_mock: usage.isMock,
    error: opts.error ?? null,
  });
  if (error) throw new Error(`Could not record API usage: ${error.message}`);
  return estimate;
}
