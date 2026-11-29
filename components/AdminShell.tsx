"use client";

import { useRef, useState } from "react";
import { useDialogA11y } from "@/lib/use-dialog-a11y";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import {
  Home,
  Mic2,
  Music2,
  CalendarDays,
  Users,
  Mail,
  ArrowLeftRight,
  Wallet,
  Settings,
  MoreHorizontal,
  X,
  ShoppingBag,
} from "lucide-react";
import { SignOutButton } from "./SignOutButton";

type AdminSection =
  | "home"
  | "artists"
  | "songs"
  | "events"
  | "listeners"
  | "support"
  | "transactions"
  | "payouts"
  | "merch"
  | "settings";

const NAV_ITEMS: { section: AdminSection; label: string; href: string; icon: typeof Home }[] = [
  { section: "home", label: "Home", href: "/admin", icon: Home },
  { section: "artists", label: "Artists", href: "/admin/artists", icon: Mic2 },
  { section: "songs", label: "Songs", href: "/admin/songs", icon: Music2 },
  { section: "events", label: "Events", href: "/admin/events", icon: CalendarDays },
  { section: "listeners", label: "Listeners", href: "/admin/listeners", icon: Users },
  { section: "support", label: "Support", href: "/admin/support", icon: Mail },
  { section: "transactions", label: "Transactions", href: "/admin/transactions", icon: ArrowLeftRight },
  { section: "payouts", label: "Payouts", href: "/admin/payouts", icon: Wallet },
  { section: "merch", label: "Merch", href: "/admin/merch", icon: ShoppingBag },
  { section: "settings", label: "Settings", href: "/admin/settings", icon: Settings },
];

// Mobile bottom bar stays at exactly 5 slots -- everything not listed here
// lives behind the More sheet so the bar never crowds on small screens.
const MOBILE_BAR_SECTIONS: AdminSection[] = ["home", "transactions", "artists", "payouts"];

