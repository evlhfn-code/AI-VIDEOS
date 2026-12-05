import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/shared/database.types";

export type AdminSupabaseClient = SupabaseClient<Database>;

/**
 * Service-role client: bypasses RLS. Shared by the worker, so it does not import `server-only`;
 * the secret key is passed in by the caller and never read here.
 * Only for trusted server code (the worker, and narrowly
 * scoped server operations that have already authorised the user). Never pass it to the client
 * or use it to read data on behalf of a user without filtering by that user's id.
 */
export function createSupabaseAdminClient(config: { url: string; secretKey: string }): AdminSupabaseClient {
  return createClient<Database>(config.url, config.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
