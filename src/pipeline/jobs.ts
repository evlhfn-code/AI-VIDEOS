import { z } from "zod";

/**
 * Job type registry, shared by producers (web) and the worker. Every job type declares a payload
 * schema; payloads are validated when enqueued and again when claimed.
 *
 * Naming: `<domain>.<action>` in snake_case segments (enforced by a CHECK constraint).
 */

export const JOB_DEFINITIONS = {
  /** Read media metadata (dimensions, duration, checksum) for an uploaded asset with ffprobe. */
  "asset.probe": {
    payload: z.object({ assetId: z.uuid() }),
    label: "Analyse media",
    maxAttempts: 3,
    paid: false,
  },
} as const satisfies Record<string, JobDefinition>;

interface JobDefinition {
  payload: z.ZodType;
  label: string;
  maxAttempts: number;
  /** Paid jobs require an approved cost estimate before they may be enqueued (Milestone 4). */
  paid: boolean;
}

export type JobType = keyof typeof JOB_DEFINITIONS;
export type JobPayload<T extends JobType> = z.infer<(typeof JOB_DEFINITIONS)[T]["payload"]>;

export const JOB_TYPES = Object.keys(JOB_DEFINITIONS) as JobType[];

export function isJobType(value: string): value is JobType {
  return value in JOB_DEFINITIONS;
}

export function jobLabel(type: string): string {
  return isJobType(type) ? JOB_DEFINITIONS[type].label : type;
}

export function parseJobPayload<T extends JobType>(type: T, payload: unknown): JobPayload<T> {
  return JOB_DEFINITIONS[type].payload.parse(payload) as JobPayload<T>;
}

/** The record a job works on, so lists can link to it. */
export type JobSubject = { kind: "asset"; id: string };

/**
 * Reads a job's subject from its payload. Parses defensively: a row can predate a payload schema
 * change, and a list should still render it.
 */
export function jobSubject(type: string, payload: unknown): JobSubject | null {
  if (type === "asset.probe") {
    const parsed = JOB_DEFINITIONS["asset.probe"].payload.safeParse(payload);
    return parsed.success ? { kind: "asset", id: parsed.data.assetId } : null;
  }
  return null;
}

/** Deterministic idempotency keys: the same logical work always maps to the same key. */
export const idempotencyKeys = {
  assetProbe: (assetId: string) => `asset.probe:${assetId}`,
};
