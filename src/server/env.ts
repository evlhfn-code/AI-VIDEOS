import "server-only";
import { parseServerEnv, type ServerEnv } from "@/config/env-schema";

export type { ServerEnv };

let cached: ServerEnv | null = null;

/** Validated server configuration for the web process. Throws with a readable message if invalid. */
export function getServerEnv(): ServerEnv {
  cached ??= parseServerEnv();
  return cached;
}

/**
 * Origin used in links that Supabase Auth emails out. Unset in production means "let Supabase use
 * its configured Site URL"; local development defaults to the Next dev server.
 */
export function getSiteUrl(): string | undefined {
  const env = getServerEnv();
  if (env.SITE_URL) return env.SITE_URL.replace(/\/+$/, "");
  return env.NODE_ENV === "production" ? undefined : "http://localhost:3000";
}
