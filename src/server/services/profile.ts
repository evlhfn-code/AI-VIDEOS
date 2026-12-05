import "server-only";
import type { Database } from "@/shared/database.types";
import type { UpdateProfileInput } from "@/shared/schemas";
import type { AppSupabaseClient } from "../supabase/server";

export type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];

export async function getProfile(supabase: AppSupabaseClient, userId: string): Promise<ProfileRow | null> {
  const { data, error } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
  if (error) throw new Error(`Could not load profile: ${error.message}`);
  return data;
}

export async function updateProfile(
  supabase: AppSupabaseClient,
  userId: string,
  input: UpdateProfileInput,
): Promise<void> {
  const { error, count } = await supabase
    .from("profiles")
    .update({ display_name: input.displayName, default_budget_usd_micros: input.defaultBudget }, { count: "exact" })
    .eq("id", userId);
  if (error) throw new Error(`Could not save profile: ${error.message}`);
  if (count === 0) throw new Error("Profile not found.");
}
