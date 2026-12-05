import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createSupabaseServerClient, type AppSupabaseClient } from "./supabase/server";

export interface SessionUser {
  id: string;
  email: string | null;
}

export interface AuthedContext {
  user: SessionUser;
  supabase: AppSupabaseClient;
}

/**
 * Data-access-layer entry point. Verifies the session with Supabase Auth (getUser validates the
 * JWT server-side, unlike getSession) and returns the user plus a client bound to them.
 * Deduplicated per request with React `cache`.
 */
export const getAuthedContext = cache(async (): Promise<AuthedContext | null> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return { user: { id: data.user.id, email: data.user.email ?? null }, supabase };
});

/** For pages, actions and route handlers that need a signed-in user. Redirects otherwise. */
export async function requireUser(): Promise<AuthedContext> {
  const ctx = await getAuthedContext();
  if (!ctx) redirect("/login");
  return ctx;
}
