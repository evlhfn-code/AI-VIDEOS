import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/feedback";
import { safeRedirectPath } from "@/shared/redirect";
import { SignInForm } from "../auth-forms";

export const metadata: Metadata = { title: "Sign in" };

const NOTICES: Record<string, string> = {
  confirm: "That confirmation link is invalid or has expired. Sign in, or sign up again for a new link.",
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <>
      <h1 className="type-display text-4xl text-fg">Welcome back</h1>
      <p className="mt-2 mb-8 text-sm text-fg-muted">Sign in to your studio.</p>
      <Suspense fallback={<FormSkeleton />}>
        <SignInWithParams searchParams={searchParams} />
      </Suspense>
      <p className="mt-8 text-sm text-fg-subtle">
        New to StoryForge?{" "}
        <Link href="/signup" className="text-ember-400 underline-offset-4 hover:underline">
          Create an account
        </Link>
      </p>
    </>
  );
}

async function SignInWithParams({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const params = await searchParams;
  const next = safeRedirectPath(typeof params.next === "string" ? params.next : undefined);
  const notice = typeof params.error === "string" ? NOTICES[params.error] : undefined;
  return <SignInForm next={next} notice={notice} />;
}

function FormSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-14" />
      <Skeleton className="h-14" />
      <Skeleton className="mt-2 h-11" />
    </div>
  );
}
