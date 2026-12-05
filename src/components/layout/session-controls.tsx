import Link from "next/link";
import { FlaskConical } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { isMockConfigured } from "@/providers/registry";
import { getAuthedContext } from "@/server/auth";
import { getServerEnv } from "@/server/env";
import { getProfile } from "@/server/services/profile";
import { UserMenu } from "./user-menu";

/**
 * Request-time part of the top bar: environment badges and the account menu. Reads the session,
 * so it renders inside <Suspense> while the rest of the shell is prerendered.
 */
export async function SessionControls() {
  const ctx = await getAuthedContext();
  if (!ctx) return null;
  const env = getServerEnv();
  const profile = await getProfile(ctx.supabase, ctx.user.id);
  const name = profile?.display_name ?? ctx.user.email ?? "Account";

  return (
    <div className="flex shrink-0 items-center gap-2">
      {env.NODE_ENV !== "production" ? (
        <Badge tone="faint" className="hidden sm:inline-flex">
          Local dev
        </Badge>
      ) : null}
      {isMockConfigured(env) ? (
        <Link href="/settings#providers" className="rounded-full">
          <Badge tone="warning" title="At least one capability uses a mock provider: output is placeholder data.">
            <FlaskConical aria-hidden className="size-3" />
            Mock providers
          </Badge>
        </Link>
      ) : null}
      <UserMenu name={name} email={ctx.user.email} />
    </div>
  );
}
