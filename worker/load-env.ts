import { loadEnvConfig } from "@next/env";

/**
 * Loads .env files exactly as `next dev` / `next start` do (.env.local, .env.development, …), so
 * the worker and the web app always read the same configuration. Imported first by the entry
 * point: ES modules evaluate imports in order, so everything after it sees the loaded values.
 */
loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production", { info: () => {}, error: console.error });
