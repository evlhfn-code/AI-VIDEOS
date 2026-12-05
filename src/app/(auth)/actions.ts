"use server";

import type { AuthError } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSiteUrl } from "@/server/env";
import { logger } from "@/server/logger";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { safeRedirectPath } from "@/shared/redirect";
import { type FormState, formErrorState, formValues, signInSchema, signUpSchema } from "@/shared/schemas";

const KNOWN_AUTH_ERRORS: Record<string, string> = {
  invalid_credentials: "That email and password don't match an account.",
  email_not_confirmed: "Confirm your email address first: the link is in your inbox.",
  user_already_exists: "An account with this email already exists. Sign in instead.",
  email_exists: "An account with this email already exists. Sign in instead.",
  weak_password: "Choose a stronger password.",
  over_request_rate_limit: "Too many attempts. Wait a minute and try again.",
  over_email_send_rate_limit: "Too many emails sent. Wait a minute and try again.",
  signup_disabled: "New sign-ups are turned off for this studio.",
};

function authErrorState(error: AuthError, fallback: string, values: Record<string, string>): FormState {
  const known = error.code ? KNOWN_AUTH_ERRORS[error.code] : undefined;
  if (!known) logger.warn({ code: error.code, status: error.status }, "unexpected auth error");
  return { ok: false, message: known ?? fallback, values };
}

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["email"]);
  const parsed = signInSchema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return formErrorState(parsed.error, values);

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return authErrorState(error, "Sign-in failed. Try again.", values);

  revalidatePath("/", "layout");
  redirect(safeRedirectPath(formData.get("next")));
}

export async function signUp(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["displayName", "email"]);
  const parsed = signUpSchema.safeParse({
    displayName: formData.get("displayName"),
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return formErrorState(parsed.error, values);

  const site = getSiteUrl();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: parsed.data.displayName ? { display_name: parsed.data.displayName } : undefined,
      emailRedirectTo: site ? `${site}/auth/confirm?next=/` : undefined,
    },
  });
  if (error) return authErrorState(error, "Could not create the account. Try again.", values);

  if (!data.session) {
    // Email confirmation is enabled. Supabase answers the same way for an address that is already
    // registered, so this message must not say whether an account exists.
    return { ok: true, message: "Check your inbox for a confirmation link, then sign in." };
  }

  revalidatePath("/", "layout");
  redirect("/");
}

export async function signOut(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  // "local" ends this browser's session only, which is what "Sign out" means to most people.
  await supabase.auth.signOut({ scope: "local" });
  revalidatePath("/", "layout");
  redirect("/login");
}
