import Link from "next/link";
import { ChevronDown, LogOut, Settings } from "lucide-react";
import { signOut } from "@/app/(auth)/actions";

const item =
  "flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm text-fg-muted transition-colors hover:bg-white/5 hover:text-fg focus-visible:bg-white/5 focus-visible:text-fg";

/**
 * Account menu built on the native Popover API: keyboard, Escape and light-dismiss work without
 * client JavaScript.
 */
export function UserMenu({ name, email }: { name: string; email: string | null }) {
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  return (
    <>
      <button
        type="button"
        popoverTarget="account-menu"
        aria-label={`Account menu for ${name}`}
        className="flex items-center gap-2 rounded-full py-1 pr-2 pl-1 text-fg-muted transition-colors hover:bg-white/5 hover:text-fg"
      >
        <span className="grid size-7 place-items-center rounded-full bg-ember-950 text-xs font-medium text-ember-300 ring-1 ring-ember-500/30">
          {initial}
        </span>
        <span className="hidden max-w-40 truncate text-sm sm:block">{name}</span>
        <ChevronDown aria-hidden className="size-3.5" />
      </button>
      <div
        id="account-menu"
        popover="auto"
        className="fixed inset-auto top-15 right-4 m-0 w-64 rounded-lg border border-line-strong bg-ink-850 p-1.5 text-fg shadow-panel"
      >
        <div className="px-3 pt-2 pb-2.5">
          <p className="truncate text-sm text-fg">{name}</p>
          {email ? <p className="truncate text-xs text-fg-subtle">{email}</p> : null}
        </div>
        <div className="mx-1.5 mb-1 h-px bg-line" />
        <Link href="/settings" className={item}>
          <Settings aria-hidden className="size-4" />
          Settings
        </Link>
        <form action={signOut}>
          <button type="submit" className={item}>
            <LogOut aria-hidden className="size-4" />
            Sign out
          </button>
        </form>
      </div>
    </>
  );
}