// Lives in a layout.tsx above every /admin/* page (except /admin/setup),
// so it stays mounted across navigations instead of remounting per click --
// active tab is derived from the URL rather than passed down, since a
// shared layout only renders once per navigation, not per page.
export function AdminShell({
  children,
  badges,
}: {
  children: React.ReactNode;
  // Live counts for the sidebar pills (support open tickets, published
  // drops, approved artists, merch awaiting shipment). Zero renders dimmed,
  // never hidden -- a vanishing nav item reads as broken.
  badges?: Partial<Record<AdminSection, number>>;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreDialogRef = useDialogA11y({ open: moreOpen, onClose: () => setMoreOpen(false) });
  const [searchQuery, setSearchQuery] = useState("");

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = searchQuery.trim();
    if (q.length >= 2) {
      router.push(`/admin/search?q=${encodeURIComponent(q)}`);
    }
  }

  const active: AdminSection =
    NAV_ITEMS.find((item) => item.href !== "/admin" && pathname.startsWith(item.href))?.section ??
    "home";

  const mobileBarItems = NAV_ITEMS.filter((item) => MOBILE_BAR_SECTIONS.includes(item.section));
  const moreItems = NAV_ITEMS.filter((item) => !MOBILE_BAR_SECTIONS.includes(item.section));
  const moreActive = moreItems.some((item) => item.section === active);

  const pill = (section: AdminSection) => {
    const count = badges?.[section];
    if (count === undefined) return null;
    return (
      <span
        className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
          count > 0 ? "bg-accent/15 text-accent" : "bg-surface-2 text-muted"
        }`}
      >
        {count}
      </span>
    );
  };

  return (
    <div className="sm:flex sm:min-h-screen">
      <aside className="sticky top-0 hidden h-dvh w-60 flex-shrink-0 flex-col gap-1 overflow-y-auto border-r border-line bg-surface px-4 py-5 sm:flex xl:h-[calc(100dvh/var(--app-zoom))] lg:w-64">
        <Link href="/" className="mb-6 block px-2">
          <Image
            src="/preem-logo.png"
            alt="Preem"
            width={2548}
            height={633}
            className="h-6 w-auto"
            priority
          />
        </Link>
        {NAV_ITEMS.map((item) => {
          const isActive = active === item.section;
          const Icon = item.icon;
          return (
            <Link
              key={item.section}
              href={item.href}
              // Every /admin/* page is force-dynamic (revalidate = 0, since
              // an admin needs live data, not stale) -- without this, even
              // clicking the tab you're already on re-triggers a full
              // server round trip for no reason.
              onClick={isActive ? (e) => e.preventDefault() : undefined}
              aria-current={isActive ? "page" : undefined}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                isActive
                  ? "cursor-default bg-surface-2 text-paper"
                  : "text-muted hover:bg-surface-2/50 hover:text-paper"
              }`}
            >
              <Icon className={`h-4 w-4 ${isActive ? "text-accent" : ""}`} />
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              {pill(item.section)}
            </Link>
          );
        })}
        <div className="mt-auto space-y-3 pt-4">
          <form onSubmit={handleSearch} className="px-1">
            <div className="relative">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search…"
                className="w-full rounded-lg border border-line bg-surface-2 px-3 py-2 pr-8 text-sm text-paper placeholder:text-muted focus:border-line-strong focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-paper"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </button>
            </div>
          </form>
          <SignOutButton redirectTo="/admin/login" />
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <nav className="flex items-center justify-between border-b border-line px-5 py-3 sm:hidden">
          <Link href="/" className="block">
            <Image
              src="/preem-logo.png"
              alt="Preem"
              width={2548}
              height={633}
              className="h-6 w-auto"
              priority
            />
          </Link>
          <SignOutButton redirectTo="/admin/login" className="rounded-full border border-line-strong px-3 py-1.5 text-xs text-muted" />
        </nav>

        <div className="pb-16 pt-12 sm:pb-0 sm:pt-0">{children}</div>
      </div>

      {/* Mobile search bar */}
      <div className="fixed inset-x-0 top-0 z-40 border-b border-line bg-surface/95 px-4 py-2 backdrop-blur sm:hidden">
        <form onSubmit={handleSearch} className="flex items-center gap-2">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search…"
            className="flex-1 rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-paper placeholder:text-muted focus:border-line-strong focus:outline-none"
          />
          <button
            type="submit"
            aria-label="Search"
            className="rounded-lg border border-line-strong px-3 py-2 text-xs font-bold text-muted hover:text-paper"
          >
            Go
          </button>
        </form>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-40 flex items-stretch justify-around border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden">
        {mobileBarItems.map((item) => {
          const isActive = active === item.section;
          const Icon = item.icon;
          return (
            <Link
              key={item.section}
              href={item.href}
              onClick={isActive ? (e) => e.preventDefault() : undefined}
              aria-current={isActive ? "page" : undefined}
              className={`flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[10px] font-bold ${
                isActive ? "text-accent" : "text-muted"
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
              {pill(item.section)}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen((open) => !open)}
          aria-expanded={moreOpen}
          aria-label="More sections"
          className={`flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[10px] font-bold ${
            moreActive || moreOpen ? "text-accent" : "text-muted"
          }`}
        >
          <MoreHorizontal className="h-4 w-4" />
          More
        </button>
      </nav>

      {moreOpen && (
        <div ref={moreDialogRef} className="fixed inset-0 z-50 sm:hidden" role="dialog" aria-modal="true" aria-label="More sections">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMoreOpen(false)}
            aria-hidden="true"
          />
          <div className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]">
            <div className="flex items-center justify-between px-5 py-3">
              <span className="text-sm font-bold">More</span>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close more sections"
                className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:text-paper"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-col px-2 pb-3">
              {moreItems.map((item) => {
                const isActive = active === item.section;
                const Icon = item.icon;
                return (
                  <Link
                    key={item.section}
                    href={item.href}
                    onClick={() => setMoreOpen(false)}
                    aria-current={isActive ? "page" : undefined}
                    className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium ${
                      isActive ? "bg-surface-2 text-paper" : "text-muted"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                    <span className="flex-1" />
                    {pill(item.section)}
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
