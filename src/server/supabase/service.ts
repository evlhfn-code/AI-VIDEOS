import "server-only";
import { getServerEnv } from "../env";
import { createSupabaseAdminClient, type AdminSupabaseClient } from "./admin";

let client: AdminSupabaseClient | null = null;

/**
 * Service-role client for the web process. Use it only for server-managed writes (enqueueing,
 * cancelling and retrying jobs) after the caller has been authenticated with `requireUser()`,
 * and always scope those writes to that user's id. Reads on behalf of a user go through the
 * user-bound client so RLS applies.
 */
export function getServiceClient(): AdminSupabaseClient {
  if (!client) {
    const env = getServerEnv();
    client = createSupabaseAdminClient({ url: env.NEXT_PUBLIC_SUPABASE_URL, secretKey: env.SUPABASE_SECRET_KEY });
  }
  return client;
}
