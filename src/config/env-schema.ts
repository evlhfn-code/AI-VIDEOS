import { z } from "zod";

/**
 * Server-side configuration schema, shared by the web server (via src/server/env.ts) and the
 * worker. Contains secrets: never import this from client components.
 *
 * Blank values (`KEY=` in a .env file) count as unset, so a copied .env.example with empty
 * optional keys starts cleanly instead of failing validation.
 */

const blankToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blankToUndefined, schema.optional());

const providerChoice = <T extends readonly [string, ...string[]]>(values: T) => optional(z.enum(values));

export const serverEnvSchema = z.object({
  NODE_ENV: z.preprocess(blankToUndefined, z.enum(["development", "test", "production"]).default("development")),
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  SUPABASE_SECRET_KEY: z.string().min(1),

  /** Public origin of the web app (no trailing slash), used in auth email links. */
  SITE_URL: optional(z.url()),

  // Provider selection. Unset = no provider configured for that capability.
  LLM_PROVIDER: providerChoice(["anthropic", "mock"]),
  IMAGE_PROVIDER: providerChoice(["mock"]),
  VIDEO_PROVIDER: providerChoice(["mock"]),
  VOICE_PROVIDER: providerChoice(["elevenlabs", "mock"]),
  AUDIO_PROVIDER: providerChoice(["elevenlabs", "mock"]),

  ANTHROPIC_API_KEY: optional(z.string().min(1)),
  ANTHROPIC_MODEL: optional(z.string().min(1)),
  ELEVENLABS_API_KEY: optional(z.string().min(1)),

  /** Production refuses mock providers unless explicitly allowed. */
  ALLOW_MOCK_PROVIDERS: z.preprocess(
    blankToUndefined,
    z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
  ),

  LOG_LEVEL: z.preprocess(
    blankToUndefined,
    z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  ),

  // Worker only.
  /** Jobs one worker process runs at the same time. */
  WORKER_CONCURRENCY: z.preprocess(blankToUndefined, z.coerce.number().int().min(1).max(16).default(2)),
  /** ffprobe binary for media analysis; defaults to `ffprobe` on PATH. */
  FFPROBE_PATH: optional(z.string().min(1)),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function parseServerEnv(source: Record<string, string | undefined> = process.env): ServerEnv {
  const parsed = serverEnvSchema.safeParse(source);
  if (!parsed.success) {
    // Name the offending variables, never echo their values.
    const fields = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid server environment — ${fields}. See .env.example.`);
  }
  return parsed.data;
}
