import Link from "next/link";
import { Brand } from "@/components/layout/brand";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <Brand className="mb-12" />
      <p className="type-eyebrow">404</p>
      <h1 className="type-display mt-3 text-5xl text-fg">Nothing on this reel</h1>
      <p className="mt-3 max-w-sm text-sm text-fg-muted">
        The page doesn&apos;t exist, or it belongs to another account.
      </p>
      <Button asChild variant="primary" className="mt-8">
        <Link href="/">Back to the studio</Link>
      </Button>
    </main>
  );
}
