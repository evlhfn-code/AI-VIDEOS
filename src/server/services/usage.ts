import "server-only";
import type { AppSupabaseClient } from "../supabase/server";

/**
 * API usage summaries. Reads the usage_daily aggregate views (one row per day and provider), never
 * raw ledger rows: the API caps responses at 1000 rows, which raw rows would silently exceed.
 */

export interface ProviderUsage {
  provider: string;
  requests: number;
  knownCostUsdMicros: number;
  /** Calls whose cost could not be determined (no pricing configured, no provider report). */
  unknownCostRequests: number;
  failedRequests: number;
  mockRequests: number;
}

export interface UsageSummary {
  sinceIso: string;
  days: number;
  requests: number;
  knownCostUsdMicros: number;
  unknownCostRequests: number;
  /** Share of the known cost that was estimated from the price table (vs. reported by providers). */
  estimatedShare: number;
  byProvider: ProviderUsage[];
  daily: { day: string; costUsdMicros: number; requests: number }[];
}

/** One aggregate row from usage_daily / usage_daily_by_project. */
export interface UsageDailyRow {
  day: string | null;
  provider: string | null;
  requests: number | null;
  known_cost_usd_micros: number | null;
  unknown_cost_requests: number | null;
  estimated_cost_usd_micros: number | null;
  failed_requests: number | null;
  mock_requests: number | null;
}

const DAY_MS = 86_400_000;

/** Start (00:00 UTC) of the window that ends today and spans `days` calendar days. */
export function usageWindowStart(days: number, now: Date = new Date()): Date {
  const start = new Date(now.getTime() - (days - 1) * DAY_MS);
  start.setUTCHours(0, 0, 0, 0);
  return start;
}

/** Pure aggregation over daily rows; unit-tested separately from the query. */
export function summarizeUsage(rows: UsageDailyRow[], since: Date, days: number): UsageSummary {
  const byProvider = new Map<string, ProviderUsage>();
  const daily = new Map<string, { costUsdMicros: number; requests: number }>();
  for (let i = 0; i < days; i += 1) {
    daily.set(new Date(since.getTime() + i * DAY_MS).toISOString().slice(0, 10), { costUsdMicros: 0, requests: 0 });
  }

  let requests = 0;
  let known = 0;
  let unknown = 0;
  let estimated = 0;
  for (const row of rows) {
    const provider = row.provider ?? "unknown";
    const p = byProvider.get(provider) ?? {
      provider,
      requests: 0,
      knownCostUsdMicros: 0,
      unknownCostRequests: 0,
      failedRequests: 0,
      mockRequests: 0,
    };
    const rowRequests = row.requests ?? 0;
    const rowCost = row.known_cost_usd_micros ?? 0;
    p.requests += rowRequests;
    p.knownCostUsdMicros += rowCost;
    p.unknownCostRequests += row.unknown_cost_requests ?? 0;
    p.failedRequests += row.failed_requests ?? 0;
    p.mockRequests += row.mock_requests ?? 0;
    byProvider.set(provider, p);

    requests += rowRequests;
    known += rowCost;
    unknown += row.unknown_cost_requests ?? 0;
    estimated += row.estimated_cost_usd_micros ?? 0;

    const bucket = row.day ? daily.get(row.day) : undefined;
    if (bucket) {
      bucket.requests += rowRequests;
      bucket.costUsdMicros += rowCost;
    }
  }

  return {
    sinceIso: since.toISOString(),
    days,
    requests,
    knownCostUsdMicros: known,
    unknownCostRequests: unknown,
    estimatedShare: known > 0 ? estimated / known : 0,
    byProvider: [...byProvider.values()].sort((a, b) => b.knownCostUsdMicros - a.knownCostUsdMicros || b.requests - a.requests),
    daily: [...daily.entries()].map(([day, v]) => ({ day, ...v })),
  };
}

const DAILY_COLUMNS =
  "day, provider, requests, known_cost_usd_micros, unknown_cost_requests, estimated_cost_usd_micros, failed_requests, mock_requests";

export async function getUsageSummary(
  supabase: AppSupabaseClient,
  opts: { days?: number; projectId?: string } = {},
): Promise<UsageSummary> {
  const days = Math.min(Math.max(opts.days ?? 30, 1), 90);
  const since = usageWindowStart(days);
  const sinceDay = since.toISOString().slice(0, 10);
  const { data, error } = opts.projectId
    ? await supabase
        .from("usage_daily_by_project")
        .select(DAILY_COLUMNS)
        .eq("project_id", opts.projectId)
        .gte("day", sinceDay)
    : await supabase.from("usage_daily").select(DAILY_COLUMNS).gte("day", sinceDay);
  if (error) throw new Error(`Could not load usage: ${error.message}`);
  return summarizeUsage(data, since, days);
}

export async function listPricing(supabase: AppSupabaseClient) {
  const { data, error } = await supabase
    .from("provider_pricing")
    .select("*")
    .order("provider")
    .order("model")
    .order("effective_from", { ascending: false });
  if (error) throw new Error(`Could not load pricing: ${error.message}`);
  return data;
}
