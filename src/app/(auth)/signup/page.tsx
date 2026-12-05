import type { Metadata } from "next";
import Link from "next/link";
import { SignUpForm } from "../auth-forms";

export const metadata: Metadata = { title: "Create account" };

export default function SignUpPage() {
  return (
    <>
      <h1 className="type-display text-4xl text-fg">Open your studio</h1>
      <p className="mt-2 mb-8 text-sm text-fg-muted">
        One account holds your projects, assets and production history.
      </p>
      <SignUpForm />
      <p className="mt-8 text-sm text-fg-subtle">
        Already have an account?{" "}
        <Link href="/login" className="text-ember-400 underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </>
  );
}
