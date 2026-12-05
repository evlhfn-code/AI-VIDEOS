import { describe, expect, it } from "vitest";
import { parseServerEnv, type ServerEnv } from "@/config/env-schema";
import {
  assertProvidersAllowed,
  isMockConfigured,
  resolveAllProviderStatuses,
  resolveProviderStatus,
} from "@/providers/registry";
import type { UsageReport } from "@/providers/types";
import { estimateCost, type PricingRow } from "@/providers/usage";

const BASE = {
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  SUPABASE_SECRET_KEY: "sb_secret_test",
};
const env = (extra: Record<string, string> = {}): ServerEnv => parseServerEnv({ ...BASE, ...extra });

describe("parseServerEnv", () => {
  it("treats blank values as unset and applies defaults", () => {
    const parsed = env({ LLM_PROVIDER: "", ANTHROPIC_API_KEY: "  ", WORKER_CONCURRENCY: "" });
    expect(parsed.LLM_PROVIDER).toBeUndefined();
    expect(parsed.ANTHROPIC_API_KEY).toBeUndefined();
    expect(parsed).toMatchObject({ NODE_ENV: "development", ALLOW_MOCK_PROVIDERS: false, LOG_LEVEL: "info", WORKER_CONCURRENCY: 2 });
  });

  it("coerces worker settings", () => {
    expect(env({ WORKER_CONCURRENCY: "4", FFPROBE_PATH: "/opt/ffmpeg/ffprobe" })).toMatchObject({
      WORKER_CONCURRENCY: 4,
      FFPROBE_PATH: "/opt/ffmpeg/ffprobe",
    });
    expect(() => env({ WORKER_CONCURRENCY: "0" })).toThrow(/WORKER_CONCURRENCY/);
  });

  it("names invalid variables without echoing their values", () => {
    let message = "";
    try {
      parseServerEnv({ ...BASE, SUPABASE_SECRET_KEY: "", LLM_PROVIDER: "gpt-secret-value" });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/SUPABASE_SECRET_KEY/);
    expect(message).toMatch(/LLM_PROVIDER/);
    expect(message).not.toContain("gpt-secret-value");
  });
});

describe("provider registry", () => {
  it("reports unconfigured capabilities with the variable to set", () => {
    const status = resolveProviderStatus(env(), "llm");
    expect(status).toMatchObject({ mode: "unconfigured", provider: null, requiredEnv: ["LLM_PROVIDER"] });
  });

  it("never reports a provider as live before its adapter exists", () => {
    const statuses = resolveAllProviderStatuses(
      env({ LLM_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "sk-test", VOICE_PROVIDER: "elevenlabs", ELEVENLABS_API_KEY: "el-test" }),
    );
    expect(statuses).toHaveLength(5);
    expect(statuses.filter((s) => s.provider !== null).every((s) => s.mode === "not_implemented")).toBe(true);
    expect(statuses.find((s) => s.capability === "llm")?.requiredEnv).toEqual(["LLM_PROVIDER", "ANTHROPIC_API_KEY"]);
  });

  it("lists environment variable names, never their values", () => {
    const json = JSON.stringify(resolveAllProviderStatuses(env({ LLM_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "sk-very-secret" })));
    expect(json).not.toContain("sk-very-secret");
  });

  it("refuses mock providers in production unless explicitly allowed", () => {
    const prodMock = env({ NODE_ENV: "production", IMAGE_PROVIDER: "mock" });
    expect(isMockConfigured(prodMock)).toBe(true);
    expect(() => assertProvidersAllowed(prodMock)).toThrow(/ALLOW_MOCK_PROVIDERS/);
    expect(() => assertProvidersAllowed(env({ NODE_ENV: "production", IMAGE_PROVIDER: "mock", ALLOW_MOCK_PROVIDERS: "true" }))).not.toThrow();
    expect(() => assertProvidersAllowed(env({ IMAGE_PROVIDER: "mock" }))).not.toThrow();
    expect(() => assertProvidersAllowed(env({ NODE_ENV: "production" }))).not.toThrow();
  });
});

describe("estimateCost", () => {
  const usage: UsageReport = {
    provider: "anthropic",
    model: "model-x",
    operation: "messages",
    units: { input_tokens: 1_000, output_tokens: 500 },
    isMock: false,
  };
  const price = (unit: string, micros: number, from = "2026-01-01"): PricingRow => ({
    provider: "anthropic",
    model: "model-x",
    operation: "messages",
    unit,
    usd_micros_per_unit: micros,
    is_estimate: false,
    effective_from: from,
  });
  const at = new Date("2026-12-05T00:00:00Z");

  it("records mock calls at zero cost", () => {
    expect(estimateCost({ ...usage, isMock: true }, [], at)).toEqual({ costUsdMicros: 0, source: "mock" });
  });

  it("prefers the cost the provider reported", () => {
    expect(estimateCost({ ...usage, reportedCostUsdMicros: 1234.6 }, [price("input_tokens", 3)], at)).toEqual({
      costUsdMicros: 1235,
      source: "provider_reported",
    });
  });

  it("estimates from the price table only when every unit is priced", () => {
    const pricing = [price("input_tokens", 3), price("output_tokens", 15)];
    expect(estimateCost(usage, pricing, at)).toEqual({ costUsdMicros: 3_000 + 7_500, source: "price_table_estimate" });
    expect(estimateCost(usage, [price("input_tokens", 3)], at)).toEqual({ costUsdMicros: null, source: "unknown" });
  });

  it("uses the price in effect on the day of the call", () => {
    const pricing = [price("input_tokens", 3, "2026-01-01"), price("input_tokens", 4, "2026-12-01"), price("input_tokens", 9, "2027-01-01")];
    const inputOnly = { ...usage, units: { input_tokens: 1_000 } };
    expect(estimateCost(inputOnly, pricing, at).costUsdMicros).toBe(4_000);
    expect(estimateCost(inputOnly, pricing, new Date("2026-06-01T00:00:00Z")).costUsdMicros).toBe(3_000);
  });

  it("calls a call with no units unknown rather than free", () => {
    expect(estimateCost({ ...usage, units: {} }, [], at)).toEqual({ costUsdMicros: null, source: "unknown" });
  });
});
