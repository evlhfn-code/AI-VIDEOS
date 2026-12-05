"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FolderOpen, Images, LayoutDashboard, ListChecks, Settings } from "lucide-react";
import { cn } from "@/lib/cn";

const ITEMS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, match: (p: string) => p === "/" },
  {
    href: "/projects",
    label: "Projects",
    icon: FolderOpen,
    // Episodes live inside projects, so their pages keep Projects highlighted.
    match: (p: string) => p.startsWith("/projects") || p.startsWith("/episodes"),
  },
  { href: "/assets", label: "Asset library", icon: Images, match: (p: string) => p.startsWith("/assets") },
  { href: "/jobs", label: "Jobs", icon: ListChecks, match: (p: string) => p.startsWith("/jobs") },
  { href: "/settings", label: "Settings", icon: Settings, match: (p: string) => p.startsWith("/settings") },
] as const;

type Orientation = "vertical" | "horizontal";

function NavList({ pathname, orientation }: { pathname: string | null; orientation: Orientation }) {
  const vertical = orientation === "vertical";
  return (
    <ul className={cn(vertical ? "flex flex-col gap-0.5" : "flex items-center gap-1")}>
      {ITEMS.map(({ href, label, icon: Icon, match }) => {
        const active = pathname !== null && match(pathname);
        return (
          <li key={href} className="shrink-0">
            <Link
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group relative flex items-center gap-2.5 rounded-md text-sm transition-colors duration-200",
                vertical ? "px-2.5 py-2" : "px-2.5 py-1.5",
                active ? "bg-white/[0.06] text-fg" : "text-fg-muted hover:bg-white/[0.03] hover:text-fg",
              )}
            >
              {vertical && active ? (
                <span aria-hidden className="absolute top-2 bottom-2 -left-3 w-0.5 rounded-full bg-ember-500" />
              ) : null}
              <Icon
                aria-hidden
                className={cn(
                  "size-4 shrink-0 transition-colors",
                  active ? "text-ember-400" : "text-fg-subtle group-hover:text-fg-muted",
                )}
              />
              <span className={cn(!vertical && "sr-only sm:not-sr-only")}>{label}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Main navigation with the active item highlighted. Render inside <Suspense> (reads the URL). */
export function Nav({ orientation = "vertical" }: { orientation?: Orientation }) {
  return <NavList pathname={usePathname()} orientation={orientation} />;
}

/** Same links without an active state: the prerendered fallback while the URL is read. */
export function NavFallback({ orientation = "vertical" }: { orientation?: Orientation }) {
  return <NavList pathname={null} orientation={orientation} />;
}
