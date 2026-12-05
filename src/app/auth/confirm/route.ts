import type { EmailOtpType } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { safeRedirectPath } from "@/shared/redirect";

const OTP_TYPES = new Set<EmailOtpType>(["signup", "invite", "magiclink", "recovery", "email_change", "email"]);

/**
 * Landing route for links in Supabase Auth emails. Accepts both forms Supabase can send:
 * `token_hash` + `type` (works in any browser) and a PKCE `code` (same browser as the sign-up).
 * The session cookies set here travel on the redirect.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = safeRedirectPath(params.get("next"));
  const tokenHash = params.get("token_hash");
  const type = params.get("type") as EmailOtpType | null;
  const code = params.get("code");

  const supabase = await createSupabaseServerClient();
  let verified = false;
  if (tokenHash && type && OTP_TYPES.has(type)) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    verified = !error;
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    verified = !error;
  }

  // `next` is a validated same-origin path, so resolving it against our own origin is safe.
  const origin = request.nextUrl.origin;
  return NextResponse.redirect(verified ? new URL(next, origin) : new URL("/login?error=confirm", origin));
}
