import type { ServerEnv } from "@/config/env-schema";
import type { Capability } from "./types";

/**
 * Resolves which provider serves each capability from configuration, and reports whether it is
 * usable. Adapters register here as they are implemented (Milestones 2–4); until then a
 * configured-but-unimplemented provider reports `not_implemented` instead of pretending to work.
 */

export type ProviderMode = "live" | "mock" | "missing_credentials" | "not_implemented" | "unconfigured";

export interface ProviderStatus {
  capability: Capability;
  label: string;
  provider: string | null;
  mode: ProviderMode;
  detail: string;
  /** Environment variables this provider needs. Names only — never values. */
  requiredEnv: string[];
  milestone: number;
}

interface ProviderSpec {
  requiredEnv: (keyof ServerEnv)[];
  /** True once the adapter exists in src/providers/adapters. */
  implemented: boolean;
}

const CAPABILITY_META: Record<Capability, { label: string; envKey: keyof ServerEnv; milestone: number }> = {
  llm: { label: "Story & script (LLM)", envKey: "LLM_PROVIDER", milestone: 2 },
  image: { label: "Image generation", envKey: "IMAGE_PROVIDER", milestone: 3 },
  video: { label: "Image-to-video", envKey: "VIDEO_PROVIDER", milestone: 4 },
  voice: { label: "Voice & narration", envKey: "VOICE_PROVIDER", milestone: 4 },
  audio: { label: "Sound effects & music", envKey: "AUDIO_PROVIDER", milestone: 4 },
};

const PROVIDERS: Record<Capability, Record<string, ProviderSpec>> = {
  llm: {
    anthropic: { requiredEnv: ["ANTHROPIC_API_KEY"], implemented: false },
    mock: { requiredEnv: [], implemented: false },
  },
  image: { mock: { requiredEnv: [], implemented: false } },
  video: { mock: { requiredEnv: [], implemented: false } },
  voice: {
    elevenlabs: { requiredEnv: ["ELEVENLABS_API_KEY"], implemented: false },
    mock: { requiredEnv: [], implemented: false },
  },
  audio: {
    elevenlabs: { requiredEnv: ["ELEVENLABS_API_KEY"], implemented: false },
    mock: { requiredEnv: [], implemented: false },
  },
};

export const CAPABILITIES = Object.keys(CAPABILITY_META) as Capability[];

export function resolveProviderStatus(env: ServerEnv, capability: Capability): ProviderStatus {
  const meta = CAPABILITY_META[capability];
  const chosen = env[meta.envKey] as string | undefined;
  const base = { capability, label: meta.label, milestone: meta.milestone };

  if (!chosen) {
    return {
      ...base,
      provider: null,
      mode: "unconfigured",
      detail: `Set ${meta.envKey} to choose a provider.`,
      requiredEnv: [meta.envKey],
    };
  }

  const spec = PROVIDERS[capability][chosen];
  if (!spec) {
    return { ...base, provider: chosen, mode: "unconfigured", detail: `Unknown provider "${chosen}".`, requiredEnv: [meta.envKey] };
  }

  const requiredEnv = [meta.envKey, ...spec.requiredEnv].map(String);
  const missing = spec.requiredEnv.filter((key) => !env[key]);

  if (!spec.implemented) {
    return {
      ...base,
      provider: chosen,
      mode: "not_implemented",
      detail: `Adapter arrives in Milestone ${meta.milestone}.`,
      requiredEnv,
    };
  }
  if (missing.length > 0) {
    return {
      ...base,
      provider: chosen,
      mode: "missing_credentials",
      detail: `Missing ${missing.join(", ")}.`,
      requiredEnv,
    };
  }
  if (chosen === "mock") {
    return { ...base, provider: chosen, mode: "mock", detail: "Deterministic local output. No credits spent.", requiredEnv };
  }
  return { ...base, provider: chosen, mode: "live", detail: "Configured.", requiredEnv };
}

export function resolveAllProviderStatuses(env: ServerEnv): ProviderStatus[] {
  return CAPABILITIES.map((c) => resolveProviderStatus(env, c));
}

/**
 * True when any capability is configured to use a mock provider (whether or not its adapter
 * exists yet). Drives the "Mock providers" badge and the production guard.
 */
export function isMockConfigured(env: ServerEnv): boolean {
  return CAPABILITIES.some((c) => env[CAPABILITY_META[c].envKey] === "mock");
}

/**
 * Production guard: the worker refuses to start with mock providers in production unless
 * ALLOW_MOCK_PROVIDERS=true, so test output can never be shipped by accident.
 */
export function assertProvidersAllowed(env: ServerEnv): void {
  if (env.NODE_ENV === "production" && isMockConfigured(env) && !env.ALLOW_MOCK_PROVIDERS) {
    throw new Error(
      "Mock providers are configured in production. Configure real providers or set ALLOW_MOCK_PROVIDERS=true.",
    );
  }
}
