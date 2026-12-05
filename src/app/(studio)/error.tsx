"use client";

import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Error boundary for studio pages. In production, errors from Server Components arrive with a
 * generic message and a digest that matches the server log entry.
 */
export default function StudioError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <div role="alert" className="mx-auto max-w-lg py-20">
      <p className="type-eyebrow text-danger">Something went wrong</p>
      <h1 className="type-display mt-3 text-4xl text-fg">This view could not load</h1>
      <p className="mt-3 text-sm leading-relaxed text-fg-muted">
        {error.message || "An unexpected error occurred."} Try again, or reload the page.
      </p>
      {error.digest ? <p className="mt-2 font-mono text-xs text-fg-faint">Reference {error.digest}</p> : null}
      <Button variant="primary" className="mt-6" onClick={() => retry()}>
        <RotateCcw aria-hidden />
        Try again
      </Button>
    </div>
  );
}
