import Link from "next/link";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/feedback";
import { BrandMark } from "./brand";
import { Nav, NavFallback } from "./nav";
import { SessionControls } from "./session-controls";

export function Topbar() {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-ink-950/75 backdrop-blur-md">
      <div className="flex h-14 items-center gap-3 px-4 lg:px-8">
        <Link href="/" aria-label="StoryForge AI dashboard" className="rounded-md lg:hidden">
          <BrandMark />
        </Link>
        {/* Below the lg breakpoint the sidebar is hidden and the nav moves up here. */}
        <nav aria-label="Studio" className="min-w-0 flex-1 overflow-x-auto lg:hidden">
          <Suspense fallback={<NavFallback orientation="horizontal" />}>
            <Nav orientation="horizontal" />
          </Suspense>
        </nav>
        <div className="hidden flex-1 lg:block" />
        <Suspense fallback={<Skeleton className="h-8 w-44" />}>
          <SessionControls />
        </Suspense>
      </div>
    </header>
  );
}
