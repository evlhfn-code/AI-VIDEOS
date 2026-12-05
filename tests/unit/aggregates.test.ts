import { describe, expect, it } from "vitest";
import { formatShare, niceCeiling, share } from "@/components/charts/scale";
import { foldStatusCounts, toWorkspaceStats } from "@/server/services/dashboard";
import { summarizeUsage, usageWindowStart, type UsageDailyRow } from "@/server/services/usage";

const row = (day: string, provider: string, partial: Partial<UsageDailyRow>): UsageDailyRow => ({
  day,
  provider,
  requests: 0,
  known_cost_usd_micros: 0,
  unknown_cost_requests: 0,
  estimated_cost_usd_micros: 0,
  failed_requests: 0,
  mock_requests: 0,
  ...partial,
});

describe("usageWindowStart", () => {
  it("starts at midnight UTC, `days` calendar days back including today", () => {
    expect(usageWindowStart(30, new Date("2026-12-05T15:30:00Z")).toISOString()).toBe("2026-11-06T00:00:00.000Z");
    expect(usageWindowStart(1, new Date("2026-12-05T00:00:01Z")).toISOString()).toBe("2026-12-05T00:00:00.000Z");
  });
});

describe("summarizeUsage", () => {
  const since = new Date("2026-12-01T00:00:00Z");

  it("fills every day of the window, including days without calls", () => {
    const summary = summarizeUsage([], since, 5);
    expect(summary.daily.map((d) => d.day)).toEqual(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]);
    expect(summary).toMatchObject({ requests: 0, knownCostUsdMicros: 0, estimatedShare: 0, byProvider: [] });
  });

  it("totals per provider and per day, keeping unknown costs apart from known ones", () => {
    const summary = summarizeUsage(
      [
        row("2026-12-01", "anthropic", { requests: 4, known_cost_usd_micros: 4_000, estimated_cost_usd_micros: 1_000 }),
        row("2026-12-02", "anthropic", { requests: 2, unknown_cost_requests: 2, failed_requests: 1 }),
        row("2026-12-02", "elevenlabs", { requests: 3, known_cost_usd_micros: 9_000 }),
        row("2026-12-03", "mock", { requests: 5, mock_requests: 5 }),
      ],
      since,
      3,
    );
    expect(summary).toMatchObject({ requests: 14, knownCostUsdMicros: 13_000, unknownCostRequests: 2 });
    expect(summary.estimatedShare).toBeCloseTo(1_000 / 13_000);
    expect(summary.byProvider.map((p) => p.provider)).toEqual(["elevenlabs", "anthropic", "mock"]);
    expect(summary.byProvider[1]).toMatchObject({ requests: 6, knownCostUsdMicros: 4_000, unknownCostRequests: 2, failedRequests: 1 });
    expect(summary.daily).toEqual([
      { day: "2026-12-01", costUsdMicros: 4_000, requests: 4 },
      { day: "2026-12-02", costUsdMicros: 9_000, requests: 5 },
      { day: "2026-12-03", costUsdMicros: 0, requests: 5 },
    ]);
  });

  it("counts rows outside the window in the totals but not in the daily series", () => {
    const summary = summarizeUsage([row("2026-11-30", "anthropic", { requests: 1, known_cost_usd_micros: 10 })], since, 2);
    expect(summary.requests).toBe(1);
    expect(summary.daily.every((d) => d.requests === 0)).toBe(true);
  });
});

describe("foldStatusCounts", () => {
  it("fills missing statuses with zero and ignores unknown ones", () => {
    const folded = foldStatusCounts([
      { entity: "job", status: "failed", count: 2 },
      { entity: "stage", status: "pending", count: 17 },
      { entity: "episode", status: "draft", count: 1 },
      { entity: "job", status: "exploded", count: 9 },
      { entity: null, status: "queued", count: 3 },
    ]);
    expect(folded.jobs).toEqual({ queued: 0, processing: 0, completed: 0, failed: 2, cancelled: 0 });
    expect(folded.stages.pending).toBe(17);
    expect(folded.episodes.draft).toBe(1);
  });
});

describe("toWorkspaceStats", () => {
  it("reads a missing stats row as an empty workspace", () => {
    expect(toWorkspaceStats(null)).toEqual({
      projects: 0,
      activeProjects: 0,
      episodes: 0,
      assets: 0,
      storageBytes: 0,
      activeJobs: 0,
      failedJobs: 0,
    });
  });
});

describe("chart scales", () => {
  it("rounds axis maxima up to 1, 2, 2.5, 5 or 10 × 10^n", () => {
    expect([0, -3, Number.NaN].map(niceCeiling)).toEqual([1, 1, 1]);
    expect(niceCeiling(0.7)).toBe(1);
    expect(niceCeiling(1)).toBe(1);
    expect(niceCeiling(1.2)).toBe(2);
    expect(niceCeiling(2.3)).toBe(2.5);
    expect(niceCeiling(4_100)).toBe(5_000);
    expect(niceCeiling(7_300_000)).toBe(10_000_000);
  });

  it("formats shares without false precision", () => {
    expect(share(1, 0)).toBe(0);
    expect(formatShare(0)).toBe("0%");
    expect(formatShare(0.004)).toBe("<1%");
    expect(formatShare(0.426)).toBe("43%");
    expect(formatShare(1)).toBe("100%");
  });
});
