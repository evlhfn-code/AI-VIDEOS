import "server-only";
import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";
import type { Database } from "@/shared/database.types";
import { getPublicEnv } from "@/shared/env.public";

export type AppSupabaseClient = ReturnType<typeof createServerClient<Database>>;

/**
 * Supabase client bound to the signed-in user's session cookie. Every query through it is
 * subject to RLS as that user. Create one per request; never share between requests.
 */
export async function createSupabaseServerClient(): Promise<AppSupabaseClient> {
  const env = getPublicEnv();
  const cookieStore = await cookies();
  // With partial prefetching, cookies() can resolve during a runtime prerender, and Supabase Auth
  // reads the clock while it loads the session, which prerendering forbids. io() keeps the client,
  // and everything that depends on the user's data, out of every prerender; in a real request it
  // resolves immediately.
  await io();
  return createServerClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component, where cookies are read-only. The proxy refreshes the
          // session on every request, so a missed write here is harmless.
        }
      },
    },
  });
}
