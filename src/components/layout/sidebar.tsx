import Link from "next/link";
import { Suspense } from "react";
import { Lock } from "lucide-react";
import { Brand } from "./brand";
import { Nav, NavFallback } from "./nav";

/** Modules from the roadmap, shown so the shape of the studio is visible. They are not links. */
const UPCOMING = [
  { label: "Story Studio", milestone: 2 },
  { label: "Universes", milestone: 2 },
  { label: "Characters", milestone: 2 },
  { label: "Storyboard", milestone: 3 },
  { label: "Generation", milestone: 4 },
  { label: "Voice & sound", milestone: 4 },
  { label: "Editor & export", milestone: 5 },
  { label: "Automation", milestone: 6 },
] as const;

export function Sidebar() {
  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-line bg-ink-950/60 lg:flex">
      <div className="flex h-14 items-center px-5">
        <Link href="/" aria-label="StoryForge AI dashboard" className="rounded-md">
          <Brand />
        </Link>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto px-3 pt-4 pb-5">
        <nav aria-label="Studio" className="pl-3">
          <Suspense fallback={<NavFallback />}>
            <Nav />
          </Suspense>
        </nav>

        <section aria-labelledby="upcoming-heading" className="pl-3">
          <h2 id="upcoming-heading" className="type-eyebrow mb-2 px-2.5 text-fg-faint">
            On the roadmap
          </h2>
          <ul className="flex flex-col">
            {UPCOMING.map((m) => (
              <li
                key={m.label}
                title={`Arrives in Milestone ${m.milestone}`}
                className="flex items-center gap-2.5 px-2.5 py-1.5 text-sm text-fg-faint"
              >
                <Lock aria-hidden className="size-3.5 shrink-0" />
                <span className="flex-1 truncate">{m.label}</span>
                <span className="font-mono text-[10px] text-fg-faint">M{m.milestone}</span>
              </li>
            ))}
          </ul>
        </section>

        <p className="mt-auto px-5 text-[11px] leading-relaxed text-fg-faint">
          Milestone 1 · Foundation
        </p>
      </div>
    </aside>
  );
}
