import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";

/**
 * Authenticated studio shell. Everything here is static and prerenders; the session-dependent
 * parts (account menu, page data) stream in behind their own <Suspense> boundaries. The proxy
 * redirects signed-out visitors, and every data read re-checks the session (requireUser).
 */
export default function StudioLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-ink-800 focus:px-3 focus:py-2 focus:text-sm"
      >
        Skip to content
      </a>
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 pt-8 pb-16 lg:px-8 lg:pt-10">
          {children}
        </main>
      </div>
    </div>
  );
}
